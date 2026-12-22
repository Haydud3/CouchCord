use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

pub const TARGET_SAMPLE_RATE: u32 = 48_000;
pub const TARGET_CHANNELS: u16 = 2;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AudioSourceState {
    Ready,
    Silenced,
    EndpointLost,
}

pub fn padded_silence_bytes(samples: usize) -> Vec<f32> {
    vec![0.0; samples]
}

pub fn trim_audio_before_idr(
    samples: &[(i64, f32, f32)],
    first_idr_100ns: i64,
) -> Vec<(i64, f32, f32)> {
    samples
        .iter()
        .copied()
        .filter(|(pts, _, _)| *pts >= first_idr_100ns)
        .map(|(pts, left, right)| (pts - first_idr_100ns, left, right))
        .collect()
}

pub fn resample_f32_to_stereo_48k_i16(
    samples: &[f32],
    src_rate: u32,
    src_channels: u16,
) -> Vec<i16> {
    let ch = src_channels.max(1) as usize;
    let src_frames = samples.len() / ch;
    if src_frames == 0 || src_rate == 0 {
        return Vec::new();
    }

    let read_lr = |frame_idx: usize| -> (f32, f32) {
        let base = frame_idx * ch;
        let left = samples[base];
        let right = if ch >= 2 { samples[base + 1] } else { left };
        (left, right)
    };

    let dst_frames = if src_rate == TARGET_SAMPLE_RATE {
        src_frames
    } else {
        ((src_frames as u64 * TARGET_SAMPLE_RATE as u64) / src_rate as u64).max(1) as usize
    };

    let mut out = Vec::with_capacity(dst_frames * 2);
    if src_rate == TARGET_SAMPLE_RATE {
        for i in 0..src_frames {
            let (l, r) = read_lr(i);
            out.push((l.clamp(-1.0, 1.0) * 32767.0) as i16);
            out.push((r.clamp(-1.0, 1.0) * 32767.0) as i16);
        }
        return out;
    }

    let ratio = src_rate as f64 / TARGET_SAMPLE_RATE as f64;
    for dst_i in 0..dst_frames {
        let src_pos = dst_i as f64 * ratio;
        let idx0 = (src_pos.floor() as usize).min(src_frames - 1);
        let idx1 = (idx0 + 1).min(src_frames - 1);
        let frac = (src_pos - idx0 as f64) as f32;
        let (l0, r0) = read_lr(idx0);
        let (l1, r1) = read_lr(idx1);
        let l = l0 + (l1 - l0) * frac;
        let r = r0 + (r1 - r0) * frac;
        out.push((l.clamp(-1.0, 1.0) * 32767.0) as i16);
        out.push((r.clamp(-1.0, 1.0) * 32767.0) as i16);
    }
    out
}

pub fn mix_stereo_i16_into(dst: &mut Vec<i16>, primary: &[i16], secondary: &[i16]) {
    let len = primary.len().max(secondary.len());
    dst.clear();
    dst.reserve(len);
    for i in 0..len {
        let a = primary.get(i).copied().unwrap_or(0) as i32;
        let b = secondary.get(i).copied().unwrap_or(0) as i32;
        dst.push((a + b).clamp(i16::MIN as i32, i16::MAX as i32) as i16);
    }
}

pub fn i16_slice_to_le_bytes(samples: &[i16]) -> Vec<u8> {
    let mut out = Vec::with_capacity(samples.len() * 2);
    for &s in samples {
        out.extend_from_slice(&s.to_le_bytes());
    }
    out
}

pub struct WasapiAudioCapture {
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
    queue: Arc<Mutex<Vec<i16>>>,
}

impl WasapiAudioCapture {
    pub fn start(capture_game: bool, capture_mic: bool) -> Self {
        let stop = Arc::new(AtomicBool::new(false));
        let queue = Arc::new(Mutex::new(Vec::<i16>::with_capacity(48_000 * 2)));
        let worker_stop = stop.clone();
        let worker_queue = queue.clone();

        let worker = std::thread::Builder::new()
            .name("couchcord-wasapi-audio".to_string())
            .spawn(move || {
                #[cfg(target_os = "windows")]
                {
                    windows_wasapi::run_loop(worker_stop, worker_queue, capture_game, capture_mic);
                }
                #[cfg(not(target_os = "windows"))]
                {
                    let _ = (worker_stop, worker_queue, capture_game, capture_mic);
                }
            })
            .ok();

        Self {
            stop,
            worker,
            queue,
        }
    }

    /// Drains up to `max_frames` stereo frames (or pads with silence if fewer frames arrived)
    /// and returns 48kHz stereo 16-bit PCM little-endian bytes.
    pub fn drain_pcm_bytes(&self, target_frames: usize) -> Vec<u8> {
        let target_samples = target_frames.saturating_mul(TARGET_CHANNELS as usize);
        if target_samples == 0 {
            return Vec::new();
        }
        let mut guard = self
            .queue
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let available = guard.len().min(target_samples);
        let mut samples = Vec::with_capacity(target_samples);
        if available > 0 {
            samples.extend_from_slice(&guard[..available]);
            guard.drain(..available);
        }
        // Keep queue bounded (~1s max backlog) to avoid unbounded drift
        if guard.len() > TARGET_SAMPLE_RATE as usize * TARGET_CHANNELS as usize {
            let excess = guard.len() - (TARGET_SAMPLE_RATE as usize * TARGET_CHANNELS as usize);
            guard.drain(..excess);
        }
        drop(guard);
        if samples.len() < target_samples {
            samples.resize(target_samples, 0);
        }
        i16_slice_to_le_bytes(&samples)
    }

    pub fn stop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

impl Drop for WasapiAudioCapture {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(target_os = "windows")]
mod windows_wasapi {
    use super::*;
    use std::ffi::c_void;
    use std::time::Duration;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Media::Audio::{
        AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX,
    };
    use windows_sys::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    const CLSID_MMDEVICE_ENUMERATOR: GUID =
        GUID::from_u128(0xbcde0395_e52f_467c_8e3d_c4579291692e);
    const IID_IMMDEVICE_ENUMERATOR: GUID =
        GUID::from_u128(0xa95664d2_9614_4f35_a746_de8db63617e6);
    const IID_IAUDIO_CLIENT: GUID = GUID::from_u128(0x1cb9ad4c_dbfa_4c32_b178_c2f568a703b2);
    const IID_IAUDIO_CAPTURE_CLIENT: GUID =
        GUID::from_u128(0xc8adbd64_e71e_48a0_a4de_185c395cd317);

    const AUDCLNT_BUFFERFLAGS_SILENT: u32 = 0x2;
    const WAVE_FORMAT_PCM: u16 = 1;
    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
    const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;
    const KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1: u32 = 3;

    #[repr(C)]
    struct ComObject {
        vtable: *const *const usize,
    }

    unsafe fn release_com(ptr: *mut c_void) {
        if ptr.is_null() {
            return;
        }
        let vt = (*(ptr as *const ComObject)).vtable;
        let release: unsafe extern "system" fn(*mut c_void) -> u32 =
            std::mem::transmute(*vt.add(2));
        let _ = release(ptr);
    }

    struct CaptureEndpoint {
        client: *mut c_void,
        capture: *mut c_void,
        sample_rate: u32,
        channels: u16,
        bits_per_sample: u16,
        is_float: bool,
    }

    impl Drop for CaptureEndpoint {
        fn drop(&mut self) {
            unsafe {
                if !self.client.is_null() {
                    let vt = (*(self.client as *const ComObject)).vtable;
                    let stop_fn: unsafe extern "system" fn(*mut c_void) -> i32 =
                        std::mem::transmute(*vt.add(11));
                    let _ = stop_fn(self.client);
                }
                release_com(self.capture);
                release_com(self.client);
            }
        }
    }

    unsafe fn open_endpoint(is_loopback: bool) -> Option<CaptureEndpoint> {
        let mut enumerator: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &CLSID_MMDEVICE_ENUMERATOR,
            std::ptr::null_mut(),
            CLSCTX_ALL,
            &IID_IMMDEVICE_ENUMERATOR,
            &mut enumerator,
        );
        if hr < 0 || enumerator.is_null() {
            return None;
        }

        let mut device: *mut c_void = std::ptr::null_mut();
        let vt_enum = (*(enumerator as *const ComObject)).vtable;
        let get_default: unsafe extern "system" fn(
            *mut c_void,
            u32,
            u32,
            *mut *mut c_void,
        ) -> i32 = std::mem::transmute(*vt_enum.add(4));
        // eRender = 0, eCapture = 1; eConsole = 0
        let data_flow = if is_loopback { 0 } else { 1 };
        let hr = get_default(enumerator, data_flow, 0, &mut device);
        release_com(enumerator);
        if hr < 0 || device.is_null() {
            return None;
        }

        let mut client: *mut c_void = std::ptr::null_mut();
        let vt_dev = (*(device as *const ComObject)).vtable;
        let activate: unsafe extern "system" fn(
            *mut c_void,
            *const GUID,
            u32,
            *mut c_void,
            *mut *mut c_void,
        ) -> i32 = std::mem::transmute(*vt_dev.add(3));
        let hr = activate(
            device,
            &IID_IAUDIO_CLIENT,
            CLSCTX_ALL,
            std::ptr::null_mut(),
            &mut client,
        );
        release_com(device);
        if hr < 0 || client.is_null() {
            return None;
        }

        let vt_client = (*(client as *const ComObject)).vtable;
        let get_mix_format: unsafe extern "system" fn(
            *mut c_void,
            *mut *mut WAVEFORMATEX,
        ) -> i32 = std::mem::transmute(*vt_client.add(8));
        let mut mix_fmt: *mut WAVEFORMATEX = std::ptr::null_mut();
        let hr = get_mix_format(client, &mut mix_fmt);
        if hr < 0 || mix_fmt.is_null() {
            release_com(client);
            return None;
        }

        let fmt = *mix_fmt;
        let sample_rate = fmt.nSamplesPerSec;
        let channels = fmt.nChannels;
        let bits_per_sample = fmt.wBitsPerSample;
        let is_float = if fmt.wFormatTag == WAVE_FORMAT_IEEE_FLOAT {
            true
        } else if fmt.wFormatTag == WAVE_FORMAT_EXTENSIBLE && fmt.cbSize >= 22 {
            // SubFormat GUID starts at byte offset 24 (after WAVEFORMATEX(18) + Samples(2) + ChannelMask(4))
            let subformat_ptr = (mix_fmt as *const u8).add(24) as *const u32;
            *subformat_ptr == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT_DATA1
        } else {
            fmt.wFormatTag != WAVE_FORMAT_PCM && bits_per_sample == 32
        };

        let initialize: unsafe extern "system" fn(
            *mut c_void,
            u32,
            u32,
            i64,
            i64,
            *const WAVEFORMATEX,
            *const GUID,
        ) -> i32 = std::mem::transmute(*vt_client.add(3));
        let stream_flags = if is_loopback {
            AUDCLNT_STREAMFLAGS_LOOPBACK
        } else {
            0
        };
        // 100ms buffer duration in 100-ns units
        let hr = initialize(
            client,
            AUDCLNT_SHAREMODE_SHARED as u32,
            stream_flags,
            1_000_000,
            0,
            mix_fmt,
            std::ptr::null(),
        );
        CoTaskMemFree(mix_fmt as *const c_void);
        if hr < 0 {
            release_com(client);
            return None;
        }

        let mut capture: *mut c_void = std::ptr::null_mut();
        let get_service: unsafe extern "system" fn(
            *mut c_void,
            *const GUID,
            *mut *mut c_void,
        ) -> i32 = std::mem::transmute(*vt_client.add(14));
        let hr = get_service(client, &IID_IAUDIO_CAPTURE_CLIENT, &mut capture);
        if hr < 0 || capture.is_null() {
            release_com(client);
            return None;
        }

        let start_fn: unsafe extern "system" fn(*mut c_void) -> i32 =
            std::mem::transmute(*vt_client.add(10));
        if start_fn(client) < 0 {
            release_com(capture);
            release_com(client);
            return None;
        }

        Some(CaptureEndpoint {
            client,
            capture,
            sample_rate,
            channels,
            bits_per_sample,
            is_float,
        })
    }

    unsafe fn drain_endpoint(ep: &CaptureEndpoint, out_i16: &mut Vec<i16>) {
        out_i16.clear();
        let vt = (*(ep.capture as *const ComObject)).vtable;
        let get_next_packet_size: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32 =
            std::mem::transmute(*vt.add(5));
        let get_buffer: unsafe extern "system" fn(
            *mut c_void,
            *mut *mut u8,
            *mut u32,
            *mut u32,
            *mut u64,
            *mut u64,
        ) -> i32 = std::mem::transmute(*vt.add(3));
        let release_buffer: unsafe extern "system" fn(*mut c_void, u32) -> i32 =
            std::mem::transmute(*vt.add(4));

        let mut float_scratch = Vec::<f32>::new();
        loop {
            let mut packet_len = 0u32;
            if get_next_packet_size(ep.capture, &mut packet_len) < 0 || packet_len == 0 {
                break;
            }
            let mut data_ptr: *mut u8 = std::ptr::null_mut();
            let mut num_frames = 0u32;
            let mut flags = 0u32;
            if get_buffer(
                ep.capture,
                &mut data_ptr,
                &mut num_frames,
                &mut flags,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            ) < 0
            {
                break;
            }

            if num_frames > 0 {
                let sample_count = num_frames as usize * ep.channels.max(1) as usize;
                if (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data_ptr.is_null() {
                    float_scratch.clear();
                    float_scratch.resize(sample_count, 0.0);
                } else if ep.is_float && ep.bits_per_sample == 32 {
                    let slice = std::slice::from_raw_parts(data_ptr as *const f32, sample_count);
                    float_scratch.clear();
                    float_scratch.extend_from_slice(slice);
                } else if ep.bits_per_sample == 16 {
                    let slice = std::slice::from_raw_parts(data_ptr as *const i16, sample_count);
                    float_scratch.clear();
                    float_scratch.extend(slice.iter().map(|&s| s as f32 / 32768.0));
                } else if ep.bits_per_sample == 32 {
                    let slice = std::slice::from_raw_parts(data_ptr as *const i32, sample_count);
                    float_scratch.clear();
                    float_scratch.extend(slice.iter().map(|&s| s as f32 / 2147483648.0));
                } else {
                    float_scratch.clear();
                    float_scratch.resize(sample_count, 0.0);
                }
                let converted =
                    resample_f32_to_stereo_48k_i16(&float_scratch, ep.sample_rate, ep.channels);
                out_i16.extend_from_slice(&converted);
            }
            let _ = release_buffer(ep.capture, num_frames);
        }
    }

    pub fn run_loop(
        stop: Arc<AtomicBool>,
        queue: Arc<Mutex<Vec<i16>>>,
        capture_game: bool,
        capture_mic: bool,
    ) {
        unsafe {
            let hr = CoInitializeEx(std::ptr::null(), COINIT_MULTITHREADED as u32);
            let game_ep = if capture_game {
                open_endpoint(true)
            } else {
                None
            };
            let mic_ep = if capture_mic {
                open_endpoint(false)
            } else {
                None
            };

            let mut game_buf = Vec::<i16>::new();
            let mut mic_buf = Vec::<i16>::new();
            let mut mixed = Vec::<i16>::new();

            while !stop.load(Ordering::Acquire) {
                game_buf.clear();
                mic_buf.clear();
                if let Some(ep) = game_ep.as_ref() {
                    drain_endpoint(ep, &mut game_buf);
                }
                if let Some(ep) = mic_ep.as_ref() {
                    drain_endpoint(ep, &mut mic_buf);
                }
                if !game_buf.is_empty() || !mic_buf.is_empty() {
                    mix_stereo_i16_into(&mut mixed, &game_buf, &mic_buf);
                    let mut guard = queue
                        .lock()
                        .unwrap_or_else(std::sync::PoisonError::into_inner);
                    guard.extend_from_slice(&mixed);
                }
                std::thread::sleep(Duration::from_millis(10));
            }

            drop(game_ep);
            drop(mic_ep);
            if hr >= 0 {
                CoUninitialize();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resamples_mono_44100_to_stereo_48000() {
        let mono_44k = vec![0.5_f32; 441];
        let out = resample_f32_to_stereo_48k_i16(&mono_44k, 44_100, 1);
        // ~480 stereo frames => 960 i16 samples
        assert_eq!(out.len(), 960);
        assert!(out[0] > 16_000 && out[1] == out[0]);
    }

    #[test]
    fn mixes_game_and_mic_with_saturation() {
        let mut dst = Vec::new();
        mix_stereo_i16_into(&mut dst, &[25_000, -25_000], &[15_000, -15_000]);
        assert_eq!(dst, vec![i16::MAX, i16::MIN]);
    }
}

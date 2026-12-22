use crate::capture::disk_ring::DiskRing;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

pub struct NativeCapture {
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    worker: Option<JoinHandle<Result<(), String>>>,
    pub encoder_name: String,
}

impl NativeCapture {
    pub fn start(
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
        software_fallback: bool,
        game_audio: bool,
        microphone: bool,
    ) -> Result<Self, String> {
        #[cfg(target_os = "windows")]
        {
            windows_backend::start(ring, fps, bitrate, software_fallback, game_audio, microphone)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (ring, fps, bitrate, software_fallback, game_audio, microphone);
            Err("Native replay capture is supported only on Windows".to_string())
        }
    }

    pub fn stop(&mut self) -> Result<(), String> {
        self.stop.store(true, std::sync::atomic::Ordering::Release);
        if let Some(worker) = self.worker.take() {
            worker
                .join()
                .map_err(|_| "Native capture worker panicked".to_string())??;
        }
        Ok(())
    }

    pub fn take_finished_result(&mut self) -> Option<Result<(), String>> {
        let worker = self.worker.as_ref()?;
        if !worker.is_finished() {
            return None;
        }
        let worker = self.worker.take().expect("worker was checked above");
        Some(
            worker
                .join()
                .map_err(|_| "Native capture worker panicked".to_string())
                .and_then(|result| result),
        )
    }
}

impl Drop for NativeCapture {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

#[cfg(target_os = "windows")]
mod windows_backend {
    use super::*;
    use ::windows_capture::dxgi_duplication_api::{
        DxgiDuplicationApi, DxgiDuplicationFormat, Error as DuplicationError,
    };
    use ::windows_capture::encoder::{
        AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder,
        VideoSettingsSubType,
    };
    use ::windows_capture::monitor::Monitor;
    use muxide::api::{MuxerBuilder, VideoCodec};
    use openh264::encoder::{
        BitRate, Complexity, Encoder, EncoderConfig, FrameRate, FrameType, IntraFramePeriod,
        RateControlMode,
    };
    use openh264::formats::{BgraSliceU8, YUVBuffer};
    use openh264::OpenH264API;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::mpsc;
    use std::thread;
    use std::time::{Duration, Instant};

    const SEGMENT_DURATION: Duration = Duration::from_secs(2);

    struct SegmentEncoder {
        encoder: VideoEncoder,
        path: PathBuf,
        start_ms: u64,
        frame_count: u32,
    }

    struct SoftwareFrame {
        timestamp: f64,
        data: Vec<u8>,
        keyframe: bool,
    }

    #[cfg(all(test, target_os = "windows"))]
    mod tests {
        use super::*;
        use crate::capture::export::{atomic_export_segments, SegmentRange};
        use ::windows_capture::encoder::{
            AudioSettingsBuilder, ContainerSettingsBuilder, VideoEncoder, VideoSettingsBuilder,
            VideoSettingsSubType,
        };
        use mp4::{Mp4Reader, TrackType};
        use std::fs;
        use std::io::Cursor;
        use std::time::Duration;
        use uuid::Uuid;

        #[test]
        #[ignore = "requires Media Foundation H.264 support"]
        fn media_foundation_records_and_exports_synthetic_frames() {
            let directory =
                std::env::temp_dir().join(format!("couchcord-mf-smoke-{}", Uuid::new_v4()));
            fs::create_dir_all(&directory).expect("create test directory");
            let segment_path = directory.join("segment.mp4");
            let width = 64u32;
            let height = 64u32;
            let mut encoder = VideoEncoder::new(
                VideoSettingsBuilder::new(width, height)
                    .sub_type(VideoSettingsSubType::H264)
                    .bitrate(500_000)
                    .frame_rate(30),
                AudioSettingsBuilder::default().disabled(true),
                ContainerSettingsBuilder::default(),
                &segment_path,
            )
            .expect("initialize Media Foundation H.264 encoder");
            let mut frame = vec![0u8; width as usize * height as usize * 4];
            for index in 0..60i64 {
                frame.fill((index * 4) as u8);
                encoder
                    .send_frame_buffer(&frame, index * 10_000_000 / 30)
                    .expect("submit synthetic video frame");
                std::thread::sleep(Duration::from_millis(1));
            }
            encoder.finish().expect("finalize synthetic MP4 segment");

            let segment = fs::read(&segment_path).expect("read encoded segment");
            let clip_path = directory.join("clip.mp4");
            atomic_export_segments(
                &clip_path,
                &[SegmentRange {
                    start_ms: 0,
                    end_ms: 2000,
                }],
                1,
                |_| Ok(segment.clone()),
            )
            .expect("mux exported clip");
            let clip = fs::read(&clip_path).expect("read exported clip");
            let reader = Mp4Reader::read_header(Cursor::new(clip.clone()), clip.len() as u64)
                .expect("parse exported clip");
            let video_track = reader
                .tracks()
                .values()
                .find(|track| track.track_type().ok() == Some(TrackType::Video))
                .expect("exported video track");
            assert!(
                reader
                    .sample_count(video_track.track_id())
                    .expect("sample count")
                    > 0
            );
            fs::remove_dir_all(directory).expect("remove test directory");
        }

        #[test]
        fn openh264_records_a_valid_mp4_segment() {
            let width = 64u32;
            let height = 64u32;
            let fps = 30u32;
            let api = OpenH264API::from_source();
            let config = EncoderConfig::new()
                .bitrate(BitRate::from_bps(500_000))
                .max_frame_rate(FrameRate::from_hz(fps as f32))
                .rate_control_mode(RateControlMode::Bitrate)
                .intra_frame_period(IntraFramePeriod::from_num_frames(fps * 2))
                .complexity(Complexity::Low)
                .num_threads(2);
            let mut encoder =
                Encoder::with_api_config(api, config).expect("initialize OpenH264 encoder");
            let mut frames = Vec::new();
            let mut pixels = vec![0u8; width as usize * height as usize * 4];
            for index in 0..60 {
                pixels.fill((index * 3) as u8);
                let yuv = YUVBuffer::from_bgra8_source(BgraSliceU8::new(
                    &pixels,
                    (width as usize, height as usize),
                ));
                let encoded = encoder.encode(&yuv).expect("encode synthetic frame");
                let keyframe = encoded.frame_type() == FrameType::IDR;
                let data = encoded.to_vec();
                if keyframe || !frames.is_empty() {
                    frames.push(SoftwareFrame {
                        timestamp: frames.len() as f64 / fps as f64,
                        data,
                        keyframe,
                    });
                }
            }

            assert!(frames.first().is_some_and(|frame| frame.keyframe));
            let segment =
                mux_software_gop(&frames, width, height, fps).expect("mux software segment");
            let reader = Mp4Reader::read_header(Cursor::new(segment.clone()), segment.len() as u64)
                .expect("parse software segment");
            let video_track = reader
                .tracks()
                .values()
                .find(|track| track.track_type().ok() == Some(TrackType::Video))
                .expect("software segment contains video");
            assert!(
                reader
                    .sample_count(video_track.track_id())
                    .expect("sample count")
                    > 0
            );
        }

        #[test]
        #[ignore = "requires an interactive Windows desktop with DXGI Desktop Duplication"]
        fn captures_and_exports_a_real_desktop_clip() {
            use crate::capture::disk_ring::DiskRing;
            use crate::capture::export::{atomic_export_segments, SegmentRange};
            use std::sync::{Arc, Mutex};
            use std::time::{Duration, Instant};
            use uuid::Uuid;

            let temp_root =
                std::env::temp_dir().join(format!("couchcord-live-capture-{}", Uuid::new_v4()));
            let ring = Arc::new(Mutex::new(
                DiskRing::open(&temp_root, 4, Some(16 * 1024 * 1024))
                    .expect("create test DiskRing"),
            ));
            let mut capture = NativeCapture::start(ring.clone(), 30, 2_000_000, true, false, false)
                .expect("start real DXGI capture with explicit software fallback");
            let deadline = Instant::now() + Duration::from_secs(60);
            while Instant::now() < deadline {
                let buffered_ms = ring
                    .lock()
                    .expect("lock test DiskRing")
                    .status()
                    .buffered_ms;
                if buffered_ms >= 2_000 {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            capture.stop().expect("stop real DXGI capture");

            let (handles, ranges, segments) = {
                let mut ring = ring.lock().expect("lock test DiskRing");
                let handles = ring.pin_snapshot(2_000).expect("pin captured GOP");
                let ranges = handles
                    .iter()
                    .map(|handle| {
                        let (start_ms, end_ms) =
                            ring.slot_range(handle).expect("read captured GOP range");
                        SegmentRange { start_ms, end_ms }
                    })
                    .collect::<Vec<_>>();
                let segments = handles
                    .iter()
                    .map(|handle| ring.read_slot(handle).expect("read captured GOP"))
                    .collect::<Vec<_>>();
                (handles, ranges, segments)
            };
            assert!(
                !segments.is_empty(),
                "DXGI capture should store at least one GOP"
            );
            let output = temp_root.join("live-clip.mp4");
            atomic_export_segments(&output, &ranges, 2, |index| Ok(segments[index].clone()))
                .expect("export real desktop clip");
            let bytes = fs::read(&output).expect("read exported desktop clip");
            let reader = Mp4Reader::read_header(Cursor::new(bytes.clone()), bytes.len() as u64)
                .expect("parse exported desktop clip");
            assert!(reader.tracks().values().any(|track| {
                track.track_type().ok() == Some(TrackType::Video)
                    && track.media_type().ok() == Some(mp4::MediaType::H264)
            }));

            ring.lock().expect("lock test DiskRing").unpin(&handles);
            let ring =
                Arc::try_unwrap(ring).unwrap_or_else(|_| panic!("release test DiskRing owners"));
            ring.into_inner()
                .unwrap_or_else(|_| panic!("unlock test DiskRing"))
                .shutdown()
                .expect("clean test DiskRing");
            fs::remove_dir_all(temp_root).expect("clean live-capture test directory");
        }
    }

    fn create_segment(
        root: &std::path::Path,
        index: u64,
        width: u32,
        height: u32,
        fps: u32,
        bitrate: u32,
        start_ms: u64,
        audio_enabled: bool,
    ) -> Result<SegmentEncoder, String> {
        let path = root.join(format!("encoded-{index:08}.mp4"));
        let video = VideoSettingsBuilder::new(width, height)
            .sub_type(VideoSettingsSubType::H264)
            .bitrate(bitrate)
            .frame_rate(fps);
        let audio = if audio_enabled {
            AudioSettingsBuilder::new()
                .sample_rate(crate::capture::audio::TARGET_SAMPLE_RATE)
                .channel_count(crate::capture::audio::TARGET_CHANNELS as u32)
                .bit_per_sample(16)
                .bitrate(192_000)
                .disabled(false)
        } else {
            AudioSettingsBuilder::default().disabled(true)
        };
        let encoder = VideoEncoder::new(
            video,
            audio,
            ContainerSettingsBuilder::default(),
            &path,
        )
        .map_err(|error| {
            format!("Media Foundation H.264 encoder initialization failed: {error}")
        })?;
        Ok(SegmentEncoder {
            encoder,
            path,
            start_ms,
            frame_count: 0,
        })
    }

    fn commit_segment(
        segment: SegmentEncoder,
        end_ms: u64,
        ring: &Arc<Mutex<DiskRing>>,
    ) -> Result<(), String> {
        segment
            .encoder
            .finish()
            .map_err(|error| format!("Failed to finalize H.264 segment: {error}"))?;
        if segment.frame_count == 0 {
            let _ = std::fs::remove_file(&segment.path);
            return Ok(());
        }
        let bytes = std::fs::read(&segment.path)
            .map_err(|error| format!("Failed to read encoded replay segment: {error}"))?;
        let result = {
            let mut ring = ring
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let handle = ring
                .acquire_write_slot()
                .map_err(|error| format!("Failed to acquire replay slot: {error}"))?;
            ring.commit_closed_gop(handle, &bytes, segment.start_ms, end_ms)
                .map_err(|error| format!("Failed to store encoded replay segment: {error}"))
        };
        let remove_result = std::fs::remove_file(&segment.path);
        result?;
        remove_result
            .map_err(|error| format!("Failed to remove temporary replay segment: {error}"))?;
        Ok(())
    }

    fn run_capture(
        stop: Arc<AtomicBool>,
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
        game_audio: bool,
        microphone: bool,
        ready: mpsc::SyncSender<Result<(), String>>,
    ) -> Result<(), String> {
        let audio_enabled = game_audio || microphone;
        let mut audio_capture = if audio_enabled {
            Some(crate::capture::audio::WasapiAudioCapture::start(
                game_audio,
                microphone,
            ))
        } else {
            None
        };
        let monitor = Monitor::primary().map_err(|error| {
            format!("Could not find a primary display for DXGI capture: {error}")
        })?;
        let width = monitor
            .width()
            .map_err(|error| format!("Could not read display width: {error}"))?;
        let height = monitor
            .height()
            .map_err(|error| format!("Could not read display height: {error}"))?;
        let mut duplication =
            DxgiDuplicationApi::new_options(monitor, &[DxgiDuplicationFormat::Bgra8]).map_err(
                |error| format!("DXGI Desktop Duplication initialization failed: {error}"),
            )?;
        let root = {
            let ring = ring
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            ring.root().to_path_buf()
        };
        let session_start = Instant::now();
        let mut segment_index = 0u64;
        let mut segment = match create_segment(
            &root,
            segment_index,
            width,
            height,
            fps,
            bitrate,
            0,
            audio_enabled,
        ) {
            Ok(segment) => segment,
            Err(error) => {
                let _ = ready.send(Err(error.clone()));
                return Err(error);
            }
        };
        if ready.send(Ok(())).is_err() {
            return Err("Replay start request was cancelled".to_string());
        }

        let frame_interval = Duration::from_secs_f64(1.0 / fps.max(1) as f64);
        let mut next_frame = Instant::now();
        let mut packed = Vec::new();
        let mut last_frame = Vec::new();
        let mut row_scratch = Vec::new();
        let mut consecutive_capture_errors = 0u32;

        while !stop.load(Ordering::Acquire) {
            match duplication.acquire_next_frame(5) {
                Ok(mut frame) => {
                    if frame.frame_info().LastPresentTime != 0 {
                        let buffer = frame
                            .buffer()
                            .map_err(|error| format!("DXGI frame readback failed: {error}"))?;
                        if buffer.format() != DxgiDuplicationFormat::Bgra8 {
                            return Err("DXGI returned an unsupported pixel format".to_string());
                        }
                        last_frame.clear();
                        last_frame.extend_from_slice(buffer.as_nopadding_buffer(&mut packed));
                        flip_bgra_rows_in_place(&mut last_frame, &mut row_scratch, width, height)?;
                    }
                    consecutive_capture_errors = 0;
                }
                Err(DuplicationError::Timeout) => {}
                Err(DuplicationError::AccessLost) => {
                    duplication =
                        DxgiDuplicationApi::new_options(monitor, &[DxgiDuplicationFormat::Bgra8])
                            .map_err(|error| format!("DXGI capture recovery failed: {error}"))?;
                    continue;
                }
                Err(error) => {
                    consecutive_capture_errors = consecutive_capture_errors.saturating_add(1);
                    if consecutive_capture_errors >= 10 {
                        return Err(format!("DXGI capture failed repeatedly: {error}"));
                    }
                }
            }

            let now = Instant::now();
            if now >= next_frame && !last_frame.is_empty() {
                let elapsed = session_start.elapsed();
                if segment.frame_count == 0 {
                    segment.start_ms = elapsed.as_millis() as u64;
                }
                let seg_elapsed = elapsed.saturating_sub(Duration::from_millis(segment.start_ms));
                let timestamp_100ns = (seg_elapsed.as_nanos() / 100) as i64;
                segment
                    .encoder
                    .send_frame_buffer(&last_frame, timestamp_100ns)
                    .map_err(|error| format!("Media Foundation video encode failed: {error}"))?;
                if let Some(audio) = audio_capture.as_ref() {
                    let audio_frames =
                        (crate::capture::audio::TARGET_SAMPLE_RATE / fps.max(1)) as usize;
                    let pcm = audio.drain_pcm_bytes(audio_frames);
                    if !pcm.is_empty() {
                        let _ = segment.encoder.send_audio_buffer(&pcm, timestamp_100ns);
                    }
                }
                segment.frame_count = segment.frame_count.saturating_add(1);

                if now.duration_since(next_frame) > frame_interval {
                    next_frame = now + frame_interval;
                } else {
                    next_frame += frame_interval;
                }
            }

            if now.duration_since(session_start)
                >= Duration::from_millis(segment.start_ms) + SEGMENT_DURATION
            {
                let end_ms = session_start.elapsed().as_millis() as u64;
                let completed = segment;
                commit_segment(completed, end_ms, &ring)?;
                segment_index = segment_index.saturating_add(1);
                segment = create_segment(
                    &root,
                    segment_index,
                    width,
                    height,
                    fps,
                    bitrate,
                    end_ms,
                    audio_enabled,
                )?;
            }

            thread::sleep(Duration::from_millis(1));
        }

        if let Some(mut audio) = audio_capture.take() {
            audio.stop();
        }
        let end_ms = session_start.elapsed().as_millis() as u64;
        commit_segment(segment, end_ms, &ring)
    }

    fn mux_software_gop(
        frames: &[SoftwareFrame],
        width: u32,
        height: u32,
        fps: u32,
    ) -> Result<Vec<u8>, String> {
        let mut muxer = MuxerBuilder::new(Vec::new())
            .video(VideoCodec::H264, width, height, fps.max(1) as f64)
            .with_fast_start(true)
            .build()
            .map_err(|error| format!("Failed to create software H.264 segment: {error}"))?;
        for frame in frames {
            muxer
                .write_video(frame.timestamp, &frame.data, frame.keyframe)
                .map_err(|error| format!("Failed to mux software H.264 frame: {error}"))?;
        }
        muxer
            .finish_in_place()
            .map_err(|error| format!("Failed to finalize software H.264 segment: {error}"))?;
        Ok(muxer.into_writer())
    }

    fn commit_software_gop(
        frames: &mut Vec<SoftwareFrame>,
        start_ms: u64,
        end_ms: u64,
        width: u32,
        height: u32,
        fps: u32,
        ring: &Arc<Mutex<DiskRing>>,
    ) -> Result<(), String> {
        if frames.is_empty() {
            return Ok(());
        }
        let bytes = mux_software_gop(frames, width, height, fps)?;
        let mut ring = ring
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let handle = ring
            .acquire_write_slot()
            .map_err(|error| format!("Failed to acquire replay slot: {error}"))?;
        ring.commit_closed_gop(handle, &bytes, start_ms, end_ms)
            .map_err(|error| format!("Failed to store software H.264 segment: {error}"))?;
        frames.clear();
        Ok(())
    }

    fn run_software_capture(
        stop: Arc<AtomicBool>,
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
        ready: mpsc::SyncSender<Result<(), String>>,
    ) -> Result<(), String> {
        let monitor = Monitor::primary().map_err(|error| {
            format!("Could not find a primary display for DXGI capture: {error}")
        })?;
        let width = monitor
            .width()
            .map_err(|error| format!("Could not read display width: {error}"))?;
        let height = monitor
            .height()
            .map_err(|error| format!("Could not read display height: {error}"))?;
        if width % 2 != 0 || height % 2 != 0 {
            return Err("Software H.264 fallback requires an even display resolution".to_string());
        }
        let mut duplication =
            DxgiDuplicationApi::new_options(monitor, &[DxgiDuplicationFormat::Bgra8]).map_err(
                |error| format!("DXGI Desktop Duplication initialization failed: {error}"),
            )?;
        let api = OpenH264API::from_source();
        let config = EncoderConfig::new()
            .bitrate(BitRate::from_bps(bitrate))
            .max_frame_rate(FrameRate::from_hz(fps.max(1) as f32))
            .rate_control_mode(RateControlMode::Bitrate)
            .intra_frame_period(IntraFramePeriod::from_num_frames(fps.max(1) * 2))
            .complexity(Complexity::Low)
            .num_threads(2);
        let mut encoder = Encoder::with_api_config(api, config)
            .map_err(|error| format!("OpenH264 software encoder initialization failed: {error}"))?;
        if ready.send(Ok(())).is_err() {
            return Err("Replay start request was cancelled".to_string());
        }

        let session_start = Instant::now();
        let frame_interval = Duration::from_secs_f64(1.0 / fps.max(1) as f64);
        let mut next_frame = Instant::now();
        let mut packed = Vec::new();
        let mut last_frame = Vec::new();
        let mut frames = Vec::with_capacity((fps.max(1) * 2) as usize);
        let mut gop_start_ms = 0u64;
        let mut consecutive_capture_errors = 0u32;

        while !stop.load(Ordering::Acquire) {
            match duplication.acquire_next_frame(5) {
                Ok(mut frame) => {
                    if frame.frame_info().LastPresentTime != 0 {
                        let buffer = frame
                            .buffer()
                            .map_err(|error| format!("DXGI frame readback failed: {error}"))?;
                        if buffer.format() != DxgiDuplicationFormat::Bgra8 {
                            return Err("DXGI returned an unsupported pixel format".to_string());
                        }
                        last_frame.clear();
                        last_frame.extend_from_slice(buffer.as_nopadding_buffer(&mut packed));
                    }
                    consecutive_capture_errors = 0;
                }
                Err(DuplicationError::Timeout) => {}
                Err(DuplicationError::AccessLost) => {
                    duplication =
                        DxgiDuplicationApi::new_options(monitor, &[DxgiDuplicationFormat::Bgra8])
                            .map_err(|error| format!("DXGI capture recovery failed: {error}"))?;
                    continue;
                }
                Err(error) => {
                    consecutive_capture_errors = consecutive_capture_errors.saturating_add(1);
                    if consecutive_capture_errors >= 10 {
                        return Err(format!("DXGI capture failed repeatedly: {error}"));
                    }
                }
            }

            let now = Instant::now();
            if now >= next_frame && !last_frame.is_empty() {
                let elapsed = session_start.elapsed();
                let bgra = BgraSliceU8::new(&last_frame, (width as usize, height as usize));
                let yuv = YUVBuffer::from_bgra8_source(bgra);
                let encoded = encoder
                    .encode(&yuv)
                    .map_err(|error| format!("OpenH264 software encode failed: {error}"))?;
                let keyframe = encoded.frame_type() == FrameType::IDR;
                let data = encoded.to_vec();
                if keyframe && !frames.is_empty() {
                    let end_ms = elapsed.as_millis() as u64;
                    commit_software_gop(
                        &mut frames,
                        gop_start_ms,
                        end_ms,
                        width,
                        height,
                        fps,
                        &ring,
                    )?;
                }
                if keyframe && frames.is_empty() {
                    gop_start_ms = elapsed.as_millis() as u64;
                }
                if !data.is_empty() && (keyframe || !frames.is_empty()) {
                    let frame_pts = if frames.is_empty() {
                        0.0
                    } else {
                        frames.len() as f64 / fps.max(1) as f64
                    };
                    frames.push(SoftwareFrame {
                        timestamp: frame_pts,
                        data,
                        keyframe,
                    });
                }
                if now.duration_since(next_frame) > frame_interval {
                    next_frame = now + frame_interval;
                } else {
                    next_frame += frame_interval;
                }
            }
            thread::sleep(Duration::from_millis(1));
        }

        commit_software_gop(
            &mut frames,
            gop_start_ms,
            session_start.elapsed().as_millis() as u64,
            width,
            height,
            fps,
            &ring,
        )
    }

    pub(super) fn start(
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
        software_encoder: bool,
        game_audio: bool,
        microphone: bool,
    ) -> Result<NativeCapture, String> {
        if software_encoder {
            start_software(ring, fps, bitrate)
        } else {
            start_hardware(ring, fps, bitrate, game_audio, microphone)
        }
    }

    fn start_hardware(
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
        game_audio: bool,
        microphone: bool,
    ) -> Result<NativeCapture, String> {
        let stop = Arc::new(AtomicBool::new(false));
        let worker_stop = stop.clone();
        let (ready_tx, ready_rx) = mpsc::sync_channel(1);
        let worker = thread::Builder::new()
            .name("couchcord-dxgi-capture".to_string())
            .spawn(move || {
                run_capture(
                    worker_stop,
                    ring,
                    fps,
                    bitrate,
                    game_audio,
                    microphone,
                    ready_tx,
                )
            })
            .map_err(|error| format!("Failed to start DXGI capture worker: {error}"))?;

        match ready_rx.recv_timeout(Duration::from_secs(15)) {
            Ok(Ok(())) => Ok(NativeCapture {
                stop,
                worker: Some(worker),
                encoder_name: "Media Foundation H.264".to_string(),
            }),
            Ok(Err(error)) => {
                let _ = worker.join();
                Err(error)
            }
            Err(error) => {
                stop.store(true, Ordering::Release);
                let _ = worker.join();
                Err(format!("Timed out starting native capture: {error}"))
            }
        }
    }

    fn start_software(
        ring: Arc<Mutex<DiskRing>>,
        fps: u32,
        bitrate: u32,
    ) -> Result<NativeCapture, String> {
        let stop = Arc::new(AtomicBool::new(false));
        let worker_stop = stop.clone();
        let (ready_tx, ready_rx) = mpsc::sync_channel(1);
        let worker = thread::Builder::new()
            .name("couchcord-openh264-capture".to_string())
            .spawn(move || run_software_capture(worker_stop, ring, fps, bitrate, ready_tx))
            .map_err(|error| format!("Failed to start OpenH264 capture worker: {error}"))?;
        match ready_rx.recv_timeout(Duration::from_secs(30)) {
            Ok(Ok(())) => Ok(NativeCapture {
                stop,
                worker: Some(worker),
                encoder_name: "OpenH264 software (explicit fallback)".to_string(),
            }),
            Ok(Err(error)) => {
                let _ = worker.join();
                Err(error)
            }
            Err(error) => {
                stop.store(true, Ordering::Release);
                let _ = worker.join();
                Err(format!("Timed out starting OpenH264 capture: {error}"))
            }
        }
    }

    fn flip_bgra_rows_in_place(
        data: &mut [u8],
        row_scratch: &mut Vec<u8>,
        width: u32,
        height: u32,
    ) -> Result<(), String> {
        let row_bytes = (width as usize)
            .checked_mul(4)
            .ok_or_else(|| "Display row size overflow".to_string())?;
        let frame_bytes = row_bytes
            .checked_mul(height as usize)
            .ok_or_else(|| "Display frame size overflow".to_string())?;
        if data.len() < frame_bytes {
            return Err("DXGI returned an incomplete frame".to_string());
        }
        row_scratch.resize(row_bytes, 0);
        for top in 0..height as usize / 2 {
            let bottom = height as usize - top - 1;
            let top_offset = top * row_bytes;
            let bottom_offset = bottom * row_bytes;
            row_scratch.copy_from_slice(&data[top_offset..top_offset + row_bytes]);
            data.copy_within(bottom_offset..bottom_offset + row_bytes, top_offset);
            data[bottom_offset..bottom_offset + row_bytes].copy_from_slice(row_scratch);
        }
        Ok(())
    }
}

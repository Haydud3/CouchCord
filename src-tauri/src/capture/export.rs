use std::fs::OpenOptions;
use std::io::Cursor;
use std::path::{Path, PathBuf};

use mp4::{MediaType, Mp4Reader, TrackType};
use muxide::api::{AacProfile, AudioCodec, MuxerBuilder, VideoCodec};

#[derive(Debug, Clone)]
pub struct SegmentRange {
    pub start_ms: u64,
    pub end_ms: u64,
}

pub fn atomic_export_segments<F>(
    output: &Path,
    segments: &[SegmentRange],
    duration_seconds: u32,
    mut read_segment: F,
) -> Result<PathBuf, String>
where
    F: FnMut(usize) -> Result<Vec<u8>, String>,
{
    if segments.is_empty() {
        return Err("Replay buffer has no completed video segments".to_string());
    }
    if duration_seconds == 0
        || segments
            .iter()
            .any(|segment| segment.end_ms <= segment.start_ms)
    {
        return Err("Replay export has an invalid duration or segment time range".to_string());
    }

    let parent = output
        .parent()
        .ok_or_else(|| "output path has no parent".to_string())?;
    std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let file_name = output.file_name().unwrap_or_default().to_string_lossy();
    let tmp = parent.join(format!(".{file_name}.tmp"));

    let result = (|| {
        write_export(&tmp, segments, duration_seconds, &mut read_segment)?;
        OpenOptions::new()
            .read(true)
            .write(true)
            .open(&tmp)
            .map_err(|error| error.to_string())?
            .sync_all()
            .map_err(|error| error.to_string())?;
        std::fs::rename(&tmp, output).map_err(|error| error.to_string())
    })();
    if let Err(error) = result {
        let _ = std::fs::remove_file(&tmp);
        return Err(error);
    }
    Ok(output.to_path_buf())
}

fn write_export<F>(
    tmp: &Path,
    segments: &[SegmentRange],
    duration_seconds: u32,
    read_segment: &mut F,
) -> Result<(), String>
where
    F: FnMut(usize) -> Result<Vec<u8>, String>,
{
    let first_bytes = read_segment(0)?;
    let first_reader =
        Mp4Reader::read_header(Cursor::new(first_bytes.clone()), first_bytes.len() as u64)
            .map_err(|error| format!("Failed to read first replay segment: {error}"))?;

    let (track_id, width, height, frame_rate, timescale, sps, pps, nal_length_size) = {
        let track = first_reader
            .tracks()
            .values()
            .find(|track| {
                track.track_type().ok() == Some(TrackType::Video)
                    && track.media_type().ok() == Some(MediaType::H264)
            })
            .ok_or_else(|| "Replay segment has no H.264 video track".to_string())?;
        let avc1 = track
            .trak
            .mdia
            .minf
            .stbl
            .stsd
            .avc1
            .as_ref()
            .ok_or_else(|| "Replay segment has no AVC configuration".to_string())?;
        let sps = avc1
            .avcc
            .sequence_parameter_sets
            .first()
            .ok_or_else(|| "Replay segment is missing H.264 SPS".to_string())?
            .bytes
            .clone();
        let pps = avc1
            .avcc
            .picture_parameter_sets
            .first()
            .ok_or_else(|| "Replay segment is missing H.264 PPS".to_string())?
            .bytes
            .clone();
        (
            track.track_id(),
            track.width() as u32,
            track.height() as u32,
            track.frame_rate(),
            track.timescale(),
            sps,
            pps,
            avc1.avcc.length_size_minus_one as usize + 1,
        )
    };

    if width == 0 || height == 0 || timescale == 0 {
        return Err("Replay segment has invalid video geometry or timing".to_string());
    }

    let audio_track_info = first_reader
        .tracks()
        .values()
        .find(|track| {
            track.track_type().ok() == Some(TrackType::Audio)
                && track.media_type().ok() == Some(MediaType::AAC)
        })
        .and_then(|track| {
            let sample_rate = track
                .sample_freq_index()
                .ok()
                .map(|idx| idx.freq())
                .unwrap_or(48_000);
            let channels = track
                .channel_config()
                .ok()
                .map(|cfg| cfg as u16)
                .unwrap_or(2)
                .max(1);
            let timescale = track.timescale();
            if timescale == 0 {
                None
            } else {
                Some((track.track_id(), sample_rate, channels))
            }
        });

    let file = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(tmp)
        .map_err(|error| error.to_string())?;
    let mut builder = MuxerBuilder::new(file).video(
        VideoCodec::H264,
        width,
        height,
        if frame_rate > 0.0 { frame_rate } else { 30.0 },
    );
    if let Some((_, sample_rate, channels)) = audio_track_info {
        builder = builder.audio(AudioCodec::Aac(AacProfile::Lc), sample_rate, channels);
    }
    let mut muxer = builder
        .build()
        .map_err(|error| format!("Failed to create MP4 muxer: {error}"))?;

    let last_end_ms = segments.last().map(|s| s.end_ms).unwrap_or(0);
    let target_start_ms = last_end_ms.saturating_sub(duration_seconds as u64 * 1000);
    let start_idx = segments
        .iter()
        .position(|s| s.end_ms > target_start_ms)
        .unwrap_or(0);
    let anchor_ms = segments[start_idx].start_ms;
    let max_export_sec =
        ((last_end_ms.saturating_sub(anchor_ms) as f64) / 1000.0).max(duration_seconds as f64)
            + 0.05;
    let mut first_keyframe_written = false;
    let mut first_video_pts = 0.0_f64;
    let mut last_dts = -1.0_f64;
    let mut last_audio_pts = -1.0_f64;
    for (segment_index, range) in segments.iter().enumerate().skip(start_idx) {
        let bytes = if segment_index == 0 {
            first_bytes.clone()
        } else {
            read_segment(segment_index)?
        };
        let mut reader = Mp4Reader::read_header(Cursor::new(bytes.clone()), bytes.len() as u64)
            .map_err(|error| format!("Failed to read replay segment: {error}"))?;
        let track = reader
            .tracks()
            .get(&track_id)
            .ok_or_else(|| "Replay segments have incompatible video tracks".to_string())?;
        if track.width() as u32 != width || track.height() as u32 != height {
            return Err(
                "Replay resolution changed; save the buffer after capture restarts".to_string(),
            );
        }
        let sample_count = reader
            .sample_count(track_id)
            .map_err(|error| format!("Failed to inspect replay samples: {error}"))?;
        let segment_timescale = track.timescale();
        if segment_timescale == 0 {
            return Err("Replay segment has invalid video timescale".to_string());
        }
        let segment_offset = range.start_ms.saturating_sub(anchor_ms) as f64 / 1000.0;

        for sample_id in 1..=sample_count {
            let Some(sample) = reader
                .read_sample(track_id, sample_id)
                .map_err(|error| format!("Failed to read replay video sample: {error}"))?
            else {
                continue;
            };
            if !first_keyframe_written && !sample.is_sync {
                continue;
            }

            let mut annex_b = avcc_to_annex_b(&sample.bytes, nal_length_size)?;
            if !first_keyframe_written {
                let mut configured = Vec::with_capacity(sps.len() + pps.len() + annex_b.len() + 8);
                configured.extend_from_slice(&[0, 0, 0, 1]);
                configured.extend_from_slice(&sps);
                configured.extend_from_slice(&[0, 0, 0, 1]);
                configured.extend_from_slice(&pps);
                configured.append(&mut annex_b);
                annex_b = configured;
            }

            let dts = segment_offset + sample.start_time as f64 / segment_timescale as f64;
            let pts = dts + sample.rendering_offset as f64 / segment_timescale as f64;
            if dts <= last_dts || pts < 0.0 || pts >= max_export_sec {
                continue;
            }
            if !first_keyframe_written {
                first_video_pts = pts;
            }
            muxer
                .write_video_with_dts(pts, dts, &annex_b, sample.is_sync)
                .map_err(|error| format!("Failed to mux replay video sample: {error}"))?;
            last_dts = dts;
            first_keyframe_written = true;
        }

        if first_keyframe_written {
            if let Some((audio_tid, sample_rate, channels)) = audio_track_info {
                if let Some(a_track) = reader.tracks().get(&audio_tid) {
                    let a_timescale = a_track.timescale();
                    let a_count = reader.sample_count(audio_tid).unwrap_or(0);
                    if a_timescale > 0 && a_count > 0 {
                        for a_id in 1..=a_count {
                            let Ok(Some(a_sample)) = reader.read_sample(audio_tid, a_id) else {
                                continue;
                            };
                            let a_pts =
                                segment_offset + a_sample.start_time as f64 / a_timescale as f64;
                            if a_pts < first_video_pts
                                || a_pts <= last_audio_pts
                                || a_pts >= max_export_sec
                            {
                                continue;
                            }
                            let adts = wrap_aac_adts(&a_sample.bytes, sample_rate, channels);
                            if muxer.write_audio(a_pts, &adts).is_ok() {
                                last_audio_pts = a_pts;
                            }
                        }
                    }
                }
            }
        }
    }

    if !first_keyframe_written {
        return Err("Replay segments contain no decodable H.264 keyframe".to_string());
    }
    let stats = muxer
        .finish_with_stats()
        .map_err(|error| format!("Failed to finalize replay MP4: {error}"))?;
    if stats.video_frames == 0 {
        return Err("Replay export contained no video frames".to_string());
    }
    Ok(())
}

pub fn trim_mp4_clip(
    src: &Path,
    output: &Path,
    start_sec: f32,
    end_sec: f32,
) -> Result<PathBuf, String> {
    if !start_sec.is_finite() || !end_sec.is_finite() || start_sec < 0.0 || end_sec <= start_sec {
        return Err("Invalid trim range: end must be greater than start".to_string());
    }
    let bytes = std::fs::read(src).map_err(|e| format!("Failed to read clip: {e}"))?;
    let mut reader = Mp4Reader::read_header(Cursor::new(bytes.clone()), bytes.len() as u64)
        .map_err(|e| format!("Failed to parse MP4 clip: {e}"))?;

    let (track_id, width, height, frame_rate, timescale, sps, pps, nal_length_size) = {
        let track = reader
            .tracks()
            .values()
            .find(|t| {
                t.track_type().ok() == Some(TrackType::Video)
                    && t.media_type().ok() == Some(MediaType::H264)
            })
            .ok_or_else(|| "Clip has no H.264 video track".to_string())?;
        let avc1 = track
            .trak
            .mdia
            .minf
            .stbl
            .stsd
            .avc1
            .as_ref()
            .ok_or_else(|| "Clip has no AVC configuration".to_string())?;
        let sps = avc1
            .avcc
            .sequence_parameter_sets
            .first()
            .ok_or_else(|| "Clip missing H.264 SPS".to_string())?
            .bytes
            .clone();
        let pps = avc1
            .avcc
            .picture_parameter_sets
            .first()
            .ok_or_else(|| "Clip missing H.264 PPS".to_string())?
            .bytes
            .clone();
        (
            track.track_id(),
            track.width() as u32,
            track.height() as u32,
            track.frame_rate(),
            track.timescale(),
            sps,
            pps,
            avc1.avcc.length_size_minus_one as usize + 1,
        )
    };

    let audio_info = reader
        .tracks()
        .values()
        .find(|t| {
            t.track_type().ok() == Some(TrackType::Audio)
                && t.media_type().ok() == Some(MediaType::AAC)
        })
        .map(|t| {
            let sr = t.sample_freq_index().ok().map(|i| i.freq()).unwrap_or(48_000);
            let ch = t.channel_config().ok().map(|c| c as u16).unwrap_or(2).max(1);
            (t.track_id(), sr, ch, t.timescale())
        });

    let sample_count = reader
        .sample_count(track_id)
        .map_err(|e| format!("Failed to read video sample count: {e}"))?;
    let mut start_sample_id = 1u32;
    for sid in 1..=sample_count {
        if let Ok(Some(s)) = reader.read_sample(track_id, sid) {
            let t = s.start_time as f64 / timescale.max(1) as f64;
            if s.is_sync && t <= start_sec as f64 {
                start_sample_id = sid;
            }
            if t > start_sec as f64 {
                break;
            }
        }
    }

    let parent = output.parent().ok_or_else(|| "Output path has no parent".to_string())?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let tmp = parent.join(format!(
        ".{}.tmp",
        output.file_name().unwrap_or_default().to_string_lossy()
    ));

    let res = (|| -> Result<(), String> {
        let file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&tmp)
            .map_err(|e| e.to_string())?;
        let mut builder = MuxerBuilder::new(file).video(
            VideoCodec::H264,
            width,
            height,
            if frame_rate > 0.0 { frame_rate } else { 30.0 },
        );
        if let Some((_, sr, ch, _)) = audio_info {
            builder = builder.audio(AudioCodec::Aac(AacProfile::Lc), sr, ch);
        }
        let mut muxer = builder.build().map_err(|e| format!("Trim muxer failed: {e}"))?;

        let mut base_time_sec: Option<f64> = None;
        let mut first_kf = false;
        let mut last_dts = -1.0_f64;
        for sid in start_sample_id..=sample_count {
            let Some(sample) = reader.read_sample(track_id, sid).map_err(|e| e.to_string())? else {
                continue;
            };
            let raw_dts = sample.start_time as f64 / timescale.max(1) as f64;
            let raw_pts = raw_dts + sample.rendering_offset as f64 / timescale.max(1) as f64;
            if raw_pts > end_sec as f64 {
                break;
            }
            if !first_kf && !sample.is_sync {
                continue;
            }
            let anchor = *base_time_sec.get_or_insert(raw_dts);
            let dts = (raw_dts - anchor).max(0.0);
            let pts = (raw_pts - anchor).max(0.0);
            if dts <= last_dts {
                continue;
            }
            let mut annex_b = avcc_to_annex_b(&sample.bytes, nal_length_size)?;
            if !first_kf {
                let mut configured = Vec::with_capacity(sps.len() + pps.len() + annex_b.len() + 8);
                configured.extend_from_slice(&[0, 0, 0, 1]);
                configured.extend_from_slice(&sps);
                configured.extend_from_slice(&[0, 0, 0, 1]);
                configured.extend_from_slice(&pps);
                configured.append(&mut annex_b);
                annex_b = configured;
            }
            muxer
                .write_video_with_dts(pts, dts, &annex_b, sample.is_sync)
                .map_err(|e| format!("Trim video mux failed: {e}"))?;
            last_dts = dts;
            first_kf = true;
        }

        if let (Some(anchor), Some((a_tid, sr, ch, a_ts))) = (base_time_sec, audio_info) {
            if a_ts > 0 {
                let a_count = reader.sample_count(a_tid).unwrap_or(0);
                let mut last_a_pts = -1.0_f64;
                for aid in 1..=a_count {
                    let Ok(Some(a_sample)) = reader.read_sample(a_tid, aid) else {
                        continue;
                    };
                    let raw_pts = a_sample.start_time as f64 / a_ts as f64;
                    if raw_pts < anchor || raw_pts > end_sec as f64 {
                        continue;
                    }
                    let pts = (raw_pts - anchor).max(0.0);
                    if pts <= last_a_pts {
                        continue;
                    }
                    let adts = wrap_aac_adts(&a_sample.bytes, sr, ch);
                    if muxer.write_audio(pts, &adts).is_ok() {
                        last_a_pts = pts;
                    }
                }
            }
        }

        let stats = muxer.finish_with_stats().map_err(|e| format!("Trim finish failed: {e}"))?;
        if stats.video_frames == 0 {
            return Err("Trim range contained no video frames".to_string());
        }
        std::fs::rename(&tmp, output).map_err(|e| e.to_string())?;
        Ok(())
    })();

    if res.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    res.map(|()| output.to_path_buf())
}

fn wrap_aac_adts(raw_aac: &[u8], sample_rate: u32, channels: u16) -> Vec<u8> {
    let freq_idx: u8 = match sample_rate {
        96_000 => 0,
        88_200 => 1,
        64_000 => 2,
        48_000 => 3,
        44_100 => 4,
        32_000 => 5,
        24_000 => 6,
        22_050 => 7,
        16_000 => 8,
        12_000 => 9,
        11_025 => 10,
        8_000 => 11,
        _ => 3,
    };
    let ch = (channels as u8).clamp(1, 7);
    let profile: u8 = 1; // AAC-LC
    let frame_len = (7 + raw_aac.len()) as u16;
    let mut adts = Vec::with_capacity(7 + raw_aac.len());
    adts.push(0xFF);
    adts.push(0xF1);
    adts.push((profile << 6) | ((freq_idx & 0x0F) << 2) | ((ch >> 2) & 0x01));
    adts.push(((ch & 0x03) << 6) | (((frame_len >> 11) & 0x03) as u8));
    adts.push(((frame_len >> 3) & 0xFF) as u8);
    adts.push((((frame_len & 0x07) << 5) as u8) | 0x1F);
    adts.push(0xFC);
    adts.extend_from_slice(raw_aac);
    adts
}

fn avcc_to_annex_b(sample: &[u8], length_size: usize) -> Result<Vec<u8>, String> {
    if !(1..=4).contains(&length_size) {
        return Err("Unsupported H.264 NAL length field".to_string());
    }
    let mut output = Vec::with_capacity(sample.len() + 64);
    let mut cursor = 0usize;
    while cursor < sample.len() {
        let header_end = cursor
            .checked_add(length_size)
            .filter(|end| *end <= sample.len())
            .ok_or_else(|| "Truncated H.264 sample length".to_string())?;
        let mut nal_size = 0usize;
        for byte in &sample[cursor..header_end] {
            nal_size = nal_size
                .checked_mul(256)
                .and_then(|value| value.checked_add(*byte as usize))
                .ok_or_else(|| "H.264 NAL length overflow".to_string())?;
        }
        cursor = header_end;
        let nal_end = cursor
            .checked_add(nal_size)
            .filter(|end| *end <= sample.len())
            .ok_or_else(|| "Truncated H.264 NAL unit".to_string())?;
        if nal_size == 0 {
            return Err("Empty H.264 NAL unit".to_string());
        }
        output.extend_from_slice(&[0, 0, 0, 1]);
        output.extend_from_slice(&sample[cursor..nal_end]);
        cursor = nal_end;
    }
    if output.is_empty() {
        return Err("H.264 sample had no NAL units".to_string());
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::{atomic_export_segments, avcc_to_annex_b, SegmentRange};
    use mp4::Mp4Reader;
    use muxide::api::{MuxerBuilder, VideoCodec};
    use std::fs::{self, File};
    use std::io::Cursor;
    use uuid::Uuid;

    #[test]
    fn converts_length_prefixed_h264_nals_to_annex_b() {
        let sample = [0, 0, 0, 2, 0x65, 0x88, 0, 0, 0, 1, 0x41];
        assert_eq!(
            avcc_to_annex_b(&sample, 4).expect("valid AVCC sample"),
            [0, 0, 0, 1, 0x65, 0x88, 0, 0, 0, 1, 0x41]
        );
    }

    #[test]
    fn rejects_truncated_h264_nal() {
        assert!(avcc_to_annex_b(&[0, 0, 0, 3, 0x65], 4).is_err());
    }

    #[test]
    fn exports_a_valid_mp4_from_a_pinned_segment() {
        let directory = std::env::temp_dir().join(format!("couchcord-export-{}", Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("create test directory");
        let segment_path = directory.join("segment.mp4");
        let mut muxer = MuxerBuilder::new(File::create(&segment_path).expect("create segment"))
            .video(VideoCodec::H264, 640, 480, 30.0)
            .build()
            .expect("create segment muxer");
        let keyframe = decode_hex("000000016742001eda02802d8b110000000168ce3880000000016588842100");
        let p_frame = decode_hex("00000001419a223300");
        muxer
            .write_video(0.0, &keyframe, true)
            .expect("write keyframe");
        muxer
            .write_video(1.0 / 30.0, &p_frame, false)
            .expect("write P-frame");
        muxer.finish().expect("finish segment muxer");

        let segment = fs::read(&segment_path).expect("read segment");
        let output = directory.join("clip.mp4");
        atomic_export_segments(
            &output,
            &[SegmentRange {
                start_ms: 0,
                end_ms: 1000,
            }],
            1,
            |_| Ok(segment.clone()),
        )
        .expect("export valid MP4");

        let clip = fs::read(&output).expect("read exported clip");
        let reader = Mp4Reader::read_header(Cursor::new(clip.clone()), clip.len() as u64)
            .expect("parse exported clip");
        let track_id = reader
            .tracks()
            .values()
            .find(|track| track.track_type().ok() == Some(mp4::TrackType::Video))
            .expect("video track")
            .track_id();
        assert!(reader.sample_count(track_id).expect("sample count") > 0);
        fs::remove_dir_all(directory).expect("remove test directory");
    }

    fn decode_hex(input: &str) -> Vec<u8> {
        input
            .as_bytes()
            .chunks_exact(2)
            .map(|pair| {
                let pair = std::str::from_utf8(pair).expect("valid hex");
                u8::from_str_radix(pair, 16).expect("valid hex")
            })
            .collect()
    }
}

use serde::{Deserialize, Serialize};

use crate::capture::{CaptureItem, CaptureSettings, ReplayStatus};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CaptureBackendKind {
    NativeRust,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSaveRequest {
    pub seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSaveResult {
    pub item: CaptureItem,
    pub duration_ms: u128,
}

pub trait CaptureBackend: Send {
    fn kind(&self) -> CaptureBackendKind;
    fn start(&mut self, seconds: u32) -> Result<ReplayStatus, String>;
    fn stop(&mut self) -> Result<ReplayStatus, String>;
    fn status(&mut self) -> ReplayStatus;
    fn save(&mut self, request: CaptureSaveRequest) -> Result<CaptureSaveResult, String>;
    fn set_paused(&mut self, paused: bool) -> Result<(), String>;
}

pub struct NativeRustBackend;

impl CaptureBackend for NativeRustBackend {
    fn kind(&self) -> CaptureBackendKind {
        CaptureBackendKind::NativeRust
    }

    fn start(&mut self, seconds: u32) -> Result<ReplayStatus, String> {
        crate::capture::start_replay_buffer(seconds)
    }

    fn stop(&mut self) -> Result<ReplayStatus, String> {
        crate::capture::stop_replay_buffer()
    }

    fn status(&mut self) -> ReplayStatus {
        crate::capture::get_replay_status()
    }

    fn save(&mut self, request: CaptureSaveRequest) -> Result<CaptureSaveResult, String> {
        let started = std::time::Instant::now();
        let item = crate::capture::save_replay_now(request.seconds)?;
        Ok(CaptureSaveResult {
            item,
            duration_ms: started.elapsed().as_millis(),
        })
    }

    fn set_paused(&mut self, _paused: bool) -> Result<(), String> {
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureBenchmarkRecord {
    pub scenario: String,
    pub backend: CaptureBackendKind,
    pub resolution: String,
    pub fps: u32,
    pub duration_seconds: u32,
    pub settings: CaptureSettings,
    pub cpu_percent: Option<f64>,
    pub private_working_set_mb: Option<f64>,
    pub gpu_3d_percent: Option<f64>,
    pub gpu_encode_percent: Option<f64>,
    pub disk_mb_per_second: Option<f64>,
    pub capture_fps: Option<f64>,
    pub low_1_percent_fps: Option<f64>,
    pub save_latency_ms: Option<u128>,
    pub av_drift_ms: Option<f64>,
    pub encoder: Option<String>,
    pub hardware_encoder_verified: bool,
    pub notes: String,
}

impl CaptureBenchmarkRecord {
    pub fn baseline(scenario: impl Into<String>, fps: u32, duration_seconds: u32) -> Self {
        let settings = crate::capture::get_capture_settings();
        let status = crate::capture::get_replay_status();
        Self {
            scenario: scenario.into(),
            backend: CaptureBackendKind::NativeRust,
            resolution: "unknown".to_string(),
            fps,
            duration_seconds,
            settings,
            cpu_percent: None,
            private_working_set_mb: None,
            gpu_3d_percent: None,
            gpu_encode_percent: None,
            disk_mb_per_second: None,
            capture_fps: None,
            low_1_percent_fps: None,
            save_latency_ms: None,
            av_drift_ms: None,
            encoder: status.encoder,
            hardware_encoder_verified: false,
            notes: String::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{CaptureBackendKind, CaptureBenchmarkRecord};

    #[test]
    fn benchmark_record_starts_with_native_backend() {
        let record = CaptureBenchmarkRecord::baseline("desktop_idle", 60, 300);
        assert_eq!(record.backend, CaptureBackendKind::NativeRust);
        assert_eq!(record.fps, 60);
        assert_eq!(record.duration_seconds, 300);
        assert_eq!(record.resolution, "unknown");
        assert!(!record.hardware_encoder_verified);
    }
}

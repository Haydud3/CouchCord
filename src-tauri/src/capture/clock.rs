#[cfg(target_os = "windows")]
fn qpc_ticks() -> i64 {
    use windows_sys::Win32::System::Performance::{
        QueryPerformanceCounter, QueryPerformanceFrequency,
    };
    let mut value = 0i64;
    let mut frequency = 0i64;
    unsafe {
        let _ = QueryPerformanceFrequency(&mut frequency);
        let _ = QueryPerformanceCounter(&mut value);
        if frequency > 0 {
            value.saturating_mul(10_000_000).saturating_div(frequency)
        } else {
            value
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn qpc_ticks() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
        .min(i64::MAX as u128) as i64
}

#[derive(Debug, Clone)]
pub struct QpcClock {
    epoch_100ns: i64,
}

impl Default for QpcClock {
    fn default() -> Self {
        Self {
            epoch_100ns: qpc_ticks(),
        }
    }
}

impl QpcClock {
    pub fn now_100ns(&self) -> i64 {
        qpc_ticks().saturating_sub(self.epoch_100ns)
    }

    pub fn reset(&mut self) {
        self.epoch_100ns = qpc_ticks();
    }

    pub fn correction_ms(drift_ms: i64) -> i64 {
        if drift_ms.abs() <= 15 {
            0
        } else if drift_ms.abs() <= 80 {
            drift_ms / 4
        } else {
            drift_ms
        }
    }
}

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use crate::controller_profile::{
    self, GyroAimTrigger, MacroStep, MacroTriggerMode, MappingTargetKind, TouchpadMode,
};
use crate::drivers::{self, OutputMode};

pub const BTN_SOUTH: u32 = 1 << 0;
pub const BTN_EAST: u32 = 1 << 1;
pub const BTN_WEST: u32 = 1 << 2;
pub const BTN_NORTH: u32 = 1 << 3;
pub const BTN_L1: u32 = 1 << 4;
pub const BTN_R1: u32 = 1 << 5;
pub const BTN_L2: u32 = 1 << 6;
pub const BTN_R2: u32 = 1 << 7;
pub const BTN_SHARE: u32 = 1 << 8;
pub const BTN_OPTIONS: u32 = 1 << 9;
pub const BTN_L3: u32 = 1 << 10;
pub const BTN_R3: u32 = 1 << 11;
pub const BTN_DPAD_UP: u32 = 1 << 12;
pub const BTN_DPAD_DOWN: u32 = 1 << 13;
pub const BTN_DPAD_LEFT: u32 = 1 << 14;
pub const BTN_DPAD_RIGHT: u32 = 1 << 15;
pub const BTN_GUIDE: u32 = 1 << 16;
pub const BTN_TOUCHPAD: u32 = 1 << 17;
pub const BTN_MUTE: u32 = 1 << 18;
pub const BTN_TOUCH_LEFT: u32 = 1 << 19;
pub const BTN_TOUCH_RIGHT: u32 = 1 << 20;

const XINPUT_GAMEPAD_GUIDE: u16 = 0x0400;
const GUIDE_LONG_PRESS_MS: u64 = 550;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GyroConfig {
    pub sensitivity: f32,
    pub deadzone: i32,
    pub invert_y: bool,
    pub bias_x: i32,
    pub bias_y: i32,
    pub bias_z: i32,
}

impl Default for GyroConfig {
    fn default() -> Self {
        Self {
            sensitivity: 1.0,
            deadzone: 38,
            invert_y: false,
            bias_x: 0,
            bias_y: 0,
            bias_z: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NativeControllerState {
    pub connected: bool,
    /// Physical controller index assigned by the multi-controller daemon (0-based).
    #[serde(default)]
    pub slot: u32,
    /// Stable key used to bind per-controller profiles (e.g. `hid:vid_...` or `xinput:0`).
    #[serde(default)]
    pub device_key: String,
    pub name: String,
    pub kind: String,
    pub transport: String,
    pub buttons: u32,
    pub lx: f32,
    pub ly: f32,
    pub rx: f32,
    pub ry: f32,
    pub shaped_lx: f32,
    pub shaped_ly: f32,
    pub shaped_rx: f32,
    pub shaped_ry: f32,
    pub l2: f32,
    pub r2: f32,
    pub gyro_x: i32,
    pub gyro_y: i32,
    pub gyro_z: i32,
    pub has_gyro: bool,
    pub touch_active: bool,
    pub touch_count: u8,
    pub touch_x: f32,
    pub touch_y: f32,
    pub battery_percent: Option<u32>,
    pub charging: bool,
    pub air_mouse_active: bool,
    pub active_profile_id: String,
    pub active_profile_name: String,
    pub active_output_mode: OutputMode,
    pub auto_switched_exe: Option<String>,
    pub rumble_left: u8,
    pub rumble_right: u8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GlobalChordEvent {
    ToggleHud,
    ToggleOsk,
    ToggleAirMouse,
    ToggleRadial,
    QuickClip,
    ToggleDrawer,
    ToggleCaptureStudio,
}

static AIR_MOUSE_ACTIVE: AtomicBool = AtomicBool::new(false);
static PHYSICAL_XINPUT_SLOT_MASK: std::sync::atomic::AtomicU32 =
    std::sync::atomic::AtomicU32::new(0);
static DISCORD_SELF_MUTED: AtomicBool = AtomicBool::new(false);
static STREAM_TELEMETRY_ACTIVE: AtomicBool = AtomicBool::new(false);
static VIRTUAL_TARGET_CONNECTED: AtomicBool = AtomicBool::new(false);
static CLOAKED_DEVICE_COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
static ACTIVE_OUTPUT_MODE: Mutex<OutputMode> = Mutex::new(OutputMode::Passthrough);
static TEST_RUMBLE_REQUEST: Mutex<Option<(u8, u8, u64)>> = Mutex::new(None);
static GYRO_CONFIG: Mutex<GyroConfig> = Mutex::new(GyroConfig {
    sensitivity: 1.0,
    deadzone: 38,
    invert_y: false,
    bias_x: 0,
    bias_y: 0,
    bias_z: 0,
});
static LAST_PAD_STATE: Mutex<Option<NativeControllerState>> = Mutex::new(None);
static ALL_PAD_STATES: Mutex<Vec<NativeControllerState>> = Mutex::new(Vec::new());

pub fn set_discord_self_muted(muted: bool) {
    DISCORD_SELF_MUTED.store(muted, Ordering::SeqCst);
}

pub fn get_discord_self_muted() -> bool {
    DISCORD_SELF_MUTED.load(Ordering::SeqCst)
}

pub fn is_air_mouse_active() -> bool {
    AIR_MOUSE_ACTIVE.load(Ordering::Relaxed)
}

pub fn set_telemetry_stream_active(active: bool) {
    STREAM_TELEMETRY_ACTIVE.store(active, Ordering::Relaxed);
}

pub fn trigger_test_rumble(left: u8, right: u8, duration_ms: u64) {
    let until = now_epoch_ms().saturating_add(duration_ms.clamp(60, 2000));
    let mut g = match TEST_RUMBLE_REQUEST.lock() {
        Ok(x) => x,
        Err(p) => p.into_inner(),
    };
    *g = Some((left, right, until));
}

pub fn current_driver_status() -> drivers::DriverStatus {
    let mode = match ACTIVE_OUTPUT_MODE.lock() {
        Ok(g) => *g,
        Err(p) => *p.into_inner(),
    };
    drivers::get_driver_status(
        mode,
        VIRTUAL_TARGET_CONNECTED.load(Ordering::Relaxed),
        CLOAKED_DEVICE_COUNT.load(Ordering::Relaxed),
    )
}

pub fn set_gyro_config(cfg: GyroConfig) {
    let mut guard = match GYRO_CONFIG.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    *guard = GyroConfig {
        sensitivity: cfg.sensitivity.clamp(0.4, 2.5),
        deadzone: cfg.deadzone.clamp(0, 250),
        invert_y: cfg.invert_y,
        bias_x: cfg.bias_x.clamp(-4000, 4000),
        bias_y: cfg.bias_y.clamp(-4000, 4000),
        bias_z: cfg.bias_z.clamp(-4000, 4000),
    };
}

pub fn get_gyro_config() -> GyroConfig {
    match GYRO_CONFIG.lock() {
        Ok(g) => g.clone(),
        Err(p) => p.into_inner().clone(),
    }
}

pub fn get_last_native_controller_state() -> NativeControllerState {
    let mut st = match LAST_PAD_STATE.lock() {
        Ok(g) => g.clone().unwrap_or_default(),
        Err(p) => p.into_inner().clone().unwrap_or_default(),
    };
    if !st.connected {
        st.kind = "none".to_string();
        st.transport = "none".to_string();
    }
    st.air_mouse_active = is_air_mouse_active();
    st
}

pub fn get_all_native_controller_states() -> Vec<NativeControllerState> {
    let air_mouse = is_air_mouse_active();
    let mut guard = match ALL_PAD_STATES.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    for st in guard.iter_mut() {
        st.air_mouse_active = air_mouse;
    }
    guard.clone()
}

pub fn set_all_native_controller_states(mut states: Vec<NativeControllerState>) {
    states.sort_by_key(|s| s.slot);
    let mut guard = match ALL_PAD_STATES.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    *guard = states;
}

fn norm_u8_axis(raw: u8) -> f32 {
    let centered = (raw as f32 - 127.5) / 127.5;
    if centered.abs() < 0.04 {
        0.0
    } else {
        centered.clamp(-1.0, 1.0)
    }
}

fn norm_i16_axis(raw: i16, invert: bool) -> f32 {
    let val = if raw >= 0 {
        raw as f32 / 32767.0
    } else {
        raw as f32 / 32768.0
    };
    let signed = if invert { -val } else { val };
    if signed.abs() < 0.08 {
        0.0
    } else {
        signed.clamp(-1.0, 1.0)
    }
}

fn dpad_hat_to_bits(hat: u8) -> u32 {
    match hat & 0x0f {
        0 => BTN_DPAD_UP,
        1 => BTN_DPAD_UP | BTN_DPAD_RIGHT,
        2 => BTN_DPAD_RIGHT,
        3 => BTN_DPAD_RIGHT | BTN_DPAD_DOWN,
        4 => BTN_DPAD_DOWN,
        5 => BTN_DPAD_DOWN | BTN_DPAD_LEFT,
        6 => BTN_DPAD_LEFT,
        7 => BTN_DPAD_LEFT | BTN_DPAD_UP,
        _ => 0,
    }
}

fn parse_sony_face_and_shoulder(b0: u8, b1: u8) -> u32 {
    let mut buttons = dpad_hat_to_bits(b0 & 0x0f);
    if (b0 & 0x10) != 0 {
        buttons |= BTN_WEST;
    }
    if (b0 & 0x20) != 0 {
        buttons |= BTN_SOUTH;
    }
    if (b0 & 0x40) != 0 {
        buttons |= BTN_EAST;
    }
    if (b0 & 0x80) != 0 {
        buttons |= BTN_NORTH;
    }
    if (b1 & 0x01) != 0 {
        buttons |= BTN_L1;
    }
    if (b1 & 0x02) != 0 {
        buttons |= BTN_R1;
    }
    if (b1 & 0x04) != 0 {
        buttons |= BTN_L2;
    }
    if (b1 & 0x08) != 0 {
        buttons |= BTN_R2;
    }
    if (b1 & 0x10) != 0 {
        buttons |= BTN_SHARE;
    }
    if (b1 & 0x20) != 0 {
        buttons |= BTN_OPTIONS;
    }
    if (b1 & 0x40) != 0 {
        buttons |= BTN_L3;
    }
    if (b1 & 0x80) != 0 {
        buttons |= BTN_R3;
    }
    buttons
}

pub fn parse_dualsense_input_report(
    report: &[u8],
    is_bt: bool,
    name: &str,
) -> Option<NativeControllerState> {
    if report.is_empty() {
        return None;
    }
    let id = report[0];
    // Simple 10-byte Bluetooth fallback before extended 0x31 report activation
    if is_bt && id == 0x01 && report.len() >= 8 && report.len() < 64 {
        let mut buttons = parse_sony_face_and_shoulder(report[5], report[6]);
        if (report[7] & 0x01) != 0 {
            buttons |= BTN_GUIDE;
        }
        if (report[7] & 0x02) != 0 {
            buttons |= BTN_TOUCHPAD;
        }
        return Some(NativeControllerState {
            connected: true,
            name: name.to_string(),
            kind: "dualsense".to_string(),
            transport: "bluetooth".to_string(),
            buttons,
            lx: norm_u8_axis(report[1]),
            ly: norm_u8_axis(report[2]),
            rx: norm_u8_axis(report[3]),
            ry: norm_u8_axis(report[4]),
            l2: if (buttons & BTN_L2) != 0 { 1.0 } else { 0.0 },
            r2: if (buttons & BTN_R2) != 0 { 1.0 } else { 0.0 },
            gyro_x: 0,
            gyro_y: 0,
            gyro_z: 0,
            has_gyro: false,
            battery_percent: None,
            charging: false,
            air_mouse_active: is_air_mouse_active(),
            ..Default::default()
        });
    }

    let off = if id == 0x31 {
        1usize
    } else if id == 0x01 {
        0usize
    } else {
        return None;
    };

    if report.len() < off + 22 {
        return None;
    }

    let mut buttons = parse_sony_face_and_shoulder(report[off + 8], report[off + 9]);
    let b2 = report[off + 10];
    if (b2 & 0x01) != 0 {
        buttons |= BTN_GUIDE;
    }
    if (b2 & 0x02) != 0 {
        buttons |= BTN_TOUCHPAD;
    }
    if (b2 & 0x04) != 0 {
        buttons |= BTN_MUTE;
    }

    let l2_val = report[off + 5] as f32 / 255.0;
    let r2_val = report[off + 6] as f32 / 255.0;
    if l2_val > 0.35 {
        buttons |= BTN_L2;
    }
    if r2_val > 0.35 {
        buttons |= BTN_R2;
    }

    let gyro_x = i16::from_le_bytes([report[off + 16], report[off + 17]]) as i32;
    let gyro_y = i16::from_le_bytes([report[off + 18], report[off + 19]]) as i32;
    let gyro_z = i16::from_le_bytes([report[off + 20], report[off + 21]]) as i32;

    let (battery_percent, charging) = if report.len() > off + 53 {
        let info = crate::system::parse_dualsense_battery_byte(report[off + 53], !is_bt, name);
        (info.percent, info.charging)
    } else {
        (None, false)
    };

    let (touch_active, touch_count, touch_x, touch_y) = if report.len() > off + 40 {
        let f0_active = (report[off + 33] & 0x80) == 0;
        let f1_active = (report[off + 37] & 0x80) == 0;
        let count = (f0_active as u8) + (f1_active as u8);
        if f0_active {
            let x_raw = (((report[off + 35] & 0x0f) as u16) << 8) | (report[off + 34] as u16);
            let y_raw = ((report[off + 36] as u16) << 4) | ((report[off + 35] >> 4) as u16);
            (
                true,
                count,
                (x_raw as f32 / 1920.0).clamp(0.0, 1.0),
                (y_raw as f32 / 1080.0).clamp(0.0, 1.0),
            )
        } else {
            (false, 0, 0.0, 0.0)
        }
    } else {
        (false, 0, 0.0, 0.0)
    };

    Some(NativeControllerState {
        connected: true,
        name: name.to_string(),
        kind: "dualsense".to_string(),
        transport: if is_bt { "bluetooth" } else { "usb" }.to_string(),
        buttons,
        lx: norm_u8_axis(report[off + 1]),
        ly: norm_u8_axis(report[off + 2]),
        rx: norm_u8_axis(report[off + 3]),
        ry: norm_u8_axis(report[off + 4]),
        l2: l2_val,
        r2: r2_val,
        gyro_x,
        gyro_y,
        gyro_z,
        has_gyro: true,
        touch_active,
        touch_count,
        touch_x,
        touch_y,
        battery_percent,
        charging,
        air_mouse_active: is_air_mouse_active(),
        ..Default::default()
    })
}

pub fn parse_ds4_input_report(
    report: &[u8],
    is_bt: bool,
    name: &str,
) -> Option<NativeControllerState> {
    if report.is_empty() {
        return None;
    }
    let id = report[0];
    if is_bt && id == 0x01 && report.len() >= 8 && report.len() < 64 {
        let mut buttons = parse_sony_face_and_shoulder(report[5], report[6]);
        if (report[7] & 0x01) != 0 {
            buttons |= BTN_GUIDE;
        }
        if (report[7] & 0x02) != 0 {
            buttons |= BTN_TOUCHPAD;
        }
        return Some(NativeControllerState {
            connected: true,
            name: name.to_string(),
            kind: "ds4".to_string(),
            transport: "bluetooth".to_string(),
            buttons,
            lx: norm_u8_axis(report[1]),
            ly: norm_u8_axis(report[2]),
            rx: norm_u8_axis(report[3]),
            ry: norm_u8_axis(report[4]),
            l2: if (buttons & BTN_L2) != 0 { 1.0 } else { 0.0 },
            r2: if (buttons & BTN_R2) != 0 { 1.0 } else { 0.0 },
            gyro_x: 0,
            gyro_y: 0,
            gyro_z: 0,
            has_gyro: false,
            battery_percent: None,
            charging: false,
            air_mouse_active: is_air_mouse_active(),
            ..Default::default()
        });
    }

    let off = if id == 0x11 {
        2usize
    } else if id == 0x01 {
        0usize
    } else {
        return None;
    };

    if report.len() < off + 19 {
        return None;
    }

    let mut buttons = parse_sony_face_and_shoulder(report[off + 5], report[off + 6]);
    let b2 = report[off + 7];
    if (b2 & 0x01) != 0 {
        buttons |= BTN_GUIDE;
    }
    if (b2 & 0x02) != 0 {
        buttons |= BTN_TOUCHPAD;
    }

    let l2_val = report[off + 8] as f32 / 255.0;
    let r2_val = report[off + 9] as f32 / 255.0;
    if l2_val > 0.35 {
        buttons |= BTN_L2;
    }
    if r2_val > 0.35 {
        buttons |= BTN_R2;
    }

    let gyro_x = i16::from_le_bytes([report[off + 13], report[off + 14]]) as i32;
    let gyro_y = i16::from_le_bytes([report[off + 15], report[off + 16]]) as i32;
    let gyro_z = i16::from_le_bytes([report[off + 17], report[off + 18]]) as i32;

    let (battery_percent, charging) = if report.len() > off + 30 {
        let info = crate::system::parse_ds4_battery_byte(report[off + 30], !is_bt, name);
        (info.percent, info.charging)
    } else {
        (None, false)
    };

    let (touch_active, touch_count, touch_x, touch_y) = if report.len() > off + 42 {
        let f0_active = (report[off + 35] & 0x80) == 0;
        let f1_active = (report[off + 39] & 0x80) == 0;
        let count = (f0_active as u8) + (f1_active as u8);
        if f0_active {
            let x_raw = (((report[off + 37] & 0x0f) as u16) << 8) | (report[off + 36] as u16);
            let y_raw = ((report[off + 38] as u16) << 4) | ((report[off + 37] >> 4) as u16);
            (
                true,
                count,
                (x_raw as f32 / 1920.0).clamp(0.0, 1.0),
                (y_raw as f32 / 942.0).clamp(0.0, 1.0),
            )
        } else {
            (false, 0, 0.0, 0.0)
        }
    } else {
        (false, 0, 0.0, 0.0)
    };

    Some(NativeControllerState {
        connected: true,
        name: name.to_string(),
        kind: "ds4".to_string(),
        transport: if is_bt { "bluetooth" } else { "usb" }.to_string(),
        buttons,
        lx: norm_u8_axis(report[off + 1]),
        ly: norm_u8_axis(report[off + 2]),
        rx: norm_u8_axis(report[off + 3]),
        ry: norm_u8_axis(report[off + 4]),
        l2: l2_val,
        r2: r2_val,
        gyro_x,
        gyro_y,
        gyro_z,
        has_gyro: true,
        touch_active,
        touch_count,
        touch_x,
        touch_y,
        battery_percent,
        charging,
        air_mouse_active: is_air_mouse_active(),
        ..Default::default()
    })
}

pub fn parse_xinput_raw_state(
    w_buttons: u16,
    lt: u8,
    rt: u8,
    lx: i16,
    ly: i16,
    rx: i16,
    ry: i16,
    name: &str,
) -> NativeControllerState {
    let mut buttons: u32 = 0;
    if (w_buttons & 0x1000) != 0 {
        buttons |= BTN_SOUTH;
    }
    if (w_buttons & 0x2000) != 0 {
        buttons |= BTN_EAST;
    }
    if (w_buttons & 0x4000) != 0 {
        buttons |= BTN_WEST;
    }
    if (w_buttons & 0x8000) != 0 {
        buttons |= BTN_NORTH;
    }
    if (w_buttons & 0x0100) != 0 {
        buttons |= BTN_L1;
    }
    if (w_buttons & 0x0200) != 0 {
        buttons |= BTN_R1;
    }
    if (w_buttons & 0x0020) != 0 {
        buttons |= BTN_SHARE;
    }
    if (w_buttons & 0x0010) != 0 {
        buttons |= BTN_OPTIONS;
    }
    if (w_buttons & 0x0040) != 0 {
        buttons |= BTN_L3;
    }
    if (w_buttons & 0x0080) != 0 {
        buttons |= BTN_R3;
    }
    if (w_buttons & 0x0001) != 0 {
        buttons |= BTN_DPAD_UP;
    }
    if (w_buttons & 0x0002) != 0 {
        buttons |= BTN_DPAD_DOWN;
    }
    if (w_buttons & 0x0004) != 0 {
        buttons |= BTN_DPAD_LEFT;
    }
    if (w_buttons & 0x0008) != 0 {
        buttons |= BTN_DPAD_RIGHT;
    }
    if (w_buttons & XINPUT_GAMEPAD_GUIDE) != 0 {
        buttons |= BTN_GUIDE;
    }

    let l2 = lt as f32 / 255.0;
    let r2 = rt as f32 / 255.0;
    if l2 > 0.35 {
        buttons |= BTN_L2;
    }
    if r2 > 0.35 {
        buttons |= BTN_R2;
    }

    NativeControllerState {
        connected: true,
        name: name.to_string(),
        kind: "xinput".to_string(),
        transport: "xinput".to_string(),
        buttons,
        lx: norm_i16_axis(lx, false),
        ly: norm_i16_axis(ly, true),
        rx: norm_i16_axis(rx, false),
        ry: norm_i16_axis(ry, true),
        l2,
        r2,
        gyro_x: 0,
        gyro_y: 0,
        gyro_z: 0,
        has_gyro: false,
        battery_percent: None,
        charging: false,
        air_mouse_active: is_air_mouse_active(),
        ..Default::default()
    }
}

pub fn pad_activity_score(pad: &NativeControllerState) -> u32 {
    if !pad.connected {
        return 0;
    }
    let mut score = 1u32;
    if pad.buttons != 0 {
        score += 100;
    }
    if pad.rx.abs() > 0.2 || pad.ry.abs() > 0.2 || pad.lx.abs() > 0.2 || pad.ly.abs() > 0.2 {
        score += 40;
    }
    if pad.has_gyro {
        score += 5;
    }
    score
}

pub fn compute_gyro_and_stick_cursor_delta(
    pad: &NativeControllerState,
    cfg: &GyroConfig,
    accum_x: &mut f32,
    accum_y: &mut f32,
) -> (i32, i32) {
    let sens = cfg.sensitivity.clamp(0.4, 2.5);
    let mut fx = 0.0f32;
    let mut fy = 0.0f32;

    if pad.has_gyro {
        let gx = (pad.gyro_x - cfg.bias_x) as f32;
        let gy = (pad.gyro_y - cfg.bias_y) as f32;
        let gz = (pad.gyro_z - cfg.bias_z) as f32;
        // Combine yaw (gy) + mild roll (gz * 0.25) for comfortable natural wrist pointing
        let yaw = -(gy + gz * 0.25);
        let pitch = if cfg.invert_y { gx } else { -gx };
        let mag = (yaw * yaw + pitch * pitch).sqrt();
        let dz = cfg.deadzone.max(0) as f32;
        if mag > dz {
            let active_mag = mag - dz;
            let scale = (active_mag / mag) * 0.026 * sens;
            fx += yaw * scale;
            fy += pitch * scale;
        }
    }

    // Right-stick precision/fallback works alongside gyro or standalone on Xbox/XInput
    let r_mag = (pad.rx * pad.rx + pad.ry * pad.ry).sqrt();
    let r_dz = 0.22f32;
    if r_mag > r_dz {
        let norm = ((r_mag - r_dz) / (1.0 - r_dz)).clamp(0.0, 1.0);
        let speed = (0.35 * norm + 0.65 * norm * norm) * 20.0 * sens;
        fx += (pad.rx / r_mag) * speed;
        fy += (pad.ry / r_mag) * speed;
    }

    *accum_x += fx;
    *accum_y += fy;
    let dx = accum_x.trunc() as i32;
    let dy = accum_y.trunc() as i32;
    *accum_x -= dx as f32;
    *accum_y -= dy as f32;
    (dx, dy)
}

#[derive(Debug, Default)]
pub struct ChordTracker {
    prev_buttons: u32,
    guide_down_ms: Option<u64>,
    guide_chord_consumed: bool,
    guide_long_press_suppressed: bool,
    prev_air_chord: bool,
    share_chord_consumed: bool,
}

impl ChordTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn update(&mut self, buttons: u32, now_ms: u64) -> Option<GlobalChordEvent> {
        let just_pressed = buttons & !self.prev_buttons;
        let just_released = self.prev_buttons & !buttons;
        let guide_down = (buttons & BTN_GUIDE) != 0;
        let guide_was_down = (self.prev_buttons & BTN_GUIDE) != 0;
        let share_down = (buttons & BTN_SHARE) != 0;

        if share_down && (guide_down || (buttons & (BTN_L1 | BTN_R1)) != 0) {
            self.share_chord_consumed = true;
        }

        let mut emitted: Option<GlobalChordEvent> = None;

        if guide_down && !guide_was_down {
            self.guide_down_ms = Some(now_ms);
            self.guide_chord_consumed = false;
            self.guide_long_press_suppressed = (buttons & !BTN_GUIDE) != 0;
        } else if !guide_down {
            self.guide_down_ms = None;
            self.guide_chord_consumed = false;
            self.guide_long_press_suppressed = false;
        }

        let air_chord_down = guide_down && (buttons & BTN_L1) != 0 && (buttons & BTN_R1) != 0;
        if air_chord_down && !self.prev_air_chord {
            self.guide_chord_consumed = true;
            self.guide_long_press_suppressed = true;
            emitted = Some(GlobalChordEvent::ToggleAirMouse);
        } else if guide_down && !self.guide_chord_consumed {
            if (buttons & BTN_NORTH) != 0 && (just_pressed & (BTN_GUIDE | BTN_NORTH)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                emitted = Some(GlobalChordEvent::ToggleHud);
            } else if (buttons & BTN_WEST) != 0 && (just_pressed & (BTN_GUIDE | BTN_WEST)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                emitted = Some(GlobalChordEvent::ToggleOsk);
            } else if (buttons & BTN_SOUTH) != 0 && (just_pressed & (BTN_GUIDE | BTN_SOUTH)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                emitted = Some(GlobalChordEvent::ToggleRadial);
            } else if (buttons & BTN_EAST) != 0 && (just_pressed & (BTN_GUIDE | BTN_EAST)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                emitted = Some(GlobalChordEvent::ToggleAirMouse);
            } else if (buttons & BTN_OPTIONS) != 0 && (just_pressed & (BTN_GUIDE | BTN_OPTIONS)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                emitted = Some(GlobalChordEvent::ToggleDrawer);
            } else if (buttons & BTN_SHARE) != 0 && (just_pressed & (BTN_GUIDE | BTN_SHARE)) != 0 {
                self.guide_chord_consumed = true;
                self.guide_long_press_suppressed = true;
                self.share_chord_consumed = true;
                emitted = Some(GlobalChordEvent::ToggleCaptureStudio);
            } else if let Some(down_at) = self.guide_down_ms {
                let any_other = (buttons & !BTN_GUIDE) != 0;
                if any_other {
                    self.guide_long_press_suppressed = true;
                } else if !self.guide_long_press_suppressed
                    && now_ms.saturating_sub(down_at) >= GUIDE_LONG_PRESS_MS
                {
                    self.guide_chord_consumed = true;
                    emitted = Some(GlobalChordEvent::ToggleHud);
                }
            }
        } else if !guide_down
            && (just_released & BTN_SHARE) != 0
            && !self.share_chord_consumed
            && (self.prev_buttons & (BTN_L1 | BTN_R1)) == 0
        {
            emitted = Some(GlobalChordEvent::QuickClip);
        }

        if !share_down {
            self.share_chord_consumed = false;
        }

        self.prev_air_chord = air_chord_down;
        self.prev_buttons = buttons;
        emitted
    }
}

#[derive(Debug, Default)]
pub struct MuteButtonEdge {
    pub prev_mute_down: bool,
    pub last_mute_fire_ms: u64,
}

impl MuteButtonEdge {
    pub fn update(&mut self, connected: bool, buttons: u32, now_ms: u64) -> bool {
        let mute_down = connected && (buttons & BTN_MUTE) != 0;
        let should_fire = mute_down
            && !self.prev_mute_down
            && now_ms.saturating_sub(self.last_mute_fire_ms) >= 250;
        if should_fire {
            self.last_mute_fire_ms = now_ms;
        }
        self.prev_mute_down = mute_down;
        should_fire
    }
}

#[cfg(target_os = "windows")]
mod win_input {
    use super::*;
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        CM_Get_DevNode_Registry_PropertyW, CM_Get_Device_IDW, CM_Get_Parent, CM_Locate_DevNodeW,
        CM_DRP_HARDWAREID, CM_LOCATE_DEVNODE_NORMAL, CR_SUCCESS, SetupDiDestroyDeviceInfoList,
        SetupDiEnumDeviceInterfaces, SetupDiGetClassDevsW, SetupDiGetDeviceInterfaceDetailW,
        DIGCF_DEVICEINTERFACE, DIGCF_PRESENT, SP_DEVICE_INTERFACE_DATA,
        SP_DEVICE_INTERFACE_DETAIL_DATA_W,
    };
    use windows_sys::Win32::Devices::HumanInterfaceDevice::{
        HidD_FreePreparsedData, HidD_GetAttributes, HidD_GetFeature, HidD_GetHidGuid,
        HidD_GetInputReport, HidD_GetPreparsedData, HidD_GetProductString, HidD_SetOutputReport,
        HidP_GetCaps, HIDD_ATTRIBUTES, HIDP_CAPS, HIDP_STATUS_SUCCESS, PHIDP_PREPARSED_DATA,
    };
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_IO_INCOMPLETE, ERROR_IO_PENDING, ERROR_SUCCESS,
        GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, ReadFile, WriteFile, FILE_FLAG_OVERLAPPED, FILE_SHARE_READ, FILE_SHARE_WRITE,
        OPEN_EXISTING,
    };
    use windows_sys::Win32::System::IO::{CancelIo, GetOverlappedResult, OVERLAPPED};
    use windows_sys::Win32::System::Threading::{
        CreateEventW, OpenProcess, QueryFullProcessImageNameW, ResetEvent, WaitForSingleObject,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP,
        MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN,
        MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_WHEEL, MOUSEINPUT,
    };
    use windows_sys::Win32::UI::Input::XboxController::{
        XInputGetBatteryInformation, XInputGetCapabilities, XInputGetState,
        BATTERY_DEVTYPE_GAMEPAD, XINPUT_BATTERY_INFORMATION, XINPUT_CAPABILITIES,
        XINPUT_CAPS_WIRELESS,
        XINPUT_DEVSUBTYPE_ARCADE_PAD, XINPUT_DEVSUBTYPE_ARCADE_STICK, XINPUT_DEVSUBTYPE_DANCE_PAD,
        XINPUT_DEVSUBTYPE_DRUM_KIT, XINPUT_DEVSUBTYPE_FLIGHT_STICK, XINPUT_DEVSUBTYPE_GAMEPAD,
        XINPUT_DEVSUBTYPE_GUITAR, XINPUT_DEVSUBTYPE_GUITAR_ALTERNATE,
        XINPUT_DEVSUBTYPE_GUITAR_BASS, XINPUT_DEVSUBTYPE_WHEEL, XINPUT_FLAG_GAMEPAD, XINPUT_STATE,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryW(lp_lib_file_name: *const u16) -> *mut c_void;
        fn FreeLibrary(h_lib_module: *mut c_void) -> i32;
        fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *mut c_void;
    }

    type XInputGetStateExFn = unsafe extern "system" fn(u32, *mut XINPUT_STATE) -> u32;

    static XINPUT_EX_FN: OnceLock<Option<XInputGetStateExFn>> = OnceLock::new();

    fn resolve_xinput_ex() -> Option<XInputGetStateExFn> {
        *XINPUT_EX_FN.get_or_init(|| {
            for dll in ["xinput1_4.dll", r"C:\Windows\System32\xinput1_4.dll"] {
                let wide: Vec<u16> = dll.encode_utf16().chain(std::iter::once(0)).collect();
                // SAFETY: Valid UTF-16 DLL name; ordinal 100 is documented XInputGetStateEx.
                unsafe {
                    let module = LoadLibraryW(wide.as_ptr());
                    if module.is_null() {
                        continue;
                    }
                    let proc_addr = GetProcAddress(module, 100usize as *const u8);
                    if !proc_addr.is_null() {
                        return Some(std::mem::transmute_copy(&proc_addr));
                    }
                    FreeLibrary(module);
                }
            }
            None
        })
    }

    #[link(name = "hid")]
    extern "system" {
        fn HidD_SetNumInputBuffers(hid_device_object: HANDLE, number_buffers: u32) -> u8;
    }

    /// Detects HID nodes that sit under the ViGEmBus virtual gamepad emulator (e.g. our own
    /// virtual DualShock 4 or a DS4Windows ViGEm pad) so they are never read as physical input.
    pub fn is_vigem_virtual_hid_path(path_str: &str) -> bool {
        let Some(instance_id) = controller_profile::hid_path_to_instance_id(path_str) else {
            return false;
        };
        let wide_id: Vec<u16> = instance_id.encode_utf16().chain(std::iter::once(0)).collect();
        let mut devinst = 0u32;
        // SAFETY: Standard Configuration Manager device-node walk for the HID interface path.
        unsafe {
            if CM_Locate_DevNodeW(&mut devinst, wide_id.as_ptr(), CM_LOCATE_DEVNODE_NORMAL)
                != CR_SUCCESS
            {
                return false;
            }
            for _ in 0..12 {
                let mut name_buf = [0u16; 256];
                if CM_Get_Device_IDW(
                    devinst,
                    name_buf.as_mut_ptr(),
                    name_buf.len() as u32,
                    0,
                ) == CR_SUCCESS
                {
                    let len = name_buf
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(name_buf.len());
                    let id = String::from_utf16_lossy(&name_buf[..len]);
                    if id.to_ascii_lowercase().contains("vigem") {
                        return true;
                    }
                }
                let mut reg_type = 0u32;
                let mut hw_buf = [0u8; 2048];
                let mut hw_len = hw_buf.len() as u32;
                if CM_Get_DevNode_Registry_PropertyW(
                    devinst,
                    CM_DRP_HARDWAREID,
                    &mut reg_type,
                    hw_buf.as_mut_ptr().cast(),
                    &mut hw_len,
                    0,
                ) == CR_SUCCESS
                {
                    let byte_len = (hw_len as usize).min(hw_buf.len());
                    let words: Vec<u16> = hw_buf[..byte_len]
                        .chunks_exact(2)
                        .map(|c| u16::from_le_bytes([c[0], c[1]]))
                        .collect();
                    let ids = String::from_utf16_lossy(&words).to_ascii_lowercase();
                    if ids.contains("vigem") {
                        return true;
                    }
                }
                let mut parent = 0u32;
                if CM_Get_Parent(&mut parent, devinst, 0) != CR_SUCCESS {
                    break;
                }
                devinst = parent;
            }
        }
        false
    }

    pub fn enumerate_hid_interface_paths() -> Vec<String> {
        let mut paths = Vec::new();
        // SAFETY: Standard SetupAPI enumeration of present HID device interfaces.
        unsafe {
            let mut hid_guid: GUID = std::mem::zeroed();
            HidD_GetHidGuid(&mut hid_guid);
            let dev_info = SetupDiGetClassDevsW(
                &hid_guid,
                std::ptr::null(),
                std::ptr::null_mut(),
                DIGCF_PRESENT | DIGCF_DEVICEINTERFACE,
            );
            if dev_info == (INVALID_HANDLE_VALUE as isize) || dev_info == 0 {
                return paths;
            }
            let mut index = 0u32;
            loop {
                let mut iface_data: SP_DEVICE_INTERFACE_DATA = std::mem::zeroed();
                iface_data.cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32;
                if SetupDiEnumDeviceInterfaces(
                    dev_info,
                    std::ptr::null(),
                    &hid_guid,
                    index,
                    &mut iface_data,
                ) == 0
                {
                    break;
                }
                index += 1;

                let mut req_size = 0u32;
                SetupDiGetDeviceInterfaceDetailW(
                    dev_info,
                    &iface_data,
                    std::ptr::null_mut(),
                    0,
                    &mut req_size,
                    std::ptr::null_mut(),
                );
                if req_size < std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32 {
                    continue;
                }
                let words = (req_size as usize).div_ceil(std::mem::size_of::<u64>());
                let mut detail_buf = vec![0u64; words];
                let detail_ptr =
                    detail_buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
                (*detail_ptr).cbSize =
                    std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;
                if SetupDiGetDeviceInterfaceDetailW(
                    dev_info,
                    &iface_data,
                    detail_ptr,
                    req_size,
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                ) == 0
                {
                    continue;
                }
                let path_ptr = std::ptr::addr_of!((*detail_ptr).DevicePath) as *const u16;
                let mut path_len = 0usize;
                while *path_ptr.add(path_len) != 0 {
                    path_len += 1;
                }
                paths.push(String::from_utf16_lossy(std::slice::from_raw_parts(
                    path_ptr, path_len,
                )));
            }
            SetupDiDestroyDeviceInfoList(dev_info);
        }
        paths.sort();
        paths.dedup();
        paths
    }

    pub struct CachedSonyHid {
        handle: HANDLE,
        writable: bool,
        path_key: String,
        name: String,
        instance_id: Option<String>,
        is_dualsense: bool,
        is_bt: bool,
        input_len: usize,
        last_scan_ms: u64,
        bt_seq: u8,
        read_event: HANDLE,
        read_ov: OVERLAPPED,
        read_pending: bool,
        read_buf: Vec<u8>,
        last_valid_state: Option<NativeControllerState>,
    }

    // SAFETY: Raw Win32 file HANDLE owned exclusively by the dedicated controller thread.
    unsafe impl Send for CachedSonyHid {}

    impl CachedSonyHid {
        pub fn new() -> Self {
            Self {
                handle: std::ptr::null_mut(),
                writable: false,
                path_key: String::new(),
                name: String::new(),
                instance_id: None,
                is_dualsense: true,
                is_bt: false,
                input_len: 0,
                last_scan_ms: 0,
                bt_seq: 0,
                read_event: std::ptr::null_mut(),
                read_ov: unsafe { std::mem::zeroed() },
                read_pending: false,
                read_buf: Vec::new(),
                last_valid_state: None,
            }
        }

        pub fn instance_id(&self) -> Option<&str> {
            self.instance_id.as_deref()
        }

        pub fn path_key(&self) -> &str {
            &self.path_key
        }

        pub fn is_closed(&self) -> bool {
            self.handle.is_null() || self.handle == INVALID_HANDLE_VALUE
        }

        fn close(&mut self) {
            if !self.handle.is_null() && self.handle != INVALID_HANDLE_VALUE {
                // SAFETY: Valid open HANDLE owned by this struct.
                unsafe {
                    if self.read_pending {
                        // CancelIo cancels the outstanding overlapped ReadFile; wait for its
                        // completion before freeing the OVERLAPPED/read buffer so the kernel
                        // never writes into released memory.
                        let _ = CancelIo(self.handle);
                        let mut xfer = 0u32;
                        let _ = GetOverlappedResult(self.handle, &self.read_ov, &mut xfer, 1);
                        self.read_pending = false;
                    }
                    CloseHandle(self.handle);
                }
            }
            if !self.read_event.is_null() && self.read_event != INVALID_HANDLE_VALUE {
                unsafe {
                    CloseHandle(self.read_event);
                }
            }
            self.handle = std::ptr::null_mut();
            self.read_event = std::ptr::null_mut();
            self.read_ov = unsafe { std::mem::zeroed() };
            self.read_pending = false;
            self.read_buf.clear();
            self.last_valid_state = None;
            self.input_len = 0;
        }

        fn try_open_candidate_path(&mut self, path_str: &str) -> bool {
            const SONY_VID: u16 = 0x054C;
            let wide_path: Vec<u16> = path_str.encode_utf16().chain(std::iter::once(0)).collect();
            let path_ptr = wide_path.as_ptr();

            // SAFETY: Standard HidD device inspection with overlapped I/O.
            unsafe {
                let mut writable = true;
                let mut handle = CreateFileW(
                    path_ptr,
                    GENERIC_READ | GENERIC_WRITE,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    std::ptr::null(),
                    OPEN_EXISTING,
                    FILE_FLAG_OVERLAPPED,
                    std::ptr::null_mut(),
                );
                if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                    writable = false;
                    handle = CreateFileW(
                        path_ptr,
                        GENERIC_READ,
                        FILE_SHARE_READ | FILE_SHARE_WRITE,
                        std::ptr::null(),
                        OPEN_EXISTING,
                        FILE_FLAG_OVERLAPPED,
                        std::ptr::null_mut(),
                    );
                }
                if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                    writable = false;
                    handle = CreateFileW(
                        path_ptr,
                        0,
                        FILE_SHARE_READ | FILE_SHARE_WRITE,
                        std::ptr::null(),
                        OPEN_EXISTING,
                        FILE_FLAG_OVERLAPPED,
                        std::ptr::null_mut(),
                    );
                }
                if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                    return false;
                }

                let mut attrs = HIDD_ATTRIBUTES {
                    Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32,
                    ..Default::default()
                };
                if HidD_GetAttributes(handle, &mut attrs) != 0 && attrs.VendorID == SONY_VID {
                    let model = match attrs.ProductID {
                        0x0CE6 => Some(("DualSense", true)),
                        0x0DF2 => Some(("DualSense Edge", true)),
                        0x05C4 | 0x09CC => Some(("DualShock 4", false)),
                        _ => None,
                    };
                    if let Some((fallback_name, is_dualsense)) = model {
                        let mut ppd: PHIDP_PREPARSED_DATA = 0;
                        let mut is_gamepad = false;
                        let mut input_len = 0usize;
                        if HidD_GetPreparsedData(handle, &mut ppd) != 0 && ppd != 0 {
                            let mut caps: HIDP_CAPS = std::mem::zeroed();
                            if HidP_GetCaps(ppd, &mut caps) == HIDP_STATUS_SUCCESS {
                                is_gamepad = caps.UsagePage == 0x01
                                    && (caps.Usage == 0x05 || caps.Usage == 0x04);
                                input_len = caps.InputReportByteLength as usize;
                            }
                            HidD_FreePreparsedData(ppd);
                        }

                        if is_gamepad && input_len >= 10 {
                            let _ = HidD_SetNumInputBuffers(handle, 2);
                            let is_bt = input_len != 64;
                            // Enable extended full-sensor/PS-button reports on Bluetooth
                            if is_bt && input_len >= 78 {
                                if is_dualsense {
                                    let mut feat = [0u8; 41];
                                    feat[0] = 0x05;
                                    let _ = HidD_GetFeature(
                                        handle,
                                        feat.as_mut_ptr().cast(),
                                        feat.len() as u32,
                                    );
                                } else {
                                    let mut feat = [0u8; 37];
                                    feat[0] = 0x02;
                                    let _ = HidD_GetFeature(
                                        handle,
                                        feat.as_mut_ptr().cast(),
                                        feat.len() as u32,
                                    );
                                }
                            }

                            let mut prod_buf = [0u16; 128];
                            let prod_name = if HidD_GetProductString(
                                handle,
                                prod_buf.as_mut_ptr().cast(),
                                (prod_buf.len() * 2) as u32,
                            ) != 0
                            {
                                let len = prod_buf
                                    .iter()
                                    .position(|&c| c == 0)
                                    .unwrap_or(prod_buf.len());
                                let s = String::from_utf16_lossy(&prod_buf[..len])
                                    .trim()
                                    .to_string();
                                if s.is_empty() {
                                    fallback_name.to_string()
                                } else {
                                    s
                                }
                            } else {
                                fallback_name.to_string()
                            };

                            // Auto-reset event: waiting on completing I/O clears it, and we also
                            // reset before every ReadFile so a synchronously completed read can
                            // never leave a stale signaled state for the next overlapped request.
                            let read_event = CreateEventW(std::ptr::null(), 0, 0, std::ptr::null());
                            self.handle = handle;
                            self.writable = writable;
                            self.path_key = path_str.to_string();
                            self.name = prod_name;
                            self.instance_id =
                                controller_profile::hid_path_to_instance_id(path_str);
                            self.is_dualsense = is_dualsense;
                            self.is_bt = is_bt;
                            self.input_len = input_len;
                            self.read_event = read_event;
                            self.read_ov = std::mem::zeroed();
                            self.read_ov.hEvent = read_event;
                            self.read_pending = false;
                            self.read_buf = vec![0u8; input_len];
                            self.last_valid_state = None;
                            return true;
                        }
                    }
                }
                CloseHandle(handle);
                false
            }
        }

        pub fn try_open_path(&mut self, target_path: &str) -> bool {
            self.close();
            self.try_open_candidate_path(target_path)
        }

        pub fn try_open_first(&mut self) {
            self.close();
            for path in enumerate_hid_interface_paths() {
                if is_vigem_virtual_hid_path(&path) {
                    continue;
                }
                if self.try_open_candidate_path(&path) {
                    return;
                }
            }
        }

        fn parse_report_slice(&self, report: &[u8]) -> Option<NativeControllerState> {
            if self.is_dualsense {
                parse_dualsense_input_report(report, self.is_bt, &self.name)
            } else {
                parse_ds4_input_report(report, self.is_bt, &self.name)
            }
        }

        fn poll_input_report_fallback(&mut self, now_ms: u64) -> Option<NativeControllerState> {
            let len = self.input_len;
            if len == 0 {
                return None;
            }
            let mut report = vec![0u8; len];
            report[0] = if self.is_bt && len >= 78 {
                if self.is_dualsense {
                    0x31
                } else {
                    0x11
                }
            } else {
                0x01
            };

            // SAFETY: Valid cached HID handle and report buffer sized to exact InputReportByteLength.
            let mut ok = unsafe {
                HidD_GetInputReport(self.handle, report.as_mut_ptr().cast(), len as u32) != 0
            };

            if !ok && self.is_bt && len >= 10 {
                report.fill(0);
                report[0] = 0x01;
                let fallback_len = len.min(64).max(10);
                ok = unsafe {
                    HidD_GetInputReport(
                        self.handle,
                        report.as_mut_ptr().cast(),
                        fallback_len as u32,
                    ) != 0
                };
            }

            if !ok {
                self.close();
                self.last_scan_ms = now_ms;
                return None;
            }

            let parsed = self.parse_report_slice(&report);
            if let Some(ref st) = parsed {
                self.last_valid_state = Some(st.clone());
            }
            parsed
        }

        pub fn poll(&mut self, now_ms: u64) -> Option<NativeControllerState> {
            if self.handle.is_null() {
                if now_ms.saturating_sub(self.last_scan_ms) < 1600 {
                    return None;
                }
                self.last_scan_ms = now_ms;
                self.try_open_first();
                if self.handle.is_null() {
                    return None;
                }
            }

            if self.read_event.is_null() || self.read_buf.len() != self.input_len {
                return self.poll_input_report_fallback(now_ms);
            }

            let mut latest_parsed: Option<NativeControllerState> = None;
            let mut saw_fatal_err = false;

            // Drain up to 16 queued interrupt reports via non-blocking overlapped ReadFile
            // so we always process the freshest low-latency packet.
            unsafe {
                for _ in 0..16 {
                    if self.read_pending {
                        let wait = WaitForSingleObject(self.read_event, 0);
                        if wait != WAIT_OBJECT_0 {
                            break;
                        }
                        let mut xfer = 0u32;
                        let ok = GetOverlappedResult(self.handle, &self.read_ov, &mut xfer, 0);
                        if ok != 0 && xfer > 0 {
                            self.read_pending = false;
                            let slice_len = (xfer as usize).min(self.read_buf.len());
                            if let Some(parsed) = self.parse_report_slice(&self.read_buf[..slice_len]) {
                                latest_parsed = Some(parsed);
                            }
                        } else {
                            let err = GetLastError();
                            if err == ERROR_IO_INCOMPLETE {
                                // Still in flight; keep the pending request for the next poll.
                                break;
                            }
                            self.read_pending = false;
                            saw_fatal_err = true;
                            break;
                        }
                    }

                    ResetEvent(self.read_event);
                    self.read_ov = std::mem::zeroed();
                    self.read_ov.hEvent = self.read_event;
                    let mut read_bytes = 0u32;
                    let ok = ReadFile(
                        self.handle,
                        self.read_buf.as_mut_ptr().cast(),
                        self.read_buf.len() as u32,
                        &mut read_bytes,
                        &mut self.read_ov,
                    );
                    if ok != 0 {
                        if read_bytes > 0 {
                            let slice_len = (read_bytes as usize).min(self.read_buf.len());
                            if let Some(parsed) = self.parse_report_slice(&self.read_buf[..slice_len]) {
                                latest_parsed = Some(parsed);
                            }
                        }
                    } else {
                        let err = GetLastError();
                        if err == ERROR_IO_PENDING {
                            self.read_pending = true;
                            break;
                        } else {
                            saw_fatal_err = true;
                            break;
                        }
                    }
                }
            }

            if saw_fatal_err {
                // Fall back once to exact-length HidD_GetInputReport; if that fails, close cleanly.
                return self.poll_input_report_fallback(now_ms);
            }

            if let Some(parsed) = latest_parsed {
                self.last_valid_state = Some(parsed.clone());
                return Some(parsed);
            }

            self.last_valid_state.clone()
        }

        pub fn send_mute_led_only(&mut self, muted: bool) {
            if !self.is_dualsense || self.handle.is_null() || self.handle == INVALID_HANDLE_VALUE {
                return;
            }
            self.bt_seq = self.bt_seq.wrapping_add(1) & 0x0f;
            let pkt = drivers::build_dualsense_mute_led_report(self.is_bt, self.bt_seq, muted);
            self.write_output_packet(&pkt);
        }

        pub fn send_output(
            &mut self,
            rumble_l: u8,
            rumble_r: u8,
            rgb: [u8; 3],
            player_leds: bool,
            mute_led: Option<bool>,
        ) {
            if self.handle.is_null() || self.handle == INVALID_HANDLE_VALUE {
                return;
            }
            self.bt_seq = self.bt_seq.wrapping_add(1) & 0x0f;
            let leds = if player_leds { 0x04 } else { 0x00 };
            let pkt = if self.is_dualsense {
                drivers::build_dualsense_output_report(
                    self.is_bt,
                    rumble_l,
                    rumble_r,
                    rgb,
                    leds,
                    self.bt_seq,
                    mute_led,
                )
            } else {
                drivers::build_ds4_output_report(self.is_bt, rumble_l, rumble_r, rgb)
            };
            self.write_output_packet(&pkt);
        }

        fn write_output_packet(&self, pkt: &[u8]) {
            // SAFETY: Valid overlapped HID handle with properly framed USB/BT output report.
            unsafe {
                let ok = if self.writable {
                    let evt = CreateEventW(std::ptr::null(), 1, 0, std::ptr::null());
                    if !evt.is_null() {
                        let mut ov: OVERLAPPED = std::mem::zeroed();
                        ov.hEvent = evt;
                        let mut written = 0u32;
                        let w_ok = WriteFile(
                            self.handle,
                            pkt.as_ptr(),
                            pkt.len() as u32,
                            &mut written,
                            &mut ov,
                        );
                        let res = if w_ok != 0 {
                            true
                        } else if GetLastError() == ERROR_IO_PENDING {
                            let mut xfer = 0u32;
                            WaitForSingleObject(evt, 25) == WAIT_OBJECT_0
                                && GetOverlappedResult(self.handle, &ov, &mut xfer, 0) != 0
                        } else {
                            false
                        };
                        CloseHandle(evt);
                        res
                    } else {
                        false
                    }
                } else {
                    false
                };
                if !ok {
                    let _ = HidD_SetOutputReport(
                        self.handle,
                        pkt.as_ptr().cast(),
                        pkt.len() as u32,
                    );
                }
            }
        }
    }

    impl Drop for CachedSonyHid {
        fn drop(&mut self) {
            self.close();
        }
    }

    #[derive(Clone)]
    struct XinputSlotMeta {
        name: String,
        transport: String,
        battery_percent: Option<u32>,
        charging: bool,
        instance_ids: Vec<String>,
    }

    /// Returns HID device instance IDs for a connected XInput slot so HidHide can hide
    /// the physical Xbox pad while a virtual controller is active.
    pub fn xinput_slot_instance_ids(slot: u32) -> Vec<String> {
        let guard = match XINPUT_META.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard
            .as_ref()
            .and_then(|(metas, _, _)| metas.get(slot as usize))
            .and_then(|m| m.as_ref())
            .map(|m| m.instance_ids.clone())
            .unwrap_or_default()
    }

    static XINPUT_META: Mutex<Option<([Option<XinputSlotMeta>; 4], u64, u32)>> = Mutex::new(None);
    static VIRTUAL_X360_ACTIVE: AtomicBool = AtomicBool::new(false);

    pub fn set_virtual_x360_active(active: bool) {
        VIRTUAL_X360_ACTIVE.store(active, Ordering::Relaxed);
    }

    fn xinput_subtype_label(subtype: u8) -> &'static str {
        match subtype {
            XINPUT_DEVSUBTYPE_GAMEPAD => "Gamepad",
            XINPUT_DEVSUBTYPE_WHEEL => "Racing Wheel",
            XINPUT_DEVSUBTYPE_ARCADE_STICK => "Arcade Stick",
            XINPUT_DEVSUBTYPE_FLIGHT_STICK => "Flight Stick",
            XINPUT_DEVSUBTYPE_DANCE_PAD => "Dance Pad",
            XINPUT_DEVSUBTYPE_GUITAR => "Guitar",
            XINPUT_DEVSUBTYPE_GUITAR_ALTERNATE => "Guitar",
            XINPUT_DEVSUBTYPE_GUITAR_BASS => "Bass Guitar",
            XINPUT_DEVSUBTYPE_DRUM_KIT => "Drum Kit",
            XINPUT_DEVSUBTYPE_ARCADE_PAD => "Arcade Pad",
            _ => "Controller",
        }
    }

    struct XboxHidDevice {
        name: String,
        instance_ids: Vec<String>,
    }

    /// Enumerates Microsoft Xbox HID interfaces (VID 045E) so XInput slots can display
    /// their real product model name (Xbox 360, Wireless Controller, Elite, etc.) and so
    /// HidHide can cloak the physical pad when emulating a virtual controller.
    fn scan_xbox_hid_names() -> Vec<XboxHidDevice> {
        let mut found: Vec<(String, String, Vec<String>)> = Vec::new();
        for path in enumerate_hid_interface_paths() {
            if is_vigem_virtual_hid_path(&path) {
                continue;
            }
            let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
            // SAFETY: Query-only HID handle and descriptor inspection.
            unsafe {
                let handle = CreateFileW(
                    wide.as_ptr(),
                    0,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    std::ptr::null(),
                    OPEN_EXISTING,
                    0,
                    std::ptr::null_mut(),
                );
                if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                    continue;
                }
                let mut attrs = HIDD_ATTRIBUTES {
                    Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32,
                    ..Default::default()
                };
                let mut accepted = false;
                if HidD_GetAttributes(handle, &mut attrs) != 0 && attrs.VendorID == 0x045E {
                    let mut ppd: PHIDP_PREPARSED_DATA = 0;
                    let mut is_gamepad = false;
                    if HidD_GetPreparsedData(handle, &mut ppd) != 0 && ppd != 0 {
                        let mut caps: HIDP_CAPS = std::mem::zeroed();
                        if HidP_GetCaps(ppd, &mut caps) == HIDP_STATUS_SUCCESS {
                            is_gamepad = caps.UsagePage == 0x01
                                && (caps.Usage == 0x05 || caps.Usage == 0x04);
                        }
                        HidD_FreePreparsedData(ppd);
                    }
                    if is_gamepad {
                        let mut prod_buf = [0u16; 128];
                        if HidD_GetProductString(
                            handle,
                            prod_buf.as_mut_ptr().cast(),
                            (prod_buf.len() * 2) as u32,
                        ) != 0
                        {
                            let len = prod_buf
                                .iter()
                                .position(|&c| c == 0)
                                .unwrap_or(prod_buf.len());
                            let s = String::from_utf16_lossy(&prod_buf[..len])
                                .trim()
                                .to_string();
                            if !s.is_empty() {
                                // Deduplicate multiple HID interfaces belonging to one physical pad,
                                // while collecting every interface instance ID for HidHide.
                                let key = path
                                    .split("#{")
                                    .next()
                                    .unwrap_or(&path)
                                    .to_string();
                                let instance = controller_profile::hid_path_to_instance_id(&path);
                                if let Some((_, _, ids)) = found.iter_mut().find(|(k, _, _)| *k == key) {
                                    if let Some(id) = instance {
                                        if !ids.contains(&id) {
                                            ids.push(id);
                                        }
                                    }
                                } else {
                                    found.push((
                                        key,
                                        s,
                                        instance.into_iter().collect::<Vec<_>>(),
                                    ));
                                }
                                accepted = true;
                            }
                        }
                    }
                }
                let _ = accepted;
                CloseHandle(handle);
            }
        }
        found.sort_by(|a, b| a.0.cmp(&b.0));
        found
            .into_iter()
            .map(|(_, name, instance_ids)| XboxHidDevice {
                name,
                instance_ids,
            })
            .collect()
    }

    fn refresh_xinput_meta(now_ms: u64, connected_mask: u32) -> [Option<XinputSlotMeta>; 4] {
        {
            let guard = match XINPUT_META.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if let Some((metas, ts, mask)) = guard.as_ref() {
                if *mask == connected_mask
                    && (now_ms.saturating_sub(*ts) < 4000
                        || VIRTUAL_X360_ACTIVE.load(Ordering::Relaxed))
                {
                    return metas.clone();
                }
            }
        }

        // Never pick up our own virtual Xbox 360 HID node as a physical pad.
        let hid_names = if VIRTUAL_X360_ACTIVE.load(Ordering::Relaxed) {
            Vec::new()
        } else {
            scan_xbox_hid_names()
        };
        let mut metas: [Option<XinputSlotMeta>; 4] = Default::default();
        let mut hid_index = 0usize;
        for slot in 0u32..4u32 {
            let mut caps = XINPUT_CAPABILITIES::default();
            let has_caps =
                unsafe { XInputGetCapabilities(slot, XINPUT_FLAG_GAMEPAD, &mut caps) }
                    == ERROR_SUCCESS;
            let mut bat = XINPUT_BATTERY_INFORMATION::default();
            let has_bat = unsafe {
                XInputGetBatteryInformation(slot, BATTERY_DEVTYPE_GAMEPAD, &mut bat)
            } == ERROR_SUCCESS;
            if !has_caps && !has_bat {
                continue;
            }
            if (connected_mask & (1 << slot)) == 0 {
                continue;
            }
            let is_wireless = (caps.Flags & XINPUT_CAPS_WIRELESS) != 0;
            let battery = if has_bat {
                crate::system::parse_xinput_battery(
                    slot,
                    bat.BatteryType,
                    bat.BatteryLevel,
                    is_wireless,
                )
            } else {
                None
            };
            let hid_device = hid_names.get(hid_index);
            let hid_name = hid_device.map(|d| d.name.clone());
            let instance_ids = hid_device
                .map(|d| d.instance_ids.clone())
                .unwrap_or_default();
            if hid_device.is_some() {
                hid_index += 1;
            }
            let fallback = format!(
                "Xbox Controller {} ({})",
                slot + 1,
                xinput_subtype_label(caps.SubType)
            );
            let subtype_name = xinput_subtype_label(caps.SubType);
            let name = hid_name
                .or_else(|| {
                    if subtype_name != "Controller" {
                        Some(format!("Xbox {}", subtype_name))
                    } else {
                        None
                    }
                })
                .unwrap_or(fallback);
            metas[slot as usize] = Some(XinputSlotMeta {
                name,
                transport: if is_wireless { "wireless" } else { "usb" }.to_string(),
                battery_percent: battery.as_ref().and_then(|b| b.percent),
                charging: battery
                    .as_ref()
                    .map(|b| b.charging)
                    .unwrap_or(false)
                    || (is_wireless && has_bat && bat.BatteryType == 1),
                instance_ids,
            });
        }

        {
            let mut guard = match XINPUT_META.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            *guard = Some((metas.clone(), now_ms, connected_mask));
        }
        metas
    }

    pub fn connected_xinput_slots() -> Vec<u32> {
        let ex_fn = resolve_xinput_ex();
        let mut out = Vec::new();
        for slot in 0u32..4u32 {
            let mut st = XINPUT_STATE::default();
            // SAFETY: Standard XInputGetStateEx / XInputGetState poll into stack struct.
            let res = unsafe {
                match ex_fn {
                    Some(f) => f(slot, &mut st),
                    None => XInputGetState(slot, &mut st),
                }
            };
            if res == ERROR_SUCCESS {
                out.push(slot);
            }
        }
        out
    }

    /// Polls every XInput slot so multiple Xbox controllers can be used at once.
    pub fn poll_xinput_slots(now_ms: u64) -> Vec<NativeControllerState> {
        poll_xinput_slots_filtered(now_ms, None)
    }

    /// Polls allowed physical XInput slots, excluding any ViGEm virtual Xbox slots.
    pub fn poll_xinput_slots_filtered(
        now_ms: u64,
        allowed_slots: Option<&std::collections::HashSet<u32>>,
    ) -> Vec<NativeControllerState> {
        let ex_fn = resolve_xinput_ex();
        let mut raw: Vec<(u32, XINPUT_STATE)> = Vec::new();
        let mut connected_mask = 0u32;
        for slot in 0u32..4u32 {
            let mut st = XINPUT_STATE::default();
            // SAFETY: Standard XInputGetStateEx / XInputGetState poll into stack struct.
            let res = unsafe {
                match ex_fn {
                    Some(f) => f(slot, &mut st),
                    None => XInputGetState(slot, &mut st),
                }
            };
            if res == ERROR_SUCCESS {
                if let Some(allowed) = allowed_slots {
                    if !allowed.contains(&slot) {
                        continue;
                    }
                }
                connected_mask |= 1 << slot;
                raw.push((slot, st));
            }
        }
        if raw.is_empty() {
            // Refresh the cache so disconnects are picked up promptly.
            let _ = refresh_xinput_meta(now_ms, 0);
            return Vec::new();
        }
        let metas = refresh_xinput_meta(now_ms, connected_mask);
        let mut out = Vec::with_capacity(raw.len());
        for (slot, st) in raw {
            let meta = metas[slot as usize].clone();
            let name = meta
                .as_ref()
                .map(|m| m.name.clone())
                .unwrap_or_else(|| format!("Xbox Controller {}", slot + 1));
            let mut pad = parse_xinput_raw_state(
                st.Gamepad.wButtons,
                st.Gamepad.bLeftTrigger,
                st.Gamepad.bRightTrigger,
                st.Gamepad.sThumbLX,
                st.Gamepad.sThumbLY,
                st.Gamepad.sThumbRX,
                st.Gamepad.sThumbRY,
                &name,
            );
            pad.slot = slot;
            if let Some(m) = meta {
                pad.name = m.name;
                pad.transport = m.transport;
                pad.battery_percent = m.battery_percent;
                pad.charging = m.charging;
            }
            out.push(pad);
        }
        out
    }

    pub fn poll_all_xinput() -> Option<NativeControllerState> {
        let mask = super::PHYSICAL_XINPUT_SLOT_MASK.load(Ordering::Relaxed);
        if mask == 0 {
            return None;
        }
        let allowed: std::collections::HashSet<u32> =
            (0..4u32).filter(|slot| (mask & (1 << slot)) != 0).collect();
        poll_xinput_slots_filtered(now_epoch_ms(), Some(&allowed))
            .into_iter()
            .max_by_key(pad_activity_score)
    }

    pub fn send_mouse_input(flags: u32, dx: i32, dy: i32, mouse_data: u32) {
        let input = INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dx,
                    dy,
                    mouseData: mouse_data,
                    dwFlags: flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        // SAFETY: Valid single INPUT_MOUSE struct passed to SendInput.
        unsafe {
            let _ = SendInput(1, &input, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub const fn mouse_left_down() -> u32 {
        MOUSEEVENTF_LEFTDOWN
    }
    pub const fn mouse_left_up() -> u32 {
        MOUSEEVENTF_LEFTUP
    }
    pub const fn mouse_right_down() -> u32 {
        MOUSEEVENTF_RIGHTDOWN
    }
    pub const fn mouse_right_up() -> u32 {
        MOUSEEVENTF_RIGHTUP
    }
    pub const fn mouse_move() -> u32 {
        MOUSEEVENTF_MOVE
    }
    pub const fn mouse_wheel() -> u32 {
        MOUSEEVENTF_WHEEL
    }

    pub fn send_vk_key(vk: u16, up: bool) {
        if vk == 0 {
            return;
        }
        let input = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: 0,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        // SAFETY: Valid single INPUT_KEYBOARD passed to SendInput.
        unsafe {
            let _ = SendInput(1, &input, std::mem::size_of::<INPUT>() as i32);
        }
    }

    pub fn foreground_exe_name() -> Option<String> {
        // SAFETY: Reads foreground HWND -> PID -> Process executable filename.
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_null() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == 0 {
                return None;
            }
            let proc_h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if proc_h.is_null() {
                return None;
            }
            let mut buf = [0u16; 512];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(proc_h, 0, buf.as_mut_ptr(), &mut size);
            CloseHandle(proc_h);
            if ok == 0 || size == 0 {
                return None;
            }
            let full = String::from_utf16_lossy(&buf[..size as usize]);
            std::path::Path::new(&full)
                .file_name()
                .map(|f| f.to_string_lossy().to_string())
        }
    }
}

fn vk_from_label(label: &str) -> u16 {
    let t = label.trim();
    if t.len() == 1 {
        let ch = t.chars().next().unwrap_or('\0').to_ascii_uppercase();
        if ch.is_ascii_alphanumeric() {
            return ch as u16;
        }
    }
    if let Some(rest) = t.strip_prefix("VK_") {
        if let Ok(code) = rest.parse::<u16>() {
            return code;
        }
    }
    match t.to_ascii_lowercase().as_str() {
        "enter" | "return" => 0x0D,
        "space" => 0x20,
        "escape" | "esc" => 0x1B,
        "tab" => 0x09,
        "backspace" => 0x08,
        "shift" => 0x10,
        "ctrl" | "control" => 0x11,
        "alt" => 0x12,
        "arrowleft" | "left" => 0x25,
        "arrowup" | "up" => 0x26,
        "arrowright" | "right" => 0x27,
        "arrowdown" | "down" => 0x28,
        "f1" => 0x70,
        "f2" => 0x71,
        "f3" => 0x72,
        "f4" => 0x73,
        "f5" => 0x74,
        "f6" => 0x75,
        "f7" => 0x76,
        "f8" => 0x77,
        "f9" => 0x78,
        "f10" => 0x79,
        "f11" => 0x7A,
        "f12" => 0x7B,
        _ => 0,
    }
}

fn map_button_name_to_bit(name: &str) -> Option<u32> {
    match name.trim().to_ascii_lowercase().as_str() {
        "south" | "cross" | "a" => Some(BTN_SOUTH),
        "east" | "circle" | "b" => Some(BTN_EAST),
        "west" | "square" | "x" => Some(BTN_WEST),
        "north" | "triangle" | "y" => Some(BTN_NORTH),
        "l1" | "lb" => Some(BTN_L1),
        "r1" | "rb" => Some(BTN_R1),
        "l2" | "lt" => Some(BTN_L2),
        "r2" | "rt" => Some(BTN_R2),
        "share" | "back" | "view" => Some(BTN_SHARE),
        "options" | "start" | "menu" => Some(BTN_OPTIONS),
        "l3" | "ls" => Some(BTN_L3),
        "r3" | "rs" => Some(BTN_R3),
        "touch_left" | "touchleft" => Some(BTN_TOUCH_LEFT),
        "touch_right" | "touchright" => Some(BTN_TOUCH_RIGHT),
        "touchpad" => Some(BTN_TOUCHPAD),
        "mute" => Some(BTN_MUTE),
        _ => None,
    }
}

static COUCH_ACTION_HANDLER: std::sync::OnceLock<std::sync::Arc<dyn Fn(&str) + Send + Sync>> =
    std::sync::OnceLock::new();

pub fn set_couch_action_handler<F>(handler: F)
where
    F: Fn(&str) + Send + Sync + 'static,
{
    let _ = COUCH_ACTION_HANDLER.set(std::sync::Arc::new(handler));
}

pub fn dispatch_couch_action(action: &str) {
    if let Some(h) = COUCH_ACTION_HANDLER.get() {
        h(action);
    }
}

pub fn send_vk_tap(vk: u16) {
    #[cfg(target_os = "windows")]
    {
        if vk != 0 {
            win_input::send_vk_key(vk, false);
            std::thread::sleep(std::time::Duration::from_millis(24));
            win_input::send_vk_key(vk, true);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = vk;
    }
}

pub fn send_alt_enter() {
    #[cfg(target_os = "windows")]
    {
        win_input::send_vk_key(0x12, false); // VK_MENU (Alt)
        std::thread::sleep(std::time::Duration::from_millis(16));
        win_input::send_vk_key(0x0D, false); // VK_RETURN (Enter)
        std::thread::sleep(std::time::Duration::from_millis(24));
        win_input::send_vk_key(0x0D, true);
        std::thread::sleep(std::time::Duration::from_millis(16));
        win_input::send_vk_key(0x12, true);
    }
}

#[cfg(target_os = "windows")]
fn validate_macro_application_target(value: &str) -> Result<&str, String> {
    let target = value.trim();
    if target.is_empty() || target.contains('\0') {
        return Err("Application macro needs an executable name or path".to_string());
    }
    let path = std::path::Path::new(target);
    let is_executable = path
        .extension()
        .and_then(|extension| extension.to_str())
        .map(|extension| {
            extension.eq_ignore_ascii_case("exe") || extension.eq_ignore_ascii_case("com")
        })
        .unwrap_or(false);
    if !is_executable {
        return Err("Application macro target must be an .exe or .com executable".to_string());
    }
    if path.is_absolute() {
        if !path.is_file() {
            return Err("Application macro executable was not found".to_string());
        }
    } else if path.components().count() != 1
        || target.chars().any(|ch| {
            !ch.is_ascii_alphanumeric() && !matches!(ch, '_' | '-' | '.' | ' ')
        })
    {
        return Err("Use a bare executable name or an absolute executable path".to_string());
    }
    Ok(target)
}

#[cfg(target_os = "windows")]
fn run_macro_steps_async(steps: Vec<MacroStep>) {
    std::thread::spawn(move || {
        for step in steps {
            match step.action.as_str() {
                "wait_ms" => {
                    let ms = step.value.parse::<u64>().unwrap_or(step.delay_ms as u64).min(2000);
                    std::thread::sleep(std::time::Duration::from_millis(ms));
                }
                "couch_action" => {
                    dispatch_couch_action(&step.value);
                }
                "key_down" => {
                    win_input::send_vk_key(vk_from_label(&step.value), false);
                }
                "key_up" => {
                    win_input::send_vk_key(vk_from_label(&step.value), true);
                }
                "key_tap" => {
                    let vk = vk_from_label(&step.value);
                    win_input::send_vk_key(vk, false);
                    std::thread::sleep(std::time::Duration::from_millis(24));
                    win_input::send_vk_key(vk, true);
                }
                "mouse_click" => {
                    if step.value.eq_ignore_ascii_case("right") {
                        win_input::send_mouse_input(win_input::mouse_right_down(), 0, 0, 0);
                        std::thread::sleep(std::time::Duration::from_millis(24));
                        win_input::send_mouse_input(win_input::mouse_right_up(), 0, 0, 0);
                    } else {
                        win_input::send_mouse_input(win_input::mouse_left_down(), 0, 0, 0);
                        std::thread::sleep(std::time::Duration::from_millis(24));
                        win_input::send_mouse_input(win_input::mouse_left_up(), 0, 0, 0);
                    }
                }
                "launch_application" => {
                    if let Ok(target) = validate_macro_application_target(&step.value) {
                        let _ = std::process::Command::new(target).spawn();
                    }
                }
                _ => {}
            }
            if step.delay_ms > 0 {
                std::thread::sleep(std::time::Duration::from_millis(step.delay_ms.min(1500) as u64));
            }
        }
    });
}

fn to_xusb_buttons(buttons: u32) -> u16 {
    let mut xb = 0u16;
    if (buttons & BTN_DPAD_UP) != 0 { xb |= 0x0001; }
    if (buttons & BTN_DPAD_DOWN) != 0 { xb |= 0x0002; }
    if (buttons & BTN_DPAD_LEFT) != 0 { xb |= 0x0004; }
    if (buttons & BTN_DPAD_RIGHT) != 0 { xb |= 0x0008; }
    if (buttons & BTN_OPTIONS) != 0 { xb |= 0x0010; }
    if (buttons & BTN_SHARE) != 0 { xb |= 0x0020; }
    if (buttons & BTN_L3) != 0 { xb |= 0x0040; }
    if (buttons & BTN_R3) != 0 { xb |= 0x0080; }
    if (buttons & BTN_L1) != 0 { xb |= 0x0100; }
    if (buttons & BTN_R1) != 0 { xb |= 0x0200; }
    if (buttons & BTN_GUIDE) != 0 { xb |= 0x0400; }
    if (buttons & BTN_SOUTH) != 0 { xb |= 0x1000; }
    if (buttons & BTN_EAST) != 0 { xb |= 0x2000; }
    if (buttons & BTN_WEST) != 0 { xb |= 0x4000; }
    if (buttons & BTN_NORTH) != 0 { xb |= 0x8000; }
    xb
}

fn to_ds4_buttons(buttons: u32) -> (u16, u8) {
    let up = (buttons & BTN_DPAD_UP) != 0;
    let down = (buttons & BTN_DPAD_DOWN) != 0;
    let left = (buttons & BTN_DPAD_LEFT) != 0;
    let right = (buttons & BTN_DPAD_RIGHT) != 0;
    let dpad: u16 = match (up, right, down, left) {
        (true, false, false, false) => 0,
        (true, true, false, false) => 1,
        (false, true, false, false) => 2,
        (false, true, true, false) => 3,
        (false, false, true, false) => 4,
        (false, false, true, true) => 5,
        (false, false, false, true) => 6,
        (true, false, false, true) => 7,
        _ => 8,
    };
    let mut b = dpad;
    if (buttons & BTN_WEST) != 0 { b |= 1 << 4; }
    if (buttons & BTN_SOUTH) != 0 { b |= 1 << 5; }
    if (buttons & BTN_EAST) != 0 { b |= 1 << 6; }
    if (buttons & BTN_NORTH) != 0 { b |= 1 << 7; }
    if (buttons & BTN_L1) != 0 { b |= 1 << 8; }
    if (buttons & BTN_R1) != 0 { b |= 1 << 9; }
    if (buttons & BTN_L2) != 0 { b |= 1 << 10; }
    if (buttons & BTN_R2) != 0 { b |= 1 << 11; }
    if (buttons & BTN_SHARE) != 0 { b |= 1 << 12; }
    if (buttons & BTN_OPTIONS) != 0 { b |= 1 << 13; }
    if (buttons & BTN_L3) != 0 { b |= 1 << 14; }
    if (buttons & BTN_R3) != 0 { b |= 1 << 15; }
    let mut special = 0u8;
    if (buttons & BTN_GUIDE) != 0 { special |= 0x01; }
    if (buttons & BTN_TOUCHPAD) != 0 { special |= 0x02; }
    (b, special)
}

fn float_to_i16(v: f32) -> i16 {
    (v.clamp(-1.0, 1.0) * 32767.0).round() as i16
}

fn float_to_u8_axis(v: f32) -> u8 {
    ((v.clamp(-1.0, 1.0) * 127.5) + 127.5).round().clamp(0.0, 255.0) as u8
}

fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[cfg(target_os = "windows")]
pub fn stop_air_mouse() {
    AIR_MOUSE_ACTIVE.store(false, Ordering::SeqCst);
}

#[cfg(not(target_os = "windows"))]
pub fn stop_air_mouse() {
    AIR_MOUSE_ACTIVE.store(false, Ordering::SeqCst);
}

#[cfg(target_os = "windows")]
pub fn start_air_mouse<F>(on_exit: F)
where
    F: FnOnce() + Send + 'static,
{
    if AIR_MOUSE_ACTIVE.swap(true, Ordering::SeqCst) {
        return;
    }

    let _ = std::thread::Builder::new()
        .name("couchcord-air-mouse".to_string())
        .spawn(move || {
            let mut sony_hid = win_input::CachedSonyHid::new();
            let mut prev_south = false;
            let mut prev_west = false;
            let mut prev_east = false;
            let mut prev_guide = false;
            let mut left_held = false;
            let mut right_held = false;
            let mut accum_x = 0.0f32;
            let mut accum_y = 0.0f32;
            let mut exit_cb = Some(on_exit);

            // Seed prev button state briefly so whichever button opened Air Mouse doesn't trigger immediately
            let seed_now = now_epoch_ms();
            let seed_pad = sony_hid
                .poll(seed_now)
                .or_else(win_input::poll_all_xinput)
                .unwrap_or_default();
            if seed_pad.connected {
                prev_south = (seed_pad.buttons & BTN_SOUTH) != 0;
                prev_west = (seed_pad.buttons & BTN_WEST) != 0;
                prev_east = (seed_pad.buttons & BTN_EAST) != 0;
                prev_guide = (seed_pad.buttons & BTN_GUIDE) != 0;
            }

            let started_ms = now_epoch_ms();
            while AIR_MOUSE_ACTIVE.load(Ordering::SeqCst) {
                let now_ms = now_epoch_ms();
                let sony = sony_hid.poll(now_ms);
                let xinput = win_input::poll_all_xinput();
                let pad = match (sony, xinput) {
                    (Some(s), Some(x)) => {
                        if pad_activity_score(&x) > pad_activity_score(&s) + 10 {
                            Some(x)
                        } else {
                            Some(s)
                        }
                    }
                    (Some(s), None) => Some(s),
                    (None, Some(x)) => Some(x),
                    (None, None) => None,
                };

                if let Some(pad) = pad {
                    let south_down = (pad.buttons & BTN_SOUTH) != 0;
                    let west_down = (pad.buttons & BTN_WEST) != 0;
                    let east_down = (pad.buttons & BTN_EAST) != 0;
                    let guide_down = (pad.buttons & BTN_GUIDE) != 0;

                    let allow_exit = now_ms.saturating_sub(started_ms) >= 350;
                    if allow_exit && ((east_down && !prev_east) || (guide_down && !prev_guide)) {
                        AIR_MOUSE_ACTIVE.store(false, Ordering::SeqCst);
                        if left_held {
                            win_input::send_mouse_input(win_input::mouse_left_up(), 0, 0, 0);
                            left_held = false;
                        }
                        if right_held {
                            win_input::send_mouse_input(win_input::mouse_right_up(), 0, 0, 0);
                            right_held = false;
                        }
                        if let Some(cb) = exit_cb.take() {
                            cb();
                        }
                        break;
                    }

                    if south_down && !prev_south {
                        win_input::send_mouse_input(win_input::mouse_left_down(), 0, 0, 0);
                        left_held = true;
                    } else if !south_down && prev_south && left_held {
                        win_input::send_mouse_input(win_input::mouse_left_up(), 0, 0, 0);
                        left_held = false;
                    }

                    if west_down && !prev_west {
                        win_input::send_mouse_input(win_input::mouse_right_down(), 0, 0, 0);
                        right_held = true;
                    } else if !west_down && prev_west && right_held {
                        win_input::send_mouse_input(win_input::mouse_right_up(), 0, 0, 0);
                        right_held = false;
                    }

                    let cfg = get_gyro_config();
                    let (dx, dy) =
                        compute_gyro_and_stick_cursor_delta(&pad, &cfg, &mut accum_x, &mut accum_y);
                    if dx != 0 || dy != 0 {
                        win_input::send_mouse_input(win_input::mouse_move(), dx, dy, 0);
                    }

                    if pad.ly.abs() > 0.25 {
                        let norm = ((pad.ly.abs() - 0.25) / 0.75).clamp(0.0, 1.0);
                        let wheel = (norm * 48.0).round().max(1.0) as i32
                            * if pad.ly < 0.0 { 1 } else { -1 };
                        win_input::send_mouse_input(win_input::mouse_wheel(), 0, 0, wheel as u32);
                    }

                    prev_south = south_down;
                    prev_west = west_down;
                    prev_east = east_down;
                    prev_guide = guide_down;
                }

                std::thread::sleep(std::time::Duration::from_millis(12));
            }

            if left_held {
                win_input::send_mouse_input(win_input::mouse_left_up(), 0, 0, 0);
            }
            if right_held {
                win_input::send_mouse_input(win_input::mouse_right_up(), 0, 0, 0);
            }
        });
}

#[cfg(not(target_os = "windows"))]
pub fn start_air_mouse<F>(_on_exit: F)
where
    F: FnOnce() + Send + 'static,
{
}

pub fn calibrate_gyro_zero_now() -> Result<GyroConfig, String> {
    #[cfg(target_os = "windows")]
    {
        let mut sony = win_input::CachedSonyHid::new();
        let mut sum_x: i64 = 0;
        let mut sum_y: i64 = 0;
        let mut sum_z: i64 = 0;
        let mut count: i64 = 0;

        for _ in 0..32 {
            let now = now_epoch_ms();
            if let Some(pad) = sony.poll(now) {
                if pad.has_gyro {
                    sum_x += pad.gyro_x as i64;
                    sum_y += pad.gyro_y as i64;
                    sum_z += pad.gyro_z as i64;
                    count += 1;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(12));
        }

        let mut cfg = get_gyro_config();
        if count > 0 {
            cfg.bias_x = (sum_x / count) as i32;
            cfg.bias_y = (sum_y / count) as i32;
            cfg.bias_z = (sum_z / count) as i32;
            set_gyro_config(cfg.clone());
            Ok(cfg)
        } else {
            Err("No Sony DualSense or DualShock 4 gyro detected; Right Stick Air Mouse will be used".to_string())
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Gyro calibration is only available on Windows".to_string())
    }
}

/// Starts the zero-setup native controller daemon:
/// - Reads Sony DualSense/DualShock 4 Raw HID and all 4 XInput slots (including Xbox Guide via XInputGetStateEx)
/// - Emits global chords (`PS/Guide + Y/Triangle`, `Hold PS/Guide`, `PS/Guide + X/Square`, `PS/Guide + LB + RB`)
/// - Updates `LAST_PAD_STATE` and pushes live telemetry to the HUD while OOBE / controller tester is active.
#[allow(dead_code)]
fn start_controller_daemon_legacy<C, T, S>(on_chord: C, on_telemetry: T, is_hud_or_oobe_visible: S)
where
    C: Fn(GlobalChordEvent) + Send + 'static,
    T: Fn(&NativeControllerState) + Send + 'static,
    S: Fn() -> bool + Send + 'static,
{
    #[cfg(target_os = "windows")]
    {
        let _ = std::thread::Builder::new()
            .name("couchcord-controller-daemon".to_string())
            .spawn(move || {
                let mut sony = win_input::CachedSonyHid::new();
                let mut vigem = drivers::VigemSession::new();
                let mut chords = ChordTracker::new();
                let mut last_telemetry_ms = 0u64;
                let mut last_emitted_buttons = 0u32;
                let mut last_fg_scan_ms = 0u64;
                let mut last_output_report_ms = 0u64;
                let mut last_synced_mute_led: Option<bool> = None;
                let mut last_mute_led_sync_ms: u64 = 0;
                let mut cached_fg_exe: Option<String> = None;
                let mut prev_mapped_buttons = 0u32;
                let mut mute_edge = MuteButtonEdge::default();
                let mut active_vk_holds: std::collections::HashSet<u16> = std::collections::HashSet::new();
                let mut toggle_macros: std::collections::HashMap<String, bool> = std::collections::HashMap::new();
                let mut prev_touch_active = false;
                let mut prev_touch_x = 0.0f32;
                let mut prev_touch_y = 0.0f32;
                let mut touch_accum_x = 0.0f32;
                let mut touch_accum_y = 0.0f32;
                let mut gyro_aim_accum_x = 0.0f32;
                let mut gyro_aim_accum_y = 0.0f32;
                let mut last_cloaked_id: Option<String> = None;
                let mut last_hidhide_want_cloak = false;
                let mut latest_rumble = (0u8, 0u8);

                loop {
                    let now_ms = now_epoch_ms();
                    let s_pad = sony.poll(now_ms);
                    let x_pad = win_input::poll_all_xinput();

                    let virtual_on = VIRTUAL_TARGET_CONNECTED.load(Ordering::Relaxed);
                    let mut active_pad = match (s_pad, x_pad) {
                        (Some(s), Some(x)) => {
                            if !virtual_on && pad_activity_score(&x) > pad_activity_score(&s) + 10 {
                                x
                            } else {
                                s
                            }
                        }
                        (Some(s), None) => s,
                        (None, Some(x)) if !virtual_on => x,
                        _ => NativeControllerState {
                            connected: false,
                            kind: "none".to_string(),
                            transport: "none".to_string(),
                            air_mouse_active: is_air_mouse_active(),
                            ..Default::default()
                        },
                    };

                    if now_ms.saturating_sub(last_fg_scan_ms) >= 350 {
                        last_fg_scan_ms = now_ms;
                        cached_fg_exe = win_input::foreground_exe_name();
                        controller_profile::set_last_foreground_exe(cached_fg_exe.clone());
                    }

                    let hud_visible = is_hud_or_oobe_visible();
                    let (profile, auto_matched) = controller_profile::resolve_profile_for_foreground_exe(
                        cached_fg_exe.as_deref(),
                        Some(active_pad.kind.as_str()),
                        None,
                    );

                    {
                        let mut m = match ACTIVE_OUTPUT_MODE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *m = profile.output_mode;
                    }

                    // Manage HidHide anti-double-input cloaking & ViGEmBus target lifecycle
                    let air_mouse_now = is_air_mouse_active();
                    let want_virtual = profile.output_mode != OutputMode::Passthrough && active_pad.connected;
                    let want_cloak = active_pad.connected
                        && ((want_virtual && profile.hide_physical_pad) || hud_visible || air_mouse_now);
                    if let Some(inst_id) = sony.instance_id().map(|s| s.to_string()) {
                        if want_cloak != last_hidhide_want_cloak
                            || (want_cloak && last_cloaked_id.as_deref() != Some(&inst_id))
                        {
                            let list = vec![inst_id.clone()];
                            match drivers::hidhide_apply_cloaking(want_cloak, &list) {
                                Ok(count) => {
                                    CLOAKED_DEVICE_COUNT.store(count, Ordering::Relaxed);
                                    last_hidhide_want_cloak = want_cloak;
                                    last_cloaked_id = if want_cloak { Some(inst_id) } else { None };
                                }
                                Err(_) => {
                                    CLOAKED_DEVICE_COUNT.store(0, Ordering::Relaxed);
                                }
                            }
                        }
                    } else if last_hidhide_want_cloak {
                        if let Some(prev_id) = last_cloaked_id.take() {
                            let _ = drivers::hidhide_apply_cloaking(false, &[prev_id]);
                        }
                        CLOAKED_DEVICE_COUNT.store(0, Ordering::Relaxed);
                        last_hidhide_want_cloak = false;
                    }

                    if want_virtual {
                        if vigem.ensure_connected(profile.output_mode).is_ok() {
                            VIRTUAL_TARGET_CONNECTED.store(true, Ordering::Relaxed);
                        } else {
                            VIRTUAL_TARGET_CONNECTED.store(false, Ordering::Relaxed);
                        }
                    } else {
                        if vigem.active_kind().is_some() {
                            vigem.unplug();
                        }
                        VIRTUAL_TARGET_CONNECTED.store(false, Ordering::Relaxed);
                    }

                    // Shape sticks & triggers using pure-Rust DSP
                    let (slx, sly) = controller_profile::shape_stick_pair(
                        active_pad.lx,
                        active_pad.ly,
                        &profile.left_stick,
                    );
                    let (srx, sry) = controller_profile::shape_stick_pair(
                        active_pad.rx,
                        active_pad.ry,
                        &profile.right_stick,
                    );
                    let sl2 = controller_profile::shape_trigger(active_pad.l2, &profile.l2);
                    let sr2 = controller_profile::shape_trigger(active_pad.r2, &profile.r2);

                    active_pad.shaped_lx = slx;
                    active_pad.shaped_ly = sly;
                    active_pad.shaped_rx = srx;
                    active_pad.shaped_ry = sry;
                    active_pad.active_profile_id = profile.id.clone();
                    active_pad.active_profile_name = profile.name.clone();
                    active_pad.active_output_mode = profile.output_mode;
                    active_pad.auto_switched_exe = if auto_matched { cached_fg_exe.clone() } else { None };

                    // DualSense hardware mute button works even while HUD is visible.
                    if mute_edge.update(active_pad.connected, active_pad.buttons, now_ms) {
                        let mut handled_by_rule = false;
                        if let Some(rule) = profile
                            .mappings
                            .iter()
                            .find(|r| r.source.eq_ignore_ascii_case("mute"))
                        {
                            match rule.target_kind {
                                MappingTargetKind::Unbound => {
                                    handled_by_rule = true;
                                }
                                MappingTargetKind::Macro => {
                                    if let Some(mid) = rule.macro_id.as_deref() {
                                        if let Some(mac) = profile.macros.iter().find(|m| m.id == mid) {
                                            run_macro_steps_async(mac.steps.clone());
                                            handled_by_rule = true;
                                        }
                                    }
                                }
                                MappingTargetKind::KeyboardKey => {
                                    let vk = vk_from_label(&rule.target_value);
                                    if vk != 0 {
                                        send_vk_tap(vk);
                                        handled_by_rule = true;
                                    }
                                }
                                _ => {}
                            }
                        }
                        if !handled_by_rule && profile.mute_button_discord {
                            dispatch_couch_action("discord_mute_toggle");
                        }
                    }

                    // Execute game remapping, macros, touchpad mouse & gyro aim ONLY when HUD is not blocking
                    let air_mouse = is_air_mouse_active();
                    if !hud_visible && !air_mouse && active_pad.connected {
                        let mut virtual_buttons = active_pad.buttons;
                        let mut pending_gamepad_or = 0u32;

                        // Pass 1: Clear all mapped source bits and trigger non-gamepad actions.
                        for rule in &profile.mappings {
                            if let Some(src_bit) = map_button_name_to_bit(&rule.source) {
                                let down = (active_pad.buttons & src_bit) != 0;
                                let was_down = (prev_mapped_buttons & src_bit) != 0;

                                match rule.target_kind {
                                    MappingTargetKind::Unbound => {
                                        virtual_buttons &= !src_bit;
                                    }
                                    MappingTargetKind::GamepadButton => {
                                        virtual_buttons &= !src_bit;
                                        if down {
                                            if let Some(dst_bit) = map_button_name_to_bit(&rule.target_value) {
                                                pending_gamepad_or |= dst_bit;
                                            }
                                        }
                                    }
                                    MappingTargetKind::KeyboardKey => {
                                        virtual_buttons &= !src_bit;
                                        let vk = vk_from_label(&rule.target_value);
                                        if down && !was_down && vk != 0 {
                                            win_input::send_vk_key(vk, false);
                                            active_vk_holds.insert(vk);
                                        } else if !down && was_down && vk != 0 {
                                            win_input::send_vk_key(vk, true);
                                            active_vk_holds.remove(&vk);
                                        }
                                    }
                                    MappingTargetKind::MouseButton => {
                                        virtual_buttons &= !src_bit;
                                        let is_right = rule.target_value.to_ascii_lowercase().contains("right");
                                        if down && !was_down {
                                            win_input::send_mouse_input(
                                                if is_right { win_input::mouse_right_down() } else { win_input::mouse_left_down() },
                                                0,
                                                0,
                                                0,
                                            );
                                        } else if !down && was_down {
                                            win_input::send_mouse_input(
                                                if is_right { win_input::mouse_right_up() } else { win_input::mouse_left_up() },
                                                0,
                                                0,
                                                0,
                                            );
                                        }
                                    }
                                    MappingTargetKind::Macro => {
                                        virtual_buttons &= !src_bit;
                                        if down && !was_down {
                                            if let Some(mid) = rule.macro_id.as_deref() {
                                                if let Some(mac) = profile.macros.iter().find(|m| m.id == mid) {
                                                    let allow = match mac.mode {
                                                        MacroTriggerMode::Toggle => {
                                                            let st = toggle_macros.entry(mac.id.clone()).or_insert(false);
                                                            *st = !*st;
                                                            true
                                                        }
                                                        _ => true,
                                                    };
                                                    if allow {
                                                        run_macro_steps_async(mac.steps.clone());
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // Pass 2: OR all remapped gamepad destination bits so swaps (e.g. south <-> east) never collide.
                        virtual_buttons |= pending_gamepad_or;

                        // Touchpad Mouse (1-finger move + 2-finger scroll)
                        if profile.touchpad.mode == TouchpadMode::TouchMouse && active_pad.touch_active {
                            if prev_touch_active {
                                let dx_norm = active_pad.touch_x - prev_touch_x;
                                let dy_norm = active_pad.touch_y - prev_touch_y;
                                if active_pad.touch_count >= 2 && profile.touchpad.two_finger_scroll {
                                    let dir = if profile.touchpad.invert_scroll { -1.0 } else { 1.0 };
                                    let wheel = (dy_norm * -420.0 * dir).round() as i32;
                                    if wheel != 0 {
                                        win_input::send_mouse_input(win_input::mouse_wheel(), 0, 0, wheel as u32);
                                    }
                                } else {
                                    let scale = 960.0 * profile.touchpad.sensitivity.clamp(0.4, 3.0);
                                    touch_accum_x += dx_norm * scale;
                                    touch_accum_y += dy_norm * (scale * 0.6);
                                    let mx = touch_accum_x.trunc() as i32;
                                    let my = touch_accum_y.trunc() as i32;
                                    touch_accum_x -= mx as f32;
                                    touch_accum_y -= my as f32;
                                    if mx != 0 || my != 0 {
                                        win_input::send_mouse_input(win_input::mouse_move(), mx, my, 0);
                                    }
                                }
                            }
                            prev_touch_active = true;
                            prev_touch_x = active_pad.touch_x;
                            prev_touch_y = active_pad.touch_y;
                        } else {
                            prev_touch_active = false;
                        }

                        // Gyro Aim inside games (AlwaysOn / HoldL2 / HoldR1)
                        let gyro_armed = match profile.gyro.trigger {
                            GyroAimTrigger::AlwaysOn => true,
                            GyroAimTrigger::HoldL2 => sl2 > 0.35 || (active_pad.buttons & BTN_L2) != 0,
                            GyroAimTrigger::HoldR1 => (active_pad.buttons & BTN_R1) != 0,
                            GyroAimTrigger::AirMouseOnly => false,
                        };
                        if gyro_armed && active_pad.has_gyro {
                            let mut g_cfg = get_gyro_config();
                            g_cfg.sensitivity = profile.gyro.sensitivity;
                            g_cfg.invert_y = profile.gyro.invert_y;
                            let mut temp_pad = active_pad.clone();
                            temp_pad.rx = 0.0;
                            temp_pad.ry = 0.0;
                            let (dx, dy) = compute_gyro_and_stick_cursor_delta(
                                &temp_pad,
                                &g_cfg,
                                &mut gyro_aim_accum_x,
                                &mut gyro_aim_accum_y,
                            );
                            if dx != 0 || dy != 0 {
                                win_input::send_mouse_input(win_input::mouse_move(), dx, dy, 0);
                            }
                        }

                        prev_mapped_buttons = active_pad.buttons;

                        // Stream Virtual Xbox 360 or Virtual DS4 output report
                        match profile.output_mode {
                            OutputMode::VirtualX360 => {
                                let report = drivers::XusbReport {
                                    buttons: to_xusb_buttons(virtual_buttons),
                                    left_trigger: (sl2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                    right_trigger: (sr2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                    thumb_lx: float_to_i16(slx),
                                    thumb_ly: float_to_i16(-sly),
                                    thumb_rx: float_to_i16(srx),
                                    thumb_ry: float_to_i16(-sry),
                                };
                                let _ = vigem.submit_x360(report);
                                if let Some((l, r)) = vigem.poll_xusb_feedback() {
                                    latest_rumble = (l, r);
                                }
                            }
                            OutputMode::VirtualDs4 => {
                                let (btns, special) = to_ds4_buttons(virtual_buttons);
                                let report = drivers::Ds4Report {
                                    thumb_lx: float_to_u8_axis(slx),
                                    thumb_ly: float_to_u8_axis(sly),
                                    thumb_rx: float_to_u8_axis(srx),
                                    thumb_ry: float_to_u8_axis(sry),
                                    buttons: btns,
                                    special,
                                    trigger_l: (sl2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                    trigger_r: (sr2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                };
                                let _ = vigem.submit_ds4(report);
                            }
                            OutputMode::Passthrough => {
                                latest_rumble = (0, 0);
                            }
                        }
                    } else {
                        // HUD Isolation Gate: release any held virtual keys and send neutral zero to ViGEm target
                        if !active_vk_holds.is_empty() {
                            for vk in active_vk_holds.drain() {
                                win_input::send_vk_key(vk, true);
                            }
                        }
                        prev_mapped_buttons = 0;
                        prev_touch_active = false;
                        match vigem.active_kind() {
                            Some(OutputMode::VirtualX360) => {
                                let _ = vigem.submit_x360(drivers::XusbReport {
                                    buttons: 0,
                                    left_trigger: 0,
                                    right_trigger: 0,
                                    thumb_lx: 0,
                                    thumb_ly: 0,
                                    thumb_rx: 0,
                                    thumb_ry: 0,
                                });
                            }
                            Some(OutputMode::VirtualDs4) => {
                                let _ = vigem.submit_ds4(drivers::Ds4Report {
                                    thumb_lx: 128,
                                    thumb_ly: 128,
                                    thumb_rx: 128,
                                    thumb_ry: 128,
                                    buttons: 8,
                                    special: 0,
                                    trigger_l: 0,
                                    trigger_r: 0,
                                });
                            }
                            _ => {}
                        }
                    }

                    // Compute rumble motors (ViGEm callback scaled by profile OR Test Motor pulse)
                    let mut out_l = ((latest_rumble.0 as u16 * profile.rumble_left_pct as u16) / 100) as u8;
                    let mut out_r = ((latest_rumble.1 as u16 * profile.rumble_right_pct as u16) / 100) as u8;
                    {
                        let mut pulse_g = match TEST_RUMBLE_REQUEST.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        if let Some((pl, pr, until)) = *pulse_g {
                            if now_ms < until {
                                out_l = out_l.max(pl);
                                out_r = out_r.max(pr);
                            } else {
                                *pulse_g = None;
                            }
                        }
                    }
                    active_pad.rumble_left = out_l;
                    active_pad.rumble_right = out_r;

                    // Keep the DualSense profile lightbar applied even while CouchCord's HUD is hidden.
                    // DS4 passthrough retains native-game ownership unless CouchCord otherwise owns the pad.
                    let discord_muted = get_discord_self_muted();
                    let mute_led_changed = last_synced_mute_led != Some(discord_muted);
                    let sync_profile_leds = active_pad.kind == "dualsense"
                        || out_l > 0
                        || out_r > 0
                        || hud_visible
                        || profile.output_mode != OutputMode::Passthrough;
                    if active_pad.connected
                        && sync_profile_leds
                        && (active_pad.kind == "dualsense" || active_pad.kind == "ds4")
                        && (mute_led_changed
                            || out_l > 0
                            || out_r > 0
                            || now_ms.saturating_sub(last_output_report_ms) >= 90)
                    {
                        last_output_report_ms = now_ms;
                        last_synced_mute_led = Some(discord_muted);
                        last_mute_led_sync_ms = now_ms;
                        let rgb = controller_profile::effective_lightbar_rgb(
                            &profile.lightbar,
                            active_pad.battery_percent,
                            active_pad.charging,
                            now_ms,
                        );
                        sony.send_output(
                            out_l,
                            out_r,
                            rgb,
                            profile.lightbar.player_leds,
                            Some(discord_muted),
                        );
                    } else if active_pad.connected
                        && active_pad.kind == "dualsense"
                        && (mute_led_changed || now_ms.saturating_sub(last_mute_led_sync_ms) >= 500)
                    {
                        last_synced_mute_led = Some(discord_muted);
                        last_mute_led_sync_ms = now_ms;
                        sony.send_mute_led_only(discord_muted);
                    }

                    {
                        let mut guard = match LAST_PAD_STATE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *guard = Some(active_pad.clone());
                    }

                    if let Some(ev) = chords.update(active_pad.buttons, now_ms) {
                        if air_mouse && ev != GlobalChordEvent::ToggleAirMouse {
                            // Ignore other chords while Air Mouse is active; PS + Circle toggles Air Mouse off.
                        } else {
                            let chord_source = match ev {
                                GlobalChordEvent::ToggleHud => "ps_north",
                                GlobalChordEvent::ToggleOsk => "ps_west",
                                GlobalChordEvent::ToggleRadial => "ps_south",
                                GlobalChordEvent::ToggleCaptureStudio => "ps_share",
                                GlobalChordEvent::QuickClip => "share",
                                GlobalChordEvent::ToggleDrawer => "ps_options",
                                GlobalChordEvent::ToggleAirMouse => "ps_east",
                            };
                            let mut handled_by_rule = false;
                            if let Some(rule) = profile
                                .mappings
                                .iter()
                                .find(|r| r.source.eq_ignore_ascii_case(chord_source))
                            {
                                match rule.target_kind {
                                    MappingTargetKind::Unbound => {
                                        handled_by_rule = true;
                                    }
                                    MappingTargetKind::Macro => {
                                        if let Some(mid) = rule.macro_id.as_deref() {
                                            if let Some(mac) = profile.macros.iter().find(|m| m.id == mid) {
                                                run_macro_steps_async(mac.steps.clone());
                                                handled_by_rule = true;
                                            }
                                        }
                                    }
                                    MappingTargetKind::KeyboardKey => {
                                        let vk = vk_from_label(&rule.target_value);
                                        if vk != 0 {
                                            send_vk_tap(vk);
                                            handled_by_rule = true;
                                        }
                                    }
                                    _ => {}
                                }
                            }
                            if !handled_by_rule {
                                on_chord(ev);
                            }
                        }
                    }

                    let stream_on = STREAM_TELEMETRY_ACTIVE.load(Ordering::Relaxed);
                    let interval_ms = if hud_visible {
                        16
                    } else if stream_on {
                        40
                    } else {
                        0
                    };
                    let buttons_changed = active_pad.buttons != last_emitted_buttons;
                    if interval_ms > 0
                        && (buttons_changed || now_ms.saturating_sub(last_telemetry_ms) >= interval_ms)
                    {
                        last_telemetry_ms = now_ms;
                        last_emitted_buttons = active_pad.buttons;
                        on_telemetry(&active_pad);
                    }

                    let sleep_ms = if want_virtual || stream_on || hud_visible || air_mouse {
                        4
                    } else {
                        30
                    };
                    std::thread::sleep(std::time::Duration::from_millis(sleep_ms));
                }
            });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (on_chord, on_telemetry, is_hud_or_oobe_visible);
    }
}

#[cfg(target_os = "windows")]
struct SonyHidHub {
    // Boxed so pending overlapped HID reads keep a stable OVERLAPPED address
    // even when more controllers are hot-plugged into the Vec.
    devices: Vec<Box<win_input::CachedSonyHid>>,
    last_scan_ms: u64,
    has_scanned: bool,
}

#[cfg(target_os = "windows")]
impl SonyHidHub {
    fn new() -> Self {
        Self {
            devices: Vec::new(),
            last_scan_ms: 0,
            has_scanned: false,
        }
    }

    fn looks_like_ds4_path(path: &str) -> bool {
        let lower = path.to_ascii_lowercase();
        lower.contains("vid_054c") && (lower.contains("pid_05c4") || lower.contains("pid_09cc"))
    }

    fn rescan(&mut self, now_ms: u64, virtual_ds4_active: bool) {
        if now_ms.saturating_sub(self.last_scan_ms) < 1200 {
            return;
        }
        self.last_scan_ms = now_ms;
        let paths = win_input::enumerate_hid_interface_paths();
        self.devices
            .retain(|d| !d.is_closed() && paths.iter().any(|p| p == d.path_key()));
        for path in paths {
            if self.devices.iter().any(|d| d.path_key() == path) {
                continue;
            }
            // ViGEm virtual controllers (our own DS4 or another tool's) expose HID paths under
            // the ViGEmBus emulator. Skip them structurally so a virtual pad can never shadow
            // or replace the physical controller.
            if win_input::is_vigem_virtual_hid_path(&path) {
                continue;
            }
            // Extra guard for any virtual DS4 path that appears after a virtual target is active.
            if self.has_scanned && virtual_ds4_active && Self::looks_like_ds4_path(&path) {
                continue;
            }
            let mut dev = Box::new(win_input::CachedSonyHid::new());
            if dev.try_open_path(&path) {
                // Prime the first report so hot-plugged pads appear immediately.
                let _ = dev.poll(now_ms);
                self.devices.push(dev);
            }
        }
        self.has_scanned = true;
    }

    fn prune(&mut self) {
        self.devices.retain(|d| !d.is_closed());
    }
}

#[cfg(target_os = "windows")]
struct PadRuntime {
    display_slot: u32,
    serial_no: u32,
    vigem: drivers::VigemSession,
    chords: ChordTracker,
    mute_edge: MuteButtonEdge,
    prev_mapped_buttons: u32,
    active_vk_holds: std::collections::HashSet<u16>,
    toggle_macros: std::collections::HashMap<String, bool>,
    macro_repeat_ms: std::collections::HashMap<String, u64>,
    prev_touch_active: bool,
    prev_touch_x: f32,
    prev_touch_y: f32,
    touch_tap_start_ms: u64,
    touch_tap_travel: f32,
    touch_accum_x: f32,
    touch_accum_y: f32,
    gyro_accum_x: f32,
    gyro_accum_y: f32,
    last_output_report_ms: u64,
    last_synced_mute_led: Option<bool>,
    last_mute_led_sync_ms: u64,
    latest_rumble: (u8, u8),
}

#[cfg(target_os = "windows")]
impl PadRuntime {
    fn new(display_slot: u32, serial_no: u32) -> Self {
        Self {
            display_slot,
            serial_no,
            vigem: drivers::VigemSession::new_with_serial(serial_no),
            chords: ChordTracker::new(),
            mute_edge: MuteButtonEdge::default(),
            prev_mapped_buttons: 0,
            active_vk_holds: std::collections::HashSet::new(),
            toggle_macros: std::collections::HashMap::new(),
            macro_repeat_ms: std::collections::HashMap::new(),
            prev_touch_active: false,
            prev_touch_x: 0.0,
            prev_touch_y: 0.0,
            touch_tap_start_ms: 0,
            touch_tap_travel: 0.0,
            touch_accum_x: 0.0,
            touch_accum_y: 0.0,
            gyro_accum_x: 0.0,
            gyro_accum_y: 0.0,
            last_output_report_ms: 0,
            last_synced_mute_led: None,
            last_mute_led_sync_ms: 0,
            latest_rumble: (0, 0),
        }
    }

    fn release_inputs(&mut self) {
        for vk in self.active_vk_holds.drain() {
            win_input::send_vk_key(vk, true);
        }
        self.prev_mapped_buttons = 0;
        self.prev_touch_active = false;
        self.macro_repeat_ms.clear();
    }

    fn shutdown(&mut self) {
        self.release_inputs();
        self.vigem.unplug();
    }
}

/// Starts the zero-setup native controller daemon with multi-controller support:
/// - Polls every Sony DualSense/DualShock 4 HID gamepad and all 4 XInput slots at once
/// - Assigns each physical pad its own profile, chords, mapping state and virtual ViGEm target
/// - Streams the most-active pad to the HUD as primary telemetry while exposing all pads via
///   `get_all_native_controller_states`.
pub fn start_controller_daemon<C, T, S>(on_chord: C, on_telemetry: T, is_hud_or_oobe_visible: S)
where
    C: Fn(GlobalChordEvent) + Send + 'static,
    T: Fn(&NativeControllerState) + Send + 'static,
    S: Fn() -> bool + Send + 'static,
{
    #[cfg(target_os = "windows")]
    {
        let _ = std::thread::Builder::new()
            .name("couchcord-controller-daemon".to_string())
            .spawn(move || {
                let mut hub = SonyHidHub::new();
                let mut runtimes: std::collections::HashMap<String, PadRuntime> =
                    std::collections::HashMap::new();
                let mut last_telemetry_ms = 0u64;
                let mut last_emitted_buttons = 0u32;
                let mut last_primary_key = String::new();
                let mut last_fg_scan_ms = 0u64;
                let mut cached_fg_exe: Option<String> = None;
                let mut last_cloak_ids: Vec<String> = Vec::new();
                // Tracks physical XInput slots so our own ViGEm virtual Xbox 360 pads
                // (which also appear as XInput devices) are never read back as input.
                let mut allowed_xinput_slots: std::collections::HashSet<u32> =
                    std::collections::HashSet::new();

                loop {
                    let now_ms = now_epoch_ms();
                    if now_ms.saturating_sub(last_fg_scan_ms) >= 350 {
                        last_fg_scan_ms = now_ms;
                        cached_fg_exe = win_input::foreground_exe_name();
                        controller_profile::set_last_foreground_exe(cached_fg_exe.clone());
                    }

                    let virtual_x360_now = runtimes
                        .values()
                        .any(|r| r.vigem.active_kind() == Some(OutputMode::VirtualX360));
                    let virtual_ds4_now = runtimes
                        .values()
                        .any(|r| r.vigem.active_kind() == Some(OutputMode::VirtualDs4));
                    win_input::set_virtual_x360_active(virtual_x360_now);
                    if virtual_x360_now {
                        let present = win_input::connected_xinput_slots();
                        allowed_xinput_slots.retain(|slot| present.contains(slot));
                    } else {
                        for slot in win_input::connected_xinput_slots() {
                            allowed_xinput_slots.insert(slot);
                        }
                    }
                    let mut physical_xinput_mask = 0u32;
                    for slot in &allowed_xinput_slots {
                        if *slot < 32 {
                            physical_xinput_mask |= 1 << *slot;
                        }
                    }
                    PHYSICAL_XINPUT_SLOT_MASK.store(physical_xinput_mask, Ordering::Relaxed);
                    hub.rescan(now_ms, virtual_ds4_now);
                    let hud_visible = is_hud_or_oobe_visible();
                    let air_mouse_now = is_air_mouse_active();
                    let discord_muted = get_discord_self_muted();

                    // Shared rumble test pulse (applied to every connected pad).
                    let mut test_pulse = (0u8, 0u8);
                    {
                        let mut pulse_g = match TEST_RUMBLE_REQUEST.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        if let Some((pl, pr, until)) = *pulse_g {
                            if now_ms < until {
                                test_pulse = (pl, pr);
                            } else {
                                *pulse_g = None;
                            }
                        }
                    }

                    // Gather all physical pads for this cycle.
                    let x_pads = win_input::poll_xinput_slots_filtered(
                        now_ms,
                        Some(&allowed_xinput_slots),
                    );
                    let sony_len = hub.devices.len();
                    let mut entries: Vec<(String, NativeControllerState, Option<usize>)> =
                        Vec::new();
                    for mut pad in x_pads {
                        let slot = pad.slot;
                        if let Some(instance) = win_input::xinput_slot_instance_ids(slot)
                            .into_iter()
                            .next()
                        {
                            pad.device_key = format!("hid:{}", instance.to_ascii_lowercase());
                        } else {
                            pad.device_key = format!("xinput:{slot}");
                        }
                        entries.push((format!("xinput:{slot}"), pad, None));
                    }
                    let mut open_sony_keys: std::collections::HashSet<String> =
                        std::collections::HashSet::new();
                    for idx in 0..sony_len {
                        let key = hub.devices[idx].path_key().to_string();
                        if hub.devices[idx].is_closed() {
                            continue;
                        }
                        open_sony_keys.insert(key.clone());
                        if let Some(mut st) = hub.devices[idx].poll(now_ms) {
                            st.device_key = controller_profile::hid_path_to_instance_id(&key)
                                .map(|instance| format!("hid:{}", instance.to_ascii_lowercase()))
                                .unwrap_or_else(|| key.clone());
                            entries.push((key, st, Some(idx)));
                        }
                    }

                    // Drop runtimes for controllers that were unplugged.
                    let live_keys: std::collections::HashSet<String> = entries
                        .iter()
                        .map(|(k, _, _)| k.clone())
                        .chain(open_sony_keys.iter().cloned())
                        .collect();
                    runtimes.retain(|key, rt| {
                        if live_keys.contains(key) {
                            true
                        } else {
                            rt.shutdown();
                            false
                        }
                    });

                    let mut pads_for_states: Vec<NativeControllerState> = Vec::new();
                    let mut cloak_wants: std::collections::HashMap<String, bool> =
                        std::collections::HashMap::new();
                    let mut xinput_cloak_ids: Vec<String> = Vec::new();
                    let mut primary: Option<(u32, String, NativeControllerState, OutputMode)> = None;
                    let mut any_virtual = false;

                    for (key, mut active_pad, sony_dev_idx) in entries {
                        if !runtimes.contains_key(&key) {
                            let used_slots: Vec<u32> =
                                runtimes.values().map(|r| r.display_slot).collect();
                            let mut slot = 0u32;
                            while used_slots.contains(&slot) {
                                slot += 1;
                            }
                            let used_serials: std::collections::HashSet<u32> =
                                runtimes.values().map(|r| r.serial_no).collect();
                            let mut serial = 1u32;
                            while used_serials.contains(&serial) {
                                serial += 1;
                            }
                            runtimes.insert(key.clone(), PadRuntime::new(slot, serial));
                        }
                        let rt = match runtimes.get_mut(&key) {
                            Some(r) => r,
                            None => continue,
                        };

                        let (profile, auto_matched) =
                            controller_profile::resolve_profile_for_foreground_exe(
                                cached_fg_exe.as_deref(),
                                Some(active_pad.kind.as_str()),
                                Some(active_pad.device_key.as_str()),
                            );

                        // Shape sticks & triggers using pure-Rust DSP
                        let (slx, sly) = controller_profile::shape_stick_pair(
                            active_pad.lx,
                            active_pad.ly,
                            &profile.left_stick,
                        );
                        let (srx, sry) = controller_profile::shape_stick_pair(
                            active_pad.rx,
                            active_pad.ry,
                            &profile.right_stick,
                        );
                        let sl2 = controller_profile::shape_trigger(active_pad.l2, &profile.l2);
                        let sr2 = controller_profile::shape_trigger(active_pad.r2, &profile.r2);

                        active_pad.slot = rt.display_slot;
                        active_pad.shaped_lx = slx;
                        active_pad.shaped_ly = sly;
                        active_pad.shaped_rx = srx;
                        active_pad.shaped_ry = sry;
                        active_pad.active_profile_id = profile.id.clone();
                        active_pad.active_profile_name = profile.name.clone();
                        active_pad.active_output_mode = profile.output_mode;
                        active_pad.auto_switched_exe =
                            if auto_matched { cached_fg_exe.clone() } else { None };

                        // DualSense hardware mute button works even while HUD is visible.
                        if rt.mute_edge.update(active_pad.connected, active_pad.buttons, now_ms) {
                            let mut handled_by_rule = false;
                            if let Some(rule) = profile
                                .mappings
                                .iter()
                                .find(|r| r.source.eq_ignore_ascii_case("mute"))
                            {
                                match rule.target_kind {
                                    MappingTargetKind::Unbound => {
                                        handled_by_rule = true;
                                    }
                                    MappingTargetKind::Macro => {
                                        if let Some(mid) = rule.macro_id.as_deref() {
                                            if let Some(mac) =
                                                profile.macros.iter().find(|m| m.id == mid)
                                            {
                                                run_macro_steps_async(mac.steps.clone());
                                                handled_by_rule = true;
                                            }
                                        }
                                    }
                                    MappingTargetKind::KeyboardKey => {
                                        let vk = vk_from_label(&rule.target_value);
                                        if vk != 0 {
                                            send_vk_tap(vk);
                                            handled_by_rule = true;
                                        }
                                    }
                                    _ => {}
                                }
                            }
                            if !handled_by_rule && profile.mute_button_discord {
                                dispatch_couch_action("discord_mute_toggle");
                            }
                        }

                        // Manage per-pad virtual ViGEm target lifecycle.
                        let want_virtual = profile.output_mode != OutputMode::Passthrough
                            && active_pad.connected;
                        if want_virtual {
                            if rt.vigem.ensure_connected(profile.output_mode).is_ok() {
                                any_virtual = true;
                            }
                        } else if rt.vigem.active_kind().is_some() {
                            rt.vigem.unplug();
                        }

                        // Execute game remapping, macros, touchpad mouse & gyro aim ONLY when HUD is not blocking
                        if !hud_visible && !air_mouse_now && active_pad.connected {
                            let mut virtual_buttons = active_pad.buttons;
                            // Synthesize touchpad zone bits (left/right half) for zone_buttons mode.
                            let mut source_buttons = active_pad.buttons;
                            if profile.touchpad.mode == TouchpadMode::ZoneButtons
                                && active_pad.touch_active
                            {
                                source_buttons |= if active_pad.touch_x < 0.5 {
                                    BTN_TOUCH_LEFT
                                } else {
                                    BTN_TOUCH_RIGHT
                                };
                            }
                            let mut pending_gamepad_or = 0u32;

                            // Pass 1: Clear all mapped source bits and trigger non-gamepad actions.
                            for rule in &profile.mappings {
                                // Share and the DualSense mic button are handled once by the
                                // dedicated chord / edge detectors so they never double-fire.
                                if rule.source.eq_ignore_ascii_case("share")
                                    || rule.source.eq_ignore_ascii_case("mute")
                                {
                                    continue;
                                }
                                if let Some(src_bit) = map_button_name_to_bit(&rule.source) {
                                    let down = (source_buttons & src_bit) != 0;
                                    let was_down = (rt.prev_mapped_buttons & src_bit) != 0;

                                    match rule.target_kind {
                                        MappingTargetKind::Unbound => {
                                            virtual_buttons &= !src_bit;
                                        }
                                        MappingTargetKind::GamepadButton => {
                                            virtual_buttons &= !src_bit;
                                            if down {
                                                if let Some(dst_bit) =
                                                    map_button_name_to_bit(&rule.target_value)
                                                {
                                                    pending_gamepad_or |= dst_bit;
                                                }
                                            }
                                        }
                                        MappingTargetKind::KeyboardKey => {
                                            virtual_buttons &= !src_bit;
                                            let vk = vk_from_label(&rule.target_value);
                                            if down && !was_down && vk != 0 {
                                                win_input::send_vk_key(vk, false);
                                                rt.active_vk_holds.insert(vk);
                                            } else if !down && was_down && vk != 0 {
                                                win_input::send_vk_key(vk, true);
                                                rt.active_vk_holds.remove(&vk);
                                            }
                                        }
                                        MappingTargetKind::MouseButton => {
                                            virtual_buttons &= !src_bit;
                                            let is_right = rule
                                                .target_value
                                                .to_ascii_lowercase()
                                                .contains("right");
                                            if down && !was_down {
                                                win_input::send_mouse_input(
                                                    if is_right {
                                                        win_input::mouse_right_down()
                                                    } else {
                                                        win_input::mouse_left_down()
                                                    },
                                                    0,
                                                    0,
                                                    0,
                                                );
                                            } else if !down && was_down {
                                                win_input::send_mouse_input(
                                                    if is_right {
                                                        win_input::mouse_right_up()
                                                    } else {
                                                        win_input::mouse_left_up()
                                                    },
                                                    0,
                                                    0,
                                                    0,
                                                );
                                            }
                                        }
                                        MappingTargetKind::Macro => {
                                            virtual_buttons &= !src_bit;
                                            if let Some(mid) = rule.macro_id.as_deref() {
                                                if let Some(mac) =
                                                    profile.macros.iter().find(|m| m.id == mid)
                                                {
                                                    let fire = match mac.mode {
                                                        MacroTriggerMode::Toggle => {
                                                            if down && !was_down {
                                                                let st = rt
                                                                    .toggle_macros
                                                                    .entry(mac.id.clone())
                                                                    .or_insert(false);
                                                                *st = !*st;
                                                                *st
                                                            } else {
                                                                false
                                                            }
                                                        }
                                                        MacroTriggerMode::WhileHeld => {
                                                            if down {
                                                                let last = rt
                                                                    .macro_repeat_ms
                                                                    .get(&mac.id)
                                                                    .copied()
                                                                    .unwrap_or(0);
                                                                if !was_down
                                                                    || now_ms.saturating_sub(last)
                                                                        >= 160
                                                                {
                                                                    rt.macro_repeat_ms
                                                                        .insert(mac.id.clone(), now_ms);
                                                                    true
                                                                } else {
                                                                    false
                                                                }
                                                            } else {
                                                                rt.macro_repeat_ms.remove(&mac.id);
                                                                false
                                                            }
                                                        }
                                                        MacroTriggerMode::OnPress => {
                                                            down && !was_down
                                                        }
                                                    };
                                                    if fire {
                                                        run_macro_steps_async(mac.steps.clone());
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // Pass 2: OR all remapped gamepad destination bits so swaps never collide.
                            virtual_buttons |= pending_gamepad_or;

                            // Touchpad Mouse (1-finger move + 2-finger scroll + tap-to-click)
                            if profile.touchpad.mode == TouchpadMode::TouchMouse
                                && active_pad.touch_active
                            {
                                if !rt.prev_touch_active {
                                    rt.touch_tap_start_ms = now_ms;
                                    rt.touch_tap_travel = 0.0;
                                } else {
                                    let dx_norm = active_pad.touch_x - rt.prev_touch_x;
                                    let dy_norm = active_pad.touch_y - rt.prev_touch_y;
                                    rt.touch_tap_travel += dx_norm.abs() + dy_norm.abs();
                                    if active_pad.touch_count >= 2
                                        && profile.touchpad.two_finger_scroll
                                    {
                                        let dir = if profile.touchpad.invert_scroll {
                                            -1.0
                                        } else {
                                            1.0
                                        };
                                        let wheel = (dy_norm * -420.0 * dir).round() as i32;
                                        if wheel != 0 {
                                            win_input::send_mouse_input(
                                                win_input::mouse_wheel(),
                                                0,
                                                0,
                                                wheel as u32,
                                            );
                                        }
                                    } else {
                                        let scale =
                                            960.0 * profile.touchpad.sensitivity.clamp(0.4, 3.0);
                                        rt.touch_accum_x += dx_norm * scale;
                                        rt.touch_accum_y += dy_norm * (scale * 0.6);
                                        let mx = rt.touch_accum_x.trunc() as i32;
                                        let my = rt.touch_accum_y.trunc() as i32;
                                        rt.touch_accum_x -= mx as f32;
                                        rt.touch_accum_y -= my as f32;
                                        if mx != 0 || my != 0 {
                                            win_input::send_mouse_input(
                                                win_input::mouse_move(),
                                                mx,
                                                my,
                                                0,
                                            );
                                        }
                                    }
                                }
                                rt.prev_touch_active = true;
                                rt.prev_touch_x = active_pad.touch_x;
                                rt.prev_touch_y = active_pad.touch_y;
                            } else {
                                if rt.prev_touch_active
                                    && profile.touchpad.mode == TouchpadMode::TouchMouse
                                    && profile.touchpad.tap_to_click
                                    && now_ms.saturating_sub(rt.touch_tap_start_ms) <= 280
                                    && rt.touch_tap_travel < 0.04
                                {
                                    win_input::send_mouse_input(
                                        win_input::mouse_left_down(),
                                        0,
                                        0,
                                        0,
                                    );
                                    std::thread::sleep(std::time::Duration::from_millis(16));
                                    win_input::send_mouse_input(
                                        win_input::mouse_left_up(),
                                        0,
                                        0,
                                        0,
                                    );
                                }
                                rt.prev_touch_active = false;
                                rt.touch_tap_travel = 0.0;
                            }

                            // Gyro Aim inside games (AlwaysOn / HoldL2 / HoldR1)
                            let gyro_armed = match profile.gyro.trigger {
                                GyroAimTrigger::AlwaysOn => true,
                                GyroAimTrigger::HoldL2 => {
                                    sl2 > 0.35 || (active_pad.buttons & BTN_L2) != 0
                                }
                                GyroAimTrigger::HoldR1 => (active_pad.buttons & BTN_R1) != 0,
                                GyroAimTrigger::AirMouseOnly => false,
                            };
                            if gyro_armed && active_pad.has_gyro {
                                let mut g_cfg = get_gyro_config();
                                g_cfg.sensitivity = profile.gyro.sensitivity;
                                g_cfg.invert_y = profile.gyro.invert_y;
                                let mut temp_pad = active_pad.clone();
                                temp_pad.rx = 0.0;
                                temp_pad.ry = 0.0;
                                let (dx, dy) = compute_gyro_and_stick_cursor_delta(
                                    &temp_pad,
                                    &g_cfg,
                                    &mut rt.gyro_accum_x,
                                    &mut rt.gyro_accum_y,
                                );
                                if dx != 0 || dy != 0 {
                                    win_input::send_mouse_input(
                                        win_input::mouse_move(),
                                        dx,
                                        dy,
                                        0,
                                    );
                                }
                            }

                            rt.prev_mapped_buttons = source_buttons;

                            // Stream Virtual Xbox 360 or Virtual DS4 output report
                            match profile.output_mode {
                                OutputMode::VirtualX360 => {
                                    let report = drivers::XusbReport {
                                        buttons: to_xusb_buttons(virtual_buttons),
                                        left_trigger: (sl2 * 255.0).round().clamp(0.0, 255.0)
                                            as u8,
                                        right_trigger: (sr2 * 255.0).round().clamp(0.0, 255.0)
                                            as u8,
                                        thumb_lx: float_to_i16(slx),
                                        thumb_ly: float_to_i16(-sly),
                                        thumb_rx: float_to_i16(srx),
                                        thumb_ry: float_to_i16(-sry),
                                    };
                                    let _ = rt.vigem.submit_x360(report);
                                    if let Some((l, r)) = rt.vigem.poll_xusb_feedback() {
                                        rt.latest_rumble = (l, r);
                                    }
                                }
                                OutputMode::VirtualDs4 => {
                                    let (btns, special) = to_ds4_buttons(virtual_buttons);
                                    let report = drivers::Ds4Report {
                                        thumb_lx: float_to_u8_axis(slx),
                                        thumb_ly: float_to_u8_axis(sly),
                                        thumb_rx: float_to_u8_axis(srx),
                                        thumb_ry: float_to_u8_axis(sry),
                                        buttons: btns,
                                        special,
                                        trigger_l: (sl2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                        trigger_r: (sr2 * 255.0).round().clamp(0.0, 255.0) as u8,
                                    };
                                    let _ = rt.vigem.submit_ds4(report);
                                }
                                OutputMode::Passthrough => {
                                    rt.latest_rumble = (0, 0);
                                }
                            }
                        } else {
                            // HUD Isolation Gate: release held virtual keys and neutralize the pad.
                            rt.release_inputs();
                            match rt.vigem.active_kind() {
                                Some(OutputMode::VirtualX360) => {
                                    let _ = rt.vigem.submit_x360(drivers::XusbReport {
                                        buttons: 0,
                                        left_trigger: 0,
                                        right_trigger: 0,
                                        thumb_lx: 0,
                                        thumb_ly: 0,
                                        thumb_rx: 0,
                                        thumb_ry: 0,
                                    });
                                }
                                Some(OutputMode::VirtualDs4) => {
                                    let _ = rt.vigem.submit_ds4(drivers::Ds4Report {
                                        thumb_lx: 128,
                                        thumb_ly: 128,
                                        thumb_rx: 128,
                                        thumb_ry: 128,
                                        buttons: 8,
                                        special: 0,
                                        trigger_l: 0,
                                        trigger_r: 0,
                                    });
                                }
                                _ => {}
                            }
                        }

                        // Compute rumble motors (ViGEm feedback scaled by profile OR Test pulse)
                        let mut out_l = ((rt.latest_rumble.0 as u16
                            * profile.rumble_left_pct as u16)
                            / 100) as u8;
                        let mut out_r = ((rt.latest_rumble.1 as u16
                            * profile.rumble_right_pct as u16)
                            / 100) as u8;
                        out_l = out_l.max(test_pulse.0);
                        out_r = out_r.max(test_pulse.1);
                        active_pad.rumble_left = out_l;
                        active_pad.rumble_right = out_r;

                        // Keep the profile lightbar + mic LED applied even while HUD is hidden.
                        let mute_led_changed = rt.last_synced_mute_led != Some(discord_muted);
                        let sync_profile_leds = active_pad.kind == "dualsense"
                            || out_l > 0
                            || out_r > 0
                            || hud_visible
                            || profile.output_mode != OutputMode::Passthrough;
                        if active_pad.connected
                            && sync_profile_leds
                            && (active_pad.kind == "dualsense" || active_pad.kind == "ds4")
                        {
                            if mute_led_changed
                                || out_l > 0
                                || out_r > 0
                                || now_ms.saturating_sub(rt.last_output_report_ms) >= 90
                            {
                                rt.last_output_report_ms = now_ms;
                                rt.last_synced_mute_led = Some(discord_muted);
                                rt.last_mute_led_sync_ms = now_ms;
                                let rgb = controller_profile::effective_lightbar_rgb(
                                    &profile.lightbar,
                                    active_pad.battery_percent,
                                    active_pad.charging,
                                    now_ms,
                                );
                                if let Some(dev_idx) = sony_dev_idx {
                                    if let Some(dev) = hub.devices.get_mut(dev_idx) {
                                        dev.send_output(
                                            out_l,
                                            out_r,
                                            rgb,
                                            profile.lightbar.player_leds,
                                            Some(discord_muted),
                                        );
                                    }
                                }
                            } else if active_pad.kind == "dualsense"
                                && (mute_led_changed
                                    || now_ms.saturating_sub(rt.last_mute_led_sync_ms) >= 500)
                            {
                                rt.last_synced_mute_led = Some(discord_muted);
                                rt.last_mute_led_sync_ms = now_ms;
                                if let Some(dev_idx) = sony_dev_idx {
                                    if let Some(dev) = hub.devices.get_mut(dev_idx) {
                                        dev.send_mute_led_only(discord_muted);
                                    }
                                }
                            }
                        }

                        // Record HidHide cloaking wish for this controller.
                        let want_cloak = active_pad.connected
                            && ((profile.output_mode != OutputMode::Passthrough
                                && profile.hide_physical_pad)
                                || hud_visible
                                || air_mouse_now);
                        cloak_wants.insert(key.clone(), want_cloak);
                        if want_cloak {
                            if let Some(slot_str) = key.strip_prefix("xinput:") {
                                if let Ok(slot) = slot_str.parse::<u32>() {
                                    xinput_cloak_ids
                                        .extend(win_input::xinput_slot_instance_ids(slot));
                                }
                            }
                        }

                        if rt.vigem.active_kind().is_some() {
                            any_virtual = true;
                        }

                        // Global chords (PS/Guide combinations)
                        if let Some(ev) = rt.chords.update(active_pad.buttons, now_ms) {
                            if air_mouse_now && ev != GlobalChordEvent::ToggleAirMouse {
                                // Ignore other chords while Air Mouse is active.
                            } else {
                                let chord_source = match ev {
                                    GlobalChordEvent::ToggleHud => "ps_north",
                                    GlobalChordEvent::ToggleOsk => "ps_west",
                                    GlobalChordEvent::ToggleRadial => "ps_south",
                                    GlobalChordEvent::ToggleCaptureStudio => "ps_share",
                                    GlobalChordEvent::QuickClip => "share",
                                    GlobalChordEvent::ToggleDrawer => "ps_options",
                                    GlobalChordEvent::ToggleAirMouse => "ps_east",
                                };
                                let mut handled_by_rule = false;
                                if let Some(rule) = profile
                                    .mappings
                                    .iter()
                                    .find(|r| r.source.eq_ignore_ascii_case(chord_source))
                                {
                                    match rule.target_kind {
                                        MappingTargetKind::Unbound => {
                                            handled_by_rule = true;
                                        }
                                        MappingTargetKind::Macro => {
                                            if let Some(mid) = rule.macro_id.as_deref() {
                                                if let Some(mac) =
                                                    profile.macros.iter().find(|m| m.id == mid)
                                                {
                                                    run_macro_steps_async(mac.steps.clone());
                                                    handled_by_rule = true;
                                                }
                                            }
                                        }
                                        MappingTargetKind::KeyboardKey => {
                                            let vk = vk_from_label(&rule.target_value);
                                            if vk != 0 {
                                                send_vk_tap(vk);
                                                handled_by_rule = true;
                                            }
                                        }
                                        MappingTargetKind::MouseButton => {
                                            let is_right = rule
                                                .target_value
                                                .to_ascii_lowercase()
                                                .contains("right");
                                            win_input::send_mouse_input(
                                                if is_right {
                                                    win_input::mouse_right_down()
                                                } else {
                                                    win_input::mouse_left_down()
                                                },
                                                0,
                                                0,
                                                0,
                                            );
                                            std::thread::sleep(std::time::Duration::from_millis(16));
                                            win_input::send_mouse_input(
                                                if is_right {
                                                    win_input::mouse_right_up()
                                                } else {
                                                    win_input::mouse_left_up()
                                                },
                                                0,
                                                0,
                                                0,
                                            );
                                            handled_by_rule = true;
                                        }
                                        MappingTargetKind::GamepadButton => {
                                            handled_by_rule = true;
                                        }
                                        _ => {}
                                    }
                                }
                                if !handled_by_rule {
                                    on_chord(ev);
                                }
                            }
                        }

                        // Track most-active pad as primary (ties keep last primary for stability).
                        let mut score = pad_activity_score(&active_pad);
                        if key == last_primary_key {
                            score = score.saturating_add(2);
                        }
                        if primary
                            .as_ref()
                            .map(|(best_score, _, _, _)| score > *best_score)
                            .unwrap_or(true)
                        {
                            primary = Some((
                                score,
                                key.clone(),
                                active_pad.clone(),
                                profile.output_mode,
                            ));
                        }

                        pads_for_states.push(active_pad);
                    }

                    hub.prune();

                    // Apply HidHide cloaking for all Sony pads that need it.
                    let mut cloak_ids: Vec<String> = hub
                        .devices
                        .iter()
                        .filter(|d| cloak_wants.get(d.path_key()).copied().unwrap_or(false))
                        .filter_map(|d| d.instance_id().map(|s| s.to_string()))
                        .collect();
                    cloak_ids.extend(xinput_cloak_ids);
                    cloak_ids.sort();
                    cloak_ids.dedup();
                    if cloak_ids != last_cloak_ids {
                        // Remove any previously cloaked devices that are no longer in the list first.
                        if !last_cloak_ids.is_empty() {
                            let _ = drivers::hidhide_apply_cloaking(false, &last_cloak_ids);
                        }
                        if cloak_ids.is_empty() {
                            CLOAKED_DEVICE_COUNT.store(0, Ordering::Relaxed);
                        } else {
                            match drivers::hidhide_apply_cloaking(true, &cloak_ids) {
                                Ok(count) => {
                                    CLOAKED_DEVICE_COUNT.store(count, Ordering::Relaxed);
                                }
                                Err(_) => {
                                    CLOAKED_DEVICE_COUNT.store(0, Ordering::Relaxed);
                                }
                            }
                        }
                        last_cloak_ids = cloak_ids;
                    }

                    VIRTUAL_TARGET_CONNECTED.store(any_virtual, Ordering::Relaxed);

                    let (primary_pad, primary_mode) = match primary {
                        Some((_, key, pad, mode)) => {
                            last_primary_key = key;
                            (pad, Some(mode))
                        }
                        None => {
                            last_primary_key.clear();
                            (
                                NativeControllerState {
                                    connected: false,
                                    kind: "none".to_string(),
                                    transport: "none".to_string(),
                                    air_mouse_active: air_mouse_now,
                                    ..Default::default()
                                },
                                None,
                            )
                        }
                    };
                    let mode_for_status = primary_mode.unwrap_or_else(|| {
                        controller_profile::resolve_profile_for_foreground_exe(
                            cached_fg_exe.as_deref(),
                            None,
                            None,
                        )
                        .0
                        .output_mode
                    });
                    {
                        let mut m = match ACTIVE_OUTPUT_MODE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *m = mode_for_status;
                    }

                    {
                        let mut guard = match LAST_PAD_STATE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *guard = Some(primary_pad.clone());
                    }
                    set_all_native_controller_states(pads_for_states);

                    let stream_on = STREAM_TELEMETRY_ACTIVE.load(Ordering::Relaxed);
                    let interval_ms = if hud_visible {
                        16
                    } else if stream_on {
                        40
                    } else {
                        0
                    };
                    let buttons_changed = primary_pad.buttons != last_emitted_buttons;
                    if interval_ms > 0
                        && (buttons_changed || now_ms.saturating_sub(last_telemetry_ms) >= interval_ms)
                    {
                        last_telemetry_ms = now_ms;
                        last_emitted_buttons = primary_pad.buttons;
                        on_telemetry(&primary_pad);
                    }

                    let sleep_ms = if any_virtual || stream_on || hud_visible || air_mouse_now {
                        4
                    } else {
                        30
                    };
                    std::thread::sleep(std::time::Duration::from_millis(sleep_ms));
                }
            });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (on_chord, on_telemetry, is_hud_or_oobe_visible);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chord_tracker_detects_guide_triangle_square_airmouse_and_longpress() {
        let mut tracker = ChordTracker::new();
        // Press Guide alone briefly (<550ms) -> nothing
        assert_eq!(tracker.update(BTN_GUIDE, 1000), None);
        assert_eq!(tracker.update(BTN_GUIDE, 1300), None);
        // Press Triangle while Guide held -> ToggleHud immediately
        assert_eq!(
            tracker.update(BTN_GUIDE | BTN_NORTH, 1320),
            Some(GlobalChordEvent::ToggleHud)
        );
        // Continuing to hold past 550ms must NOT double-trigger
        assert_eq!(tracker.update(BTN_GUIDE, 2100), None);
        assert_eq!(tracker.update(0, 2120), None);

        // Long-press Guide alone >= 550ms -> ToggleHud
        assert_eq!(tracker.update(BTN_GUIDE, 3000), None);
        assert_eq!(tracker.update(BTN_GUIDE, 3549), None);
        assert_eq!(
            tracker.update(BTN_GUIDE, 3555),
            Some(GlobalChordEvent::ToggleHud)
        );
        assert_eq!(tracker.update(BTN_GUIDE, 4000), None);
        assert_eq!(tracker.update(0, 4020), None);

        // Guide + Square -> ToggleOsk
        assert_eq!(tracker.update(BTN_GUIDE, 5000), None);
        assert_eq!(
            tracker.update(BTN_GUIDE | BTN_WEST, 5050),
            Some(GlobalChordEvent::ToggleOsk)
        );
        assert_eq!(tracker.update(0, 5100), None);

        // Guide + L1 + R1 -> ToggleAirMouse
        assert_eq!(tracker.update(BTN_GUIDE | BTN_L1, 6000), None);
        assert_eq!(
            tracker.update(BTN_GUIDE | BTN_L1 | BTN_R1, 6020),
            Some(GlobalChordEvent::ToggleAirMouse)
        );
        assert_eq!(tracker.update(0, 6050), None);

        // Share alone -> QuickClip on release
        assert_eq!(tracker.update(BTN_SHARE, 7000), None);
        assert_eq!(tracker.update(0, 7060), Some(GlobalChordEvent::QuickClip));

        // Share pressed slightly before Guide -> ToggleCaptureStudio, never QuickClip
        assert_eq!(tracker.update(BTN_SHARE, 8000), None);
        assert_eq!(
            tracker.update(BTN_SHARE | BTN_GUIDE, 8016),
            Some(GlobalChordEvent::ToggleCaptureStudio)
        );
        assert_eq!(tracker.update(BTN_GUIDE, 8050), None);
        assert_eq!(tracker.update(0, 8080), None);
    }

    #[test]
    fn chord_tracker_fires_ps_triangle_when_triangle_precedes_ps_and_with_l2_held() {
        let mut tracker = ChordTracker::new();
        // Triangle held 1 tick before PS -> must still fire ToggleHud when PS presses
        assert_eq!(tracker.update(BTN_NORTH, 100), None);
        assert_eq!(
            tracker.update(BTN_NORTH | BTN_GUIDE, 116),
            Some(GlobalChordEvent::ToggleHud)
        );
        assert_eq!(tracker.update(0, 150), None);

        // L2 held simultaneously with PS then Triangle -> must still fire ToggleHud,
        // and Guide long-press alone must NOT fire while L2 is held.
        assert_eq!(tracker.update(BTN_L2 | BTN_GUIDE, 1000), None);
        assert_eq!(tracker.update(BTN_L2 | BTN_GUIDE, 1650), None);
        assert_eq!(
            tracker.update(BTN_L2 | BTN_GUIDE | BTN_NORTH, 1680),
            Some(GlobalChordEvent::ToggleHud)
        );
    }

    #[test]
    fn guide_then_share_opens_studio_and_never_quick_clips_on_release() {
        let mut tracker = ChordTracker::new();
        assert_eq!(tracker.update(BTN_GUIDE, 10_000), None);
        assert_eq!(
            tracker.update(BTN_GUIDE | BTN_SHARE, 10_016),
            Some(GlobalChordEvent::ToggleCaptureStudio)
        );
        assert_eq!(tracker.update(BTN_SHARE, 10_040), None);
        assert_eq!(tracker.update(0, 10_080), None);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn macro_application_target_requires_a_bare_or_absolute_executable() {
        assert_eq!(validate_macro_application_target("notepad.exe"), Ok("notepad.exe"));
        assert!(validate_macro_application_target("notepad.exe && calc.exe").is_err());
        assert!(validate_macro_application_target(r"relative\\folder\\app.exe").is_err());
        assert!(validate_macro_application_target(r"C:\\Apps\\missing.exe").is_err());
    }

    #[test]
    fn parses_dualsense_usb_report_buttons_ps_and_gyro() {
        let mut usb = [0u8; 64];
        usb[0] = 0x01;
        usb[1] = 128;
        usb[2] = 128;
        usb[3] = 255; // RX max right
        usb[4] = 0;   // RY max up
        usb[8] = 0x80 | 0x04; // Triangle + D-pad Down
        usb[9] = 0x01 | 0x02; // L1 + R1
        usb[10] = 0x01; // PS button
        // gyro_y = -600 (yaw right)
        let gy = (-600i16).to_le_bytes();
        usb[18] = gy[0];
        usb[19] = gy[1];

        let parsed = parse_dualsense_input_report(&usb, false, "DualSense").expect("valid USB");
        assert_eq!(parsed.kind, "dualsense");
        assert_ne!(parsed.buttons & BTN_NORTH, 0);
        assert_ne!(parsed.buttons & BTN_DPAD_DOWN, 0);
        assert_ne!(parsed.buttons & BTN_L1, 0);
        assert_ne!(parsed.buttons & BTN_R1, 0);
        assert_ne!(parsed.buttons & BTN_GUIDE, 0);
        assert_eq!(parsed.gyro_y, -600);
        assert!(parsed.rx > 0.95);
        assert!(parsed.ry < -0.95);
    }

    #[test]
    fn parses_xinput_guide_button_and_subpixel_gyro_cursor() {
        let pad = parse_xinput_raw_state(
            0x0400 | 0x8000, // Xbox Guide + Y
            0,
            200,
            0,
            32767, // stick UP -> normalized ly = -1.0
            0,
            0,
            "Xbox Pad",
        );
        assert_ne!(pad.buttons & BTN_GUIDE, 0);
        assert_ne!(pad.buttons & BTN_NORTH, 0);
        assert_ne!(pad.buttons & BTN_R2, 0);
        assert!(pad.ly < -0.95);

        let ds = NativeControllerState {
            connected: true,
            has_gyro: true,
            gyro_x: 10,
            gyro_y: -500, // yaw right -> positive dx
            gyro_z: 0,
            ..Default::default()
        };
        let cfg = GyroConfig {
            sensitivity: 1.0,
            deadzone: 38,
            invert_y: false,
            bias_x: 10,
            bias_y: 0,
            bias_z: 0,
        };
        let mut ax = 0.0f32;
        let mut ay = 0.0f32;
        let (dx, dy) = compute_gyro_and_stick_cursor_delta(&ds, &cfg, &mut ax, &mut ay);
        assert!(dx > 10);
        assert_eq!(dy, 0);
    }

    #[test]
    fn mute_button_edge_fires_once_while_held_even_when_hud_visible() {
        let mut edge = super::MuteButtonEdge::default();
        // First press at t=1000 fires once
        assert!(edge.update(true, BTN_MUTE, 1000));
        // Held continuously at t=1016, t=1100, t=1500 must NOT re-fire
        assert!(!edge.update(true, BTN_MUTE, 1016));
        assert!(!edge.update(true, BTN_MUTE, 1100));
        assert!(!edge.update(true, BTN_MUTE, 1500));
        // Release at t=1520
        assert!(!edge.update(true, 0, 1520));
        // Re-press too soon (within 250ms of last fire? No, 1550-1000=550 >= 250) fires again
        assert!(edge.update(true, BTN_MUTE, 1550));
        // Release and rapid re-press within 250ms debounce window does NOT fire
        assert!(!edge.update(true, 0, 1600));
        assert!(!edge.update(true, BTN_MUTE, 1700));
        // Disconnected pad never fires and resets edge
        assert!(!edge.update(false, BTN_MUTE, 2500));
        assert!(edge.update(true, BTN_MUTE, 2600));
    }

    #[test]
    fn multi_controller_registry_sorts_by_slot_and_refreshes_air_mouse() {
        let mut first = parse_xinput_raw_state(0, 0, 0, 0, 0, 0, 0, "Xbox Wireless Controller");
        first.slot = 2;
        let mut second = parse_xinput_raw_state(0, 0, 0, 0, 0, 0, 0, "Xbox Controller");
        second.slot = 0;
        set_all_native_controller_states(vec![first, second]);
        let states = get_all_native_controller_states();
        assert_eq!(states.len(), 2);
        assert_eq!(states[0].slot, 0);
        assert_eq!(states[1].slot, 2);
        assert_eq!(states[0].kind, "xinput");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn parses_dualsense_mute_button_bit() {
        let mut usb = [0u8; 64];
        usb[0] = 0x01;
        usb[10] = 0x04;
        let parsed = parse_dualsense_input_report(&usb, false, "DualSense").expect("valid USB");
        assert_ne!(parsed.buttons & BTN_MUTE, 0);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn hub_filter_recognizes_virtual_ds4_hid_paths() {
        assert!(SonyHidHub::looks_like_ds4_path(
            r"\\?\hid#vid_054c&pid_05c4&ig_00#7&1a2b3c4d&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"
        ));
        assert!(SonyHidHub::looks_like_ds4_path(
            r"\\?\hid#vid_054c&pid_09cc&ig_00#7&1a2b3c4d&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"
        ));
        assert!(!SonyHidHub::looks_like_ds4_path(
            r"\\?\hid#vid_054c&pid_0ce6&ig_00#7&1a2b3c4d&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"
        ));
    }
}

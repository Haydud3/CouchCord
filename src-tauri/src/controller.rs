use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use crate::controller_profile::{
    self, ControllerProfile, GyroAimTrigger, MacroStep, MacroTriggerMode, MappingTargetKind,
    TouchpadMode,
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
}

static AIR_MOUSE_ACTIVE: AtomicBool = AtomicBool::new(false);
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
    prev_air_chord: bool,
}

impl ChordTracker {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn update(&mut self, buttons: u32, now_ms: u64) -> Option<GlobalChordEvent> {
        let just_pressed = buttons & !self.prev_buttons;
        let guide_down = (buttons & BTN_GUIDE) != 0;
        let guide_was_down = (self.prev_buttons & BTN_GUIDE) != 0;

        let mut emitted: Option<GlobalChordEvent> = None;

        if guide_down && !guide_was_down {
            self.guide_down_ms = Some(now_ms);
            self.guide_chord_consumed = false;
        } else if !guide_down {
            self.guide_down_ms = None;
            self.guide_chord_consumed = false;
        }

        let air_chord_down = guide_down && (buttons & BTN_L1) != 0 && (buttons & BTN_R1) != 0;
        if air_chord_down && !self.prev_air_chord {
            self.guide_chord_consumed = true;
            emitted = Some(GlobalChordEvent::ToggleAirMouse);
        } else if guide_down && !self.guide_chord_consumed {
            if (just_pressed & BTN_NORTH) != 0 {
                self.guide_chord_consumed = true;
                emitted = Some(GlobalChordEvent::ToggleHud);
            } else if (just_pressed & BTN_WEST) != 0 {
                self.guide_chord_consumed = true;
                emitted = Some(GlobalChordEvent::ToggleOsk);
            } else if let Some(down_at) = self.guide_down_ms {
                let any_other = (buttons & !BTN_GUIDE) != 0;
                if any_other {
                    self.guide_chord_consumed = true;
                } else if now_ms.saturating_sub(down_at) >= GUIDE_LONG_PRESS_MS {
                    self.guide_chord_consumed = true;
                    emitted = Some(GlobalChordEvent::ToggleHud);
                }
            }
        }

        self.prev_air_chord = air_chord_down;
        self.prev_buttons = buttons;
        emitted
    }
}

#[cfg(target_os = "windows")]
mod win_input {
    use super::*;
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInterfaces, SetupDiGetClassDevsW,
        SetupDiGetDeviceInterfaceDetailW, DIGCF_DEVICEINTERFACE, DIGCF_PRESENT,
        SP_DEVICE_INTERFACE_DATA, SP_DEVICE_INTERFACE_DETAIL_DATA_W,
    };
    use windows_sys::Win32::Devices::HumanInterfaceDevice::{
        HidD_FreePreparsedData, HidD_GetAttributes, HidD_GetFeature, HidD_GetHidGuid,
        HidD_GetInputReport, HidD_GetPreparsedData, HidD_GetProductString, HidD_SetOutputReport,
        HidP_GetCaps, HIDD_ATTRIBUTES, HIDP_CAPS, HIDP_STATUS_SUCCESS, PHIDP_PREPARSED_DATA,
    };
    use windows_sys::Win32::Foundation::{
        CloseHandle, ERROR_SUCCESS, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, WriteFile, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP,
        MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN,
        MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_WHEEL, MOUSEINPUT,
    };
    use windows_sys::Win32::UI::Input::XboxController::{
        XInputGetCapabilities, XInputGetState, XINPUT_CAPABILITIES, XINPUT_FLAG_GAMEPAD,
        XINPUT_STATE,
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

    pub struct CachedSonyHid {
        handle: HANDLE,
        writable: bool,
        name: String,
        instance_id: Option<String>,
        is_dualsense: bool,
        is_bt: bool,
        input_len: usize,
        last_scan_ms: u64,
        bt_seq: u8,
    }

    // SAFETY: Raw Win32 file HANDLE owned exclusively by the dedicated controller thread.
    unsafe impl Send for CachedSonyHid {}

    impl CachedSonyHid {
        pub fn new() -> Self {
            Self {
                handle: std::ptr::null_mut(),
                writable: false,
                name: String::new(),
                instance_id: None,
                is_dualsense: true,
                is_bt: false,
                input_len: 0,
                last_scan_ms: 0,
                bt_seq: 0,
            }
        }

        pub fn instance_id(&self) -> Option<&str> {
            self.instance_id.as_deref()
        }

        fn close(&mut self) {
            if !self.handle.is_null() && self.handle != INVALID_HANDLE_VALUE {
                // SAFETY: Valid open HANDLE owned by this struct.
                unsafe {
                    CloseHandle(self.handle);
                }
            }
            self.handle = std::ptr::null_mut();
            self.input_len = 0;
        }

        fn try_open_first(&mut self) {
            self.close();
            const SONY_VID: u16 = 0x054C;

            // SAFETY: Standard SetupAPI + HidD synchronous device enumeration.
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
                    return;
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
                    let path_str =
                        String::from_utf16_lossy(std::slice::from_raw_parts(path_ptr, path_len));
                    let mut writable = true;
                    let mut handle = CreateFileW(
                        path_ptr,
                        GENERIC_READ | GENERIC_WRITE,
                        FILE_SHARE_READ | FILE_SHARE_WRITE,
                        std::ptr::null(),
                        OPEN_EXISTING,
                        0,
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
                            0,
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
                            0,
                            std::ptr::null_mut(),
                        );
                    }
                    if handle == INVALID_HANDLE_VALUE || handle.is_null() {
                        continue;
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

                                self.handle = handle;
                                self.writable = writable;
                                self.name = prod_name;
                                self.instance_id =
                                    controller_profile::hid_path_to_instance_id(&path_str);
                                self.is_dualsense = is_dualsense;
                                self.is_bt = is_bt;
                                self.input_len = input_len;
                                SetupDiDestroyDeviceInfoList(dev_info);
                                return;
                            }
                        }
                    }
                    CloseHandle(handle);
                }
                SetupDiDestroyDeviceInfoList(dev_info);
            }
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

            let len = self.input_len.max(78);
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

            // SAFETY: Valid cached HID handle and report buffer sized to HidP_GetCaps InputReportByteLength.
            let mut ok = unsafe {
                HidD_GetInputReport(self.handle, report.as_mut_ptr().cast(), len as u32) != 0
            };

            if !ok && self.is_bt {
                report.fill(0);
                report[0] = 0x01;
                let fallback_len = self.input_len.min(64).max(10);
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

            if self.is_dualsense {
                parse_dualsense_input_report(&report, self.is_bt, &self.name)
            } else {
                parse_ds4_input_report(&report, self.is_bt, &self.name)
            }
        }

        pub fn send_output(&mut self, rumble_l: u8, rumble_r: u8, rgb: [u8; 3], player_leds: bool) {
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
                )
            } else {
                drivers::build_ds4_output_report(self.is_bt, rumble_l, rumble_r, rgb)
            };

            // SAFETY: Valid HID device handle with properly framed USB/BT output report.
            unsafe {
                let mut written = 0u32;
                let ok = if self.writable {
                    WriteFile(
                        self.handle,
                        pkt.as_ptr(),
                        pkt.len() as u32,
                        &mut written,
                        std::ptr::null_mut(),
                    ) != 0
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

    pub fn poll_all_xinput() -> Option<NativeControllerState> {
        let ex_fn = resolve_xinput_ex();
        let mut best: Option<(u32, NativeControllerState)> = None;

        for slot in 0u32..4u32 {
            let mut st = XINPUT_STATE::default();
            // SAFETY: Standard XInputGetStateEx / XInputGetState poll into stack struct.
            let res = unsafe {
                match ex_fn {
                    Some(f) => f(slot, &mut st),
                    None => XInputGetState(slot, &mut st),
                }
            };
            if res != ERROR_SUCCESS {
                continue;
            }

            let mut caps = XINPUT_CAPABILITIES::default();
            let has_caps = unsafe { XInputGetCapabilities(slot, XINPUT_FLAG_GAMEPAD, &mut caps) }
                == ERROR_SUCCESS;
            let name = if has_caps {
                format!("Xbox Controller {}", slot + 1)
            } else {
                format!("XInput Pad {}", slot + 1)
            };

            let pad = parse_xinput_raw_state(
                st.Gamepad.wButtons,
                st.Gamepad.bLeftTrigger,
                st.Gamepad.bRightTrigger,
                st.Gamepad.sThumbLX,
                st.Gamepad.sThumbLY,
                st.Gamepad.sThumbRX,
                st.Gamepad.sThumbRY,
                &name,
            );
            let score = pad_activity_score(&pad);
            match &best {
                Some((best_score, _)) if *best_score >= score => {}
                _ => best = Some((score, pad)),
            }
        }

        best.map(|(_, pad)| pad)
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
        "touch_left" | "touchleft" | "touchpad" => Some(BTN_TOUCHPAD),
        "mute" => Some(BTN_MUTE),
        _ => None,
    }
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

                    if (east_down && !prev_east) || (guide_down && !prev_guide) {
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
                let mut sony = win_input::CachedSonyHid::new();
                let mut vigem = drivers::VigemSession::new();
                let mut chords = ChordTracker::new();
                let mut last_telemetry_ms = 0u64;
                let mut last_fg_scan_ms = 0u64;
                let mut last_output_report_ms = 0u64;
                let mut cached_fg_exe: Option<String> = None;
                let mut prev_mapped_buttons = 0u32;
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
                    let (profile, auto_matched) =
                        controller_profile::resolve_profile_for_foreground_exe(cached_fg_exe.as_deref());

                    {
                        let mut m = match ACTIVE_OUTPUT_MODE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *m = profile.output_mode;
                    }

                    // Manage HidHide anti-double-input cloaking & ViGEmBus target lifecycle
                    let want_virtual = profile.output_mode != OutputMode::Passthrough && active_pad.connected;
                    let want_cloak = want_virtual && profile.hide_physical_pad;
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

                    // Execute game remapping, macros, touchpad mouse & gyro aim ONLY when HUD is not blocking
                    let air_mouse = is_air_mouse_active();
                    if !hud_visible && !air_mouse && active_pad.connected {
                        let mut virtual_buttons = active_pad.buttons;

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
                                                virtual_buttons |= dst_bit;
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

                    // Periodically update Sony HID lightbar + rumble output report (at ~20Hz or whenever rumbling)
                    if active_pad.connected
                        && (active_pad.kind == "dualsense" || active_pad.kind == "ds4")
                        && (out_l > 0 || out_r > 0 || now_ms.saturating_sub(last_output_report_ms) >= 90)
                    {
                        last_output_report_ms = now_ms;
                        let rgb = controller_profile::effective_lightbar_rgb(
                            &profile.lightbar,
                            active_pad.battery_percent,
                            active_pad.charging,
                            now_ms,
                        );
                        sony.send_output(out_l, out_r, rgb, profile.lightbar.player_leds);
                    }

                    {
                        let mut guard = match LAST_PAD_STATE.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        *guard = Some(active_pad.clone());
                    }

                    if !air_mouse {
                        if let Some(ev) = chords.update(active_pad.buttons, now_ms) {
                            on_chord(ev);
                        }
                    }

                    let stream_on = STREAM_TELEMETRY_ACTIVE.load(Ordering::Relaxed);
                    let interval_ms = if stream_on {
                        40
                    } else if hud_visible {
                        120
                    } else {
                        0
                    };
                    if interval_ms > 0 && now_ms.saturating_sub(last_telemetry_ms) >= interval_ms {
                        last_telemetry_ms = now_ms;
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
}

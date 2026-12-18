use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::drivers::OutputMode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum StickCurveKind {
    #[default]
    Linear,
    EnhancedPrecision,
    Quadratic,
    Cubic,
    EaseOut,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickTuning {
    pub inner_deadzone: f32,
    pub outer_cap: f32,
    pub anti_deadzone: f32,
    pub axial_snap: f32,
    pub curve: StickCurveKind,
    pub sensitivity: f32,
    pub invert_y: bool,
}

impl Default for StickTuning {
    fn default() -> Self {
        Self {
            inner_deadzone: 0.08,
            outer_cap: 1.0,
            anti_deadzone: 0.0,
            axial_snap: 0.0,
            curve: StickCurveKind::Linear,
            sensitivity: 1.0,
            invert_y: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerTuning {
    pub deadzone: f32,
    pub max_cap: f32,
    pub hair_trigger: bool,
    pub sensitivity: f32,
}

impl Default for TriggerTuning {
    fn default() -> Self {
        Self {
            deadzone: 0.03,
            max_cap: 1.0,
            hair_trigger: false,
            sensitivity: 1.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MappingTargetKind {
    GamepadButton,
    KeyboardKey,
    MouseButton,
    Macro,
    Unbound,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum MacroTriggerMode {
    #[default]
    OnPress,
    WhileHeld,
    Toggle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroStep {
    pub action: String, // "key_down" | "key_up" | "key_tap" | "mouse_click" | "pad_tap" | "wait_ms"
    pub value: String,  // e.g. "VK_F12", "Enter", "LEFT", "50"
    pub delay_ms: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MacroSequence {
    pub id: String,
    pub name: String,
    pub mode: MacroTriggerMode,
    pub steps: Vec<MacroStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MappingRule {
    pub source: String, // "south" | "east" | "west" | "north" | "l1" | "r1" | "l2" | "r2" | "share" | "options" | "l3" | "r3" | "touch_left" | "touch_right" | "mute"
    pub target_kind: MappingTargetKind,
    pub target_value: String,
    pub macro_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum TouchpadMode {
    #[default]
    TouchMouse,
    ZoneButtons,
    Passthrough,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TouchpadConfig {
    pub mode: TouchpadMode,
    pub sensitivity: f32,
    pub tap_to_click: bool,
    pub two_finger_scroll: bool,
    pub invert_scroll: bool,
}

impl Default for TouchpadConfig {
    fn default() -> Self {
        Self {
            mode: TouchpadMode::TouchMouse,
            sensitivity: 1.25,
            tap_to_click: true,
            two_finger_scroll: true,
            invert_scroll: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum GyroAimTrigger {
    #[default]
    AirMouseOnly,
    AlwaysOn,
    HoldL2,
    HoldR1,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GyroMappingConfig {
    pub trigger: GyroAimTrigger,
    pub output_target: String, // "mouse" | "right_stick"
    pub sensitivity: f32,
    pub invert_y: bool,
}

impl Default for GyroMappingConfig {
    fn default() -> Self {
        Self {
            trigger: GyroAimTrigger::AirMouseOnly,
            output_target: "mouse".to_string(),
            sensitivity: 1.0,
            invert_y: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightbarConfig {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub battery_indicator: bool,
    pub charging_pulse: bool,
    pub player_leds: bool,
}

impl Default for LightbarConfig {
    fn default() -> Self {
        Self {
            r: 99,
            g: 102,
            b: 241,
            battery_indicator: true,
            charging_pulse: true,
            player_leds: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ControllerProfile {
    pub id: String,
    pub name: String,
    pub output_mode: OutputMode,
    pub hide_physical_pad: bool,
    pub left_stick: StickTuning,
    pub right_stick: StickTuning,
    pub l2: TriggerTuning,
    pub r2: TriggerTuning,
    pub mappings: Vec<MappingRule>,
    pub macros: Vec<MacroSequence>,
    pub touchpad: TouchpadConfig,
    pub gyro: GyroMappingConfig,
    pub lightbar: LightbarConfig,
    pub rumble_left_pct: u8,
    pub rumble_right_pct: u8,
}

impl ControllerProfile {
    pub fn default_passthrough() -> Self {
        Self {
            id: "default-native".to_string(),
            name: "Native Passthrough (Default)".to_string(),
            output_mode: OutputMode::Passthrough,
            hide_physical_pad: false,
            left_stick: StickTuning::default(),
            right_stick: StickTuning::default(),
            l2: TriggerTuning::default(),
            r2: TriggerTuning::default(),
            mappings: Vec::new(),
            macros: Vec::new(),
            touchpad: TouchpadConfig::default(),
            gyro: GyroMappingConfig::default(),
            lightbar: LightbarConfig::default(),
            rumble_left_pct: 100,
            rumble_right_pct: 100,
        }
    }

    pub fn preset_xbox360() -> Self {
        Self {
            id: "preset-x360".to_string(),
            name: "Xbox 360 Compatibility".to_string(),
            output_mode: OutputMode::VirtualX360,
            hide_physical_pad: true,
            left_stick: StickTuning::default(),
            right_stick: StickTuning {
                curve: StickCurveKind::EnhancedPrecision,
                ..StickTuning::default()
            },
            l2: TriggerTuning::default(),
            r2: TriggerTuning::default(),
            mappings: Vec::new(),
            macros: Vec::new(),
            touchpad: TouchpadConfig::default(),
            gyro: GyroMappingConfig::default(),
            lightbar: LightbarConfig {
                r: 34,
                g: 197,
                b: 94,
                ..LightbarConfig::default()
            },
            rumble_left_pct: 100,
            rumble_right_pct: 100,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoProfileRule {
    pub id: String,
    pub match_exe: String,
    pub title: String,
    pub profile_id: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ControllerStudioStore {
    pub active_profile_id: String,
    pub desktop_profile_id: String,
    pub profiles: Vec<ControllerProfile>,
    pub auto_rules: Vec<AutoProfileRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ds4XmlScanItem {
    pub file_path: String,
    pub name: String,
    pub output_mode: OutputMode,
    pub mapped_rules: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ds4ImportResult {
    pub imported_profiles: Vec<ControllerProfile>,
    pub imported_auto_rules: Vec<AutoProfileRule>,
    pub skipped_notes: Vec<String>,
}

static STUDIO_STORE: Mutex<Option<ControllerStudioStore>> = Mutex::new(None);
static LAST_FOREGOUND_EXE: Mutex<Option<String>> = Mutex::new(None);

fn store_file_path() -> Option<PathBuf> {
    std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("APPDATA"))
        .ok()
        .map(|base| PathBuf::from(base).join("CouchCord").join("controller_profiles.json"))
}

fn ensure_default_store(mut store: ControllerStudioStore) -> ControllerStudioStore {
    if store.profiles.is_empty() {
        store.profiles.push(ControllerProfile::default_passthrough());
        store.profiles.push(ControllerProfile::preset_xbox360());
    }
    if store.active_profile_id.is_empty()
        || !store.profiles.iter().any(|p| p.id == store.active_profile_id)
    {
        store.active_profile_id = store.profiles[0].id.clone();
    }
    if store.desktop_profile_id.is_empty()
        || !store.profiles.iter().any(|p| p.id == store.desktop_profile_id)
    {
        store.desktop_profile_id = store.profiles[0].id.clone();
    }
    store
}

pub fn load_studio_store() -> ControllerStudioStore {
    let mut guard = match STUDIO_STORE.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    if let Some(existing) = guard.as_ref() {
        return existing.clone();
    }
    let loaded = store_file_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str::<ControllerStudioStore>(&raw).ok())
        .unwrap_or_default();
    let normalized = ensure_default_store(loaded);
    *guard = Some(normalized.clone());
    normalized
}

pub fn save_studio_store(store: ControllerStudioStore) -> Result<ControllerStudioStore, String> {
    let normalized = ensure_default_store(store);
    if let Some(path) = store_file_path() {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(&normalized).map_err(|e| e.to_string())?;
        std::fs::write(&path, json).map_err(|e| e.to_string())?;
    }
    let mut guard = match STUDIO_STORE.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    *guard = Some(normalized.clone());
    Ok(normalized)
}

pub fn reset_studio_store_cache() {
    let mut guard = match STUDIO_STORE.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    *guard = None;
}

pub fn get_active_profile() -> ControllerProfile {
    let store = load_studio_store();
    store
        .profiles
        .iter()
        .find(|p| p.id == store.active_profile_id)
        .cloned()
        .unwrap_or_else(ControllerProfile::default_passthrough)
}

pub fn resolve_profile_for_foreground_exe(exe_name: Option<&str>) -> (ControllerProfile, bool) {
    let store = load_studio_store();
    if let Some(exe) = exe_name {
        let exe_lower = exe.trim().to_ascii_lowercase();
        if !exe_lower.is_empty() && exe_lower != "couchcord.exe" {
            if let Some(rule) = store.auto_rules.iter().find(|r| {
                r.enabled && r.match_exe.trim().to_ascii_lowercase() == exe_lower
            }) {
                if let Some(prof) = store.profiles.iter().find(|p| p.id == rule.profile_id) {
                    return (prof.clone(), true);
                }
            }
            if matches!(
                exe_lower.as_str(),
                "explorer.exe" | "shellexperiencehost.exe" | "searchhost.exe" | "applicationframehost.exe"
            ) {
                if let Some(desk) = store.profiles.iter().find(|p| p.id == store.desktop_profile_id) {
                    return (desk.clone(), false);
                }
            }
        }
    }
    let prof = store
        .profiles
        .iter()
        .find(|p| p.id == store.active_profile_id)
        .cloned()
        .unwrap_or_else(ControllerProfile::default_passthrough);
    (prof, false)
}

pub fn set_last_foreground_exe(exe: Option<String>) {
    let mut guard = match LAST_FOREGOUND_EXE.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    *guard = exe;
}

pub fn get_last_foreground_exe() -> Option<String> {
    match LAST_FOREGOUND_EXE.lock() {
        Ok(g) => g.clone(),
        Err(p) => p.into_inner().clone(),
    }
}

/// Evaluates response curve value in `0.0..=1.0`.
pub fn apply_curve_scalar(norm: f32, curve: StickCurveKind) -> f32 {
    let x = norm.clamp(0.0, 1.0);
    match curve {
        StickCurveKind::Linear => x,
        StickCurveKind::EnhancedPrecision => {
            // Gentle slow inner zone transitions smoothly into linear outer throw
            if x < 0.45 {
                x * 0.65
            } else {
                let t = (x - 0.45) / 0.55;
                0.2925 + t * (1.0 - 0.2925)
            }
        }
        StickCurveKind::Quadratic => x * x,
        StickCurveKind::Cubic => x * x * x,
        StickCurveKind::EaseOut => 1.0 - (1.0 - x) * (1.0 - x),
    }
}

/// Radial stick deadzone + outer cap + anti-deadzone + response curve shaping.
pub fn shape_stick_pair(raw_x: f32, raw_y: f32, tuning: &StickTuning) -> (f32, f32) {
    let x = raw_x.clamp(-1.0, 1.0);
    let y = if tuning.invert_y {
        -raw_y.clamp(-1.0, 1.0)
    } else {
        raw_y.clamp(-1.0, 1.0)
    };

    let mag = (x * x + y * y).sqrt();
    let dz = tuning.inner_deadzone.clamp(0.0, 0.48);
    if mag <= dz {
        return (0.0, 0.0);
    }

    let cap = tuning.outer_cap.clamp(dz + 0.1, 1.0);
    let linear = ((mag - dz) / (cap - dz)).clamp(0.0, 1.0);
    let curved = apply_curve_scalar(linear, tuning.curve);
    let anti = tuning.anti_deadzone.clamp(0.0, 0.35);
    let scaled = if curved > 0.0 {
        (anti + curved * (1.0 - anti)) * tuning.sensitivity.clamp(0.3, 2.0)
    } else {
        0.0
    }
    .clamp(0.0, 1.0);

    let mut nx = (x / mag) * scaled;
    let mut ny = (y / mag) * scaled;

    let snap = tuning.axial_snap.clamp(0.0, 0.25);
    if snap > 0.0 {
        if nx.abs() < snap && ny.abs() > snap {
            nx = 0.0;
        }
        if ny.abs() < snap && nx.abs() > snap {
            ny = 0.0;
        }
    }

    (nx.clamp(-1.0, 1.0), ny.clamp(-1.0, 1.0))
}

pub fn shape_trigger(raw: f32, tuning: &TriggerTuning) -> f32 {
    let v = raw.clamp(0.0, 1.0);
    let dz = tuning.deadzone.clamp(0.0, 0.45);
    if v <= dz {
        return 0.0;
    }
    if tuning.hair_trigger {
        return 1.0;
    }
    let cap = tuning.max_cap.clamp(dz + 0.1, 1.0);
    let norm = ((v - dz) / (cap - dz)).clamp(0.0, 1.0);
    (norm * tuning.sensitivity.clamp(0.5, 2.0)).clamp(0.0, 1.0)
}

/// Computes effective Lightbar RGB applying optional battery-level tint & charging pulse.
pub fn effective_lightbar_rgb(
    cfg: &LightbarConfig,
    battery_percent: Option<u32>,
    charging: bool,
    now_ms: u64,
) -> [u8; 3] {
    if cfg.battery_indicator {
        if charging && cfg.charging_pulse {
            let phase = ((now_ms % 2600) as f32 / 2600.0) * std::f32::consts::TAU;
            let pulse = 0.35 + 0.65 * (0.5 + 0.5 * phase.sin());
            return [
                (cfg.r as f32 * pulse) as u8,
                (cfg.g as f32 * pulse) as u8,
                (cfg.b as f32 * pulse) as u8,
            ];
        }
        if let Some(pct) = battery_percent {
            if pct <= 15 {
                let blink = (now_ms / 450).is_multiple_of(2);
                return if blink { [244, 63, 94] } else { [70, 12, 22] };
            }
            if pct <= 30 {
                return [217, 119, 6];
            }
        }
    }
    [cfg.r, cfg.g, cfg.b]
}

fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    Some(xml[start..end].trim().to_string())
}

fn parse_ds4_curve_name(val: &str) -> StickCurveKind {
    match val.trim().to_ascii_lowercase().as_str() {
        "enhanced-precision" | "enhancedprecision" => StickCurveKind::EnhancedPrecision,
        "quadratic" => StickCurveKind::Quadratic,
        "cubic" => StickCurveKind::Cubic,
        "easeout" | "ease-out" => StickCurveKind::EaseOut,
        _ => StickCurveKind::Linear,
    }
}

fn map_ds4_control_name(tag: &str) -> Option<&'static str> {
    match tag {
        "Cross" => Some("south"),
        "Circle" => Some("east"),
        "Square" => Some("west"),
        "Triangle" => Some("north"),
        "L1" => Some("l1"),
        "R1" => Some("r1"),
        "L2" => Some("l2"),
        "R2" => Some("r2"),
        "Share" => Some("share"),
        "Options" => Some("options"),
        "L3" => Some("l3"),
        "R3" => Some("r3"),
        "TouchLeft" => Some("touch_left"),
        "TouchRight" => Some("touch_right"),
        "Mute" => Some("mute"),
        _ => None,
    }
}

fn map_ds4_vk_name(raw: &str) -> Option<(MappingTargetKind, String)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("Unbound") {
        return Some((MappingTargetKind::Unbound, String::new()));
    }
    if let Ok(vk) = trimmed.parse::<u32>() {
        let label = match vk {
            8 => "Backspace".to_string(),
            9 => "Tab".to_string(),
            13 => "Enter".to_string(),
            16 | 160 | 161 => "Shift".to_string(),
            17 | 162 | 163 => "Ctrl".to_string(),
            18 | 164 | 165 => "Alt".to_string(),
            27 => "Escape".to_string(),
            32 => "Space".to_string(),
            37 => "ArrowLeft".to_string(),
            38 => "ArrowUp".to_string(),
            39 => "ArrowRight".to_string(),
            40 => "ArrowDown".to_string(),
            65..=90 => char::from_u32(vk).map(|c| c.to_string()).unwrap_or_else(|| format!("VK_{vk}")),
            112..=123 => format!("F{}", vk - 111),
            _ => format!("VK_{vk}"),
        };
        return Some((MappingTargetKind::KeyboardKey, label));
    }
    if trimmed.starts_with("Mouse") {
        return Some((MappingTargetKind::MouseButton, trimmed.to_string()));
    }
    Some((MappingTargetKind::GamepadButton, trimmed.to_string()))
}

/// Parses a single DS4Windows `.xml` profile string into a CouchCord `ControllerProfile`.
pub fn parse_ds4windows_profile_xml(
    name: &str,
    xml: &str,
) -> (ControllerProfile, Vec<String>) {
    let mut warnings = Vec::new();
    let mut profile = ControllerProfile::default_passthrough();
    let clean_name = name.trim().trim_end_matches(".xml").trim();
    profile.name = format!("{clean_name} (Imported)");
    let slug: String = clean_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
        .collect();
    profile.id = format!("ds4-{slug}");

    let out_dev = extract_xml_tag(xml, "OutputContDevice").unwrap_or_default();
    if out_dev.eq_ignore_ascii_case("X360") || out_dev.eq_ignore_ascii_case("Xbox360") {
        profile.output_mode = OutputMode::VirtualX360;
        profile.hide_physical_pad = true;
    } else if out_dev.eq_ignore_ascii_case("DS4") {
        profile.output_mode = OutputMode::VirtualDs4;
        profile.hide_physical_pad = true;
    } else {
        profile.output_mode = OutputMode::Passthrough;
        profile.hide_physical_pad = false;
    }

    if let Some(dz) = extract_xml_tag(xml, "LSDeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.left_stick.inner_deadzone = if dz > 1.0 { (dz / 100.0).clamp(0.0, 0.45) } else { dz.clamp(0.0, 0.45) };
    }
    if let Some(dz) = extract_xml_tag(xml, "RSDeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.right_stick.inner_deadzone = if dz > 1.0 { (dz / 100.0).clamp(0.0, 0.45) } else { dz.clamp(0.0, 0.45) };
    }
    if let Some(anti) = extract_xml_tag(xml, "LSAntiDeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.left_stick.anti_deadzone = (anti / 100.0).clamp(0.0, 0.3);
    }
    if let Some(anti) = extract_xml_tag(xml, "RSAntiDeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.right_stick.anti_deadzone = (anti / 100.0).clamp(0.0, 0.3);
    }
    if let Some(curve) = extract_xml_tag(xml, "LSOutputCurve") {
        profile.left_stick.curve = parse_ds4_curve_name(&curve);
    }
    if let Some(curve) = extract_xml_tag(xml, "RSOutputCurve") {
        profile.right_stick.curve = parse_ds4_curve_name(&curve);
    }

    if let Some(dz) = extract_xml_tag(xml, "L2DeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.l2.deadzone = if dz > 1.0 { (dz / 100.0).clamp(0.0, 0.45) } else { dz.clamp(0.0, 0.45) };
    }
    if let Some(dz) = extract_xml_tag(xml, "R2DeadZone").and_then(|v| v.parse::<f32>().ok()) {
        profile.r2.deadzone = if dz > 1.0 { (dz / 100.0).clamp(0.0, 0.45) } else { dz.clamp(0.0, 0.45) };
    }

    if let Some(color_str) = extract_xml_tag(xml, "Color") {
        let nums: Vec<u8> = color_str
            .split(',')
            .filter_map(|p| p.trim().parse::<u8>().ok())
            .collect();
        if nums.len() >= 3 {
            profile.lightbar.r = nums[0];
            profile.lightbar.g = nums[1];
            profile.lightbar.b = nums[2];
        }
    }

    if let Some(tp_mode) = extract_xml_tag(xml, "TouchpadOutputMode") {
        profile.touchpad.mode = match tp_mode.to_ascii_lowercase().as_str() {
            "controls" => TouchpadMode::ZoneButtons,
            "passthrough" => TouchpadMode::Passthrough,
            _ => TouchpadMode::TouchMouse,
        };
    }

    if let Some(r_boost) = extract_xml_tag(xml, "RumbleBoost").and_then(|v| v.parse::<u8>().ok()) {
        profile.rumble_left_pct = r_boost.clamp(0, 100);
        profile.rumble_right_pct = r_boost.clamp(0, 100);
    }

    for tag in [
        "Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Share", "Options", "L3",
        "R3", "TouchLeft", "TouchRight",
    ] {
        if let Some(raw_val) = extract_xml_tag(xml, tag) {
            if let (Some(src), Some((kind, val))) = (map_ds4_control_name(tag), map_ds4_vk_name(&raw_val)) {
                profile.mappings.push(MappingRule {
                    source: src.to_string(),
                    target_kind: kind,
                    target_value: val,
                    macro_id: None,
                });
            }
        }
    }

    if xml.contains("<ShiftModifier") {
        warnings.push("DS4Windows shift-modifiers skipped (direct mappings preserved)".to_string());
    }

    (profile, warnings)
}

pub fn parse_ds4windows_auto_profiles_xml(
    xml: &str,
    imported_profiles: &[ControllerProfile],
) -> Vec<AutoProfileRule> {
    let mut rules = Vec::new();
    let mut cursor = 0usize;
    let map_by_name: HashMap<String, String> = imported_profiles
        .iter()
        .map(|p| {
            let orig = p.name.trim_end_matches(" (Imported)").to_ascii_lowercase();
            (orig, p.id.clone())
        })
        .collect();

    while let Some(rel) = xml[cursor..].find("<Program ") {
        let start = cursor + rel;
        let Some(rel_end) = xml[start..].find("</Program>") else {
            break;
        };
        let end = start + rel_end + "</Program>".len();
        let block = &xml[start..end];
        cursor = end;

        if let Some(path_idx) = block.find("path=\"") {
            let p_start = path_idx + 6;
            if let Some(q_end) = block[p_start..].find('"') {
                let raw_path = &block[p_start..p_start + q_end];
                let exe_name = Path::new(raw_path)
                    .file_name()
                    .map(|f| f.to_string_lossy().to_string())
                    .unwrap_or_else(|| raw_path.to_string());
                if exe_name.eq_ignore_ascii_case("couchcord.exe") {
                    continue;
                }
                if let Some(ctrl1) = extract_xml_tag(block, "Controller1") {
                    if let Some(pid) = map_by_name.get(&ctrl1.to_ascii_lowercase()) {
                        rules.push(AutoProfileRule {
                            id: format!("ds4auto-{}", rules.len() + 1),
                            match_exe: exe_name.clone(),
                            title: exe_name,
                            profile_id: pid.clone(),
                            enabled: true,
                        });
                    }
                }
            }
        }
    }
    rules
}

pub fn scan_ds4windows_profiles_on_disk() -> Vec<Ds4XmlScanItem> {
    let Ok(appdata) = std::env::var("APPDATA") else {
        return Vec::new();
    };
    let profiles_dir = PathBuf::from(appdata).join("DS4Windows").join("Profiles");
    let Ok(entries) = std::fs::read_dir(profiles_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()).map(|s| s.eq_ignore_ascii_case("xml")) != Some(true) {
            continue;
        }
        let stem = path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        if stem.eq_ignore_ascii_case("CouchCord") {
            continue;
        }
        if let Ok(xml) = std::fs::read_to_string(&path) {
            let (prof, warnings) = parse_ds4windows_profile_xml(&stem, &xml);
            out.push(Ds4XmlScanItem {
                file_path: path.to_string_lossy().to_string(),
                name: stem,
                output_mode: prof.output_mode,
                mapped_rules: prof.mappings.len(),
                warnings,
            });
        }
    }
    out
}

pub fn import_ds4windows_profiles_from_disk(selected_paths: Option<Vec<String>>) -> Result<Ds4ImportResult, String> {
    let scans = scan_ds4windows_profiles_on_disk();
    let targets: Vec<Ds4XmlScanItem> = match selected_paths {
        Some(paths) if !paths.is_empty() => scans
            .into_iter()
            .filter(|s| paths.iter().any(|p| p.eq_ignore_ascii_case(&s.file_path)))
            .collect(),
        _ => scans,
    };

    let mut store = load_studio_store();
    let mut imported_profiles = Vec::new();
    let mut skipped_notes = Vec::new();

    for item in &targets {
        if let Ok(xml) = std::fs::read_to_string(&item.file_path) {
            let (prof, mut warnings) = parse_ds4windows_profile_xml(&item.name, &xml);
            skipped_notes.append(&mut warnings);
            if let Some(slot) = store.profiles.iter_mut().find(|p| p.id == prof.id) {
                *slot = prof.clone();
            } else {
                store.profiles.push(prof.clone());
            }
            imported_profiles.push(prof);
        }
    }

    let mut imported_auto_rules = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let auto_path = PathBuf::from(appdata).join("DS4Windows").join("Auto Profiles.xml");
        if let Ok(auto_xml) = std::fs::read_to_string(auto_path) {
            imported_auto_rules = parse_ds4windows_auto_profiles_xml(&auto_xml, &imported_profiles);
            for rule in &imported_auto_rules {
                if !store.auto_rules.iter().any(|r| r.match_exe.eq_ignore_ascii_case(&rule.match_exe)) {
                    store.auto_rules.push(rule.clone());
                }
            }
        }
    }

    save_studio_store(store)?;
    Ok(Ds4ImportResult {
        imported_profiles,
        imported_auto_rules,
        skipped_notes,
    })
}

/// Converts a SetupAPI HID interface path (`\\?\hid#vid_054c&pid_0ce6#...#{guid}`)
/// into the Windows Device Instance ID format HidHide uses (`HID\VID_054C&PID_0CE6\...`).
pub fn hid_path_to_instance_id(raw_path: &str) -> Option<String> {
    let trimmed = raw_path
        .trim()
        .trim_start_matches(r"\\?\")
        .trim_start_matches(r"\??\");
    let before_guid = trimmed.split("#{ ").next().unwrap_or(trimmed);
    let before_guid = before_guid.split("#{").next().unwrap_or(before_guid);
    if !before_guid.to_ascii_lowercase().starts_with("hid#") {
        return None;
    }
    Some(before_guid.replace('#', r"\").to_ascii_uppercase())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shape_stick_respects_deadzone_and_curves() {
        let t = StickTuning {
            inner_deadzone: 0.10,
            outer_cap: 1.0,
            anti_deadzone: 0.0,
            axial_snap: 0.0,
            curve: StickCurveKind::Quadratic,
            sensitivity: 1.0,
            invert_y: false,
        };
        assert_eq!(shape_stick_pair(0.05, 0.05, &t), (0.0, 0.0));
        let (sx, sy) = shape_stick_pair(0.55, 0.0, &t);
        assert!(sx > 0.20 && sx < 0.30); // (0.45 / 0.90)^2 = 0.25
        assert_eq!(sy, 0.0);
    }

    #[test]
    fn imports_ds4windows_profile_and_auto_rules() {
        let sample = r#"
        <DS4Windows>
          <OutputContDevice>X360</OutputContDevice>
          <LSDeadZone>0.12</LSDeadZone>
          <RSOutputCurve>Quadratic</RSOutputCurve>
          <Color>56,189,248</Color>
          <Cross>32</Cross>
          <RumbleBoost>80</RumbleBoost>
        </DS4Windows>"#;
        let (prof, _warn) = parse_ds4windows_profile_xml("Shooter", sample);
        assert_eq!(prof.output_mode, OutputMode::VirtualX360);
        assert!((prof.left_stick.inner_deadzone - 0.12).abs() < 0.001);
        assert_eq!(prof.right_stick.curve, StickCurveKind::Quadratic);
        assert_eq!((prof.lightbar.r, prof.lightbar.g, prof.lightbar.b), (56, 189, 248));
        assert_eq!(prof.rumble_left_pct, 80);
        assert!(prof.mappings.iter().any(|m| m.source == "south" && m.target_value == "Space"));

        let auto_xml = r#"
        <Programs>
          <Program path="C:\Games\HaloInfinite.exe">
            <Controller1>Shooter</Controller1>
          </Program>
        </Programs>"#;
        let rules = parse_ds4windows_auto_profiles_xml(auto_xml, &[prof]);
        assert_eq!(rules.len(), 1);
        assert!(rules[0].match_exe.eq_ignore_ascii_case("HaloInfinite.exe"));
    }

    #[test]
    fn converts_hid_interface_path_to_instance_id() {
        let id = hid_path_to_instance_id(
            r"\\?\hid#vid_054c&pid_0ce6&mi_03#8&12ab34cd&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}",
        );
        assert_eq!(
            id.as_deref(),
            Some(r"HID\VID_054C&PID_0CE6&MI_03\8&12AB34CD&0&0000")
        );
    }
}

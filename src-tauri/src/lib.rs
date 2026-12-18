mod controller;
mod controller_profile;
mod drivers;
mod platform;
mod spotify;
mod system;

use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State,
    WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_window_state::StateFlags;

const INJECTED_CSS: &str = include_str!("../../src-inject/dist/couchcord.css");
const INJECTED_JS: &str = include_str!("../../src-inject/dist/couchcord.js");
const TRAY_ICON_BYTES: &[u8] = include_bytes!("../icons/32x32.png");
const SHARED_WEBVIEW_ARGS: &str = "--js-flags=--max-old-space-size=256 --disable-features=Translate,BackForwardCache,MediaRouter,OptimizationHints,SidePanelPinning,msEdgeShoppingAssist,SpareRendererForSitePerProcess,Prerender2,SpeculationRules,msImplicitSignin --disable-background-networking --disk-cache-size=33554432 --media-cache-size=33554432";

const PIP_WIDTH: f64 = 264.0;
const PIP_HEIGHT: f64 = 244.0;
const PIP_MARGIN: i32 = 16;
const DEFAULT_HUD_WIDTH: u32 = 1440;
const DEFAULT_HUD_HEIGHT: u32 = 860;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum HudMode {
    #[serde(rename = "HUD_ACTIVE")]
    HudActive,
    #[serde(rename = "PIP_VOICE")]
    PipVoice,
    #[serde(rename = "OSK_ONLY")]
    OskOnly,
    #[serde(rename = "HIDDEN")]
    Hidden,
}

impl HudMode {
    pub fn from_wire(value: &str) -> Option<Self> {
        match value.trim().to_ascii_uppercase().as_str() {
            "HUD_ACTIVE" => Some(Self::HudActive),
            "PIP_VOICE" => Some(Self::PipVoice),
            "OSK_ONLY" => Some(Self::OskOnly),
            "HIDDEN" => Some(Self::Hidden),
            _ => None,
        }
    }

    pub fn as_wire(self) -> &'static str {
        match self {
            Self::HudActive => "HUD_ACTIVE",
            Self::PipVoice => "PIP_VOICE",
            Self::OskOnly => "OSK_ONLY",
            Self::Hidden => "HIDDEN",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CouchCordSnapshot {
    pub mode: HudMode,
    pub in_voice: bool,
    pub classic_ui: bool,
    pub is_maximized: bool,
    pub paint_generation: u64,
}

pub struct AppState {
    pub mode: HudMode,
    pub in_voice: bool,
    pub classic_ui: bool,
    pub is_maximized: bool,
    pub saved_hud_bounds: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
    pub window_cloaked: bool,
    pub ram_saver: bool,
    pub eco_suspend_minutes: u64,
    pub eco_generation: u64,
    pub paint_generation: u64,
    pub auto_osk: bool,
    pub preferred_audio_output_id: Option<String>,
    pub preferred_audio_input_id: Option<String>,
    pub audio_hijack_guard: bool,
    pub pip_perf_overlay: bool,
    pub voice_ducking: bool,
    pub onboarding_completed: bool,
    pub couch_shell_mode: bool,
    pub tv_safe_zone_pct: f32,
    pub ui_scale_pct: u32,
    pub pending_display_revert: Option<(u32, u32, u32, u64)>,
    pub display_revert_gen: u64,
    pub spotify_running: bool,
    pub spotify_classic_ui: bool,
    pub spotify_now_playing_toast: bool,
    pub spotify_auto_unload_minutes: u64,
    pub spotify_last_toast_track_key: String,
    pub spotify_state: spotify::SpotifySnapshot,
}

impl AppState {
    fn snapshot(&self) -> CouchCordSnapshot {
        CouchCordSnapshot {
            mode: self.mode,
            in_voice: self.in_voice,
            classic_ui: self.classic_ui,
            is_maximized: self.is_maximized,
            paint_generation: self.paint_generation,
        }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            mode: HudMode::Hidden,
            in_voice: false,
            classic_ui: false,
            is_maximized: true,
            saved_hud_bounds: None,
            window_cloaked: true,
            ram_saver: true,
            eco_suspend_minutes: default_eco_suspend_minutes(),
            eco_generation: 0,
            paint_generation: 0,
            auto_osk: true,
            preferred_audio_output_id: None,
            preferred_audio_input_id: None,
            audio_hijack_guard: true,
            pip_perf_overlay: false,
            voice_ducking: false,
            onboarding_completed: false,
            couch_shell_mode: false,
            tv_safe_zone_pct: 0.0,
            ui_scale_pct: default_ui_scale_pct(),
            pending_display_revert: None,
            display_revert_gen: 0,
            spotify_running: false,
            spotify_classic_ui: false,
            spotify_now_playing_toast: true,
            spotify_auto_unload_minutes: 10,
            spotify_last_toast_track_key: String::new(),
            spotify_state: spotify::SpotifySnapshot::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PersistedSettings {
    #[serde(default)]
    autostart_initialized: bool,
    #[serde(default = "default_true")]
    ram_saver: bool,
    #[serde(default = "default_eco_suspend_minutes")]
    eco_suspend_minutes: u64,
    #[serde(default = "default_bg_opacity")]
    bg_opacity: f32,
    #[serde(default = "default_true")]
    auto_osk: bool,
    #[serde(default = "default_true")]
    spotify_now_playing_toast: bool,
    #[serde(default = "default_spotify_auto_unload_minutes")]
    spotify_auto_unload_minutes: u64,
    #[serde(default)]
    preferred_audio_output_id: Option<String>,
    #[serde(default)]
    preferred_audio_input_id: Option<String>,
    #[serde(default = "default_true")]
    audio_hijack_guard: bool,
    #[serde(default)]
    pip_perf_overlay: bool,
    #[serde(default)]
    voice_ducking: bool,
    #[serde(default)]
    onboarding_completed: bool,
    #[serde(default)]
    disable_update_prompts: bool,
    #[serde(default)]
    couch_shell_mode: bool,
    #[serde(default)]
    tv_safe_zone_pct: f32,
    #[serde(default = "default_ui_scale_pct")]
    ui_scale_pct: u32,
    #[serde(default = "default_gyro_sensitivity")]
    gyro_sensitivity: f32,
    #[serde(default)]
    gyro_invert_y: bool,
    #[serde(default)]
    gyro_bias_x: i32,
    #[serde(default)]
    gyro_bias_y: i32,
    #[serde(default)]
    gyro_bias_z: i32,
}

fn default_true() -> bool {
    true
}

fn default_eco_suspend_minutes() -> u64 {
    3
}

fn default_bg_opacity() -> f32 {
    0.58
}

fn default_spotify_auto_unload_minutes() -> u64 {
    10
}

fn default_ui_scale_pct() -> u32 {
    100
}

fn default_gyro_sensitivity() -> f32 {
    1.0
}

impl Default for PersistedSettings {
    fn default() -> Self {
        Self {
            autostart_initialized: false,
            ram_saver: true,
            eco_suspend_minutes: default_eco_suspend_minutes(),
            bg_opacity: default_bg_opacity(),
            auto_osk: true,
            spotify_now_playing_toast: true,
            spotify_auto_unload_minutes: default_spotify_auto_unload_minutes(),
            preferred_audio_output_id: None,
            preferred_audio_input_id: None,
            audio_hijack_guard: true,
            pip_perf_overlay: false,
            voice_ducking: false,
            onboarding_completed: false,
            disable_update_prompts: false,
            couch_shell_mode: false,
            tv_safe_zone_pct: 0.0,
            ui_scale_pct: default_ui_scale_pct(),
            gyro_sensitivity: default_gyro_sensitivity(),
            gyro_invert_y: false,
            gyro_bias_x: 0,
            gyro_bias_y: 0,
            gyro_bias_z: 0,
        }
    }
}

fn config_file_path() -> Option<std::path::PathBuf> {
    std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .ok()
        .map(|base| std::path::PathBuf::from(base).join("CouchCord").join("settings.json"))
}

fn load_persisted_settings() -> PersistedSettings {
    let Some(path) = config_file_path() else {
        return PersistedSettings::default();
    };
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<PersistedSettings>(&raw).ok())
        .unwrap_or_default()
}

fn save_persisted_settings(settings: &PersistedSettings) -> Result<(), String> {
    let path = config_file_path().ok_or_else(|| "Unable to determine settings path".to_string())?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create settings directory: {error}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|error| format!("Failed to serialize settings: {error}"))?;
    std::fs::write(path, json).map_err(|error| format!("Failed to save settings: {error}"))?;
    Ok(())
}

fn build_bootstrap_script() -> String {
    let css_json = serde_json::to_string(INJECTED_CSS).unwrap_or_else(|_| "\"\"".to_string());
    format!(
        r#"
(function() {{
  if (window.top !== window.self) return;
  if (window.__COUCHCORD_BOOTSTRAPPED__) return;
  window.__COUCHCORD_BOOTSTRAPPED__ = true;

  var __ccCss = {css_json};
  var __ccBootCss = 'html.cc-booting, html.cc-booting body {{ background: transparent !important; overflow: hidden !important; }} html.cc-booting #app-mount {{ opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }}';

  function injectBootShield() {{
    var path = window.location.pathname || '';
    if (path.indexOf('/login') === 0 || path.indexOf('/register') === 0) return false;
    try {{
      if (!window.__ccBootSheet && typeof CSSStyleSheet !== 'undefined' && document.adoptedStyleSheets) {{
        var bootSheet = new CSSStyleSheet();
        bootSheet.replaceSync(__ccBootCss);
        document.adoptedStyleSheets = Array.from(document.adoptedStyleSheets).concat([bootSheet]);
        window.__ccBootSheet = bootSheet;
      }}
    }} catch (_e) {{}}
    var html = document.documentElement;
    if (!html) return false;
    html.classList.add('cc-booting');
    if (!document.getElementById('couchcord-boot-css')) {{
      var root = document.head || html;
      if (root) {{
        var bootStyle = document.createElement('style');
        bootStyle.id = 'couchcord-boot-css';
        bootStyle.textContent = __ccBootCss;
        root.appendChild(bootStyle);
      }}
    }}
    return true;
  }}

  function injectStyle() {{
    try {{
      if (!window.__ccAdoptedSheet && typeof CSSStyleSheet !== 'undefined' && document.adoptedStyleSheets) {{
        var sheet = new CSSStyleSheet();
        sheet.replaceSync(__ccCss);
        document.adoptedStyleSheets = Array.from(document.adoptedStyleSheets).concat([sheet]);
        window.__ccAdoptedSheet = sheet;
      }}
    }} catch (_e) {{}}

    var root = document.head || document.documentElement;
    if (!root || document.getElementById('couchcord-injected-css')) return;
    var style = document.createElement('style');
    style.id = 'couchcord-injected-css';
    var nonceEl = document.querySelector('style[nonce], script[nonce]');
    if (nonceEl) {{
      var n = nonceEl.nonce || nonceEl.getAttribute('nonce');
      if (n) style.setAttribute('nonce', n);
    }}
    style.textContent = __ccCss;
    root.appendChild(style);
  }}

  injectBootShield();
  injectStyle();

  if (!document.documentElement) {{
    try {{
      var bootObs = new MutationObserver(function () {{
        if (document.documentElement) {{
          injectBootShield();
          injectStyle();
          bootObs.disconnect();
        }}
      }});
      bootObs.observe(document, {{ childList: true, subtree: true }});
    }} catch (_e) {{}}
  }}
  document.addEventListener('readystatechange', function () {{
    injectBootShield();
    injectStyle();
  }});

  function bootScript() {{
    injectStyle();
    if (!document.body) {{
      document.addEventListener('DOMContentLoaded', bootScript, {{ once: true }});
      return;
    }}
    try {{
      {INJECTED_JS}
    }} catch (err) {{
      console.error('[CouchCord] Boot script error:', err);
      if (document.documentElement) {{
        document.documentElement.classList.remove('cc-booting');
      }}
    }}
  }}

  if (document.readyState === 'loading') {{
    document.addEventListener('DOMContentLoaded', bootScript, {{ once: true }});
  }} else {{
    bootScript();
  }}
}})();
"#
    )
}

fn sync_webview_state(window: &WebviewWindow, snapshot: &CouchCordSnapshot) {
    if let Ok(payload) = serde_json::to_string(snapshot) {
        let js = format!("window.__COUCHCORD_SYNC__ && window.__COUCHCORD_SYNC__({payload});");
        let _ = window.eval(&js);
    }
}

fn capture_hud_bounds(window: &WebviewWindow, state: &mut AppState) {
    if state.mode != HudMode::HudActive || state.is_maximized {
        return;
    }
    if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
        if size.width >= 600 && size.height >= 400 {
            state.saved_hud_bounds = Some((pos, size));
        }
    }
}

/// Resolves `PipVoice` to `Hidden` whenever the user is no longer in a voice channel.
fn resolve_target_hud_mode(target_mode: HudMode, in_voice: bool) -> HudMode {
    if target_mode == HudMode::PipVoice && !in_voice {
        HudMode::Hidden
    } else {
        target_mode
    }
}

/// Computes the next HUD mode when toggling the overlay via shortcut, tray, or button.
fn next_toggle_mode(current_mode: HudMode, in_voice: bool) -> HudMode {
    if matches!(current_mode, HudMode::HudActive | HudMode::OskOnly) {
        resolve_target_hud_mode(HudMode::PipVoice, in_voice)
    } else {
        HudMode::HudActive
    }
}

/// Clamps HUD backdrop opacity to the safe `[0.15, 0.95]` range (falling back on NaN).
fn clamp_bg_opacity(bg_opacity: f32) -> f32 {
    if bg_opacity.is_nan() {
        default_bg_opacity()
    } else {
        bg_opacity.clamp(0.15, 0.95)
    }
}

fn size_hud_fullscreen(window: &WebviewWindow) {
    if let Ok(Some(monitor)) = window.current_monitor().or_else(|_| window.primary_monitor()) {
        let size = *monitor.size();
        let pos = *monitor.position();
        let _ = window.set_position(pos);
        let _ = window.set_size(size);
    } else {
        let _ = window.maximize();
    }
}

fn restore_or_size_hud(
    window: &WebviewWindow,
    is_maximized: bool,
    saved: Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>,
) {
    if is_maximized {
        size_hud_fullscreen(window);
        return;
    }

    if let Some((pos, size)) = saved {
        if size.width >= 600 && size.height >= 400 {
            let _ = window.set_position(pos);
            let _ = window.set_size(size);
            return;
        }
    }

    if let Ok(Some(monitor)) = window.current_monitor().or_else(|_| window.primary_monitor()) {
        let work = monitor.work_area();
        let target_w = ((work.size.width as f64) * 0.88).round() as u32;
        let target_h = ((work.size.height as f64) * 0.86).round() as u32;
        let x = work.position.x + ((work.size.width.saturating_sub(target_w)) as i32) / 2;
        let y = work.position.y + ((work.size.height.saturating_sub(target_h)) as i32) / 2;
        let _ = window.set_position(PhysicalPosition::new(x, y));
        let _ = window.set_size(PhysicalSize::new(target_w.max(800), target_h.max(540)));
    } else {
        let _ = window.set_size(PhysicalSize::new(DEFAULT_HUD_WIDTH, DEFAULT_HUD_HEIGHT));
        let _ = window.center();
    }
}

fn position_pip_top_left(window: &WebviewWindow) {
    if let Ok(Some(monitor)) = window.current_monitor().or_else(|_| window.primary_monitor()) {
        let scale = monitor.scale_factor().max(1.0);
        let work = monitor.work_area();
        let margin_px = ((PIP_MARGIN as f64) * scale).round() as i32;
        let x = work.position.x + margin_px;
        let y = work.position.y + margin_px;
        let pip_w = (PIP_WIDTH * scale).round() as u32;
        let pip_h = (PIP_HEIGHT * scale).round() as u32;
        let _ = window.set_position(PhysicalPosition::new(x, y));
        let _ = window.set_size(PhysicalSize::new(pip_w, pip_h));
    } else {
        let _ = window.set_size(LogicalSize::new(PIP_WIDTH, PIP_HEIGHT));
    }
}

fn position_osk_bottom(window: &WebviewWindow) {
    if let Ok(Some(monitor)) = window.current_monitor().or_else(|_| window.primary_monitor()) {
        let work = monitor.work_area();
        let scale = monitor.scale_factor().max(1.0);
        let target_w = ((work.size.width as f64) * 0.86).round() as u32;
        let desired_logical_h = (520.0 * scale).round();
        let pct_h = (work.size.height as f64) * 0.50;
        let max_h = (work.size.height as f64) * 0.68;
        let min_h = (368.0 * scale).min(max_h);
        let target_h = desired_logical_h.max(pct_h).min(max_h).max(min_h).round() as u32;
        let clamped_w = target_w.max(720).min(work.size.width);
        let clamped_h = target_h.min(work.size.height);
        let x = work.position.x + ((work.size.width.saturating_sub(clamped_w)) as i32) / 2;
        let y = work.position.y + (work.size.height.saturating_sub(clamped_h)) as i32;
        let _ = window.set_position(PhysicalPosition::new(x, y));
        let _ = window.set_size(PhysicalSize::new(clamped_w, clamped_h));
    }
}

fn spawn_uncloak_fallback(
    app: &AppHandle,
    window: &WebviewWindow,
    paint_gen: u64,
    expected_mode: HudMode,
    delay_ms: u64,
) {
    let app_clone = app.clone();
    let win_clone = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(delay_ms));
        let state_ref = app_clone.state::<Mutex<AppState>>();
        let should_reveal = {
            let mut g = match state_ref.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            if g.window_cloaked && g.mode == expected_mode && g.paint_generation == paint_gen {
                g.window_cloaked = false;
                true
            } else {
                false
            }
        };
        if should_reveal {
            platform::set_window_cloaked(&win_clone, false);
        }
    });
}

pub fn apply_hud_mode(app: &AppHandle, target_mode: HudMode) -> CouchCordSnapshot {
    let Some(window) = app.get_webview_window("main") else {
        return CouchCordSnapshot {
            mode: target_mode,
            in_voice: false,
            classic_ui: false,
            is_maximized: true,
            paint_generation: 0,
        };
    };

    let snapshot = {
        let state_ref = app.state::<Mutex<AppState>>();
        let mut state = match state_ref.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };

        let effective_mode = resolve_target_hud_mode(target_mode, state.in_voice);

        if state.mode == HudMode::HudActive && effective_mode != HudMode::HudActive {
            capture_hud_bounds(&window, &mut state);
        }

        let prev_mode = state.mode;
        let changing = prev_mode != effective_mode;
        let was_hidden = prev_mode == HudMode::Hidden;
        let was_cloaked = state.window_cloaked;
        let is_maximized = state.is_maximized;
        let saved_bounds = state.saved_hud_bounds;
        let ram_saver = state.ram_saver;
        let eco_minutes = state.eco_suspend_minutes;
        let in_voice_now = state.in_voice;
        state.mode = effective_mode;
        state.eco_generation = state.eco_generation.wrapping_add(1);
        let eco_gen = state.eco_generation;
        if changing {
            state.paint_generation = state.paint_generation.wrapping_add(1);
            state.window_cloaked = true;
        } else if effective_mode == HudMode::Hidden {
            state.window_cloaked = true;
        } else if was_cloaked {
            state.window_cloaked = false;
        }
        let paint_gen = state.paint_generation;

        let snap = state.snapshot();
        drop(state);

        let fallback_ms = if was_hidden { 650 } else { 420 };

        match effective_mode {
            HudMode::HudActive => {
                if changing {
                    // Cloak via DWM before resizing/showing so WebView2 paints fullscreen
                    // while hidden from display, preventing white flashes or PiP stretching.
                    platform::set_window_cloaked(&window, true);
                }
                platform::set_webview_memory_usage_target(&window, false);
                platform::set_webview_suspended(&window, false);
                sync_webview_state(&window, &snap);
                let _ = window.set_focusable(true);
                platform::set_pip_window_style(&window, false);
                let _ = window.set_ignore_cursor_events(false);
                restore_or_size_hud(&window, is_maximized, saved_bounds);
                let _ = window.show();
                platform::focus_overlay_window(&window);
                if changing {
                    platform::switch_ds4_profile(true);
                    spawn_uncloak_fallback(app, &window, paint_gen, HudMode::HudActive, fallback_ms);
                } else if was_cloaked {
                    platform::set_window_cloaked(&window, false);
                }
            }
            HudMode::PipVoice => {
                if changing {
                    platform::set_window_cloaked(&window, true);
                }
                if prev_mode == HudMode::HudActive || prev_mode == HudMode::OskOnly {
                    platform::switch_ds4_profile(false);
                    platform::suppress_auto_osk_briefly();
                }
                platform::set_webview_memory_usage_target(&window, true);
                platform::set_webview_suspended(&window, false);
                if changing {
                    platform::set_pip_window_style(&window, true);
                    position_pip_top_left(&window);
                    let _ = window.set_always_on_top(true);
                    let _ = window.set_ignore_cursor_events(true);
                    platform::release_overlay_focus(&window, true);
                    platform::show_pip_no_activate(&window);
                    spawn_uncloak_fallback(app, &window, paint_gen, HudMode::PipVoice, fallback_ms);
                } else if was_cloaked {
                    platform::set_window_cloaked(&window, false);
                }
                if changing && ram_saver {
                    std::thread::spawn(|| {
                        std::thread::sleep(std::time::Duration::from_millis(550));
                        let _ = platform::trim_couchcord_working_sets();
                    });
                }
            }
            HudMode::OskOnly => {
                if changing {
                    platform::set_window_cloaked(&window, true);
                }
                platform::set_webview_memory_usage_target(&window, false);
                platform::set_webview_suspended(&window, false);
                let _ = window.set_focusable(true);
                platform::set_pip_window_style(&window, false);
                let _ = window.set_resizable(false);
                let _ = window.set_ignore_cursor_events(false);
                position_osk_bottom(&window);
                let _ = window.show();
                platform::focus_overlay_window(&window);
                platform::suppress_auto_osk_briefly();
                if prev_mode != HudMode::HudActive && prev_mode != HudMode::OskOnly {
                    platform::switch_ds4_profile(true);
                }
                if changing {
                    spawn_uncloak_fallback(app, &window, paint_gen, HudMode::OskOnly, fallback_ms);
                } else if was_cloaked {
                    platform::set_window_cloaked(&window, false);
                }
            }
            HudMode::Hidden => {
                if prev_mode == HudMode::HudActive || prev_mode == HudMode::OskOnly {
                    platform::switch_ds4_profile(false);
                    platform::suppress_auto_osk_briefly();
                }
                platform::set_window_cloaked(&window, true);
                let _ = window.set_ignore_cursor_events(false);
                let _ = window.hide();
                platform::release_overlay_focus(&window, false);
                platform::set_webview_memory_usage_target(&window, true);
                if ram_saver {
                    std::thread::spawn(|| {
                        std::thread::sleep(std::time::Duration::from_millis(550));
                        let _ = platform::trim_couchcord_working_sets();
                    });
                }
                if eco_minutes > 0 && !in_voice_now {
                    let app_clone = app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_secs(eco_minutes.saturating_mul(60)));
                        let state_ref = app_clone.state::<Mutex<AppState>>();
                        let should_suspend = {
                            let g = match state_ref.lock() {
                                Ok(g) => g,
                                Err(p) => p.into_inner(),
                            };
                            g.eco_generation == eco_gen && g.mode == HudMode::Hidden && !g.in_voice
                        };
                        if should_suspend {
                            if let Some(w) = app_clone.get_webview_window("main") {
                                platform::set_webview_suspended(&w, true);
                            }
                            let _ = platform::trim_couchcord_working_sets();
                        }
                    });
                }
            }
        }

        snap
    };

    sync_webview_state(&window, &snapshot);
    snapshot
}

pub fn toggle_overlay(app: &AppHandle) {
    let target = {
        let state_ref = app.state::<Mutex<AppState>>();
        let state = match state_ref.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        next_toggle_mode(state.mode, state.in_voice)
    };
    apply_hud_mode(app, target);
}

pub fn toggle_osk_overlay(app: &AppHandle) {
    let (curr_mode, in_voice) = {
        let state_ref = app.state::<Mutex<AppState>>();
        let state = match state_ref.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        (state.mode, state.in_voice)
    };

    if curr_mode == HudMode::HudActive {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.eval("window.__COUCHCORD_OPEN_OSK__ && window.__COUCHCORD_OPEN_OSK__();");
        }
        return;
    }

    if curr_mode == HudMode::OskOnly {
        apply_hud_mode(app, resolve_target_hud_mode(HudMode::PipVoice, in_voice));
    } else {
        apply_hud_mode(app, HudMode::OskOnly);
    }
}

fn dismiss_hud_for_external_focus(app: &AppHandle) {
    let in_voice = {
        let state_ref = app.state::<Mutex<AppState>>();
        let g = match state_ref.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        g.in_voice
    };
    apply_hud_mode(app, resolve_target_hud_mode(HudMode::PipVoice, in_voice));
}

#[tauri::command]
fn set_voice_state(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    in_voice: bool,
) -> CouchCordSnapshot {
    let mut transition_mode: Option<HudMode> = None;
    let snapshot = {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.in_voice = in_voice;
        if !in_voice && guard.mode == HudMode::PipVoice {
            transition_mode = Some(HudMode::Hidden);
        }
        CouchCordSnapshot {
            mode: guard.mode,
            in_voice: guard.in_voice,
            classic_ui: guard.classic_ui,
            is_maximized: guard.is_maximized,
            paint_generation: guard.paint_generation,
        }
    };

    if let Some(next_mode) = transition_mode {
        apply_hud_mode(&app, next_mode)
    } else {
        if let Some(window) = app.get_webview_window("main") {
            sync_webview_state(&window, &snapshot);
        }
        snapshot
    }
}

#[tauri::command]
fn overlay_paint_ready(app: AppHandle, state: State<'_, Mutex<AppState>>, generation: u64) {
    let should_reveal = {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if guard.window_cloaked
            && guard.mode != HudMode::Hidden
            && guard.paint_generation == generation
        {
            guard.window_cloaked = false;
            true
        } else {
            false
        }
    };
    if should_reveal {
        if let Some(window) = app.get_webview_window("main") {
            platform::set_window_cloaked(&window, false);
        }
    }
}

#[tauri::command]
fn set_hud_mode(app: AppHandle, mode: String) -> Result<CouchCordSnapshot, String> {
    let parsed = HudMode::from_wire(&mode).ok_or_else(|| {
        format!("Unsupported HUD mode: {mode}. Expected HUD_ACTIVE, PIP_VOICE, or HIDDEN")
    })?;
    Ok(apply_hud_mode(&app, parsed))
}

#[tauri::command]
fn toggle_classic_ui(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    enabled: bool,
) -> CouchCordSnapshot {
    let snapshot = {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.classic_ui = enabled;
        guard.snapshot()
    };

    if let Some(window) = app.get_webview_window("main") {
        sync_webview_state(&window, &snapshot);
    }
    snapshot
}

#[tauri::command]
fn toggle_hud_maximize(app: AppHandle, state: State<'_, Mutex<AppState>>) -> CouchCordSnapshot {
    let window = app.get_webview_window("main");
    let (snapshot, saved_bounds) = {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if let Some(ref win) = window {
            if !guard.is_maximized {
                capture_hud_bounds(win, &mut guard);
            }
        }
        guard.is_maximized = !guard.is_maximized;
        if guard.mode == HudMode::HudActive {
            guard.paint_generation = guard.paint_generation.wrapping_add(1);
            guard.window_cloaked = true;
        }
        (guard.snapshot(), guard.saved_hud_bounds)
    };

    if let Some(win) = window {
        if snapshot.mode == HudMode::HudActive {
            platform::set_window_cloaked(&win, true);
            restore_or_size_hud(&win, snapshot.is_maximized, saved_bounds);
            sync_webview_state(&win, &snapshot);
            spawn_uncloak_fallback(
                &app,
                &win,
                snapshot.paint_generation,
                HudMode::HudActive,
                320,
            );
        } else {
            sync_webview_state(&win, &snapshot);
        }
    }
    snapshot
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<'_, Mutex<AppState>>) {
    spotify::close_spotify_windows(&app, state.inner());
    platform::switch_ds4_profile(false);
    drivers::hidhide_clear_all_for_uninstall();
    app.exit(0);
}

#[tauri::command]
fn get_couchcord_state(state: State<'_, Mutex<AppState>>) -> CouchCordSnapshot {
    let guard = match state.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    guard.snapshot()
}

fn main_window_hwnd_raw(app: &AppHandle) -> isize {
    #[cfg(target_os = "windows")]
    {
        app.get_webview_window("main")
            .and_then(|w| w.hwnd().ok())
            .map(|h| h.0 as isize)
            .unwrap_or(0)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        0
    }
}

#[tauri::command]
async fn get_system_snapshot(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<system::SystemSnapshot, String> {
    let self_hwnd = main_window_hwnd_raw(&app);
    let (pref_out, pref_in, guard) = {
        let g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        (
            g.preferred_audio_output_id.clone(),
            g.preferred_audio_input_id.clone(),
            g.audio_hijack_guard,
        )
    };
    tauri::async_runtime::spawn_blocking(move || {
        if pref_out.is_none() && pref_in.is_none() && guard {
            system::build_system_snapshot(&app, self_hwnd)
        } else {
            system::build_system_snapshot_with_prefs(&app, self_hwnd, pref_out, pref_in, guard)
        }
    })
    .await
    .map_err(|e| format!("System snapshot task failed: {e}"))
}

#[tauri::command]
fn focus_app_window(app: AppHandle, hwnd: isize) -> Result<String, String> {
    system::focus_app_window(hwnd)?;
    dismiss_hud_for_external_focus(&app);
    Ok("Switched to app".to_string())
}

#[tauri::command]
fn close_app_window(hwnd: isize, force: bool) -> Result<String, String> {
    system::close_app_window(hwnd, force)?;
    Ok(if force {
        "Force closed application".to_string()
    } else {
        "Sent close request".to_string()
    })
}

#[tauri::command]
fn launch_or_focus_playnite(app: AppHandle) -> Result<String, String> {
    let msg = system::launch_or_focus_playnite(main_window_hwnd_raw(&app))?;
    dismiss_hud_for_external_focus(&app);
    Ok(msg)
}

#[tauri::command]
fn launch_or_focus_launcher(app: AppHandle, id: String) -> Result<String, String> {
    let msg = system::launch_or_focus_launcher(&id, main_window_hwnd_raw(&app))?;
    dismiss_hud_for_external_focus(&app);
    Ok(msg)
}

#[tauri::command]
fn refocus_active_game(app: AppHandle) -> Result<String, String> {
    let msg = system::refocus_active_game(main_window_hwnd_raw(&app))?;
    dismiss_hud_for_external_focus(&app);
    Ok(msg)
}

#[tauri::command]
async fn get_game_library(
    app: AppHandle,
    force_refresh: bool,
) -> Result<Vec<system::GameLibraryEntry>, String> {
    let self_hwnd = main_window_hwnd_raw(&app);
    tauri::async_runtime::spawn_blocking(move || system::scan_game_library(self_hwnd, force_refresh))
        .await
        .map_err(|e| format!("Game library scan task failed: {e}"))
}

#[tauri::command]
async fn get_game_covers(
    ids: Vec<String>,
) -> Result<std::collections::HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || system::load_game_covers_data_urls(&ids))
        .await
        .map_err(|e| format!("Game covers load task failed: {e}"))
}

#[tauri::command]
async fn launch_game(app: AppHandle, launch_uri: String) -> Result<String, String> {
    let msg = tauri::async_runtime::spawn_blocking(move || system::launch_game_uri(&launch_uri))
        .await
        .map_err(|e| format!("Launch game task failed: {e}"))??;
    dismiss_hud_for_external_focus(&app);
    Ok(msg)
}

#[tauri::command]
async fn browse_game_directory(path: Option<String>) -> Result<system::DirectoryListing, String> {
    tauri::async_runtime::spawn_blocking(move || system::browse_game_directory(path))
        .await
        .map_err(|e| format!("Browse game directory task failed: {e}"))?
}

#[tauri::command]
async fn add_custom_game(
    title: Option<String>,
    exe_path: String,
) -> Result<system::GameLibraryEntry, String> {
    tauri::async_runtime::spawn_blocking(move || system::add_custom_game(title, exe_path))
        .await
        .map_err(|e| format!("Add custom game task failed: {e}"))?
}

#[tauri::command]
async fn remove_custom_game(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::remove_custom_game(&id))
        .await
        .map_err(|e| format!("Remove custom game task failed: {e}"))?
}

#[tauri::command]
async fn refresh_game_cover(id: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || system::refresh_game_cover(&id))
        .await
        .map_err(|e| format!("Refresh game cover task failed: {e}"))?
}

#[tauri::command]
async fn get_game_profile(game_id: String) -> Result<system::GameLaunchProfile, String> {
    tauri::async_runtime::spawn_blocking(move || system::get_game_profile(&game_id))
        .await
        .map_err(|e| format!("Get game profile task failed: {e}"))
}

#[tauri::command]
async fn save_game_profile(profile: system::GameLaunchProfile) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::save_game_profile(&profile))
        .await
        .map_err(|e| format!("Save game profile task failed: {e}"))?
}

#[tauri::command]
fn set_air_mouse_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    if enabled {
        dismiss_hud_for_external_focus(&app);
        let exit_app = app.clone();
        controller::start_air_mouse(move || {
            apply_hud_mode(&exit_app, HudMode::HudActive);
        });
        Ok(true)
    } else {
        controller::stop_air_mouse();
        Ok(false)
    }
}

#[tauri::command]
fn get_native_controller_state() -> controller::NativeControllerState {
    controller::get_last_native_controller_state()
}

#[tauri::command]
fn set_controller_stream_active(active: bool) {
    controller::set_telemetry_stream_active(active);
}

#[tauri::command]
fn set_gyro_settings(sensitivity: f32, invert_y: bool) -> Result<controller::GyroConfig, String> {
    let mut persisted = load_persisted_settings();
    let clamped_sens = if sensitivity.is_nan() {
        1.0
    } else {
        sensitivity.clamp(0.4, 2.5)
    };
    persisted.gyro_sensitivity = clamped_sens;
    persisted.gyro_invert_y = invert_y;
    save_persisted_settings(&persisted)?;

    let cfg = controller::GyroConfig {
        sensitivity: clamped_sens,
        deadzone: 38,
        invert_y,
        bias_x: persisted.gyro_bias_x,
        bias_y: persisted.gyro_bias_y,
        bias_z: persisted.gyro_bias_z,
    };
    controller::set_gyro_config(cfg.clone());
    Ok(cfg)
}

#[tauri::command]
async fn calibrate_gyro_zero() -> Result<controller::GyroConfig, String> {
    let cfg = tauri::async_runtime::spawn_blocking(controller::calibrate_gyro_zero_now)
        .await
        .map_err(|e| format!("Gyro calibration task failed: {e}"))??;
    let mut persisted = load_persisted_settings();
    persisted.gyro_bias_x = cfg.bias_x;
    persisted.gyro_bias_y = cfg.bias_y;
    persisted.gyro_bias_z = cfg.bias_z;
    save_persisted_settings(&persisted)?;
    Ok(cfg)
}

#[tauri::command]
fn set_display_calibration(
    state: State<'_, Mutex<AppState>>,
    tv_safe_zone_pct: f32,
    ui_scale_pct: u32,
) -> Result<(), String> {
    let safe_pct = if tv_safe_zone_pct.is_nan() {
        0.0
    } else {
        tv_safe_zone_pct.clamp(0.0, 6.0)
    };
    let scale_pct = ui_scale_pct.clamp(90, 135);
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.tv_safe_zone_pct = safe_pct;
        guard.ui_scale_pct = scale_pct;
    }
    let mut persisted = load_persisted_settings();
    persisted.tv_safe_zone_pct = safe_pct;
    persisted.ui_scale_pct = scale_pct;
    save_persisted_settings(&persisted)?;
    Ok(())
}

#[tauri::command]
fn set_couch_shell_mode(state: State<'_, Mutex<AppState>>, enabled: bool) -> Result<bool, String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.couch_shell_mode = enabled;
    }
    let mut persisted = load_persisted_settings();
    persisted.couch_shell_mode = enabled;
    save_persisted_settings(&persisted)?;
    Ok(enabled)
}

#[tauri::command]
fn exit_to_desktop(app: AppHandle) -> Result<(), String> {
    dismiss_hud_for_external_focus(&app);
    Ok(())
}

#[tauri::command]
fn enter_couch_shell(app: AppHandle, state: State<'_, Mutex<AppState>>) -> Result<(), String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.is_maximized = true;
    }
    apply_hud_mode(&app, HudMode::HudActive);
    Ok(())
}

#[tauri::command]
async fn force_kill_active_game(app: AppHandle) -> Result<String, String> {
    let self_hwnd = main_window_hwnd_raw(&app);
    let msg = tauri::async_runtime::spawn_blocking(move || system::force_kill_active_game(self_hwnd))
        .await
        .map_err(|e| format!("Force kill task failed: {e}"))??;
    apply_hud_mode(&app, HudMode::HudActive);
    Ok(msg)
}

#[tauri::command]
async fn set_default_audio_device(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::set_default_audio_device(&id))
        .await
        .map_err(|e| format!("Audio switch task failed: {e}"))?
}

#[tauri::command]
fn set_preferred_audio_device(
    _app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    is_input: bool,
    id: Option<String>,
) -> Result<(), String> {
    let normalized = id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        if is_input {
            guard.preferred_audio_input_id = normalized.clone();
        } else {
            guard.preferred_audio_output_id = normalized.clone();
        }
    }
    let mut persisted = load_persisted_settings();
    if is_input {
        persisted.preferred_audio_input_id = normalized;
    } else {
        persisted.preferred_audio_output_id = normalized;
    }
    save_persisted_settings(&persisted)?;
    Ok(())
}

#[tauri::command]
async fn restore_preferred_audio(
    _app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, String> {
    let (pref_out, pref_in) = {
        let guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        (
            guard.preferred_audio_output_id.clone(),
            guard.preferred_audio_input_id.clone(),
        )
    };
    if pref_out.is_none() && pref_in.is_none() {
        return Err("No preferred audio device pinned".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        system::restore_preferred_audio(pref_out.as_deref(), pref_in.as_deref())
            .unwrap_or_else(|| "Preferred audio already active".to_string())
    })
    .await
    .map_err(|e| format!("Restore audio task failed: {e}"))
}

#[tauri::command]
fn set_audio_hijack_guard(
    _app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    enabled: bool,
) -> Result<(), String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.audio_hijack_guard = enabled;
    }
    let mut persisted = load_persisted_settings();
    persisted.audio_hijack_guard = enabled;
    save_persisted_settings(&persisted)?;
    Ok(())
}

fn resync_overlay_after_display_change(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (mode, is_maximized) = {
        let state_ref = app.state::<Mutex<AppState>>();
        let mut guard = match state_ref.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        // Clear any windowed bounds captured at the old display resolution.
        guard.saved_hud_bounds = None;
        (guard.mode, guard.is_maximized)
    };

    match mode {
        HudMode::HudActive => {
            restore_or_size_hud(&window, is_maximized, None);
            platform::set_window_cloaked(&window, false);
            platform::focus_overlay_window(&window);
        }
        HudMode::PipVoice => {
            position_pip_top_left(&window);
            platform::set_window_cloaked(&window, false);
        }
        HudMode::OskOnly => {
            position_osk_bottom(&window);
            platform::set_window_cloaked(&window, false);
            platform::focus_overlay_window(&window);
        }
        HudMode::Hidden => {}
    }
}

#[tauri::command]
async fn set_display_hdr(app: AppHandle, enabled: bool) -> Result<system::DisplaySummary, String> {
    if let Some(win) = app.get_webview_window("main") {
        platform::set_window_cloaked(&win, true);
    }
    let res = tauri::async_runtime::spawn_blocking(move || system::set_display_hdr(enabled))
        .await
        .map_err(|e| format!("HDR switch task failed: {e}"));
    resync_overlay_after_display_change(&app);
    res?
}

#[tauri::command]
async fn set_display_mode(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    width: u32,
    height: u32,
    refresh_hz: u32,
) -> Result<system::DisplaySummary, String> {
    if let Some(win) = app.get_webview_window("main") {
        platform::set_window_cloaked(&win, true);
    }

    let switch_res = tauri::async_runtime::spawn_blocking(move || {
        system::set_display_mode_with_persist(width, height, refresh_hz, false)
    })
    .await
    .map_err(|e| format!("Display mode task failed: {e}"));

    let (prev, summary) = match switch_res {
        Ok(Ok(pair)) => pair,
        Ok(Err(err)) => {
            resync_overlay_after_display_change(&app);
            return Err(err);
        }
        Err(err) => {
            resync_overlay_after_display_change(&app);
            return Err(err);
        }
    };

    resync_overlay_after_display_change(&app);

    // If the display was already in this exact mode, no 10s revert timer is needed.
    if prev.0 == summary.width && prev.1 == summary.height && prev.2 == summary.refresh_hz {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.pending_display_revert = None;
        return Ok(summary);
    }

    let revert_gen = {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.display_revert_gen = guard.display_revert_gen.wrapping_add(1);
        let gen = guard.display_revert_gen;
        guard.pending_display_revert = Some((prev.0, prev.1, prev.2, gen));
        gen
    };

    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(10));
        let revert_target = {
            let state_ref = app_clone.state::<Mutex<AppState>>();
            let mut guard = match state_ref.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            match guard.pending_display_revert {
                Some((pw, ph, phz, pgen)) if pgen == revert_gen => {
                    guard.pending_display_revert = None;
                    Some((pw, ph, phz))
                }
                _ => None,
            }
        };
        if let Some((pw, ph, phz)) = revert_target {
            if let Some(win) = app_clone.get_webview_window("main") {
                platform::set_window_cloaked(&win, true);
            }
            let _ = system::set_display_mode_with_persist(pw, ph, phz, true);
            resync_overlay_after_display_change(&app_clone);
        }
    });

    Ok(summary)
}

#[tauri::command]
async fn confirm_display_mode(state: State<'_, Mutex<AppState>>) -> Result<(), String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.pending_display_revert = None;
    }
    tauri::async_runtime::spawn_blocking(system::persist_current_display_mode)
        .await
        .map_err(|e| format!("Display confirm task failed: {e}"))?
}

#[tauri::command]
fn complete_onboarding(
    _app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<(), String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.onboarding_completed = true;
    }
    let mut persisted = load_persisted_settings();
    persisted.onboarding_completed = true;
    save_persisted_settings(&persisted)?;
    Ok(())
}

#[tauri::command]
async fn set_endpoint_volume(is_input: bool, percent: u32) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || system::set_endpoint_volume(is_input, percent))
        .await
        .map_err(|e| format!("Volume task failed: {e}"))?
}

#[tauri::command]
async fn set_endpoint_mute(is_input: bool, muted: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || system::set_endpoint_mute(is_input, muted))
        .await
        .map_err(|e| format!("Mute task failed: {e}"))?
}

#[tauri::command]
async fn set_app_session_volume(pid: u32, percent: u32) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || system::set_app_session_volume(pid, percent))
        .await
        .map_err(|e| format!("App session volume task failed: {e}"))?
}

#[tauri::command]
async fn set_app_session_mute(pid: u32, muted: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || system::set_app_session_mute(pid, muted))
        .await
        .map_err(|e| format!("App session mute task failed: {e}"))?
}

#[tauri::command]
async fn set_game_chat_balance(balance: i32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::set_game_chat_balance(balance))
        .await
        .map_err(|e| format!("Game/chat balance task failed: {e}"))?
}

#[tauri::command]
async fn set_bluetooth_enabled(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::set_bluetooth_enabled(enabled))
        .await
        .map_err(|e| format!("Bluetooth radio task failed: {e}"))?
}

#[tauri::command]
async fn toggle_bluetooth_device(id: String, connect: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || system::toggle_bluetooth_device(&id, connect))
        .await
        .map_err(|e| format!("Bluetooth device task failed: {e}"))?
}

#[tauri::command]
async fn disconnect_controller() -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(system::disconnect_controllers)
        .await
        .map_err(|e| format!("Disconnect controller task failed: {e}"))?
}

#[tauri::command]
async fn set_wifi_enabled(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::set_wifi_enabled(enabled))
        .await
        .map_err(|e| format!("Wi-Fi toggle task failed: {e}"))?
}

#[tauri::command]
async fn connect_wifi(ssid: String, password: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        system::connect_wifi_network(&ssid, password.as_deref())
    })
    .await
    .map_err(|e| format!("Wi-Fi connect task failed: {e}"))?
}

#[tauri::command]
fn system_power_action(action: String) -> Result<String, String> {
    system::execute_power_action(&action)
}

#[tauri::command]
async fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        platform::set_autostart_enabled(&app, enabled)?;
        let mut persisted = load_persisted_settings();
        persisted.autostart_initialized = true;
        save_persisted_settings(&persisted)?;
        Ok(platform::is_autostart_enabled(&app))
    })
    .await
    .map_err(|e| format!("Autostart task failed: {e}"))?
}

#[tauri::command]
async fn resync_ds4windows() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(platform::ensure_ds4windows_game_isolation)
        .await
        .map_err(|e| format!("DS4Windows sync task failed: {e}"))?
}

#[tauri::command]
fn set_ram_settings(
    state: State<'_, Mutex<AppState>>,
    ram_saver: bool,
    eco_suspend_minutes: u64,
) -> Result<(), String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.ram_saver = ram_saver;
        guard.eco_suspend_minutes = eco_suspend_minutes;
    }
    let mut persisted = load_persisted_settings();
    persisted.ram_saver = ram_saver;
    persisted.eco_suspend_minutes = eco_suspend_minutes;
    save_persisted_settings(&persisted)?;
    Ok(())
}

#[tauri::command]
async fn trim_ram_now() -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let _ = platform::trim_couchcord_working_sets();
        system::measure_couchcord_ram_mb()
    })
    .await
    .map_err(|e| format!("RAM trim task failed: {e}"))
}

#[tauri::command]
fn get_app_settings() -> PersistedSettings {
    load_persisted_settings()
}

#[tauri::command]
fn set_disable_update_prompts(disabled: bool) -> Result<bool, String> {
    let mut persisted = load_persisted_settings();
    persisted.disable_update_prompts = disabled;
    save_persisted_settings(&persisted)?;
    Ok(disabled)
}

#[tauri::command]
fn set_bg_opacity(bg_opacity: f32) -> Result<(), String> {
    let clamped = clamp_bg_opacity(bg_opacity);
    let mut persisted = load_persisted_settings();
    persisted.bg_opacity = clamped;
    save_persisted_settings(&persisted)?;
    Ok(())
}

#[tauri::command]
fn send_external_text(app: AppHandle, text: String, press_enter: bool) -> Result<(), String> {
    platform::suppress_auto_osk_briefly();
    let target_hwnd = platform::last_external_hwnd();
    dismiss_hud_for_external_focus(&app);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(260));
        platform::type_text_via_sendinput(target_hwnd, &text, press_enter);
    });
    Ok(())
}

#[tauri::command]
fn set_auto_osk_enabled(state: State<'_, Mutex<AppState>>, enabled: bool) -> Result<bool, String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.auto_osk = enabled;
    }
    let mut persisted = load_persisted_settings();
    persisted.auto_osk = enabled;
    save_persisted_settings(&persisted)?;
    Ok(enabled)
}

#[tauri::command]
fn set_pip_perf_overlay(state: State<'_, Mutex<AppState>>, enabled: bool) -> Result<bool, String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.pip_perf_overlay = enabled;
    }
    let mut persisted = load_persisted_settings();
    persisted.pip_perf_overlay = enabled;
    save_persisted_settings(&persisted)?;
    Ok(enabled)
}

#[tauri::command]
async fn set_voice_ducking_enabled(
    state: State<'_, Mutex<AppState>>,
    enabled: bool,
) -> Result<bool, String> {
    {
        let mut guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.voice_ducking = enabled;
    }
    let mut persisted = load_persisted_settings();
    persisted.voice_ducking = enabled;
    save_persisted_settings(&persisted)?;
    if !enabled {
        tauri::async_runtime::spawn_blocking(|| system::set_voice_ducking_active(false))
            .await
            .map_err(|e| format!("Voice ducking restore task failed: {e}"))??;
    }
    Ok(enabled)
}

#[tauri::command]
async fn set_voice_ducking_active(
    state: State<'_, Mutex<AppState>>,
    active: bool,
) -> Result<(), String> {
    let enabled = {
        let guard = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        guard.voice_ducking
    };
    if !enabled {
        return Ok(());
    }
    tauri::async_runtime::spawn_blocking(move || system::set_voice_ducking_active(active))
        .await
        .map_err(|e| format!("Voice ducking task failed: {e}"))?
}

#[tauri::command]
async fn spotify_launch(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<spotify::SpotifySnapshot, String> {
    let snap = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        g.spotify_running = true;
        g.spotify_state.active = true;
        g.spotify_state.clone()
    };
    let _win = spotify::ensure_spotify_window(&app, SHARED_WEBVIEW_ARGS)?;
    spotify::restore_main_focus_after_spotify_spawn(&app);
    spotify::sync_spotify_to_main(&app, &snap);
    Ok(snap)
}

#[tauri::command]
async fn spotify_unload(app: AppHandle, state: State<'_, Mutex<AppState>>) -> Result<(), String> {
    spotify::close_spotify_windows(&app, state.inner());
    Ok(())
}

#[tauri::command]
async fn spotify_control(
    app: AppHandle,
    action: String,
    value: Option<String>,
    num: Option<u32>,
) -> Result<(), String> {
    spotify::dispatch_spotify_command(&app, SHARED_WEBVIEW_ARGS, &action, value, num)
}

#[tauri::command]
fn spotify_get_state(state: State<'_, Mutex<AppState>>) -> spotify::SpotifySnapshot {
    let g = match state.lock() {
        Ok(g) => g,
        Err(p) => p.into_inner(),
    };
    g.spotify_state.clone()
}

#[tauri::command]
async fn spotify_open_login(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<spotify::SpotifySnapshot, String> {
    let win = spotify::ensure_spotify_window(&app, SHARED_WEBVIEW_ARGS)?;
    spotify::navigate_spotify_to_login(&win)?;
    let snap = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        g.spotify_running = true;
        g.spotify_classic_ui = false;
        g.spotify_state.active = true;
        g.spotify_state.needs_login = true;
        g.spotify_state.classic_ui = false;
        g.spotify_state.clone()
    };

    platform::set_webview_memory_usage_target(&win, false);
    let _ = win.set_focusable(true);
    let _ = win.set_always_on_top(true);
    let _ = win.show();
    platform::focus_overlay_window(&win);
    spotify::sync_spotify_to_main(&app, &snap);
    Ok(snap)
}

#[tauri::command]
async fn spotify_set_classic(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    enabled: bool,
) -> Result<spotify::SpotifySnapshot, String> {
    let win = spotify::ensure_spotify_window(&app, SHARED_WEBVIEW_ARGS)?;
    let (snap, needs_login) = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        let needs_login = g.spotify_state.needs_login && !g.spotify_state.authenticated;
        g.spotify_running = true;
        g.spotify_classic_ui = enabled && !needs_login;
        g.spotify_state.active = true;
        g.spotify_state.classic_ui = g.spotify_classic_ui;
        (g.spotify_state.clone(), needs_login)
    };

    if enabled && needs_login {
        spotify::navigate_spotify_to_login(&win)?;
    }

    let _ = win.eval(format!(
        "window.__CC_SPOTIFY_SET_CLASSIC__ && window.__CC_SPOTIFY_SET_CLASSIC__({});",
        snap.classic_ui
    ));
    if enabled {
        platform::set_webview_memory_usage_target(&win, false);
        let _ = win.set_focusable(true);
        let _ = win.set_always_on_top(true);
        let _ = win.show();
        platform::focus_overlay_window(&win);
    } else {
        let _ = win.set_focusable(false);
        let _ = win.hide();
        platform::set_webview_memory_usage_target(&win, true);
        if let Some(main_win) = app.get_webview_window("main") {
            platform::focus_overlay_window(&main_win);
        }
        std::thread::spawn(|| {
            std::thread::sleep(std::time::Duration::from_millis(450));
            let _ = platform::trim_couchcord_working_sets();
        });
    }
    spotify::sync_spotify_to_main(&app, &snap);
    Ok(snap)
}

#[tauri::command]
async fn spotify_hide_to_background(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<(), String> {
    let snap = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        g.spotify_classic_ui = false;
        g.spotify_state.classic_ui = false;
        g.spotify_state.clone()
    };
    if let Some(win) = app.get_webview_window("spotify") {
        let _ = win.eval("window.__CC_SPOTIFY_SET_CLASSIC__ && window.__CC_SPOTIFY_SET_CLASSIC__(false);");
        let _ = win.set_focusable(false);
        let _ = win.hide();
        platform::set_webview_memory_usage_target(&win, true);
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.show();
        platform::focus_overlay_window(&main_win);
    }
    spotify::sync_spotify_to_main(&app, &snap);
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_millis(450));
        let _ = platform::trim_couchcord_working_sets();
    });
    Ok(())
}

#[tauri::command]
async fn report_spotify_state(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    mut state_payload: spotify::SpotifySnapshot,
) -> Result<(), String> {
    let (toast_key, should_hide_after_login, auto_unload_mins, classic_ui) = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        let was_needs_login = g.spotify_state.needs_login;
        state_payload.active = true;
        state_payload.classic_ui = g.spotify_classic_ui;

        let new_toast_key = spotify::should_trigger_now_playing_toast(
            g.spotify_now_playing_toast,
            &g.spotify_last_toast_track_key,
            &state_payload,
        );
        if let Some(ref k) = new_toast_key {
            g.spotify_last_toast_track_key = k.clone();
        }
        g.spotify_running = true;
        g.spotify_state = state_payload.clone();

        (
            new_toast_key,
            was_needs_login && !state_payload.needs_login && state_payload.authenticated && !g.spotify_classic_ui,
            g.spotify_auto_unload_minutes,
            g.spotify_classic_ui,
        )
    };

    if should_hide_after_login && !classic_ui {
        if let Some(sp_win) = app.get_webview_window("spotify") {
            let _ = sp_win.set_focusable(false);
            let _ = sp_win.hide();
            platform::set_webview_memory_usage_target(&sp_win, true);
        }
        if let Some(main_win) = app.get_webview_window("main") {
            platform::focus_overlay_window(&main_win);
        }
    }

    if toast_key.is_some() {
        spotify::show_now_playing_toast(&app, SHARED_WEBVIEW_ARGS, &state_payload);
    }

    spotify::schedule_spotify_idle_check(&app, auto_unload_mins, state_payload.is_playing);
    spotify::sync_spotify_to_main(&app, &state_payload);
    Ok(())
}

#[tauri::command]
fn set_spotify_settings(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    now_playing_toast: bool,
    auto_unload_minutes: u64,
) -> Result<(), String> {
    let (running, is_playing) = {
        let mut g = match state.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        g.spotify_now_playing_toast = now_playing_toast;
        g.spotify_auto_unload_minutes = auto_unload_minutes;
        (g.spotify_running, g.spotify_state.is_playing)
    };
    let mut persisted = load_persisted_settings();
    persisted.spotify_now_playing_toast = now_playing_toast;
    persisted.spotify_auto_unload_minutes = auto_unload_minutes;
    save_persisted_settings(&persisted)?;

    if running {
        spotify::schedule_spotify_idle_check(&app, auto_unload_minutes, is_playing);
    }
    Ok(())
}

#[tauri::command]
fn get_controller_studio_store() -> controller_profile::ControllerStudioStore {
    controller_profile::load_studio_store()
}

#[tauri::command]
fn save_controller_studio_store(
    store: controller_profile::ControllerStudioStore,
) -> Result<controller_profile::ControllerStudioStore, String> {
    controller_profile::save_studio_store(store)
}

#[tauri::command]
fn get_driver_status() -> drivers::DriverStatus {
    controller::current_driver_status()
}

#[tauri::command]
async fn install_virtual_drivers(target: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || drivers::install_virtual_controller_drivers(&target))
        .await
        .map_err(|e| format!("Driver installation task failed: {e}"))?
}

#[tauri::command]
fn test_controller_rumble(left: u8, right: u8) {
    controller::trigger_test_rumble(left, right, 360);
}

#[tauri::command]
async fn scan_ds4windows_profiles() -> Result<Vec<controller_profile::Ds4XmlScanItem>, String> {
    tauri::async_runtime::spawn_blocking(controller_profile::scan_ds4windows_profiles_on_disk)
        .await
        .map_err(|e| format!("Scan task failed: {e}"))
}

#[tauri::command]
async fn import_ds4windows_profiles(
    selected_paths: Option<Vec<String>>,
) -> Result<controller_profile::Ds4ImportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        controller_profile::import_ds4windows_profiles_from_disk(selected_paths)
    })
    .await
    .map_err(|e| format!("Import task failed: {e}"))?
}

#[tauri::command]
async fn inspect_uninstall_plan() -> Result<drivers::UninstallPlanSummary, String> {
    tauri::async_runtime::spawn_blocking(drivers::inspect_uninstall_plan)
        .await
        .map_err(|e| format!("Inspect uninstall task failed: {e}"))
}

#[tauri::command]
fn execute_complete_uninstall(
    app: AppHandle,
    state: State<'_, Mutex<AppState>>,
    remove_drivers: bool,
) -> Result<String, String> {
    spotify::close_spotify_windows(&app, state.inner());
    platform::switch_ds4_profile(false);
    controller_profile::reset_studio_store_cache();
    drivers::execute_complete_uninstall(&app, remove_drivers)
}

struct SpotifyTrayHandles {
    status: MenuItem<tauri::Wry>,
    play_pause: MenuItem<tauri::Wry>,
    next: MenuItem<tauri::Wry>,
    unload: MenuItem<tauri::Wry>,
}

pub(crate) fn update_spotify_tray(app: &AppHandle, snap: &spotify::SpotifySnapshot) {
    if let Some(handles) = app.try_state::<SpotifyTrayHandles>() {
        let status_label = if !snap.active {
            "Spotify: Unloaded (0 MB)".to_string()
        } else if snap.needs_login {
            "Spotify: Sign-In Required".to_string()
        } else if !snap.track_title.is_empty() {
            let icon = if snap.is_playing { "▶" } else { "⏸" };
            if snap.artist_name.is_empty() {
                format!("Spotify {icon} {}", snap.track_title)
            } else {
                format!("Spotify {icon} {} — {}", snap.track_title, snap.artist_name)
            }
        } else if snap.authenticated {
            "Spotify: Ready".to_string()
        } else {
            "Spotify: Connecting...".to_string()
        };
        let _ = handles.status.set_text(status_label);
        let can_control = snap.active && snap.authenticated && !snap.needs_login;
        let _ = handles.play_pause.set_text(if snap.is_playing {
            "Spotify: Pause"
        } else {
            "Spotify: Play"
        });
        let _ = handles.play_pause.set_enabled(can_control);
        let _ = handles.next.set_enabled(can_control);
        let _ = handles.unload.set_enabled(snap.active);
    }

    if let Some(tray) = app.tray_by_id("couchcord-tray") {
        let tip = if snap.active && snap.is_playing && !snap.track_title.is_empty() {
            if snap.artist_name.is_empty() {
                format!("CouchCord • ♪ {}", snap.track_title)
            } else {
                format!("CouchCord • ♪ {} — {}", snap.track_title, snap.artist_name)
            }
        } else {
            "CouchCord — PS+Triangle / Ctrl+Alt+Shift+D".to_string()
        };
        let _ = tray.set_tooltip(Some(tip));
    }
}

fn setup_system_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle_item = MenuItem::with_id(
        app,
        "toggle_hud",
        "Toggle CouchCord HUD (PS+Triangle / Ctrl+Alt+Shift+D)",
        true,
        None::<&str>,
    )?;
    let shell_item = MenuItem::with_id(
        app,
        "enter_shell",
        "Enter Couch Shell (Fullscreen)",
        true,
        None::<&str>,
    )?;
    let desktop_item = MenuItem::with_id(
        app,
        "exit_desktop",
        "Exit to Windows Desktop",
        true,
        None::<&str>,
    )?;
    let classic_item = MenuItem::with_id(
        app,
        "toggle_classic",
        "Switch Console / Classic UI",
        true,
        None::<&str>,
    )?;

    let autostart_enabled = platform::is_autostart_enabled(app);
    let autostart_item = CheckMenuItem::with_id(
        app,
        "toggle_autostart",
        "Start on Boot (Task Scheduler)",
        true,
        autostart_enabled,
        None::<&str>,
    )?;

    let quit_item = MenuItem::with_id(app, "quit", "Quit CouchCord", true, None::<&str>)?;

    let status = MenuItem::with_id(app, "sp_status", "Spotify: Unloaded (0 MB)", false, None::<&str>)?;
    let play_pause = MenuItem::with_id(app, "sp_play_pause", "Spotify: Play / Pause", false, None::<&str>)?;
    let sp_next = MenuItem::with_id(app, "sp_next", "Spotify: Next Track", false, None::<&str>)?;
    let sp_unload = MenuItem::with_id(app, "sp_unload", "Unload Spotify (0 MB)", false, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_item,
            &shell_item,
            &desktop_item,
            &classic_item,
            &PredefinedMenuItem::separator(app)?,
            &status,
            &play_pause,
            &sp_next,
            &sp_unload,
            &PredefinedMenuItem::separator(app)?,
            &autostart_item,
            &PredefinedMenuItem::separator(app)?,
            &quit_item,
        ],
    )?;

    app.manage(SpotifyTrayHandles {
        status,
        play_pause,
        next: sp_next,
        unload: sp_unload,
    });

    let icon = Image::from_bytes(TRAY_ICON_BYTES)?;
    let autostart_menu_handle = autostart_item.clone();

    TrayIconBuilder::with_id("couchcord-tray")
        .icon(icon)
        .tooltip("CouchCord — PS+Triangle / Ctrl+Alt+Shift+D")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_overlay(tray.app_handle());
            }
        })
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle_hud" => toggle_overlay(app),
            "enter_shell" => {
                let state_ref = app.state::<Mutex<AppState>>();
                if let Ok(mut g) = state_ref.lock() {
                    g.is_maximized = true;
                }
                apply_hud_mode(app, HudMode::HudActive);
            }
            "exit_desktop" => dismiss_hud_for_external_focus(app),
            "sp_play_pause" => {
                let _ = spotify::dispatch_spotify_command(app, SHARED_WEBVIEW_ARGS, "toggle-play", None, None);
            }
            "sp_next" => {
                let _ = spotify::dispatch_spotify_command(app, SHARED_WEBVIEW_ARGS, "next", None, None);
            }
            "sp_unload" => {
                spotify::close_spotify_windows(app, app.state::<Mutex<AppState>>().inner());
            }
            "toggle_classic" => {
                let (was_hidden, next_classic) = {
                    let state_ref = app.state::<Mutex<AppState>>();
                    let mut guard = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    let was_hidden = guard.mode != HudMode::HudActive;
                    guard.classic_ui = !guard.classic_ui;
                    (was_hidden, guard.classic_ui)
                };
                if let Some(win) = app.get_webview_window("main") {
                    let snap = get_couchcord_state(app.state::<Mutex<AppState>>());
                    sync_webview_state(&win, &snap);
                }
                if !next_classic || was_hidden {
                    apply_hud_mode(app, HudMode::HudActive);
                }
            }
            "toggle_autostart" => {
                let currently = platform::is_autostart_enabled(app);
                let next = !currently;
                if platform::set_autostart_enabled(app, next).is_ok() {
                    let _ = autostart_menu_handle.set_checked(next);
                }
            }
            "quit" => {
                spotify::close_spotify_windows(app, app.state::<Mutex<AppState>>().inner());
                platform::switch_ds4_profile(false);
                drivers::hidhide_clear_all_for_uninstall();
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    Ok(())
}

fn create_main_overlay_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let win_config = app
        .config()
        .app
        .windows
        .first()
        .expect("main window config present in tauri.conf.json");

    let window = WebviewWindowBuilder::from_config(app, win_config)?
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .browser_accelerator_keys(false)
        .zoom_hotkeys_enabled(false)
        .additional_browser_args(SHARED_WEBVIEW_ARGS)
        .initialization_script(build_bootstrap_script())
        .build()?;
    platform::configure_overlay_window(&window);
    Ok(window)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let start_open = std::env::args().any(|arg| arg == "--open");
    let start_keyboard = std::env::args().any(|arg| arg == "--keyboard");
    let start_minimized = std::env::args().any(|arg| arg == "--minimized");
    let start_desktop = std::env::args().any(|arg| arg == "--desktop");
    if !platform::acquire_single_instance_or_wake(start_open, start_keyboard) {
        return;
    }

    let persisted = load_persisted_settings();
    controller::set_gyro_config(controller::GyroConfig {
        sensitivity: persisted.gyro_sensitivity,
        deadzone: 38,
        invert_y: persisted.gyro_invert_y,
        bias_x: persisted.gyro_bias_x,
        bias_y: persisted.gyro_bias_y,
        bias_z: persisted.gyro_bias_z,
    });
    let initial_state = AppState {
        ram_saver: persisted.ram_saver,
        eco_suspend_minutes: persisted.eco_suspend_minutes,
        auto_osk: persisted.auto_osk,
        preferred_audio_output_id: persisted.preferred_audio_output_id.clone(),
        preferred_audio_input_id: persisted.preferred_audio_input_id.clone(),
        audio_hijack_guard: persisted.audio_hijack_guard,
        pip_perf_overlay: persisted.pip_perf_overlay,
        voice_ducking: persisted.voice_ducking,
        onboarding_completed: persisted.onboarding_completed,
        couch_shell_mode: persisted.couch_shell_mode,
        tv_safe_zone_pct: persisted.tv_safe_zone_pct,
        ui_scale_pct: persisted.ui_scale_pct,
        spotify_now_playing_toast: persisted.spotify_now_playing_toast,
        spotify_auto_unload_minutes: persisted.spotify_auto_unload_minutes,
        ..Default::default()
    };

    let toggle_shortcut = Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
        Code::KeyD,
    );
    let osk_shortcut = Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
        Code::KeyK,
    );
    let mute_shortcut = Shortcut::new(
        Some(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT),
        Code::KeyM,
    );

    tauri::Builder::default()
        .manage(Mutex::new(initial_state))
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::empty())
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &toggle_shortcut {
                        toggle_overlay(app);
                    } else if shortcut == &osk_shortcut {
                        toggle_osk_overlay(app);
                    } else if shortcut == &mute_shortcut {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.eval("window.__COUCHCORD_TOGGLE_MUTE__ && window.__COUCHCORD_TOGGLE_MUTE__();");
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            set_voice_state,
            overlay_paint_ready,
            set_hud_mode,
            toggle_classic_ui,
            toggle_hud_maximize,
            quit_app,
            get_couchcord_state,
            get_system_snapshot,
            focus_app_window,
            close_app_window,
            launch_or_focus_playnite,
            launch_or_focus_launcher,
            refocus_active_game,
            get_game_library,
            get_game_covers,
            launch_game,
            browse_game_directory,
            add_custom_game,
            remove_custom_game,
            refresh_game_cover,
            get_game_profile,
            save_game_profile,
            set_air_mouse_enabled,
            get_native_controller_state,
            set_controller_stream_active,
            set_gyro_settings,
            calibrate_gyro_zero,
            set_display_calibration,
            set_couch_shell_mode,
            exit_to_desktop,
            enter_couch_shell,
            force_kill_active_game,
            set_default_audio_device,
            set_preferred_audio_device,
            restore_preferred_audio,
            set_audio_hijack_guard,
            set_endpoint_volume,
            set_endpoint_mute,
            set_app_session_volume,
            set_app_session_mute,
            set_game_chat_balance,
            set_pip_perf_overlay,
            set_voice_ducking_enabled,
            set_voice_ducking_active,
            set_display_hdr,
            set_display_mode,
            confirm_display_mode,
            complete_onboarding,
            set_bluetooth_enabled,
            toggle_bluetooth_device,
            disconnect_controller,
            set_wifi_enabled,
            connect_wifi,
            system_power_action,
            set_autostart_enabled,
            resync_ds4windows,
            set_ram_settings,
            trim_ram_now,
            get_app_settings,
            set_disable_update_prompts,
            set_bg_opacity,
            send_external_text,
            set_auto_osk_enabled,
            spotify_launch,
            spotify_unload,
            spotify_control,
            spotify_get_state,
            spotify_open_login,
            spotify_set_classic,
            spotify_hide_to_background,
            report_spotify_state,
            set_spotify_settings,
            get_controller_studio_store,
            save_controller_studio_store,
            get_driver_status,
            install_virtual_drivers,
            test_controller_rumble,
            scan_ds4windows_profiles,
            import_ds4windows_profiles,
            inspect_uninstall_plan,
            execute_complete_uninstall
        ])
        .setup(move |app| {
            let handle = app.handle();

            // Register Windows Task Scheduler logon startup once on first run,
            // preserving subsequent user toggles in the Settings tab.
            let mut settings = load_persisted_settings();
            if !settings.autostart_initialized {
                let _ = platform::set_autostart_enabled(handle, true);
                settings.autostart_initialized = true;
                if let Err(error) = save_persisted_settings(&settings) {
                    eprintln!("[CouchCord] Failed to save startup settings: {error}");
                }
            }
            let _ = platform::ensure_ds4windows_game_isolation();

            // Create main overlay window from tauri.conf.json ("create": false) with
            // CouchCord's CSS/JS injection script attached at document start.
            let _main_window = create_main_overlay_window(handle)?;

            setup_system_tray(handle)?;

            let wake_handle = handle.clone();
            let osk_wake_handle = handle.clone();
            platform::spawn_single_instance_wake_listener(
                move || {
                    apply_hud_mode(&wake_handle, HudMode::HudActive);
                },
                move || toggle_osk_overlay(&osk_wake_handle),
            );

            if let Err(err) = handle.global_shortcut().register(toggle_shortcut) {
                eprintln!("Warning: could not register global shortcut Ctrl+Alt+Shift+D: {err}");
            }
            if let Err(err) = handle.global_shortcut().register(osk_shortcut) {
                eprintln!("Warning: could not register global shortcut Ctrl+Alt+Shift+K: {err}");
            }
            if let Err(err) = handle.global_shortcut().register(mute_shortcut) {
                eprintln!("Warning: could not register global shortcut Ctrl+Alt+Shift+M: {err}");
            }

            let mon_check = handle.clone();
            let mon_trig = handle.clone();
            system::start_auto_osk_monitor(
                move || {
                    let state_ref = mon_check.state::<Mutex<AppState>>();
                    let g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    let allow = g.auto_osk && (g.mode == HudMode::Hidden || g.mode == HudMode::PipVoice);
                    (allow, main_window_hwnd_raw(&mon_check))
                },
                move || {
                    apply_hud_mode(&mon_trig, HudMode::OskOnly);
                },
            );

            // Post-boot RAM trim so Discord assets loaded during startup are trimmed once settled.
            let boot_trim_handle = handle.clone();
            std::thread::spawn(move || {
                for delay_ms in [5000u64, 10000u64] {
                    std::thread::sleep(std::time::Duration::from_millis(delay_ms));
                    let (should_trim, is_hidden_or_pip) = {
                        let state_ref = boot_trim_handle.state::<Mutex<AppState>>();
                        let g = match state_ref.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        (
                            g.ram_saver,
                            g.mode == HudMode::Hidden || g.mode == HudMode::PipVoice,
                        )
                    };
                    if is_hidden_or_pip {
                        if let Some(win) = boot_trim_handle.get_webview_window("main") {
                            platform::set_webview_memory_usage_target(&win, true);
                        }
                    }
                    if should_trim {
                        let _ = platform::trim_couchcord_working_sets();
                    }
                }
            });

            // Lightweight background monitor: audio hijack guard (3s) + controller battery sync (~27s).
            let bg_handle = handle.clone();
            std::thread::spawn(move || {
                let mut tick: u64 = 0;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    tick = tick.wrapping_add(1);

                    let (mode, pref_out, pref_in, guard_enabled, pip_perf_overlay) = {
                        let state_ref = bg_handle.state::<Mutex<AppState>>();
                        let g = match state_ref.lock() {
                            Ok(g) => g,
                            Err(p) => p.into_inner(),
                        };
                        (
                            g.mode,
                            g.preferred_audio_output_id.clone(),
                            g.preferred_audio_input_id.clone(),
                            g.audio_hijack_guard,
                            g.pip_perf_overlay,
                        )
                    };

                    if guard_enabled && (pref_out.is_some() || pref_in.is_some()) {
                        if let Some(msg) = system::check_and_restore_audio_hijack(
                            pref_out.as_deref(),
                            pref_in.as_deref(),
                            true,
                        ) {
                            if mode != HudMode::Hidden {
                                if let Some(win) = bg_handle.get_webview_window("main") {
                                    if let Ok(payload) = serde_json::to_string(&serde_json::json!({
                                        "kind": "toast",
                                        "title": "Audio Hijack Guard",
                                        "subtitle": msg,
                                        "tone": "green"
                                    })) {
                                        let js = format!(
                                            "window.__COUCHCORD_HUD_EVENT__ && window.__COUCHCORD_HUD_EVENT__({payload});"
                                        );
                                        let _ = win.eval(&js);
                                    }
                                }
                            }
                        }
                    }

                    if mode == HudMode::PipVoice && pip_perf_overlay {
                        let perf = system::measure_pip_telemetry();
                        if let Some(win) = bg_handle.get_webview_window("main") {
                            if let Ok(payload) = serde_json::to_string(&perf) {
                                let js = format!(
                                    "window.__COUCHCORD_PIP_TELEMETRY__ && window.__COUCHCORD_PIP_TELEMETRY__({payload});"
                                );
                                let _ = win.eval(&js);
                            }
                        }
                    }

                    if tick.is_multiple_of(9) && matches!(mode, HudMode::HudActive | HudMode::PipVoice) {
                        let batteries = system::enumerate_controller_batteries();
                        if let Some(win) = bg_handle.get_webview_window("main") {
                            if let Ok(payload) = serde_json::to_string(&batteries) {
                                let js = format!(
                                    "window.__COUCHCORD_BATTERY_SYNC__ && window.__COUCHCORD_BATTERY_SYNC__({payload});"
                                );
                                let _ = win.eval(&js);
                            }
                        }
                    }
                }
            });

            let chord_handle = handle.clone();
            let telemetry_handle = handle.clone();
            let visible_check_handle = handle.clone();
            controller::start_controller_daemon(
                move |chord| match chord {
                    controller::GlobalChordEvent::ToggleHud => toggle_overlay(&chord_handle),
                    controller::GlobalChordEvent::ToggleOsk => toggle_osk_overlay(&chord_handle),
                    controller::GlobalChordEvent::ToggleAirMouse => {
                        if controller::is_air_mouse_active() {
                            controller::stop_air_mouse();
                            apply_hud_mode(&chord_handle, HudMode::HudActive);
                        } else {
                            dismiss_hud_for_external_focus(&chord_handle);
                            let exit_app = chord_handle.clone();
                            controller::start_air_mouse(move || {
                                apply_hud_mode(&exit_app, HudMode::HudActive);
                            });
                        }
                    }
                },
                move |pad| {
                    if let Some(win) = telemetry_handle.get_webview_window("main") {
                        if let Ok(payload) = serde_json::to_string(pad) {
                            let js = format!(
                                "window.__COUCHCORD_NATIVE_PAD__ && window.__COUCHCORD_NATIVE_PAD__({payload});"
                            );
                            let _ = win.eval(&js);
                        }
                    }
                },
                move || {
                    let state_ref = visible_check_handle.state::<Mutex<AppState>>();
                    let g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    matches!(g.mode, HudMode::HudActive | HudMode::OskOnly)
                },
            );

            // Open on first run (unless --minimized) or when Couch Shell Mode is enabled;
            // otherwise start hidden in the system tray unless --open or --keyboard was passed.
            let first_run_open = !start_minimized && !settings.onboarding_completed;
            let couch_shell_open = settings.couch_shell_mode && !start_desktop;
            if start_keyboard {
                apply_hud_mode(handle, HudMode::OskOnly);
            } else if start_open || first_run_open || couch_shell_open {
                apply_hud_mode(handle, HudMode::HudActive);
            } else {
                apply_hud_mode(handle, HudMode::Hidden);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running CouchCord");
}

#[cfg(test)]
mod tests {
    use super::{
        build_bootstrap_script, clamp_bg_opacity, next_toggle_mode, resolve_target_hud_mode,
        AppState, HudMode, PersistedSettings,
    };

    #[test]
    fn hud_mode_wire_roundtrip() {
        assert_eq!(HudMode::from_wire("HUD_ACTIVE"), Some(HudMode::HudActive));
        assert_eq!(HudMode::from_wire("pip_voice"), Some(HudMode::PipVoice));
        assert_eq!(HudMode::from_wire("osk_only"), Some(HudMode::OskOnly));
        assert_eq!(HudMode::from_wire("HIDDEN"), Some(HudMode::Hidden));
        assert_eq!(HudMode::from_wire("invalid"), None);
        assert_eq!(HudMode::HudActive.as_wire(), "HUD_ACTIVE");
        assert_eq!(HudMode::PipVoice.as_wire(), "PIP_VOICE");
        assert_eq!(HudMode::OskOnly.as_wire(), "OSK_ONLY");
        assert_eq!(HudMode::Hidden.as_wire(), "HIDDEN");
    }

    #[test]
    fn default_app_state_starts_hidden() {
        let state = AppState::default();
        assert_eq!(state.mode, HudMode::Hidden);
        assert!(!state.in_voice);
        assert!(!state.classic_ui);
        assert!(state.is_maximized);
        assert!(state.window_cloaked);
        assert_eq!(state.eco_suspend_minutes, 3);
        assert!(state.audio_hijack_guard);
        assert!(!state.pip_perf_overlay);
        assert!(!state.voice_ducking);
        assert!(!state.onboarding_completed);
        assert!(state.saved_hud_bounds.is_none());
    }

    #[test]
    fn persisted_settings_defaults_and_migration() {
        let defaults = PersistedSettings::default();
        assert_eq!(defaults.eco_suspend_minutes, 3);
        assert!(defaults.ram_saver);
        assert!(defaults.audio_hijack_guard);
        assert!(!defaults.pip_perf_overlay);
        assert!(!defaults.voice_ducking);
        assert!(!defaults.onboarding_completed);
        assert!(!defaults.disable_update_prompts);
        assert!(!defaults.couch_shell_mode);
        assert_eq!(defaults.ui_scale_pct, 100);
        assert!((defaults.tv_safe_zone_pct - 0.0).abs() < f32::EPSILON);
        assert!((defaults.gyro_sensitivity - 1.0).abs() < f32::EPSILON);
        assert!(defaults.preferred_audio_output_id.is_none());
        assert!(defaults.preferred_audio_input_id.is_none());

        // Legacy partial settings JSON without newer fields migrates cleanly.
        let legacy_json = r#"{"autostartInitialized":true,"ramSaver":false,"ecoSuspendMinutes":5}"#;
        let migrated: PersistedSettings =
            serde_json::from_str(legacy_json).expect("legacy settings should deserialize");
        assert!(migrated.autostart_initialized);
        assert!(!migrated.ram_saver);
        assert_eq!(migrated.eco_suspend_minutes, 5);
        assert!(migrated.audio_hijack_guard);
        assert!(!migrated.pip_perf_overlay);
        assert!(!migrated.voice_ducking);
        assert!(!migrated.onboarding_completed);
        assert!(!migrated.disable_update_prompts);
        assert!(!migrated.couch_shell_mode);
        assert_eq!(migrated.ui_scale_pct, 100);
        assert!((migrated.gyro_sensitivity - 1.0).abs() < f32::EPSILON);
        assert!((migrated.bg_opacity - 0.58).abs() < f32::EPSILON);

        // Empty JSON uses new defaults including eco_suspend_minutes = 3.
        let empty: PersistedSettings =
            serde_json::from_str("{}").expect("empty settings should deserialize");
        assert_eq!(empty.eco_suspend_minutes, 3);
        assert!(empty.ram_saver);
        assert!(empty.auto_osk);
        assert!(empty.audio_hijack_guard);
        assert!(!empty.pip_perf_overlay);
        assert!(!empty.couch_shell_mode);
        assert_eq!(empty.ui_scale_pct, 100);
        assert!(!empty.voice_ducking);
        assert!(!empty.disable_update_prompts);

        let opted_out = PersistedSettings {
            disable_update_prompts: true,
            ..PersistedSettings::default()
        };
        let serialized = serde_json::to_value(&opted_out).expect("settings should serialize");
        assert_eq!(serialized["disableUpdatePrompts"], true);
        let restored: PersistedSettings =
            serde_json::from_value(serialized).expect("settings should deserialize");
        assert!(restored.disable_update_prompts);
    }

    #[test]
    fn bg_opacity_clamps_to_safe_bounds() {
        assert!((clamp_bg_opacity(0.0) - 0.15).abs() < f32::EPSILON);
        assert!((clamp_bg_opacity(1.5) - 0.95).abs() < f32::EPSILON);
        assert!((clamp_bg_opacity(0.62) - 0.62).abs() < f32::EPSILON);
        assert!((clamp_bg_opacity(f32::NAN) - 0.58).abs() < f32::EPSILON);
    }

    #[test]
    fn hud_mode_transitions_respect_voice_state() {
        assert_eq!(resolve_target_hud_mode(HudMode::PipVoice, false), HudMode::Hidden);
        assert_eq!(resolve_target_hud_mode(HudMode::PipVoice, true), HudMode::PipVoice);
        assert_eq!(resolve_target_hud_mode(HudMode::HudActive, false), HudMode::HudActive);

        assert_eq!(next_toggle_mode(HudMode::Hidden, false), HudMode::HudActive);
        assert_eq!(next_toggle_mode(HudMode::PipVoice, true), HudMode::HudActive);
        assert_eq!(next_toggle_mode(HudMode::HudActive, false), HudMode::Hidden);
        assert_eq!(next_toggle_mode(HudMode::HudActive, true), HudMode::PipVoice);
        assert_eq!(next_toggle_mode(HudMode::OskOnly, true), HudMode::PipVoice);
        assert_eq!(next_toggle_mode(HudMode::OskOnly, false), HudMode::Hidden);
    }

    #[test]
    fn bootstrap_script_embeds_css_and_js() {
        let script = build_bootstrap_script();
        assert!(script.contains("__COUCHCORD_BOOTSTRAPPED__"));
        assert!(script.contains("couchcord-injected-css"));
        assert!(script.contains("DiscordDomBridge"));
        assert!(script.contains("GamepadEngine"));
        assert!(script.contains("ControllerOsk"));
    }
}

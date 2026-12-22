use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::platform;

const SPOTIFY_CSS: &str = include_str!("../../src-inject/dist/spotify_bridge.css");
const SPOTIFY_JS: &str = include_str!("../../src-inject/dist/spotify_bridge.js");

static NOW_PLAYING_GEN: AtomicU64 = AtomicU64::new(0);
static SPOTIFY_IDLE_STATE: Mutex<IdleTimerState> = Mutex::new(IdleTimerState::new());
static SPOTIFY_LOGIN_OPEN: AtomicBool = AtomicBool::new(false);

pub fn set_spotify_login_open(open: bool) {
    SPOTIFY_LOGIN_OPEN.store(open, Ordering::SeqCst);
}

pub fn is_spotify_login_open() -> bool {
    SPOTIFY_LOGIN_OPEN.load(Ordering::SeqCst)
}

#[derive(Debug, Default)]
struct IdleTimerState {
    gen: u64,
    armed: bool,
    minutes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IdleScheduleAction {
    Cancel,
    KeepExisting,
    Arm { generation: u64, timeout_secs: u64 },
}

impl IdleTimerState {
    const fn new() -> Self {
        Self {
            gen: 0,
            armed: false,
            minutes: 0,
        }
    }

    fn schedule(&mut self, minutes: u64, is_playing: bool) -> IdleScheduleAction {
        if is_playing || minutes == 0 {
            self.gen = self.gen.saturating_add(1);
            self.armed = false;
            self.minutes = 0;
            return IdleScheduleAction::Cancel;
        }
        if self.armed && self.minutes == minutes {
            return IdleScheduleAction::KeepExisting;
        }
        self.armed = true;
        self.minutes = minutes;
        self.gen = self.gen.saturating_add(1);
        IdleScheduleAction::Arm {
            generation: self.gen,
            timeout_secs: minutes.saturating_mul(60),
        }
    }

    fn disarm(&mut self) {
        self.gen = self.gen.saturating_add(1);
        self.armed = false;
        self.minutes = 0;
    }

    fn try_fire(&mut self, generation: u64) -> bool {
        if !self.armed || self.gen != generation {
            return false;
        }
        self.armed = false;
        self.minutes = 0;
        true
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyCollectionItem {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub kind: String,
    pub cover_url: Option<String>,
    pub href: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyTrackItem {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: String,
    pub cover_url: Option<String>,
    pub href: String,
    pub is_playing: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct SpotifyDeviceItem {
    pub id: String,
    pub name: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct SpotifySnapshot {
    pub active: bool,
    pub authenticated: bool,
    pub needs_login: bool,
    pub classic_ui: bool,
    pub is_playing: bool,
    pub is_liked: bool,
    pub shuffle: bool,
    pub repeat_mode: String,
    pub volume: u32,
    pub track_title: String,
    pub artist_name: String,
    pub album_name: String,
    pub cover_url: Option<String>,
    pub elapsed_text: String,
    pub duration_text: String,
    pub progress_pct: u32,
    pub active_collection_title: String,
    pub collections: Vec<SpotifyCollectionItem>,
    pub tracks: Vec<SpotifyTrackItem>,
    pub lyrics_lines: Vec<String>,
    pub active_lyric_index: Option<u32>,
    pub active_view: String,
    pub search_query: String,
    pub devices: Vec<SpotifyDeviceItem>,
    pub active_device_name: String,
}

pub fn build_spotify_bootstrap_script() -> String {
    let css_json = serde_json::to_string(SPOTIFY_CSS).unwrap_or_else(|_| "\"\"".to_string());
    format!(
        r#"
(function() {{
  if (window.top !== window.self) return;
  if (window.__COUCHCORD_SPOTIFY_BOOTSTRAPPED__) return;
  window.__COUCHCORD_SPOTIFY_BOOTSTRAPPED__ = true;

  var __spCss = {css_json};
  function injectSpCss() {{
    var root = document.head || document.documentElement;
    if (!root || document.getElementById('couchcord-spotify-css')) return;
    var s = document.createElement('style');
    s.id = 'couchcord-spotify-css';
    s.textContent = __spCss;
    root.appendChild(s);
  }}
  function bootSp() {{
    injectSpCss();
    if (!document.body) {{
      document.addEventListener('DOMContentLoaded', bootSp, {{ once: true }});
      return;
    }}
    try {{
      {SPOTIFY_JS}
    }} catch (err) {{
      console.error('[CouchCord Spotify] Boot error:', err);
    }}
  }}
  if (document.readyState === 'loading') {{
    document.addEventListener('DOMContentLoaded', bootSp, {{ once: true }});
  }} else {{
    bootSp();
  }}
}})();
"#
    )
}

pub fn should_trigger_now_playing_toast(
    toast_enabled: bool,
    last_track_key: &str,
    snap: &SpotifySnapshot,
) -> Option<String> {
    if !toast_enabled || !snap.active || !snap.is_playing {
        return None;
    }
    let title = snap.track_title.trim();
    if title.is_empty() {
        return None;
    }
    let key = format!("{}::{}", title, snap.artist_name.trim());
    if key == last_track_key {
        return None;
    }
    Some(key)
}

pub const SPOTIFY_LOGIN_URL: &str =
    "https://accounts.spotify.com/en/login?continue=https%3A%2F%2Fopen.spotify.com%2F";
pub const SPOTIFY_WEBVIEW_ARGS: &str = "--js-flags=--max-old-space-size=256 --disable-features=Translate,BackForwardCache,MediaRouter,OptimizationHints,SidePanelPinning,msEdgeShoppingAssist,SpareRendererForSitePerProcess,Prerender2,SpeculationRules --disk-cache-size=33554432 --media-cache-size=33554432";

pub fn navigate_spotify_to_login(win: &WebviewWindow) -> Result<(), String> {
    let login_url: tauri::Url = SPOTIFY_LOGIN_URL
        .parse()
        .map_err(|e| format!("Invalid Spotify login URL: {e}"))?;
    let current = win.url().ok().map(|u| u.to_string()).unwrap_or_default();
    if !current.contains("accounts.spotify.com") {
        win.navigate(login_url)
            .map_err(|e| format!("Failed navigating Spotify to sign-in page: {e}"))?;
    } else {
        let _ = win.eval("if (document.body && document.body.innerText.trim().length < 20) { window.location.reload(); }");
    }
    Ok(())
}

pub fn ensure_spotify_window(app: &AppHandle, shared_args: &str) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window("spotify") {
        platform::set_webview_suspended(&existing, false);
        return Ok(existing);
    }

    let url: tauri::Url = "https://open.spotify.com"
        .parse()
        .map_err(|e| format!("Invalid Spotify URL: {e}"))?;

    let win = WebviewWindowBuilder::new(app, "spotify", WebviewUrl::External(url))
        .title("CouchCord Spotify")
        .inner_size(1280.0, 800.0)
        .center()
        .decorations(false)
        .visible(false)
        .focused(false)
        .focusable(false)
        .skip_taskbar(true)
        .browser_accelerator_keys(false)
        .zoom_hotkeys_enabled(false)
        .additional_browser_args(shared_args)
        .initialization_script(build_spotify_bootstrap_script())
        .build()
        .map_err(|e| format!("Failed to create Spotify WebView: {e}"))?;

    let _ = win.set_focusable(false);
    platform::set_webview_memory_usage_target(&win, true);
    let win_for_close = win.clone();
    let app_for_close = app.clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            if is_spotify_login_open() {
                api.prevent_close();
                set_spotify_login_open(false);
                let _ = win_for_close.hide();
                let snap = {
                    let state_ref = app_for_close.state::<Mutex<crate::AppState>>();
                    let mut g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    g.spotify_state.needs_login = false;
                    if !g.spotify_state.authenticated {
                        g.spotify_state.active = false;
                    }
                    g.spotify_state.clone()
                };
                sync_spotify_to_main(&app_for_close, &snap);
                if let Some(main_win) = app_for_close.get_webview_window("main") {
                    let _ = main_win.set_always_on_top(true);
                    let _ = main_win.set_focusable(true);
                    let _ = main_win.show();
                    let _ = main_win.set_focus();
                    platform::focus_overlay_window(&main_win);
                }
            }
        }
        tauri::WindowEvent::Destroyed => {
            if is_spotify_login_open() {
                set_spotify_login_open(false);
                let snap = {
                    let state_ref = app_for_close.state::<Mutex<crate::AppState>>();
                    let mut g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    g.spotify_state.needs_login = false;
                    if !g.spotify_state.authenticated {
                        g.spotify_state.active = false;
                    }
                    g.spotify_state.clone()
                };
                sync_spotify_to_main(&app_for_close, &snap);
                if let Some(main_win) = app_for_close.get_webview_window("main") {
                    let _ = main_win.set_always_on_top(true);
                    let _ = main_win.set_focusable(true);
                    let _ = main_win.show();
                    let _ = main_win.set_focus();
                    platform::focus_overlay_window(&main_win);
                }
            }
        }
        _ => {}
    });
    restore_main_focus_after_spotify_spawn(app);
    Ok(win)
}

pub fn ensure_spotify_login_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window("spotify") {
        platform::set_webview_suspended(&existing, false);
        platform::set_webview_memory_usage_target(&existing, false);
        let _ = existing.unminimize();
        let _ = existing.set_always_on_top(false);
        let _ = existing.set_decorations(true);
        let _ = existing.set_resizable(true);
        let _ = existing.set_skip_taskbar(false);
        let _ = existing.set_focusable(true);
        let _ = existing.show();
        let _ = existing.set_focus();
        platform::focus_overlay_window(&existing);
        navigate_spotify_to_login(&existing)?;
        return Ok(existing);
    }

    let login_url: tauri::Url = SPOTIFY_LOGIN_URL
        .parse()
        .map_err(|e| format!("Invalid Spotify login URL: {e}"))?;

    let win = WebviewWindowBuilder::new(app, "spotify", WebviewUrl::External(login_url))
        .title("CouchCord Spotify — Sign In")
        .inner_size(1080.0, 760.0)
        .center()
        .visible(true)
        .focused(true)
        .decorations(true)
        .resizable(true)
        .skip_taskbar(false)
        .always_on_top(false)
        .additional_browser_args(SPOTIFY_WEBVIEW_ARGS)
        .initialization_script(build_spotify_bootstrap_script())
        .build()
        .map_err(|e| format!("Failed to create Spotify login WebView: {e}"))?;

    platform::set_webview_memory_usage_target(&win, false);
    let _ = win.show();
    let _ = win.set_focus();
    platform::focus_overlay_window(&win);
    let win_for_close = win.clone();
    let app_for_close = app.clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            if is_spotify_login_open() {
                api.prevent_close();
                set_spotify_login_open(false);
                let _ = win_for_close.hide();
                let snap = {
                    let state_ref = app_for_close.state::<Mutex<crate::AppState>>();
                    let mut g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    g.spotify_state.needs_login = false;
                    if !g.spotify_state.authenticated {
                        g.spotify_state.active = false;
                    }
                    g.spotify_state.clone()
                };
                sync_spotify_to_main(&app_for_close, &snap);
                if let Some(main_win) = app_for_close.get_webview_window("main") {
                    let _ = main_win.set_always_on_top(true);
                    let _ = main_win.set_focusable(true);
                    let _ = main_win.show();
                    let _ = main_win.set_focus();
                    platform::focus_overlay_window(&main_win);
                }
            }
        }
        tauri::WindowEvent::Destroyed => {
            if is_spotify_login_open() {
                set_spotify_login_open(false);
                let snap = {
                    let state_ref = app_for_close.state::<Mutex<crate::AppState>>();
                    let mut g = match state_ref.lock() {
                        Ok(g) => g,
                        Err(p) => p.into_inner(),
                    };
                    g.spotify_state.needs_login = false;
                    if !g.spotify_state.authenticated {
                        g.spotify_state.active = false;
                    }
                    g.spotify_state.clone()
                };
                sync_spotify_to_main(&app_for_close, &snap);
                if let Some(main_win) = app_for_close.get_webview_window("main") {
                    let _ = main_win.set_always_on_top(true);
                    let _ = main_win.set_focusable(true);
                    let _ = main_win.show();
                    let _ = main_win.set_focus();
                    platform::focus_overlay_window(&main_win);
                }
            }
        }
        _ => {}
    });
    Ok(win)
}

pub fn restore_main_focus_after_spotify_spawn(app: &AppHandle) {
    let refocus_if_hud = |handle: &AppHandle| {
        if is_spotify_login_open() {
            return;
        }
        let state_ref = handle.state::<Mutex<crate::AppState>>();
        let should_refocus = {
            let g = match state_ref.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            !g.spotify_classic_ui
                && !g.spotify_state.needs_login
                && matches!(g.mode, crate::HudMode::HudActive | crate::HudMode::OskOnly)
        };
        if should_refocus && !is_spotify_login_open() {
            if let Some(sp) = handle.get_webview_window("spotify") {
                let _ = sp.set_focusable(false);
            }
            if let Some(mw) = handle.get_webview_window("main") {
                if mw.is_visible().unwrap_or(false) {
                    platform::focus_overlay_window(&mw);
                }
            }
        }
    };

    refocus_if_hud(app);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        // Guard against WebView2 / Widevine stealing Win32 foreground asynchronously after creation
        for delay in [120u64, 260, 500] {
            std::thread::sleep(std::time::Duration::from_millis(delay));
            refocus_if_hud(&app_clone);
        }
    });
}

pub(crate) fn should_sync_spotify_to_main_mode(mode: crate::HudMode) -> bool {
    !matches!(mode, crate::HudMode::Hidden | crate::HudMode::PipVoice)
}

pub fn sync_spotify_to_main(app: &AppHandle, snapshot: &SpotifySnapshot) {
    crate::update_spotify_tray(app, snapshot);
    let should_eval_main = app
        .try_state::<Mutex<crate::AppState>>()
        .map(|state_ref| match state_ref.try_lock() {
            Ok(g) => should_sync_spotify_to_main_mode(g.mode),
            // Never block a cleanup/exit path on AppState contention.
            Err(_) => true,
        })
        .unwrap_or(true);
    if !should_eval_main {
        return;
    }
    if let Some(main_win) = app.get_webview_window("main") {
        if let Ok(payload) = serde_json::to_string(snapshot) {
            let js = format!("window.__COUCHCORD_SPOTIFY_SYNC__ && window.__COUCHCORD_SPOTIFY_SYNC__({payload});");
            let _ = main_win.eval(&js);
        }
    }
}

pub fn close_spotify_windows(app: &AppHandle, state_lock: &Mutex<crate::AppState>) {
    NOW_PLAYING_GEN.fetch_add(1, Ordering::SeqCst);
    let was_login_open = SPOTIFY_LOGIN_OPEN.swap(false, Ordering::SeqCst);
    {
        let mut idle = match SPOTIFY_IDLE_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        idle.disarm();
    }

    if let Some(np) = app.get_webview_window("nowplaying") {
        let _ = np.close();
    }
    if let Some(sp) = app.get_webview_window("spotify") {
        let _ = sp.close();
    }

    let empty = SpotifySnapshot::default();
    let mode_now = match state_lock.try_lock() {
        Ok(mut g) => {
            g.spotify_running = false;
            g.spotify_classic_ui = false;
            g.spotify_last_toast_track_key.clear();
            g.spotify_state = empty.clone();
            Some(g.mode)
        }
        Err(_) => None,
    };
    if was_login_open {
        if let Some(main_win) = app.get_webview_window("main") {
            let _ = main_win.set_always_on_top(true);
            let _ = main_win.set_focusable(true);
            if mode_now == Some(crate::HudMode::HudActive) {
                platform::focus_overlay_window(&main_win);
            }
        }
    }
    sync_spotify_to_main(app, &empty);
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_millis(350));
        let _ = platform::trim_couchcord_working_sets();
    });
}

pub fn dispatch_spotify_command(
    app: &AppHandle,
    shared_args: &str,
    action: &str,
    value: Option<String>,
    num: Option<u32>,
) -> Result<(), String> {
    let win = ensure_spotify_window(app, shared_args)?;
    let payload = serde_json::json!({
        "action": action,
        "value": value,
        "num": num,
    });
    let js = format!("window.__CC_SPOTIFY_CMD__ && window.__CC_SPOTIFY_CMD__({payload});");
    win.eval(&js)
        .map_err(|e| format!("Failed sending command to Spotify WebView: {e}"))?;
    Ok(())
}

pub fn show_now_playing_toast(app: &AppHandle, shared_args: &str, snap: &SpotifySnapshot) {
    let payload = serde_json::json!({
        "mode": "spotify",
        "title": snap.track_title,
        "artist": snap.artist_name,
        "coverUrl": snap.cover_url,
    });
    show_toast_payload(app, shared_args, payload);
}

fn show_toast_payload(app: &AppHandle, shared_args: &str, payload: serde_json::Value) {
    let gen = NOW_PLAYING_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let fg_before = platform::capture_foreground_hwnd();

    let np_win = if let Some(existing) = app.get_webview_window("nowplaying") {
        platform::set_webview_suspended(&existing, false);
        existing
    } else {
        match WebviewWindowBuilder::new(app, "nowplaying", WebviewUrl::App("nowplaying.html".into()))
            .title("CouchCord Toast")
            .inner_size(360.0, 92.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .focused(false)
            .focusable(false)
            .skip_taskbar(true)
            .visible(false)
            .additional_browser_args(shared_args)
            .build()
        {
            Ok(w) => w,
            Err(_) => return,
        }
    };

    platform::set_pip_window_style(&np_win, true);
    platform::configure_no_activate_toast(&np_win);
    let _ = np_win.set_focusable(false);
    let _ = np_win.set_ignore_cursor_events(true);
    let _ = np_win.set_always_on_top(true);

    let monitor = app
        .get_webview_window("main")
        .and_then(|m| m.current_monitor().ok().flatten())
        .or_else(|| np_win.primary_monitor().ok().flatten());
    if let Some(monitor) = monitor {
        let work = monitor.work_area();
        let scale = monitor.scale_factor().max(1.0);
        let phys_w = (360.0 * scale).round() as u32;
        let phys_h = (92.0 * scale).round() as u32;
        let margin = (16.0 * scale).round() as i32;
        let x = work.position.x + (work.size.width as i32).saturating_sub(phys_w as i32) - margin;
        let y = work.position.y + margin;
        let _ = np_win.set_size(PhysicalSize::new(phys_w, phys_h));
        let _ = np_win.set_position(PhysicalPosition::new(x, y));
    }

    let show_js = format!("window.__CC_NP_SHOW__ && window.__CC_NP_SHOW__({payload});");
    let _ = np_win.eval(&show_js);
    platform::show_window_no_activate(&np_win, fg_before);

    let retry_win = np_win.clone();
    let retry_js = show_js.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(220));
        if NOW_PLAYING_GEN.load(Ordering::SeqCst) == gen {
            let _ = retry_win.eval(&retry_js);
        }
        std::thread::sleep(std::time::Duration::from_millis(4000));
        if NOW_PLAYING_GEN.load(Ordering::SeqCst) == gen {
            let _ = retry_win.eval("window.__CC_NP_HIDE__ && window.__CC_NP_HIDE__();");
            std::thread::sleep(std::time::Duration::from_millis(450));
            if NOW_PLAYING_GEN.load(Ordering::SeqCst) == gen {
                let _ = retry_win.close();
                std::thread::sleep(std::time::Duration::from_millis(200));
                if NOW_PLAYING_GEN.load(Ordering::SeqCst) == gen {
                    let _ = platform::trim_couchcord_working_sets();
                }
            }
        }
    });
}

/// Shows a non-activating top-right CouchCord HUD popup over games/desktop (for Quick Clip, Mute, etc.).
pub fn show_overlay_toast(app: &AppHandle, shared_args: &str, title: &str, subtitle: &str) {
    let lower = title.to_ascii_lowercase();
    let (icon, tone, kicker) = if lower.contains("unmuted") {
        ("unmute", "green", "Discord Voice")
    } else if lower.contains("muted") {
        ("mute", "rose", "Discord Voice")
    } else if lower.contains("failed") {
        ("clip", "rose", "Capture")
    } else if lower.contains("clip") || lower.contains("screenshot") {
        ("clip", "green", "Capture")
    } else {
        ("info", "blurple", "CouchCord")
    };
    let payload = serde_json::json!({
        "mode": "hud",
        "kicker": kicker,
        "icon": icon,
        "tone": tone,
        "title": title,
        "artist": subtitle,
    });
    show_toast_payload(app, shared_args, payload);
}

pub fn schedule_spotify_idle_check(app: &AppHandle, minutes: u64, is_playing: bool) {
    let action = {
        let mut idle = match SPOTIFY_IDLE_STATE.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        idle.schedule(minutes, is_playing)
    };
    let IdleScheduleAction::Arm {
        generation,
        timeout_secs,
    } = action
    else {
        return;
    };

    let app_clone = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(timeout_secs));
        let fired = {
            let mut idle = match SPOTIFY_IDLE_STATE.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            idle.try_fire(generation)
        };
        if !fired {
            return;
        }
        let state_ref = app_clone.state::<Mutex<crate::AppState>>();
        let should_unload = {
            let g = match state_ref.lock() {
                Ok(g) => g,
                Err(p) => p.into_inner(),
            };
            g.spotify_running && !g.spotify_state.is_playing
        };
        if should_unload {
            close_spotify_windows(&app_clone, &state_ref);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::{
        build_spotify_bootstrap_script, should_sync_spotify_to_main_mode,
        should_trigger_now_playing_toast, IdleScheduleAction, IdleTimerState, SpotifySnapshot,
    };
    use crate::HudMode;

    #[test]
    fn default_spotify_state_is_inactive_and_conserves_ram() {
        let snap = SpotifySnapshot::default();
        assert!(!snap.active);
        assert!(!snap.is_playing);
        assert!(snap.track_title.is_empty());
    }

    #[test]
    fn now_playing_toast_triggers_only_on_playing_track_changes() {
        let mut snap = SpotifySnapshot {
            active: true,
            is_playing: true,
            track_title: "Midnight City".to_string(),
            artist_name: "M83".to_string(),
            ..Default::default()
        };

        assert_eq!(
            should_trigger_now_playing_toast(true, "", &snap),
            Some("Midnight City::M83".to_string())
        );
        assert_eq!(
            should_trigger_now_playing_toast(true, "Midnight City::M83", &snap),
            None
        );
        assert_eq!(
            should_trigger_now_playing_toast(false, "", &snap),
            None
        );

        snap.is_playing = false;
        assert_eq!(should_trigger_now_playing_toast(true, "", &snap), None);
    }

    #[test]
    fn bootstrap_script_embeds_spotify_css_and_js() {
        let script = build_spotify_bootstrap_script();
        assert!(script.contains("__COUCHCORD_SPOTIFY_BOOTSTRAPPED__"));
        assert!(script.contains("#cc-spotify-classic-bar"));
        assert!(script.contains("dedupeArtistText"));
        assert!(script.contains("__CC_SPOTIFY_CMD__"));
    }

    #[test]
    fn nowplaying_html_exposes_show_and_hide_hooks() {
        let html = include_str!("../../src-inject/dist/nowplaying.html");
        assert!(html.contains("__CC_NP_SHOW__"));
        assert!(html.contains("__CC_NP_HIDE__"));
    }

    #[test]
    fn idle_timer_state_reschedules_when_minutes_change_and_tracks_generations() {
        let mut state = IdleTimerState::new();

        assert_eq!(
            state.schedule(10, false),
            IdleScheduleAction::Arm {
                generation: 1,
                timeout_secs: 600,
            }
        );
        // Repeated paused poll with the same timeout keeps existing timer running.
        assert_eq!(state.schedule(10, false), IdleScheduleAction::KeepExisting);

        // Changing auto_unload_minutes while paused must reschedule with a new generation.
        assert_eq!(
            state.schedule(3, false),
            IdleScheduleAction::Arm {
                generation: 2,
                timeout_secs: 180,
            }
        );
        assert!(!state.try_fire(1));
        assert!(state.try_fire(2));
        assert!(!state.try_fire(2));

        // Re-arming after firing works cleanly.
        assert_eq!(
            state.schedule(5, false),
            IdleScheduleAction::Arm {
                generation: 3,
                timeout_secs: 300,
            }
        );
        // Playing cancels and invalidates generation 3.
        assert_eq!(state.schedule(5, true), IdleScheduleAction::Cancel);
        assert!(!state.try_fire(3));

        // Setting minutes=0 cancels; disarm allows re-arming with the same minutes.
        assert_eq!(
            state.schedule(5, false),
            IdleScheduleAction::Arm {
                generation: 5,
                timeout_secs: 300,
            }
        );
        state.disarm();
        assert!(!state.try_fire(5));
        assert_eq!(
            state.schedule(5, false),
            IdleScheduleAction::Arm {
                generation: 7,
                timeout_secs: 300,
            }
        );
        assert_eq!(state.schedule(0, false), IdleScheduleAction::Cancel);
        assert!(!state.try_fire(7));
    }

    #[test]
    fn sync_spotify_to_main_skips_hidden_and_pip_modes() {
        assert!(should_sync_spotify_to_main_mode(HudMode::HudActive));
        assert!(should_sync_spotify_to_main_mode(HudMode::OskOnly));
        assert!(!should_sync_spotify_to_main_mode(HudMode::Hidden));
        assert!(!should_sync_spotify_to_main_mode(HudMode::PipVoice));
    }
}

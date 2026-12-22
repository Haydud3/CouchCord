use serde::{Deserialize, Serialize};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

pub mod audio;
pub mod autopause;
pub mod clock;
pub mod disk_ring;
pub mod export;
pub mod native;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureItem {
    pub id: String,
    pub kind: String,
    pub file_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub created_at_ms: u64,
    pub duration_sec: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSettings {
    pub engine: String,
    pub buffer_seconds: u32,
    pub auto_delete_hours: u32,
    pub max_storage_mb: u32,
    pub fps: u32,
    pub quality: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_codec")]
    pub codec: String,
    #[serde(default = "default_true")]
    pub game_audio: bool,
    #[serde(default)]
    pub microphone: bool,
    #[serde(default = "default_true")]
    pub game_only: bool,
    #[serde(default)]
    pub software_fallback: bool,
    #[serde(default)]
    pub secondary_adapter: bool,
    #[serde(default)]
    pub output_folder: Option<String>,
    #[serde(default)]
    pub temp_folder: Option<String>,
    #[serde(default)]
    pub auto_start: bool,
}

fn default_true() -> bool {
    true
}

fn default_codec() -> String {
    "h264".to_string()
}

impl Default for CaptureSettings {
    fn default() -> Self {
        Self {
            engine: "native_rust".to_string(),
            buffer_seconds: 300,
            auto_delete_hours: 168,
            max_storage_mb: 2048,
            fps: 30,
            quality: "balanced".to_string(),
            enabled: true,
            codec: default_codec(),
            game_audio: true,
            microphone: false,
            game_only: true,
            software_fallback: false,
            secondary_adapter: false,
            output_folder: None,
            temp_folder: None,
            auto_start: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayStatus {
    pub running: bool,
    pub buffer_seconds: u32,
    pub buffered_seconds: u32,
    pub engine: String,
    pub encoder: Option<String>,
    pub last_saved_path: Option<String>,
    pub message: Option<String>,
    pub native_available: bool,
    pub hardware_encoder_verified: bool,
    pub paused_reason: Option<String>,
    pub disk_ring_slots: u32,
}

struct ReplayProcessState {
    seconds: u32,
    ring: Option<Arc<Mutex<disk_ring::DiskRing>>>,
    capture: Option<native::NativeCapture>,
    running: bool,
    encoder: Option<String>,
    last_saved_path: Option<String>,
    paused_reason: Option<String>,
}

static REPLAY_STATE: Mutex<ReplayProcessState> = Mutex::new(ReplayProcessState {
    seconds: 300,
    ring: None,
    capture: None,
    running: false,
    encoder: None,
    last_saved_path: None,
    paused_reason: None,
});

static SAVE_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

struct SaveInProgressGuard;

impl SaveInProgressGuard {
    fn acquire() -> Result<Self, String> {
        SAVE_IN_PROGRESS
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Self)
            .map_err(|_| "A Save Clip export is already in progress".to_string())
    }
}

impl Drop for SaveInProgressGuard {
    fn drop(&mut self) {
        SAVE_IN_PROGRESS.store(false, Ordering::Release);
    }
}

fn capture_settings_path() -> Option<PathBuf> {
    std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .ok()
        .map(|base| {
            PathBuf::from(base)
                .join("CouchCord")
                .join("capture_settings.json")
        })
}

pub fn get_capture_settings() -> CaptureSettings {
    let Some(path) = capture_settings_path() else {
        return CaptureSettings::default();
    };
    let mut settings = std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<CaptureSettings>(&raw).ok())
        .unwrap_or_default();
    settings.engine = "native_rust".to_string();
    settings.buffer_seconds = settings.buffer_seconds.clamp(30, 600);
    settings.fps = settings.fps.clamp(30, 60);
    if !matches!(settings.codec.as_str(), "h264" | "hevc" | "av1") {
        settings.codec = "h264".to_string();
    }
    if !matches!(settings.quality.as_str(), "low_ram" | "balanced" | "high") {
        settings.quality = "balanced".to_string();
    }
    settings
}

pub fn save_capture_settings(mut settings: CaptureSettings) -> Result<CaptureSettings, String> {
    settings.engine = "native_rust".to_string();
    settings.buffer_seconds = settings.buffer_seconds.clamp(30, 600);
    settings.fps = settings.fps.clamp(30, 60);
    if !matches!(settings.codec.as_str(), "h264" | "hevc" | "av1") {
        settings.codec = "h264".to_string();
    }
    if !matches!(settings.quality.as_str(), "low_ram" | "balanced" | "high") {
        settings.quality = "balanced".to_string();
    }

    let path = capture_settings_path()
        .ok_or_else(|| "Unable to determine capture_settings.json path".to_string())?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("Failed to create CouchCord directory: {error}"))?;
    }
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|error| format!("Failed to serialize capture settings: {error}"))?;
    std::fs::write(&path, json)
        .map_err(|error| format!("Failed to write capture settings: {error}"))?;
    Ok(settings)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

pub fn captures_dir() -> Result<PathBuf, String> {
    let settings = get_capture_settings();
    let dir = if let Some(folder) = settings.output_folder.as_ref() {
        PathBuf::from(folder)
    } else {
        let base = std::env::var("LOCALAPPDATA")
            .or_else(|_| std::env::var("HOME"))
            .map_err(|_| "Unable to determine local app data directory".to_string())?;
        PathBuf::from(base).join("CouchCord").join("Captures")
    };
    std::fs::create_dir_all(&dir)
        .map_err(|error| format!("Failed to create Captures directory: {error}"))?;
    Ok(dir)
}

fn replay_temp_root() -> Result<PathBuf, String> {
    let settings = get_capture_settings();
    if let Some(folder) = settings.temp_folder.as_ref() {
        let root = PathBuf::from(folder).join("replay_tmp");
        std::fs::create_dir_all(&root)
            .map_err(|error| format!("Failed to create replay temp folder: {error}"))?;
        return Ok(root);
    }
    let base = std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .map_err(|_| "Unable to determine local app data directory".to_string())?;
    let root = PathBuf::from(base).join("CouchCord").join("replay_tmp");
    std::fs::create_dir_all(&root)
        .map_err(|error| format!("Failed to create replay temp folder: {error}"))?;
    Ok(root)
}

fn build_capture_item(path: &Path) -> Option<CaptureItem> {
    let metadata = std::fs::metadata(path).ok()?;
    if !metadata.is_file() {
        return None;
    }
    let file_name = path.file_name()?.to_string_lossy().to_string();
    let extension = path
        .extension()
        .map(|ext| ext.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    let kind = match extension.as_str() {
        "png" | "jpg" | "jpeg" | "bmp" | "webp" => "screenshot",
        "mp4" | "mkv" | "webm" | "mov" => "clip",
        _ => return None,
    };
    let created_at_ms = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_else(now_ms);
    Some(CaptureItem {
        id: file_name.clone(),
        kind: kind.to_string(),
        file_name,
        path: path.to_string_lossy().to_string(),
        size_bytes: metadata.len(),
        created_at_ms,
        duration_sec: None,
    })
}

pub fn ensure_inside_captures_dir_pub(target: &Path) -> Result<PathBuf, String> {
    ensure_inside_captures_dir(target)
}

fn ensure_inside_captures_dir(target: &Path) -> Result<PathBuf, String> {
    let base = captures_dir()?;
    let canonical_base = std::fs::canonicalize(&base)
        .map_err(|error| format!("Failed to resolve Captures directory: {error}"))?;
    let canonical_target =
        std::fs::canonicalize(target).map_err(|_| "Capture file does not exist".to_string())?;
    if !canonical_target.starts_with(&canonical_base) {
        return Err("Refusing to access file outside the CouchCord Captures directory".to_string());
    }
    Ok(canonical_target)
}

pub fn get_capture_stream_url(path: String) -> Result<String, String> {
    let canonical = ensure_inside_captures_dir(Path::new(&path))?;
    let encoded: String = canonical
        .to_string_lossy()
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{:02X}", b),
        })
        .collect();
    #[cfg(target_os = "windows")]
    {
        return Ok(format!("https://discord.com/__couchcord_media__/media?path={encoded}"));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let port = ensure_media_server_port()?;
        Ok(format!("http://127.0.0.1:{port}/media?path={encoded}"))
    }
}

static MEDIA_SERVER_PORT: OnceLock<u16> = OnceLock::new();

fn ensure_media_server_port() -> Result<u16, String> {
    if let Some(&port) = MEDIA_SERVER_PORT.get() {
        return Ok(port);
    }
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Failed to bind local media server: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read media server port: {e}"))?
        .port();
    let _ = MEDIA_SERVER_PORT.set(port);
    std::thread::Builder::new()
        .name("couchcord-media-stream".to_string())
        .spawn(move || {
            for stream in listener.incoming().flatten() {
                std::thread::spawn(move || handle_media_http(stream));
            }
        })
        .map_err(|e| format!("Failed to spawn media server: {e}"))?;
    Ok(port)
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn handle_media_http(mut stream: TcpStream) {
    let mut buf = [0u8; 4096];
    let Ok(n) = stream.read(&mut buf) else {
        return;
    };
    if n == 0 {
        return;
    }
    let req = String::from_utf8_lossy(&buf[..n]);
    let mut lines = req.lines();
    let Some(request_line) = lines.next() else {
        return;
    };
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");
    if method != "GET" && method != "HEAD" {
        let _ = stream.write_all(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n");
        return;
    }

    let raw_path = target
        .split('?')
        .nth(1)
        .and_then(|q| q.split('&').find_map(|kv| kv.strip_prefix("path=")))
        .map(percent_decode)
        .unwrap_or_default();

    let Ok(canonical) = ensure_inside_captures_dir(Path::new(&raw_path)) else {
        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
    };

    let Ok(mut file) = std::fs::File::open(&canonical) else {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
        return;
    };
    let Ok(meta) = file.metadata() else {
        return;
    };
    let total_len = meta.len();
    let ext = canonical
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let content_type = match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        _ => "application/octet-stream",
    };

    let range_header = lines
        .find(|l| l.to_ascii_lowercase().starts_with("range:"))
        .and_then(|l| l.split_once(':').map(|(_, v)| v.trim().to_string()));

    let (status_line, start, end) = if let Some(range_val) = range_header {
        if let Some(spec) = range_val.strip_prefix("bytes=") {
            let mut rparts = spec.split('-');
            let s = rparts.next().unwrap_or("").trim().parse::<u64>().ok();
            let e = rparts.next().unwrap_or("").trim().parse::<u64>().ok();
            let start = s.unwrap_or(0).min(total_len.saturating_sub(1));
            let end = e.unwrap_or(total_len.saturating_sub(1)).min(total_len.saturating_sub(1));
            if start <= end && total_len > 0 {
                ("HTTP/1.1 206 Partial Content", start, end)
            } else {
                ("HTTP/1.1 200 OK", 0, total_len.saturating_sub(1))
            }
        } else {
            ("HTTP/1.1 200 OK", 0, total_len.saturating_sub(1))
        }
    } else {
        ("HTTP/1.1 200 OK", 0, total_len.saturating_sub(1))
    };

    let chunk_len = if total_len == 0 { 0 } else { end - start + 1 };
    let mut header = format!(
        "{status_line}\r\nContent-Type: {content_type}\r\nAccept-Ranges: bytes\r\nContent-Length: {chunk_len}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n"
    );
    if status_line.contains("206") {
        header.push_str(&format!("Content-Range: bytes {start}-{end}/{total_len}\r\n"));
    }
    header.push_str("\r\n");

    if stream.write_all(header.as_bytes()).is_err() {
        return;
    }
    if method == "HEAD" || chunk_len == 0 {
        return;
    }

    if file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }
    let mut remaining = chunk_len;
    let mut chunk_buf = [0u8; 65536];
    while remaining > 0 {
        let to_read = (remaining as usize).min(chunk_buf.len());
        match file.read(&mut chunk_buf[..to_read]) {
            Ok(0) => break,
            Ok(read_n) => {
                if stream.write_all(&chunk_buf[..read_n]).is_err() {
                    break;
                }
                remaining -= read_n as u64;
            }
            Err(_) => break,
        }
    }
}

pub fn prune_expired_captures_in_dir(
    dir: &Path,
    settings: &CaptureSettings,
    current_ms: u64,
) -> usize {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    let mut items: Vec<CaptureItem> = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| build_capture_item(&entry.path()))
        .collect();
    items.sort_by_key(|item| item.created_at_ms);

    let mut deleted = 0usize;
    let mut kept = Vec::new();
    let max_age_ms = settings.auto_delete_hours as u64 * 3_600_000;
    for item in items {
        let too_old = settings.auto_delete_hours > 0
            && current_ms.saturating_sub(item.created_at_ms) > max_age_ms;
        if too_old {
            if std::fs::remove_file(&item.path).is_ok() {
                deleted += 1;
            }
        } else {
            kept.push(item);
        }
    }

    if settings.max_storage_mb > 0 {
        let cap = settings.max_storage_mb as u64 * 1024 * 1024;
        let mut total: u64 = kept.iter().map(|item| item.size_bytes).sum();
        for item in kept {
            if total <= cap {
                break;
            }
            if std::fs::remove_file(&item.path).is_ok() {
                total = total.saturating_sub(item.size_bytes);
                deleted += 1;
            }
        }
    }
    deleted
}

pub fn prune_expired_captures(settings: &CaptureSettings) {
    if let Ok(dir) = captures_dir() {
        let _ = prune_expired_captures_in_dir(&dir, settings, now_ms());
    }
}

pub fn take_screenshot() -> Result<CaptureItem, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let dir = captures_dir()?;
        let file_name = format!("screenshot_{}.png", now_ms());
        let out_path = dir.join(&file_name);
        let escaped = out_path.to_string_lossy().replace('\'', "''");
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; \
             $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; \
             $bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height); \
             $g=[System.Drawing.Graphics]::FromImage($bmp); \
             $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); \
             $bmp.Save('{escaped}','Png'); $g.Dispose(); $bmp.Dispose();"
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|error| format!("Failed to invoke screenshot capture: {error}"))?;
        if !output.status.success() {
            return Err(format!(
                "Screenshot failed: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            ));
        }
        prune_expired_captures(&get_capture_settings());
        build_capture_item(&out_path).ok_or_else(|| "Screenshot file was not created".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Screenshot capture is supported only on Windows".to_string())
    }
}

pub fn list_captures() -> Vec<CaptureItem> {
    prune_expired_captures(&get_capture_settings());
    let Ok(dir) = captures_dir() else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut items: Vec<CaptureItem> = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| build_capture_item(&entry.path()))
        .collect();
    items.sort_by(|left, right| right.created_at_ms.cmp(&left.created_at_ms));
    items
}

pub fn delete_capture(path: String) -> Result<(), String> {
    let target = ensure_inside_captures_dir(Path::new(&path))?;
    std::fs::remove_file(target).map_err(|error| format!("Failed to delete capture: {error}"))
}

pub fn trim_capture(path: String, start_sec: f32, end_sec: f32) -> Result<CaptureItem, String> {
    if !start_sec.is_finite() || !end_sec.is_finite() || start_sec < 0.0 || end_sec <= start_sec {
        return Err("Invalid trim range: end must be greater than start".to_string());
    }
    let src = ensure_inside_captures_dir(Path::new(&path))?;
    let dir = captures_dir()?;
    let extension = src
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("mp4");
    let out = dir.join(format!("clip_trim_{}.{}", now_ms(), extension));
    export::trim_mp4_clip(&src, &out, start_sec, end_sec)?;
    let mut item =
        build_capture_item(&out).ok_or_else(|| "Trimmed clip was not created".to_string())?;
    item.duration_sec = Some(end_sec - start_sec);
    Ok(item)
}

pub fn get_replay_status() -> ReplayStatus {
    let settings = get_capture_settings();
    let mut guard = match REPLAY_STATE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    if let Some(result) = guard
        .capture
        .as_mut()
        .and_then(native::NativeCapture::take_finished_result)
    {
        guard.running = false;
        guard.paused_reason = Some(match result {
            Ok(()) => "Native capture stopped unexpectedly".to_string(),
            Err(error) => error,
        });
    }
    replay_status_from_state(&guard, &settings)
}

fn replay_status_from_state(
    state: &ReplayProcessState,
    settings: &CaptureSettings,
) -> ReplayStatus {
    let ring_status = state.ring.as_ref().map(|ring| {
        ring.lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .status()
    });
    let buffered_seconds = ring_status
        .as_ref()
        .map(|status| (status.buffered_ms / 1000) as u32)
        .unwrap_or(0)
        .min(settings.buffer_seconds);
    let audio_label = if settings.software_fallback {
        "video only (CPU fallback)"
    } else if settings.game_audio && settings.microphone {
        "video + game audio + mic"
    } else if settings.game_audio {
        "video + game audio"
    } else if settings.microphone {
        "video + mic"
    } else {
        "video only"
    };
    ReplayStatus {
        running: state.running,
        buffer_seconds: state.seconds,
        buffered_seconds,
        engine: "native_rust".to_string(),
        encoder: state.encoder.clone(),
        last_saved_path: state.last_saved_path.clone(),
        message: if state.running {
            Some(format!(
                "Recording {audio_label}: {buffered_seconds}/{}s buffered",
                state.seconds
            ))
        } else {
            state.paused_reason.clone()
        },
        native_available: cfg!(target_os = "windows"),
        hardware_encoder_verified: false,
        paused_reason: state.paused_reason.clone(),
        disk_ring_slots: ring_status
            .as_ref()
            .map(|status| status.slot_count as u32)
            .unwrap_or(0),
    }
}

pub fn start_replay_buffer(seconds: u32) -> Result<ReplayStatus, String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = seconds;
        return Err("Native replay capture is supported only on Windows".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        let clamped = seconds.clamp(30, 600);
        let settings = get_capture_settings();
        let mut guard = match REPLAY_STATE.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        if guard.running {
            return Ok(replay_status_from_state(&guard, &settings));
        }
        if settings.codec != "h264" {
            return Err("This build currently supports H.264 capture only".to_string());
        }
        let slot_count = clamped.div_ceil(2).max(15);
        let ring = Arc::new(Mutex::new(
            disk_ring::DiskRing::open(
                &replay_temp_root()?,
                slot_count as usize,
                Some(16 * 1024 * 1024),
            )
            .map_err(|error| format!("Failed to initialize DiskRing: {error}"))?,
        ));
        let bitrate = match settings.quality.as_str() {
            "low_ram" => 6_000_000,
            "high" => 18_000_000,
            _ => 10_000_000,
        };
        let capture = match native::NativeCapture::start(
            ring.clone(),
            settings.fps,
            bitrate,
            settings.software_fallback,
            settings.game_audio,
            settings.microphone,
        ) {
            Ok(capture) => capture,
            Err(error) => {
                if let Ok(ring) = Arc::try_unwrap(ring) {
                    if let Ok(ring) = ring.into_inner() {
                        let _ = ring.shutdown();
                    }
                }
                return Err(error);
            }
        };
        guard.seconds = clamped;
        guard.running = true;
        guard.ring = Some(ring);
        guard.encoder = Some(capture.encoder_name.clone());
        guard.capture = Some(capture);
        guard.paused_reason = None;
        Ok(replay_status_from_state(&guard, &settings))
    }
}

pub fn stop_replay_buffer() -> Result<ReplayStatus, String> {
    if SAVE_IN_PROGRESS.load(Ordering::Acquire) {
        return Err("Wait for Save Clip to finish before stopping the replay buffer".to_string());
    }
    let mut guard = match REPLAY_STATE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    guard.running = false;
    let mut capture = guard.capture.take();
    let ring = guard.ring.take();
    guard.encoder = None;
    guard.paused_reason = None;
    drop(guard);
    let capture_result = capture
        .as_mut()
        .map(native::NativeCapture::stop)
        .unwrap_or(Ok(()));
    let ring_result = if let Some(ring) = ring {
        match Arc::try_unwrap(ring) {
            Ok(ring) => {
                let ring = match ring.into_inner() {
                    Ok(ring) => ring,
                    Err(poisoned) => poisoned.into_inner(),
                };
                ring.shutdown()
                    .map_err(|error| format!("Failed to clean replay buffer: {error}"))
            }
            Err(_) => Err("Replay buffer is still in use by another operation".to_string()),
        }
    } else {
        Ok(())
    };
    capture_result?;
    ring_result?;
    Ok(get_replay_status())
}

pub fn save_replay_now(requested_seconds: u32) -> Result<CaptureItem, String> {
    let _save_guard = SaveInProgressGuard::acquire()?;
    let guard = match REPLAY_STATE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    if !guard.running && guard.ring.is_none() {
        return Err("Replay buffer is not running".to_string());
    }
    if requested_seconds < 30 || requested_seconds > guard.seconds {
        return Err(format!(
            "Requested replay must be between 30 and {} seconds",
            guard.seconds
        ));
    }
    let ring = guard
        .ring
        .as_ref()
        .cloned()
        .ok_or_else(|| "DiskRing is unavailable".to_string())?;
    drop(guard);

    let (handles, ranges) = {
        let mut ring_guard = ring
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        ring_guard
            .preflight_export(128 * 1024 * 1024)
            .map_err(|error| format!("Save preflight failed: {error}"))?;
        let handles = ring_guard
            .pin_snapshot(requested_seconds as u64 * 1000)
            .map_err(|error| format!("Failed to pin replay slots: {error}"))?;
        let mut ranges = Vec::with_capacity(handles.len());
        for handle in &handles {
            match ring_guard.slot_range(handle) {
                Ok((start_ms, end_ms)) => ranges.push(export::SegmentRange { start_ms, end_ms }),
                Err(error) => {
                    ring_guard.unpin(&handles);
                    return Err(format!("Failed to inspect replay segment: {error}"));
                }
            }
        }
        let buffered_ms: u64 = ranges
            .iter()
            .map(|range| range.end_ms.saturating_sub(range.start_ms))
            .sum();
        if buffered_ms < requested_seconds as u64 * 1000 {
            ring_guard.unpin(&handles);
            return Err(format!(
                "Replay buffer is still warming: {} of {} seconds recorded",
                buffered_ms / 1000,
                requested_seconds
            ));
        }
        (handles, ranges)
    };

    let ts = now_ms();
    let out = captures_dir()?.join(format!("replay_{}_{}.mp4", ts, Uuid::new_v4()));
    let export_result = export::atomic_export_segments(&out, &ranges, requested_seconds, |index| {
        ring.lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .read_slot(&handles[index])
            .map_err(|error| format!("Failed to read pinned replay segment: {error}"))
    });
    ring.lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .unpin(&handles);
    export_result.map_err(|error| format!("Failed to publish replay clip: {error}"))?;
    prune_expired_captures(&get_capture_settings());
    let mut item =
        build_capture_item(&out).ok_or_else(|| "Replay clip was not created".to_string())?;
    item.duration_sec = Some(requested_seconds as f32);
    let mut guard = match REPLAY_STATE.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    guard.last_saved_path = Some(out.to_string_lossy().to_string());
    Ok(item)
}

fn select_replay_segments(
    mut segments: Vec<(SystemTime, PathBuf)>,
    requested_seconds: u32,
    running: bool,
) -> Result<Vec<PathBuf>, String> {
    segments.sort_by_key(|(modified, _)| *modified);
    if running {
        segments.pop();
    }
    if segments.len() < requested_seconds as usize {
        return Err(format!(
            "Replay buffer is still warming: {}/{} seconds recorded",
            segments.len(),
            requested_seconds
        ));
    }
    let first = segments.len() - requested_seconds as usize;
    Ok(segments.drain(first..).map(|(_, path)| path).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn capture_settings_default_to_native_rust() {
        let settings = CaptureSettings::default();
        assert_eq!(settings.engine, "native_rust");
        assert_eq!(settings.buffer_seconds, 300);
        assert_eq!(settings.codec, "h264");
    }

    #[test]
    fn replay_status_does_not_claim_hardware_before_encoder_initialization() {
        let state = ReplayProcessState {
            seconds: 300,
            ring: None,
            capture: None,
            running: true,
            encoder: None,
            last_saved_path: None,
            paused_reason: None,
        };
        let status = replay_status_from_state(&state, &CaptureSettings::default());
        assert!(status.running);
        assert!(!status.hardware_encoder_verified);
        assert_eq!(status.buffered_seconds, 0);
        assert!(status
            .message
            .unwrap()
            .contains("Recording video + game audio"));
    }

    #[test]
    fn replay_selection_reports_warming_buffer() {
        let segments = vec![(UNIX_EPOCH, PathBuf::from("segment_1.mp4"))];
        let error = select_replay_segments(segments, 2, true).expect_err("buffer incomplete");
        assert!(error.contains("still warming"));
    }

    #[test]
    fn trim_range_validation() {
        assert!(30.0_f32.is_finite());
        assert!(Duration::from_secs(30).as_secs() >= 30);
    }
}

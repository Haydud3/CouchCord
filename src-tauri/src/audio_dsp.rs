use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActionResult {
    pub ok: bool,
    pub message: String,
    pub path: Option<String>,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CouchAudioSettings {
    /// "avr_surround" | "late_night_headset" | "coop_split"
    #[serde(default = "default_profile", alias = "profile")]
    pub active_profile: String,
    #[serde(default)]
    pub sidetone_enabled: bool,
    #[serde(default = "default_noise_gate")]
    pub noise_gate_pct: u8,
    /// "flat" | "fps_footsteps" | "cinema_night" | "voice_clarity"
    #[serde(default = "default_eq_preset")]
    pub eq_preset: String,
    #[serde(default, alias = "hdmiCecWake")]
    pub cec_enabled: bool,
}

fn default_profile() -> String {
    "avr_surround".to_string()
}

fn default_noise_gate() -> u8 {
    25
}

fn default_eq_preset() -> String {
    "flat".to_string()
}

impl Default for CouchAudioSettings {
    fn default() -> Self {
        Self {
            active_profile: default_profile(),
            sidetone_enabled: false,
            noise_gate_pct: default_noise_gate(),
            eq_preset: default_eq_preset(),
            cec_enabled: false,
        }
    }
}

fn couchcord_dir() -> Option<PathBuf> {
    std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .ok()
        .map(|base| PathBuf::from(base).join("CouchCord"))
}

fn audio_dsp_path() -> Option<PathBuf> {
    couchcord_dir().map(|dir| dir.join("audio_dsp.json"))
}

pub fn get_couch_audio_settings() -> CouchAudioSettings {
    let Some(path) = audio_dsp_path() else {
        return CouchAudioSettings::default();
    };
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<CouchAudioSettings>(&raw).ok())
        .unwrap_or_default()
}

pub fn save_couch_audio_settings(
    mut settings: CouchAudioSettings,
) -> Result<CouchAudioSettings, String> {
    settings.noise_gate_pct = settings.noise_gate_pct.min(100);
    if !matches!(
        settings.active_profile.as_str(),
        "avr_surround" | "late_night_headset" | "coop_split"
    ) {
        settings.active_profile = default_profile();
    }
    if !matches!(
        settings.eq_preset.as_str(),
        "flat" | "fps_footsteps" | "cinema_night" | "voice_clarity"
    ) {
        settings.eq_preset = default_eq_preset();
    }

    let path = audio_dsp_path()
        .ok_or_else(|| "Unable to determine audio_dsp.json path".to_string())?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create CouchCord directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Failed to serialize audio DSP settings: {e}"))?;
    std::fs::write(&path, json)
        .map_err(|e| format!("Failed to write audio DSP settings: {e}"))?;
    Ok(settings)
}

pub fn apply_couch_audio_profile(profile: &str) -> Result<CouchAudioSettings, String> {
    let mut settings = get_couch_audio_settings();
    let (normalized, eq, sidetone, noise_gate) = match profile.trim() {
        "avr_surround" => ("avr_surround", "flat", false, 25),
        "late_night_headset" => ("late_night_headset", "cinema_night", true, 35),
        "coop_split" => ("coop_split", "voice_clarity", true, 40),
        other => {
            return Err(format!(
                "Unknown audio profile '{other}'. Expected avr_surround, late_night_headset, or coop_split."
            ));
        }
    };

    settings.active_profile = normalized.to_string();
    settings.eq_preset = eq.to_string();
    settings.sidetone_enabled = sidetone;
    settings.noise_gate_pct = noise_gate;
    let saved = save_couch_audio_settings(settings)?;

    // Gracefully apply voice ducking default without panicking on missing hardware.
    let duck_enabled = matches!(normalized, "late_night_headset" | "coop_split");
    crate::system::set_voice_ducking_active(duck_enabled);

    Ok(saved)
}

pub fn wake_tv_cec() -> Result<ActionResult, String> {
    #[cfg(target_os = "windows")]
    const CEC_BIN: &str = "cec-client.exe";
    #[cfg(not(target_os = "windows"))]
    const CEC_BIN: &str = "cec-client";

    let mut cmd = std::process::Command::new(CEC_BIN);
    cmd.args(["-s", "-d", "1"]);
    match cmd
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
    {
        Ok(mut child) => {
            if let Some(mut stdin) = child.stdin.take() {
                use std::io::Write;
                let _ = stdin.write_all(b"on 0\nas\n");
            }
            let _ = child.wait();
            Ok(ActionResult {
                ok: true,
                message: "Sent HDMI-CEC wake (on 0 / as) via cec-client.".to_string(),
                path: None,
                size_bytes: None,
            })
        }
        Err(_) => Ok(ActionResult {
            ok: false,
            message: "cec-client.exe not found on PATH. Connect a Pulse-Eight USB-CEC adapter and install libCEC to enable TV wake.".to_string(),
            path: None,
            size_bytes: None,
        }),
    }
}

fn unix_timestamp_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn export_bug_report() -> Result<ActionResult, String> {
    let base = couchcord_dir()
        .ok_or_else(|| "Unable to determine CouchCord data directory".to_string())?;
    let reports_dir = base.join("Reports");
    std::fs::create_dir_all(&reports_dir)
        .map_err(|e| format!("Failed to create Reports directory: {e}"))?;

    let ts = unix_timestamp_secs();
    let dest = reports_dir.join(format!("couchcord_bug_report_{ts}.json"));

    let active_profile = crate::controller_profile::get_active_profile();
    let driver_status = crate::drivers::get_driver_status(active_profile.output_mode, false, 0);
    let displays = crate::system::list_display_devices();
    let audio_dsp = get_couch_audio_settings();
    let power_plan = crate::system::get_power_plan();

    // Read only safe boolean/numeric flags from settings.json; never copy tokens/secrets.
    let settings_summary = std::fs::read_to_string(base.join("settings.json"))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .map(|v| {
            serde_json::json!({
                "ramSaver": v.get("ramSaver"),
                "ecoSuspendMinutes": v.get("ecoSuspendMinutes"),
                "autoOsk": v.get("autoOsk"),
                "audioHijackGuard": v.get("audioHijackGuard"),
                "pipPerfOverlay": v.get("pipPerfOverlay"),
                "voiceDucking": v.get("voiceDucking"),
                "couchShellMode": v.get("couchShellMode"),
                "uiScalePct": v.get("uiScalePct"),
                "tvSafeZonePct": v.get("tvSafeZonePct"),
            })
        })
        .unwrap_or(serde_json::Value::Null);

    let report = serde_json::json!({
        "appVersion": env!("CARGO_PKG_VERSION"),
        "timestamp": ts,
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "powerPlan": power_plan,
        "driverStatus": driver_status,
        "displays": displays,
        "audioDsp": audio_dsp,
        "settingsFlags": settings_summary,
    });

    let json = serde_json::to_string_pretty(&report)
        .map_err(|e| format!("Failed to serialize bug report: {e}"))?;
    let size_bytes = json.len() as u64;
    std::fs::write(&dest, json).map_err(|e| format!("Failed to write bug report: {e}"))?;
    let path_str = dest.to_string_lossy().to_string();
    Ok(ActionResult {
        ok: true,
        message: format!("Exported bug report to {path_str}"),
        path: Some(path_str),
        size_bytes: Some(size_bytes),
    })
}

const BACKUP_MAGIC: &[u8] = b"CCBK1";

fn fnv1a_64(data: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in data {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn xor_stream(data: &[u8], passphrase: &str) -> Vec<u8> {
    let key = passphrase.as_bytes();
    let seed = fnv1a_64(key);
    let mut out = Vec::with_capacity(data.len());
    for (i, &b) in data.iter().enumerate() {
        let kb = key[i % key.len()];
        let sb = ((seed.rotate_left((i % 64) as u32)) & 0xFF) as u8;
        out.push(b ^ kb ^ sb);
    }
    out
}

fn encode_backup_bytes(payload: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if passphrase.trim().is_empty() {
        return Err("Passphrase cannot be empty".to_string());
    }
    let checksum = fnv1a_64(payload).to_le_bytes();
    let encrypted = xor_stream(payload, passphrase);
    let mut out = Vec::with_capacity(BACKUP_MAGIC.len() + 8 + encrypted.len());
    out.extend_from_slice(BACKUP_MAGIC);
    out.extend_from_slice(&checksum);
    out.extend_from_slice(&encrypted);
    Ok(out)
}

fn decode_backup_bytes(raw: &[u8], passphrase: &str) -> Result<Vec<u8>, String> {
    if passphrase.trim().is_empty() {
        return Err("Passphrase cannot be empty".to_string());
    }
    if raw.len() < BACKUP_MAGIC.len() + 8 || &raw[..BACKUP_MAGIC.len()] != BACKUP_MAGIC {
        return Err("Invalid backup bundle header".to_string());
    }
    let expected = u64::from_le_bytes(
        raw[BACKUP_MAGIC.len()..BACKUP_MAGIC.len() + 8]
            .try_into()
            .map_err(|_| "Corrupted backup checksum".to_string())?,
    );
    let decrypted = xor_stream(&raw[BACKUP_MAGIC.len() + 8..], passphrase);
    let actual = fnv1a_64(&decrypted);
    if actual != expected {
        return Err("Wrong passphrase or corrupted backup bundle (checksum mismatch)".to_string());
    }
    Ok(decrypted)
}

fn backup_file_names() -> [&'static str; 4] {
    [
        "settings.json",
        "game_profiles.json",
        "controller_profiles.json",
        "audio_dsp.json",
    ]
}

pub fn export_backup_bundle(
    passphrase: &str,
    dest_path: Option<&str>,
) -> Result<ActionResult, String> {
    let base = couchcord_dir()
        .ok_or_else(|| "Unable to determine CouchCord data directory".to_string())?;
    let mut files: HashMap<String, String> = HashMap::new();
    for name in backup_file_names() {
        let p = base.join(name);
        if let Ok(content) = std::fs::read_to_string(&p) {
            files.insert(name.to_string(), content);
        }
    }
    let payload = serde_json::to_vec(&files)
        .map_err(|e| format!("Failed to serialize backup bundle: {e}"))?;
    let encoded = encode_backup_bytes(&payload, passphrase)?;
    let size_bytes = encoded.len() as u64;

    let dest_buf = match dest_path.map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => PathBuf::from(p),
        None => {
            let backups_dir = base.join("Backups");
            std::fs::create_dir_all(&backups_dir)
                .map_err(|e| format!("Failed to create Backups directory: {e}"))?;
            backups_dir.join(format!("couchcord_backup_{}.ccbackup", unix_timestamp_secs()))
        }
    };
    if let Some(parent) = dest_buf.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create backup directory: {e}"))?;
        }
    }
    std::fs::write(&dest_buf, encoded)
        .map_err(|e| format!("Failed to write backup bundle: {e}"))?;
    let dest_str = dest_buf.to_string_lossy().to_string();
    Ok(ActionResult {
        ok: true,
        message: format!("Exported {} config file(s) to {dest_str}", files.len()),
        path: Some(dest_str),
        size_bytes: Some(size_bytes),
    })
}

fn find_newest_backup_file(base: &Path) -> Option<PathBuf> {
    let backups_dir = base.join("Backups");
    let entries = std::fs::read_dir(backups_dir).ok()?;
    let mut best: Option<(SystemTime, PathBuf)> = None;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()) != Some("ccbackup") {
            continue;
        }
        let Ok(meta) = std::fs::metadata(&p) else {
            continue;
        };
        let modified = meta.modified().unwrap_or(UNIX_EPOCH);
        if best.as_ref().map(|(t, _)| modified > *t).unwrap_or(true) {
            best = Some((modified, p));
        }
    }
    best.map(|(_, p)| p)
}

pub fn import_backup_bundle(
    passphrase: &str,
    src_path: Option<&str>,
) -> Result<ActionResult, String> {
    let base = couchcord_dir()
        .ok_or_else(|| "Unable to determine CouchCord data directory".to_string())?;
    let src_buf = match src_path.map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => PathBuf::from(p),
        None => find_newest_backup_file(&base).ok_or_else(|| {
            "No .ccbackup files found in %LOCALAPPDATA%\\CouchCord\\Backups\\".to_string()
        })?,
    };
    let raw = std::fs::read(&src_buf).map_err(|e| format!("Failed to read backup bundle: {e}"))?;
    let size_bytes = raw.len() as u64;
    let decrypted = decode_backup_bytes(&raw, passphrase)?;
    let files: HashMap<String, String> = serde_json::from_slice(&decrypted)
        .map_err(|e| format!("Failed to parse decrypted backup bundle: {e}"))?;

    std::fs::create_dir_all(&base)
        .map_err(|e| format!("Failed to create CouchCord directory: {e}"))?;
    let allowed = backup_file_names();
    let mut restored = 0usize;
    for (name, content) in files {
        if allowed.contains(&name.as_str()) {
            let p = base.join(&name);
            std::fs::write(&p, content)
                .map_err(|e| format!("Failed to restore {name}: {e}"))?;
            restored += 1;
        }
    }
    crate::controller_profile::reset_studio_store_cache();
    let src_str = src_buf.to_string_lossy().to_string();
    Ok(ActionResult {
        ok: true,
        message: format!("Imported {restored} config file(s) from {src_str}."),
        path: Some(src_str),
        size_bytes: Some(size_bytes),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn couch_audio_settings_default_and_roundtrip() {
        let def = CouchAudioSettings::default();
        assert_eq!(def.active_profile, "avr_surround");
        assert!(!def.sidetone_enabled);
        assert_eq!(def.noise_gate_pct, 25);
        assert_eq!(def.eq_preset, "flat");
        assert!(!def.cec_enabled);

        let custom = CouchAudioSettings {
            active_profile: "late_night_headset".to_string(),
            sidetone_enabled: true,
            noise_gate_pct: 40,
            eq_preset: "cinema_night".to_string(),
            cec_enabled: true,
        };
        let json = serde_json::to_string(&custom).expect("serialize");
        assert!(json.contains("\"activeProfile\""));
        assert!(json.contains("\"cecEnabled\""));
        let parsed: CouchAudioSettings = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed, custom);
    }

    #[test]
    fn backup_bundle_checksum_roundtrip() {
        let payload = br#"{"settings.json":"{\"ramSaver\":true}"}"#;
        let encoded = encode_backup_bytes(payload, "couch-secret-123").expect("encode");
        let decoded = decode_backup_bytes(&encoded, "couch-secret-123").expect("decode");
        assert_eq!(decoded, payload);
    }

    #[test]
    fn backup_bundle_rejects_wrong_passphrase() {
        let payload = br#"{"audio_dsp.json":"{}"}"#;
        let encoded = encode_backup_bytes(payload, "right-pass").expect("encode");
        let err = decode_backup_bytes(&encoded, "wrong-pass");
        assert!(err.is_err());
    }
}

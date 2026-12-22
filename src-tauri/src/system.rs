use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::AppHandle;

use crate::platform;

static LAST_CPU_TIMES: Mutex<Option<(u64, u64, u64)>> = Mutex::new(None);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningAppInfo {
    pub hwnd: isize,
    pub pid: u32,
    pub title: String,
    pub exe_name: String,
    pub is_game: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub is_input: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothDeviceInfo {
    pub id: String,
    pub name: String,
    pub connected: bool,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetworkInfo {
    pub ssid: String,
    pub signal: String,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ControllerBatteryInfo {
    pub name: String,
    pub kind: String,
    pub percent: Option<u32>,
    pub level_label: String,
    pub charging: bool,
    pub wired: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LauncherInfo {
    pub id: String,
    pub name: String,
    pub running: bool,
    pub hwnd: Option<isize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplaySummary {
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub refresh_hz: u32,
    pub available_rates: Vec<u32>,
    pub scale_percent: u32,
    pub hdr_supported: bool,
    pub hdr_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayDeviceInfo {
    pub device_name: String,
    pub friendly_name: String,
    pub width: u32,
    pub height: u32,
    pub refresh_hz: u32,
    pub available_modes: Vec<(u32, u32, u32)>,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppAudioSessionInfo {
    pub pid: u32,
    pub exe_name: String,
    pub display_name: String,
    pub volume: u32,
    pub muted: bool,
    pub is_comms: bool,
    pub is_game: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PipTelemetryPayload {
    pub cpu_percent: u32,
    pub gpu_percent: Option<u32>,
    pub gpu_temp_c: Option<u32>,
    pub ram_percent: u32,
    pub battery_percent: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshot {
    pub apps: Vec<RunningAppInfo>,
    pub playnite_running: bool,
    pub playnite_installed: bool,
    pub audio_outputs: Vec<AudioDeviceInfo>,
    pub audio_inputs: Vec<AudioDeviceInfo>,
    pub bluetooth_supported: bool,
    pub bluetooth_enabled: bool,
    pub bluetooth_devices: Vec<BluetoothDeviceInfo>,
    pub wifi_enabled: bool,
    pub wifi_connected_ssid: Option<String>,
    pub wifi_networks: Vec<WifiNetworkInfo>,
    pub ethernet_connected: bool,
    pub autostart_enabled: bool,
    pub ds4_synced: bool,
    pub ram_mb: u32,
    pub cpu_percent: u32,
    pub ram_used_mb: u32,
    pub ram_total_mb: u32,
    pub ram_percent: u32,
    pub gpu_percent: Option<u32>,
    pub gpu_name: Option<String>,
    pub gpu_vram_used_mb: Option<u32>,
    pub gpu_vram_total_mb: Option<u32>,
    pub gpu_temp_c: Option<u32>,
    pub default_output_volume: u32,
    pub default_output_muted: bool,
    pub default_input_volume: u32,
    pub default_input_muted: bool,
    pub app_audio_sessions: Vec<AppAudioSessionInfo>,
    pub controllers: Vec<ControllerBatteryInfo>,
    pub launchers: Vec<LauncherInfo>,
    pub display: Option<DisplaySummary>,
    pub preferred_audio_output_id: Option<String>,
    pub preferred_audio_input_id: Option<String>,
    pub audio_hijack_guard: bool,
}

pub fn build_system_snapshot(app: &AppHandle, self_hwnd: isize) -> SystemSnapshot {
    build_system_snapshot_with_prefs(app, self_hwnd, None, None, true)
}

#[allow(dead_code)]
pub fn build_system_snapshot_with_prefs(
    app: &AppHandle,
    self_hwnd: isize,
    preferred_audio_output_id: Option<String>,
    preferred_audio_input_id: Option<String>,
    audio_hijack_guard: bool,
) -> SystemSnapshot {
    let last_ext = platform::last_external_hwnd();
    let apps = list_running_apps(self_hwnd, last_ext);
    let playnite_running = apps
        .iter()
        .any(|a| a.exe_name.to_ascii_lowercase().contains("playnite"));
    let playnite_installed = find_playnite_exe().is_some();
    let (audio_outputs, audio_inputs) = list_audio_devices();
    let (default_output_volume, default_output_muted) = get_endpoint_audio_state(false);
    let (default_input_volume, default_input_muted) = get_endpoint_audio_state(true);
    let app_audio_sessions = list_app_audio_sessions(&apps);
    let (bluetooth_supported, bluetooth_enabled, bluetooth_devices) = list_bluetooth_state();
    let (wifi_enabled, wifi_connected_ssid, wifi_networks, ethernet_connected) = query_network_state();
    let (ds4_installed, ds4_running, _default_profile) = platform::ds4windows_status();
    let cpu_percent = measure_system_cpu_percent();
    let (ram_used_mb, ram_total_mb, ram_percent) = measure_system_ram();
    let (gpu_percent, gpu_name, gpu_vram_used_mb, gpu_vram_total_mb, gpu_temp_c) =
        measure_gpu_usage_with_temp();
    let controllers = enumerate_controller_batteries();
    let launchers = detect_launchers_with_apps(&apps);
    let display = get_display_summary();

    SystemSnapshot {
        apps,
        playnite_running,
        playnite_installed,
        audio_outputs,
        audio_inputs,
        bluetooth_supported,
        bluetooth_enabled,
        bluetooth_devices,
        wifi_enabled,
        wifi_connected_ssid,
        wifi_networks,
        ethernet_connected,
        autostart_enabled: platform::is_autostart_enabled(app),
        ds4_synced: ds4_installed && ds4_running,
        ram_mb: measure_couchcord_ram_mb(),
        cpu_percent,
        ram_used_mb,
        ram_total_mb,
        ram_percent,
        gpu_percent,
        gpu_name,
        gpu_vram_used_mb,
        gpu_vram_total_mb,
        gpu_temp_c,
        default_output_volume,
        default_output_muted,
        default_input_volume,
        default_input_muted,
        app_audio_sessions,
        controllers,
        launchers,
        display,
        preferred_audio_output_id,
        preferred_audio_input_id,
        audio_hijack_guard,
    }
}

pub fn compute_cpu_percent(prev: (u64, u64, u64), curr: (u64, u64, u64)) -> u32 {
    let idle_delta = curr.0.saturating_sub(prev.0);
    let kernel_delta = curr.1.saturating_sub(prev.1);
    let user_delta = curr.2.saturating_sub(prev.2);
    // Win32 GetSystemTimes kernel_time already includes idle_time.
    let total_delta = kernel_delta.saturating_add(user_delta);
    if total_delta == 0 {
        return 0;
    }
    let busy_delta = total_delta.saturating_sub(idle_delta);
    ((busy_delta as f64 / total_delta as f64) * 100.0)
        .round()
        .clamp(0.0, 100.0) as u32
}

#[cfg(target_os = "windows")]
fn read_system_times() -> Option<(u64, u64, u64)> {
    use windows_sys::Win32::Foundation::FILETIME;
    use windows_sys::Win32::System::Threading::GetSystemTimes;

    let to_u64 = |ft: FILETIME| -> u64 { ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64) };
    // SAFETY: Standard Win32 GetSystemTimes readout into stack FILETIMEs.
    unsafe {
        let mut idle: FILETIME = std::mem::zeroed();
        let mut kernel: FILETIME = std::mem::zeroed();
        let mut user: FILETIME = std::mem::zeroed();
        if GetSystemTimes(&mut idle, &mut kernel, &mut user) == 0 {
            return None;
        }
        Some((to_u64(idle), to_u64(kernel), to_u64(user)))
    }
}

pub fn measure_system_cpu_percent() -> u32 {
    #[cfg(target_os = "windows")]
    {
        let mut guard = match LAST_CPU_TIMES.lock() {
            Ok(g) => g,
            Err(p) => p.into_inner(),
        };
        let prev = match *guard {
            Some(p) => p,
            None => {
                let Some(first) = read_system_times() else {
                    return 0;
                };
                std::thread::sleep(std::time::Duration::from_millis(120));
                first
            }
        };
        let Some(curr) = read_system_times() else {
            return 0;
        };
        *guard = Some(curr);
        compute_cpu_percent(prev, curr)
    }
    #[cfg(not(target_os = "windows"))]
    {
        0
    }
}

pub fn measure_system_ram() -> (u32, u32, u32) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        // SAFETY: Standard Win32 GlobalMemoryStatusEx with initialized dwLength.
        unsafe {
            let mut mem: MEMORYSTATUSEX = std::mem::zeroed();
            mem.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
            if GlobalMemoryStatusEx(&mut mem) == 0 || mem.ullTotalPhys == 0 {
                return (0, 0, 0);
            }
            let total_mb = (mem.ullTotalPhys / (1024 * 1024)) as u32;
            let avail_mb = (mem.ullAvailPhys / (1024 * 1024)) as u32;
            let used_mb = total_mb.saturating_sub(avail_mb);
            let pct = mem.dwMemoryLoad.min(100);
            (used_mb, total_mb, pct)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        (0, 0, 0)
    }
}

pub fn parse_nvidia_smi_csv(raw: &str) -> (Option<u32>, Option<String>, Option<u32>, Option<u32>) {
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let parts: Vec<&str> = trimmed.split(',').map(|s| s.trim()).collect();
        if parts.len() >= 4 {
            let name = if parts[0].is_empty() {
                None
            } else {
                Some(parts[0].to_string())
            };
            let util = parts[1].parse::<f64>().ok().map(|v| v.round().clamp(0.0, 100.0) as u32);
            let vram_used = parts[2].parse::<f64>().ok().map(|v| v.round().max(0.0) as u32);
            let vram_total = parts[3].parse::<f64>().ok().map(|v| v.round().max(0.0) as u32);
            return (util, name, vram_used, vram_total);
        }
    }
    (None, None, None, None)
}

pub fn nvml_bytes_to_mb(bytes: u64) -> u32 {
    (bytes / (1024 * 1024)).min(u32::MAX as u64) as u32
}

pub fn parse_nvml_name(buf: &[u8]) -> Option<String> {
    let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
    let name = String::from_utf8_lossy(&buf[..end]).trim().to_string();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

#[cfg(target_os = "windows")]
mod dyn_lib {
    use std::ffi::c_void;

    #[link(name = "kernel32")]
    extern "system" {
        pub fn LoadLibraryW(lp_lib_file_name: *const u16) -> *mut c_void;
        pub fn FreeLibrary(h_lib_module: *mut c_void) -> i32;
        pub fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const u8) -> *mut c_void;
    }

    pub unsafe fn resolve_symbol<T>(module: *mut c_void, name: &[u8]) -> Option<T> {
        let addr = GetProcAddress(module, name.as_ptr());
        if addr.is_null() {
            None
        } else {
            Some(std::mem::transmute_copy(&addr))
        }
    }
}

#[cfg(target_os = "windows")]
mod nvml {
    use super::dyn_lib::{resolve_symbol, FreeLibrary, LoadLibraryW};
    use std::ffi::c_void;
    use std::sync::OnceLock;

    const NVML_SUCCESS: u32 = 0;
    const NVML_TEMPERATURE_GPU: u32 = 0;

    #[repr(C)]
    #[derive(Default)]
    struct NvmlUtilization {
        gpu: u32,
        memory: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct NvmlMemory {
        total: u64,
        free: u64,
        used: u64,
    }

    type NvmlInitV2Fn = unsafe extern "C" fn() -> u32;
    type NvmlDeviceGetHandleByIndexV2Fn =
        unsafe extern "C" fn(index: u32, device: *mut *mut c_void) -> u32;
    type NvmlDeviceGetNameFn =
        unsafe extern "C" fn(device: *mut c_void, name: *mut u8, length: u32) -> u32;
    type NvmlDeviceGetUtilizationRatesFn =
        unsafe extern "C" fn(device: *mut c_void, utilization: *mut NvmlUtilization) -> u32;
    type NvmlDeviceGetMemoryInfoFn =
        unsafe extern "C" fn(device: *mut c_void, memory: *mut NvmlMemory) -> u32;
    type NvmlDeviceGetTemperatureFn =
        unsafe extern "C" fn(device: *mut c_void, sensor_type: u32, temp: *mut u32) -> u32;

    struct NvmlApi {
        device_get_handle_by_index: NvmlDeviceGetHandleByIndexV2Fn,
        device_get_name: NvmlDeviceGetNameFn,
        device_get_utilization_rates: NvmlDeviceGetUtilizationRatesFn,
        device_get_memory_info: NvmlDeviceGetMemoryInfoFn,
        device_get_temperature: Option<NvmlDeviceGetTemperatureFn>,
    }

    static NVML_API: OnceLock<Option<NvmlApi>> = OnceLock::new();

    fn load_nvml_api() -> Option<NvmlApi> {
        let candidates = [
            "nvml.dll",
            r"C:\Windows\System32\nvml.dll",
            r"C:\Program Files\NVIDIA Corporation\NVSMI\nvml.dll",
        ];

        for candidate in candidates {
            let wide: Vec<u16> = candidate.encode_utf16().chain(std::iter::once(0)).collect();
            // SAFETY: wide is null-terminated UTF-16; returned module is checked for null and
            // kept loaded for process lifetime on success or freed on symbol/init failure.
            unsafe {
                let module = LoadLibraryW(wide.as_ptr());
                if module.is_null() {
                    continue;
                }

                let init: Option<NvmlInitV2Fn> = resolve_symbol(module, b"nvmlInit_v2\0");
                let device_get_handle_by_index: Option<NvmlDeviceGetHandleByIndexV2Fn> =
                    resolve_symbol(module, b"nvmlDeviceGetHandleByIndex_v2\0");
                let device_get_name: Option<NvmlDeviceGetNameFn> =
                    resolve_symbol(module, b"nvmlDeviceGetName\0");
                let device_get_utilization_rates: Option<NvmlDeviceGetUtilizationRatesFn> =
                    resolve_symbol(module, b"nvmlDeviceGetUtilizationRates\0");
                let device_get_memory_info: Option<NvmlDeviceGetMemoryInfoFn> =
                    resolve_symbol(module, b"nvmlDeviceGetMemoryInfo\0");
                let device_get_temperature: Option<NvmlDeviceGetTemperatureFn> =
                    resolve_symbol(module, b"nvmlDeviceGetTemperature\0");

                let (
                    Some(init),
                    Some(device_get_handle_by_index),
                    Some(device_get_name),
                    Some(device_get_utilization_rates),
                    Some(device_get_memory_info),
                ) = (
                    init,
                    device_get_handle_by_index,
                    device_get_name,
                    device_get_utilization_rates,
                    device_get_memory_info,
                )
                else {
                    FreeLibrary(module);
                    continue;
                };

                if init() != NVML_SUCCESS {
                    FreeLibrary(module);
                    continue;
                }

                return Some(NvmlApi {
                    device_get_handle_by_index,
                    device_get_name,
                    device_get_utilization_rates,
                    device_get_memory_info,
                    device_get_temperature,
                });
            }
        }

        None
    }

    pub fn measure_gpu_via_nvml(
    ) -> Option<(Option<u32>, Option<String>, Option<u32>, Option<u32>, Option<u32>)> {
        let api = NVML_API.get_or_init(load_nvml_api).as_ref()?;
        let mut dev: *mut c_void = std::ptr::null_mut();

        // SAFETY: All function pointers are resolved from initialized nvml.dll with matching C ABI.
        unsafe {
            if (api.device_get_handle_by_index)(0, &mut dev) != NVML_SUCCESS || dev.is_null() {
                return None;
            }

            let mut util = NvmlUtilization::default();
            let gpu_pct = if (api.device_get_utilization_rates)(dev, &mut util) == NVML_SUCCESS {
                Some(util.gpu.min(100))
            } else {
                None
            };

            let mut name_buf = [0u8; 128];
            let name = if (api.device_get_name)(dev, name_buf.as_mut_ptr(), name_buf.len() as u32)
                == NVML_SUCCESS
            {
                super::parse_nvml_name(&name_buf)
            } else {
                None
            };

            let mut mem = NvmlMemory::default();
            let (used_mb, total_mb) =
                if (api.device_get_memory_info)(dev, &mut mem) == NVML_SUCCESS {
                    (
                        Some(super::nvml_bytes_to_mb(mem.used)),
                        Some(super::nvml_bytes_to_mb(mem.total)),
                    )
                } else {
                    (None, None)
                };

            let temp_c = api.device_get_temperature.and_then(|get_temp| {
                let mut temp: u32 = 0;
                if get_temp(dev, NVML_TEMPERATURE_GPU, &mut temp) == NVML_SUCCESS {
                    Some(temp)
                } else {
                    None
                }
            });

            if gpu_pct.is_some() || name.is_some() {
                Some((gpu_pct, name, used_mb, total_mb, temp_c))
            } else {
                None
            }
        }
    }
}

pub fn measure_gpu_usage_with_temp(
) -> (Option<u32>, Option<String>, Option<u32>, Option<u32>, Option<u32>) {
    #[cfg(target_os = "windows")]
    {
        if let Some(nvml_metrics) = nvml::measure_gpu_via_nvml() {
            return nvml_metrics;
        }

        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let smi_candidates = [
            "nvidia-smi.exe",
            r"C:\Windows\System32\nvidia-smi.exe",
            r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe",
        ];
        let mut saw_nvidia_smi = false;
        for exe in smi_candidates {
            if let Ok(out) = std::process::Command::new(exe)
                .args([
                    "--query-gpu=name,utilization.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                saw_nvidia_smi = true;
                if out.status.success() {
                    let stdout = String::from_utf8_lossy(&out.stdout);
                    let parsed = parse_nvidia_smi_csv(&stdout);
                    if parsed.0.is_some() || parsed.1.is_some() {
                        return (parsed.0, parsed.1, parsed.2, parsed.3, None);
                    }
                }
            }
        }
        if saw_nvidia_smi {
            return (None, None, None, None, None);
        }

        // Fallback for non-NVIDIA GPUs via Windows 3D GPU Engine counter
        if let Ok(out) = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "$g = Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name; $u = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum | Select-Object -ExpandProperty Sum; Write-Output \"$g|$u\"",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                if let Some((raw_name, raw_pct)) = text.trim().split_once('|') {
                    let name = if raw_name.trim().is_empty() {
                        None
                    } else {
                        Some(raw_name.trim().to_string())
                    };
                    let pct = raw_pct
                        .trim()
                        .parse::<f64>()
                        .ok()
                        .map(|v| v.round().clamp(0.0, 100.0) as u32);
                    return (pct, name, None, None, None);
                }
            }
        }
        (None, None, None, None, None)
    }
    #[cfg(not(target_os = "windows"))]
    {
        (None, None, None, None, None)
    }
}

#[allow(dead_code)]
pub fn measure_gpu_usage() -> (Option<u32>, Option<String>, Option<u32>, Option<u32>) {
    let (pct, name, used_mb, total_mb, _temp_c) = measure_gpu_usage_with_temp();
    (pct, name, used_mb, total_mb)
}

pub fn measure_pip_telemetry() -> PipTelemetryPayload {
    let cpu_percent = measure_system_cpu_percent();
    let (gpu_percent, _gpu_name, _vram_used, _vram_total, gpu_temp_c) =
        measure_gpu_usage_with_temp();
    let (_ram_used, _ram_total, ram_percent) = measure_system_ram();
    let battery_percent = enumerate_controller_batteries()
        .into_iter()
        .find_map(|c| c.percent);
    PipTelemetryPayload {
        cpu_percent,
        gpu_percent,
        gpu_temp_c,
        ram_percent,
        battery_percent,
    }
}

pub fn is_protected_process_name(exe_name: &str) -> bool {
    let lower = exe_name.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "explorer.exe"
            | "couchcord.exe"
            | "dwm.exe"
            | "csrss.exe"
            | "winlogon.exe"
            | "services.exe"
            | "lsass.exe"
            | "svchost.exe"
            | "system"
    )
}

pub fn is_filtered_window(title: &str, exe_name: &str) -> bool {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower_exe = exe_name.trim().to_ascii_lowercase();
    let lower_title = trimmed.to_ascii_lowercase();
    if matches!(
        lower_exe.as_str(),
        "couchcord.exe"
            | "textinputhost.exe"
            | "shellexperiencehost.exe"
            | "startmenuexperiencehost.exe"
            | "searchhost.exe"
            | "lockapp.exe"
            | "applicationframehost.exe"
            | "systemsettings.exe"
            | "systemsettingsadminflows.exe"
            | "control.exe"
            | "mmc.exe"
            | "taskmgr.exe"
            | "nvidia overlay.exe"
            | "nvidia app.exe"
            | "geforce experience.exe"
            | "radeonsoftware.exe"
            | "calculatorapp.exe"
            | "snippingtool.exe"
            | "screenclippinghost.exe"
            | "gamebar.exe"
            | "gamebarftserver.exe"
    ) {
        return true;
    }
    if matches!(
        lower_title.as_str(),
        "settings"
            | "windows settings"
            | "control panel"
            | "task manager"
            | "microsoft store"
            | "nvidia overlay"
            | "nvidia app"
            | "xbox game bar"
            | "program manager"
            | "windows input experience"
    ) {
        return true;
    }
    false
}

#[cfg(target_os = "windows")]
pub fn measure_couchcord_ram_mb() -> u32 {
    use std::collections::HashSet;
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::ProcessStatus::{
        GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    // SAFETY: Standard Win32 process snapshot + WorkingSetSize readout on our own tree.
    unsafe {
        let self_pid = GetCurrentProcessId();
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap.is_null() {
            return 0;
        }
        let mut entries: Vec<(u32, u32, String)> = Vec::new();
        let mut pe: PROCESSENTRY32W = std::mem::zeroed();
        pe.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut pe) != 0 {
            loop {
                let len = pe
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(pe.szExeFile.len());
                let exe = String::from_utf16_lossy(&pe.szExeFile[..len]).to_ascii_lowercase();
                entries.push((pe.th32ProcessID, pe.th32ParentProcessID, exe));
                if Process32NextW(snap, &mut pe) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);

        let mut pids: HashSet<u32> = HashSet::new();
        pids.insert(self_pid);
        for _pass in 0..3 {
            let mut added = false;
            for (pid, parent, exe) in &entries {
                if pids.contains(parent) && !pids.contains(pid) && exe.contains("msedgewebview2") {
                    pids.insert(*pid);
                    added = true;
                }
            }
            if !added {
                break;
            }
        }

        let mut total_bytes: u64 = 0;
        for pid in pids {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if !h.is_null() {
                let mut pmc: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
                pmc.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
                if GetProcessMemoryInfo(h, &mut pmc, pmc.cb) != 0 {
                    total_bytes = total_bytes.saturating_add(pmc.WorkingSetSize as u64);
                }
                CloseHandle(h);
            }
        }
        (total_bytes / (1024 * 1024)) as u32
    }
}

#[cfg(not(target_os = "windows"))]
pub fn measure_couchcord_ram_mb() -> u32 {
    0
}

#[cfg(target_os = "windows")]
pub(crate) fn resolve_exe_name_for_pid(pid: u32) -> Option<String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    if pid == 0 {
        return None;
    }

    // SAFETY: Standard Win32 OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION) + QueryFullProcessImageNameW + CloseHandle.
    unsafe {
        let hproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if hproc.is_null() {
            return None;
        }
        let mut path_buf = vec![0u16; 512];
        let mut size = path_buf.len() as u32;
        let result = if QueryFullProcessImageNameW(hproc, 0, path_buf.as_mut_ptr(), &mut size) != 0
            && size > 0
        {
            let full = String::from_utf16_lossy(&path_buf[..size as usize]);
            std::path::Path::new(&full)
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
        } else {
            None
        };
        CloseHandle(hproc);
        result
    }
}

#[cfg(target_os = "windows")]
pub fn list_running_apps(self_hwnd: isize, last_external_hwnd: isize) -> Vec<RunningAppInfo> {
    use windows_sys::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindow, GetWindowLongW, GetWindowRect, GetWindowTextLengthW,
        GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible, GWL_EXSTYLE, GW_OWNER,
        WS_EX_TOOLWINDOW,
    };

    struct Collector {
        self_hwnd: isize,
        self_pid: u32,
        last_external_hwnd: isize,
        items: Vec<RunningAppInfo>,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> i32 {
        let collector = &mut *(lparam as *mut Collector);
        let hwnd_raw = hwnd as isize;
        if hwnd_raw == 0 || hwnd_raw == collector.self_hwnd {
            return 1;
        }
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        if !GetWindow(hwnd, GW_OWNER).is_null() {
            return 1;
        }
        let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        if (ex_style & WS_EX_TOOLWINDOW) != 0 {
            return 1;
        }
        let mut rect: RECT = std::mem::zeroed();
        if GetWindowRect(hwnd, &mut rect) == 0 {
            return 1;
        }
        if (rect.right - rect.left) < 120 || (rect.bottom - rect.top) < 80 {
            return 1;
        }

        let text_len = GetWindowTextLengthW(hwnd);
        if text_len <= 0 {
            return 1;
        }
        let mut buf = vec![0u16; (text_len as usize) + 1];
        let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if copied <= 0 {
            return 1;
        }
        let title = String::from_utf16_lossy(&buf[..copied as usize]).trim().to_string();

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 || pid == collector.self_pid {
            return 1;
        }

        let exe_name = resolve_exe_name_for_pid(pid).unwrap_or_else(|| "app.exe".to_string());

        if is_filtered_window(&title, &exe_name) {
            return 1;
        }

        let is_util = is_non_game_utility_exe(&exe_name)
            || is_non_game_window_title(&title);

        collector.items.push(RunningAppInfo {
            hwnd: hwnd_raw,
            pid,
            title,
            exe_name,
            is_game: hwnd_raw == collector.last_external_hwnd && !is_util,
        });
        1
    }

    let mut collector = Collector {
        self_hwnd,
        self_pid: unsafe { GetCurrentProcessId() },
        last_external_hwnd,
        items: Vec::new(),
    };

    // SAFETY: Collector lives for the synchronous EnumWindows call on this thread.
    unsafe {
        EnumWindows(
            Some(enum_proc),
            (&mut collector as *mut Collector) as LPARAM,
        );
    }

    collector.items.sort_by(|a, b| {
        b.is_game
            .cmp(&a.is_game)
            .then_with(|| a.title.to_ascii_lowercase().cmp(&b.title.to_ascii_lowercase()))
    });
    collector.items
}

#[cfg(not(target_os = "windows"))]
pub fn list_running_apps(_self_hwnd: isize, _last_external_hwnd: isize) -> Vec<RunningAppInfo> {
    Vec::new()
}

pub fn focus_app_window(hwnd_raw: isize) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            BringWindowToTop, IsIconic, IsWindow, SetForegroundWindow, ShowWindow,
            SwitchToThisWindow, SW_RESTORE, SW_SHOW,
        };

        if hwnd_raw == 0 {
            return Err("Invalid window handle".to_string());
        }
        let hwnd = hwnd_raw as HWND;
        // SAFETY: Validated non-null HWND with IsWindow check.
        unsafe {
            if IsWindow(hwnd) == 0 {
                platform::clear_last_external_hwnd(hwnd_raw);
                return Err("App window no longer exists".to_string());
            }
            if IsIconic(hwnd) != 0 {
                ShowWindow(hwnd, SW_RESTORE);
            } else {
                ShowWindow(hwnd, SW_SHOW);
            }
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            SwitchToThisWindow(hwnd, 1);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = hwnd_raw;
        Ok(())
    }
}

pub fn close_app_window(hwnd_raw: isize, force: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::{CloseHandle, HWND};
        use windows_sys::Win32::System::Threading::{
            GetCurrentProcessId, OpenProcess, QueryFullProcessImageNameW, TerminateProcess,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetWindowThreadProcessId, IsWindow, PostMessageW, WM_CLOSE,
        };

        if hwnd_raw == 0 {
            return Err("No target window selected".to_string());
        }
        let hwnd = hwnd_raw as HWND;
        // SAFETY: Validates IsWindow and protects core OS processes from termination.
        unsafe {
            if IsWindow(hwnd) == 0 {
                platform::clear_last_external_hwnd(hwnd_raw);
                return Err("Window is already closed".to_string());
            }
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid == 0 || pid == GetCurrentProcessId() {
                return Err("Cannot close CouchCord from the app killer".to_string());
            }

            let mut exe_name = String::new();
            let qproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if !qproc.is_null() {
                let mut buf = vec![0u16; 512];
                let mut size = buf.len() as u32;
                if QueryFullProcessImageNameW(qproc, 0, buf.as_mut_ptr(), &mut size) != 0 && size > 0
                {
                    let full = String::from_utf16_lossy(&buf[..size as usize]);
                    if let Some(name) = std::path::Path::new(&full).file_name() {
                        exe_name = name.to_string_lossy().to_string();
                    }
                }
                CloseHandle(qproc);
            }
            if force && is_protected_process_name(&exe_name) {
                return Err(format!("Protected system process ({exe_name}) cannot be force-killed"));
            }

            if force {
                let tproc = OpenProcess(PROCESS_TERMINATE, 0, pid);
                if tproc.is_null() {
                    return Err("Permission denied terminating process (try normal close)".to_string());
                }
                let ok = TerminateProcess(tproc, 1) != 0;
                CloseHandle(tproc);
                if !ok {
                    return Err("Failed to terminate process".to_string());
                }
            } else {
                PostMessageW(hwnd, WM_CLOSE, 0, 0);
            }
            platform::clear_last_external_hwnd(hwnd_raw);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (hwnd_raw, force);
        Ok(())
    }
}

pub fn find_playnite_exe() -> Option<std::path::PathBuf> {
    let local_appdata = std::env::var("LOCALAPPDATA").ok()?;
    let base = std::path::PathBuf::from(local_appdata).join("Playnite");
    for candidate in ["Playnite.FullscreenApp.exe", "Playnite.DesktopApp.exe"] {
        let p = base.join(candidate);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

pub fn launch_or_focus_playnite(self_hwnd: isize) -> Result<String, String> {
    let apps = list_running_apps(self_hwnd, platform::last_external_hwnd());
    if let Some(running) = apps
        .iter()
        .find(|a| a.exe_name.to_ascii_lowercase().contains("playnite"))
    {
        focus_app_window(running.hwnd)?;
        return Ok("Focused Playnite".to_string());
    }

    let Some(exe) = find_playnite_exe() else {
        return Err("Playnite not found in %LOCALAPPDATA%\\Playnite".to_string());
    };
    std::process::Command::new(&exe)
        .spawn()
        .map_err(|e| format!("Failed to launch Playnite: {e}"))?;
    Ok("Launched Playnite Fullscreen".to_string())
}

// ============================================================================
// Native CoreAudio COM Device Listing & Default Switching
// ============================================================================
#[cfg(target_os = "windows")]
mod core_audio {
    use super::{
        compute_ducked_scalar, compute_game_chat_scalars, format_session_display_name,
        is_comms_audio_session, resolve_exe_name_for_pid, AppAudioSessionInfo, AudioDeviceInfo,
        RunningAppInfo,
    };
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::sync::Mutex;
    use windows_sys::core::{GUID, HRESULT};
    use windows_sys::Win32::Media::Audio::{
        eAll, eCapture, eCommunications, eConsole, eMultimedia, eRender, MMDeviceEnumerator,
        DEVICE_STATE_ACTIVE,
    };
    use windows_sys::Win32::System::Com::StructuredStorage::{PropVariantClear, PROPVARIANT};
    use windows_sys::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_APARTMENTTHREADED, STGM_READ,
    };

    static CORE_AUDIO_LOCK: Mutex<()> = Mutex::new(());
    static DUCKED_SESSIONS: Mutex<Option<HashMap<u32, f32>>> = Mutex::new(None);

    #[repr(C)]
    struct PropertyKey {
        fmtid: GUID,
        pid: u32,
    }

    const IID_IMMDEVICE_ENUMERATOR: GUID = GUID::from_u128(0xa95664d2_9614_4f35_a746_de8db63617e6);
    const IID_IMMENDPOINT: GUID = GUID::from_u128(0x1be09788_6894_4089_8586_9a2a6c265ac5);
    const IID_IAUDIO_ENDPOINT_VOLUME: GUID = GUID::from_u128(0x5cdf2c82_841e_4546_9722_0cf74078229a);
    const IID_IAUDIO_SESSION_MANAGER2: GUID = GUID::from_u128(0x77aa99a0_1bd6_484f_8bc7_2c654c9a9b6b);
    const IID_IAUDIO_SESSION_CONTROL2: GUID = GUID::from_u128(0xbfb7ff88_7239_4fc9_8fa2_07c950be9c6d);
    const IID_ISIMPLE_AUDIO_VOLUME: GUID = GUID::from_u128(0x87ce5498_68d6_44e5_9215_6da47ef883d8);
    const CLSID_POLICY_CONFIG: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
    const IID_POLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);
    const PKEY_DEVICE_FRIENDLY_NAME: PropertyKey = PropertyKey {
        fmtid: GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
        pid: 14,
    };

    #[repr(C)]
    struct ComObject {
        vtable: *const *const usize,
    }

    unsafe fn release_com(ptr: *mut c_void) {
        if ptr.is_null() {
            return;
        }
        let vt = (*(ptr as *const ComObject)).vtable;
        let release: unsafe extern "system" fn(*mut c_void) -> u32 =
            std::mem::transmute(*vt.add(2));
        let _ = release(ptr);
    }

    unsafe fn pwstr_to_string_and_free(pwstr: *mut u16) -> String {
        if pwstr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while *pwstr.add(len) != 0 {
            len += 1;
        }
        let s = String::from_utf16_lossy(std::slice::from_raw_parts(pwstr, len));
        CoTaskMemFree(pwstr.cast());
        s
    }

    unsafe fn device_get_id(device: *mut c_void) -> Option<String> {
        let vt = (*(device as *const ComObject)).vtable;
        let get_id: unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> HRESULT =
            std::mem::transmute(*vt.add(5));
        let mut pwstr: *mut u16 = std::ptr::null_mut();
        if get_id(device, &mut pwstr) >= 0 && !pwstr.is_null() {
            Some(pwstr_to_string_and_free(pwstr))
        } else {
            None
        }
    }

    unsafe fn query_default_endpoint_id(enumerator: *mut c_void, flow: i32) -> Option<String> {
        let vt = (*(enumerator as *const ComObject)).vtable;
        let get_default: unsafe extern "system" fn(
            *mut c_void,
            i32,
            i32,
            *mut *mut c_void,
        ) -> HRESULT = std::mem::transmute(*vt.add(4));
        let mut dev: *mut c_void = std::ptr::null_mut();
        if get_default(enumerator, flow, eConsole, &mut dev) >= 0 && !dev.is_null() {
            let id = device_get_id(dev);
            release_com(dev);
            id
        } else {
            None
        }
    }

    unsafe fn device_friendly_name(device: *mut c_void) -> Option<String> {
        let vt = (*(device as *const ComObject)).vtable;
        let open_store: unsafe extern "system" fn(
            *mut c_void,
            u32,
            *mut *mut c_void,
        ) -> HRESULT = std::mem::transmute(*vt.add(4));
        let mut store: *mut c_void = std::ptr::null_mut();
        if open_store(device, STGM_READ, &mut store) < 0 || store.is_null() {
            return None;
        }
        let svt = (*(store as *const ComObject)).vtable;
        let get_value: unsafe extern "system" fn(
            *mut c_void,
            *const PropertyKey,
            *mut PROPVARIANT,
        ) -> HRESULT = std::mem::transmute(*svt.add(5));

        let mut pv: PROPVARIANT = std::mem::zeroed();
        let hr = get_value(store, &PKEY_DEVICE_FRIENDLY_NAME, &mut pv);
        let mut result = None;
        if hr >= 0 && pv.Anonymous.Anonymous.vt == 31 {
            // VT_LPWSTR == 31
            let pwsz = pv.Anonymous.Anonymous.Anonymous.pwszVal;
            if !pwsz.is_null() {
                let mut len = 0usize;
                while *pwsz.add(len) != 0 {
                    len += 1;
                }
                result = Some(String::from_utf16_lossy(std::slice::from_raw_parts(
                    pwsz, len,
                )));
            }
        }
        let _ = PropVariantClear(&mut pv);
        release_com(store);
        result
    }

    unsafe fn device_is_capture(device: *mut c_void) -> bool {
        let vt = (*(device as *const ComObject)).vtable;
        let qi: unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT =
            std::mem::transmute(*vt.add(0));
        let mut endpoint: *mut c_void = std::ptr::null_mut();
        if qi(device, &IID_IMMENDPOINT, &mut endpoint) < 0 || endpoint.is_null() {
            return false;
        }
        let evt = (*(endpoint as *const ComObject)).vtable;
        let get_flow: unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT =
            std::mem::transmute(*evt.add(3));
        let mut flow: i32 = eRender;
        let _ = get_flow(endpoint, &mut flow);
        release_com(endpoint);
        flow == eCapture
    }

    pub fn list_devices() -> (Vec<AudioDeviceInfo>, Vec<AudioDeviceInfo>) {
        let _guard = CORE_AUDIO_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let mut outputs = Vec::new();
        let mut inputs = Vec::new();
        // SAFETY: Uses documented Win32 CoreAudio COM interfaces with balanced AddRef/Release and CoUninitialize.
        unsafe {
            let init_hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
            let need_uninit = init_hr >= 0;

            let mut enumerator: *mut c_void = std::ptr::null_mut();
            let hr = CoCreateInstance(
                &MMDeviceEnumerator,
                std::ptr::null_mut(),
                CLSCTX_ALL,
                &IID_IMMDEVICE_ENUMERATOR,
                &mut enumerator,
            );
            if hr >= 0 && !enumerator.is_null() {
                let def_out = query_default_endpoint_id(enumerator, eRender);
                let def_in = query_default_endpoint_id(enumerator, eCapture);

                let vt = (*(enumerator as *const ComObject)).vtable;
                let enum_endpoints: unsafe extern "system" fn(
                    *mut c_void,
                    i32,
                    u32,
                    *mut *mut c_void,
                ) -> HRESULT = std::mem::transmute(*vt.add(3));
                let mut collection: *mut c_void = std::ptr::null_mut();
                if enum_endpoints(enumerator, eAll, DEVICE_STATE_ACTIVE, &mut collection) >= 0
                    && !collection.is_null()
                {
                    let cvt = (*(collection as *const ComObject)).vtable;
                    let get_count: unsafe extern "system" fn(*mut c_void, *mut u32) -> HRESULT =
                        std::mem::transmute(*cvt.add(3));
                    let item_fn: unsafe extern "system" fn(
                        *mut c_void,
                        u32,
                        *mut *mut c_void,
                    ) -> HRESULT = std::mem::transmute(*cvt.add(4));

                    let mut count: u32 = 0;
                    if get_count(collection, &mut count) >= 0 {
                        for idx in 0..count {
                            let mut dev: *mut c_void = std::ptr::null_mut();
                            if item_fn(collection, idx, &mut dev) >= 0 && !dev.is_null() {
                                if let Some(id) = device_get_id(dev) {
                                    let is_input = device_is_capture(dev);
                                    let name = device_friendly_name(dev)
                                        .unwrap_or_else(|| "Audio Device".to_string());
                                    let is_default = if is_input {
                                        def_in.as_deref() == Some(id.as_str())
                                    } else {
                                        def_out.as_deref() == Some(id.as_str())
                                    };
                                    let info = AudioDeviceInfo {
                                        id,
                                        name,
                                        is_default,
                                        is_input,
                                    };
                                    if is_input {
                                        inputs.push(info);
                                    } else {
                                        outputs.push(info);
                                    }
                                }
                                release_com(dev);
                            }
                        }
                    }
                    release_com(collection);
                }
                release_com(enumerator);
            }

            if need_uninit {
                CoUninitialize();
            }
        }
        (outputs, inputs)
    }

    #[allow(dead_code)]
    pub fn default_endpoint_id(is_input: bool) -> Option<String> {
        let flow = if is_input { eCapture } else { eRender };
        // SAFETY: Initializes COM, queries IMMDeviceEnumerator::GetDefaultAudioEndpoint, and releases cleanly.
        unsafe {
            let init_hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
            let need_uninit = init_hr >= 0;
            let mut enumerator: *mut c_void = std::ptr::null_mut();
            let hr = CoCreateInstance(
                &MMDeviceEnumerator,
                std::ptr::null_mut(),
                CLSCTX_ALL,
                &IID_IMMDEVICE_ENUMERATOR,
                &mut enumerator,
            );
            let res = if hr >= 0 && !enumerator.is_null() {
                let id = query_default_endpoint_id(enumerator, flow);
                release_com(enumerator);
                id
            } else {
                None
            };
            if need_uninit {
                CoUninitialize();
            }
            res
        }
    }

    pub fn set_default(id: &str) -> Result<(), String> {
        let _guard = CORE_AUDIO_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let wide: Vec<u16> = id.encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: Standard Windows CPolicyConfigClient SetDefaultEndpoint COM slot 13 across Console/Multimedia/Communications.
        unsafe {
            let init_hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
            let need_uninit = init_hr >= 0;

            let mut policy: *mut c_void = std::ptr::null_mut();
            let hr = CoCreateInstance(
                &CLSID_POLICY_CONFIG,
                std::ptr::null_mut(),
                CLSCTX_ALL,
                &IID_POLICY_CONFIG,
                &mut policy,
            );
            let mut result = Err(format!("IPolicyConfig init failed: 0x{hr:08x}"));
            if hr >= 0 && !policy.is_null() {
                let vt = (*(policy as *const ComObject)).vtable;
                let set_default_endpoint: unsafe extern "system" fn(
                    *mut c_void,
                    *const u16,
                    i32,
                ) -> HRESULT = std::mem::transmute(*vt.add(13));
                let mut ok_any = false;
                for role in [eConsole, eMultimedia, eCommunications] {
                    if set_default_endpoint(policy, wide.as_ptr(), role) >= 0 {
                        ok_any = true;
                    }
                }
                release_com(policy);
                if ok_any {
                    result = Ok(());
                } else {
                    result = Err("SetDefaultEndpoint rejected endpoint ID".to_string());
                }
            }
            if need_uninit {
                CoUninitialize();
            }
            result
        }
    }

    unsafe fn with_default_endpoint_volume<T, F>(flow: i32, f: F) -> Result<T, String>
    where
        F: FnOnce(*mut c_void) -> Result<T, String>,
    {
        let _guard = CORE_AUDIO_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let init_hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
        let need_uninit = init_hr >= 0;

        let mut enumerator: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &MMDeviceEnumerator,
            std::ptr::null_mut(),
            CLSCTX_ALL,
            &IID_IMMDEVICE_ENUMERATOR,
            &mut enumerator,
        );
        let res = if hr >= 0 && !enumerator.is_null() {
            let enum_vt = (*(enumerator as *const ComObject)).vtable;
            let get_default: unsafe extern "system" fn(
                *mut c_void,
                i32,
                i32,
                *mut *mut c_void,
            ) -> HRESULT = std::mem::transmute(*enum_vt.add(4));
            let mut dev: *mut c_void = std::ptr::null_mut();
            let role = if flow == eCapture { eCommunications } else { eConsole };
            let out = if (get_default(enumerator, flow, role, &mut dev) >= 0 && !dev.is_null())
                || (get_default(enumerator, flow, eConsole, &mut dev) >= 0 && !dev.is_null())
            {
                let dev_vt = (*(dev as *const ComObject)).vtable;
                let activate: unsafe extern "system" fn(
                    *mut c_void,
                    *const GUID,
                    u32,
                    *mut c_void,
                    *mut *mut c_void,
                ) -> HRESULT = std::mem::transmute(*dev_vt.add(3));
                let mut ep_vol: *mut c_void = std::ptr::null_mut();
                let act_hr = activate(
                    dev,
                    &IID_IAUDIO_ENDPOINT_VOLUME,
                    CLSCTX_ALL,
                    std::ptr::null_mut(),
                    &mut ep_vol,
                );
                let inner = if act_hr >= 0 && !ep_vol.is_null() {
                    let r = f(ep_vol);
                    release_com(ep_vol);
                    r
                } else {
                    Err(format!("IAudioEndpointVolume activate failed: 0x{act_hr:08x}"))
                };
                release_com(dev);
                inner
            } else {
                Err("No default audio endpoint found".to_string())
            };
            release_com(enumerator);
            out
        } else {
            Err(format!("MMDeviceEnumerator init failed: 0x{hr:08x}"))
        };

        if need_uninit {
            CoUninitialize();
        }
        res
    }

    pub fn get_endpoint_audio(is_input: bool) -> (u32, bool) {
        let flow = if is_input { eCapture } else { eRender };
        // SAFETY: Valid COM call on activated IAudioEndpointVolume (GetMasterVolumeLevelScalar=9, GetMute=15).
        unsafe {
            with_default_endpoint_volume(flow, |ep| {
                let vt = (*(ep as *const ComObject)).vtable;
                let get_scalar: unsafe extern "system" fn(*mut c_void, *mut f32) -> HRESULT =
                    std::mem::transmute(*vt.add(9));
                let get_mute: unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT =
                    std::mem::transmute(*vt.add(15));
                let mut level: f32 = 1.0;
                let mut muted: i32 = 0;
                let _ = get_scalar(ep, &mut level);
                let _ = get_mute(ep, &mut muted);
                let pct = (level.clamp(0.0, 1.0) * 100.0).round() as u32;
                Ok((pct, muted != 0))
            })
            .unwrap_or((100, false))
        }
    }

    pub fn set_endpoint_volume(is_input: bool, percent: u32) -> Result<u32, String> {
        let flow = if is_input { eCapture } else { eRender };
        let clamped = percent.min(100);
        let scalar = (clamped as f32) / 100.0;
        // SAFETY: Valid COM call on activated IAudioEndpointVolume (SetMasterVolumeLevelScalar=7).
        unsafe {
            with_default_endpoint_volume(flow, |ep| {
                let vt = (*(ep as *const ComObject)).vtable;
                let set_scalar: unsafe extern "system" fn(
                    *mut c_void,
                    f32,
                    *const GUID,
                ) -> HRESULT = std::mem::transmute(*vt.add(7));
                let hr = set_scalar(ep, scalar, std::ptr::null());
                if hr >= 0 {
                    Ok(clamped)
                } else {
                    Err(format!("SetMasterVolumeLevelScalar failed: 0x{hr:08x}"))
                }
            })
        }
    }

    pub fn set_endpoint_mute(is_input: bool, muted: bool) -> Result<bool, String> {
        let flow = if is_input { eCapture } else { eRender };
        // SAFETY: Valid COM call on activated IAudioEndpointVolume (SetMute=14).
        unsafe {
            with_default_endpoint_volume(flow, |ep| {
                let vt = (*(ep as *const ComObject)).vtable;
                let set_mute: unsafe extern "system" fn(
                    *mut c_void,
                    i32,
                    *const GUID,
                ) -> HRESULT = std::mem::transmute(*vt.add(14));
                let hr = set_mute(ep, if muted { 1 } else { 0 }, std::ptr::null());
                if hr >= 0 {
                    Ok(muted)
                } else {
                    Err(format!("SetMute failed: 0x{hr:08x}"))
                }
            })
        }
    }

    unsafe fn with_render_session_enumerator<T, F>(f: F) -> Result<T, String>
    where
        F: FnOnce(*mut c_void) -> Result<T, String>,
    {
        let _guard = CORE_AUDIO_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let init_hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
        let need_uninit = init_hr >= 0;

        let mut enumerator: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &MMDeviceEnumerator,
            std::ptr::null_mut(),
            CLSCTX_ALL,
            &IID_IMMDEVICE_ENUMERATOR,
            &mut enumerator,
        );
        let res = if hr >= 0 && !enumerator.is_null() {
            let enum_vt = (*(enumerator as *const ComObject)).vtable;
            let get_default: unsafe extern "system" fn(
                *mut c_void,
                i32,
                i32,
                *mut *mut c_void,
            ) -> HRESULT = std::mem::transmute(*enum_vt.add(4));
            let mut dev: *mut c_void = std::ptr::null_mut();
            let out = if get_default(enumerator, eRender, eConsole, &mut dev) >= 0 && !dev.is_null()
            {
                let dev_vt = (*(dev as *const ComObject)).vtable;
                let activate: unsafe extern "system" fn(
                    *mut c_void,
                    *const GUID,
                    u32,
                    *mut c_void,
                    *mut *mut c_void,
                ) -> HRESULT = std::mem::transmute(*dev_vt.add(3));
                let mut mgr: *mut c_void = std::ptr::null_mut();
                let act_hr = activate(
                    dev,
                    &IID_IAUDIO_SESSION_MANAGER2,
                    CLSCTX_ALL,
                    std::ptr::null_mut(),
                    &mut mgr,
                );
                let inner = if act_hr >= 0 && !mgr.is_null() {
                    let mgr_vt = (*(mgr as *const ComObject)).vtable;
                    let get_session_enum: unsafe extern "system" fn(
                        *mut c_void,
                        *mut *mut c_void,
                    ) -> HRESULT = std::mem::transmute(*mgr_vt.add(5));
                    let mut session_enum: *mut c_void = std::ptr::null_mut();
                    let se_hr = get_session_enum(mgr, &mut session_enum);
                    let enum_res = if se_hr >= 0 && !session_enum.is_null() {
                        let r = f(session_enum);
                        release_com(session_enum);
                        r
                    } else {
                        Err(format!("GetSessionEnumerator failed: 0x{se_hr:08x}"))
                    };
                    release_com(mgr);
                    enum_res
                } else {
                    Err(format!("IAudioSessionManager2 activate failed: 0x{act_hr:08x}"))
                };
                release_com(dev);
                inner
            } else {
                Err("No default render audio endpoint found".to_string())
            };
            release_com(enumerator);
            out
        } else {
            Err(format!("MMDeviceEnumerator init failed: 0x{hr:08x}"))
        };

        if need_uninit {
            CoUninitialize();
        }
        res
    }

    unsafe fn for_each_audio_session<F>(session_enum: *mut c_void, mut f: F)
    where
        F: FnMut(u32, *mut c_void, *mut c_void),
    {
        let se_vt = (*(session_enum as *const ComObject)).vtable;
        let get_count: unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT =
            std::mem::transmute(*se_vt.add(3));
        let get_session: unsafe extern "system" fn(
            *mut c_void,
            i32,
            *mut *mut c_void,
        ) -> HRESULT = std::mem::transmute(*se_vt.add(4));

        let mut count: i32 = 0;
        if get_count(session_enum, &mut count) < 0 || count <= 0 {
            return;
        }

        for idx in 0..count {
            let mut ctrl: *mut c_void = std::ptr::null_mut();
            if get_session(session_enum, idx, &mut ctrl) < 0 || ctrl.is_null() {
                continue;
            }

            let ctrl_vt = (*(ctrl as *const ComObject)).vtable;
            let qi: unsafe extern "system" fn(
                *mut c_void,
                *const GUID,
                *mut *mut c_void,
            ) -> HRESULT = std::mem::transmute(*ctrl_vt.add(0));

            let mut ctrl2: *mut c_void = std::ptr::null_mut();
            let mut simple_vol: *mut c_void = std::ptr::null_mut();
            if qi(ctrl, &IID_IAUDIO_SESSION_CONTROL2, &mut ctrl2) >= 0
                && !ctrl2.is_null()
                && qi(ctrl, &IID_ISIMPLE_AUDIO_VOLUME, &mut simple_vol) >= 0
                && !simple_vol.is_null()
            {
                let c2_vt = (*(ctrl2 as *const ComObject)).vtable;
                let get_state: unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT =
                    std::mem::transmute(*c2_vt.add(3));
                let get_pid: unsafe extern "system" fn(*mut c_void, *mut u32) -> HRESULT =
                    std::mem::transmute(*c2_vt.add(14));
                let is_sys_sounds: unsafe extern "system" fn(*mut c_void) -> HRESULT =
                    std::mem::transmute(*c2_vt.add(15));

                let mut pid: u32 = 0;
                let mut state: i32 = 1;
                let _ = get_state(ctrl2, &mut state);
                // Skip AudioSessionStateExpired (2), pid == 0, and Windows System Sounds (S_OK == 0).
                if state != 2
                    && get_pid(ctrl2, &mut pid) >= 0
                    && pid != 0
                    && is_sys_sounds(ctrl2) != 0
                {
                    f(pid, ctrl2, simple_vol);
                }
            }

            release_com(simple_vol);
            release_com(ctrl2);
            release_com(ctrl);
        }
    }

    unsafe fn session_exe_and_display(pid: u32, ctrl2: *mut c_void) -> (String, String, String) {
        let c2_vt = (*(ctrl2 as *const ComObject)).vtable;
        let get_display_name: unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> HRESULT =
            std::mem::transmute(*c2_vt.add(4));
        let mut pwstr: *mut u16 = std::ptr::null_mut();
        let raw_display = if get_display_name(ctrl2, &mut pwstr) >= 0 {
            pwstr_to_string_and_free(pwstr)
        } else {
            String::new()
        };
        let exe_name = resolve_exe_name_for_pid(pid).unwrap_or_else(|| "app.exe".to_string());
        let display_name = format_session_display_name(&raw_display, &exe_name);
        (exe_name, display_name, raw_display)
    }

    pub fn list_app_audio_sessions(apps: &[RunningAppInfo]) -> Vec<AppAudioSessionInfo> {
        // SAFETY: Uses documented WASAPI IAudioSessionManager2/Control2/ISimpleAudioVolume COM slots under CORE_AUDIO_LOCK.
        unsafe {
            with_render_session_enumerator(|session_enum| {
                let mut sessions: Vec<AppAudioSessionInfo> = Vec::new();
                let mut by_pid: HashMap<u32, usize> = HashMap::new();

                for_each_audio_session(session_enum, |pid, ctrl2, simple_vol| {
                    let (exe_name, display_name, raw_display) =
                        session_exe_and_display(pid, ctrl2);

                    let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                    let get_vol: unsafe extern "system" fn(*mut c_void, *mut f32) -> HRESULT =
                        std::mem::transmute(*sv_vt.add(4));
                    let get_mute: unsafe extern "system" fn(*mut c_void, *mut i32) -> HRESULT =
                        std::mem::transmute(*sv_vt.add(6));

                    let mut level: f32 = 1.0;
                    let mut muted_raw: i32 = 0;
                    let _ = get_vol(simple_vol, &mut level);
                    let _ = get_mute(simple_vol, &mut muted_raw);
                    let volume = (level.clamp(0.0, 1.0) * 100.0).round() as u32;
                    let muted = muted_raw != 0;

                    let exe_name = exe_name;
                    let is_comms = is_comms_audio_session(&exe_name, &display_name);
                    let is_game = apps.iter().any(|a| a.pid == pid && a.is_game);

                    if let Some(&idx) = by_pid.get(&pid) {
                        let existing = &mut sessions[idx];
                        existing.volume = existing.volume.max(volume);
                        existing.muted = existing.muted && muted;
                        existing.is_comms |= is_comms;
                        existing.is_game |= is_game;
                        if !raw_display.trim().is_empty() && !raw_display.trim().starts_with('@') {
                            existing.display_name = display_name;
                        }
                    } else {
                        by_pid.insert(pid, sessions.len());
                        sessions.push(AppAudioSessionInfo {
                            pid,
                            exe_name,
                            display_name,
                            volume,
                            muted,
                            is_comms,
                            is_game,
                        });
                    }
                });

                sessions.sort_by(|a, b| {
                    b.is_comms
                        .cmp(&a.is_comms)
                        .then_with(|| b.is_game.cmp(&a.is_game))
                        .then_with(|| {
                            a.display_name
                                .to_ascii_lowercase()
                                .cmp(&b.display_name.to_ascii_lowercase())
                        })
                });
                Ok(sessions)
            })
            .unwrap_or_default()
        }
    }

    pub fn set_app_session_volume(pid: u32, percent: u32) -> Result<u32, String> {
        let clamped = percent.min(100);
        let scalar = (clamped as f32) / 100.0;
        // SAFETY: Valid COM call on ISimpleAudioVolume::SetMasterVolume (slot 3).
        unsafe {
            with_render_session_enumerator(|session_enum| {
                let mut matched = false;
                let mut last_hr: HRESULT = 0;
                for_each_audio_session(session_enum, |sess_pid, _ctrl2, simple_vol| {
                    if sess_pid == pid {
                        let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                        let set_vol: unsafe extern "system" fn(
                            *mut c_void,
                            f32,
                            *const GUID,
                        ) -> HRESULT = std::mem::transmute(*sv_vt.add(3));
                        let hr = set_vol(simple_vol, scalar, std::ptr::null());
                        if hr >= 0 {
                            matched = true;
                        } else {
                            last_hr = hr;
                        }
                    }
                });
                if matched {
                    Ok(clamped)
                } else if last_hr < 0 {
                    Err(format!("SetMasterVolume failed for PID {pid}: 0x{last_hr:08x}"))
                } else {
                    Err(format!("No active audio session found for PID {pid}"))
                }
            })
        }
    }

    pub fn set_app_session_mute(pid: u32, muted: bool) -> Result<bool, String> {
        // SAFETY: Valid COM call on ISimpleAudioVolume::SetMute (slot 5).
        unsafe {
            with_render_session_enumerator(|session_enum| {
                let mut matched = false;
                let mut last_hr: HRESULT = 0;
                for_each_audio_session(session_enum, |sess_pid, _ctrl2, simple_vol| {
                    if sess_pid == pid {
                        let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                        let set_mute: unsafe extern "system" fn(
                            *mut c_void,
                            i32,
                            *const GUID,
                        ) -> HRESULT = std::mem::transmute(*sv_vt.add(5));
                        let hr = set_mute(
                            simple_vol,
                            if muted { 1 } else { 0 },
                            std::ptr::null(),
                        );
                        if hr >= 0 {
                            matched = true;
                        } else {
                            last_hr = hr;
                        }
                    }
                });
                if matched {
                    Ok(muted)
                } else if last_hr < 0 {
                    Err(format!("SetMute failed for PID {pid}: 0x{last_hr:08x}"))
                } else {
                    Err(format!("No active audio session found for PID {pid}"))
                }
            })
        }
    }

    pub fn set_game_chat_balance(balance: i32) -> Result<(), String> {
        let (game_scalar, comms_scalar) = compute_game_chat_scalars(balance);
        // SAFETY: Iterates WASAPI render sessions and updates ISimpleAudioVolume::SetMasterVolume (slot 3).
        unsafe {
            with_render_session_enumerator(|session_enum| {
                for_each_audio_session(session_enum, |pid, ctrl2, simple_vol| {
                    let (exe_name, display_name, _raw) = session_exe_and_display(pid, ctrl2);
                    let target_scalar = if is_comms_audio_session(&exe_name, &display_name) {
                        comms_scalar
                    } else {
                        game_scalar
                    };

                    let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                    let set_vol: unsafe extern "system" fn(
                        *mut c_void,
                        f32,
                        *const GUID,
                    ) -> HRESULT = std::mem::transmute(*sv_vt.add(3));
                    let _ = set_vol(simple_vol, target_scalar, std::ptr::null());
                });
                Ok(())
            })
        }
    }

    pub fn set_voice_ducking_active(active: bool) -> Result<(), String> {
        // SAFETY: Snapshots or restores non-comms ISimpleAudioVolume scalars under CORE_AUDIO_LOCK + DUCKED_SESSIONS.
        unsafe {
            with_render_session_enumerator(|session_enum| {
                let mut ducked_guard = DUCKED_SESSIONS.lock().unwrap_or_else(|p| p.into_inner());
                if active {
                    if ducked_guard.is_some() {
                        return Ok(());
                    }
                    let mut snapshot: HashMap<u32, f32> = HashMap::new();
                    for_each_audio_session(session_enum, |pid, ctrl2, simple_vol| {
                        let (exe_name, display_name, _raw) = session_exe_and_display(pid, ctrl2);
                        if is_comms_audio_session(&exe_name, &display_name) {
                            return;
                        }
                        let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                        let get_vol: unsafe extern "system" fn(*mut c_void, *mut f32) -> HRESULT =
                            std::mem::transmute(*sv_vt.add(4));
                        let set_vol: unsafe extern "system" fn(
                            *mut c_void,
                            f32,
                            *const GUID,
                        ) -> HRESULT = std::mem::transmute(*sv_vt.add(3));
                        let mut level: f32 = 1.0;
                        if get_vol(simple_vol, &mut level) >= 0 {
                            let clamped = level.clamp(0.0, 1.0);
                            snapshot
                                .entry(pid)
                                .and_modify(|prev| *prev = prev.max(clamped))
                                .or_insert(clamped);
                            let _ = set_vol(
                                simple_vol,
                                compute_ducked_scalar(clamped),
                                std::ptr::null(),
                            );
                        }
                    });
                    *ducked_guard = Some(snapshot);
                    Ok(())
                } else {
                    let Some(snapshot) = ducked_guard.take() else {
                        return Ok(());
                    };
                    for_each_audio_session(session_enum, |pid, _ctrl2, simple_vol| {
                        if let Some(&saved_level) = snapshot.get(&pid) {
                            let sv_vt = (*(simple_vol as *const ComObject)).vtable;
                            let set_vol: unsafe extern "system" fn(
                                *mut c_void,
                                f32,
                                *const GUID,
                            ) -> HRESULT = std::mem::transmute(*sv_vt.add(3));
                            let _ = set_vol(
                                simple_vol,
                                saved_level.clamp(0.0, 1.0),
                                std::ptr::null(),
                            );
                        }
                    });
                    Ok(())
                }
            })
        }
    }
}

pub fn compute_ducked_scalar(current: f32) -> f32 {
    (current.clamp(0.0, 1.0) * 0.72).clamp(0.0, 1.0)
}

pub fn set_voice_ducking_active(active: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_voice_ducking_active(active)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = active;
        Ok(())
    }
}

pub fn format_session_display_name(raw_display_name: &str, exe_name: &str) -> String {
    let trimmed = raw_display_name.trim();
    if !trimmed.is_empty() && !trimmed.starts_with('@') {
        return trimmed.to_string();
    }
    let stem = std::path::Path::new(exe_name)
        .file_stem()
        .map(|s| s.to_string_lossy().trim().to_string())
        .unwrap_or_default();
    if stem.is_empty() {
        exe_name.trim().to_string()
    } else {
        stem
    }
}

pub fn is_comms_audio_session(exe_name: &str, display_name: &str) -> bool {
    let lower_exe = exe_name.trim().to_ascii_lowercase();
    let lower_disp = display_name.trim().to_ascii_lowercase();
    if lower_exe.contains("discord")
        || lower_exe.contains("teamspeak")
        || lower_exe.contains("ts3client")
        || lower_exe.contains("ts5client")
        || lower_exe.contains("ts6client")
        || lower_exe.contains("mumble")
        || lower_exe.contains("zoom")
        || lower_exe.contains("skype")
        || lower_exe.contains("guilded")
        || lower_exe.contains("ventrilo")
        || lower_exe.contains("webex")
        || lower_exe.contains("slack")
        || matches!(lower_exe.as_str(), "teams.exe" | "ms-teams.exe")
    {
        return true;
    }
    lower_exe.contains("steamwebhelper")
        && (lower_disp.contains("voice") || lower_disp.contains("chat"))
}

pub fn compute_game_chat_scalars(balance: i32) -> (f32, f32) {
    let clamped = balance.clamp(-100, 100);
    if clamped <= 0 {
        let comms = ((100 + clamped) as f32) / 100.0;
        (1.0, comms)
    } else {
        let game = ((100 - clamped) as f32) / 100.0;
        (game, 1.0)
    }
}

pub fn list_app_audio_sessions(apps: &[RunningAppInfo]) -> Vec<AppAudioSessionInfo> {
    #[cfg(target_os = "windows")]
    {
        core_audio::list_app_audio_sessions(apps)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = apps;
        Vec::new()
    }
}

pub fn set_app_session_volume(pid: u32, percent: u32) -> Result<u32, String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_app_session_volume(pid, percent)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pid;
        Ok(percent.min(100))
    }
}

pub fn set_app_session_mute(pid: u32, muted: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_app_session_mute(pid, muted)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pid;
        Ok(muted)
    }
}

pub fn set_game_chat_balance(balance: i32) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_game_chat_balance(balance)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = balance;
        Ok(())
    }
}

#[cfg(target_os = "windows")]
pub fn list_audio_devices() -> (Vec<AudioDeviceInfo>, Vec<AudioDeviceInfo>) {
    core_audio::list_devices()
}

#[cfg(not(target_os = "windows"))]
pub fn list_audio_devices() -> (Vec<AudioDeviceInfo>, Vec<AudioDeviceInfo>) {
    (Vec::new(), Vec::new())
}

pub fn get_endpoint_audio_state(is_input: bool) -> (u32, bool) {
    #[cfg(target_os = "windows")]
    {
        core_audio::get_endpoint_audio(is_input)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = is_input;
        (100, false)
    }
}

pub fn set_endpoint_volume(is_input: bool, percent: u32) -> Result<u32, String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_endpoint_volume(is_input, percent)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = is_input;
        Ok(percent.min(100))
    }
}

pub fn set_endpoint_mute(is_input: bool, muted: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_endpoint_mute(is_input, muted)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = is_input;
        Ok(muted)
    }
}

pub fn set_default_audio_device(id: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        core_audio::set_default(id)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = id;
        Ok(())
    }
}

/// Returns true if an audio endpoint friendly name matches a controller headset/speaker jack.
#[allow(dead_code)]
pub fn is_controller_audio_name(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    if lower.is_empty() {
        return false;
    }
    [
        "wireless controller",
        "dualsense",
        "dualshock",
        "xbox controller",
        "xbox wireless",
        "controller (",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}

fn find_active_device<'a>(devices: &'a [AudioDeviceInfo], id: &str) -> Option<&'a AudioDeviceInfo> {
    devices.iter().find(|d| d.id == id)
}

#[allow(dead_code)]
pub fn restore_preferred_audio(
    preferred_out_id: Option<&str>,
    preferred_in_id: Option<&str>,
) -> Option<String> {
    let (outputs, inputs) = list_audio_devices();
    let mut restored = Vec::new();

    if let Some(pin) = preferred_out_id.map(str::trim).filter(|s| !s.is_empty()) {
        let current_out = outputs.iter().find(|d| d.is_default).map(|d| d.id.as_str());
        if current_out != Some(pin) {
            if let Some(target) = find_active_device(&outputs, pin) {
                if set_default_audio_device(pin).is_ok() {
                    restored.push(format!("output -> {}", target.name));
                }
            }
        }
    }

    if let Some(pin) = preferred_in_id.map(str::trim).filter(|s| !s.is_empty()) {
        let current_in = inputs.iter().find(|d| d.is_default).map(|d| d.id.as_str());
        if current_in != Some(pin) {
            if let Some(target) = find_active_device(&inputs, pin) {
                if set_default_audio_device(pin).is_ok() {
                    restored.push(format!("input -> {}", target.name));
                }
            }
        }
    }

    if restored.is_empty() {
        None
    } else {
        Some(format!("Restored audio ({})", restored.join(", ")))
    }
}

#[allow(dead_code)]
pub fn check_and_restore_audio_hijack(
    preferred_out_id: Option<&str>,
    preferred_in_id: Option<&str>,
    guard_enabled: bool,
) -> Option<String> {
    if !guard_enabled {
        return None;
    }

    let (outputs, inputs) = list_audio_devices();
    let mut restored = Vec::new();

    let mut guard_flow = |pinned_opt: Option<&str>, devices: &[AudioDeviceInfo], label: &str| {
        let Some(pin) = pinned_opt.map(str::trim).filter(|s| !s.is_empty()) else {
            return;
        };
        let Some(current) = devices.iter().find(|d| d.is_default) else {
            return;
        };
        if current.id == pin || !is_controller_audio_name(&current.name) {
            return;
        }
        if let Some(target) = find_active_device(devices, pin) {
            if set_default_audio_device(pin).is_ok() {
                restored.push(format!(
                    "{label}: {} (blocked {})",
                    target.name, current.name
                ));
            }
        }
    };

    guard_flow(preferred_out_id, &outputs, "Output");
    guard_flow(preferred_in_id, &inputs, "Input");

    if restored.is_empty() {
        None
    } else {
        Some(format!("Audio hijack prevented — {}", restored.join("; ")))
    }
}

// ============================================================================
// Bluetooth Radio + Device Listing & Disconnect / Toggle
// ============================================================================
#[cfg(target_os = "windows")]
pub fn list_bluetooth_state() -> (bool, bool, Vec<BluetoothDeviceInfo>) {
    use windows_sys::Win32::Devices::Bluetooth::{
        BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindFirstRadio,
        BluetoothFindNextDevice, BluetoothFindRadioClose, BLUETOOTH_DEVICE_INFO,
        BLUETOOTH_DEVICE_SEARCH_PARAMS, BLUETOOTH_FIND_RADIO_PARAMS,
    };
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};

    // SAFETY: Standard Win32 BluetoothAPIs radio + paired device enumeration.
    unsafe {
        let frp = BLUETOOTH_FIND_RADIO_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32,
        };
        let mut hradio: HANDLE = std::ptr::null_mut();
        let hfind_radio = BluetoothFindFirstRadio(&frp, &mut hradio);
        let radio_on = !hfind_radio.is_null() && !hradio.is_null();
        if !hfind_radio.is_null() {
            BluetoothFindRadioClose(hfind_radio);
        }

        let mut devices = Vec::new();
        let search = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
            fReturnAuthenticated: 1,
            fReturnRemembered: 1,
            fReturnUnknown: 0,
            fReturnConnected: 1,
            fIssueInquiry: 0,
            cTimeoutMultiplier: 0,
            hRadio: hradio,
        };
        let mut info: BLUETOOTH_DEVICE_INFO = std::mem::zeroed();
        info.dwSize = std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32;

        let hfind = BluetoothFindFirstDevice(&search, &mut info);
        if !hfind.is_null() {
            loop {
                let len = info
                    .szName
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(info.szName.len());
                let name = String::from_utf16_lossy(&info.szName[..len]).trim().to_string();
                let addr = info.Address.Anonymous.ullLong;
                let lower = name.to_ascii_lowercase();
                let major_class = (info.ulClassofDevice >> 8) & 0x1f;
                let category = if major_class == 5
                    || lower.contains("dualsense")
                    || lower.contains("controller")
                    || lower.contains("xbox")
                {
                    "Controller".to_string()
                } else if major_class == 4
                    || lower.contains("headset")
                    || lower.contains("airpods")
                    || lower.contains("buds")
                    || lower.contains("speaker")
                {
                    "Audio".to_string()
                } else {
                    "Device".to_string()
                };

                if !name.is_empty() && addr != 0 {
                    devices.push(BluetoothDeviceInfo {
                        id: format!("{addr:012X}"),
                        name,
                        connected: info.fConnected != 0,
                        category,
                    });
                }

                if BluetoothFindNextDevice(hfind, &mut info) == 0 {
                    break;
                }
            }
            BluetoothFindDeviceClose(hfind);
        }
        if !hradio.is_null() {
            CloseHandle(hradio);
        }

        devices.sort_by(|a, b| {
            b.connected
                .cmp(&a.connected)
                .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
        });
        (true, radio_on, devices)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn list_bluetooth_state() -> (bool, bool, Vec<BluetoothDeviceInfo>) {
    (false, false, Vec::new())
}

#[cfg(target_os = "windows")]
pub fn set_bluetooth_enabled(enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let target_state = if enabled { "On" } else { "Off" };
    let ps = format!(
        "$ErrorActionPreference='Stop'; \
         Add-Type -AssemblyName System.Runtime.WindowsRuntime; \
         $null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]; \
         $asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }})[0]; \
         $op=[Windows.Devices.Radios.Radio]::GetRadiosAsync(); \
         $radios=$asTask.MakeGenericMethod([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]).Invoke($null,@($op)).GetAwaiter().GetResult(); \
         $bt=$radios | Where-Object {{ $_.Kind -eq 'Bluetooth' }} | Select-Object -First 1; \
         if(-not $bt){{ throw 'No Bluetooth radio found' }}; \
         $req=$asTask.MakeGenericMethod([Windows.Devices.Radios.RadioAccessStatus]).Invoke($null,@([Windows.Devices.Radios.Radio]::RequestAccessAsync())).GetAwaiter().GetResult(); \
         $setOp=$bt.SetStateAsync([Windows.Devices.Radios.RadioState]::'{target_state}'); \
         $null=$asTask.MakeGenericMethod([Windows.Devices.Radios.RadioAccessStatus]).Invoke($null,@($setOp)).GetAwaiter().GetResult();"
    );
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Failed to toggle Bluetooth radio".to_string()
        } else {
            err
        });
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn set_bluetooth_enabled(_enabled: bool) -> Result<(), String> {
    Err("Not supported".to_string())
}

#[cfg(target_os = "windows")]
pub fn disconnect_bluetooth_address(addr_hex: &str) -> Result<(), String> {
    use windows_sys::Win32::Devices::Bluetooth::{
        BluetoothFindFirstRadio, BluetoothFindRadioClose, BLUETOOTH_FIND_RADIO_PARAMS,
    };
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::IO::DeviceIoControl;

    // IOCTL_BTH_DISCONNECT_DEVICE = CTL_CODE(0x41, 0x003, METHOD_BUFFERED, FILE_ANY_ACCESS)
    const IOCTL_BTH_DISCONNECT_DEVICE: u32 = 0x0041_000C;

    let addr = u64::from_str_radix(addr_hex.trim(), 16)
        .map_err(|_| "Invalid Bluetooth address".to_string())?;
    if addr == 0 {
        return Err("Invalid Bluetooth address".to_string());
    }

    // SAFETY: Standard Win32 Bluetooth radio handle + IOCTL_BTH_DISCONNECT_DEVICE with 8-byte BTH_ADDR.
    unsafe {
        let frp = BLUETOOTH_FIND_RADIO_PARAMS {
            dwSize: std::mem::size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32,
        };
        let mut hradio: HANDLE = std::ptr::null_mut();
        let hfind = BluetoothFindFirstRadio(&frp, &mut hradio);
        if !hfind.is_null() {
            BluetoothFindRadioClose(hfind);
        }
        if hradio.is_null() {
            return Err("Bluetooth radio is unavailable".to_string());
        }
        let mut bytes_returned: u32 = 0;
        let ok = DeviceIoControl(
            hradio,
            IOCTL_BTH_DISCONNECT_DEVICE,
            (&addr as *const u64).cast(),
            std::mem::size_of::<u64>() as u32,
            std::ptr::null_mut(),
            0,
            &mut bytes_returned,
            std::ptr::null_mut(),
        ) != 0;
        CloseHandle(hradio);
        if ok {
            Ok(())
        } else {
            Err("Windows declined Bluetooth disconnect for this device".to_string())
        }
    }
}

pub fn toggle_bluetooth_device(id: &str, connect: bool) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        if !connect {
            disconnect_bluetooth_address(id)?;
            return Ok("Disconnected Bluetooth device".to_string());
        }
        // Windows enables paired audio/HID reconnection via BluetoothSetServiceState when in range
        use windows_sys::core::GUID;
        use windows_sys::Win32::Devices::Bluetooth::{
            BluetoothFindDeviceClose, BluetoothFindFirstDevice, BluetoothFindFirstRadio,
            BluetoothFindNextDevice, BluetoothFindRadioClose, BluetoothSetServiceState,
            BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS, BLUETOOTH_FIND_RADIO_PARAMS,
        };
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};

        let target_addr = u64::from_str_radix(id.trim(), 16)
            .map_err(|_| "Invalid Bluetooth address".to_string())?;
        // HumanInterfaceDeviceServiceClass, AudioSink, Handsfree
        let hid_guid = GUID::from_u128(0x00001124_0000_1000_8000_00805f9b34fb);
        let a2dp_guid = GUID::from_u128(0x0000110b_0000_1000_8000_00805f9b34fb);
        let hfp_guid = GUID::from_u128(0x0000111e_0000_1000_8000_00805f9b34fb);

        unsafe {
            let frp = BLUETOOTH_FIND_RADIO_PARAMS {
                dwSize: std::mem::size_of::<BLUETOOTH_FIND_RADIO_PARAMS>() as u32,
            };
            let mut hradio: HANDLE = std::ptr::null_mut();
            let hfind_r = BluetoothFindFirstRadio(&frp, &mut hradio);
            if !hfind_r.is_null() {
                BluetoothFindRadioClose(hfind_r);
            }
            let search = BLUETOOTH_DEVICE_SEARCH_PARAMS {
                dwSize: std::mem::size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32,
                fReturnAuthenticated: 1,
                fReturnRemembered: 1,
                fReturnUnknown: 0,
                fReturnConnected: 1,
                fIssueInquiry: 0,
                cTimeoutMultiplier: 0,
                hRadio: hradio,
            };
            let mut info: BLUETOOTH_DEVICE_INFO = std::mem::zeroed();
            info.dwSize = std::mem::size_of::<BLUETOOTH_DEVICE_INFO>() as u32;
            let hfind = BluetoothFindFirstDevice(&search, &mut info);
            let mut matched = None;
            if !hfind.is_null() {
                loop {
                    if info.Address.Anonymous.ullLong == target_addr {
                        matched = Some(info);
                        break;
                    }
                    if BluetoothFindNextDevice(hfind, &mut info) == 0 {
                        break;
                    }
                }
                BluetoothFindDeviceClose(hfind);
            }
            if let Some(dev) = matched {
                let mut ok = false;
                for svc in [hid_guid, a2dp_guid, hfp_guid] {
                    if BluetoothSetServiceState(hradio, &dev, &svc, 1) == 0 {
                        ok = true;
                    }
                }
                if !hradio.is_null() {
                    CloseHandle(hradio);
                }
                if ok {
                    Ok("Requested Bluetooth reconnect".to_string())
                } else {
                    Err("Device must be awake / in pairing range to reconnect".to_string())
                }
            } else {
                if !hradio.is_null() {
                    CloseHandle(hradio);
                }
                Err("Bluetooth device not found".to_string())
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (id, connect);
        Ok(String::new())
    }
}

pub fn disconnect_controllers() -> Result<usize, String> {
    #[cfg(target_os = "windows")]
    {
        let (_, _, devices) = list_bluetooth_state();
        let mut count = 0usize;
        for dev in devices {
            if dev.connected
                && dev.category == "Controller"
                && disconnect_bluetooth_address(&dev.id).is_ok()
            {
                count += 1;
            }
        }
        Ok(count)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(0)
    }
}

// ============================================================================
// Wi-Fi & Ethernet Status + Toggle / Connect
// ============================================================================
pub fn parse_network_outputs(
    iface_out: &str,
    wlan_iface_out: &str,
    wlan_networks_out: &str,
    wlan_profiles_out: &str,
) -> (bool, Option<String>, Vec<WifiNetworkInfo>, bool) {
    let mut ethernet_connected = false;
    for line in iface_out.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.contains("connected") && !lower.contains("disconnected") && lower.contains("ethernet")
        {
            ethernet_connected = true;
            break;
        }
    }

    let mut wifi_enabled = true;
    let mut wifi_connected_ssid: Option<String> = None;
    for line in wlan_iface_out.lines() {
        let trimmed = line.trim();
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim();
            if key == "software off"
                || (key.contains("radio status") && val.eq_ignore_ascii_case("software off"))
                || trimmed.eq_ignore_ascii_case("Software Off")
            {
                wifi_enabled = false;
            } else if key == "ssid" && !val.is_empty() {
                wifi_connected_ssid = Some(val.to_string());
            }
        } else if trimmed.eq_ignore_ascii_case("Software Off") {
            wifi_enabled = false;
        }
    }
    if wlan_iface_out.to_ascii_lowercase().contains("powered down")
        || wlan_iface_out.to_ascii_lowercase().contains("no wireless interface")
    {
        wifi_enabled = false;
    }

    let mut networks: Vec<WifiNetworkInfo> = Vec::new();
    let mut current_ssid: Option<String> = None;
    let mut best_signal: Option<u32> = None;

    let flush_current = |networks: &mut Vec<WifiNetworkInfo>,
                         ssid_opt: &mut Option<String>,
                         sig_opt: &mut Option<u32>,
                         connected_ssid: &Option<String>| {
        if let Some(ssid) = ssid_opt.take() {
            let sig = sig_opt.take().unwrap_or(0);
            let is_conn = connected_ssid.as_deref() == Some(ssid.as_str());
            if let Some(existing) = networks.iter_mut().find(|n| n.ssid == ssid) {
                let prev = existing.signal.trim_end_matches('%').parse::<u32>().unwrap_or(0);
                if sig > prev {
                    existing.signal = format!("{sig}%");
                }
            } else {
                networks.push(WifiNetworkInfo {
                    ssid,
                    signal: if sig > 0 { format!("{sig}%") } else { "Saved".to_string() },
                    connected: is_conn,
                });
            }
        } else {
            *sig_opt = None;
        }
    };

    for line in wlan_networks_out.lines() {
        let trimmed = line.trim();
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim();
            let val = v.trim();
            if key.starts_with("SSID ") && !key.starts_with("BSSID") {
                flush_current(&mut networks, &mut current_ssid, &mut best_signal, &wifi_connected_ssid);
                if !val.is_empty() {
                    current_ssid = Some(val.to_string());
                }
            } else if key.eq_ignore_ascii_case("Signal") {
                if let Ok(pct) = val.trim_end_matches('%').trim().parse::<u32>() {
                    best_signal = Some(best_signal.map_or(pct, |prev| prev.max(pct)));
                }
            }
        }
    }
    flush_current(&mut networks, &mut current_ssid, &mut best_signal, &wifi_connected_ssid);

    for line in wlan_profiles_out.lines() {
        if let Some((k, v)) = line.trim().split_once(':') {
            if k.trim().eq_ignore_ascii_case("All User Profile") {
                let ssid = v.trim();
                if !ssid.is_empty() && !networks.iter().any(|n| n.ssid == ssid) {
                    let is_conn = wifi_connected_ssid.as_deref() == Some(ssid);
                    networks.push(WifiNetworkInfo {
                        ssid: ssid.to_string(),
                        signal: "Saved".to_string(),
                        connected: is_conn,
                    });
                }
            }
        }
    }

    networks.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then_with(|| a.ssid.to_ascii_lowercase().cmp(&b.ssid.to_ascii_lowercase()))
    });

    (wifi_enabled, wifi_connected_ssid, networks, ethernet_connected)
}

#[cfg(target_os = "windows")]
mod wlan_native {
    use super::dyn_lib::{resolve_symbol, FreeLibrary, LoadLibraryW};
    use super::WifiNetworkInfo;
    use std::ffi::c_void;
    use std::sync::OnceLock;
    use windows_sys::core::GUID;

    const ERROR_SUCCESS: u32 = 0;
    const ERROR_BUFFER_OVERFLOW: u32 = 111;
    const WLAN_CLIENT_VERSION_VISTA: u32 = 2;
    const WLAN_MAX_NAME_LENGTH: usize = 256;
    const DOT11_SSID_MAX_LENGTH: usize = 32;
    const WLAN_INTF_OPCODE_RADIO_STATE: u32 = 4;
    const WLAN_INTF_OPCODE_CURRENT_CONNECTION: u32 = 7;
    const WLAN_INTERFACE_STATE_CONNECTED: u32 = 1;
    const DOT11_RADIO_STATE_ON: u32 = 1;
    const WLAN_AVAILABLE_NETWORK_CONNECTED: u32 = 0x0000_0001;
    const WLAN_AVAILABLE_NETWORK_HAS_PROFILE: u32 = 0x0000_0002;
    const IF_TYPE_ETHERNET_CSMACD: u32 = 6;
    const IF_OPER_STATUS_UP: i32 = 1;
    const GAA_FLAG_SKIP_ALL_ADDRS: u32 = 0x000F;

    #[repr(C)]
    struct Dot11Ssid {
        u_ssid_length: u32,
        uc_ssid: [u8; DOT11_SSID_MAX_LENGTH],
    }

    #[repr(C)]
    struct WlanInterfaceInfo {
        interface_guid: GUID,
        str_interface_description: [u16; WLAN_MAX_NAME_LENGTH],
        is_state: u32,
    }

    #[repr(C)]
    struct WlanInterfaceInfoList {
        dw_number_of_items: u32,
        dw_index: u32,
        interface_info: [WlanInterfaceInfo; 1],
    }

    #[repr(C)]
    struct WlanAssociationAttributes {
        dot11_ssid: Dot11Ssid,
        dot11_bss_type: u32,
        dot11_bssid: [u8; 6],
        dot11_phy_type: u32,
        u_dot11_phy_index: u32,
        wlan_signal_quality: u32,
        ul_rx_rate: u32,
        ul_tx_rate: u32,
    }

    #[repr(C)]
    struct WlanSecurityAttributes {
        b_security_enabled: i32,
        b_one_x_enabled: i32,
        dot11_auth_algorithm: u32,
        dot11_cipher_algorithm: u32,
    }

    #[repr(C)]
    struct WlanConnectionAttributes {
        is_state: u32,
        wlan_connection_mode: u32,
        str_profile_name: [u16; WLAN_MAX_NAME_LENGTH],
        wlan_association_attributes: WlanAssociationAttributes,
        wlan_security_attributes: WlanSecurityAttributes,
    }

    #[repr(C)]
    struct WlanPhyRadioState {
        dw_phy_index: u32,
        dot11_software_radio_state: u32,
        dot11_hardware_radio_state: u32,
    }

    #[repr(C)]
    struct WlanRadioState {
        dw_number_of_phys: u32,
        phy_radio_state: [WlanPhyRadioState; 64],
    }

    #[repr(C)]
    struct WlanAvailableNetwork {
        str_profile_name: [u16; WLAN_MAX_NAME_LENGTH],
        dot11_ssid: Dot11Ssid,
        dot11_bss_type: u32,
        u_number_of_bssids: u32,
        b_network_connectable: i32,
        wlan_not_connectable_reason: u32,
        u_number_of_phy_types: u32,
        dot11_phy_types: [u32; 8],
        b_more_phy_types: i32,
        wlan_signal_quality: u32,
        b_security_enabled: i32,
        dot11_default_auth_algorithm: u32,
        dot11_default_cipher_algorithm: u32,
        dw_flags: u32,
        dw_reserved: u32,
    }

    #[repr(C)]
    struct WlanAvailableNetworkList {
        dw_number_of_items: u32,
        dw_index: u32,
        network: [WlanAvailableNetwork; 1],
    }

    #[repr(C)]
    struct IpAdapterAddressesHead {
        length: u32,
        if_index: u32,
        next: *mut IpAdapterAddressesHead,
        adapter_name: *mut u8,
        first_unicast_address: *mut c_void,
        first_anycast_address: *mut c_void,
        first_multicast_address: *mut c_void,
        first_dns_server_address: *mut c_void,
        dns_suffix: *mut u16,
        description: *mut u16,
        friendly_name: *mut u16,
        physical_address: [u8; 8],
        physical_address_length: u32,
        flags: u32,
        mtu: u32,
        if_type: u32,
        oper_status: i32,
    }

    type WlanOpenHandleFn =
        unsafe extern "system" fn(u32, *mut c_void, *mut u32, *mut *mut c_void) -> u32;
    type WlanCloseHandleFn = unsafe extern "system" fn(*mut c_void, *mut c_void) -> u32;
    type WlanFreeMemoryFn = unsafe extern "system" fn(*mut c_void);
    type WlanEnumInterfacesFn = unsafe extern "system" fn(
        *mut c_void,
        *mut c_void,
        *mut *mut WlanInterfaceInfoList,
    ) -> u32;
    type WlanQueryInterfaceFn = unsafe extern "system" fn(
        *mut c_void,
        *const GUID,
        u32,
        *mut c_void,
        *mut u32,
        *mut *mut c_void,
        *mut u32,
    ) -> u32;
    type WlanGetAvailableNetworkListFn = unsafe extern "system" fn(
        *mut c_void,
        *const GUID,
        u32,
        *mut c_void,
        *mut *mut WlanAvailableNetworkList,
    ) -> u32;
    type GetAdaptersAddressesFn = unsafe extern "system" fn(
        u32,
        u32,
        *mut c_void,
        *mut IpAdapterAddressesHead,
        *mut u32,
    ) -> u32;

    struct WlanApi {
        open_handle: WlanOpenHandleFn,
        close_handle: WlanCloseHandleFn,
        free_memory: WlanFreeMemoryFn,
        enum_interfaces: WlanEnumInterfacesFn,
        query_interface: WlanQueryInterfaceFn,
        get_available_network_list: WlanGetAvailableNetworkListFn,
    }

    static WLAN_API: OnceLock<Option<WlanApi>> = OnceLock::new();
    static IPHLP_GAA: OnceLock<Option<GetAdaptersAddressesFn>> = OnceLock::new();

    fn load_wlan_api() -> Option<WlanApi> {
        let wide: Vec<u16> = "wlanapi.dll".encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: wide is null-terminated UTF-16; DLL stays loaded for process lifetime on success.
        unsafe {
            let module = LoadLibraryW(wide.as_ptr());
            if module.is_null() {
                return None;
            }
            let open_handle: Option<WlanOpenHandleFn> = resolve_symbol(module, b"WlanOpenHandle\0");
            let close_handle: Option<WlanCloseHandleFn> =
                resolve_symbol(module, b"WlanCloseHandle\0");
            let free_memory: Option<WlanFreeMemoryFn> =
                resolve_symbol(module, b"WlanFreeMemory\0");
            let enum_interfaces: Option<WlanEnumInterfacesFn> =
                resolve_symbol(module, b"WlanEnumInterfaces\0");
            let query_interface: Option<WlanQueryInterfaceFn> =
                resolve_symbol(module, b"WlanQueryInterface\0");
            let get_available_network_list: Option<WlanGetAvailableNetworkListFn> =
                resolve_symbol(module, b"WlanGetAvailableNetworkList\0");

            let (
                Some(open_handle),
                Some(close_handle),
                Some(free_memory),
                Some(enum_interfaces),
                Some(query_interface),
                Some(get_available_network_list),
            ) = (
                open_handle,
                close_handle,
                free_memory,
                enum_interfaces,
                query_interface,
                get_available_network_list,
            )
            else {
                FreeLibrary(module);
                return None;
            };

            Some(WlanApi {
                open_handle,
                close_handle,
                free_memory,
                enum_interfaces,
                query_interface,
                get_available_network_list,
            })
        }
    }

    fn load_get_adapters_addresses() -> Option<GetAdaptersAddressesFn> {
        let wide: Vec<u16> = "iphlpapi.dll"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: wide is null-terminated UTF-16; DLL stays loaded for process lifetime on success.
        unsafe {
            let module = LoadLibraryW(wide.as_ptr());
            if module.is_null() {
                return None;
            }
            let gaa: Option<GetAdaptersAddressesFn> =
                resolve_symbol(module, b"GetAdaptersAddresses\0");
            if gaa.is_none() {
                FreeLibrary(module);
            }
            gaa
        }
    }

    fn decode_dot11_ssid(ssid: &Dot11Ssid) -> Option<String> {
        let len = (ssid.u_ssid_length as usize).min(DOT11_SSID_MAX_LENGTH);
        if len == 0 {
            return None;
        }
        let text = String::from_utf8_lossy(&ssid.uc_ssid[..len]).trim().to_string();
        if text.is_empty() {
            None
        } else {
            Some(text)
        }
    }

    unsafe fn wide_ptr_to_lower_string(ptr: *const u16) -> String {
        if ptr.is_null() {
            return String::new();
        }
        let mut len = 0usize;
        while *ptr.add(len) != 0 && len < 512 {
            len += 1;
        }
        String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len)).to_ascii_lowercase()
    }

    pub fn query_ethernet_via_iphlpapi() -> Option<bool> {
        let gaa = (*IPHLP_GAA.get_or_init(load_get_adapters_addresses))?;
        let mut buf_len: u32 = 16384;
        let mut buf = vec![0u8; buf_len as usize];

        // SAFETY: Calls Win32 GetAdaptersAddresses with valid aligned buffer and walks Next pointers within buffer.
        unsafe {
            let mut ret = gaa(
                0,
                GAA_FLAG_SKIP_ALL_ADDRS,
                std::ptr::null_mut(),
                buf.as_mut_ptr().cast(),
                &mut buf_len,
            );
            if ret == ERROR_BUFFER_OVERFLOW && buf_len > 0 && buf_len <= 1024 * 1024 {
                buf.resize(buf_len as usize, 0);
                ret = gaa(
                    0,
                    GAA_FLAG_SKIP_ALL_ADDRS,
                    std::ptr::null_mut(),
                    buf.as_mut_ptr().cast(),
                    &mut buf_len,
                );
            }
            if ret != ERROR_SUCCESS {
                return None;
            }
            let mut cur: *const IpAdapterAddressesHead = buf.as_ptr().cast();
            while !cur.is_null() {
                let adapter = &*cur;
                if adapter.if_type == IF_TYPE_ETHERNET_CSMACD
                    && adapter.oper_status == IF_OPER_STATUS_UP
                {
                    let friendly = wide_ptr_to_lower_string(adapter.friendly_name);
                    let desc = wide_ptr_to_lower_string(adapter.description);
                    let is_virtual = [
                        "vethernet",
                        "hyper-v",
                        "vmware",
                        "virtualbox",
                        "loopback",
                        "tailscale",
                        "zerotier",
                        "wintun",
                        "tap-windows",
                    ]
                    .iter()
                    .any(|kw| friendly.contains(kw) || desc.contains(kw));
                    if !is_virtual {
                        return Some(true);
                    }
                }
                cur = adapter.next;
            }
            Some(false)
        }
    }

    pub fn query_wifi_via_wlanapi() -> Option<(bool, Option<String>, Vec<WifiNetworkInfo>)> {
        let api = WLAN_API.get_or_init(load_wlan_api).as_ref()?;
        let mut neg_version: u32 = 0;
        let mut client: *mut c_void = std::ptr::null_mut();

        // SAFETY: Uses documented wlanapi.dll structs and frees all returned buffers via WlanFreeMemory.
        unsafe {
            if (api.open_handle)(
                WLAN_CLIENT_VERSION_VISTA,
                std::ptr::null_mut(),
                &mut neg_version,
                &mut client,
            ) != ERROR_SUCCESS
                || client.is_null()
            {
                return None;
            }

            let mut iface_list: *mut WlanInterfaceInfoList = std::ptr::null_mut();
            if (api.enum_interfaces)(client, std::ptr::null_mut(), &mut iface_list) != ERROR_SUCCESS
                || iface_list.is_null()
            {
                let _ = (api.close_handle)(client, std::ptr::null_mut());
                return None;
            }

            let iface_count = (*iface_list).dw_number_of_items as usize;
            if iface_count == 0 {
                (api.free_memory)(iface_list.cast());
                let _ = (api.close_handle)(client, std::ptr::null_mut());
                return Some((false, None, Vec::new()));
            }

            let mut wifi_enabled = false;
            let mut wifi_connected_ssid: Option<String> = None;
            let mut networks: Vec<WifiNetworkInfo> = Vec::new();

            for i in 0..iface_count {
                let info = &*(*iface_list).interface_info.as_ptr().add(i);

                let mut radio_size: u32 = 0;
                let mut radio_ptr: *mut c_void = std::ptr::null_mut();
                if (api.query_interface)(
                    client,
                    &info.interface_guid,
                    WLAN_INTF_OPCODE_RADIO_STATE,
                    std::ptr::null_mut(),
                    &mut radio_size,
                    &mut radio_ptr,
                    std::ptr::null_mut(),
                ) == ERROR_SUCCESS
                    && !radio_ptr.is_null()
                {
                    if (radio_size as usize) >= std::mem::size_of::<u32>() {
                        let radio = &*(radio_ptr as *const WlanRadioState);
                        let phy_count = (radio.dw_number_of_phys as usize).min(64);
                        for p in 0..phy_count {
                            let phy = &radio.phy_radio_state[p];
                            if phy.dot11_software_radio_state == DOT11_RADIO_STATE_ON
                                && phy.dot11_hardware_radio_state == DOT11_RADIO_STATE_ON
                            {
                                wifi_enabled = true;
                            }
                        }
                    }
                    (api.free_memory)(radio_ptr);
                } else if info.is_state == WLAN_INTERFACE_STATE_CONNECTED {
                    wifi_enabled = true;
                }

                if info.is_state == WLAN_INTERFACE_STATE_CONNECTED {
                    wifi_enabled = true;
                    let mut conn_size: u32 = 0;
                    let mut conn_ptr: *mut c_void = std::ptr::null_mut();
                    if (api.query_interface)(
                        client,
                        &info.interface_guid,
                        WLAN_INTF_OPCODE_CURRENT_CONNECTION,
                        std::ptr::null_mut(),
                        &mut conn_size,
                        &mut conn_ptr,
                        std::ptr::null_mut(),
                    ) == ERROR_SUCCESS
                        && !conn_ptr.is_null()
                    {
                        if (conn_size as usize) >= std::mem::size_of::<WlanConnectionAttributes>() {
                            let conn = &*(conn_ptr as *const WlanConnectionAttributes);
                            if wifi_connected_ssid.is_none() {
                                wifi_connected_ssid =
                                    decode_dot11_ssid(&conn.wlan_association_attributes.dot11_ssid);
                            }
                        }
                        (api.free_memory)(conn_ptr);
                    }
                }

                let mut net_list: *mut WlanAvailableNetworkList = std::ptr::null_mut();
                if (api.get_available_network_list)(
                    client,
                    &info.interface_guid,
                    0,
                    std::ptr::null_mut(),
                    &mut net_list,
                ) == ERROR_SUCCESS
                    && !net_list.is_null()
                {
                    let net_count = (*net_list).dw_number_of_items as usize;
                    for j in 0..net_count {
                        let net = &*(*net_list).network.as_ptr().add(j);
                        let Some(ssid) = decode_dot11_ssid(&net.dot11_ssid) else {
                            continue;
                        };
                        let sig = net.wlan_signal_quality.min(100);
                        let has_profile = (net.dw_flags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE) != 0;
                        let is_conn = (net.dw_flags & WLAN_AVAILABLE_NETWORK_CONNECTED) != 0
                            || wifi_connected_ssid.as_deref() == Some(ssid.as_str());
                        if is_conn && wifi_connected_ssid.is_none() {
                            wifi_connected_ssid = Some(ssid.clone());
                        }
                        let signal_str = if sig > 0 {
                            format!("{sig}%")
                        } else if has_profile {
                            "Saved".to_string()
                        } else {
                            "0%".to_string()
                        };

                        if let Some(existing) = networks.iter_mut().find(|n| n.ssid == ssid) {
                            existing.connected |= is_conn;
                            let prev = existing
                                .signal
                                .trim_end_matches('%')
                                .parse::<u32>()
                                .unwrap_or(0);
                            if sig > prev {
                                existing.signal = format!("{sig}%");
                            }
                        } else {
                            networks.push(WifiNetworkInfo {
                                ssid,
                                signal: signal_str,
                                connected: is_conn,
                            });
                        }
                    }
                    (api.free_memory)(net_list.cast());
                }
            }

            (api.free_memory)(iface_list.cast());
            let _ = (api.close_handle)(client, std::ptr::null_mut());

            networks.sort_by(|a, b| {
                b.connected
                    .cmp(&a.connected)
                    .then_with(|| a.ssid.to_ascii_lowercase().cmp(&b.ssid.to_ascii_lowercase()))
            });

            Some((wifi_enabled, wifi_connected_ssid, networks))
        }
    }
}

#[cfg(target_os = "windows")]
fn query_network_state() -> (bool, Option<String>, Vec<WifiNetworkInfo>, bool) {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let run_netsh = |args: &[&str]| -> String {
        Command::new("netsh")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default()
    };

    if let Some((wifi_enabled, wifi_connected_ssid, networks)) =
        wlan_native::query_wifi_via_wlanapi()
    {
        let ethernet_connected = wlan_native::query_ethernet_via_iphlpapi().unwrap_or_else(|| {
            let iface = run_netsh(&["interface", "show", "interface"]);
            parse_network_outputs(&iface, "", "", "").3
        });
        return (wifi_enabled, wifi_connected_ssid, networks, ethernet_connected);
    }

    let iface = run_netsh(&["interface", "show", "interface"]);
    let wlan_iface = run_netsh(&["wlan", "show", "interfaces"]);
    let wlan_nets = run_netsh(&["wlan", "show", "networks", "mode=bssid"]);
    let wlan_profiles = run_netsh(&["wlan", "show", "profiles"]);
    parse_network_outputs(&iface, &wlan_iface, &wlan_nets, &wlan_profiles)
}

#[cfg(not(target_os = "windows"))]
fn query_network_state() -> (bool, Option<String>, Vec<WifiNetworkInfo>, bool) {
    (false, None, Vec::new(), false)
}

#[cfg(target_os = "windows")]
pub fn set_wifi_enabled(enabled: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let target_state = if enabled { "On" } else { "Off" };
    let ps = format!(
        "$ErrorActionPreference='Stop'; \
         Add-Type -AssemblyName System.Runtime.WindowsRuntime; \
         $null=[Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]; \
         $asTask=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }})[0]; \
         $op=[Windows.Devices.Radios.Radio]::GetRadiosAsync(); \
         $radios=$asTask.MakeGenericMethod([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]).Invoke($null,@($op)).GetAwaiter().GetResult(); \
         $w=$radios | Where-Object {{ $_.Kind -eq 'WiFi' }} | Select-Object -First 1; \
         if(-not $w){{ throw 'No Wi-Fi radio found' }}; \
         $null=$asTask.MakeGenericMethod([Windows.Devices.Radios.RadioAccessStatus]).Invoke($null,@([Windows.Devices.Radios.Radio]::RequestAccessAsync())).GetAwaiter().GetResult(); \
         $setOp=$w.SetStateAsync([Windows.Devices.Radios.RadioState]::'{target_state}'); \
         $null=$asTask.MakeGenericMethod([Windows.Devices.Radios.RadioAccessStatus]).Invoke($null,@($setOp)).GetAwaiter().GetResult();"
    );
    let out = Command::new("powershell.exe")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        return Ok(());
    }
    let state = if enabled { "enabled" } else { "disabled" };
    let fallback = Command::new("netsh")
        .args(["interface", "set", "interface", "name=Wi-Fi", &format!("admin={state}")])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    if fallback.status.success() {
        Ok(())
    } else {
        Err("Failed to toggle Wi-Fi adapter".to_string())
    }
}

#[cfg(not(target_os = "windows"))]
pub fn set_wifi_enabled(_enabled: bool) -> Result<(), String> {
    Err("Not supported".to_string())
}

pub fn connect_wifi_network(ssid: &str, password: Option<&str>) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let clean = ssid.trim();
        if clean.is_empty() {
            return Err("Invalid network name".to_string());
        }

        if let Some(pw) = password {
            let pw_clean = pw.trim_end_matches(['\r', '\n']);
            if pw_clean.is_empty() {
                return Err("Wi-Fi password cannot be empty".to_string());
            }
            let xml = build_wpa2_wlan_profile_xml(clean, pw_clean);
            let tmp_path = std::env::temp_dir()
                .join(format!("couchcord_wlan_{}.xml", std::process::id()));
            std::fs::write(&tmp_path, xml).map_err(|e| format!("Failed writing Wi-Fi profile: {e}"))?;
            let add_out = Command::new("netsh")
                .args([
                    "wlan",
                    "add",
                    "profile",
                    &format!("filename={}", tmp_path.to_string_lossy()),
                    "user=current",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = std::fs::remove_file(&tmp_path);
            let add_out = add_out.map_err(|e| e.to_string())?;
            if !add_out.status.success() {
                let msg = String::from_utf8_lossy(&add_out.stdout).trim().to_string();
                return Err(if msg.is_empty() {
                    "Failed to save Wi-Fi profile".to_string()
                } else {
                    msg
                });
            }
        } else {
            let prof_out = Command::new("netsh")
                .args(["wlan", "show", "profiles"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| e.to_string())?;
            let prof_text = String::from_utf8_lossy(&prof_out.stdout);
            if !wlan_profile_exists(&prof_text, clean) {
                return Err("NEEDS_PASSWORD".to_string());
            }
        }

        let out = Command::new("netsh")
            .args(["wlan", "connect", &format!("name={clean}")])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| e.to_string())?;
        if out.status.success() {
            Ok(format!("Connecting to {clean}..."))
        } else {
            let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
            Err(if msg.is_empty() {
                "Failed to connect (add network profile in Windows if password is new)".to_string()
            } else {
                msg
            })
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (ssid, password);
        Ok(String::new())
    }
}

pub fn xml_escape(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            _ => out.push(ch),
        }
    }
    out
}

pub fn build_wpa2_wlan_profile_xml(ssid: &str, password: &str) -> String {
    let escaped_ssid = xml_escape(ssid);
    let escaped_pw = xml_escape(password);
    format!(
        "<?xml version=\"1.0\"?>\r\n\
         <WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\">\r\n\
         \t<name>{escaped_ssid}</name>\r\n\
         \t<SSIDConfig>\r\n\
         \t\t<SSID>\r\n\
         \t\t\t<name>{escaped_ssid}</name>\r\n\
         \t\t</SSID>\r\n\
         \t</SSIDConfig>\r\n\
         \t<connectionType>ESS</connectionType>\r\n\
         \t<connectionMode>auto</connectionMode>\r\n\
         \t<MSM>\r\n\
         \t\t<security>\r\n\
         \t\t\t<authEncryption>\r\n\
         \t\t\t\t<authentication>WPA2PSK</authentication>\r\n\
         \t\t\t\t<encryption>AES</encryption>\r\n\
         \t\t\t\t<useOneX>false</useOneX>\r\n\
         \t\t\t</authEncryption>\r\n\
         \t\t\t<sharedKey>\r\n\
         \t\t\t\t<keyType>passPhrase</keyType>\r\n\
         \t\t\t\t<protected>false</protected>\r\n\
         \t\t\t\t<keyMaterial>{escaped_pw}</keyMaterial>\r\n\
         \t\t\t</sharedKey>\r\n\
         \t\t</security>\r\n\
         \t</MSM>\r\n\
         </WLANProfile>\r\n"
    )
}

pub fn wlan_profile_exists(profiles_out: &str, ssid: &str) -> bool {
    let target = ssid.trim();
    profiles_out.lines().any(|line| {
        line.trim()
            .split_once(':')
            .map(|(k, v)| k.trim().eq_ignore_ascii_case("All User Profile") && v.trim() == target)
            .unwrap_or(false)
    })
}

// ============================================================================
// PC Power Actions (Sleep / Restart / Shut Down)
// ============================================================================
pub fn execute_power_action(action: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        use windows_sys::Win32::System::Power::SetSuspendState;

        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        match action {
            "sleep" => {
                std::thread::spawn(|| {
                    std::thread::sleep(std::time::Duration::from_millis(350));
                    // SAFETY: Triggers standard S3/Modern Standby sleep without hibernation or force.
                    unsafe {
                        SetSuspendState(0, 0, 0);
                    }
                });
                Ok("Putting PC to sleep...".to_string())
            }
            "restart" => {
                Command::new("shutdown.exe")
                    .args(["/r", "/t", "1"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| e.to_string())?;
                Ok("Restarting PC...".to_string())
            }
            "shutdown" => {
                Command::new("shutdown.exe")
                    .args(["/s", "/t", "1"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| e.to_string())?;
                Ok("Shutting down PC...".to_string())
            }
            _ => Err("Unknown power action".to_string()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = action;
        Err("Not supported".to_string())
    }
}

/// Evaluates whether the controller was the most recent input device compared against
/// Windows mouse/keyboard `GetLastInputInfo` tick time.
pub fn is_controller_most_recent_input(now_tick: u32, last_pad_tick: u32, last_os_input_tick: u32) -> bool {
    if last_pad_tick == 0 {
        return false;
    }
    let since_pad = now_tick.wrapping_sub(last_pad_tick);
    if since_pad > 12_000 {
        return false;
    }
    // Allow 1800ms grace after controller activity in case DS4Windows touchpad/button macros touched OS input
    let since_pad_i = now_tick.wrapping_sub(last_pad_tick);
    let since_os_i = now_tick.wrapping_sub(last_os_input_tick);
    since_pad_i <= since_os_i.saturating_add(1800)
}

pub fn is_auto_osk_ignored_exe(exe_name: &str) -> bool {
    let lower = exe_name.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "couchcord.exe" | "discord.exe" | "msedgewebview2.exe" | "dwm.exe" | "ds4windows.exe"
    )
}

/// Starts a low-CPU background monitor (~140ms interval) that opens CouchCord's transparent
/// standalone OSK when the controller was the last input used and the user focuses a text input
/// outside CouchCord (Playnite search, Edge/Chrome inputs, Steam/game login boxes, Windows search).
pub fn start_auto_osk_monitor<C, F>(should_monitor: C, on_trigger: F)
where
    C: Fn() -> (bool, isize) + Send + 'static,
    F: Fn() + Send + 'static,
{
    #[cfg(target_os = "windows")]
    {
        use std::ffi::c_void;
        use windows_sys::core::{GUID, HRESULT};
        use windows_sys::Win32::Foundation::CloseHandle;
        use windows_sys::Win32::Media::Multimedia::{joyGetPosEx, JOYINFOEX};
        use windows_sys::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
        };
        use windows_sys::Win32::System::SystemInformation::GetTickCount;
        use windows_sys::Win32::System::Threading::{
            GetCurrentProcessId, OpenProcess, QueryFullProcessImageNameW,
            PROCESS_QUERY_LIMITED_INFORMATION,
        };
        use windows_sys::Win32::UI::Accessibility::{
            CUIAutomation, UIA_EditControlTypeId,
        };
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
            GetLastInputInfo, LASTINPUTINFO,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, GUITHREADINFO,
        };

        const IID_IUIAUTOMATION: GUID = GUID::from_u128(0x30cbe57d_d9d0_452a_ab13_7ac5ac4825ee);

        #[repr(C)]
        struct ComVtbl {
            vtable: *const *const usize,
        }

        unsafe fn release_com(ptr: *mut c_void) {
            if ptr.is_null() {
                return;
            }
            let vt = (*(ptr as *const ComVtbl)).vtable;
            let rel: unsafe extern "system" fn(*mut c_void) -> u32 = std::mem::transmute(*vt.add(2));
            let _ = rel(ptr);
        }

        std::thread::spawn(move || {
            unsafe {
                let _hr_init = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
                let mut uia: *mut c_void = std::ptr::null_mut();
                let _ = CoCreateInstance(
                    &CUIAutomation,
                    std::ptr::null_mut(),
                    CLSCTX_INPROC_SERVER,
                    &IID_IUIAUTOMATION,
                    &mut uia,
                );

                let mut prev_pad: [(u32, u32, u32, u32); 4] = [(0, 32767, 32767, u32::MAX); 4];
                let mut last_pad_tick: u32 = 0;
                let mut prev_editable = false;
                let mut prev_sig: u64 = 0;

                loop {
                    std::thread::sleep(std::time::Duration::from_millis(140));
                    let (enabled, self_hwnd) = should_monitor();
                    if !enabled {
                        prev_editable = false;
                        continue;
                    }

                    let now = GetTickCount();
                    // Poll connected gamepads (winmm covers DS4Windows virtual DS4 + gamepads)
                    for slot in 0u32..4u32 {
                        let mut ji: JOYINFOEX = std::mem::zeroed();
                        ji.dwSize = std::mem::size_of::<JOYINFOEX>() as u32;
                        ji.dwFlags = 255;
                        if joyGetPosEx(slot, &mut ji) == 0 {
                            let (pb, px, py, pp) = prev_pad[slot as usize];
                            let moved = ji.dwButtons != pb
                                || ji.dwPOV != pp
                                || ji.dwXpos.abs_diff(px) > 5500
                                || ji.dwYpos.abs_diff(py) > 5500;
                            if moved {
                                last_pad_tick = now;
                                prev_pad[slot as usize] = (ji.dwButtons, ji.dwXpos, ji.dwYpos, ji.dwPOV);
                            }
                        }
                    }

                    let mut lii = LASTINPUTINFO {
                        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
                        dwTime: 0,
                    };
                    let _ = GetLastInputInfo(&mut lii);
                    if !is_controller_most_recent_input(now, last_pad_tick, lii.dwTime) {
                        prev_editable = false;
                        continue;
                    }

                    if platform::is_auto_osk_in_cooldown() {
                        continue;
                    }

                    let fg = GetForegroundWindow();
                    if fg.is_null() || (fg as isize) == self_hwnd {
                        prev_editable = false;
                        continue;
                    }

                    let mut fg_pid: u32 = 0;
                    let fg_tid = GetWindowThreadProcessId(fg, &mut fg_pid);
                    if fg_pid == 0 || fg_pid == GetCurrentProcessId() {
                        prev_editable = false;
                        continue;
                    }

                    let mut fg_exe = String::new();
                    let hproc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, fg_pid);
                    if !hproc.is_null() {
                        let mut buf = vec![0u16; 512];
                        let mut size = buf.len() as u32;
                        if QueryFullProcessImageNameW(hproc, 0, buf.as_mut_ptr(), &mut size) != 0
                            && size > 0
                        {
                            let full = String::from_utf16_lossy(&buf[..size as usize]);
                            if let Some(name) = std::path::Path::new(&full).file_name() {
                                fg_exe = name.to_string_lossy().to_string();
                            }
                        }
                        CloseHandle(hproc);
                    }
                    if is_auto_osk_ignored_exe(&fg_exe) {
                        prev_editable = false;
                        continue;
                    }

                    let mut gti = GUITHREADINFO {
                        cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
                        ..std::mem::zeroed()
                    };
                    let has_caret = GetGUIThreadInfo(fg_tid, &mut gti) != 0 && !gti.hwndCaret.is_null();

                    let mut is_uia_edit = false;
                    let mut elem_sig: u64 = (fg as isize) as u64 ^ (gti.hwndCaret as isize as u64);

                    if !uia.is_null() {
                        let vt = (*(uia as *const ComVtbl)).vtable;
                        let get_focused: unsafe extern "system" fn(
                            *mut c_void,
                            *mut *mut c_void,
                        ) -> HRESULT = std::mem::transmute(*vt.add(8));
                        let mut el: *mut c_void = std::ptr::null_mut();
                        if get_focused(uia, &mut el) >= 0 && !el.is_null() {
                            let evt = (*(el as *const ComVtbl)).vtable;
                            let get_ctrl_type: unsafe extern "system" fn(
                                *mut c_void,
                                *mut i32,
                            ) -> HRESULT = std::mem::transmute(*evt.add(21));
                            let get_focus: unsafe extern "system" fn(
                                *mut c_void,
                                *mut i32,
                            ) -> HRESULT = std::mem::transmute(*evt.add(26));
                            let mut ctrl_type: i32 = 0;
                            let mut has_kbd: i32 = 0;
                            if get_ctrl_type(el, &mut ctrl_type) >= 0
                                && ctrl_type == UIA_EditControlTypeId
                                && get_focus(el, &mut has_kbd) >= 0
                                && has_kbd != 0
                            {
                                is_uia_edit = true;
                                elem_sig = elem_sig.rotate_left(13) ^ (ctrl_type as u64);
                            }
                            release_com(el);
                        }
                    }

                    let curr_editable = is_uia_edit || has_caret;
                    if curr_editable && (!prev_editable || elem_sig != prev_sig) {
                        prev_editable = true;
                        prev_sig = elem_sig;
                        platform::suppress_auto_osk_briefly();
                        on_trigger();
                    } else if !curr_editable {
                        prev_editable = false;
                    }
                }
            }
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (should_monitor, on_trigger);
    }
}

// ============================================================================
// Controller Battery % (XInput + Sony DualSense / DS4 HID)
// ============================================================================
fn level_label_from_percent(pct: u32, charging: bool, wired: bool) -> String {
    if wired && !charging {
        return "Wired".to_string();
    }
    if charging {
        return if pct >= 99 {
            "Full".to_string()
        } else {
            "Charging".to_string()
        };
    }
    match pct {
        0..=15 => "Critical".to_string(),
        16..=35 => "Low".to_string(),
        36..=75 => "Medium".to_string(),
        _ => "Full".to_string(),
    }
}

pub fn parse_xinput_battery(
    slot: u32,
    battery_type: u8,
    battery_level: u8,
    is_wireless_cap: bool,
) -> Option<ControllerBatteryInfo> {
    // BATTERY_TYPE_DISCONNECTED = 0, WIRED = 1, ALKALINE = 2, NIMH = 3, UNKNOWN = 255
    if battery_type == 0 {
        return None;
    }
    let wired = battery_type == 1 && !is_wireless_cap;
    let name = if is_wireless_cap {
        format!("Xbox Wireless Controller #{}", slot + 1)
    } else {
        format!("Xbox Controller #{}", slot + 1)
    };
    if battery_type == 1 {
        return Some(ControllerBatteryInfo {
            name,
            kind: "xinput".to_string(),
            percent: None,
            level_label: "Wired".to_string(),
            charging: false,
            wired: true,
        });
    }
    let (percent, level_label) = match battery_level {
        0 => (Some(5), "Critical".to_string()),
        1 => (Some(25), "Low".to_string()),
        2 => (Some(60), "Medium".to_string()),
        _ => (Some(100), "Full".to_string()),
    };
    Some(ControllerBatteryInfo {
        name,
        kind: "xinput".to_string(),
        percent,
        level_label,
        charging: false,
        wired,
    })
}

pub fn parse_dualsense_battery_byte(
    byte: u8,
    wired: bool,
    name: &str,
) -> ControllerBatteryInfo {
    let raw_level = (byte & 0x0f).min(10) as u32;
    let status = (byte >> 4) & 0x0f;
    // DualSense status nibble: 0x0 = discharging, 0x1 = charging, 0x2 = full
    let charging = status == 0x1 || (wired && status == 0x0 && raw_level < 10);
    let pct = if status == 0x2 {
        100
    } else {
        (raw_level * 10 + 5).min(100)
    };
    let label = level_label_from_percent(pct, charging, wired);
    ControllerBatteryInfo {
        name: name.to_string(),
        kind: "dualsense".to_string(),
        percent: Some(pct),
        level_label: label,
        charging,
        wired,
    }
}

pub fn parse_ds4_battery_byte(byte: u8, wired: bool, name: &str) -> ControllerBatteryInfo {
    let cable = (byte & 0x10) != 0;
    let raw_level = byte & 0x0f;
    // DS4 reports 0..=10 (or 11 when fully charged on cable)
    let pct = ((raw_level.min(10) as u32) * 10 + if raw_level < 10 { 5 } else { 0 }).min(100);
    let charging = (cable || wired) && raw_level < 11 && pct < 100;
    let label = level_label_from_percent(pct, charging, wired);
    ControllerBatteryInfo {
        name: name.to_string(),
        kind: "ds4".to_string(),
        percent: Some(pct),
        level_label: label,
        charging,
        wired: wired || cable,
    }
}

fn deduplicate_controllers(
    items: Vec<(Option<String>, ControllerBatteryInfo)>,
) -> Vec<ControllerBatteryInfo> {
    let mut deduped: Vec<(Option<String>, ControllerBatteryInfo)> = Vec::new();
    for (serial, info) in items {
        if let Some(ref key) = serial {
            if let Some((_, existing)) = deduped
                .iter_mut()
                .find(|(s, _)| s.as_deref() == Some(key.as_str()))
            {
                let replace = (info.percent.is_some() && existing.percent.is_none())
                    || (info.wired && !existing.wired && info.percent.is_some());
                if replace {
                    *existing = info;
                }
                continue;
            }
        }
        deduped.push((serial, info));
    }
    deduped.into_iter().map(|(_, info)| info).collect()
}

#[cfg(target_os = "windows")]
fn read_hid_wide_string(
    func: unsafe extern "system" fn(
        windows_sys::Win32::Foundation::HANDLE,
        *mut core::ffi::c_void,
        u32,
    ) -> u8,
    handle: windows_sys::Win32::Foundation::HANDLE,
) -> Option<String> {
    let mut buf = [0u16; 128];
    // SAFETY: Standard HidD_Get*String call with fixed 256-byte UTF-16 buffer.
    let ok = unsafe { func(handle, buf.as_mut_ptr().cast(), (buf.len() * 2) as u32) };
    if ok == 0 {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..len]).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

#[cfg(target_os = "windows")]
fn enumerate_sony_hid_batteries() -> Vec<(Option<String>, ControllerBatteryInfo)> {
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInterfaces, SetupDiGetClassDevsW,
        SetupDiGetDeviceInterfaceDetailW, DIGCF_DEVICEINTERFACE, DIGCF_PRESENT,
        SP_DEVICE_INTERFACE_DATA, SP_DEVICE_INTERFACE_DETAIL_DATA_W,
    };
    use windows_sys::Win32::Devices::HumanInterfaceDevice::{
        HidD_FreePreparsedData, HidD_GetAttributes, HidD_GetFeature, HidD_GetHidGuid,
        HidD_GetInputReport, HidD_GetPreparsedData, HidD_GetProductString,
        HidD_GetSerialNumberString, HidP_GetCaps, HIDD_ATTRIBUTES, HIDP_CAPS,
        HIDP_STATUS_SUCCESS, PHIDP_PREPARSED_DATA,
    };
    use windows_sys::Win32::Foundation::{
        CloseHandle, GENERIC_READ, INVALID_HANDLE_VALUE,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };

    const SONY_VID: u16 = 0x054C;
    let mut results = Vec::new();

    // SAFETY: Standard SetupAPI + HidD synchronous control-transfer inspection; never blocks on ReadFile.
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
            return results;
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
            let detail_ptr = detail_buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
            (*detail_ptr).cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;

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
            let mut handle = CreateFileW(
                path_ptr,
                GENERIC_READ,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                std::ptr::null(),
                OPEN_EXISTING,
                0,
                std::ptr::null_mut(),
            );
            if handle == INVALID_HANDLE_VALUE || handle.is_null() {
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
                let default_name = match attrs.ProductID {
                    0x0CE6 => Some(("DualSense", true)),
                    0x0DF2 => Some(("DualSense Edge", true)),
                    0x05C4 | 0x09CC => Some(("DualShock 4", false)),
                    _ => None,
                };
                if let Some((fallback_name, is_dualsense)) = default_name {
                    let mut ppd: PHIDP_PREPARSED_DATA = 0;
                    let mut is_gamepad = false;
                    let mut input_len = 0usize;
                    if HidD_GetPreparsedData(handle, &mut ppd) != 0 && ppd != 0 {
                        let mut caps: HIDP_CAPS = std::mem::zeroed();
                        if HidP_GetCaps(ppd, &mut caps) == HIDP_STATUS_SUCCESS {
                            is_gamepad =
                                caps.UsagePage == 0x01 && (caps.Usage == 0x05 || caps.Usage == 0x04);
                            input_len = caps.InputReportByteLength as usize;
                        }
                        HidD_FreePreparsedData(ppd);
                    }

                    if is_gamepad && input_len > 0 {
                        let prod_name = read_hid_wide_string(HidD_GetProductString, handle)
                            .unwrap_or_else(|| fallback_name.to_string());
                        let serial = read_hid_wide_string(HidD_GetSerialNumberString, handle)
                            .map(|s| format!("{:04X}:{}", attrs.ProductID, s.to_ascii_uppercase()));

                        let info = if is_dualsense {
                            let wired = input_len == 64;
                            let mut report = vec![0u8; input_len.max(78)];
                            if wired {
                                report[0] = 0x01;
                                if HidD_GetInputReport(handle, report.as_mut_ptr().cast(), 64) != 0 {
                                    parse_dualsense_battery_byte(report[53], true, &prod_name)
                                } else {
                                    ControllerBatteryInfo {
                                        name: prod_name,
                                        kind: "dualsense".to_string(),
                                        percent: None,
                                        level_label: "Wired".to_string(),
                                        charging: false,
                                        wired: true,
                                    }
                                }
                            } else {
                                report[0] = 0x31;
                                let mut got = HidD_GetInputReport(
                                    handle,
                                    report.as_mut_ptr().cast(),
                                    input_len as u32,
                                ) != 0;
                                if !got && input_len >= 78 {
                                    let mut feat = [0u8; 41];
                                    feat[0] = 0x05;
                                    let _ = HidD_GetFeature(
                                        handle,
                                        feat.as_mut_ptr().cast(),
                                        feat.len() as u32,
                                    );
                                    report.fill(0);
                                    report[0] = 0x31;
                                    got = HidD_GetInputReport(
                                        handle,
                                        report.as_mut_ptr().cast(),
                                        input_len as u32,
                                    ) != 0;
                                }
                                if got && input_len > 54 {
                                    parse_dualsense_battery_byte(report[54], false, &prod_name)
                                } else {
                                    ControllerBatteryInfo {
                                        name: prod_name,
                                        kind: "dualsense".to_string(),
                                        percent: None,
                                        level_label: "Wireless".to_string(),
                                        charging: false,
                                        wired: false,
                                    }
                                }
                            }
                        } else {
                            let wired = input_len == 64;
                            let mut report = vec![0u8; input_len.max(78)];
                            if wired {
                                report[0] = 0x01;
                                if HidD_GetInputReport(handle, report.as_mut_ptr().cast(), 64) != 0 {
                                    parse_ds4_battery_byte(report[30], true, &prod_name)
                                } else {
                                    ControllerBatteryInfo {
                                        name: prod_name,
                                        kind: "ds4".to_string(),
                                        percent: None,
                                        level_label: "Wired".to_string(),
                                        charging: false,
                                        wired: true,
                                    }
                                }
                            } else {
                                report[0] = 0x11;
                                if HidD_GetInputReport(
                                    handle,
                                    report.as_mut_ptr().cast(),
                                    input_len as u32,
                                ) != 0
                                    && input_len > 32
                                {
                                    parse_ds4_battery_byte(report[32], false, &prod_name)
                                } else {
                                    ControllerBatteryInfo {
                                        name: prod_name,
                                        kind: "ds4".to_string(),
                                        percent: None,
                                        level_label: "Wireless".to_string(),
                                        charging: false,
                                        wired: false,
                                    }
                                }
                            }
                        };
                        results.push((serial, info));
                    }
                }
            }
            CloseHandle(handle);
        }
        SetupDiDestroyDeviceInfoList(dev_info);
    }
    results
}

pub fn enumerate_controller_batteries() -> Vec<ControllerBatteryInfo> {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::ERROR_SUCCESS;
        use windows_sys::Win32::UI::Input::XboxController::{
            XInputGetBatteryInformation, XInputGetCapabilities, BATTERY_DEVTYPE_GAMEPAD,
            XINPUT_BATTERY_INFORMATION, XINPUT_CAPABILITIES, XINPUT_CAPS_WIRELESS,
            XINPUT_FLAG_GAMEPAD,
        };

        let mut combined: Vec<(Option<String>, ControllerBatteryInfo)> = Vec::new();
        for slot in 0u32..4u32 {
            // SAFETY: Standard XInput slot 0..4 query into stack structs.
            unsafe {
                let mut bat = XINPUT_BATTERY_INFORMATION::default();
                if XInputGetBatteryInformation(slot, BATTERY_DEVTYPE_GAMEPAD, &mut bat)
                    == ERROR_SUCCESS
                {
                    let mut caps = XINPUT_CAPABILITIES::default();
                    let is_wireless = XInputGetCapabilities(slot, XINPUT_FLAG_GAMEPAD, &mut caps)
                        == ERROR_SUCCESS
                        && (caps.Flags & XINPUT_CAPS_WIRELESS) != 0;
                    if let Some(info) =
                        parse_xinput_battery(slot, bat.BatteryType, bat.BatteryLevel, is_wireless)
                    {
                        combined.push((None, info));
                    }
                }
            }
        }
        combined.extend(enumerate_sony_hid_batteries());
        deduplicate_controllers(combined)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

// ============================================================================
// Multi-Launcher Auto-Detect & Smart Return to Game
// ============================================================================
#[cfg(target_os = "windows")]
unsafe fn read_reg_string(
    root: windows_sys::Win32::System::Registry::HKEY,
    subkey: &str,
    value_name: Option<&str>,
) -> Option<String> {
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ,
    };

    let subkey_w: Vec<u16> = subkey.encode_utf16().chain(std::iter::once(0)).collect();
    let val_w: Option<Vec<u16>> =
        value_name.map(|v| v.encode_utf16().chain(std::iter::once(0)).collect());
    let val_ptr = val_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr());

    let mut bytes: u32 = 0;
    let status = RegGetValueW(
        root,
        subkey_w.as_ptr(),
        val_ptr,
        RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
        std::ptr::null_mut(),
        std::ptr::null_mut(),
        &mut bytes,
    );
    if status != ERROR_SUCCESS || bytes < 2 {
        return None;
    }

    let mut buf = vec![0u16; (bytes as usize).div_ceil(2)];
    let status2 = RegGetValueW(
        root,
        subkey_w.as_ptr(),
        val_ptr,
        RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ,
        std::ptr::null_mut(),
        buf.as_mut_ptr().cast(),
        &mut bytes,
    );
    if status2 != ERROR_SUCCESS {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..len]).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

#[cfg(target_os = "windows")]
unsafe fn reg_key_exists(
    root: windows_sys::Win32::System::Registry::HKEY,
    subkey: &str,
) -> bool {
    use windows_sys::Win32::Foundation::ERROR_SUCCESS;
    use windows_sys::Win32::System::Registry::{RegCloseKey, RegOpenKeyExW, HKEY, KEY_READ};

    let subkey_w: Vec<u16> = subkey.encode_utf16().chain(std::iter::once(0)).collect();
    let mut hkey: HKEY = std::ptr::null_mut();
    if RegOpenKeyExW(root, subkey_w.as_ptr(), 0, KEY_READ, &mut hkey) == ERROR_SUCCESS {
        if !hkey.is_null() {
            let _ = RegCloseKey(hkey);
        }
        true
    } else {
        false
    }
}

enum LauncherLaunchTarget {
    Exe(std::path::PathBuf, &'static [&'static str]),
    Uri(&'static str),
}

fn resolve_launcher_target(id: &str) -> Option<LauncherLaunchTarget> {
    #[cfg(target_os = "windows")]
    {
        use std::path::PathBuf;
        use windows_sys::Win32::System::Registry::{
            HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE,
        };

        match id {
            "steam" => {
                // SAFETY: Read-only HKCU/HKLM registry string lookups.
                let reg_path = unsafe {
                    read_reg_string(HKEY_CURRENT_USER, r"Software\Valve\Steam", Some("SteamExe"))
                        .or_else(|| {
                            read_reg_string(
                                HKEY_LOCAL_MACHINE,
                                r"SOFTWARE\WOW6432Node\Valve\Steam",
                                Some("InstallPath"),
                            )
                            .map(|dir| format!(r"{dir}\steam.exe"))
                        })
                };
                for cand in reg_path
                    .into_iter()
                    .map(PathBuf::from)
                    .chain([PathBuf::from(r"C:\Program Files (x86)\Steam\steam.exe")])
                {
                    if cand.exists() {
                        return Some(LauncherLaunchTarget::Exe(cand, &["-gamepadui"]));
                    }
                }
                None
            }
            "playnite" => find_playnite_exe()
                .or_else(|| {
                    let p = PathBuf::from(r"C:\Program Files\Playnite\Playnite.FullscreenApp.exe");
                    p.exists().then_some(p)
                })
                .map(|p| LauncherLaunchTarget::Exe(p, &[])),
            "xbox" => {
                let uwp_stub = std::env::var("LOCALAPPDATA")
                    .ok()
                    .map(|l| PathBuf::from(l).join(r"Microsoft\WindowsApps\XboxPcApp.exe"))
                    .filter(|p| p.exists());
                // SAFETY: Read-only HKCR\xbox existence check.
                let has_uri = unsafe { reg_key_exists(HKEY_CLASSES_ROOT, "xbox") };
                if let Some(p) = uwp_stub {
                    Some(LauncherLaunchTarget::Exe(p, &[]))
                } else if has_uri {
                    Some(LauncherLaunchTarget::Uri("xbox:"))
                } else {
                    None
                }
            }
            "epic" => {
                // SAFETY: Read-only HKLM/HKCR registry checks.
                let reg_dir = unsafe {
                    read_reg_string(
                        HKEY_LOCAL_MACHINE,
                        r"SOFTWARE\WOW6432Node\Epic Games\EpicGamesLauncher",
                        Some("AppDataPath"),
                    )
                };
                let candidates = [
                    PathBuf::from(
                        r"C:\Program Files (x86)\Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe",
                    ),
                    PathBuf::from(
                        r"C:\Program Files (x86)\Epic Games\Launcher\Portal\Binaries\Win32\EpicGamesLauncher.exe",
                    ),
                ];
                for cand in candidates {
                    if cand.exists() {
                        return Some(LauncherLaunchTarget::Exe(cand, &[]));
                    }
                }
                let has_uri = unsafe { reg_key_exists(HKEY_CLASSES_ROOT, "com.epicgames.launcher") };
                if reg_dir.is_some() || has_uri {
                    Some(LauncherLaunchTarget::Uri("com.epicgames.launcher://"))
                } else {
                    None
                }
            }
            "gog" => {
                // SAFETY: Read-only HKLM registry string lookup.
                let reg_dir = unsafe {
                    read_reg_string(
                        HKEY_LOCAL_MACHINE,
                        r"SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths",
                        Some("client"),
                    )
                    .or_else(|| {
                        read_reg_string(
                            HKEY_LOCAL_MACHINE,
                            r"SOFTWARE\GOG.com\GalaxyClient\paths",
                            Some("client"),
                        )
                    })
                };
                for cand in reg_dir
                    .into_iter()
                    .map(|d| PathBuf::from(d).join("GalaxyClient.exe"))
                    .chain([PathBuf::from(r"C:\Program Files (x86)\GOG Galaxy\GalaxyClient.exe")])
                {
                    if cand.exists() {
                        return Some(LauncherLaunchTarget::Exe(cand, &[]));
                    }
                }
                None
            }
            _ => None,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = id;
        None
    }
}

fn find_running_launcher_hwnd(id: &str, apps: &[RunningAppInfo]) -> Option<isize> {
    let matches_app = |a: &RunningAppInfo| -> bool {
        let exe = a.exe_name.to_ascii_lowercase();
        let title = a.title.to_ascii_lowercase();
        match id {
            "steam" => exe == "steam.exe" || exe == "steamwebhelper.exe" || title == "steam",
            "playnite" => exe.contains("playnite"),
            "xbox" => exe == "xboxpcapp.exe" || exe == "xboxapp.exe" || title == "xbox",
            "epic" => exe.contains("epicgameslauncher"),
            "gog" => exe.contains("galaxyclient"),
            _ => false,
        }
    };
    apps.iter().find(|a| matches_app(a)).map(|a| a.hwnd)
}

pub fn detect_launchers_with_apps(apps: &[RunningAppInfo]) -> Vec<LauncherInfo> {
    const LAUNCHERS: [(&str, &str); 5] = [
        ("steam", "Steam Big Picture"),
        ("playnite", "Playnite"),
        ("xbox", "Xbox App"),
        ("epic", "Epic Games"),
        ("gog", "GOG Galaxy"),
    ];
    let mut out = Vec::new();
    for (id, name) in LAUNCHERS {
        let hwnd = find_running_launcher_hwnd(id, apps);
        let installed = resolve_launcher_target(id).is_some();
        if installed || hwnd.is_some() {
            out.push(LauncherInfo {
                id: id.to_string(),
                name: name.to_string(),
                running: hwnd.is_some(),
                hwnd,
            });
        }
    }
    out
}

#[allow(dead_code)]
pub fn detect_launchers(self_hwnd: isize) -> Vec<LauncherInfo> {
    let apps = list_running_apps(self_hwnd, platform::last_external_hwnd());
    detect_launchers_with_apps(&apps)
}

#[allow(dead_code)]
pub fn launch_or_focus_launcher(id: &str, self_hwnd: isize) -> Result<String, String> {
    let display_name = match id {
        "steam" => "Steam Big Picture",
        "playnite" => "Playnite",
        "xbox" => "Xbox App",
        "epic" => "Epic Games",
        "gog" => "GOG Galaxy",
        _ => return Err(format!("Unknown launcher: {id}")),
    };

    let apps = list_running_apps(self_hwnd, platform::last_external_hwnd());
    if let Some(hwnd) = find_running_launcher_hwnd(id, &apps) {
        if id == "steam" {
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                let _ = std::process::Command::new("explorer.exe")
                    .arg("steam://open/bigpicture")
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn();
            }
            if let Some(LauncherLaunchTarget::Exe(exe, args)) = resolve_launcher_target("steam") {
                let _ = std::process::Command::new(exe).args(args).spawn();
            }
        }
        focus_app_window(hwnd)?;
        return Ok(format!("Focused {display_name}"));
    }

    let target = resolve_launcher_target(id).or_else(|| {
        if id == "xbox" {
            Some(LauncherLaunchTarget::Uri(
                r"shell:AppsFolder\Microsoft.GamingApp_8wekyb3d8bbwe!Microsoft.Xbox.App",
            ))
        } else {
            None
        }
    });
    let Some(target) = target else {
        return Err(format!("{display_name} is not installed"));
    };

    match target {
        LauncherLaunchTarget::Exe(exe, args) => {
            std::process::Command::new(&exe)
                .args(args)
                .spawn()
                .map_err(|e| format!("Failed to launch {display_name}: {e}"))?;
            if id == "steam" {
                #[cfg(target_os = "windows")]
                {
                    use std::os::windows::process::CommandExt;
                    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                    let _ = std::process::Command::new("explorer.exe")
                        .arg("steam://open/bigpicture")
                        .creation_flags(CREATE_NO_WINDOW)
                        .spawn();
                }
            }
        }
        LauncherLaunchTarget::Uri(uri) => {
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                std::process::Command::new("explorer.exe")
                    .arg(uri)
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Failed to launch {display_name}: {e}"))?;
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = uri;
            }
        }
    }

    Ok(format!("Launched {display_name}"))
}

fn is_non_game_window_title(title: &str) -> bool {
    matches!(
        title.trim().to_ascii_lowercase().as_str(),
        "settings"
            | "windows settings"
            | "control panel"
            | "task manager"
            | "microsoft store"
            | "nvidia overlay"
            | "nvidia app"
            | "xbox game bar"
            | "program manager"
            | "windows input experience"
    )
}

fn is_non_game_utility_exe(exe_name: &str) -> bool {
    let lower = exe_name.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "discord.exe"
            | "spotify.exe"
            | "chrome.exe"
            | "msedge.exe"
            | "firefox.exe"
            | "brave.exe"
            | "opera.exe"
            | "explorer.exe"
            | "steam.exe"
            | "steamwebhelper.exe"
            | "epicgameslauncher.exe"
            | "galaxyclient.exe"
            | "xboxpcapp.exe"
            | "xboxapp.exe"
            | "ds4windows.exe"
            | "code.exe"
            | "windowsterminal.exe"
            | "cmd.exe"
            | "powershell.exe"
            | "pwsh.exe"
            | "taskmgr.exe"
            | "obs64.exe"
            | "couchcord.exe"
            | "systemsettings.exe"
            | "systemsettingsadminflows.exe"
            | "applicationframehost.exe"
            | "control.exe"
            | "mmc.exe"
            | "nvidia overlay.exe"
            | "nvidia app.exe"
            | "geforce experience.exe"
            | "radeonsoftware.exe"
            | "calculatorapp.exe"
            | "snippingtool.exe"
            | "screenclippinghost.exe"
            | "gamebar.exe"
            | "gamebarftserver.exe"
            | "shellexperiencehost.exe"
            | "searchhost.exe"
            | "textinputhost.exe"
            | "lockapp.exe"
            | "startmenuexperiencehost.exe"
    ) || lower.contains("playnite")
}

pub fn score_game_window(
    app: &RunningAppInfo,
    covers_monitor: bool,
    is_last_external: bool,
) -> i32 {
    if is_non_game_window_title(&app.title) {
        return -150;
    }
    let mut score = 0i32;
    if covers_monitor {
        score += 60;
    }
    if is_last_external {
        score += 40;
    }
    let lower = app.exe_name.to_ascii_lowercase();
    if is_non_game_utility_exe(&lower) {
        score -= 150;
    } else if covers_monitor
        || lower.contains("shipping")
        || lower.contains("game")
        || lower.contains("unity")
        || lower.contains("unreal")
    {
        score += 20;
    }
    score
}

#[cfg(target_os = "windows")]
fn window_covers_monitor(hwnd_raw: isize) -> bool {
    use windows_sys::Win32::Foundation::{HWND, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowRect;

    if hwnd_raw == 0 {
        return false;
    }
    // SAFETY: Standard Win32 GetWindowRect + MonitorFromWindow + GetMonitorInfoW on valid HWND.
    unsafe {
        let hwnd = hwnd_raw as HWND;
        let mut wr = RECT::default();
        if GetWindowRect(hwnd, &mut wr) == 0 {
            return false;
        }
        let hmon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if hmon.is_null() {
            return false;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut mi) == 0 {
            return false;
        }
        let mw = (mi.rcMonitor.right - mi.rcMonitor.left).max(1);
        let mh = (mi.rcMonitor.bottom - mi.rcMonitor.top).max(1);
        let ww = wr.right - wr.left;
        let wh = wr.bottom - wr.top;
        ww * 10 >= mw * 9 && wh * 10 >= mh * 9
    }
}

#[cfg(not(target_os = "windows"))]
fn window_covers_monitor(_hwnd_raw: isize) -> bool {
    false
}

#[allow(dead_code)]
pub fn find_best_game_hwnd(self_hwnd: isize) -> Option<isize> {
    let last_ext = platform::last_external_hwnd();
    let apps = list_running_apps(self_hwnd, last_ext);
    if let Some((_, hwnd)) = apps
        .iter()
        .filter_map(|app| {
            let covers = window_covers_monitor(app.hwnd);
            let is_last = app.hwnd == last_ext || app.is_game;
            let score = score_game_window(app, covers, is_last);
            (score > 0).then_some((score, app.hwnd))
        })
        .max_by_key(|(score, _)| *score)
    {
        return Some(hwnd);
    }
    apps.iter()
        .find(|app| {
            app.is_game
                && !is_non_game_window_title(&app.title)
                && !is_non_game_utility_exe(&app.exe_name)
                && !is_protected_process_name(&app.exe_name)
        })
        .map(|app| app.hwnd)
}

pub fn find_refocus_game_target(self_hwnd: isize) -> Result<(isize, String), String> {
    let last_ext = platform::last_external_hwnd();
    let apps = list_running_apps(self_hwnd, last_ext);
    let candidate_hwnd = find_best_game_hwnd(self_hwnd)
        .or_else(|| {
            apps.iter()
                .find(|a| a.is_game && !is_non_game_utility_exe(&a.exe_name))
                .map(|a| a.hwnd)
        })
        .or_else(|| {
            if last_ext == 0 || last_ext == self_hwnd {
                return None;
            }
            if let Some(app) = apps.iter().find(|a| a.hwnd == last_ext) {
                if !is_non_game_utility_exe(&app.exe_name)
                    && !is_protected_process_name(&app.exe_name)
                    && !is_non_game_window_title(&app.title)
                {
                    return Some(last_ext);
                }
            }
            None
        });

    let Some(hwnd) = candidate_hwnd else {
        return Err("No active game window found".to_string());
    };
    let title = apps
        .into_iter()
        .find(|a| a.hwnd == hwnd)
        .map(|a| a.title)
        .unwrap_or_else(|| "game".to_string());
    Ok((hwnd, title))
}

#[allow(dead_code)]
pub fn refocus_active_game(self_hwnd: isize) -> Result<String, String> {
    let (hwnd, title) = find_refocus_game_target(self_hwnd)?;
    focus_app_window(hwnd)?;
    Ok(format!("Returned to {title}"))
}

// ============================================================================
// Game Library Scanner (Zero-Process Steam VDF/ACF + Epic JSON) & Watchdog
// ============================================================================
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLibraryEntry {
    pub id: String,
    pub title: String,
    pub store: String,
    pub launch_uri: String,
    pub last_played: Option<u64>,
    pub is_running: bool,
    pub hwnd: Option<isize>,
    #[serde(default)]
    pub has_cover: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cover_path: Option<String>,
    #[serde(default)]
    pub removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameLaunchProfile {
    pub game_id: String,
    #[serde(default)]
    pub args: String,
    #[serde(default)]
    pub hdr_enabled: bool,
    #[serde(default = "default_refresh_hz")]
    pub refresh_hz: u32,
    #[serde(default)]
    pub borderless: bool,
    #[serde(default)]
    pub pre_script: String,
    #[serde(default)]
    pub post_script: String,
}

fn default_refresh_hz() -> u32 {
    120
}

fn game_profiles_file_path() -> Option<std::path::PathBuf> {
    couchcord_data_dir().map(|dir| dir.join("game_profiles.json"))
}

pub fn get_game_profile(game_id: &str) -> GameLaunchProfile {
    if let Some(path) = game_profiles_file_path() {
        if let Ok(raw) = std::fs::read_to_string(&path) {
            if let Ok(profiles) = serde_json::from_str::<Vec<GameLaunchProfile>>(&raw) {
                if let Some(found) = profiles.into_iter().find(|p| p.game_id == game_id) {
                    return found;
                }
            }
        }
    }
    GameLaunchProfile {
        game_id: game_id.to_string(),
        args: String::new(),
        hdr_enabled: false,
        refresh_hz: 120,
        borderless: true,
        pre_script: String::new(),
        post_script: String::new(),
    }
}

pub fn save_game_profile(profile: &GameLaunchProfile) -> Result<(), String> {
    let Some(path) = game_profiles_file_path() else {
        return Err("Unable to resolve config path".to_string());
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let mut profiles = if let Ok(raw) = std::fs::read_to_string(&path) {
        serde_json::from_str::<Vec<GameLaunchProfile>>(&raw).unwrap_or_default()
    } else {
        Vec::new()
    };
    if let Some(idx) = profiles.iter().position(|p| p.game_id == profile.game_id) {
        profiles[idx] = profile.clone();
    } else {
        profiles.push(profile.clone());
    }
    let json = serde_json::to_string_pretty(&profiles)
        .map_err(|e| format!("Failed to serialize profiles: {e}"))?;
    std::fs::write(&path, json).map_err(|e| format!("Failed to write profiles: {e}"))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryQuickRoot {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryEntryItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_launchable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryListing {
    pub current_path: String,
    pub parent_path: Option<String>,
    pub quick_roots: Vec<DirectoryQuickRoot>,
    pub entries: Vec<DirectoryEntryItem>,
}

const MAX_COVER_FILE_BYTES: u64 = 1_600_000;
const MAX_COVER_BATCH_IDS: usize = 24;

fn encode_base64_rfc4648(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    let mut chunks = bytes.chunks_exact(3);
    for chunk in &mut chunks {
        let b0 = chunk[0];
        let b1 = chunk[1];
        let b2 = chunk[2];
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        out.push(TABLE[(b2 & 0x3f) as usize] as char);
    }
    match chunks.remainder() {
        [b0] => {
            out.push(TABLE[(b0 >> 2) as usize] as char);
            out.push(TABLE[((b0 & 0x03) << 4) as usize] as char);
            out.push('=');
            out.push('=');
        }
        [b0, b1] => {
            out.push(TABLE[(b0 >> 2) as usize] as char);
            out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
            out.push(TABLE[((b1 & 0x0f) << 2) as usize] as char);
            out.push('=');
        }
        _ => {}
    }
    out
}

fn cover_mime_for_path(path: &std::path::Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => Some("image/jpeg"),
        "png" => Some("image/png"),
        "bmp" => Some("image/bmp"),
        "webp" => Some("image/webp"),
        "ico" => Some("image/x-icon"),
        _ => None,
    }
}

fn encode_cover_data_url(path: &std::path::Path, bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() || (bytes.len() as u64) > MAX_COVER_FILE_BYTES {
        return None;
    }
    let mime = cover_mime_for_path(path)?;
    let b64 = encode_base64_rfc4648(bytes);
    Some(format!("data:{mime};base64,{b64}"))
}

fn is_valid_cover_file(path: &std::path::Path) -> bool {
    std::fs::metadata(path)
        .map(|m| m.is_file() && m.len() > 0 && m.len() <= MAX_COVER_FILE_BYTES)
        .unwrap_or(false)
}

fn read_bounded_cover_data_url(path: &std::path::Path) -> Option<String> {
    let _mime = cover_mime_for_path(path)?;
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_COVER_FILE_BYTES {
        return None;
    }
    use std::io::Read;
    let file = std::fs::File::open(path).ok()?;
    let mut buf = Vec::with_capacity(meta.len() as usize);
    file.take(MAX_COVER_FILE_BYTES + 1)
        .read_to_end(&mut buf)
        .ok()?;
    encode_cover_data_url(path, &buf)
}

pub fn resolve_steam_cover_path(
    steam_roots: &[std::path::PathBuf],
    appid: &str,
) -> Option<std::path::PathBuf> {
    let appid = appid.trim();
    if appid.is_empty() {
        return None;
    }

    for root in steam_roots {
        let cache_dir = root.join("appcache").join("librarycache");
        if !cache_dir.is_dir() {
            continue;
        }
        let app_dir = cache_dir.join(appid);
        let direct_candidates = [
            app_dir.join("header.jpg"),
            app_dir.join("library_header.jpg"),
            app_dir.join("library_600x900.jpg"),
            app_dir.join("library_capsule.jpg"),
            cache_dir.join(format!("{appid}_header.jpg")),
            cache_dir.join(format!("{appid}_library_600x900.jpg")),
        ];
        for cand in direct_candidates {
            if is_valid_cover_file(&cand) {
                return Some(cand);
            }
        }

        if app_dir.is_dir() {
            let mut best: Option<(i32, std::path::PathBuf)> = None;
            let mut consider_file = |file_path: std::path::PathBuf, nested: bool| {
                let Some(fname) = file_path.file_name().and_then(|s| s.to_str()) else {
                    return;
                };
                let lower = fname.to_ascii_lowercase();
                let is_img =
                    lower.ends_with(".jpg") || lower.ends_with(".jpeg") || lower.ends_with(".png");
                if !is_img
                    || lower.contains("blur")
                    || lower.contains("logo")
                    || lower.contains("icon")
                    || !is_valid_cover_file(&file_path)
                {
                    return;
                }
                let mut score: i32 = if lower == "header.jpg" || lower == "library_header.jpg" {
                    100
                } else if lower.contains("header") {
                    90
                } else if lower.contains("600x900") {
                    85
                } else if lower.contains("capsule") {
                    80
                } else {
                    20
                };
                if !nested {
                    score += 2;
                }
                let replace = match &best {
                    None => true,
                    Some((best_score, best_path)) => {
                        score > *best_score || (score == *best_score && file_path < *best_path)
                    }
                };
                if replace {
                    best = Some((score, file_path));
                }
            };

            if let Ok(entries) = std::fs::read_dir(&app_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_dir() {
                        if let Ok(sub_entries) = std::fs::read_dir(&path) {
                            for sub_entry in sub_entries.flatten() {
                                let sub_path = sub_entry.path();
                                if sub_path.is_file() {
                                    consider_file(sub_path, true);
                                }
                            }
                        }
                    } else if path.is_file() {
                        consider_file(path, false);
                    }
                }
            }

            if let Some((_, chosen)) = best {
                return Some(chosen);
            }
        }
    }

    None
}

pub fn resolve_epic_cover_path(install_location: &std::path::Path) -> Option<std::path::PathBuf> {
    if !install_location.is_dir() {
        return None;
    }

    let fast_paths = [
        install_location.join("SplashScreen.png"),
        install_location
            .join("EasyAntiCheat")
            .join("SplashScreen.png"),
        install_location.join("Splash.bmp"),
        install_location.join("Cover.png"),
        install_location.join("header.jpg"),
    ];
    for cand in fast_paths {
        if is_valid_cover_file(&cand) {
            return Some(cand);
        }
    }

    let mut queue: std::collections::VecDeque<(std::path::PathBuf, usize, bool)> =
        std::collections::VecDeque::new();
    queue.push_back((install_location.to_path_buf(), 0, false));

    let mut visited_dirs: usize = 0;
    let mut best: Option<(i32, std::path::PathBuf)> = None;

    while let Some((dir, depth, under_engine)) = queue.pop_front() {
        if visited_dirs >= 120 {
            break;
        }
        let Ok(read_dir) = std::fs::read_dir(&dir) else {
            continue;
        };
        visited_dirs += 1;

        let mut child_dirs: Vec<(i32, std::path::PathBuf, bool)> = Vec::new();
        for entry in read_dir.flatten() {
            let path = entry.path();
            let Some(name_str) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            let lower = name_str.to_ascii_lowercase();

            if path.is_dir() {
                if depth < 4 {
                    let is_engine = under_engine || lower == "engine";
                    let dir_prio = if lower == "easyanticheat" || lower.contains("splash") {
                        0
                    } else if lower == "content" || lower == "resources" {
                        1
                    } else if is_engine {
                        3
                    } else {
                        2
                    };
                    child_dirs.push((dir_prio, path, is_engine));
                }
            } else if path.is_file() {
                let base_score: Option<i32> = if lower == "splashscreen.png" {
                    Some(100)
                } else if lower == "splash.bmp" {
                    Some(92)
                } else if lower.contains("splash")
                    && (lower.ends_with(".png")
                        || lower.ends_with(".jpg")
                        || lower.ends_with(".jpeg")
                        || lower.ends_with(".bmp"))
                {
                    Some(80)
                } else if lower.contains("cover")
                    && (lower.ends_with(".png")
                        || lower.ends_with(".jpg")
                        || lower.ends_with(".jpeg"))
                {
                    Some(74)
                } else if lower.contains("header")
                    && (lower.ends_with(".jpg")
                        || lower.ends_with(".jpeg")
                        || lower.ends_with(".png"))
                {
                    Some(70)
                } else {
                    None
                };

                if let Some(mut score) = base_score {
                    if !is_valid_cover_file(&path) {
                        continue;
                    }
                    if under_engine {
                        score -= 20;
                    }
                    if lower.contains("editor") {
                        score -= 10;
                    }
                    score -= depth as i32;

                    let replace = match &best {
                        None => true,
                        Some((best_score, best_path)) => {
                            score > *best_score || (score == *best_score && path < *best_path)
                        }
                    };
                    if replace {
                        best = Some((score, path));
                    }
                }
            }
        }

        child_dirs.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
        for (_, sub_path, is_engine) in child_dirs {
            queue.push_back((sub_path, depth + 1, is_engine));
        }
    }

    best.map(|(_, p)| p)
}

fn extract_vdf_quoted_pair(line: &str) -> Option<(String, String)> {
    let mut parts: Vec<String> = Vec::with_capacity(2);
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '"' {
            let mut buf = String::new();
            while let Some(inner) = chars.next() {
                if inner == '\\' {
                    if let Some(next_ch) = chars.next() {
                        buf.push(next_ch);
                    }
                } else if inner == '"' {
                    break;
                } else {
                    buf.push(inner);
                }
            }
            parts.push(buf);
            if parts.len() == 2 {
                return Some((parts.remove(0), parts.remove(0)));
            }
        }
    }
    None
}

pub fn parse_steam_library_folders_vdf(raw: &str) -> Vec<std::path::PathBuf> {
    let mut folders: Vec<std::path::PathBuf> = Vec::new();
    for line in raw.lines() {
        let Some((key, val)) = extract_vdf_quoted_pair(line) else {
            continue;
        };
        let is_legacy_entry = key.chars().all(|c| c.is_ascii_digit())
            && (val.contains(":\\") || val.contains(":/") || val.starts_with('/'));
        if (key.eq_ignore_ascii_case("path") || is_legacy_entry) && !val.trim().is_empty() {
            let pb = std::path::PathBuf::from(val.trim());
            if !folders
                .iter()
                .any(|existing| existing.to_string_lossy().eq_ignore_ascii_case(&pb.to_string_lossy()))
            {
                folders.push(pb);
            }
        }
    }
    folders
}

pub fn parse_steam_acf_manifest(raw: &str) -> Option<GameLibraryEntry> {
    let mut appid: Option<String> = None;
    let mut name: Option<String> = None;
    let mut last_played: Option<u64> = None;
    let mut last_updated: Option<u64> = None;

    for line in raw.lines() {
        let Some((key, val)) = extract_vdf_quoted_pair(line) else {
            continue;
        };
        if key.eq_ignore_ascii_case("appid") && !val.trim().is_empty() {
            appid = Some(val.trim().to_string());
        } else if key.eq_ignore_ascii_case("name") && !val.trim().is_empty() {
            name = Some(val.trim().to_string());
        } else if key.eq_ignore_ascii_case("LastPlayed") {
            last_played = val.trim().parse::<u64>().ok().filter(|&v| v > 0);
        } else if key.eq_ignore_ascii_case("LastUpdated") {
            last_updated = val.trim().parse::<u64>().ok().filter(|&v| v > 0);
        }
    }

    let appid = appid?;
    let title = name?;
    if appid == "228980" || title.eq_ignore_ascii_case("Steamworks Common Redistributables") {
        return None;
    }

    Some(GameLibraryEntry {
        id: format!("steam:{appid}"),
        title,
        store: "Steam".to_string(),
        launch_uri: format!("steam://rungameid/{appid}"),
        last_played: last_played.or(last_updated),
        is_running: false,
        hwnd: None,
        has_cover: false,
        cover_path: None,
        removable: false,
    })
}

pub fn parse_epic_manifest_item(raw: &str) -> Option<GameLibraryEntry> {
    let v: serde_json::Value = serde_json::from_str(raw).ok()?;
    let title = v.get("DisplayName")?.as_str()?.trim().to_string();
    let ns = v.get("CatalogNamespace")?.as_str()?.trim();
    let item_id = v.get("CatalogItemId")?.as_str()?.trim();
    let app_name = v.get("AppName")?.as_str()?.trim();

    if title.is_empty() || ns.is_empty() || item_id.is_empty() || app_name.is_empty() {
        return None;
    }
    if let Some(main_id) = v.get("MainGameCatalogItemId").and_then(|m| m.as_str()) {
        if !main_id.trim().is_empty() && main_id.trim() != item_id {
            return None;
        }
    }

    let cover_path = v
        .get("InstallLocation")
        .and_then(|loc| loc.as_str())
        .map(str::trim)
        .filter(|loc| !loc.is_empty())
        .and_then(|loc| resolve_epic_cover_path(std::path::Path::new(loc)))
        .map(|p| p.to_string_lossy().to_string());
    let has_cover = cover_path.is_some();

    Some(GameLibraryEntry {
        id: format!("epic:{app_name}"),
        title,
        store: "Epic".to_string(),
        launch_uri: format!(
            "com.epicgames.launcher://apps/{ns}%3A{item_id}%3A{app_name}?action=launch&silent=true"
        ),
        last_played: None,
        is_running: false,
        hwnd: None,
        has_cover,
        cover_path,
        removable: false,
    })
}

fn couchcord_data_dir() -> Option<std::path::PathBuf> {
    std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("HOME"))
        .ok()
        .map(|base| std::path::PathBuf::from(base).join("CouchCord"))
}

fn games_cache_file_path() -> Option<std::path::PathBuf> {
    couchcord_data_dir().map(|dir| dir.join("games_cache.json"))
}

fn custom_games_file_path() -> Option<std::path::PathBuf> {
    couchcord_data_dir().map(|dir| dir.join("custom_games.json"))
}

fn game_covers_cache_dir() -> Option<std::path::PathBuf> {
    couchcord_data_dir().map(|dir| dir.join("covers"))
}

fn sanitize_cover_key(id: &str) -> String {
    id.chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect()
}

fn find_cached_cover_in_dir(covers_dir: &std::path::Path, id: &str) -> Option<std::path::PathBuf> {
    let key = sanitize_cover_key(id);
    for ext in ["jpg", "jpeg", "png", "webp", "bmp"] {
        let cand = covers_dir.join(format!("{key}.{ext}"));
        if is_valid_cover_file(&cand) {
            return Some(cand);
        }
    }
    None
}

pub fn clean_game_title_for_search(raw: &str) -> String {
    let replaced = raw
        .replace(['™', '®', '©'], "")
        .replace("(TM)", "")
        .replace("(R)", "")
        .replace(['_', '.'], " ");
    let mut words: Vec<&str> = replaced.split_whitespace().collect();
    while let Some(last) = words.last() {
        let lower = last.to_ascii_lowercase();
        if matches!(lower.as_str(), "exe" | "win64" | "win32" | "x64" | "x86" | "shipping" | "launcher") {
            words.pop();
        } else {
            break;
        }
    }
    words.join(" ").trim().to_string()
}

fn url_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn detect_image_extension(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() < 16 || (bytes.len() as u64) > MAX_COVER_FILE_BYTES {
        return None;
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
        Some("png")
    } else if &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else if bytes.starts_with(b"BM") {
        Some("bmp")
    } else {
        None
    }
}

fn http_get_bytes(url: &str, max_bytes: usize) -> Option<Vec<u8>> {
    let mut cmd = {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let mut c = std::process::Command::new("curl.exe");
            c.creation_flags(CREATE_NO_WINDOW);
            c
        }
        #[cfg(not(target_os = "windows"))]
        {
            std::process::Command::new("curl")
        }
    };
    let output = cmd
        .args([
            "--silent",
            "--show-error",
            "--location",
            "--fail",
            "--max-time",
            "6",
            "--user-agent",
            "CouchCord/0.2 (GameCoverLookup)",
            url,
        ])
        .output()
        .ok()?;
    if !output.status.success() || output.stdout.is_empty() || output.stdout.len() > max_bytes {
        return None;
    }
    Some(output.stdout)
}

fn title_match_score(query: &str, candidate: &str) -> i32 {
    let q = clean_game_title_for_search(query).to_ascii_lowercase();
    let c = clean_game_title_for_search(candidate).to_ascii_lowercase();
    if q.is_empty() || c.is_empty() {
        return 0;
    }
    if q == c {
        return 1000;
    }
    let mut score = 0i32;
    if c.starts_with(&q) || q.starts_with(&c) {
        score += 400;
    } else if c.contains(&q) {
        score += 220;
    }
    let q_words: Vec<&str> = q.split_whitespace().collect();
    for w in &q_words {
        if c.split_whitespace().any(|cw| cw == *w) {
            score += 90;
        }
    }
    if c.contains("soundtrack") || c.contains("dlc") || c.contains("artbook") || c.contains("demo") {
        score -= 180;
    }
    score
}

fn download_and_cache_image(covers_dir: &std::path::Path, id: &str, url: &str) -> Option<std::path::PathBuf> {
    let bytes = http_get_bytes(url, MAX_COVER_FILE_BYTES as usize)?;
    let ext = detect_image_extension(&bytes)?;
    let _ = std::fs::create_dir_all(covers_dir);
    let key = sanitize_cover_key(id);
    for old_ext in ["jpg", "jpeg", "png", "webp", "bmp"] {
        let old = covers_dir.join(format!("{key}.{old_ext}"));
        if old.is_file() {
            let _ = std::fs::remove_file(old);
        }
    }
    let dest = covers_dir.join(format!("{key}.{ext}"));
    std::fs::write(&dest, &bytes).ok()?;
    Some(dest)
}

fn resolve_local_exe_cover(exe_path: &std::path::Path) -> Option<std::path::PathBuf> {
    let parent = exe_path.parent()?;
    resolve_epic_cover_path(parent).or_else(|| parent.parent().and_then(resolve_epic_cover_path))
}

fn fetch_and_cache_web_cover_to_dir(
    covers_dir: &std::path::Path,
    id: &str,
    title: &str,
    exe_hint: Option<&std::path::Path>,
) -> Option<std::path::PathBuf> {
    if let Some(exe) = exe_hint {
        if let Some(local) = resolve_local_exe_cover(exe) {
            if is_valid_cover_file(&local) {
                return Some(local);
            }
        }
    }

    let cleaned = clean_game_title_for_search(title);
    if cleaned.len() < 2 {
        return None;
    }
    let encoded = url_encode_component(&cleaned);

    // 1. Steam Store Search API (keyless, fast CDN artwork)
    let steam_search_url =
        format!("https://store.steampowered.com/api/storesearch/?term={encoded}&l=english&cc=us");
    if let Some(raw) = http_get_bytes(&steam_search_url, 260_000) {
        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&raw) {
            if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                let best = items
                    .iter()
                    .filter_map(|item| {
                        let name = item.get("name")?.as_str()?;
                        let app_id = item.get("id")?.as_u64()?;
                        let score = title_match_score(&cleaned, name);
                        let tiny = item.get("tiny_image").and_then(|t| t.as_str()).map(|s| s.to_string());
                        Some((score, app_id, tiny))
                    })
                    .max_by_key(|(s, _, _)| *s);
                if let Some((score, app_id, tiny)) = best {
                    if score >= 90 {
                        let candidates = [
                            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/library_600x900.jpg"),
                            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/header.jpg"),
                            tiny.unwrap_or_default(),
                        ];
                        for url in candidates {
                            if url.starts_with("https://") {
                                if let Some(saved) = download_and_cache_image(covers_dir, id, &url) {
                                    return Some(saved);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. GOG Catalog Search API (keyless, handles non-Steam PC & classic releases)
    let gog_url = format!("https://catalog.gog.com/v1/catalog?query=like:{encoded}&limit=6");
    if let Some(raw) = http_get_bytes(&gog_url, 320_000) {
        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&raw) {
            if let Some(products) = json.get("products").and_then(|v| v.as_array()) {
                let best = products
                    .iter()
                    .filter_map(|prod| {
                        let name = prod.get("title")?.as_str()?;
                        let score = title_match_score(&cleaned, name);
                        let v_img = prod.get("coverVertical").and_then(|v| v.as_str()).map(|s| s.to_string());
                        let h_img = prod.get("coverHorizontal").and_then(|v| v.as_str()).map(|s| s.to_string());
                        Some((score, v_img, h_img))
                    })
                    .max_by_key(|(s, _, _)| *s);
                if let Some((score, v_img, h_img)) = best {
                    if score >= 90 {
                        for raw_url in [v_img, h_img].into_iter().flatten() {
                            let resolved = raw_url.replace("{formatter}", "");
                            if resolved.starts_with("https://") {
                                if let Some(saved) = download_and_cache_image(covers_dir, id, &resolved) {
                                    return Some(saved);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. Wikipedia MediaWiki API (keyless broad coverage: emulators, indie, itch.io, Blizzard, Riot, etc.)
    let wiki_q = url_encode_component(&format!("{cleaned} video game"));
    let wiki_url = format!(
        "https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch={wiki_q}&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=600&format=json"
    );
    if let Some(raw) = http_get_bytes(&wiki_url, 260_000) {
        if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&raw) {
            if let Some(pages) = json
                .get("query")
                .and_then(|q| q.get("pages"))
                .and_then(|p| p.as_object())
            {
                let best = pages
                    .values()
                    .filter_map(|page| {
                        let page_title = page.get("title")?.as_str()?;
                        let thumb = page
                            .get("thumbnail")
                            .and_then(|t| t.get("source"))
                            .and_then(|s| s.as_str())?;
                        let score = title_match_score(&cleaned, page_title);
                        Some((score, thumb.to_string()))
                    })
                    .max_by_key(|(s, _)| *s);
                if let Some((score, thumb_url)) = best {
                    if score >= 80 && thumb_url.starts_with("https://") {
                        if let Some(saved) = download_and_cache_image(covers_dir, id, &thumb_url) {
                            return Some(saved);
                        }
                    }
                }
            }
        }
    }

    None
}

fn load_custom_games_from(path: &std::path::Path) -> Vec<GameLibraryEntry> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<GameLibraryEntry>>(&raw).ok())
        .unwrap_or_default()
        .into_iter()
        .map(|mut e| {
            e.removable = true;
            if e.store.trim().is_empty() {
                e.store = "Custom".to_string();
            }
            e
        })
        .collect()
}

fn save_custom_games_to(path: &std::path::Path, games: &[GameLibraryEntry]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed creating data dir: {e}"))?;
    }
    let json =
        serde_json::to_string_pretty(games).map_err(|e| format!("Failed serializing custom games: {e}"))?;
    std::fs::write(path, json).map_err(|e| format!("Failed saving custom games: {e}"))
}

fn is_launchable_game_path(path: &std::path::Path) -> bool {
    let Some(ext) = path.extension().and_then(|s| s.to_str()) else {
        return false;
    };
    let lower_ext = ext.to_ascii_lowercase();
    if !matches!(lower_ext.as_str(), "exe" | "lnk" | "url" | "bat" | "cmd") {
        return false;
    }
    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    !is_protected_process_name(&file_name)
        && !matches!(
            file_name.as_str(),
            "cmd.exe" | "powershell.exe" | "pwsh.exe" | "conhost.exe" | "systemsettings.exe"
        )
}

fn derive_custom_game_id(exe_path: &str) -> String {
    let norm = exe_path.trim().to_ascii_lowercase();
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in norm.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let stem = std::path::Path::new(exe_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("game");
    let slug: String = stem
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .take(18)
        .collect::<String>()
        .to_ascii_lowercase();
    let slug = if slug.is_empty() { "game".to_string() } else { slug };
    format!("custom:{slug}-{hash:08x}")
}

fn derive_custom_game_title(title: Option<&str>, exe_path: &str) -> String {
    let supplied = title.unwrap_or("").trim();
    if !supplied.is_empty() {
        return supplied.to_string();
    }
    let stem = std::path::Path::new(exe_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Custom Game");
    let cleaned = clean_game_title_for_search(stem);
    if cleaned.is_empty() {
        stem.to_string()
    } else {
        cleaned
    }
}

pub fn add_custom_game_entry(
    custom_file: &std::path::Path,
    covers_dir: &std::path::Path,
    title: Option<String>,
    exe_path: String,
    fetch_web_cover: bool,
) -> Result<GameLibraryEntry, String> {
    let normalized = exe_path.trim().trim_matches('"').to_string();
    if normalized.is_empty() {
        return Err("Select a game executable file first".to_string());
    }
    let path_obj = std::path::Path::new(&normalized);
    if !path_obj.is_file() {
        return Err("Executable file does not exist".to_string());
    }
    if !is_launchable_game_path(path_obj) {
        return Err("Unsupported file type (choose .exe, .lnk, .url, .bat, or .cmd)".to_string());
    }

    let final_title = derive_custom_game_title(title.as_deref(), &normalized);
    let id = derive_custom_game_id(&normalized);
    let cover_path = if fetch_web_cover {
        fetch_and_cache_web_cover_to_dir(covers_dir, &id, &final_title, Some(path_obj))
            .map(|p| p.to_string_lossy().to_string())
    } else {
        resolve_local_exe_cover(path_obj)
            .filter(|p| is_valid_cover_file(p))
            .map(|p| p.to_string_lossy().to_string())
    };
    let has_cover = cover_path.is_some();

    let entry = GameLibraryEntry {
        id: id.clone(),
        title: final_title,
        store: "Custom".to_string(),
        launch_uri: normalized,
        last_played: None,
        is_running: false,
        hwnd: None,
        has_cover,
        cover_path,
        removable: true,
    };

    let mut list = load_custom_games_from(custom_file);
    list.retain(|e| e.id != id && !e.launch_uri.eq_ignore_ascii_case(&entry.launch_uri));
    list.push(entry.clone());
    save_custom_games_to(custom_file, &list)?;
    Ok(entry)
}

pub fn add_custom_game(title: Option<String>, exe_path: String) -> Result<GameLibraryEntry, String> {
    let custom_file =
        custom_games_file_path().ok_or_else(|| "Unable to resolve CouchCord data directory".to_string())?;
    let covers_dir =
        game_covers_cache_dir().ok_or_else(|| "Unable to resolve cover cache directory".to_string())?;
    add_custom_game_entry(&custom_file, &covers_dir, title, exe_path, true)
}

pub fn remove_custom_game_entry(
    custom_file: &std::path::Path,
    covers_dir: &std::path::Path,
    id: &str,
) -> Result<(), String> {
    let mut list = load_custom_games_from(custom_file);
    let before = list.len();
    list.retain(|e| e.id != id);
    if list.len() == before {
        return Err("Custom game entry not found".to_string());
    }
    save_custom_games_to(custom_file, &list)?;
    let key = sanitize_cover_key(id);
    for ext in ["jpg", "jpeg", "png", "webp", "bmp"] {
        let p = covers_dir.join(format!("{key}.{ext}"));
        if p.is_file() {
            let _ = std::fs::remove_file(p);
        }
    }
    Ok(())
}

pub fn remove_custom_game(id: &str) -> Result<(), String> {
    let custom_file =
        custom_games_file_path().ok_or_else(|| "Unable to resolve CouchCord data directory".to_string())?;
    let covers_dir =
        game_covers_cache_dir().ok_or_else(|| "Unable to resolve cover cache directory".to_string())?;
    remove_custom_game_entry(&custom_file, &covers_dir, id)
}

pub fn refresh_game_cover(id: &str) -> Result<Option<String>, String> {
    let covers_dir =
        game_covers_cache_dir().ok_or_else(|| "Unable to resolve cover cache directory".to_string())?;

    let mut target_title: Option<String> = None;
    let mut exe_hint: Option<std::path::PathBuf> = None;

    if let Some(custom_file) = custom_games_file_path() {
        let list = load_custom_games_from(&custom_file);
        if let Some(found) = list.iter().find(|e| e.id == id) {
            target_title = Some(found.title.clone());
            let p = std::path::PathBuf::from(&found.launch_uri);
            if p.is_file() {
                exe_hint = Some(p);
            }
        }
    }

    if target_title.is_none() {
        if let Some(cache_file) = games_cache_file_path() {
            if let Ok(raw) = std::fs::read_to_string(&cache_file) {
                if let Ok(list) = serde_json::from_str::<Vec<GameLibraryEntry>>(&raw) {
                    if let Some(found) = list.iter().find(|e| e.id == id) {
                        target_title = Some(found.title.clone());
                    }
                }
            }
        }
    }

    let Some(title) = target_title else {
        return Ok(None);
    };

    let Some(saved_path) =
        fetch_and_cache_web_cover_to_dir(&covers_dir, id, &title, exe_hint.as_deref())
    else {
        return Ok(None);
    };

    let saved_str = saved_path.to_string_lossy().to_string();
    if let Some(custom_file) = custom_games_file_path() {
        let mut list = load_custom_games_from(&custom_file);
        let mut changed = false;
        for e in &mut list {
            if e.id == id {
                e.cover_path = Some(saved_str.clone());
                e.has_cover = true;
                changed = true;
            }
        }
        if changed {
            let _ = save_custom_games_to(&custom_file, &list);
        }
    }
    if let Some(cache_file) = games_cache_file_path() {
        if let Ok(raw) = std::fs::read_to_string(&cache_file) {
            if let Ok(mut list) = serde_json::from_str::<Vec<GameLibraryEntry>>(&raw) {
                let mut changed = false;
                for e in &mut list {
                    if e.id == id {
                        e.cover_path = Some(saved_str.clone());
                        e.has_cover = true;
                        changed = true;
                    }
                }
                if changed {
                    if let Ok(json) = serde_json::to_string_pretty(&list) {
                        let _ = std::fs::write(cache_file, json);
                    }
                }
            }
        }
    }

    Ok(read_bounded_cover_data_url(&saved_path))
}

fn collect_quick_roots() -> Vec<DirectoryQuickRoot> {
    let mut roots: Vec<DirectoryQuickRoot> = Vec::new();
    let mut push_unique = |label: String, path: std::path::PathBuf| {
        if !path.is_dir() {
            return;
        }
        let s = path.to_string_lossy().to_string();
        if !roots.iter().any(|r| r.path.eq_ignore_ascii_case(&s)) {
            roots.push(DirectoryQuickRoot { label, path: s });
        }
    };

    #[cfg(target_os = "windows")]
    {
        for letter in b'C'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            let p = std::path::PathBuf::from(&drive);
            if p.is_dir() {
                push_unique(format!("Drive {}:", letter as char), p);
            }
        }
        for (label, candidate) in [
            ("Games (C:)", std::path::PathBuf::from(r"C:\Games")),
            ("Games (D:)", std::path::PathBuf::from(r"D:\Games")),
            ("XboxGames", std::path::PathBuf::from(r"C:\XboxGames")),
            ("Program Files", std::path::PathBuf::from(r"C:\Program Files")),
            (
                "Program Files (x86)",
                std::path::PathBuf::from(r"C:\Program Files (x86)"),
            ),
        ] {
            push_unique(label.to_string(), candidate);
        }
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let home = std::path::PathBuf::from(profile);
            push_unique("Desktop".to_string(), home.join("Desktop"));
            push_unique("Downloads".to_string(), home.join("Downloads"));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let h = std::path::PathBuf::from(&home);
            push_unique("Games".to_string(), h.join("Games"));
            push_unique("Desktop".to_string(), h.join("Desktop"));
            push_unique("Downloads".to_string(), h.join("Downloads"));
            push_unique("Home".to_string(), h);
        }
        push_unique("Root /".to_string(), std::path::PathBuf::from("/"));
    }

    roots
}

pub fn browse_game_directory(path: Option<String>) -> Result<DirectoryListing, String> {
    let quick_roots = collect_quick_roots();
    let target_path = match path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(raw) => {
            let p = std::path::PathBuf::from(raw);
            if p.is_dir() {
                p
            } else if let Some(parent) = p.parent().filter(|pp| pp.is_dir()) {
                parent.to_path_buf()
            } else {
                quick_roots
                    .first()
                    .map(|r| std::path::PathBuf::from(&r.path))
                    .unwrap_or_else(|| std::path::PathBuf::from("."))
            }
        }
        None => quick_roots
            .iter()
            .find(|r| r.label.contains("Games") || r.label == "Desktop")
            .or_else(|| quick_roots.first())
            .map(|r| std::path::PathBuf::from(&r.path))
            .unwrap_or_else(|| std::path::PathBuf::from(".")),
    };

    let parent_path = target_path
        .parent()
        .filter(|p| p.is_dir() && *p != target_path)
        .map(|p| p.to_string_lossy().to_string());

    let read_dir = std::fs::read_dir(&target_path)
        .map_err(|e| format!("Cannot read folder {}: {e}", target_path.display()))?;

    let mut dirs: Vec<DirectoryEntryItem> = Vec::new();
    let mut files: Vec<DirectoryEntryItem> = Vec::new();

    for entry in read_dir.flatten() {
        let p = entry.path();
        let Some(name) = p.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if lower.starts_with('$')
            || lower.starts_with('.')
            || matches!(
                lower.as_str(),
                "system volume information" | "recovery" | "windows" | "perflogs"
            )
        {
            continue;
        }
        if p.is_dir() {
            dirs.push(DirectoryEntryItem {
                name,
                path: p.to_string_lossy().to_string(),
                is_dir: true,
                is_launchable: false,
            });
        } else if p.is_file() && is_launchable_game_path(&p) {
            files.push(DirectoryEntryItem {
                name,
                path: p.to_string_lossy().to_string(),
                is_dir: false,
                is_launchable: true,
            });
        }
    }

    dirs.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
    files.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));

    let mut entries = dirs;
    entries.extend(files);
    entries.truncate(240);

    Ok(DirectoryListing {
        current_path: target_path.to_string_lossy().to_string(),
        parent_path,
        quick_roots,
        entries,
    })
}

#[cfg(target_os = "windows")]
fn scan_steam_and_epic_manifests() -> Vec<GameLibraryEntry> {
    use std::path::PathBuf;
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};

    let mut entries: Vec<GameLibraryEntry> = Vec::new();

    // 1. Steam libraryfolders.vdf + appmanifest_*.acf
    let reg_steam = unsafe {
        read_reg_string(HKEY_CURRENT_USER, r"Software\Valve\Steam", Some("SteamPath")).or_else(
            || {
                read_reg_string(
                    HKEY_LOCAL_MACHINE,
                    r"SOFTWARE\WOW6432Node\Valve\Steam",
                    Some("InstallPath"),
                )
            },
        )
    };
    let mut steam_roots: Vec<PathBuf> = Vec::new();
    for cand in reg_steam.into_iter().map(PathBuf::from).chain([
        PathBuf::from(r"C:\Program Files (x86)\Steam"),
        PathBuf::from(r"C:\Program Files\Steam"),
    ]) {
        if cand.is_dir()
            && !steam_roots
                .iter()
                .any(|p| p.to_string_lossy().eq_ignore_ascii_case(&cand.to_string_lossy()))
        {
            steam_roots.push(cand);
        }
    }

    let mut library_folders: Vec<PathBuf> = Vec::new();
    for root in &steam_roots {
        let vdf = root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(raw) = std::fs::read_to_string(&vdf) {
            for folder in parse_steam_library_folders_vdf(&raw) {
                if !library_folders
                    .iter()
                    .any(|p| p.to_string_lossy().eq_ignore_ascii_case(&folder.to_string_lossy()))
                {
                    library_folders.push(folder);
                }
            }
        }
        if !library_folders
            .iter()
            .any(|p| p.to_string_lossy().eq_ignore_ascii_case(&root.to_string_lossy()))
        {
            library_folders.push(root.clone());
        }
    }

    let mut steam_cover_roots = steam_roots.clone();
    for folder in &library_folders {
        if !steam_cover_roots
            .iter()
            .any(|p| p.to_string_lossy().eq_ignore_ascii_case(&folder.to_string_lossy()))
        {
            steam_cover_roots.push(folder.clone());
        }
    }

    for folder in library_folders {
        let steamapps = folder.join("steamapps");
        let Ok(read_dir) = std::fs::read_dir(&steamapps) else {
            continue;
        };
        for item in read_dir.flatten() {
            let fname = item.file_name();
            let fname_str = fname.to_string_lossy();
            if fname_str.starts_with("appmanifest_") && fname_str.ends_with(".acf") {
                if let Ok(raw) = std::fs::read_to_string(item.path()) {
                    if let Some(mut entry) = parse_steam_acf_manifest(&raw) {
                        if !entries.iter().any(|e| e.id == entry.id) {
                            if let Some(appid) = entry.id.strip_prefix("steam:") {
                                if let Some(cover) =
                                    resolve_steam_cover_path(&steam_cover_roots, appid)
                                {
                                    entry.cover_path = Some(cover.to_string_lossy().to_string());
                                    entry.has_cover = true;
                                }
                            }
                            entries.push(entry);
                        }
                    }
                }
            }
        }
    }

    // 2. Epic Games manifests (*.item)
    let epic_dir = std::env::var("ProgramData")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from(r"C:\ProgramData"))
        .join("Epic")
        .join("EpicGamesLauncher")
        .join("Data")
        .join("Manifests");
    if let Ok(read_dir) = std::fs::read_dir(&epic_dir) {
        for item in read_dir.flatten() {
            let path = item.path();
            if path.extension().and_then(|s| s.to_str()) == Some("item") {
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    if let Some(entry) = parse_epic_manifest_item(&raw) {
                        if !entries.iter().any(|e| e.id == entry.id) {
                            entries.push(entry);
                        }
                    }
                }
            }
        }
    }

    for extra in scan_additional_storefronts_and_emulators() {
        if !entries.iter().any(|e| e.id == extra.id) {
            entries.push(extra);
        }
    }

    entries
}

fn scan_additional_storefronts_and_emulators() -> Vec<GameLibraryEntry> {
    let mut entries = Vec::new();
    #[cfg(target_os = "windows")]
    {
        // 1. GOG Galaxy Games
        let gog_common = std::path::Path::new(r"C:\Program Files (x86)\GOG Galaxy\Games");
        if let Ok(read_dir) = std::fs::read_dir(gog_common) {
            for item in read_dir.flatten() {
                if item.path().is_dir() {
                    let title = item.file_name().to_string_lossy().to_string();
                    let id = format!("gog:{}", sanitize_id(&title));
                    if let Some(exe) = find_executable_in_dir(&item.path()) {
                        entries.push(GameLibraryEntry {
                            id,
                            title,
                            store: "GOG".to_string(),
                            launch_uri: format!("file:///{}", exe.to_string_lossy().replace('\\', "/")),
                            last_played: None,
                            is_running: false,
                            hwnd: None,
                            has_cover: false,
                            cover_path: None,
                            removable: false,
                        });
                    }
                }
            }
        }

        // 2. RetroArch Playlists (*.lpl)
        if let Ok(appdata) = std::env::var("APPDATA") {
            let playlists_dir = std::path::Path::new(&appdata).join("RetroArch").join("playlists");
            if let Ok(read_dir) = std::fs::read_dir(playlists_dir) {
                for item in read_dir.flatten() {
                    let path = item.path();
                    if path.extension().and_then(|s| s.to_str()) == Some("lpl") {
                        if let Ok(raw) = std::fs::read_to_string(&path) {
                            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                                if let Some(items) = json.get("items").and_then(|i| i.as_array()) {
                                    for entry_val in items {
                                        if let Some(name) = entry_val.get("label").and_then(|l| l.as_str()) {
                                            if let Some(path_str) = entry_val.get("path").and_then(|p| p.as_str()) {
                                                let id = format!("emulator:{}", sanitize_id(name));
                                                entries.push(GameLibraryEntry {
                                                    id,
                                                    title: name.to_string(),
                                                    store: "Emulators".to_string(),
                                                    launch_uri: path_str.to_string(),
                                                    last_played: None,
                                                    is_running: false,
                                                    hwnd: None,
                                                    has_cover: false,
                                                    cover_path: None,
                                                    removable: false,
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    entries
}

fn sanitize_id(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect()
}

fn find_executable_in_dir(dir: &std::path::Path) -> Option<std::path::PathBuf> {
    if let Ok(read_dir) = std::fs::read_dir(dir) {
        for item in read_dir.flatten() {
            let path = item.path();
            if path.is_file() && path.extension().and_then(|s| s.to_str()) == Some("exe") {
                return Some(path);
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn scan_steam_and_epic_manifests() -> Vec<GameLibraryEntry> {
    Vec::new()
}

pub fn scan_game_library(self_hwnd: isize, force_refresh: bool) -> Vec<GameLibraryEntry> {
    let last_ext = platform::last_external_hwnd();
    let running_apps = list_running_apps(self_hwnd, last_ext);

    let mut entries: Option<Vec<GameLibraryEntry>> = if !force_refresh {
        games_cache_file_path().and_then(|path| {
            std::fs::read_to_string(path)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<GameLibraryEntry>>(&raw).ok())
                .filter(|cached| {
                    cached.is_empty()
                        || !cached.iter().all(|e| e.cover_path.is_none() && !e.has_cover)
                })
        })
    } else {
        None
    };

    if entries.is_none() {
        let scanned = scan_steam_and_epic_manifests();
        if let Some(cache_path) = games_cache_file_path() {
            if let Some(parent) = cache_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if let Ok(json) = serde_json::to_string_pretty(&scanned) {
                let _ = std::fs::write(cache_path, json);
            }
        }
        entries = Some(scanned);
    }

    let mut entries = entries.unwrap_or_default();
    if let Some(custom_path) = custom_games_file_path() {
        for custom in load_custom_games_from(&custom_path) {
            if !entries.iter().any(|e| e.id == custom.id) {
                entries.push(custom);
            }
        }
    }
    let covers_dir = game_covers_cache_dir();
    let mut matched_pids: Vec<u32> = Vec::new();

    for entry in &mut entries {
        entry.is_running = false;
        entry.hwnd = None;
        if !entry
            .cover_path
            .as_ref()
            .map(|p| std::path::Path::new(p).is_file())
            .unwrap_or(false)
        {
            if let Some(ref cdir) = covers_dir {
                if let Some(cached_cover) = find_cached_cover_in_dir(cdir, &entry.id) {
                    entry.cover_path = Some(cached_cover.to_string_lossy().to_string());
                }
            }
        }
        entry.has_cover = entry
            .cover_path
            .as_ref()
            .map(|p| std::path::Path::new(p).is_file())
            .unwrap_or(false);
        let entry_lower = entry.title.to_ascii_lowercase();
        if let Some(app) = running_apps.iter().find(|app| {
            let app_lower = app.title.to_ascii_lowercase();
            let exe_stem = std::path::Path::new(&app.exe_name)
                .file_stem()
                .map(|s| s.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            app_lower == entry_lower
                || (entry_lower.len() >= 4 && app_lower.contains(&entry_lower))
                || (exe_stem.len() >= 4 && entry_lower.replace(' ', "").contains(&exe_stem))
        }) {
            entry.is_running = true;
            entry.hwnd = Some(app.hwnd);
            matched_pids.push(app.pid);
        }
    }

    for app in &running_apps {
        if matched_pids.contains(&app.pid)
            || is_non_game_utility_exe(&app.exe_name)
            || is_non_game_window_title(&app.title)
        {
            continue;
        }
        let covers = window_covers_monitor(app.hwnd);
        let is_last = app.hwnd == last_ext || app.is_game;
        if app.is_game || score_game_window(app, covers, is_last) > 40 {
            entries.push(GameLibraryEntry {
                id: format!("running:{}", app.pid),
                title: app.title.clone(),
                store: "Running".to_string(),
                launch_uri: String::new(),
                last_played: None,
                is_running: true,
                hwnd: Some(app.hwnd),
                has_cover: false,
                cover_path: None,
                removable: false,
            });
        }
    }

    entries.sort_by(|a, b| {
        b.is_running
            .cmp(&a.is_running)
            .then_with(|| b.last_played.cmp(&a.last_played))
            .then_with(|| a.title.to_ascii_lowercase().cmp(&b.title.to_ascii_lowercase()))
    });
    entries
}

pub fn load_game_covers_data_urls(
    ids: &[String],
) -> std::collections::HashMap<String, String> {
    let mut out = std::collections::HashMap::new();
    if ids.is_empty() {
        return out;
    }

    let mut entries: Vec<GameLibraryEntry> = games_cache_file_path()
        .and_then(|path| {
            std::fs::read_to_string(path)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<GameLibraryEntry>>(&raw).ok())
                .filter(|cached| {
                    cached.is_empty()
                        || !cached.iter().all(|e| e.cover_path.is_none() && !e.has_cover)
                })
        })
        .unwrap_or_else(|| {
            let scanned = scan_steam_and_epic_manifests();
            if let Some(cache_path) = games_cache_file_path() {
                if let Some(parent) = cache_path.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                if let Ok(json) = serde_json::to_string_pretty(&scanned) {
                    let _ = std::fs::write(cache_path, json);
                }
            }
            scanned
        });

    if let Some(custom_path) = custom_games_file_path() {
        entries.extend(load_custom_games_from(&custom_path));
    }
    let covers_dir = game_covers_cache_dir();

    for id in ids.iter().take(MAX_COVER_BATCH_IDS) {
        if out.contains_key(id) {
            continue;
        }
        let cover_path = entries
            .iter()
            .find(|e| &e.id == id)
            .and_then(|e| e.cover_path.as_deref())
            .map(std::path::PathBuf::from)
            .filter(|p| is_valid_cover_file(p))
            .or_else(|| covers_dir.as_ref().and_then(|d| find_cached_cover_in_dir(d, id)));
        let Some(path) = cover_path else {
            continue;
        };
        if let Some(data_url) = read_bounded_cover_data_url(&path) {
            out.insert(id.clone(), data_url);
        }
    }

    out
}

pub fn launch_game_uri(launch_uri: &str) -> Result<String, String> {
    launch_game_uri_with_args(launch_uri, None)
}

pub fn launch_game_uri_with_args(launch_uri: &str, args: Option<&str>) -> Result<String, String> {
    let trimmed = launch_uri.trim().trim_matches('"');
    let allowed = ["steam://", "com.epicgames.launcher://", "playnite://", "xbox://"];
    let is_uri = allowed.iter().any(|prefix| trimmed.starts_with(prefix));
    let mut launch_dir: Option<std::path::PathBuf> = None;

    if !is_uri {
        let path = std::path::Path::new(trimmed);
        if !path.is_file() || !is_launchable_game_path(path) {
            return Err("Unsupported game launch URI or executable path".to_string());
        }
        launch_dir = path.parent().map(|p| p.to_path_buf());
    }

    #[cfg(target_os = "windows")]
    {
        use std::ffi::c_void;

        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(
                hwnd: *mut c_void,
                lp_operation: *const u16,
                lp_file: *const u16,
                lp_parameters: *const u16,
                lp_directory: *const u16,
                n_show_cmd: i32,
            ) -> isize;
        }

        let op_w: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
        let uri_w: Vec<u16> = trimmed.encode_utf16().chain(std::iter::once(0)).collect();
        let args_w: Option<Vec<u16>> = if !is_uri {
            args.map(|a| a.trim())
                .filter(|a| !a.is_empty())
                .map(|a| a.encode_utf16().chain(std::iter::once(0)).collect())
        } else {
            None
        };
        let args_ptr = args_w.as_ref().map(|v| v.as_ptr()).unwrap_or(std::ptr::null());
        let dir_w: Option<Vec<u16>> = launch_dir
            .as_ref()
            .filter(|p| p.is_dir())
            .map(|p| p.to_string_lossy().encode_utf16().chain(std::iter::once(0)).collect());
        let dir_ptr = dir_w.as_ref().map(|v| v.as_ptr()).unwrap_or(std::ptr::null());
        // SAFETY: Null-terminated UTF-16 verb, URI/path, optional args, and optional working dir passed to Win32 ShellExecuteW.
        let res = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                op_w.as_ptr(),
                uri_w.as_ptr(),
                args_ptr,
                dir_ptr,
                1, // SW_SHOWNORMAL
            )
        };
        if res <= 32 {
            return Err(format!("Failed to launch game (code {res})"));
        }
        Ok("Launched game".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (launch_dir, args);
        Ok("Launched game".to_string())
    }
}

pub fn force_kill_active_game(self_hwnd: isize) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::{CloseHandle, HWND};
        use windows_sys::Win32::System::Threading::{
            GetCurrentProcessId, OpenProcess, TerminateProcess, PROCESS_TERMINATE,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowThreadProcessId, IsWindow,
        };

        // SAFETY: Validates non-self HWND via IsWindow and protects OS processes before TerminateProcess.
        unsafe {
            let self_pid = GetCurrentProcessId();
            let pick_valid = |cand_raw: isize| -> Option<(isize, u32)> {
                if cand_raw == 0 || cand_raw == self_hwnd {
                    return None;
                }
                let hwnd = cand_raw as HWND;
                if IsWindow(hwnd) == 0 {
                    return None;
                }
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(hwnd, &mut pid);
                if pid == 0 || pid == self_pid {
                    return None;
                }
                Some((cand_raw, pid))
            };

            let best_game = find_best_game_hwnd(self_hwnd).and_then(pick_valid);
            let running_game = if best_game.is_none() {
                list_running_apps(self_hwnd, platform::last_external_hwnd())
                    .into_iter()
                    .find(|a| {
                        a.is_game
                            && !is_non_game_utility_exe(&a.exe_name)
                            && !is_protected_process_name(&a.exe_name)
                    })
                    .and_then(|a| pick_valid(a.hwnd))
            } else {
                None
            };
            let target = best_game
                .or(running_game)
                .or_else(|| {
                    let last = pick_valid(platform::last_external_hwnd())?;
                    let exe = resolve_exe_name_for_pid(last.1).unwrap_or_default();
                    if is_protected_process_name(&exe) || is_non_game_utility_exe(&exe) {
                        None
                    } else {
                        Some(last)
                    }
                })
                .or_else(|| {
                    let fg = pick_valid(GetForegroundWindow() as isize)?;
                    let exe = resolve_exe_name_for_pid(fg.1).unwrap_or_default();
                    if is_protected_process_name(&exe) || is_non_game_utility_exe(&exe) {
                        None
                    } else {
                        Some(fg)
                    }
                });

            let Some((hwnd_raw, pid)) = target else {
                return Err("No active game window found".to_string());
            };

            let exe_name = resolve_exe_name_for_pid(pid).unwrap_or_else(|| "game.exe".to_string());
            if is_protected_process_name(&exe_name) {
                return Err(format!("Protected process ({exe_name}) cannot be force-killed"));
            }

            let mut killed = false;
            let tproc = OpenProcess(PROCESS_TERMINATE, 0, pid);
            if !tproc.is_null() {
                killed = TerminateProcess(tproc, 1) != 0;
                CloseHandle(tproc);
            }
            if !killed {
                use std::os::windows::process::CommandExt;
                const CREATE_NO_WINDOW: u32 = 0x0800_0000;
                let tk = std::process::Command::new("taskkill.exe")
                    .args(["/F", "/T", "/PID", &pid.to_string()])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                if let Ok(out) = tk {
                    killed = out.status.success();
                }
            }
            if !killed {
                return Err("Permission denied terminating active game".to_string());
            }

            platform::clear_last_external_hwnd(hwnd_raw);
            let label = std::path::Path::new(&exe_name)
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or(exe_name);
            Ok(format!("Terminated {label}"))
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = self_hwnd;
        Err("Not supported".to_string())
    }
}

// ============================================================================
// TV & Display Summary + Safe Quick-Fix
// ============================================================================
#[cfg(target_os = "windows")]
mod display_win {
    use super::DisplaySummary;
    use std::sync::Mutex;
    use windows_sys::Win32::Devices::Display::{
        DisplayConfigGetDeviceInfo, DisplayConfigSetDeviceInfo, GetDisplayConfigBufferSizes,
        QueryDisplayConfig, DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO,
        DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
        DISPLAYCONFIG_DEVICE_INFO_SET_ADVANCED_COLOR_STATE,
        DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO, DISPLAYCONFIG_MODE_INFO, DISPLAYCONFIG_PATH_INFO,
        DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE, DISPLAYCONFIG_SOURCE_DEVICE_NAME,
        QDC_ONLY_ACTIVE_PATHS,
    };
    use windows_sys::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS, LUID};
    use windows_sys::Win32::Graphics::Gdi::{
        ChangeDisplaySettingsExW, EnumDisplayDevicesW, EnumDisplaySettingsExW, GetDC,
        GetDeviceCaps, ReleaseDC, CDS_TEST, CDS_UPDATEREGISTRY, DEVMODEW, DISPLAY_DEVICEW,
        DISPLAY_DEVICE_ACTIVE, DISPLAY_DEVICE_PRIMARY_DEVICE, DISP_CHANGE_SUCCESSFUL,
        DM_DISPLAYFREQUENCY, DM_PELSHEIGHT, DM_PELSWIDTH, ENUM_CURRENT_SETTINGS, LOGPIXELSX,
    };

    static DISPLAY_LOCK: Mutex<()> = Mutex::new(());

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDpiForSystem() -> u32;
    }

    fn utf16_array_to_string(buf: &[u16]) -> String {
        let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        String::from_utf16_lossy(&buf[..len]).trim().to_string()
    }

    fn primary_display_device() -> Option<(Vec<u16>, String)> {
        // SAFETY: Standard Win32 EnumDisplayDevicesW enumeration into stack structs.
        unsafe {
            let mut fallback: Option<(Vec<u16>, String)> = None;
            let mut idx = 0u32;
            loop {
                let mut dd = DISPLAY_DEVICEW {
                    cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                    ..Default::default()
                };
                if EnumDisplayDevicesW(std::ptr::null(), idx, &mut dd, 0) == 0 {
                    break;
                }
                idx += 1;
                if (dd.StateFlags & DISPLAY_DEVICE_ACTIVE) == 0 {
                    continue;
                }
                let mut mon = DISPLAY_DEVICEW {
                    cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                    ..Default::default()
                };
                let friendly = if EnumDisplayDevicesW(dd.DeviceName.as_ptr(), 0, &mut mon, 0) != 0 {
                    let s = utf16_array_to_string(&mon.DeviceString);
                    if s.is_empty() {
                        utf16_array_to_string(&dd.DeviceString)
                    } else {
                        s
                    }
                } else {
                    utf16_array_to_string(&dd.DeviceString)
                };
                let friendly = if friendly.is_empty() {
                    "Primary Display".to_string()
                } else {
                    friendly
                };
                let dev_name_w: Vec<u16> = dd
                    .DeviceName
                    .iter()
                    .copied()
                    .take_while(|&c| c != 0)
                    .chain(std::iter::once(0))
                    .collect();

                if (dd.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE) != 0 {
                    return Some((dev_name_w, friendly));
                }
                if fallback.is_none() {
                    fallback = Some((dev_name_w, friendly));
                }
            }
            fallback
        }
    }

    fn query_active_paths() -> Vec<DISPLAYCONFIG_PATH_INFO> {
        // SAFETY: Standard QueryDisplayConfig buffer-size + query loop.
        unsafe {
            for _ in 0..3 {
                let mut path_count = 0u32;
                let mut mode_count = 0u32;
                if GetDisplayConfigBufferSizes(
                    QDC_ONLY_ACTIVE_PATHS,
                    &mut path_count,
                    &mut mode_count,
                ) != ERROR_SUCCESS
                    || path_count == 0
                {
                    return Vec::new();
                }
                let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); path_count as usize];
                let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); mode_count as usize];
                let err = QueryDisplayConfig(
                    QDC_ONLY_ACTIVE_PATHS,
                    &mut path_count,
                    paths.as_mut_ptr(),
                    &mut mode_count,
                    modes.as_mut_ptr(),
                    std::ptr::null_mut(),
                );
                if err == ERROR_SUCCESS {
                    paths.truncate(path_count as usize);
                    return paths;
                }
                if err != ERROR_INSUFFICIENT_BUFFER {
                    return Vec::new();
                }
            }
            Vec::new()
        }
    }

    fn primary_target_luid_and_id(primary_gdi_name: &str) -> Option<(LUID, u32)> {
        let paths = query_active_paths();
        if paths.is_empty() {
            return None;
        }
        // SAFETY: Queries source GDI name on active DisplayConfig paths.
        unsafe {
            for path in &paths {
                let mut src = DISPLAYCONFIG_SOURCE_DEVICE_NAME::default();
                src.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME;
                src.header.size = std::mem::size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32;
                src.header.adapterId = path.sourceInfo.adapterId;
                src.header.id = path.sourceInfo.id;
                if DisplayConfigGetDeviceInfo(&mut src.header) == 0 {
                    let gdi = utf16_array_to_string(&src.viewGdiDeviceName);
                    if gdi.eq_ignore_ascii_case(primary_gdi_name) {
                        return Some((path.targetInfo.adapterId, path.targetInfo.id));
                    }
                }
            }
        }
        paths
            .first()
            .map(|p| (p.targetInfo.adapterId, p.targetInfo.id))
    }

    fn query_hdr_state(primary_gdi_name: &str) -> (bool, bool) {
        let Some((adapter_id, target_id)) = primary_target_luid_and_id(primary_gdi_name) else {
            return (false, false);
        };
        // SAFETY: Standard DisplayConfigGetDeviceInfo for DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO.
        unsafe {
            let mut info = DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO::default();
            info.header.r#type = DISPLAYCONFIG_DEVICE_INFO_GET_ADVANCED_COLOR_INFO;
            info.header.size =
                std::mem::size_of::<DISPLAYCONFIG_GET_ADVANCED_COLOR_INFO>() as u32;
            info.header.adapterId = adapter_id;
            info.header.id = target_id;
            if DisplayConfigGetDeviceInfo(&mut info.header) != 0 {
                return (false, false);
            }
            let val = info.Anonymous.value;
            let supported = (val & 0x1) != 0;
            let enabled = (val & 0x2) != 0;
            (supported, enabled)
        }
    }

    fn query_scale_percent() -> u32 {
        // SAFETY: Standard user32 GetDpiForSystem with GDI LOGPIXELSX fallback.
        unsafe {
            let mut dpi = GetDpiForSystem();
            if dpi == 0 {
                let hdc = GetDC(std::ptr::null_mut());
                if !hdc.is_null() {
                    let cap = GetDeviceCaps(hdc, LOGPIXELSX as i32);
                    if cap > 0 {
                        dpi = cap as u32;
                    }
                    ReleaseDC(std::ptr::null_mut(), hdc);
                }
            }
            if dpi == 0 {
                100
            } else {
                ((dpi as f64 / 96.0) * 100.0).round().clamp(50.0, 500.0) as u32
            }
        }
    }

    fn get_display_summary_unlocked() -> Option<DisplaySummary> {
        let (dev_name_w, friendly_name) = primary_display_device()?;
        let gdi_name = utf16_array_to_string(&dev_name_w);

        // SAFETY: EnumDisplaySettingsExW into zeroed DEVMODEW with dmSize initialized.
        unsafe {
            let mut curr = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            if EnumDisplaySettingsExW(dev_name_w.as_ptr(), ENUM_CURRENT_SETTINGS, &mut curr, 0) == 0
            {
                return None;
            }
            let width = curr.dmPelsWidth;
            let height = curr.dmPelsHeight;
            let refresh_hz = curr.dmDisplayFrequency;

            let mut rates: Vec<u32> = Vec::new();
            let mut idx = 0u32;
            loop {
                let mut mode = DEVMODEW {
                    dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                    ..Default::default()
                };
                if EnumDisplaySettingsExW(dev_name_w.as_ptr(), idx, &mut mode, 0) == 0 {
                    break;
                }
                idx += 1;
                if mode.dmPelsWidth == width
                    && mode.dmPelsHeight == height
                    && mode.dmDisplayFrequency >= 23
                    && !rates.contains(&mode.dmDisplayFrequency)
                {
                    rates.push(mode.dmDisplayFrequency);
                }
            }
            if refresh_hz > 0 && !rates.contains(&refresh_hz) {
                rates.push(refresh_hz);
            }
            rates.sort_unstable();

            let (hdr_supported, hdr_enabled) = query_hdr_state(&gdi_name);
            let scale_percent = query_scale_percent();

            Some(DisplaySummary {
                name: friendly_name,
                width,
                height,
                refresh_hz,
                available_rates: rates,
                scale_percent,
                hdr_supported,
                hdr_enabled,
            })
        }
    }

    pub fn get_display_summary() -> Option<DisplaySummary> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        get_display_summary_unlocked()
    }

    pub fn set_display_hdr(enabled: bool) -> Result<DisplaySummary, String> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let (dev_name_w, _) =
            primary_display_device().ok_or_else(|| "No active primary display found".to_string())?;
        let gdi_name = utf16_array_to_string(&dev_name_w);
        let (adapter_id, target_id) = primary_target_luid_and_id(&gdi_name)
            .ok_or_else(|| "Could not resolve active display target".to_string())?;
        let (supported, _) = query_hdr_state(&gdi_name);
        if !supported {
            return Err("Primary display does not support HDR".to_string());
        }

        // SAFETY: Standard DisplayConfigSetDeviceInfo with DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE.
        let status = unsafe {
            let mut req = DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE::default();
            req.header.r#type = DISPLAYCONFIG_DEVICE_INFO_SET_ADVANCED_COLOR_STATE;
            req.header.size =
                std::mem::size_of::<DISPLAYCONFIG_SET_ADVANCED_COLOR_STATE>() as u32;
            req.header.adapterId = adapter_id;
            req.header.id = target_id;
            req.Anonymous.value = if enabled { 1 } else { 0 };
            DisplayConfigSetDeviceInfo(&req.header)
        };
        if status != 0 {
            return Err(format!("DisplayConfigSetDeviceInfo failed (code {status})"));
        }
        get_display_summary_unlocked()
            .ok_or_else(|| "Failed to read updated display state".to_string())
    }

    pub fn set_display_mode(
        width: u32,
        height: u32,
        refresh_hz: u32,
        persist: bool,
    ) -> Result<((u32, u32, u32), DisplaySummary), String> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let (dev_name_w, _) =
            primary_display_device().ok_or_else(|| "No active primary display found".to_string())?;

        // SAFETY: Enumerates current + candidate modes and applies via ChangeDisplaySettingsExW after CDS_TEST.
        let prev = unsafe {
            let mut curr = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            if EnumDisplaySettingsExW(dev_name_w.as_ptr(), ENUM_CURRENT_SETTINGS, &mut curr, 0) == 0
            {
                return Err("Failed to query current display mode".to_string());
            }
            let prev = (
                curr.dmPelsWidth,
                curr.dmPelsHeight,
                curr.dmDisplayFrequency,
            );

            // Collect all driver-reported modes matching (width, height) so switching e.g. from
            // 1080p@120Hz -> 4K automatically falls back to 4K@60Hz on HDMI 2.0 displays.
            let mut best_mode: Option<(i32, DEVMODEW)> = None;
            let mut idx = 0u32;
            loop {
                let mut mode = DEVMODEW {
                    dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                    ..Default::default()
                };
                if EnumDisplaySettingsExW(dev_name_w.as_ptr(), idx, &mut mode, 0) == 0 {
                    break;
                }
                idx += 1;
                if mode.dmPelsWidth != width
                    || mode.dmPelsHeight != height
                    || mode.dmDisplayFrequency < 23
                {
                    continue;
                }
                let mut score: i32 = 0;
                if mode.dmBitsPerPel >= 32 {
                    score += 10_000;
                }
                if mode.dmDisplayFrequency == refresh_hz {
                    score += 5_000;
                } else if refresh_hz > 60 && (mode.dmDisplayFrequency == 60 || mode.dmDisplayFrequency == 59) {
                    score += 3_000 + (mode.dmDisplayFrequency as i32);
                } else if mode.dmDisplayFrequency <= refresh_hz {
                    score += 1_000 + (mode.dmDisplayFrequency as i32);
                } else {
                    score += 500 - ((mode.dmDisplayFrequency - refresh_hz) as i32).min(450);
                }

                if best_mode.as_ref().map_or(true, |(best_s, _)| score > *best_s) {
                    best_mode = Some((score, mode));
                }
            }

            let mut dm = if let Some((_, matched)) = best_mode {
                matched
            } else {
                let mut m = curr;
                m.dmPelsWidth = width;
                m.dmPelsHeight = height;
                m.dmDisplayFrequency = refresh_hz;
                m
            };
            dm.dmFields |= DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY;

            if dm.dmPelsWidth == prev.0
                && dm.dmPelsHeight == prev.1
                && dm.dmDisplayFrequency == prev.2
            {
                if let Some(summary) = get_display_summary_unlocked() {
                    return Ok((prev, summary));
                }
            }

            let test_res = ChangeDisplaySettingsExW(
                dev_name_w.as_ptr(),
                &dm,
                std::ptr::null_mut(),
                CDS_TEST,
                std::ptr::null(),
            );
            if test_res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!(
                    "Display rejected mode {}x{}@{}Hz (code {test_res})",
                    dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency
                ));
            }

            let apply_flags = if persist { CDS_UPDATEREGISTRY } else { 0 };
            let apply_res = ChangeDisplaySettingsExW(
                dev_name_w.as_ptr(),
                &dm,
                std::ptr::null_mut(),
                apply_flags,
                std::ptr::null(),
            );
            if apply_res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!(
                    "Failed to apply display mode {}x{}@{}Hz (code {apply_res})",
                    dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency
                ));
            }
            prev
        };

        let summary = get_display_summary_unlocked()
            .ok_or_else(|| "Applied mode, but failed to query updated display".to_string())?;
        Ok((prev, summary))
    }

    pub fn persist_current_display_mode() -> Result<(), String> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let (dev_name_w, _) =
            primary_display_device().ok_or_else(|| "No active primary display found".to_string())?;
        // SAFETY: Reads active mode via EnumDisplaySettingsExW and commits it to registry.
        unsafe {
            let mut curr = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            if EnumDisplaySettingsExW(dev_name_w.as_ptr(), ENUM_CURRENT_SETTINGS, &mut curr, 0) == 0
            {
                return Err("Failed to read current display mode".to_string());
            }
            curr.dmFields |= DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY;
            let res = ChangeDisplaySettingsExW(
                dev_name_w.as_ptr(),
                &curr,
                std::ptr::null_mut(),
                CDS_UPDATEREGISTRY,
                std::ptr::null(),
            );
            if res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!("Failed to persist display mode (code {res})"));
            }
        }
        Ok(())
    }
    const DISPLAY_DEVICE_ATTACHED_TO_DESKTOP: u32 = 0x0000_0001;
    const DM_POSITION: u32 = 0x0000_0020;
    const CDS_SET_PRIMARY: u32 = 0x0000_0010;
    const CDS_NORESET: u32 = 0x1000_0000;

    pub fn list_display_devices() -> Vec<super::DisplayDeviceInfo> {
        let mut out = Vec::new();
        let mut idx = 0u32;
        unsafe {
            loop {
                let mut dev = DISPLAY_DEVICEW {
                    cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                    ..Default::default()
                };
                if EnumDisplayDevicesW(std::ptr::null(), idx, &mut dev, 0) == 0 {
                    break;
                }
                idx += 1;
                if (dev.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP) == 0 {
                    continue;
                }
                let is_primary = (dev.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE) != 0;
                let device_name = utf16_array_to_string(&dev.DeviceName);
                let mut mon = DISPLAY_DEVICEW {
                    cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                    ..Default::default()
                };
                let friendly_name = if EnumDisplayDevicesW(dev.DeviceName.as_ptr(), 0, &mut mon, 0) != 0 {
                    let s = utf16_array_to_string(&mon.DeviceString);
                    if s.is_empty() { utf16_array_to_string(&dev.DeviceString) } else { s }
                } else {
                    utf16_array_to_string(&dev.DeviceString)
                };

                let mut curr = DEVMODEW {
                    dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                    ..Default::default()
                };
                if EnumDisplaySettingsExW(dev.DeviceName.as_ptr(), ENUM_CURRENT_SETTINGS, &mut curr, 0) == 0 {
                    continue;
                }

                let mut modes: Vec<(u32, u32, u32)> = Vec::new();
                let mut m_idx = 0u32;
                loop {
                    let mut mode = DEVMODEW {
                        dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                        ..Default::default()
                    };
                    if EnumDisplaySettingsExW(dev.DeviceName.as_ptr(), m_idx, &mut mode, 0) == 0 {
                        break;
                    }
                    m_idx += 1;
                    let tup = (mode.dmPelsWidth, mode.dmPelsHeight, mode.dmDisplayFrequency);
                    if tup.0 >= 800 && tup.1 >= 600 && tup.2 >= 23 && !modes.contains(&tup) {
                        modes.push(tup);
                    }
                }
                modes.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)).then(b.2.cmp(&a.2)));

                out.push(super::DisplayDeviceInfo {
                    device_name,
                    friendly_name,
                    width: curr.dmPelsWidth,
                    height: curr.dmPelsHeight,
                    refresh_hz: curr.dmDisplayFrequency,
                    available_modes: modes,
                    is_primary,
                });
            }
        }
        out
    }

    pub fn set_primary_display(device_name: &str) -> Result<DisplaySummary, String> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let target_w: Vec<u16> = device_name
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        unsafe {
            let mut target_dm = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            if EnumDisplaySettingsExW(target_w.as_ptr(), ENUM_CURRENT_SETTINGS, &mut target_dm, 0) == 0 {
                return Err(format!("Display not found: {device_name}"));
            }
            let offset_x = target_dm.Anonymous1.Anonymous2.dmPosition.x;
            let offset_y = target_dm.Anonymous1.Anonymous2.dmPosition.y;

            let mut idx = 0u32;
            loop {
                let mut dev = DISPLAY_DEVICEW {
                    cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                    ..Default::default()
                };
                if EnumDisplayDevicesW(std::ptr::null(), idx, &mut dev, 0) == 0 {
                    break;
                }
                idx += 1;
                if (dev.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP) == 0 {
                    continue;
                }
                let name = utf16_array_to_string(&dev.DeviceName);
                let mut dm = DEVMODEW {
                    dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                    ..Default::default()
                };
                if EnumDisplaySettingsExW(dev.DeviceName.as_ptr(), ENUM_CURRENT_SETTINGS, &mut dm, 0) == 0 {
                    continue;
                }
                dm.dmFields |= DM_POSITION;
                dm.Anonymous1.Anonymous2.dmPosition.x -= offset_x;
                dm.Anonymous1.Anonymous2.dmPosition.y -= offset_y;
                let flags = if name.eq_ignore_ascii_case(device_name) {
                    CDS_SET_PRIMARY | CDS_UPDATEREGISTRY | CDS_NORESET
                } else {
                    CDS_UPDATEREGISTRY | CDS_NORESET
                };
                let _ = ChangeDisplaySettingsExW(
                    dev.DeviceName.as_ptr(),
                    &dm,
                    std::ptr::null_mut(),
                    flags,
                    std::ptr::null(),
                );
            }

            let res = ChangeDisplaySettingsExW(
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null_mut(),
                0,
                std::ptr::null(),
            );
            if res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!("Failed to switch primary display (code {res})"));
            }
        }
        get_display_summary_unlocked()
            .ok_or_else(|| "Switched primary display, but failed to query summary".to_string())
    }

    pub fn set_display_mode_for(
        device_name: &str,
        width: u32,
        height: u32,
        refresh_hz: u32,
    ) -> Result<DisplaySummary, String> {
        let _guard = DISPLAY_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let target_w: Vec<u16> = device_name
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        unsafe {
            let mut dm = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            if EnumDisplaySettingsExW(target_w.as_ptr(), ENUM_CURRENT_SETTINGS, &mut dm, 0) == 0 {
                return Err(format!("Display not found: {device_name}"));
            }
            if width > 0 {
                dm.dmPelsWidth = width;
                dm.dmFields |= DM_PELSWIDTH;
            }
            if height > 0 {
                dm.dmPelsHeight = height;
                dm.dmFields |= DM_PELSHEIGHT;
            }
            if refresh_hz > 0 {
                dm.dmDisplayFrequency = refresh_hz;
                dm.dmFields |= DM_DISPLAYFREQUENCY;
            }
            let test_res = ChangeDisplaySettingsExW(
                target_w.as_ptr(),
                &dm,
                std::ptr::null_mut(),
                CDS_TEST,
                std::ptr::null(),
            );
            if test_res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!(
                    "Display rejected mode {}x{}@{}Hz (code {test_res})",
                    dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency
                ));
            }
            let apply_res = ChangeDisplaySettingsExW(
                target_w.as_ptr(),
                &dm,
                std::ptr::null_mut(),
                CDS_UPDATEREGISTRY,
                std::ptr::null(),
            );
            if apply_res != DISP_CHANGE_SUCCESSFUL {
                return Err(format!(
                    "Failed to apply display mode {}x{}@{}Hz (code {apply_res})",
                    dm.dmPelsWidth, dm.dmPelsHeight, dm.dmDisplayFrequency
                ));
            }
        }
        get_display_summary_unlocked()
            .ok_or_else(|| "Applied mode, but failed to query updated display".to_string())
    }
}

pub fn list_display_devices() -> Vec<DisplayDeviceInfo> {
    #[cfg(target_os = "windows")]
    {
        display_win::list_display_devices()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

pub fn set_primary_display(device_name: &str) -> Result<DisplaySummary, String> {
    #[cfg(target_os = "windows")]
    {
        display_win::set_primary_display(device_name)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = device_name;
        Err("Not supported".to_string())
    }
}

pub fn set_display_mode_for(
    device_name: &str,
    width: u32,
    height: u32,
    refresh_hz: u32,
) -> Result<DisplaySummary, String> {
    #[cfg(target_os = "windows")]
    {
        display_win::set_display_mode_for(device_name, width, height, refresh_hz)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (device_name, width, height, refresh_hz);
        Err("Not supported".to_string())
    }
}

pub fn cycle_default_audio_device(app: &AppHandle, self_hwnd: isize, flow: &str) -> Result<String, String> {
    let snap = build_system_snapshot(app, self_hwnd);
    let list = if flow.eq_ignore_ascii_case("input") {
        &snap.audio_inputs
    } else {
        &snap.audio_outputs
    };
    if list.is_empty() {
        return Err("No audio devices found".to_string());
    }
    let cur_idx = list.iter().position(|d| d.is_default).unwrap_or(0);
    let next = &list[(cur_idx + 1) % list.len()];
    set_default_audio_device(&next.id)?;
    Ok(next.name.clone())
}

pub fn get_display_summary() -> Option<DisplaySummary> {
    #[cfg(target_os = "windows")]
    {
        display_win::get_display_summary()
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

#[allow(dead_code)]
pub fn set_display_hdr(enabled: bool) -> Result<DisplaySummary, String> {
    #[cfg(target_os = "windows")]
    {
        display_win::set_display_hdr(enabled)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Err("Not supported".to_string())
    }
}

#[allow(dead_code)]
pub fn set_display_mode(
    width: u32,
    height: u32,
    refresh_hz: u32,
) -> Result<((u32, u32, u32), DisplaySummary), String> {
    set_display_mode_with_persist(width, height, refresh_hz, true)
}

pub fn set_display_mode_with_persist(
    width: u32,
    height: u32,
    refresh_hz: u32,
    persist: bool,
) -> Result<((u32, u32, u32), DisplaySummary), String> {
    #[cfg(target_os = "windows")]
    {
        display_win::set_display_mode(width, height, refresh_hz, persist)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (width, height, refresh_hz, persist);
        Err("Not supported".to_string())
    }
}

pub fn persist_current_display_mode() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        display_win::persist_current_display_mode()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::{
        build_wpa2_wlan_profile_xml, compute_cpu_percent, compute_ducked_scalar,
        compute_game_chat_scalars, deduplicate_controllers, detect_launchers_with_apps,
        encode_base64_rfc4648, encode_cover_data_url, enumerate_controller_batteries,
        format_session_display_name, get_display_summary, is_auto_osk_ignored_exe,
        is_comms_audio_session, is_controller_audio_name, is_filtered_window,
        is_protected_process_name, list_audio_devices, measure_couchcord_ram_mb,
        nvml_bytes_to_mb, parse_ds4_battery_byte, parse_dualsense_battery_byte,
        parse_epic_manifest_item, parse_network_outputs, parse_nvidia_smi_csv, parse_nvml_name,
        parse_steam_acf_manifest, parse_steam_library_folders_vdf, parse_xinput_battery,
        resolve_epic_cover_path, resolve_steam_cover_path, score_game_window,
        wlan_profile_exists, xml_escape, RunningAppInfo,
    };

    #[test]
    fn auto_osk_ignores_discord_and_couchcord() {
        assert!(is_auto_osk_ignored_exe("Discord.exe"));
        assert!(is_auto_osk_ignored_exe("couchcord.exe"));
        assert!(is_auto_osk_ignored_exe("msedgewebview2.exe"));
        assert!(!is_auto_osk_ignored_exe("FortniteClient-Win64-Shipping.exe"));
    }

    #[test]
    fn protects_critical_windows_processes() {
        assert!(is_protected_process_name("explorer.exe"));
        assert!(is_protected_process_name("CouchCord.exe"));
        assert!(is_protected_process_name("dwm.exe"));
        assert!(!is_protected_process_name("FortniteClient-Win64-Shipping.exe"));
    }

    #[test]
    fn filters_shell_and_empty_windows() {
        assert!(is_filtered_window("", "notepad.exe"));
        assert!(is_filtered_window("Program Manager", "explorer.exe"));
        assert!(is_filtered_window("CouchCord", "couchcord.exe"));
        assert!(!is_filtered_window("Fortnite", "FortniteClient-Win64-Shipping.exe"));
    }

    #[test]
    fn parses_netsh_wlan_and_ethernet_cleanly() {
        let iface = "\
Admin State    State          Type             Interface Name\n\
Enabled        Disconnected   Dedicated        Wi-Fi\n\
Enabled        Connected      Dedicated        Ethernet\n";
        let wlan_iface = "\
    Name                   : Wi-Fi\n\
    State                  : disconnected\n\
    Radio status           : Hardware On\n\
                             Software On\n";
        let wlan_nets = "\
SSID 1 : HomeNet\n\
    BSSID 1 : 00:11:22:33:44:55\n\
         Signal : 25%\n\
    BSSID 2 : 00:11:22:33:44:66\n\
         Signal : 82%\n\
SSID 2 : \n";
        let profiles = "    All User Profile     : BackupNet\n";
        let (wifi_on, ssid, nets, eth) =
            parse_network_outputs(iface, wlan_iface, wlan_nets, profiles);
        assert!(wifi_on);
        assert!(eth);
        assert!(ssid.is_none());
        assert_eq!(nets.len(), 2);
        assert!(nets.iter().any(|n| n.ssid == "HomeNet" && n.signal == "82%"));
        assert!(nets.iter().any(|n| n.ssid == "BackupNet" && n.signal == "Saved"));
    }

    #[test]
    fn enumerates_real_audio_endpoints_without_panicking() {
        let (outputs, inputs) = list_audio_devices();
        // Should cleanly initialize COM and query endpoints (at least 0 or more without crashing)
        assert!(outputs.len() < 128 && inputs.len() < 128);
        let _ = measure_couchcord_ram_mb();
    }

    #[test]
    fn parses_nvidia_smi_and_computes_cpu_percent() {
        assert_eq!(compute_cpu_percent((500, 1000, 500), (800, 1600, 900)), 70);
        assert_eq!(compute_cpu_percent((100, 200, 100), (100, 200, 100)), 0);

        let (util, name, v_used, v_total) =
            parse_nvidia_smi_csv("NVIDIA GeForce GTX 1660 Ti, 69, 2996, 6144\n");
        assert_eq!(util, Some(69));
        assert_eq!(name.as_deref(), Some("NVIDIA GeForce GTX 1660 Ti"));
        assert_eq!(v_used, Some(2996));
        assert_eq!(v_total, Some(6144));
    }

    #[test]
    fn parses_nvml_name_and_bytes_to_mb() {
        assert_eq!(nvml_bytes_to_mb(0), 0);
        assert_eq!(nvml_bytes_to_mb(2996 * 1024 * 1024), 2996);
        assert_eq!(nvml_bytes_to_mb(6442450944), 6144);

        let mut buf = [b'X'; 64];
        let label = b"  NVIDIA GeForce RTX 4080  \0trailing";
        buf[..label.len()].copy_from_slice(label);
        assert_eq!(
            parse_nvml_name(&buf).as_deref(),
            Some("NVIDIA GeForce RTX 4080")
        );
        assert_eq!(parse_nvml_name(b"\0ignored"), None);
        assert_eq!(parse_nvml_name(b"   \0"), None);
        assert_eq!(
            parse_nvml_name(b"GeForce GTX 1660 Ti").as_deref(),
            Some("GeForce GTX 1660 Ti")
        );
    }

    #[test]
    fn detects_controller_audio_hijack_names() {
        assert!(is_controller_audio_name("Speakers (DualSense Wireless Controller)"));
        assert!(is_controller_audio_name("Headset Earphone (Wireless Controller)"));
        assert!(is_controller_audio_name("Headset Microphone (Xbox Controller)"));
        assert!(is_controller_audio_name("Headset Earphone (Xbox Wireless Controller)"));
        assert!(!is_controller_audio_name("LG TV (NVIDIA High Definition Audio)"));
        assert!(!is_controller_audio_name("Speakers (Realtek(R) Audio)"));
        assert!(!is_controller_audio_name("Microphone (HyperX QuadCast)"));
    }

    #[test]
    fn computes_game_chat_scalars_and_classifies_audio_sessions() {
        assert_eq!(compute_game_chat_scalars(0), (1.0, 1.0));
        assert_eq!(compute_game_chat_scalars(-50), (1.0, 0.5));
        assert_eq!(compute_game_chat_scalars(-150), (1.0, 0.0));
        assert_eq!(compute_game_chat_scalars(50), (0.5, 1.0));
        assert_eq!(compute_game_chat_scalars(150), (0.0, 1.0));

        assert!(is_comms_audio_session("Discord.exe", "Discord"));
        assert!(is_comms_audio_session("ts3client_win64.exe", "TeamSpeak 3"));
        assert!(is_comms_audio_session("mumble.exe", "Mumble"));
        assert!(is_comms_audio_session("Zoom.exe", "Zoom Meeting"));
        assert!(is_comms_audio_session("steamwebhelper.exe", "Steam Voice Chat"));
        assert!(!is_comms_audio_session("steamwebhelper.exe", "Steam Client WebHelper"));
        assert!(!is_comms_audio_session("eldenring.exe", "Elden Ring"));

        assert_eq!(
            format_session_display_name("  Discord Voice  ", "Discord.exe"),
            "Discord Voice"
        );
        assert_eq!(
            format_session_display_name("@%SystemRoot%\\System32\\AudioSrv.Dll,-202", "eldenring.exe"),
            "eldenring"
        );
        assert_eq!(format_session_display_name("", "Spotify.exe"), "Spotify");
    }

    #[test]
    fn computes_voice_ducking_scalars() {
        assert!((compute_ducked_scalar(1.0) - 0.72).abs() < 1e-6);
        assert!((compute_ducked_scalar(0.5) - 0.36).abs() < 1e-6);
        assert!((compute_ducked_scalar(0.0) - 0.0).abs() < 1e-6);
        assert!((compute_ducked_scalar(1.5) - 0.72).abs() < 1e-6);
        assert!((compute_ducked_scalar(-0.2) - 0.0).abs() < 1e-6);
    }

    #[test]
    fn parses_steam_vdf_acf_and_epic_item_manifests() {
        let vdf = r#"
"libraryfolders"
{
    "0"
    {
        "path"		"C:\\Program Files (x86)\\Steam"
    }
    "1"
    {
        "path"		"D:\\Games\\SteamLibrary"
    }
}
"#;
        let libs = parse_steam_library_folders_vdf(vdf);
        assert_eq!(libs.len(), 2);
        assert_eq!(
            libs[1].to_string_lossy(),
            r"D:\Games\SteamLibrary"
        );

        let acf_game = r#"
"AppState"
{
    "appid"		"1245620"
    "name"		"ELDEN RING"
    "LastUpdated"		"1712000000"
}
"#;
        let entry = parse_steam_acf_manifest(acf_game).expect("steam game parsed");
        assert_eq!(entry.id, "steam:1245620");
        assert_eq!(entry.title, "ELDEN RING");
        assert_eq!(entry.store, "Steam");
        assert_eq!(entry.launch_uri, "steam://rungameid/1245620");
        assert_eq!(entry.last_played, Some(1712000000));

        let acf_redist = r#"
"AppState"
{
    "appid"		"228980"
    "name"		"Steamworks Common Redistributables"
}
"#;
        assert!(parse_steam_acf_manifest(acf_redist).is_none());

        let epic_item = r#"{
            "DisplayName": "Rocket League",
            "CatalogNamespace": "9773aa1aa54f4f7b80e44bef04986cea",
            "CatalogItemId": "530145df28a24424923f5828cc9031a1",
            "AppName": "Sugar",
            "MainGameCatalogItemId": "530145df28a24424923f5828cc9031a1"
        }"#;
        let epic = parse_epic_manifest_item(epic_item).expect("epic game parsed");
        assert_eq!(epic.id, "epic:Sugar");
        assert_eq!(epic.title, "Rocket League");
        assert_eq!(epic.store, "Epic");
        assert_eq!(
            epic.launch_uri,
            "com.epicgames.launcher://apps/9773aa1aa54f4f7b80e44bef04986cea%3A530145df28a24424923f5828cc9031a1%3ASugar?action=launch&silent=true"
        );
    }

    #[test]
    fn escapes_wlan_profile_xml_and_checks_profiles() {
        assert_eq!(xml_escape("A&B<C>\"D\"'E'"), "A&amp;B&lt;C&gt;&quot;D&quot;&apos;E&apos;");
        let xml = build_wpa2_wlan_profile_xml("Home & Guest <5G>", "p@ss<1>&2\"");
        assert!(xml.contains("<name>Home &amp; Guest &lt;5G&gt;</name>"));
        assert!(xml.contains("<keyMaterial>p@ss&lt;1&gt;&amp;2&quot;</keyMaterial>"));
        assert!(xml.contains("<authentication>WPA2PSK</authentication>"));

        let profiles = "    All User Profile     : HomeNet\n    All User Profile     : Office5G\n";
        assert!(wlan_profile_exists(profiles, "HomeNet"));
        assert!(!wlan_profile_exists(profiles, "GuestNet"));
    }

    #[test]
    fn parses_xinput_and_sony_battery_reports_cleanly() {
        assert!(parse_xinput_battery(0, 0, 3, false).is_none());

        let wired_xb = parse_xinput_battery(0, 1, 0, false).expect("wired xinput");
        assert!(wired_xb.wired);
        assert_eq!(wired_xb.level_label, "Wired");
        assert_eq!(wired_xb.percent, None);

        let wireless_xb = parse_xinput_battery(1, 3, 2, true).expect("wireless xinput");
        assert!(!wireless_xb.wired);
        assert_eq!(wireless_xb.percent, Some(60));
        assert_eq!(wireless_xb.level_label, "Medium");

        let ds_bt = parse_dualsense_battery_byte(0x07, false, "DualSense");
        assert_eq!(ds_bt.percent, Some(75));
        assert!(!ds_bt.charging);
        assert_eq!(ds_bt.level_label, "Medium");

        let ds_chg = parse_dualsense_battery_byte(0x14, true, "DualSense");
        assert_eq!(ds_chg.percent, Some(45));
        assert!(ds_chg.charging);
        assert_eq!(ds_chg.level_label, "Charging");

        let ds4 = parse_ds4_battery_byte(0x09, false, "DualShock 4");
        assert_eq!(ds4.percent, Some(95));
        assert!(!ds4.charging);
        assert_eq!(ds4.level_label, "Full");

        let deduped = deduplicate_controllers(vec![
            (
                Some("0CE6:AABBCC".to_string()),
                super::ControllerBatteryInfo {
                    name: "DualSense".to_string(),
                    kind: "dualsense".to_string(),
                    percent: None,
                    level_label: "Wireless".to_string(),
                    charging: false,
                    wired: false,
                },
            ),
            (Some("0CE6:AABBCC".to_string()), ds_chg.clone()),
        ]);
        assert_eq!(deduped.len(), 1);
        assert_eq!(deduped[0].percent, Some(45));
    }

    #[test]
    fn scores_games_and_queries_host_devices_without_panicking() {
        let game = RunningAppInfo {
            hwnd: 101,
            pid: 1001,
            title: "Elden Ring".to_string(),
            exe_name: "eldenring.exe".to_string(),
            is_game: true,
        };
        let browser = RunningAppInfo {
            hwnd: 102,
            pid: 1002,
            title: "Chrome".to_string(),
            exe_name: "chrome.exe".to_string(),
            is_game: false,
        };
        assert!(score_game_window(&game, true, true) > 80);
        assert!(score_game_window(&browser, false, true) < 0);

        let launchers = detect_launchers_with_apps(&[RunningAppInfo {
            hwnd: 555,
            pid: 2002,
            title: "Steam".to_string(),
            exe_name: "steam.exe".to_string(),
            is_game: false,
        }]);
        assert!(launchers.iter().any(|l| l.id == "steam" && l.running && l.hwnd == Some(555)));

        let _ = enumerate_controller_batteries();
        if let Some(disp) = get_display_summary() {
            assert!(disp.width > 0 && disp.height > 0);
            assert!(disp.scale_percent >= 50);
        }
    }

    struct ScopedFixtureDir(std::path::PathBuf);

    impl ScopedFixtureDir {
        fn new(label: &str) -> Self {
            let dir = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("target")
                .join("test_cover_fixtures")
                .join(format!("{label}_{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(&dir).expect("create fixture dir");
            Self(dir)
        }
    }

    impl Drop for ScopedFixtureDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn encodes_rfc4648_base64_and_cover_data_urls() {
        assert_eq!(encode_base64_rfc4648(b""), "");
        assert_eq!(encode_base64_rfc4648(b"f"), "Zg==");
        assert_eq!(encode_base64_rfc4648(b"fo"), "Zm8=");
        assert_eq!(encode_base64_rfc4648(b"foo"), "Zm9v");
        assert_eq!(encode_base64_rfc4648(b"foob"), "Zm9vYg==");
        assert_eq!(encode_base64_rfc4648(b"fooba"), "Zm9vYmE=");
        assert_eq!(encode_base64_rfc4648(b"foobar"), "Zm9vYmFy");
        assert_eq!(encode_base64_rfc4648(&[0xff, 0x00, 0xfe]), "/wD+");

        assert_eq!(
            encode_cover_data_url(std::path::Path::new("header.JPG"), b"foo").as_deref(),
            Some("data:image/jpeg;base64,Zm9v")
        );
        assert_eq!(
            encode_cover_data_url(std::path::Path::new("SplashScreen.png"), b"fo").as_deref(),
            Some("data:image/png;base64,Zm8=")
        );
        assert_eq!(
            encode_cover_data_url(std::path::Path::new("Splash.bmp"), b"f").as_deref(),
            Some("data:image/bmp;base64,Zg==")
        );
        assert_eq!(
            encode_cover_data_url(std::path::Path::new("cover.webp"), b"foobar").as_deref(),
            Some("data:image/webp;base64,Zm9vYmFy")
        );
        assert_eq!(
            encode_cover_data_url(std::path::Path::new("game.ico"), b"foob").as_deref(),
            Some("data:image/x-icon;base64,Zm9vYg==")
        );
        assert!(encode_cover_data_url(std::path::Path::new("notes.txt"), b"foo").is_none());
        assert!(encode_cover_data_url(std::path::Path::new("empty.jpg"), b"").is_none());
    }

    #[test]
    fn resolves_steam_covers_direct_and_nested_ignoring_blur() {
        let fixture = ScopedFixtureDir::new("steam");
        let steam_root = fixture.0.join("Steam");
        let lib_cache = steam_root.join("appcache").join("librarycache");

        // 1. Direct <appid>/header.jpg
        let direct_app = lib_cache.join("1245620");
        std::fs::create_dir_all(&direct_app).unwrap();
        let direct_header = direct_app.join("header.jpg");
        std::fs::write(&direct_header, b"\xff\xd8\xff\xe0dummy_jpeg").unwrap();
        assert_eq!(
            resolve_steam_cover_path(std::slice::from_ref(&steam_root), "1245620"),
            Some(direct_header)
        );

        // 2. Nested <appid>/<hash>/library_header.jpg while ignoring library_hero_blur.jpg
        let nested_hash = lib_cache.join("1091500").join("9f8e7d6c5b4a");
        std::fs::create_dir_all(&nested_hash).unwrap();
        std::fs::write(nested_hash.join("library_hero_blur.jpg"), b"blurred_hero").unwrap();
        std::fs::write(nested_hash.join("logo.png"), b"transparent_logo").unwrap();
        let nested_header = nested_hash.join("library_header.jpg");
        std::fs::write(&nested_header, b"\xff\xd8\xff\xe0nested_header").unwrap();
        assert_eq!(
            resolve_steam_cover_path(std::slice::from_ref(&steam_root), "1091500"),
            Some(nested_header)
        );

        // 3. Blur-only folder should return None
        let blur_only = lib_cache.join("999999").join("abcdef123456");
        std::fs::create_dir_all(&blur_only).unwrap();
        std::fs::write(blur_only.join("library_hero_blur.jpg"), b"blurred_only").unwrap();
        assert!(resolve_steam_cover_path(std::slice::from_ref(&steam_root), "999999").is_none());
    }

    #[test]
    fn resolves_epic_covers_from_mock_install_trees() {
        let fixture = ScopedFixtureDir::new("epic");

        // 1. Unreal-style install tree preferring game Splash.bmp over Engine Splash.bmp
        let ue_install = fixture.0.join("RocketLeague");
        let engine_splash_dir = ue_install.join("Engine").join("Content").join("Splash");
        let game_splash_dir = ue_install.join("TAGame").join("Content").join("Splash");
        std::fs::create_dir_all(&engine_splash_dir).unwrap();
        std::fs::create_dir_all(&game_splash_dir).unwrap();
        std::fs::write(engine_splash_dir.join("Splash.bmp"), b"BM_engine").unwrap();
        let game_splash = game_splash_dir.join("Splash.bmp");
        std::fs::write(&game_splash, b"BM_game").unwrap();
        assert_eq!(resolve_epic_cover_path(&ue_install), Some(game_splash.clone()));

        // 2. Nested EasyAntiCheat/SplashScreen.png
        let eac_install = fixture.0.join("FortniteLike");
        let eac_dir = eac_install
            .join("Game")
            .join("Binaries")
            .join("Win64")
            .join("EasyAntiCheat");
        std::fs::create_dir_all(&eac_dir).unwrap();
        let eac_splash = eac_dir.join("SplashScreen.png");
        std::fs::write(&eac_splash, b"\x89PNG\r\n\x1a\ndummy").unwrap();
        assert_eq!(resolve_epic_cover_path(&eac_install), Some(eac_splash.clone()));

        // 3. parse_epic_manifest_item populates has_cover & cover_path from InstallLocation
        let escaped_loc = eac_install.to_string_lossy().replace('\\', "\\\\");
        let raw_item = format!(
            r#"{{
                "DisplayName": "FortniteTest",
                "CatalogNamespace": "fn",
                "CatalogItemId": "item123",
                "AppName": "FortniteApp",
                "InstallLocation": "{escaped_loc}"
            }}"#
        );
        let parsed = parse_epic_manifest_item(&raw_item).expect("parsed epic item");
        assert!(parsed.has_cover);
        assert_eq!(
            parsed.cover_path.as_deref(),
            Some(eac_splash.to_string_lossy().as_ref())
        );
    }

    #[test]
    fn filters_settings_and_system_utilities_from_games() {
        assert!(super::is_filtered_window("Settings", "ApplicationFrameHost.exe"));
        assert!(super::is_filtered_window("Settings", "SystemSettings.exe"));
        assert!(super::is_filtered_window("Windows Settings", "unknown.exe"));
        assert!(super::is_filtered_window("Task Manager", "Taskmgr.exe"));
        assert!(!super::is_filtered_window("Elden Ring", "eldenring.exe"));

        let settings_app = RunningAppInfo {
            hwnd: 901,
            pid: 9001,
            title: "Settings".to_string(),
            exe_name: "SystemSettings.exe".to_string(),
            is_game: false,
        };
        assert!(score_game_window(&settings_app, true, true) < 0);

        let fullscreen_browser = RunningAppInfo {
            hwnd: 902,
            pid: 9002,
            title: "Google Chrome".to_string(),
            exe_name: "chrome.exe".to_string(),
            is_game: false,
        };
        assert!(score_game_window(&fullscreen_browser, true, true) < 0);
    }

    #[test]
    fn custom_games_roundtrip_directory_browse_and_local_launch_validation() {
        let fixture = ScopedFixtureDir::new("custom_games");
        let game_dir = fixture.0.join("Hollow_Knight_Silksong");
        let covers_dir = fixture.0.join("covers");
        let custom_file = fixture.0.join("custom_games.json");
        std::fs::create_dir_all(&game_dir).unwrap();

        let fake_exe = game_dir.join("Hollow_Knight_Win64.exe");
        std::fs::write(&fake_exe, b"MZ_fake_exe").unwrap();
        let cover_img = game_dir.join("header.jpg");
        std::fs::write(&cover_img, b"\xff\xd8\xff\xe0dummy_cover").unwrap();

        assert_eq!(
            super::clean_game_title_for_search("Hollow_Knight_Win64.exe"),
            "Hollow Knight"
        );

        let listing =
            super::browse_game_directory(Some(fixture.0.to_string_lossy().to_string()))
                .expect("browse dir");
        assert!(listing
            .entries
            .iter()
            .any(|e| e.is_dir && e.name == "Hollow_Knight_Silksong"));

        let sub_listing =
            super::browse_game_directory(Some(game_dir.to_string_lossy().to_string()))
                .expect("browse game dir");
        assert!(sub_listing
            .entries
            .iter()
            .any(|e| !e.is_dir && e.is_launchable && e.name == "Hollow_Knight_Win64.exe"));

        let added = super::add_custom_game_entry(
            &custom_file,
            &covers_dir,
            None,
            fake_exe.to_string_lossy().to_string(),
            false,
        )
        .expect("add custom game");
        assert!(added.removable);
        assert_eq!(added.store, "Custom");
        assert_eq!(added.title, "Hollow Knight");
        assert!(added.has_cover);

        assert!(super::launch_game_uri("steam://rungameid/12345").is_ok());
        assert!(super::launch_game_uri("file:///C:/Windows/System32/cmd.exe").is_err());

        super::remove_custom_game_entry(&custom_file, &covers_dir, &added.id)
            .expect("remove custom game");
        assert!(super::load_custom_games_from(&custom_file).is_empty());
    }

    #[test]
    fn quick_resume_denylist_blocks_anticheat_and_os_processes() {
        for name in [
            "explorer.exe",
            "Steam.exe",
            "discord.exe",
            "CouchCord.exe",
            "EasyAntiCheat.exe",
            "EasyAntiCheat_EOS.exe",
            "BattlEye.exe",
            "BEService.exe",
            "vgk.sys",
            "vgc.exe",
            "csrss.exe",
            "wininit.exe",
            "dwm.exe",
            "lsass.exe",
        ] {
            assert!(
                super::is_quick_resume_denied_process(name),
                "expected {name} to be denied"
            );
        }
        assert!(!super::is_quick_resume_denied_process("eldenring.exe"));
        assert!(!super::is_quick_resume_denied_process("Hades2.exe"));
    }
}

// =============================================================================
// Power Plans (Silent / Balanced / Turbo) & PC Quick Resume
// =============================================================================

const POWER_SCHEME_SAVER: &str = "a1841308-3541-4fab-bc81-f71556f20b4a";
const POWER_SCHEME_BALANCED: &str = "381b4222-f694-41f0-9685-ff5bb260df2e";
const POWER_SCHEME_HIGH: &str = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";

static SUSPENDED_PIDS: Mutex<Vec<u32>> = Mutex::new(Vec::new());

pub fn is_quick_resume_denied_process(exe_name: &str) -> bool {
    let lower = exe_name.trim().to_ascii_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);
    const DENYLIST: &[&str] = &[
        "explorer",
        "steam",
        "discord",
        "couchcord",
        "easyanticheat",
        "battleye",
        "beservice",
        "vgk",
        "vgc",
        "csrss",
        "wininit",
        "dwm",
        "lsass",
    ];
    DENYLIST.iter().any(|d| stem == *d || stem.contains(d))
}

pub fn get_power_plan() -> String {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(out) = std::process::Command::new("powercfg")
            .arg("/getactivescheme")
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
            if text.contains(POWER_SCHEME_SAVER) || text.contains("power saver") {
                return "silent".to_string();
            }
            if text.contains(POWER_SCHEME_HIGH)
                || text.contains("high performance")
                || text.contains("ultimate performance")
            {
                return "turbo".to_string();
            }
        }
    }
    "balanced".to_string()
}

pub fn set_power_plan(plan: &str) -> Result<String, String> {
    let (normalized, guid) = match plan.trim().to_ascii_lowercase().as_str() {
        "silent" | "saver" | "eco" => ("silent", POWER_SCHEME_SAVER),
        "balanced" => ("balanced", POWER_SCHEME_BALANCED),
        "turbo" | "high" | "performance" => ("turbo", POWER_SCHEME_HIGH),
        other => return Err(format!("Unknown power plan: {other}")),
    };

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let out = std::process::Command::new("powercfg")
            .args(["/setactive", guid])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to invoke powercfg: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(format!("powercfg failed: {err}"));
        }
        Ok(normalized.to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = guid;
        Ok(normalized.to_string())
    }
}

pub fn get_suspended_pids() -> Vec<u32> {
    match SUSPENDED_PIDS.lock() {
        Ok(g) => g.clone(),
        Err(p) => p.into_inner().clone(),
    }
}

#[cfg(target_os = "windows")]
fn nt_suspend_or_resume_process(pid: u32, suspend: bool) -> Result<(), String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_SUSPEND_RESUME};

    #[link(name = "ntdll")]
    extern "system" {
        fn NtSuspendProcess(process_handle: windows_sys::Win32::Foundation::HANDLE) -> i32;
        fn NtResumeProcess(process_handle: windows_sys::Win32::Foundation::HANDLE) -> i32;
    }

    // SAFETY: Standard OpenProcess(PROCESS_SUSPEND_RESUME) + NtSuspendProcess/NtResumeProcess + CloseHandle.
    unsafe {
        let handle = OpenProcess(PROCESS_SUSPEND_RESUME, 0, pid);
        if handle.is_null() {
            return Err(format!("Could not open PID {pid} for suspend/resume"));
        }
        let status = if suspend {
            NtSuspendProcess(handle)
        } else {
            NtResumeProcess(handle)
        };
        CloseHandle(handle);
        if status != 0 {
            return Err(format!(
                "NT {} failed for PID {pid} (status 0x{status:08X})",
                if suspend { "suspend" } else { "resume" }
            ));
        }
    }
    Ok(())
}

pub fn suspend_game_process(pid: u32) -> Result<String, String> {
    if pid == 0 {
        return Err("Invalid PID 0".to_string());
    }
    if pid == std::process::id() {
        return Err("Refusing to suspend CouchCord itself".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(exe) = resolve_exe_name_for_pid(pid) {
            if is_quick_resume_denied_process(&exe) {
                return Err(format!(
                    "Quick Resume blocked for protected/anti-cheat process: {exe}"
                ));
            }
        }
        nt_suspend_or_resume_process(pid, true)?;
        let mut g = match SUSPENDED_PIDS.lock() {
            Ok(x) => x,
            Err(p) => p.into_inner(),
        };
        if !g.contains(&pid) {
            g.push(pid);
        }
        Ok(format!("Suspended PID {pid}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Quick Resume is only supported on Windows".to_string())
    }
}

pub fn resume_game_process(pid: u32) -> Result<String, String> {
    if pid == 0 {
        return Err("Invalid PID 0".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        nt_suspend_or_resume_process(pid, false)?;
        let mut g = match SUSPENDED_PIDS.lock() {
            Ok(x) => x,
            Err(p) => p.into_inner(),
        };
        g.retain(|&p| p != pid);
        Ok(format!("Resumed PID {pid}"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Quick Resume is only supported on Windows".to_string())
    }
}

pub fn resume_all_suspended_processes() {
    let pids = {
        let mut g = match SUSPENDED_PIDS.lock() {
            Ok(x) => x,
            Err(p) => p.into_inner(),
        };
        std::mem::take(&mut *g)
    };
    #[cfg(target_os = "windows")]
    {
        for pid in pids {
            let _ = nt_suspend_or_resume_process(pid, false);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pids;
    }
}

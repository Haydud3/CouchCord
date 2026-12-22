use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::AppHandle;

use crate::platform;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum OutputMode {
    #[default]
    Passthrough,
    VirtualX360,
    VirtualDs4,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DriverStatus {
    pub vigem_installed: bool,
    pub hidhide_installed: bool,
    pub hidhide_active: bool,
    pub active_output_mode: OutputMode,
    pub virtual_target_connected: bool,
    pub cloaked_device_count: usize,
    pub vigem_version_note: String,
    pub hidhide_note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallPlanSummary {
    pub has_installer: bool,
    pub installer_kind: String,
    pub vigem_installed: bool,
    pub hidhide_installed: bool,
    pub data_dirs: Vec<String>,
    pub autostart_task_present: bool,
    pub ds4_profile_synced: bool,
}

#[derive(Debug, Clone, Default)]
pub struct VirtualFeedbackState {
    pub rumble_left: u8,
    pub rumble_right: u8,
    pub led_rgb: Option<[u8; 3]>,
}

pub const CRC32_POLY: u32 = 0xEDB8_8320;

pub fn crc32_ieee(bytes: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &b in bytes {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (CRC32_POLY & mask);
        }
    }
    !crc
}

/// Builds a DualSense USB (`0x02`, 48 bytes) or Bluetooth (`0x31`, 78 bytes with BT CRC-32)
/// output report controlling rumble motors, lightbar RGB, and player LEDs.
pub fn build_dualsense_output_report(
    is_bt: bool,
    rumble_left: u8,
    rumble_right: u8,
    rgb: [u8; 3],
    player_leds: u8,
    bt_seq: u8,
    mute_led: Option<bool>,
) -> Vec<u8> {
    let mute_flag = if mute_led.is_some() { 0x01 } else { 0x00 };
    let mute_mode = match mute_led {
        Some(true) => 0x01,
        Some(false) => 0x00,
        None => 0x00,
    };
    if is_bt {
        let mut buf = vec![0u8; 78];
        buf[0] = 0x31;
        buf[1] = 0x02 | ((bt_seq & 0x0f) << 4);
        buf[2] = 0x03; // Enable rumble emulation + motor flags
        buf[3] = 0x04 | mute_flag | if player_leds != 0 { 0x10 } else { 0x00 };
        buf[4] = rumble_right;
        buf[5] = rumble_left;
        buf[10] = mute_mode;
        // Player LEDs & brightness
        buf[45] = player_leds & 0x3f;
        // Lightbar RGB
        buf[46] = rgb[0];
        buf[47] = rgb[1];
        buf[48] = rgb[2];
        // BT CRC-32 seeded with 0xA2 output packet header byte
        let mut with_seed = Vec::with_capacity(75);
        with_seed.push(0xA2);
        with_seed.extend_from_slice(&buf[0..74]);
        let crc = crc32_ieee(&with_seed);
        buf[74..78].copy_from_slice(&crc.to_le_bytes());
        buf
    } else {
        let mut buf = vec![0u8; 48];
        buf[0] = 0x02;
        buf[1] = 0x03;
        buf[2] = 0x04 | mute_flag | if player_leds != 0 { 0x10 } else { 0x00 };
        buf[3] = rumble_right;
        buf[4] = rumble_left;
        buf[9] = mute_mode;
        buf[44] = player_leds & 0x3f;
        buf[45] = rgb[0];
        buf[46] = rgb[1];
        buf[47] = rgb[2];
        buf
    }
}

/// Builds a DualSense output report that ONLY updates the microphone mute LED,
/// leaving rumble, lightbar RGB, and player LEDs untouched for passthrough games.
pub fn build_dualsense_mute_led_report(is_bt: bool, bt_seq: u8, muted: bool) -> Vec<u8> {
    let mute_mode = if muted { 0x01 } else { 0x00 };
    if is_bt {
        let mut buf = vec![0u8; 78];
        buf[0] = 0x31;
        buf[1] = 0x02 | ((bt_seq & 0x0f) << 4);
        buf[2] = 0x00;
        buf[3] = 0x01; // valid_flag1 bit 0: mic mute LED
        buf[10] = mute_mode;
        let mut with_seed = Vec::with_capacity(75);
        with_seed.push(0xA2);
        with_seed.extend_from_slice(&buf[0..74]);
        let crc = crc32_ieee(&with_seed);
        buf[74..78].copy_from_slice(&crc.to_le_bytes());
        buf
    } else {
        let mut buf = vec![0u8; 48];
        buf[0] = 0x02;
        buf[1] = 0x00;
        buf[2] = 0x01; // valid_flag1 bit 0: mic mute LED
        buf[9] = mute_mode;
        buf
    }
}

/// Builds a DualShock 4 USB (`0x05`, 32 bytes) or Bluetooth (`0x11`, 78 bytes with BT CRC-32)
/// output report controlling rumble motors and lightbar RGB.
pub fn build_ds4_output_report(
    is_bt: bool,
    rumble_left: u8,
    rumble_right: u8,
    rgb: [u8; 3],
) -> Vec<u8> {
    if is_bt {
        let mut buf = vec![0u8; 78];
        buf[0] = 0x11;
        buf[1] = 0xC0;
        buf[2] = 0x20;
        buf[3] = 0x07; // Rumble + lightbar + flash
        buf[6] = rumble_right;
        buf[7] = rumble_left;
        buf[8] = rgb[0];
        buf[9] = rgb[1];
        buf[10] = rgb[2];
        let mut with_seed = Vec::with_capacity(75);
        with_seed.push(0xA2);
        with_seed.extend_from_slice(&buf[0..74]);
        let crc = crc32_ieee(&with_seed);
        buf[74..78].copy_from_slice(&crc.to_le_bytes());
        buf
    } else {
        let mut buf = vec![0u8; 32];
        buf[0] = 0x05;
        buf[1] = 0x07;
        buf[4] = rumble_right;
        buf[5] = rumble_left;
        buf[6] = rgb[0];
        buf[7] = rgb[1];
        buf[8] = rgb[2];
        buf
    }
}

/// Converts a standard DOS path (`C:\Program Files\...`) into an NT kernel device path
/// (`\Device\HarddiskVolumeX\Program Files\...`) expected by HidHide's application whitelist.
#[cfg(target_os = "windows")]
pub fn to_nt_device_path(path: &std::path::Path) -> Option<String> {
    use windows_sys::Win32::Storage::FileSystem::QueryDosDeviceW;
    let s = path.to_string_lossy();
    let bytes = s.as_bytes();
    if bytes.len() < 2 || bytes[1] != b':' {
        return None;
    }
    let drive: Vec<u16> = format!("{}:", s.chars().next()?)
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let mut target = vec![0u16; 512];
    // SAFETY: Valid drive root buffer and output buffer.
    let len = unsafe { QueryDosDeviceW(drive.as_ptr(), target.as_mut_ptr(), target.len() as u32) };
    if len == 0 {
        return None;
    }
    let nul_pos = target.iter().position(|&c| c == 0).unwrap_or(len as usize);
    let device_prefix = String::from_utf16_lossy(&target[..nul_pos]);
    let rest = &s[2..];
    Some(format!("{device_prefix}{rest}"))
}

#[cfg(not(target_os = "windows"))]
pub fn to_nt_device_path(path: &std::path::Path) -> Option<String> {
    Some(path.to_string_lossy().to_string())
}

pub fn encode_utf16_multi_string(items: &[String]) -> Vec<u16> {
    let mut out = Vec::new();
    for item in items {
        let trimmed = item.trim();
        if trimmed.is_empty() {
            continue;
        }
        out.extend(trimmed.encode_utf16());
        out.push(0);
    }
    out.push(0);
    out
}

pub fn decode_utf16_multi_string(words: &[u16]) -> Vec<String> {
    let mut out = Vec::new();
    let mut start = 0usize;
    for (idx, &ch) in words.iter().enumerate() {
        if ch == 0 {
            if idx == start {
                break;
            }
            if let Ok(s) = String::from_utf16(&words[start..idx]) {
                if !s.trim().is_empty() {
                    out.push(s);
                }
            }
            start = idx + 1;
        }
    }
    out
}

#[cfg(target_os = "windows")]
mod win_drivers {
    use super::*;
    use std::ffi::c_void;
    use windows_sys::core::GUID;
    use windows_sys::Win32::Devices::DeviceAndDriverInstallation::{
        SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInterfaces, SetupDiGetClassDevsW,
        SetupDiGetDeviceInterfaceDetailW, DIGCF_DEVICEINTERFACE, DIGCF_PRESENT,
        SP_DEVICE_INTERFACE_DATA, SP_DEVICE_INTERFACE_DETAIL_DATA_W,
    };
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_IO_PENDING, GENERIC_READ, GENERIC_WRITE, HANDLE,
        INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_FLAG_OVERLAPPED, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows_sys::Win32::System::IO::{DeviceIoControl, GetOverlappedResult, OVERLAPPED};
    use windows_sys::Win32::System::Threading::{CreateEventW, WaitForSingleObject};

    // ViGEmBus device interface GUID: {96E42B22-F5E9-42F8-B043-ED0F932F014F}
    const VIGEM_BUS_GUID: GUID = GUID {
        data1: 0x96E4_2B22,
        data2: 0xF5E9,
        data3: 0x42F8,
        data4: [0xB0, 0x43, 0xED, 0x0F, 0x93, 0x2F, 0x01, 0x4F],
    };

    const VIGEM_COMMON_VERSION: u32 = 0x0001;
    const TARGET_TYPE_XBOX360_WIRED: u32 = 0;
    const TARGET_TYPE_DS4_WIRED: u32 = 2;

    const IOCTL_VIGEM_PLUGIN_TARGET: u32 = 0x002A_A004;
    const IOCTL_VIGEM_UNPLUG_TARGET: u32 = 0x002A_A008;
    const IOCTL_VIGEM_CHECK_VERSION: u32 = 0x002A_A00C;
    const IOCTL_VIGEM_WAIT_DEVICE_READY: u32 = 0x002A_A010;
    const IOCTL_XUSB_REQUEST_NOTIFICATION: u32 = 0x002A_A804;
    const IOCTL_XUSB_SUBMIT_REPORT: u32 = 0x002A_A808;
    const IOCTL_DS4_SUBMIT_REPORT: u32 = 0x002A_A80C;

    const IOCTL_HIDHIDE_GET_WHITELIST: u32 = 0x8001_6000;
    const IOCTL_HIDHIDE_SET_WHITELIST: u32 = 0x8001_6004;
    const IOCTL_HIDHIDE_GET_BLACKLIST: u32 = 0x8001_6008;
    const IOCTL_HIDHIDE_SET_BLACKLIST: u32 = 0x8001_600C;
    const IOCTL_HIDHIDE_GET_ACTIVE: u32 = 0x8001_6010;
    const IOCTL_HIDHIDE_SET_ACTIVE: u32 = 0x8001_6014;

    #[repr(C)]
    struct VigemCheckVersion {
        size: u32,
        version: u32,
    }

    #[repr(C)]
    struct VigemPluginTarget {
        size: u32,
        serial_no: u32,
        target_type: u32,
        vendor_id: u16,
        product_id: u16,
    }

    #[repr(C)]
    struct VigemUnplugTarget {
        size: u32,
        serial_no: u32,
    }

    #[repr(C)]
    struct VigemWaitDeviceReady {
        size: u32,
        serial_no: u32,
    }

    #[repr(C, packed)]
    pub struct XusbReport {
        pub buttons: u16,
        pub left_trigger: u8,
        pub right_trigger: u8,
        pub thumb_lx: i16,
        pub thumb_ly: i16,
        pub thumb_rx: i16,
        pub thumb_ry: i16,
    }

    #[repr(C)]
    struct XusbSubmitReport {
        size: u32,
        serial_no: u32,
        report: XusbReport,
    }

    #[repr(C)]
    struct XusbRequestNotification {
        size: u32,
        serial_no: u32,
        large_motor: u8,
        small_motor: u8,
        led_number: u8,
    }

    #[repr(C, packed)]
    pub struct Ds4Report {
        pub thumb_lx: u8,
        pub thumb_ly: u8,
        pub thumb_rx: u8,
        pub thumb_ry: u8,
        pub buttons: u16,
        pub special: u8,
        pub trigger_l: u8,
        pub trigger_r: u8,
    }

    #[repr(C)]
    struct Ds4SubmitReport {
        size: u32,
        serial_no: u32,
        report: Ds4Report,
    }

    fn find_vigem_device_path() -> Option<Vec<u16>> {
        // SAFETY: Standard SetupAPI interface lookup for ViGEmBus PDO.
        unsafe {
            let dev_info = SetupDiGetClassDevsW(
                &VIGEM_BUS_GUID,
                std::ptr::null(),
                std::ptr::null_mut(),
                DIGCF_PRESENT | DIGCF_DEVICEINTERFACE,
            );
            if dev_info == (INVALID_HANDLE_VALUE as isize) || dev_info == 0 {
                return None;
            }
            let mut iface_data: SP_DEVICE_INTERFACE_DATA = std::mem::zeroed();
            iface_data.cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32;
            if SetupDiEnumDeviceInterfaces(
                dev_info,
                std::ptr::null(),
                &VIGEM_BUS_GUID,
                0,
                &mut iface_data,
            ) == 0
            {
                SetupDiDestroyDeviceInfoList(dev_info);
                return None;
            }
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
                SetupDiDestroyDeviceInfoList(dev_info);
                return None;
            }
            let words = (req_size as usize).div_ceil(std::mem::size_of::<u64>());
            let mut buf = vec![0u64; words];
            let ptr = buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
            (*ptr).cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;
            if SetupDiGetDeviceInterfaceDetailW(
                dev_info,
                &iface_data,
                ptr,
                req_size,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            ) == 0
            {
                SetupDiDestroyDeviceInfoList(dev_info);
                return None;
            }
            let raw_path = std::ptr::addr_of!((*ptr).DevicePath) as *const u16;
            let mut wide = Vec::new();
            let mut i = 0isize;
            loop {
                let ch = *raw_path.offset(i);
                wide.push(ch);
                if ch == 0 {
                    break;
                }
                i += 1;
            }
            SetupDiDestroyDeviceInfoList(dev_info);
            Some(wide)
        }
    }

    pub fn is_vigem_service_running() -> bool {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(out) = std::process::Command::new("sc.exe")
            .args(["query", "ViGEmBus"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let text = String::from_utf8_lossy(&out.stdout);
            return text.contains("RUNNING");
        }
        false
    }

    pub fn is_vigem_installed() -> bool {
        if find_vigem_device_path().is_some() {
            return true;
        }
        let link: Vec<u16> = r"\\.\ViGEmBus"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: Quick probe of ViGEmBus symbolic link (0 access first, then RW).
        unsafe {
            for access in [0u32, GENERIC_READ | GENERIC_WRITE] {
                let h = CreateFileW(
                    link.as_ptr(),
                    access,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    std::ptr::null(),
                    OPEN_EXISTING,
                    FILE_FLAG_OVERLAPPED,
                    std::ptr::null_mut(),
                );
                if !h.is_null() && h != INVALID_HANDLE_VALUE {
                    CloseHandle(h);
                    return true;
                }
            }
        }
        false
    }

    pub struct VigemSession {
        handle: HANDLE,
        serial_no: u32,
        plugged_kind: Option<OutputMode>,
        notify_overlapped: Option<(Box<OVERLAPPED>, HANDLE, Box<XusbRequestNotification>)>,
    }

    // SAFETY: Owned exclusively by controller daemon thread.
    unsafe impl Send for VigemSession {}

    impl VigemSession {
        pub fn new() -> Self {
            Self::new_with_serial(1)
        }

        pub fn new_with_serial(serial_no: u32) -> Self {
            Self {
                handle: std::ptr::null_mut(),
                serial_no,
                plugged_kind: None,
                notify_overlapped: None,
            }
        }

        pub fn active_kind(&self) -> Option<OutputMode> {
            self.plugged_kind
        }

        fn ioctl_sync<T, U>(handle: HANDLE, code: u32, input: &T, output: Option<&mut U>) -> bool {
            // SAFETY: Synchronous wrapper over overlapped handle using local manual-reset event.
            unsafe {
                let evt = CreateEventW(std::ptr::null(), 1, 0, std::ptr::null());
                if evt.is_null() {
                    return false;
                }
                let mut ov: OVERLAPPED = std::mem::zeroed();
                ov.hEvent = evt;
                let mut bytes_ret = 0u32;
                let (out_ptr, out_len) = match output {
                    Some(o) => (o as *mut U as *mut c_void, std::mem::size_of::<U>() as u32),
                    None => (std::ptr::null_mut(), 0),
                };
                let ok = DeviceIoControl(
                    handle,
                    code,
                    input as *const T as *const c_void,
                    std::mem::size_of::<T>() as u32,
                    out_ptr,
                    out_len,
                    &mut bytes_ret,
                    &mut ov,
                );
                let result = if ok != 0 {
                    true
                } else if GetLastError() == ERROR_IO_PENDING {
                    let mut xfer = 0u32;
                    GetOverlappedResult(handle, &ov, &mut xfer, 1) != 0
                } else {
                    false
                };
                CloseHandle(evt);
                result
            }
        }

        pub fn ensure_connected(&mut self, mode: OutputMode) -> Result<(), String> {
            if mode == OutputMode::Passthrough {
                self.unplug();
                return Ok(());
            }
            if self.plugged_kind == Some(mode) && !self.handle.is_null() {
                return Ok(());
            }
            self.unplug();

            let path = find_vigem_device_path().unwrap_or_else(|| {
                r"\\.\ViGEmBus"
                    .encode_utf16()
                    .chain(std::iter::once(0))
                    .collect()
            });
            // SAFETY: Opens overlapped handle to ViGEmBus driver.
            let handle = unsafe {
                CreateFileW(
                    path.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    FILE_SHARE_READ | FILE_SHARE_WRITE,
                    std::ptr::null(),
                    OPEN_EXISTING,
                    FILE_FLAG_OVERLAPPED,
                    std::ptr::null_mut(),
                )
            };
            if handle.is_null() || handle == INVALID_HANDLE_VALUE {
                return Err("ViGEmBus driver is not installed or unavailable".to_string());
            }

            let ver = VigemCheckVersion {
                size: std::mem::size_of::<VigemCheckVersion>() as u32,
                version: VIGEM_COMMON_VERSION,
            };
            if !Self::ioctl_sync::<VigemCheckVersion, ()>(handle, IOCTL_VIGEM_CHECK_VERSION, &ver, None) {
                unsafe { CloseHandle(handle) };
                return Err("ViGEmBus version check failed".to_string());
            }

            let (target_type, vid, pid) = match mode {
                OutputMode::VirtualX360 => (TARGET_TYPE_XBOX360_WIRED, 0x045E, 0x028E),
                OutputMode::VirtualDs4 => (TARGET_TYPE_DS4_WIRED, 0x054C, 0x05C4),
                OutputMode::Passthrough => unreachable!(),
            };
            let plugin = VigemPluginTarget {
                size: std::mem::size_of::<VigemPluginTarget>() as u32,
                serial_no: self.serial_no,
                target_type,
                vendor_id: vid,
                product_id: pid,
            };
            if !Self::ioctl_sync::<VigemPluginTarget, ()>(handle, IOCTL_VIGEM_PLUGIN_TARGET, &plugin, None) {
                unsafe { CloseHandle(handle) };
                return Err("Failed to plug in virtual ViGEm target".to_string());
            }

            let wait = VigemWaitDeviceReady {
                size: std::mem::size_of::<VigemWaitDeviceReady>() as u32,
                serial_no: self.serial_no,
            };
            let _ = Self::ioctl_sync::<VigemWaitDeviceReady, ()>(
                handle,
                IOCTL_VIGEM_WAIT_DEVICE_READY,
                &wait,
                None,
            );

            self.handle = handle;
            self.plugged_kind = Some(mode);
            if mode == OutputMode::VirtualX360 {
                self.arm_xusb_notification();
            }
            Ok(())
        }

        fn arm_xusb_notification(&mut self) {
            if self.handle.is_null() {
                return;
            }
            // SAFETY: Arms non-blocking overlapped wait for XUSB rumble/LED callback.
            unsafe {
                let evt = CreateEventW(std::ptr::null(), 1, 0, std::ptr::null());
                if evt.is_null() {
                    return;
                }
                let mut ov: Box<OVERLAPPED> = Box::new(unsafe { std::mem::zeroed() });
                ov.hEvent = evt;
                let mut pkt = Box::new(XusbRequestNotification {
                    size: std::mem::size_of::<XusbRequestNotification>() as u32,
                    serial_no: self.serial_no,
                    large_motor: 0,
                    small_motor: 0,
                    led_number: 0,
                });
                let mut bytes = 0u32;
                let ptr = pkt.as_mut() as *mut XusbRequestNotification as *mut c_void;
                let size = std::mem::size_of::<XusbRequestNotification>() as u32;
                let _ = DeviceIoControl(
                    self.handle,
                    IOCTL_XUSB_REQUEST_NOTIFICATION,
                    ptr,
                    size,
                    ptr,
                    size,
                    &mut bytes,
                    ov.as_mut(),
                );
                self.notify_overlapped = Some((ov, evt, pkt));
            }
        }

        pub fn poll_xusb_feedback(&mut self) -> Option<(u8, u8)> {
            let (ov, evt, pkt) = self.notify_overlapped.as_mut()?;
            // SAFETY: Non-blocking 0ms wait on pending notification event.
            let signaled = unsafe { WaitForSingleObject(*evt, 0) == WAIT_OBJECT_0 };
            if !signaled {
                return None;
            }
            let mut bytes = 0u32;
            // SAFETY: Overlapped buffer is boxed and pinned for the lifetime of the request.
            let _ = unsafe {
                GetOverlappedResult(self.handle, ov.as_mut(), &mut bytes, 0)
            };
            let out = (pkt.large_motor, pkt.small_motor);
            let (_, evt_owned, _) = self.notify_overlapped.take()?;
            unsafe { CloseHandle(evt_owned) };
            self.arm_xusb_notification();
            Some(out)
        }

        pub fn submit_x360(&mut self, report: XusbReport) -> bool {
            if self.handle.is_null() || self.plugged_kind != Some(OutputMode::VirtualX360) {
                return false;
            }
            let req = XusbSubmitReport {
                size: std::mem::size_of::<XusbSubmitReport>() as u32,
                serial_no: self.serial_no,
                report,
            };
            Self::ioctl_sync::<XusbSubmitReport, ()>(self.handle, IOCTL_XUSB_SUBMIT_REPORT, &req, None)
        }

        pub fn submit_ds4(&mut self, report: Ds4Report) -> bool {
            if self.handle.is_null() || self.plugged_kind != Some(OutputMode::VirtualDs4) {
                return false;
            }
            let req = Ds4SubmitReport {
                size: std::mem::size_of::<Ds4SubmitReport>() as u32,
                serial_no: self.serial_no,
                report,
            };
            Self::ioctl_sync::<Ds4SubmitReport, ()>(self.handle, IOCTL_DS4_SUBMIT_REPORT, &req, None)
        }

        pub fn unplug(&mut self) {
            if let Some((_, evt, _)) = self.notify_overlapped.take() {
                unsafe { CloseHandle(evt) };
            }
            if !self.handle.is_null() && self.handle != INVALID_HANDLE_VALUE {
                if self.plugged_kind.is_some() {
                    let req = VigemUnplugTarget {
                        size: std::mem::size_of::<VigemUnplugTarget>() as u32,
                        serial_no: self.serial_no,
                    };
                    let _ = Self::ioctl_sync::<VigemUnplugTarget, ()>(
                        self.handle,
                        IOCTL_VIGEM_UNPLUG_TARGET,
                        &req,
                        None,
                    );
                }
                unsafe { CloseHandle(self.handle) };
            }
            self.handle = std::ptr::null_mut();
            self.plugged_kind = None;
        }
    }

    impl Drop for VigemSession {
        fn drop(&mut self) {
            self.unplug();
        }
    }

    fn open_hidhide() -> Option<HANDLE> {
        let wide: Vec<u16> = r"\\.\HidHide"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        // SAFETY: Opens HidHide control device without requiring elevation once installed.
        unsafe {
            let h = CreateFileW(
                wide.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                std::ptr::null(),
                OPEN_EXISTING,
                0,
                std::ptr::null_mut(),
            );
            if h.is_null() || h == INVALID_HANDLE_VALUE {
                None
            } else {
                Some(h)
            }
        }
    }

    pub fn is_hidhide_installed() -> bool {
        if let Some(h) = open_hidhide() {
            unsafe { CloseHandle(h) };
            return true;
        }
        std::path::Path::new(r"C:\Program Files\Nefarius Software Solutions\HidHide\HidHideCLI.exe")
            .exists()
    }

    pub fn hidhide_get_active() -> bool {
        let Some(h) = open_hidhide() else {
            return false;
        };
        let mut active = 0u8;
        let mut ret = 0u32;
        // SAFETY: Valid 1-byte output buffer for IOCTL_HIDHIDE_GET_ACTIVE.
        let ok = unsafe {
            let r = DeviceIoControl(
                h,
                IOCTL_HIDHIDE_GET_ACTIVE,
                std::ptr::null(),
                0,
                (&mut active as *mut u8).cast(),
                1,
                &mut ret,
                std::ptr::null_mut(),
            );
            CloseHandle(h);
            r != 0
        };
        ok && active != 0
    }

    fn hidhide_get_list(h: HANDLE, ioctl: u32) -> Vec<String> {
        let mut words = vec![0u16; 8192];
        let mut ret = 0u32;
        // SAFETY: Generous 16KB UTF-16 multi-string probe buffer (avoids 0-len bug in older drivers).
        let ok = unsafe {
            DeviceIoControl(
                h,
                ioctl,
                std::ptr::null(),
                0,
                words.as_mut_ptr().cast(),
                (words.len() * 2) as u32,
                &mut ret,
                std::ptr::null_mut(),
            ) != 0
        };
        if !ok {
            return Vec::new();
        }
        let word_len = (ret as usize / 2).min(words.len());
        decode_utf16_multi_string(&words[..word_len])
    }

    fn hidhide_set_list(h: HANDLE, ioctl: u32, items: &[String]) -> bool {
        let words = encode_utf16_multi_string(items);
        let mut ret = 0u32;
        // SAFETY: Valid UTF-16 double-NUL terminated multi-string passed to HidHide IOCTL.
        unsafe {
            DeviceIoControl(
                h,
                ioctl,
                words.as_ptr().cast(),
                (words.len() * 2) as u32,
                std::ptr::null_mut(),
                0,
                &mut ret,
                std::ptr::null_mut(),
            ) != 0
        }
    }

    pub fn hidhide_apply_cloaking(
        cloak: bool,
        device_instances: &[String],
    ) -> Result<usize, String> {
        let Some(h) = open_hidhide() else {
            return if cloak {
                Err("HidHide driver not installed".to_string())
            } else {
                Ok(0)
            };
        };

        let exe_nt = std::env::current_exe()
            .ok()
            .and_then(|p| to_nt_device_path(&p));

        let mut whitelist = hidhide_get_list(h, IOCTL_HIDHIDE_GET_WHITELIST);
        let mut blacklist = hidhide_get_list(h, IOCTL_HIDHIDE_GET_BLACKLIST);

        if cloak {
            if let Some(nt) = exe_nt {
                if !whitelist.iter().any(|w| w.eq_ignore_ascii_case(&nt)) {
                    whitelist.push(nt);
                    let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_WHITELIST, &whitelist);
                }
            }
            for inst in device_instances {
                if !inst.trim().is_empty()
                    && !blacklist.iter().any(|b| b.eq_ignore_ascii_case(inst))
                {
                    blacklist.push(inst.clone());
                }
            }
            let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_BLACKLIST, &blacklist);
            let active = 1u8;
            let mut ret = 0u32;
            unsafe {
                let _ = DeviceIoControl(
                    h,
                    IOCTL_HIDHIDE_SET_ACTIVE,
                    (&active as *const u8).cast(),
                    1,
                    std::ptr::null_mut(),
                    0,
                    &mut ret,
                    std::ptr::null_mut(),
                );
                CloseHandle(h);
            }
            Ok(device_instances.len())
        } else {
            blacklist.retain(|b| !device_instances.iter().any(|d| b.eq_ignore_ascii_case(d)));
            let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_BLACKLIST, &blacklist);
            if blacklist.is_empty() {
                let inactive = 0u8;
                let mut ret = 0u32;
                unsafe {
                    let _ = DeviceIoControl(
                        h,
                        IOCTL_HIDHIDE_SET_ACTIVE,
                        (&inactive as *const u8).cast(),
                        1,
                        std::ptr::null_mut(),
                        0,
                        &mut ret,
                        std::ptr::null_mut(),
                    );
                }
            }
            unsafe { CloseHandle(h) };
            Ok(0)
        }
    }

    /// Ensures this executable can still enumerate blacklisted controllers from a previous
    /// session (for example after a crash or forced close left HidHide active).
    pub fn hidhide_ensure_self_whitelisted() {
        let Some(h) = open_hidhide() else {
            return;
        };
        if let Some(nt) = std::env::current_exe().ok().and_then(|p| to_nt_device_path(&p)) {
            let mut wl = hidhide_get_list(h, IOCTL_HIDHIDE_GET_WHITELIST);
            if !wl.iter().any(|w| w.eq_ignore_ascii_case(&nt)) {
                wl.push(nt);
                let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_WHITELIST, &wl);
            }
        }
        unsafe { CloseHandle(h) };
    }

    pub fn hidhide_clear_all_for_uninstall() {
        let Some(h) = open_hidhide() else {
            return;
        };
        let empty: Vec<String> = Vec::new();
        let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_BLACKLIST, &empty);
        if let Some(nt) = std::env::current_exe().ok().and_then(|p| to_nt_device_path(&p)) {
            let mut wl = hidhide_get_list(h, IOCTL_HIDHIDE_GET_WHITELIST);
            wl.retain(|item| !item.eq_ignore_ascii_case(&nt));
            let _ = hidhide_set_list(h, IOCTL_HIDHIDE_SET_WHITELIST, &wl);
        }
        let inactive = 0u8;
        let mut ret = 0u32;
        unsafe {
            let _ = DeviceIoControl(
                h,
                IOCTL_HIDHIDE_SET_ACTIVE,
                (&inactive as *const u8).cast(),
                1,
                std::ptr::null_mut(),
                0,
                &mut ret,
                std::ptr::null_mut(),
            );
            CloseHandle(h);
        }
    }
}

#[cfg(target_os = "windows")]
pub use win_drivers::{
    hidhide_apply_cloaking, hidhide_clear_all_for_uninstall, hidhide_ensure_self_whitelisted,
    hidhide_get_active, is_hidhide_installed, is_vigem_installed, Ds4Report, VigemSession,
    XusbReport,
};

#[cfg(not(target_os = "windows"))]
pub fn is_vigem_installed() -> bool {
    false
}
#[cfg(not(target_os = "windows"))]
pub fn is_hidhide_installed() -> bool {
    false
}
#[cfg(not(target_os = "windows"))]
pub fn hidhide_get_active() -> bool {
    false
}
#[cfg(not(target_os = "windows"))]
pub fn hidhide_apply_cloaking(_cloak: bool, _device_instances: &[String]) -> Result<usize, String> {
    Ok(0)
}
#[cfg(not(target_os = "windows"))]
pub fn hidhide_ensure_self_whitelisted() {}

#[cfg(not(target_os = "windows"))]
pub fn hidhide_clear_all_for_uninstall() {}

pub fn get_driver_status(
    active_output_mode: OutputMode,
    virtual_target_connected: bool,
    cloaked_device_count: usize,
) -> DriverStatus {
    let vigem = is_vigem_installed();
    let hidhide = is_hidhide_installed();
    let hh_active = if hidhide { hidhide_get_active() } else { false };
    DriverStatus {
        vigem_installed: vigem,
        hidhide_installed: hidhide,
        hidhide_active: hh_active,
        active_output_mode,
        virtual_target_connected,
        cloaked_device_count,
        vigem_version_note: if vigem {
            "Ready".to_string()
        } else {
            #[cfg(target_os = "windows")]
            {
                if win_drivers::is_vigem_service_running() {
                    "Service running — reboot PC or re-install ViGEmBus to enumerate device".to_string()
                } else {
                    "Optional — install only for Virtual Xbox 360 / DS4 games".to_string()
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                "Optional — install only for Virtual Xbox 360 / DS4 games".to_string()
            }
        },
        hidhide_note: if hidhide {
            if hh_active {
                "Physical controller cloaked while Virtual profile active".to_string()
            } else {
                "HidHide ready (uncloaked in Passthrough)".to_string()
            }
        } else {
            "Optional — blocks double-input during Virtual Xbox/DS4".to_string()
        },
    }
}

/// Installs signed ViGEmBus and HidHide kernel drivers on Windows by downloading the
/// official Nefarius release installers over HTTPS (TLS 1.2) and executing them with
/// UAC elevation (`-Verb RunAs`).
pub fn install_virtual_controller_drivers(driver: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        if driver == "both" {
            let mut results = Vec::new();
            if !is_vigem_installed() {
                results.push(install_virtual_controller_drivers("vigem")?);
            }
            if !is_hidhide_installed() {
                results.push(install_virtual_controller_drivers("hidhide")?);
            }
            if results.is_empty() {
                return Ok("ViGEmBus & HidHide are already installed".to_string());
            }
            return Ok(results.join(" • "));
        }

        let (label, exe_name, silent_args, ps_url_resolver) = match driver {
            "vigem" => (
                "ViGEmBus",
                "ViGEmBus_installer.exe",
                "/qn /norestart",
                "$url = 'https://github.com/nefarius/ViGEmBus/releases/download/v1.22.0/ViGEmBus_1.22.0_x64_x86_arm64.exe'".to_string(),
            ),
            "hidhide" => (
                "HidHide",
                "HidHide_installer.exe",
                "/exenoui /qn /norestart",
                "$url = 'https://github.com/nefarius/HidHide/releases/download/v1.5.230.0/HidHide_1.5.230_x64.exe'; \
                 try { \
                   $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/nefarius/HidHide/releases/latest' -Headers @{ 'User-Agent' = 'CouchCord' } -TimeoutSec 12; \
                   $asset = $rel.assets | Where-Object { $_.name -match '\\.exe$' } | Select-Object -First 1; \
                   if ($asset -and $asset.browser_download_url) { $url = $asset.browser_download_url } \
                 } catch {}"
                    .to_string(),
            ),
            _ => return Err("Unknown driver target".to_string()),
        };

        let repair_broken_vigem = if driver == "vigem" && !is_vigem_installed() && win_drivers::is_vigem_service_running() {
            "$uninst = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'ViGEm' } | Select-Object -First 1; \
             if ($uninst -and $uninst.PSChildName) { Start-Process 'msiexec.exe' -ArgumentList \"/x $($uninst.PSChildName) /qn /norestart\" -Verb RunAs -Wait | Out-Null }; "
        } else {
            ""
        };

        let ps_script = format!(
            "$ErrorActionPreference = 'Stop'; \
             [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
             $dir = Join-Path $env:TEMP 'CouchCordDrivers'; \
             if (-not (Test-Path $dir)) {{ New-Item -ItemType Directory -Path $dir -Force | Out-Null }}; \
             $out = Join-Path $dir '{exe_name}'; \
             {ps_url_resolver}; \
             Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing -Headers @{{ 'User-Agent' = 'CouchCord' }}; \
             if (-not (Test-Path $out)) {{ throw 'Downloaded installer file is missing' }}; \
             $len = (Get-Item $out).Length; \
             if ($len -lt 102400) {{ throw \"Downloaded installer is unexpectedly small ($len bytes)\" }}; \
             {repair_broken_vigem}\
             $p = Start-Process -FilePath $out -ArgumentList '{silent_args}' -Verb RunAs -Wait -PassThru; \
             $code = $p.ExitCode; \
             if ($code -ne 0 -and $code -ne 3010) {{ \
               $p2 = Start-Process -FilePath $out -ArgumentList '/passive /norestart' -Verb RunAs -Wait -PassThru; \
               $code = $p2.ExitCode; \
             }}; \
             Write-Output \"EXIT_CODE=$code\""
        );

        let output = std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-WindowStyle",
                "Hidden",
                "-Command",
                &ps_script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to invoke PowerShell driver installer: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let exit_code = stdout
            .lines()
            .find_map(|line| line.trim().strip_prefix("EXIT_CODE="))
            .and_then(|s| s.parse::<i32>().ok());

        if !output.status.success() {
            let detail = stderr.trim();
            return Err(format!(
                "Failed to install {label}: {}",
                if detail.is_empty() {
                    "UAC prompt was cancelled or download failed"
                } else {
                    detail
                }
            ));
        }

        match exit_code {
            Some(0) => {
                if driver == "hidhide" && !is_hidhide_installed() {
                    Ok("Installed HidHide cleanly. Reboot Windows to activate HidHide.".to_string())
                } else if driver == "vigem" && !is_vigem_installed() {
                    Err("ViGEmBus installer finished, but the virtual bus device is not enumerated yet. Please reboot Windows and test again.".to_string())
                } else {
                    Ok(format!("Installed {label} cleanly"))
                }
            }
            Some(3010) => {
                if driver == "hidhide" {
                    Ok("Installed HidHide (reboot required). Reboot Windows to activate HidHide.".to_string())
                } else {
                    Ok(format!("Installed {label} cleanly (reboot recommended)"))
                }
            }
            Some(other) => Err(format!(
                "{label} installer returned exit code {other}. Try running CouchCord as administrator or install manually from nefarius.at"
            )),
            None => Err(format!(
                "{label} installer did not report an exit code. {}",
                stderr.trim()
            )),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = driver;
        Err("Driver installation is only supported on Windows".to_string())
    }
}

pub fn test_virtual_driver(mode: OutputMode) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        if mode == OutputMode::Passthrough {
            return Ok("Passthrough mode uses your physical controller directly (no ViGEmBus target needed).".to_string());
        }
        static TEST_SERIAL: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(2);
        let serial = 2 + (TEST_SERIAL.fetch_add(1, std::sync::atomic::Ordering::Relaxed) % 14);
        let mut session = VigemSession::new_with_serial(serial);
        if let Err(err) = session.ensure_connected(mode) {
            if !win_drivers::is_vigem_installed() && win_drivers::is_vigem_service_running() {
                return Err("ViGEmBus service is running, but its virtual bus device is not enumerated. Reboot PC or re-run Install Drivers.".to_string());
            }
            return Err(err);
        }
        std::thread::sleep(std::time::Duration::from_millis(80));
        let submit_ok = match mode {
            OutputMode::VirtualX360 => session.submit_x360(XusbReport {
                buttons: 0,
                left_trigger: 0,
                right_trigger: 0,
                thumb_lx: 0,
                thumb_ly: 0,
                thumb_rx: 0,
                thumb_ry: 0,
            }),
            OutputMode::VirtualDs4 => session.submit_ds4(Ds4Report {
                thumb_lx: 128,
                thumb_ly: 128,
                thumb_rx: 128,
                thumb_ry: 128,
                buttons: 8,
                special: 0,
                trigger_l: 0,
                trigger_r: 0,
            }),
            OutputMode::Passthrough => true,
        };
        session.unplug();
        if !submit_ok {
            return Err("ViGEmBus target connected, but report submission failed".to_string());
        }
        let label = match mode {
            OutputMode::VirtualX360 => "Virtual Xbox 360",
            OutputMode::VirtualDs4 => "Virtual DS4",
            OutputMode::Passthrough => "Passthrough",
        };
        Ok(format!("{label} target plugged in and verified cleanly via ViGEmBus."))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = mode;
        Err("Virtual driver testing is only supported on Windows".to_string())
    }
}

fn collect_couchcord_data_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for env_key in ["LOCALAPPDATA", "APPDATA"] {
        if let Ok(base) = std::env::var(env_key) {
            let b = PathBuf::from(base);
            for folder in ["CouchCord", "com.couchcord.app"] {
                let candidate = b.join(folder);
                if candidate.exists() && !dirs.contains(&candidate) {
                    dirs.push(candidate);
                }
            }
        }
    }
    dirs
}

#[cfg(target_os = "windows")]
fn find_windows_uninstaller() -> Option<(String, PathBuf)> {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in ["uninstall.exe", "Uninstall CouchCord.exe", "unins000.exe"] {
                let cand = dir.join(name);
                if cand.exists() {
                    return Some(("NSIS".to_string(), cand));
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn find_windows_uninstaller() -> Option<(String, PathBuf)> {
    None
}

pub fn inspect_uninstall_plan() -> UninstallPlanSummary {
    let dirs = collect_couchcord_data_dirs()
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();
    let installer = find_windows_uninstaller();
    let ds4_synced = std::env::var("APPDATA")
        .map(|a| PathBuf::from(a).join("DS4Windows").join("Profiles").join("CouchCord.xml").exists())
        .unwrap_or(false);

    UninstallPlanSummary {
        has_installer: installer.is_some(),
        installer_kind: installer.map(|(k, _)| k).unwrap_or_else(|| "Portable".to_string()),
        vigem_installed: is_vigem_installed(),
        hidhide_installed: is_hidhide_installed(),
        data_dirs: dirs,
        autostart_task_present: true,
        ds4_profile_synced: ds4_synced,
    }
}

/// Performs an ordered, zero-trace complete uninstall of CouchCord:
/// 1. Restores physical controllers (HidHide uncloak + unplug virtual targets)
/// 2. Removes logon autostart tasks and reverts shell/DS4Windows sync entries
/// 3. Deletes CouchCord profiles, custom game covers, settings, and WebView2 data
/// 4. Optionally uninstalls ViGEmBus / HidHide if requested
/// 5. Spawns Windows uninstaller or clean portable post-exit self-delete script and terminates
pub fn execute_complete_uninstall(
    app: &AppHandle,
    remove_drivers: bool,
) -> Result<String, String> {
    // 1. Hardware restoration: uncloak any hidden pads & release HidHide whitelist
    hidhide_clear_all_for_uninstall();

    // 2. Remove logon autostart task & registry startup
    let _ = platform::set_autostart_enabled(app, false);

    // 3. Clean up legacy CouchCord.xml profile / Auto Profiles.xml reference if present
    #[cfg(target_os = "windows")]
    if let Ok(appdata) = std::env::var("APPDATA") {
        let ds4_dir = PathBuf::from(appdata).join("DS4Windows");
        let legacy_profile = ds4_dir.join("Profiles").join("CouchCord.xml");
        if legacy_profile.exists() {
            let _ = std::fs::remove_file(legacy_profile);
        }
    }

    // 4. Purge settings, controller profiles, auto-profile rules, custom games, covers
    let dirs = collect_couchcord_data_dirs();
    for dir in &dirs {
        let _ = std::fs::remove_dir_all(dir);
    }

    // 5. Optionally remove ViGEmBus / HidHide via winget if checked
    #[cfg(target_os = "windows")]
    if remove_drivers {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        for pkg in ["Nefarius.HidHide", "Nefarius.ViGEmBus"] {
            let _ = std::process::Command::new("winget.exe")
                .args(["uninstall", "--id", pkg, "-e", "--silent"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = remove_drivers;

    // 6. Schedule post-exit uninstaller / WebView2 cache & binary sweep, then exit
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let dir_args: String = dirs
            .iter()
            .map(|d| format!("rmdir /S /Q \"{}\"", d.to_string_lossy()))
            .collect::<Vec<_>>()
            .join(" & ");

        if let Some((_, uninstaller)) = find_windows_uninstaller() {
            let cmd = format!(
                "timeout /t 1 /nobreak >nul & start \"\" \"{}\" /S{}",
                uninstaller.to_string_lossy(),
                if dir_args.is_empty() { String::new() } else { format!(" & {dir_args}") }
            );
            let _ = std::process::Command::new("cmd.exe")
                .args(["/C", &cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        } else if let Ok(exe) = std::env::current_exe() {
            let cmd = format!(
                "timeout /t 2 /nobreak >nul & {}{}del /F /Q \"{}\"",
                dir_args,
                if dir_args.is_empty() { "" } else { " & " },
                exe.to_string_lossy()
            );
            let _ = std::process::Command::new("cmd.exe")
                .args(["/C", &cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
    }

    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        handle.exit(0);
    });

    Ok("CouchCord uninstall initiated; controllers and Windows defaults restored.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dualsense_bt_output_report_includes_valid_crc32_and_rgb() {
        let pkt = build_dualsense_output_report(true, 128, 64, [0x63, 0x66, 0xF1], 0x01, 3, None);
        assert_eq!(pkt.len(), 78);
        assert_eq!(pkt[0], 0x31);
        assert_eq!(pkt[4], 64);
        assert_eq!(pkt[5], 128);
        assert_eq!(pkt[46], 0x63);
        assert_eq!(pkt[47], 0x66);
        assert_eq!(pkt[48], 0xF1);

        let mut check = Vec::with_capacity(75);
        check.push(0xA2);
        check.extend_from_slice(&pkt[..74]);
        let expected_crc = crc32_ieee(&check).to_le_bytes();
        assert_eq!(&pkt[74..78], &expected_crc);
    }

    #[test]
    fn utf16_multistring_roundtrip() {
        let src = vec![
            r"\Device\HarddiskVolume3\Games\couchcord.exe".to_string(),
            r"HID\VID_054C&PID_0CE6\7&1234".to_string(),
        ];
        let encoded = encode_utf16_multi_string(&src);
        assert_eq!(&encoded[encoded.len() - 2..], &[0, 0]);
        let decoded = decode_utf16_multi_string(&encoded);
        assert_eq!(decoded, src);
    }
}

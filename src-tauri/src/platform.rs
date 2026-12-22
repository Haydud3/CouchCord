use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_autostart::ManagerExt as AutostartExt;

#[cfg(target_os = "windows")]
use std::sync::atomic::{AtomicIsize, Ordering};

#[cfg(target_os = "windows")]
const TASK_NAME: &str = "CouchCordLogon";
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
static LAST_EXTERNAL_HWND: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static SINGLE_INSTANCE_MUTEX: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static SINGLE_INSTANCE_WAKE_EVENT: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static SINGLE_INSTANCE_OSK_EVENT: AtomicIsize = AtomicIsize::new(0);
#[cfg(target_os = "windows")]
static AUTO_OSK_COOLDOWN_UNTIL_MS: std::sync::atomic::AtomicU64 =
    std::sync::atomic::AtomicU64::new(0);

#[cfg(target_os = "windows")]
pub fn last_external_hwnd() -> isize {
    LAST_EXTERNAL_HWND.load(Ordering::Relaxed)
}

#[cfg(not(target_os = "windows"))]
pub fn last_external_hwnd() -> isize {
    0
}

#[cfg(target_os = "windows")]
pub fn clear_last_external_hwnd(hwnd: isize) {
    let _ = LAST_EXTERNAL_HWND.compare_exchange(hwnd, 0, Ordering::SeqCst, Ordering::Relaxed);
}

#[cfg(not(target_os = "windows"))]
pub fn clear_last_external_hwnd(_hwnd: isize) {}

#[cfg(target_os = "windows")]
pub fn set_last_external_hwnd(hwnd: isize) {
    if hwnd != 0 {
        LAST_EXTERNAL_HWND.store(hwnd, Ordering::SeqCst);
    }
}

#[cfg(not(target_os = "windows"))]
pub fn set_last_external_hwnd(_hwnd: isize) {}

/// Marks a 3.5s cooldown so closing/submitting standalone OSK never immediately re-triggers on the same input field.
pub fn suppress_auto_osk_briefly() {
    #[cfg(target_os = "windows")]
    {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        AUTO_OSK_COOLDOWN_UNTIL_MS.store(now.saturating_add(3500), Ordering::SeqCst);
    }
}

pub fn is_auto_osk_in_cooldown() -> bool {
    #[cfg(target_os = "windows")]
    {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        now < AUTO_OSK_COOLDOWN_UNTIL_MS.load(Ordering::Relaxed)
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

/// Injects text into `target_hwnd` (falling back to current foreground window)
/// using virtual keys + hardware scan codes (`VkKeyScanW` + `MapVirtualKeyW`) so
/// Unreal Engine / DirectInput games (e.g. Fortnite) and browsers accept every character,
/// with Unicode `SendInput` fallback for symbols/emojis outside the keyboard layout.
pub fn type_text_via_sendinput(target_hwnd: isize, text: &str, press_enter: bool) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
            MapVirtualKeyW, SendInput, VkKeyScanW, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT,
            KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, MAPVK_VK_TO_VSC, VK_LSHIFT, VK_RETURN,
        };
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            BringWindowToTop, GetForegroundWindow, IsWindow, SetForegroundWindow,
            SwitchToThisWindow,
        };

        let send_one = |vk: u16, scan: u16, flags: u32| {
            let input = INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: vk,
                        wScan: scan,
                        dwFlags: flags,
                        time: 0,
                        dwExtraInfo: 0,
                    },
                },
            };
            // SAFETY: Single valid Win32 INPUT struct.
            unsafe {
                let _ = SendInput(1, &input, std::mem::size_of::<INPUT>() as i32);
            }
        };

        // SAFETY: Re-assert foreground focus on external game/app window before sending keys,
        // waiting briefly so 60Hz game loops (Unreal Engine / DirectInput) have active focus.
        unsafe {
            let hwnd = if target_hwnd != 0 && IsWindow(target_hwnd as HWND) != 0 {
                target_hwnd as HWND
            } else {
                GetForegroundWindow()
            };
            if !hwnd.is_null() && IsWindow(hwnd) != 0 {
                for _ in 0..3 {
                    if GetForegroundWindow() == hwnd {
                        break;
                    }
                    BringWindowToTop(hwnd);
                    SetForegroundWindow(hwnd);
                    SwitchToThisWindow(hwnd, 1);
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(60));

        let shift_scan = unsafe { MapVirtualKeyW(VK_LSHIFT as u32, MAPVK_VK_TO_VSC) } as u16;

        for unit in text.encode_utf16() {
            let vk_res = unsafe { VkKeyScanW(unit) };
            let modifiers = (vk_res >> 8) & 0xff;
            if vk_res != -1 && (modifiers & !1) == 0 {
                let vk = (vk_res & 0xff) as u16;
                let scan = unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16;
                let need_shift = (modifiers & 1) != 0;
                if need_shift {
                    send_one(VK_LSHIFT, shift_scan, 0);
                    std::thread::sleep(std::time::Duration::from_millis(12));
                }
                send_one(vk, scan, 0);
                // Hold >= 28ms so 60Hz game loops (e.g. Fortnite/Unreal Slate) reliably sample keydown.
                std::thread::sleep(std::time::Duration::from_millis(28));
                send_one(vk, scan, KEYEVENTF_KEYUP);
                if need_shift {
                    std::thread::sleep(std::time::Duration::from_millis(10));
                    send_one(VK_LSHIFT, shift_scan, KEYEVENTF_KEYUP);
                }
            } else {
                send_one(0, unit, KEYEVENTF_UNICODE);
                std::thread::sleep(std::time::Duration::from_millis(20));
                send_one(0, unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
            }
            std::thread::sleep(std::time::Duration::from_millis(18));
        }

        if press_enter {
            let enter_scan = unsafe { MapVirtualKeyW(VK_RETURN as u32, MAPVK_VK_TO_VSC) } as u16;
            send_one(VK_RETURN, enter_scan, 0);
            std::thread::sleep(std::time::Duration::from_millis(30));
            send_one(VK_RETURN, enter_scan, KEYEVENTF_KEYUP);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (target_hwnd, text, press_enter);
    }
}

/// Enforces a single running instance of CouchCord.
/// Returns `true` if this process owns the lock, or `false` if another instance
/// is already running (signaling HUD open or standalone keyboard if requested).
pub fn acquire_single_instance_or_wake(wake_existing: bool, wake_keyboard: bool) -> bool {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
        use windows_sys::Win32::System::Threading::{
            CreateEventW, CreateMutexW, OpenEventW, SetEvent, EVENT_MODIFY_STATE,
        };

        let mutex_name: Vec<u16> = "Local\\CouchCordSingleInstance\0".encode_utf16().collect();
        let event_name: Vec<u16> = "Local\\CouchCordWakeEvent\0".encode_utf16().collect();
        let osk_event_name: Vec<u16> = "Local\\CouchCordKeyboardEvent\0".encode_utf16().collect();

        // SAFETY: Valid null-terminated UTF-16 names; handles stay open for process lifetime.
        unsafe {
            let mutex = CreateMutexW(std::ptr::null(), 0, mutex_name.as_ptr());
            let already = GetLastError() == ERROR_ALREADY_EXISTS;
            if already {
                let target_event = if wake_keyboard {
                    Some(osk_event_name.as_ptr())
                } else if wake_existing {
                    Some(event_name.as_ptr())
                } else {
                    None
                };
                if let Some(name_ptr) = target_event {
                    let ev = OpenEventW(EVENT_MODIFY_STATE, 0, name_ptr);
                    if !ev.is_null() {
                        SetEvent(ev);
                        windows_sys::Win32::Foundation::CloseHandle(ev);
                    }
                }
                if !mutex.is_null() {
                    windows_sys::Win32::Foundation::CloseHandle(mutex);
                }
                return false;
            }

            if !mutex.is_null() {
                SINGLE_INSTANCE_MUTEX.store(mutex as isize, Ordering::SeqCst);
            }
            let wake_ev = CreateEventW(std::ptr::null(), 0, 0, event_name.as_ptr());
            if !wake_ev.is_null() {
                SINGLE_INSTANCE_WAKE_EVENT.store(wake_ev as isize, Ordering::SeqCst);
            }
            let osk_ev = CreateEventW(std::ptr::null(), 0, 0, osk_event_name.as_ptr());
            if !osk_ev.is_null() {
                SINGLE_INSTANCE_OSK_EVENT.store(osk_ev as isize, Ordering::SeqCst);
            }
            true
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (wake_existing, wake_keyboard);
        true
    }
}

/// Spawns zero-CPU blocking waiters on wake + standalone keyboard events.
pub fn spawn_single_instance_wake_listener<F, K>(on_wake: F, on_keyboard: K)
where
    F: Fn() + Send + 'static,
    K: Fn() + Send + 'static,
{
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::{HANDLE, WAIT_OBJECT_0};
        use windows_sys::Win32::System::Threading::{WaitForSingleObject, INFINITE};

        let raw = SINGLE_INSTANCE_WAKE_EVENT.load(Ordering::SeqCst);
        if raw != 0 {
            std::thread::spawn(move || {
                let handle = raw as HANDLE;
                loop {
                    // SAFETY: `handle` lives until process exit.
                    let res = unsafe { WaitForSingleObject(handle, INFINITE) };
                    if res != WAIT_OBJECT_0 {
                        break;
                    }
                    on_wake();
                }
            });
        }
        let raw_osk = SINGLE_INSTANCE_OSK_EVENT.load(Ordering::SeqCst);
        if raw_osk != 0 {
            std::thread::spawn(move || {
                let handle = raw_osk as HANDLE;
                loop {
                    // SAFETY: `handle` lives until process exit.
                    let res = unsafe { WaitForSingleObject(handle, INFINITE) };
                    if res != WAIT_OBJECT_0 {
                        break;
                    }
                    on_keyboard();
                }
            });
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (on_wake, on_keyboard);
    }
}

/// Trims physical working-set pages from CouchCord and its child WebView2 processes
/// so idle/hidden background RAM drops dramatically without terminating Discord.
pub fn trim_couchcord_working_sets() -> usize {
    #[cfg(target_os = "windows")]
    {
        use std::collections::HashSet;
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };
        use windows_sys::Win32::System::ProcessStatus::EmptyWorkingSet;
        use windows_sys::Win32::System::Threading::{
            GetCurrentProcessId, OpenProcess, SetProcessWorkingSetSize,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
        };

        // SAFETY: Standard Win32 Toolhelp enumeration + working-set trim on self & direct child WebView2 tree.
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

            let mut target_pids: HashSet<u32> = HashSet::new();
            target_pids.insert(self_pid);
            for _pass in 0..3 {
                let mut added = false;
                for (pid, parent_pid, exe) in &entries {
                    if target_pids.contains(parent_pid)
                        && !target_pids.contains(pid)
                        && exe.contains("msedgewebview2")
                    {
                        target_pids.insert(*pid);
                        added = true;
                    }
                }
                if !added {
                    break;
                }
            }

            let mut trimmed = 0usize;
            for pid in target_pids {
                let h = OpenProcess(
                    PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                    0,
                    pid,
                );
                if !h.is_null() {
                    let _ = SetProcessWorkingSetSize(h, usize::MAX, usize::MAX);
                    if EmptyWorkingSet(h) != 0 {
                        trimmed += 1;
                    }
                    CloseHandle(h);
                }
            }
            trimmed
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        0
    }
}

/// Suspends or resumes WebView2 rendering when idle & hidden (Eco-Suspend).
pub fn set_webview_suspended(window: &WebviewWindow, suspend: bool) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
        use webview2_com::TrySuspendCompletedHandler;
        use windows_core::Interface;

        let _ = window.with_webview(move |wv| unsafe {
            let Ok(core) = wv.controller().CoreWebView2() else {
                return;
            };
            let Ok(core3) = core.cast::<ICoreWebView2_3>() else {
                return;
            };
            if suspend {
                let handler = TrySuspendCompletedHandler::create(Box::new(|_res, _ok| Ok(())));
                let _ = core3.TrySuspend(&handler);
            } else {
                let _ = core3.Resume();
            }
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, suspend);
    }
}

/// Sets the WebView2 memory usage target level (`LOW` when hidden/headless,
/// `NORMAL` when visible) on runtimes supporting `ICoreWebView2_19`.
#[allow(dead_code)]
pub fn set_webview_memory_usage_target(window: &WebviewWindow, low: bool) {
    #[cfg(target_os = "windows")]
    {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows_core::Interface;

        let _ = window.with_webview(move |wv| unsafe {
            let Ok(core) = wv.controller().CoreWebView2() else {
                return;
            };
            let Ok(core19) = core.cast::<ICoreWebView2_19>() else {
                return;
            };
            let level = if low {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
            } else {
                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
            };
            let _ = core19.SetMemoryUsageTargetLevel(level);
        });
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, low);
    }
}

/// Returns whether DS4Windows is installed and running on this PC.
pub fn ds4windows_status() -> (bool, bool, String) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::System::Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
            TH32CS_SNAPPROCESS,
        };

        let installed = find_ds4windows_exe().is_some();
        let default_profile = std::env::var("APPDATA")
            .ok()
            .map(|a| read_controller1_default_profile(&std::path::PathBuf::from(a).join("DS4Windows")))
            .unwrap_or_else(|| "Default".to_string());

        let mut running = false;
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap != INVALID_HANDLE_VALUE && !snap.is_null() {
                let mut pe: PROCESSENTRY32W = std::mem::zeroed();
                pe.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
                if Process32FirstW(snap, &mut pe) != 0 {
                    loop {
                        let len = pe
                            .szExeFile
                            .iter()
                            .position(|&c| c == 0)
                            .unwrap_or(pe.szExeFile.len());
                        let exe =
                            String::from_utf16_lossy(&pe.szExeFile[..len]).to_ascii_lowercase();
                        if exe == "ds4windows.exe" {
                            running = true;
                            break;
                        }
                        if Process32NextW(snap, &mut pe) == 0 {
                            break;
                        }
                    }
                }
                CloseHandle(snap);
            }
        }
        (installed, running, default_profile)
    }

    #[cfg(not(target_os = "windows"))]
    {
        (false, false, String::new())
    }
}

/// Configures persistent overlay behavior on the main webview window.
pub fn configure_overlay_window(window: &WebviewWindow) {
    let _ = window.set_always_on_top(true);
    let _ = window.set_skip_taskbar(true);

    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{SetClassLongPtrW, GCLP_HBRBACKGROUND};

        if let Ok(hwnd_raw) = window.hwnd() {
            let hwnd = hwnd_raw.0 as HWND;
            if !hwnd.is_null() {
                // Prevent Win32 default white class brush from flashing before DWM/WebView2 paints.
                // SAFETY: Valid process HWND; clearing GCLP_HBRBACKGROUND to NULL is safe.
                unsafe {
                    let _ = SetClassLongPtrW(hwnd, GCLP_HBRBACKGROUND, 0);
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        let _ = window.set_visible_on_all_workspaces(true);
    }
}

/// Cloaks or uncloaks a window via DWM (`DWMWA_CLOAK = 13`) so Chromium can render resized
/// transparent frames while invisible to the user, eliminating white flashes and stretching.
pub fn set_window_cloaked(window: &WebviewWindow, cloaked: bool) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;

        let Ok(hwnd_raw) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd_raw.0 as HWND;
        if hwnd.is_null() {
            return;
        }
        const DWMWA_CLOAK: u32 = 13;
        let val: i32 = if cloaked { 1 } else { 0 };
        // SAFETY: Valid HWND and 4-byte BOOL attribute per DwmSetWindowAttribute spec.
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_CLOAK,
                (&val as *const i32).cast(),
                std::mem::size_of::<i32>() as u32,
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, cloaked);
    }
}

/// Returns the visible Task Manager `HWND` if Windows Task Manager (`TaskManagerWindow`) is open.
#[cfg(target_os = "windows")]
fn find_visible_task_manager_hwnd() -> Option<windows_sys::Win32::Foundation::HWND> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{FindWindowW, IsWindowVisible};
    let cls: Vec<u16> = "TaskManagerWindow\0".encode_utf16().collect();
    // SAFETY: Valid null-terminated UTF-16 class name.
    unsafe {
        let hwnd = FindWindowW(cls.as_ptr(), std::ptr::null());
        if !hwnd.is_null() && IsWindowVisible(hwnd) != 0 {
            Some(hwnd)
        } else {
            None
        }
    }
}

/// Returns `true` when Windows Task Manager (`TaskManagerWindow`) is open and visible.
pub fn is_task_manager_open() -> bool {
    #[cfg(target_os = "windows")]
    {
        find_visible_task_manager_hwnd().is_some()
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

/// Ensures CouchCord sits beneath Task Manager whenever Task Manager is open,
/// while staying topmost over normal desktop/game windows otherwise.
pub fn sync_overlay_zorder_for_taskmgr(window: &WebviewWindow, should_be_topmost: bool) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, HWND_BOTTOM, HWND_NOTOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        };
        if find_visible_task_manager_hwnd().is_some() {
            let _ = window.set_always_on_top(false);
            if let Ok(hwnd_raw) = window.hwnd() {
                let hwnd = hwnd_raw.0 as HWND;
                if !hwnd.is_null() {
                    // Use HWND_NOTOPMOST + HWND_BOTTOM (never tm_hwnd, which UIPI rejects if Taskmgr is elevated).
                    unsafe {
                        let _ = SetWindowPos(
                            hwnd,
                            HWND_NOTOPMOST,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        );
                        let _ = SetWindowPos(
                            hwnd,
                            HWND_BOTTOM,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        );
                    }
                }
            }
            return;
        }
    }
    let _ = window.set_always_on_top(should_be_topmost);
}

/// Claims OS focus so controller/keyboard input lands in CouchCord instead of
/// bleeding into a borderless fullscreen game behind the overlay.
pub fn focus_overlay_window(window: &WebviewWindow) {
    let _ = window.set_focusable(true);
    let taskmgr_open = is_task_manager_open();
    let _ = window.set_always_on_top(!taskmgr_open);

    #[cfg(target_os = "windows")]
    {
        if !taskmgr_open {
            windows_force_foreground(window);
        }
    }

    let _ = window.set_focus();

    #[cfg(target_os = "macos")]
    {
        let _ = window.set_visible_on_all_workspaces(true);
    }

    #[cfg(target_os = "linux")]
    {
        let _ = window.set_focus();
    }
}

/// Releases overlay focus back to the previous external game/app window when
/// dismissing to compact PiP or hidden tray mode so DS4Windows Auto-Profiles and
/// game controls immediately resume.
pub fn release_overlay_focus(window: &WebviewWindow, keep_unfocusable: bool) {
    if keep_unfocusable {
        let _ = window.set_focusable(false);
    }

    #[cfg(target_os = "windows")]
    {
        windows_restore_previous_foreground(window);
    }
}

/// Removes Windows 11 DWM border, rounded-corner frame, shadow, and resize
/// chrome while in compact PiP mode so only floating avatars/names appear.
pub fn set_pip_window_style(window: &WebviewWindow, is_pip: bool) {
    let _ = window.set_shadow(false);
    let _ = window.set_resizable(!is_pip);

    #[cfg(target_os = "windows")]
    {
        windows_apply_pip_dwm(window, is_pip);
    }
}

/// Ensures DS4Windows (if installed on Windows) switches Controller 1 to a
/// dedicated `CouchCord` profile while `couchcord.exe` is in the foreground.
/// That profile leaves virtual ViGEm connected (no disconnect popup) with all
/// gamepad buttons/sticks unbound and mapped to CouchCord keyboard navigation,
/// cutting controller inputs to background games like Fortnite.
pub fn ensure_ds4windows_game_isolation() -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        windows_sync_ds4windows_profile()
    }

    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

/// Switches DS4Windows Controller 1 in real time between `CouchCord` (while the
/// HUD is open) and the user's configured default gaming profile (when closed or
/// in compact PiP). Runs asynchronously so it never blocks UI responsiveness.
pub fn switch_ds4_profile(couchcord_active: bool) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        std::thread::spawn(move || {
            let Some(ds4_exe) = find_ds4windows_exe() else {
                return;
            };
            let target_profile = if couchcord_active {
                "CouchCord".to_string()
            } else {
                let Ok(appdata) = std::env::var("APPDATA") else {
                    return;
                };
                let ds4_dir = std::path::PathBuf::from(appdata).join("DS4Windows");
                read_controller1_default_profile(&ds4_dir)
            };

            let cmd_arg = format!("LoadTempProfile.1.{target_profile}");
            let _ = Command::new(ds4_exe)
                .args(["-command", &cmd_arg])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = couchcord_active;
    }
}

/// Checks whether CouchCord logon autostart is active (Task Scheduler on Windows,
/// tauri-plugin-autostart on macOS/Linux).
pub fn is_autostart_enabled(app: &AppHandle) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        let task_ok = Command::new("schtasks.exe")
            .args(["/Query", "/TN", TASK_NAME])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|out| out.status.success())
            .unwrap_or(false);

        task_ok || app.autolaunch().is_enabled().unwrap_or(false)
    }

    #[cfg(not(target_os = "windows"))]
    {
        app.autolaunch().is_enabled().unwrap_or(false)
    }
}

/// Enables or disables silent logon startup via Windows Task Scheduler (`AtLogOn`
/// for the current user, which succeeds without elevation) with fallback to the
/// standard Run key if Task Scheduler registration fails.
pub fn set_autostart_enabled(app: &AppHandle, enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let exe_ps = exe.to_string_lossy().replace('\'', "''");
            let ps_script = format!(
                "$ErrorActionPreference='Stop'; \
                 $u=\"$env:USERDOMAIN\\$env:USERNAME\"; \
                 $act=New-ScheduledTaskAction -Execute '{exe_ps}' -Argument '--minimized'; \
                 $trig=New-ScheduledTaskTrigger -AtLogOn -User $u; \
                 $set=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero); \
                 Register-ScheduledTask -TaskName '{TASK_NAME}' -Action $act -Trigger $trig -Settings $set -Force | Out-Null"
            );

            let ps_out = Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    &ps_script,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();

            if let Ok(out) = &ps_out {
                if out.status.success() {
                    // Task Scheduler succeeded; avoid duplicate HKCU Run entries.
                    let _ = app.autolaunch().disable();
                    return Ok(());
                }
            }

            // Fallback to HKCU Run key if Task Scheduler is restricted on this host.
            if app.autolaunch().enable().is_ok() {
                return Ok(());
            }

            let err = ps_out
                .map(|o| String::from_utf8_lossy(&o.stderr).to_string())
                .unwrap_or_else(|e| e.to_string());
            Err(err)
        } else {
            let _ = Command::new("powershell.exe")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    &format!("Unregister-ScheduledTask -TaskName '{TASK_NAME}' -Confirm:$false -ErrorAction SilentlyContinue"),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = Command::new("schtasks.exe")
                .args(["/Delete", "/TN", TASK_NAME, "/F"])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            let _ = app.autolaunch().disable();
            Ok(())
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if enabled {
            app.autolaunch().enable().map_err(|e| e.to_string())
        } else {
            app.autolaunch().disable().map_err(|e| e.to_string())
        }
    }
}

#[cfg(target_os = "windows")]
fn windows_apply_pip_dwm(window: &WebviewWindow, is_pip: bool) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;

    let Ok(hwnd_raw) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd_raw.0 as HWND;
    if hwnd.is_null() {
        return;
    }

    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWCP_DEFAULT: u32 = 0;
    const DWMWCP_DONOTROUND: u32 = 1;
    const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;
    const DWMWA_COLOR_DEFAULT: u32 = 0xFFFF_FFFF;

    let corner_pref: u32 = if is_pip { DWMWCP_DONOTROUND } else { DWMWCP_DEFAULT };
    let border_color: u32 = if is_pip { DWMWA_COLOR_NONE } else { DWMWA_COLOR_DEFAULT };

    // SAFETY: Valid HWND and 4-byte u32 attribute values per Win32 DwmSetWindowAttribute spec.
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&corner_pref as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            (&border_color as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
    }
}

/// Applies Win32 non-activating click-through tool-window styles so the
/// Now Playing toast never steals foreground focus or interrupts games/controller input.
pub fn configure_no_activate_toast(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetWindowLongW, SetWindowLongW, GWL_EXSTYLE, WS_EX_APPWINDOW, WS_EX_NOACTIVATE,
            WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
        };

        let Ok(hwnd_raw) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd_raw.0 as HWND;
        if hwnd.is_null() {
            return;
        }

        // SAFETY: Updating extended style flags on a valid Tauri HWND owned by this process.
        unsafe {
            let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
            let next = (ex & !WS_EX_APPWINDOW)
                | WS_EX_NOACTIVATE
                | WS_EX_TOOLWINDOW
                | WS_EX_TRANSPARENT;
            let _ = SetWindowLongW(hwnd, GWL_EXSTYLE, next as i32);
        }
    }
}

/// Captures the current Win32 foreground window handle (or 0 on non-Windows).
pub fn capture_foreground_hwnd() -> isize {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
        // SAFETY: Standard Win32 foreground handle read.
        unsafe { GetForegroundWindow() as isize }
    }
    #[cfg(not(target_os = "windows"))]
    {
        0
    }
}

/// Shows an overlay toast window without activating it (`SW_SHOWNA` + `SWP_NOACTIVATE`),
/// restoring `prev_fg` if WebView2 initialization shifted foreground focus onto the toast.
pub fn show_window_no_activate(window: &WebviewWindow, prev_fg: isize) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetForegroundWindow, IsWindow, SetForegroundWindow, SetWindowPos, ShowWindow,
            HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOWNA,
        };

        configure_no_activate_toast(window);
        let Ok(hwnd_raw) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd_raw.0 as HWND;
        if hwnd.is_null() {
            return;
        }

        // SAFETY: Valid HWND and Win32 non-activating show sequence.
        unsafe {
            ShowWindow(hwnd, SW_SHOWNA);
            SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
            let fg_now = GetForegroundWindow();
            if prev_fg != 0
                && (fg_now == hwnd || (fg_now.is_null() && IsWindow(prev_fg as HWND) != 0))
                && IsWindow(prev_fg as HWND) != 0
            {
                let _ = SetForegroundWindow(prev_fg as HWND);
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = prev_fg;
        let _ = window.show();
    }
}

/// Shows the compact PiP overlay window at top-left without stealing Win32 foreground focus.
pub fn show_pip_no_activate(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::Foundation::HWND;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, ShowWindow, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
            SWP_NOSIZE, SWP_NOZORDER, SW_SHOWNA,
        };

        let _ = window.set_focusable(false);
        let Ok(hwnd_raw) = window.hwnd() else {
            return;
        };
        let hwnd = hwnd_raw.0 as HWND;
        if hwnd.is_null() {
            return;
        }
        // SAFETY: Valid HWND belonging to this process; SW_SHOWNA displays without activation
        // and SWP_FRAMECHANGED commits non-resizable / DWM corner style changes cleanly.
        unsafe {
            ShowWindow(hwnd, SW_SHOWNA);
            SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            );
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window.show();
    }
}

#[cfg(target_os = "windows")]
fn windows_force_foreground(window: &WebviewWindow) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsWindow,
        SetForegroundWindow, SetWindowPos, ShowWindow, SwitchToThisWindow, HWND_TOPMOST,
        SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOW,
    };

    let Ok(hwnd_raw) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd_raw.0 as HWND;
    if hwnd.is_null() {
        return;
    }

    // SAFETY: Never use AttachThreadInput against external fullscreen/anti-cheat
    // game threads (which causes AppHangXProcB1 deadlocks if the game stalls).
    unsafe {
        let fg = GetForegroundWindow();
        let current_pid = GetCurrentProcessId();
        let mut fg_pid: u32 = 0;
        if !fg.is_null() {
            GetWindowThreadProcessId(fg, &mut fg_pid);
        }

        if !fg.is_null() && fg != hwnd && fg_pid != current_pid && IsWindow(fg) != 0 {
            LAST_EXTERNAL_HWND.store(fg as isize, Ordering::SeqCst);
        }

        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
        );
        ShowWindow(hwnd, SW_SHOW);
        BringWindowToTop(hwnd);
        if SetForegroundWindow(hwnd) == 0 && GetForegroundWindow() != hwnd {
            SwitchToThisWindow(hwnd, 1);
        }
    }
}

#[cfg(target_os = "windows")]
fn windows_restore_previous_foreground(window: &WebviewWindow) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, IsWindow, IsWindowVisible, SetForegroundWindow,
    };

    let prev_raw = LAST_EXTERNAL_HWND.load(Ordering::SeqCst);
    if prev_raw == 0 {
        return;
    }
    let prev = prev_raw as HWND;
    let self_raw = window.hwnd().map(|h| h.0 as HWND).unwrap_or(std::ptr::null_mut());

    // SAFETY: Verifies `prev` is still a valid visible window and returns
    // foreground focus back to the underlying game/desktop without AttachThreadInput.
    unsafe {
        if prev.is_null() || prev == self_raw || IsWindow(prev) == 0 || IsWindowVisible(prev) == 0 {
            return;
        }
        if GetForegroundWindow() == self_raw {
            SetForegroundWindow(prev);
        }
    }
}

#[cfg(target_os = "windows")]
fn xml_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[cfg(target_os = "windows")]
fn extract_xml_tag(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let rest = &xml[start..];
    let end = rest.find(&close)?;
    Some(rest[..end].trim().to_string())
}

#[cfg(target_os = "windows")]
fn find_ds4windows_exe() -> Option<std::path::PathBuf> {
    use std::sync::OnceLock;
    static CACHED_EXE: OnceLock<Option<std::path::PathBuf>> = OnceLock::new();
    CACHED_EXE
        .get_or_init(|| {
            let mut candidates: Vec<std::path::PathBuf> = Vec::new();
            if let Ok(local) = std::env::var("LOCALAPPDATA") {
                candidates.push(std::path::PathBuf::from(local).join("DS4Windows").join("DS4Windows.exe"));
            }
            if let Ok(pf) = std::env::var("ProgramFiles") {
                candidates.push(std::path::PathBuf::from(pf).join("DS4Windows").join("DS4Windows.exe"));
            }
            if let Ok(profile) = std::env::var("USERPROFILE") {
                let downloads = std::path::PathBuf::from(&profile).join("Downloads");
                if let Ok(entries) = std::fs::read_dir(&downloads) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        let name = p
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("")
                            .to_ascii_lowercase();
                        if name.contains("ds4windows") && p.is_dir() {
                            candidates.push(p.join("DS4Windows.exe"));
                            candidates.push(p.join("win-x64").join("DS4Windows.exe"));
                        }
                    }
                }
            }
            candidates.into_iter().find(|p| p.is_file())
        })
        .clone()
}

#[cfg(target_os = "windows")]
fn read_controller1_default_profile(ds4_dir: &std::path::Path) -> String {
    let profiles_cfg = std::fs::read_to_string(ds4_dir.join("Profiles.xml")).ok();
    let controller1 = profiles_cfg
        .as_deref()
        .and_then(|c| extract_xml_tag(c, "Controller1"))
        .unwrap_or_else(|| "Default".to_string());
    if controller1.eq_ignore_ascii_case("CouchCord") || controller1.is_empty() {
        "Default".to_string()
    } else {
        controller1
    }
}

#[cfg(target_os = "windows")]
fn read_user_profile_actions(ds4_dir: &std::path::Path) -> String {
    let controller1 = read_controller1_default_profile(ds4_dir);

    let candidate_path = ds4_dir.join("Profiles").join(format!("{controller1}.xml"));
    if let Ok(profile_xml) = std::fs::read_to_string(candidate_path) {
        if let Some(actions) = extract_xml_tag(&profile_xml, "ProfileActions") {
            if !actions.is_empty() {
                return actions;
            }
        }
    }

    if let Ok(actions_xml) = std::fs::read_to_string(ds4_dir.join("Actions.xml")) {
        if actions_xml.contains("Name=\"Discord\"") {
            return "Discord".to_string();
        }
    }
    "Discord".to_string()
}

#[cfg(target_os = "windows")]
fn build_ds4_couchcord_profile_xml(profile_actions: &str) -> String {
    let actions = xml_escape(profile_actions);
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<!-- CouchCord Input-Isolation Profile (Generated by CouchCord) -->
<!-- Disables virtual DS4 buttons, triggers, touchpad & sticks so background games receive zero input -->

<DS4Windows app_version="3.5" config_version="5">
  <touchToggle>False</touchToggle>
  <idleDisconnectTimeout>0</idleDisconnectTimeout>
  <outputDataToDS4>True</outputDataToDS4>
  <Color>88,101,242</Color>
  <TouchpadOutputMode>Controls</TouchpadOutputMode>
  <LSDeadZone>40</LSDeadZone>
  <RSDeadZone>40</RSDeadZone>
  <LSAntiDeadZone>0</LSAntiDeadZone>
  <RSAntiDeadZone>0</RSAntiDeadZone>
  <L2AntiDeadZone>0</L2AntiDeadZone>
  <R2AntiDeadZone>0</R2AntiDeadZone>
  <L2MaxZone>100</L2MaxZone>
  <R2MaxZone>100</R2MaxZone>
  <L2MaxOutput>100</L2MaxOutput>
  <R2MaxOutput>100</R2MaxOutput>
  <L2TwoStageMode>Disabled</L2TwoStageMode>
  <R2TwoStageMode>Disabled</R2TwoStageMode>
  <BTPollRate>4</BTPollRate>
  <LSOutputMode>None</LSOutputMode>
  <RSOutputMode>None</RSOutputMode>
  <OutputContDevice>DS4</OutputContDevice>
  <ProfileActions>{actions}</ProfileActions>
  <Control>
    <Key>
      <L1>114</L1>
      <L2>118</L2>
      <L3>112</L3>
      <R1>115</R1>
      <R2>119</R2>
      <R3>113</R3>
      <Square>116</Square>
      <Triangle>117</Triangle>
      <Circle>27</Circle>
      <Cross>13</Cross>
      <DpadUp>38</DpadUp>
      <DpadRight>39</DpadRight>
      <DpadDown>40</DpadDown>
      <DpadLeft>37</DpadLeft>
      <Share>120</Share>
      <Options>121</Options>
      <LYNeg>38</LYNeg>
      <LYPos>40</LYPos>
      <LXNeg>37</LXNeg>
      <LXPos>39</LXPos>
      <RYNeg>33</RYNeg>
      <RYPos>34</RYPos>
    </Key>
    <Button>
      <TouchLeft>Unbound</TouchLeft>
      <TouchUpper>Unbound</TouchUpper>
      <TouchMulti>Unbound</TouchMulti>
      <TouchRight>Unbound</TouchRight>
      <RXNeg>Unbound</RXNeg>
      <RXPos>Unbound</RXPos>
    </Button>
    <KeyType>
      <TouchLeft>Unbound</TouchLeft>
      <TouchUpper>Unbound</TouchUpper>
      <TouchMulti>Unbound</TouchMulti>
      <TouchRight>Unbound</TouchRight>
      <RXNeg>Unbound</RXNeg>
      <RXPos>Unbound</RXPos>
    </KeyType>
  </Control>
  <ShiftControl />
</DS4Windows>
"#
    )
}

#[cfg(target_os = "windows")]
fn upsert_auto_profiles_xml(existing: &str, exe_path: &str) -> String {
    let escaped_path = xml_escape(exe_path);
    let entry = format!(
        "  <Program path=\"{escaped_path}\">\r\n    <Controller1>CouchCord</Controller1>\r\n    <Controller2>Default</Controller2>\r\n    <Controller3>Default</Controller3>\r\n    <Controller4>Default</Controller4>\r\n    <Controller5>Default</Controller5>\r\n    <Controller6>Default</Controller6>\r\n    <Controller7>Default</Controller7>\r\n    <Controller8>Default</Controller8>\r\n    <TurnOff>false</TurnOff>\r\n  </Program>"
    );

    if existing.contains(&entry) {
        return existing.to_string();
    }

    // Upgrade any prior CouchCord entry for this exact exe_path
    let old_marker_legacy = format!("  <Program path=\"{escaped_path}\" title=\"\">");
    let old_marker = format!("  <Program path=\"{escaped_path}\">");
    let mut base = existing.to_string();
    for marker in [&old_marker_legacy, &old_marker] {
        if let Some(start) = base.find(marker) {
            if let Some(rel_end) = base[start..].find("</Program>") {
                let end = start + rel_end + "</Program>".len();
                let mut trimmed = String::with_capacity(base.len());
                trimmed.push_str(&base[..start]);
                let rest = base[end..].trim_start_matches(['\r', '\n']);
                trimmed.push_str(rest);
                base = trimmed;
                break;
            }
        }
    }

    if base.contains("<Programs />") {
        return base.replace(
            "<Programs />",
            &format!("<Programs>\r\n{entry}\r\n</Programs>"),
        );
    }

    if let Some(close_idx) = base.rfind("</Programs>") {
        let prefix = base[..close_idx].trim_end_matches(['\r', '\n']);
        let mut updated = String::with_capacity(base.len() + entry.len() + 16);
        updated.push_str(prefix);
        updated.push_str("\r\n");
        updated.push_str(&entry);
        updated.push_str("\r\n");
        updated.push_str(&base[close_idx..]);
        return updated;
    }

    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<Programs>\r\n{entry}\r\n</Programs>\r\n"
    )
}

/// Replaces Windows OSK (`osk.exe` / `tabtip.exe`) inside DS4Windows `Actions.xml` `Launch Keyboard`
/// (`PS+Square`) with CouchCord's global keyboard macro (`Ctrl+Alt+Shift+K`) idempotently.
#[cfg(target_os = "windows")]
pub fn update_ds4_launch_keyboard_action(existing_xml: &str) -> String {
    let macro_details = "162/350/164/350/160/350/75/350/75/164/160/162";
    let Some(start) = existing_xml.find("<Action Name=\"Launch Keyboard\">") else {
        return existing_xml.to_string();
    };
    let Some(rel_end) = existing_xml[start..].find("</Action>") else {
        return existing_xml.to_string();
    };
    let end = start + rel_end + "</Action>".len();
    let block = &existing_xml[start..end];
    let lower = block.to_ascii_lowercase();
    if !lower.contains("osk.exe")
        && !lower.contains("tabtip.exe")
        && !lower.contains(macro_details)
    {
        return existing_xml.to_string();
    }

    let replacement = format!(
        "<Action Name=\"Launch Keyboard\">\r\n    <Trigger>PS/Square</Trigger>\r\n    <Type>Macro</Type>\r\n    <Details>{macro_details}</Details>\r\n  </Action>"
    );
    let mut out = String::with_capacity(existing_xml.len() + 64);
    out.push_str(&existing_xml[..start]);
    out.push_str(&replacement);
    out.push_str(&existing_xml[end..]);
    out
}

#[cfg(target_os = "windows")]
fn windows_sync_ds4windows_profile() -> Result<bool, String> {
    let Ok(appdata) = std::env::var("APPDATA") else {
        return Ok(false);
    };
    let ds4_dir = std::path::PathBuf::from(appdata).join("DS4Windows");
    let profiles_dir = ds4_dir.join("Profiles");
    if !profiles_dir.is_dir() {
        return Ok(false);
    }

    let actions_path = ds4_dir.join("Actions.xml");
    if let Ok(actions_xml) = std::fs::read_to_string(&actions_path) {
        let updated_actions = update_ds4_launch_keyboard_action(&actions_xml);
        if updated_actions != actions_xml {
            let _ = std::fs::write(&actions_path, updated_actions);
        }
    }

    let profile_actions = read_user_profile_actions(&ds4_dir);
    let profile_xml = build_ds4_couchcord_profile_xml(&profile_actions);
    let target_profile = profiles_dir.join("CouchCord.xml");
    std::fs::write(&target_profile, profile_xml).map_err(|e| e.to_string())?;

    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut candidates = vec![exe.clone()];
    if let Some(profile_dir) = exe.parent() {
        if let Some(target_dir) = profile_dir.parent() {
            for sibling in ["debug", "release"] {
                let sib_exe = target_dir.join(sibling).join("couchcord.exe");
                if sib_exe.exists() && sib_exe != exe {
                    candidates.push(sib_exe);
                }
            }
        }
    }

    let auto_profiles_path = ds4_dir.join("Auto Profiles.xml");
    let existing = std::fs::read_to_string(&auto_profiles_path).unwrap_or_default();
    let mut next_auto = existing.clone();
    for path in candidates {
        next_auto = upsert_auto_profiles_xml(&next_auto, &path.to_string_lossy());
    }
    if next_auto != existing {
        std::fs::write(&auto_profiles_path, next_auto).map_err(|e| e.to_string())?;
    }

    Ok(true)
}

pub fn compute_air_mouse_delta(rx: i16, ry: i16, deadzone: i16, max_speed: f32) -> (i32, i32) {
    let fx = rx as f32;
    let fy = ry as f32;
    let mag = (fx * fx + fy * fy).sqrt();
    let dz = deadzone.max(0) as f32;
    if mag <= dz {
        return (0, 0);
    }
    let norm = ((mag - dz) / (32767.0 - dz).max(1.0)).clamp(0.0, 1.0);
    let speed = (0.35 * norm + 0.65 * norm * norm) * max_speed;
    let dx = ((fx / mag) * speed).round() as i32;
    let dy = -((fy / mag) * speed).round() as i32;
    (dx, dy)
}

pub fn stop_air_mouse() {
    crate::controller::stop_air_mouse();
}

pub fn start_air_mouse<F>(on_b_exit: F)
where
    F: FnOnce() + Send + 'static,
{
    crate::controller::start_air_mouse(on_b_exit);
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::{
        build_ds4_couchcord_profile_xml, compute_air_mouse_delta, update_ds4_launch_keyboard_action,
        upsert_auto_profiles_xml,
    };

    #[test]
    fn rewrites_ds4_launch_keyboard_from_windows_osk_idempotently() {
        let sample = "<Actions>\r\n  <Action Name=\"Launch Keyboard\">\r\n    <Trigger>PS/Square</Trigger>\r\n    <Type>Program</Type>\r\n    <Details>C:\\Windows\\System32\\osk.exe</Details>\r\n    <Delay>0</Delay>\r\n  </Action>\r\n</Actions>";
        let updated = update_ds4_launch_keyboard_action(sample);
        assert!(updated.contains("<Type>Macro</Type>"));
        assert!(updated.contains("162/350/164/350/160/350/75/350/75/164/160/162"));
        assert!(!updated.contains("osk.exe"));
        assert_eq!(updated, update_ds4_launch_keyboard_action(&updated));
    }

    #[test]
    fn couchcord_ds4_profile_cuts_game_outputs_and_preserves_discord_action() {
        let xml = build_ds4_couchcord_profile_xml("Disconnect Controller/Discord");
        assert!(xml.contains("<OutputContDevice>DS4</OutputContDevice>"));
        assert!(xml.contains("<LSOutputMode>None</LSOutputMode>"));
        assert!(xml.contains("<RSOutputMode>None</RSOutputMode>"));
        assert!(xml.contains("<TouchpadOutputMode>Controls</TouchpadOutputMode>"));
        assert!(!xml.contains("<Cross>Unbound</Cross>"));
        assert!(xml.contains("<Cross>13</Cross>"));
        assert!(xml.contains("<L1>114</L1>"));
        assert!(xml.contains("<R1>115</R1>"));
        assert!(xml.contains("<L3>112</L3>"));
        assert!(xml.contains("<R3>113</R3>"));
        assert!(xml.contains("<Share>120</Share>"));
        assert!(xml.contains("<Options>121</Options>"));
        assert!(xml.contains("<RYNeg>33</RYNeg>"));
        assert!(xml.contains("<RYPos>34</RYPos>"));
        assert!(xml.contains("<TouchLeft>Unbound</TouchLeft>"));
        assert!(xml.contains("<ProfileActions>Disconnect Controller/Discord</ProfileActions>"));
    }

    #[test]
    fn auto_profiles_upsert_is_idempotent_and_preserves_existing_rules() {
        let empty = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<Programs />\r\n";
        let once = upsert_auto_profiles_xml(empty, r"C:\Apps\CouchCord\couchcord.exe");
        assert!(once.contains("<Controller1>CouchCord</Controller1>"));
        assert!(once.contains("<Controller2>Default</Controller2>"));
        assert!(once.contains("<TurnOff>false</TurnOff>"));
        assert!(once.contains(r#"path="C:\Apps\CouchCord\couchcord.exe""#));

        let twice = upsert_auto_profiles_xml(&once, r"C:\Apps\CouchCord\couchcord.exe");
        assert_eq!(once, twice);

        let with_other = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<Programs>\r\n  <Program path=\"C:\\Games\\other.exe\">\r\n    <Controller1>Default</Controller1>\r\n  </Program>\r\n</Programs>\r\n";
        let merged = upsert_auto_profiles_xml(with_other, r"C:\Apps\CouchCord\couchcord.exe");
        assert!(merged.contains(r#"C:\Games\other.exe"#));
        assert!(merged.contains(r#"C:\Apps\CouchCord\couchcord.exe"#));
    }

    #[test]
    fn computes_air_mouse_stick_deltas_with_deadzone() {
        assert_eq!(compute_air_mouse_delta(0, 0, 8689, 22.0), (0, 0));
        assert_eq!(compute_air_mouse_delta(5000, -4000, 8689, 22.0), (0, 0));

        let (dx_right, dy_up) = compute_air_mouse_delta(32767, 0, 8689, 22.0);
        assert_eq!((dx_right, dy_up), (22, 0));

        let (dx_zero, dy_screen_up) = compute_air_mouse_delta(0, 32767, 8689, 22.0);
        assert_eq!((dx_zero, dy_screen_up), (0, -22));
    }
}

/// Installs a WebView2 `WebResourceRequested` interceptor on `https://discord.com/__couchcord_media__/*`
/// so local PNG screenshots and MP4 clips inside the Captures directory stream with HTTP 206
/// byte-range support under Discord's `'self'` CSP without loading multi-megabyte blobs into JS RAM.
pub fn install_capture_media_interceptor(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use std::io::{Read, Seek, SeekFrom};
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_2, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        };
        use webview2_com::{take_pwstr, WebResourceRequestedEventHandler};
        use windows::Win32::UI::Shell::SHCreateMemStream;
        use windows_core::{w, Interface, HSTRING, PWSTR};

        let _ = window.with_webview(move |wv| unsafe {
            let Ok(core) = wv.controller().CoreWebView2() else {
                return;
            };
            let Ok(core2) = core.cast::<ICoreWebView2_2>() else {
                return;
            };
            let Ok(env) = core2.Environment() else {
                return;
            };
            let _ = core.AddWebResourceRequestedFilter(
                w!("https://discord.com/__couchcord_media__/*"),
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            );
            let handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
                let Some(args) = args else {
                    return Ok(());
                };
                let Ok(req) = args.Request() else {
                    return Ok(());
                };
                let mut uri_raw = PWSTR::null();
                if req.Uri(&mut uri_raw).is_err() {
                    return Ok(());
                }
                let uri = take_pwstr(uri_raw);
                let Some(query_idx) = uri.find("path=") else {
                    return Ok(());
                };
                let raw_param = &uri[query_idx + 5..];
                let raw_path = raw_param.split('&').next().unwrap_or("");
                let decoded_path = percent_decode_str(raw_path);
                let Ok(canonical) =
                    crate::capture::ensure_inside_captures_dir_pub(std::path::Path::new(&decoded_path))
                else {
                    return Ok(());
                };
                let Ok(mut file) = std::fs::File::open(&canonical) else {
                    return Ok(());
                };
                let Ok(meta) = file.metadata() else {
                    return Ok(());
                };
                let total = meta.len();
                let ext = canonical
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                let mime = match ext.as_str() {
                    "png" => "image/png",
                    "jpg" | "jpeg" => "image/jpeg",
                    "webp" => "image/webp",
                    "webm" => "video/webm",
                    _ => "video/mp4",
                };

                let mut range_header = String::new();
                if let Ok(headers) = req.Headers() {
                    let mut val_raw = PWSTR::null();
                    if headers.GetHeader(w!("Range"), &mut val_raw).is_ok() {
                        range_header = take_pwstr(val_raw);
                    }
                }

                let (status, reason, headers_str, buf) = if !range_header.is_empty() && total > 0 {
                    let (start, req_end) = parse_http_range_header(&range_header, total);
                    const MAX_CHUNK: u64 = 2 * 1024 * 1024;
                    let end = req_end.min(start.saturating_add(MAX_CHUNK - 1)).min(total - 1);
                    let len = (end - start + 1) as usize;
                    let mut data = vec![0u8; len];
                    if file.seek(SeekFrom::Start(start)).is_err()
                        || file.read_exact(&mut data).is_err()
                    {
                        return Ok(());
                    }
                    let hdr = format!(
                        "Content-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {start}-{end}/{total}\r\nContent-Length: {len}\r\nCache-Control: no-store"
                    );
                    (206, "Partial Content", hdr, data)
                } else {
                    let mut data = Vec::new();
                    if file.read_to_end(&mut data).is_err() {
                        return Ok(());
                    }
                    let hdr = format!(
                        "Content-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Length: {}\r\nCache-Control: no-store",
                        data.len()
                    );
                    (200, "OK", hdr, data)
                };

                if let Some(stream) = SHCreateMemStream(Some(&buf)) {
                    let reason_h = HSTRING::from(reason);
                    let headers_h = HSTRING::from(headers_str);
                    if let Ok(resp) = env.CreateWebResourceResponse(&stream, status, &reason_h, &headers_h) {
                        let _ = args.SetResponse(Some(&resp));
                    }
                }
                Ok(())
            }));
            let mut token = 0i64;
            let _ = core.add_WebResourceRequested(&handler, &mut token);
        });
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = window;
    }
}

#[cfg(target_os = "windows")]
fn percent_decode_str(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(v) = u8::from_str_radix(hex, 16) {
                    out.push(v);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(target_os = "windows")]
fn parse_http_range_header(header: &str, total: u64) -> (u64, u64) {
    let trimmed = header.trim().strip_prefix("bytes=").unwrap_or("");
    let first = trimmed.split(',').next().unwrap_or("");
    let mut parts = first.splitn(2, '-');
    let start_s = parts.next().unwrap_or("").trim();
    let end_s = parts.next().unwrap_or("").trim();
    let start = start_s.parse::<u64>().unwrap_or(0).min(total.saturating_sub(1));
    let end = end_s
        .parse::<u64>()
        .unwrap_or(total.saturating_sub(1))
        .max(start)
        .min(total.saturating_sub(1));
    (start, end)
}

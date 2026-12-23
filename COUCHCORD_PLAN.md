# Project State Manifest: CouchCord (Tauri v2 + Rust)

> **Status: Phases 1–4 Completed + Post-Phase 4 Updates**
> All four roadmap phases below are complete. Post-Phase 4 updates include the **`264×224` click-through Voice PiP** (`PIP_VOICE`), **Built-in & Standalone OSK** (`OSK_ONLY` / `--keyboard` / `Ctrl+Alt+Shift+K`), **Lazy Spotify Web Player + Now Playing toast** (`spotify_bridge.ts` & `nowplaying.html`), the **Windows System Hub** (Controller Battery, TV Display / HDR quick-fix, Audio-Jack Hijack Guard, Multi-Launcher detection + Return to Game, and DS4Windows auto-isolation), **v0.4.0 optional Control Center + simple My Controller Studio** (default-off curated power-user hub, hidden-category focus/back fixes, per-app mixer in Sound & Mic, Advanced Studio gate), and **v0.5.x controller-first Spotify Music console + high-resolution artwork** (Now Playing deck, full-width view tabs, 640px Spotify covers, 512px blocked-host proxy; opening an album/playlist hides the library and focuses Play All). See [README.md](./README.md) for current usage and bindings.

## Architecture & Constraints
- **Stack:** Tauri v2 (Rust backend) + Vanilla TypeScript/CSS injection bundle (`src-inject/`) compiled via Vite/esbuild into a single self-contained JS/CSS payload injected into `https://discord.com/app`.
- **Cross-Platform Targets:** Must compile and run cleanly on macOS (Apple Silicon / Intel dev host), Windows 10/11 / LTSC (primary couch gaming target), and Linux. Guard OS-specific window focus/transparency shims behind `#[cfg(target_os = "windows")]`, `#[cfg(target_os = "macos")]`, and `#[cfg(target_os = "linux")]`.
- **Window Modes:**
  1. `HUD_ACTIVE`: Fullscreen/centered transparent overlay (`alwaysOnTop: true`, `decorations: false`, translucent glass backdrop `rgba(18, 20, 28, 0.84)`). Captures focus.
  2. `PIP_VOICE`: Compact 320x140px corner overlay (`set_ignore_cursor_events(true)`) shown automatically when `HUD_ACTIVE` is dismissed *while* connected to a voice call. Displays active call participants and highlights speaking avatars in real time.
  3. `HIDDEN`: Window hidden (`window.hide()`) when dismissed while *not* in a voice call.
- **UI Standards:** 10-foot TV legibility (>=18px base font), WCAG AA contrast on blurred dark glass, 3px `#5865F2` focus rings, persistent PlayStation-style button prompt bar, and zero mouse-only interactions.

---

## Phase 1: Tauri v2 Scaffold, Autostart & Global Hotkey Toggle
**Agent Goal:** Initialize the Tauri v2 Rust project pointing to `https://discord.com/app` with system tray support, cross-platform autostart, and a global toggle hotkey (`Ctrl+Alt+Shift+D` for DS4Windows `PS+Triangle` mapping).

1. Scaffold a Tauri v2 project (`couchcord`) with plugins: `tauri-plugin-global-shortcut`, `tauri-plugin-autostart`, and `tauri-plugin-window-state`.
2. Configure `tauri.conf.json` to load `https://discord.com/app` with `transparent: true`, `decorations: false`, `alwaysOnTop: true`, `skipTaskbar: true`, and `macOSPrivateApi: true`.
3. In `src-tauri/src/lib.rs`:
   - Enable `tauri_plugin_autostart` on boot; if launched with `--minimized`, start in `HIDDEN` mode in the system tray.
   - Register global shortcut `Ctrl+Alt+Shift+D`. When triggered, toggle state between `HUD_ACTIVE` (show, un-ignore cursor events, set focus, apply Windows `SetForegroundWindow` shim) and `DISMISSED` (switch to `PIP_VOICE` if `in_voice == true`, otherwise `window.hide()`).
   - Expose Tauri IPC commands: `set_voice_state(in_voice: bool)`, `set_hud_mode(mode: String)`, and `toggle_classic_ui(enabled: bool)`.

## Phase 2: Discord DOM Bridge & Gamepad Navigation Engine
**Agent Goal:** Build the injected TypeScript layer (`src-inject/`) that parses live Discord state and enables 100% controller navigation.

1. Configure Tauri's `initialization_script` to inject the compiled JS/CSS bundle into `https://discord.com/app` once `document.body` is ready.
2. Build `dom_bridge.ts` using resilient ARIA/data-attribute selectors and a `MutationObserver` to track:
   - Current voice connection status, channel/server name, and participant list (name, avatar URL, muted/deafened state, and live `isSpeaking` boolean). Emit updates to Rust via `invoke('set_voice_state', ...)` so `PIP_VOICE` triggers accurately.
   - Direct Message friends list (online status, current game activity, unread indicator) and server voice channels.
   - Programmatic action triggers: `joinVoiceChannel(id)`, `callFriend(userId)`, `toggleSelfMute()`, `toggleSelfDeafen()`, `disconnectVoice()`, and `setUserVolume(userId, percent)`.
3. Build `gamepad.ts` polling `navigator.getGamepads()` at 60Hz with `160ms` D-pad auto-repeat:
   - Map `D-Pad` / `Left Stick` to spatial 2D focus navigation across interactive elements (`[data-cc-focusable]`).
   - Map `Cross (Button 0)` to Activate/Join/Call, `Circle (Button 1)` to Back/Dismiss HUD, `Square (Button 2)` to Mute Toggle (or Quick-Ping on friend cards), `Triangle (Button 3)` to Deafen Toggle, `L1/R1` to switch tabs, and `Options (Button 9)` to toggle Classic Discord UI.

## Phase 3: Translucent CouchCord HUD & Compact Voice PiP
**Agent Goal:** Render the lightweight CouchCord UI layer on top of Discord's hidden web view, plus the minimalist speaking-indicator PiP overlay.

1. When in `HUD_ACTIVE` (Console Mode), visually hide Discord's native layout (`opacity: 0; pointer-events: none` while keeping WebRTC audio active) and mount `#couchcord-root` with a semi-transparent blurred backdrop (`rgba(18, 20, 28, 0.84)`, `backdrop-filter: blur(18px)`).
2. Implement the 3-tab horizontal layout:
   - **Tab 1 (`Voice Hub`):** Left pane shows active call participants with live green speaking rings and `Left/Right` D-pad per-user volume sliders (`0%–200%`), plus quick Mute/Deafen/Leave buttons. Right pane aggregates occupied voice channels across all servers first, followed by pinned rooms. Bottom rail shows online friends for 1-click DM voice calls or preset quick-messages.
   - **Tab 2 (`Friends & DMs`):** Grid of online/offline friends with 1-click Call and Open Chat actions.
   - **Tab 3 (`Servers`):** Large server tiles opening voice rooms and a readable text chat feed.
3. Implement `PIP_VOICE` layout: When `set_hud_mode('PIP_VOICE')` is active, render only a sleek, compact top-right translucent pill listing active voice members with glowing green speaking borders and muted icons.

## Phase 4: Controller-Enhanced Classic UI & Custom Controller Keyboard
**Agent Goal:** Make full Classic Discord mode effortless to navigate with a controller and add a custom on-screen controller keyboard for texting friends.

1. **Classic UI Mode (`toggle_classic_ui(true)`):**
   - Unmount `#couchcord-root` and reveal Discord's native 3-column interface enhanced by `classic_gamepad.css` (larger fonts, `3px` focus outlines on channels/messages/buttons, hidden Nitro store/upsell banners, and a persistent floating `"Options: Console Mode"` badge).
   - Extend `gamepad.ts` spatial focus engine to traverse Discord's native server rail, channel list, message stream, and chat input box using D-pad + `L1/R1` column jumping.
2. **Custom Controller On-Screen Keyboard (`osk.ts`):**
   - Automatically open a high-contrast, translucent bottom-docked **Controller Keyboard** whenever a Discord text input (`[role="textbox"]`) is activated with `Cross` (in either Console Mode or Classic Mode).
   - Support QWERTY + quick-symbol/emoji rows, `L2/R2` for Shift/Symbols, `Square` for Backspace, `Triangle` for Space, `Options` / `Start` to Send message (`Enter`), and `Circle` to close the keyboard.

## Capture Studio & Radial Wheel Improvements

### Implemented in this change
- Open Capture Studio with `PS + Circle` and the radial wheel with `PS + Cross`; show the bindings in the persistent controller prompt bar and the relevant UI tooltips. `F11` and `F12` are keyboard fallbacks.
- Make radial focus update the highlighted slice and center label, and scale the wheel to smaller displays.
- Preview video clips in the gallery through Tauri's asset protocol, scoped only to `$LOCALDATA/CouchCord/Captures/**`.
- Default the rolling replay window to 120 seconds, record one-second independently playable segments, expose how many seconds are actually ready, and reject saves until the requested footage exists.
- Make “Save Last” use its selected duration; keep the most recent completed segments and avoid copying the actively written file. Apply FPS and quality settings to FFmpeg recording.
- Keep the UI honest about the current FFmpeg engine; `native_rust` is not offered as a selectable engine until it has a working implementation.

### Native Rust capture replacement (next project phase)
The current capture implementation is still FFmpeg-backed. Do not switch the UI to a native engine until all milestones below pass:

1. **Measure a baseline:** Record FFmpeg and CouchCord recorder working set, GPU usage, capture FPS, and output quality at matching resolution, FPS, and quality settings. Test the current low-RAM profile as well as a balanced profile.
2. **Prototype Windows-native capture:** Evaluate the [`windows-capture` Rust crate](https://crates.io/crates/windows-capture) for Windows Graphics Capture and its Media Foundation video encoder. Keep frames in bounded reusable buffers instead of retaining raw frame history. Keep FFmpeg available for trimming until a native mux/trim path is validated.
3. **Implement a bounded replay ring:** Write independently decodable, short segments into a rolling disk window, report measured ready-duration, and cleanly finalize on stop. Define explicit behavior for capture-device loss, encoder failure, disk-full, and display changes.
4. **Compare and gate rollout:** Run repeatable 30/60 FPS and 30/120/300-second tests, including playback and interrupted shutdown. Require correct clip duration and decodability, no growing memory usage, and a measurable reduction in recorder working set before enabling the native engine. Keep FFmpeg as a fallback until the native path is stable.
5. **Add parity and regression tests:** Cover warm-up readiness, ring wrap ordering, selected-duration saves, clean shutdown, and gallery playback on Windows; document benchmark machine, display mode, and results.

The immediate UI and rolling-buffer fixes are implemented, but native capture is a planned follow-up and still needs an instrumented Windows prototype and benchmark before it can replace FFmpeg.

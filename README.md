# CouchCord

**Turn your Windows living-room PC into a true 10-foot console party experience.**  
CouchCord is a native, cross-platform Rust + Tauri v2 controller overlay wrapping `https://discord.com/app` so you can join voice calls, manage audio, control Spotify, and fix couch-PC quirks from your sofa using only a gamepad—without ever reaching for a mouse or keyboard.

---

## Why CouchCord?

PCs plugged into living-room TVs are great for gaming, but desktop Discord, Windows audio/HDR quirks, and launcher popups constantly force you off the couch. CouchCord stays silently tucked in the system tray until summoned with a single controller chord (`PS + Triangle` / `Ctrl+Alt+Shift+D`), delivers a crisp 10-foot blurred-glass HUD, isolates your gamepad from background games, and drops cleanly back to your game when dismissed.

---

## Features

### Discord Console Mode & Voice Hub (`HUD_ACTIVE`)
- **5-Tab Console HUD:** Navigate **Voice Hub**, **Friends**, **Servers**, **Music**, and **Settings** smoothly using D-Pad / Left Stick spatial 2D focus (`160ms` auto-repeat) and `L1`/`R1` tab switching.
- **Simple Controller Studio:** Settings → Controller opens a plain **My Controller** view with connection/battery status, one-press tuning presets (Balanced, FPS, Racing, Fighting, Couch & Media), gyro calibration, rumble test, driver setup only when needed, and an **Advanced Studio** gate for remapping, macros, touchpad/gyro tuning, lightbar/vibration and per-game profiles.
- **Optional Control Center:** Settings → System & More has a persisted **Control Center** toggle (default Off). When enabled it adds one curated Control Center category with Wi-Fi/Bluetooth/TV display/power quick controls, game/chat and per-app audio mix, Capture & Media shortcuts with Quick Resume and notifications, and Memory & Recovery tools.
- **Voice Hub:** Live call participants with real-time green speaking rings, per-user `Left`/`Right` volume sliders, quick Mute/Deafen/Leave controls, occupied server voice rooms surfaced first, incoming call banner, and 1-tap Friend Call / Quick-Ping presets.
- **Controller Sound Effects & Visual Polish:** Optional UI audio feedback, 10-foot TV typography, `3px` focus rings, and configurable translucent glass opacity.
- **Sound & Mic:** Per-app audio mixer is permanently available in Settings → Sound & Mic, alongside game/chat balance and the everyday voice controls.

### `264×224` Click-Through Voice PiP (`PIP_VOICE`)
- Dismissing CouchCord while connected to a voice call automatically shrinks the overlay into a compact **`264×224`** top-left click-through Picture-in-Picture widget (`set_ignore_cursor_events(true)`).
- Displays active speakers with live green speaking borders and mute/deafen icons while keeping 100% of mouse and controller input focused on your game.

### Controller-Enhanced Classic UI
- Press **Options (Start)** (`Tab` / `F10`) anytime to switch between Console Mode and Discord's full 3-column interface enhanced by `classic_gamepad.css`—enlarged 10-foot text, high-contrast focus outlines, hidden Nitro upsells, and `L1`/`R1` column jumping.

### Built-in & Standalone On-Screen Keyboard (OSK)
- **Built-in Controller Keyboard (`osk.ts`):** Opens automatically when activating any Discord message box in Console or Classic Mode—featuring QWERTY, Shift/Symbols (`L2`/`R2`), quick emojis, Backspace (`Square`), Space (`Triangle`), and Send (`Options`).
- **Standalone Global OSK (`OSK_ONLY`):** Press `Ctrl+Alt+Shift+K` (or launch with `--keyboard`) to summon the controller keyboard anywhere on Windows and type directly into external apps such as Playnite search, game logins, browsers, or Windows Search.

### Lazy Spotify Integration + Now Playing Toast
- **Zero Idle Overhead:** The Spotify Web Player window (`spotify_bridge.ts`) is created lazily only when you open the **Music** tab or trigger playback, and automatically unloads after configurable idle inactivity.
- **Controller Music Console:** Full-width five-view switcher (Home, Library, Liked, Up Next, Search), large Now Playing artwork/transport card, prominent album/playlist covers, track rows with synced lyrics, like/shuffle/repeat/volume/device controls, and global `L2`/`R2` quick Play/Next shortcuts from anywhere in the HUD. Selecting an album or playlist hides the library grid and focuses **▶ Play All** at the top of its track list; **← Library** returns with focus restored.
- **High-Resolution Artwork:** Spotify CDN covers are upgraded to full 640px artwork with largest-srcset selection; Discord-blocked cover hosts are proxied at crisp 512px JPEG quality with center-crop instead of low-resolution 128px thumbnails.
- **Now Playing Toast:** Displays a non-intrusive translucent `nowplaying.html` toast banner whenever a new track begins playing.

### Windows System Hub (`System` Tab)
Built specifically for living-room TV rigs:
- **Controller Battery:** Live battery level and charging status readout for connected gamepads.
- **TV Display / HDR Quick-Fix:** One-tap display and HDR recovery/toggle controls for stubborn TV handshakes.
- **Audio-Jack Hijack Guard:** Protects your preferred speaker/headset routing from sudden Windows HDMI/controller-jack audio hijacks, alongside quick default output/input switching and volume/mute sliders.
- **Multi-Launcher Detection + Return to Game:** Detects running games and popular PC launchers (Playnite, Steam, Epic Games, GOG Galaxy, Xbox, etc.), supports launching or focusing Playnite Fullscreen, and provides one-tap **Return to Game** (`SetForegroundWindow` focus restoration).
- **System Telemetry & Controls:** Live CPU, GPU/VRAM, and RAM metrics, Bluetooth & Wi-Fi quick toggles, RAM Saver / Eco Mode trimming, and confirmation-guarded Sleep / Restart / Shutdown actions.

---

## Controller & Hotkey Bindings

| Input / Shortcut | Action |
| :--- | :--- |
| **`Ctrl+Alt+Shift+D`** | Global Overlay Toggle (map `PS + Triangle` in DS4Windows) |
| **`Ctrl+Alt+Shift+K`** | Global Standalone On-Screen Keyboard (`OSK_ONLY`) |
| **`Ctrl+Alt+Shift+M`** | Global Voice Mute Toggle |
| **D-Pad / Left Stick** | Spatial 2D focus navigation (`160ms` auto-repeat) |
| **Cross (`✕`) / `Enter`** | Select, join voice room, call friend, or open OSK on textboxes |
| **Circle (`○`) / `Esc`** | Back, close keyboard/modal, or return to Voice Hub |
| **Square (`□`) / `M`** | Toggle Mute (or Friend Quick-Ping modal / Backspace in OSK) |
| **Triangle (`△`) / `Y`** | Toggle Deafen (or Space in OSK) |
| **`L1` / `R1` (`Q` / `E`)** | Switch Console tabs or jump Classic Discord columns |
| **`L2` / `R2`** | Shift / Symbols in OSK, or Spotify Music views / Play-Next quick control |
| **`L3 + R3` / Share / `F9`** | Minimize to `264×224` Voice PiP (if in call) or hide to tray |
| **Options (Start) / `Tab` / `F10`** | Toggle Console Mode vs. Classic UI (or Send in OSK) |
| **`PS + Circle` / `F11`** | Open Capture Studio |
| **`PS + Cross` / `F12`** | Open the radial action wheel |

Capture Studio defaults to a 120-second replay buffer. “Save Last” stays unavailable until that much footage has been recorded, and saved clips can be watched with **Preview** in the gallery.

---

## DS4Windows Auto-Isolation Disclosure (Windows)

When CouchCord detects a DS4Windows installation at `%APPDATA%\DS4Windows\`, it automatically writes an input-isolation profile (`Profiles\CouchCord.xml`) and registers `couchcord.exe` in `Auto Profiles.xml`:
- While CouchCord is focused (`HUD_ACTIVE` or `OSK_ONLY`), DS4Windows keeps your virtual DS4 controller connected (preventing in-game "controller disconnected" popups), unbinds all virtual controller buttons and analog sticks so background games receive zero stray input, and maps D-Pad/face/bumper actions to CouchCord's keyboard navigation (`Arrow` keys, `Enter`, `Escape`, `F3`–`F12`) while preserving your `PS + Triangle` toggle macro.
- If your controller driver does not expose the PS/Guide button to CouchCord, map `PS + Circle` to `F11` and `PS + Cross` to `F12` in that driver's macro settings.
- When you dismiss CouchCord to `PIP_VOICE` or `HIDDEN`, Windows focus (`SetForegroundWindow`) and your normal DS4Windows game profile are restored automatically.
- *Note:* If DS4Windows is already running elevated when CouchCord first sets this up, restart DS4Windows once so it reloads `Auto Profiles.xml`.

---

## Installation & Usage

### Prebuilt Installers
Download the latest release from **GitHub Releases**:
- **Windows:** NSIS installer (`*-setup.exe`, installs per-user without admin prompts) or MSI installer (`*.msi`).
- **Linux:** `.AppImage` or `.deb` package.
- **macOS:** `.dmg` bundle.

Open the **Settings** tab to check for a newer signed release. CouchCord checks there once per app session and can also be checked manually. Accepted updates download with progress, install, and automatically restart CouchCord. The Settings tab lets you disable automatic prompts without disabling manual checks; before restarting during an active voice call, CouchCord warns and offers **Not now**. Versions before **0.2.0** must be updated manually once to get the in-app updater.

### Launch Flags
CouchCord starts silently in the system tray by default (and can be toggled to launch minimized on Windows logon):
- `couchcord.exe --open` — Open the Console HUD immediately on launch.
- `couchcord.exe --keyboard` — Open directly into the Standalone OSK (`OSK_ONLY`).
- `couchcord.exe --minimized` — Start silently in the system tray (used for logon autostart).

---

## Building from Source

### Prerequisites
- **Rust** (stable toolchain via [rustup](https://rustup.rs/))
- **Windows:** Visual Studio Build Tools (MSVC) & WebView2 Runtime (already included on Windows 10/11)
- **Linux (Ubuntu/Debian):**
  ```bash
  sudo apt-get update
  sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
  ```
- **Node.js 22+** — Required to generate the frontend assets embedded by the Rust app.

### Quick Build & Run
```powershell
npm --prefix src-inject install
npm --prefix src-inject run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo run --manifest-path src-tauri/Cargo.toml
```

To build a release binary or installer:
```powershell
cargo build --release --manifest-path src-tauri/Cargo.toml
```

### Building the Injected TypeScript/CSS Bundle (`src-inject/`)
The build generates the injected bundles, mock frontend, Spotify styles, and Now Playing HTML under `src-inject/dist/`:
```bash
npm --prefix src-inject install
npm --prefix src-inject run typecheck
npm --prefix src-inject run build
```
These generated assets are embedded into the Rust binary via `include_str!` and are required before running Cargo builds or tests.

---

## Project Structure
- `src-tauri/` — Tauri v2 Rust backend (`lib.rs`, `platform.rs`, `system.rs`, `spotify.rs`, `tauri.conf.json`, `capabilities/`)
- `src-inject/` — TypeScript & CSS injection layer (`main.ts`, `hud.ts`, `pip.ts`, `classic.ts`, `osk.ts`, `gamepad.ts`, `dom_bridge.ts`, `spotify_bridge.ts`, `audio.ts`, `ipc.ts`) and generated `dist/` assets
- `.github/workflows/build.yml` — Cross-platform CI for Windows, Linux, and macOS builds + draft releases
- `COUCHCORD_PLAN.md` — Project state manifest and roadmap status

## License
Licensed under the [MIT License](./LICENSE). Copyright (c) 2026 CouchCord Contributors.

"use strict";
(() => {
  // src/audio.ts
  var ConsoleAudio = class {
    ctx = null;
    enabled = true;
    ensureContext() {
      if (typeof window === "undefined") return null;
      if (!this.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (Ctor) {
          this.ctx = new Ctor();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {
        });
      }
      return this.ctx;
    }
    playTone(freq, type = "sine", duration = 0.08, vol = 0.05, delay = 0) {
      if (!this.enabled) return;
      try {
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(1e-4, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(1e-4, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch {
      }
    }
    nav() {
      this.playTone(440, "sine", 0.045, 0.028);
    }
    tab() {
      this.playTone(520, "triangle", 0.06, 0.04);
      this.playTone(660, "triangle", 0.06, 0.032, 0.03);
    }
    select() {
      this.playTone(587.33, "sine", 0.07, 0.045);
      this.playTone(880, "sine", 0.09, 0.045, 0.04);
    }
    joinVoice() {
      this.playTone(440, "sine", 0.11, 0.06, 0);
      this.playTone(554.37, "sine", 0.11, 0.06, 0.07);
      this.playTone(659.25, "sine", 0.16, 0.07, 0.14);
    }
    leaveVoice() {
      this.playTone(587.33, "sine", 0.1, 0.055, 0);
      this.playTone(440, "sine", 0.14, 0.055, 0.08);
    }
    mute(isMuted) {
      if (isMuted) {
        this.playTone(480, "triangle", 0.07, 0.045, 0);
        this.playTone(360, "triangle", 0.09, 0.045, 0.05);
      } else {
        this.playTone(360, "triangle", 0.07, 0.045, 0);
        this.playTone(520, "triangle", 0.09, 0.045, 0.05);
      }
    }
    incomingCall() {
      this.playTone(587.33, "sine", 0.1, 0.05, 0);
      this.playTone(783.99, "sine", 0.12, 0.05, 0.09);
    }
  };
  var sfx = new ConsoleAudio();

  // src/ipc.ts
  var lastIpcError = "";
  async function invokeTauri(cmd, args) {
    lastIpcError = "";
    const invoker = window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
    if (!invoker) {
      lastIpcError = "Tauri IPC bridge is unavailable";
      return null;
    }
    try {
      return await invoker(cmd, args);
    } catch (err) {
      lastIpcError = String(err instanceof Error ? err.message : err);
      console.warn(`[CouchCord] IPC "${cmd}" failed:`, err);
      return null;
    }
  }
  var ipc = {
    getLastError() {
      return lastIpcError;
    },
    setVoiceState(inVoice) {
      return invokeTauri("set_voice_state", { inVoice });
    },
    overlayPaintReady(generation) {
      return invokeTauri("overlay_paint_ready", { generation }).then(() => void 0);
    },
    setHudMode(mode) {
      return invokeTauri("set_hud_mode", { mode });
    },
    toggleClassicUi(enabled) {
      return invokeTauri("toggle_classic_ui", { enabled });
    },
    toggleMaximize() {
      return invokeTauri("toggle_hud_maximize");
    },
    quitApp() {
      return invokeTauri("quit_app").then(() => void 0);
    },
    getState() {
      return invokeTauri("get_couchcord_state");
    },
    getSystemSnapshot() {
      return invokeTauri("get_system_snapshot");
    },
    focusAppWindow(hwnd) {
      return invokeTauri("focus_app_window", { hwnd });
    },
    closeAppWindow(hwnd, force = false) {
      return invokeTauri("close_app_window", { hwnd, force });
    },
    launchOrFocusPlaynite() {
      return invokeTauri("launch_or_focus_playnite");
    },
    launchOrFocusLauncher(id) {
      return invokeTauri("launch_or_focus_launcher", { id });
    },
    refocusActiveGame() {
      return invokeTauri("refocus_active_game");
    },
    setDefaultAudioDevice(id) {
      return invokeTauri("set_default_audio_device", { id }).then(() => void 0);
    },
    setPreferredAudioDevice(isInput, id) {
      return invokeTauri("set_preferred_audio_device", { isInput, id }).then(() => void 0);
    },
    restorePreferredAudio() {
      return invokeTauri("restore_preferred_audio");
    },
    setAudioHijackGuard(enabled) {
      return invokeTauri("set_audio_hijack_guard", { enabled }).then(() => void 0);
    },
    setDisplayHdr(enabled) {
      return invokeTauri("set_display_hdr", { enabled });
    },
    setDisplayMode(width, height, refreshHz) {
      return invokeTauri("set_display_mode", { width, height, refreshHz });
    },
    confirmDisplayMode() {
      return invokeTauri("confirm_display_mode").then(() => void 0);
    },
    completeOnboarding() {
      return invokeTauri("complete_onboarding").then(() => void 0);
    },
    setEndpointVolume(kind, volume) {
      return invokeTauri("set_endpoint_volume", {
        isInput: kind === "input",
        percent: volume
      }).then(() => void 0);
    },
    setEndpointMute(kind, muted) {
      return invokeTauri("set_endpoint_mute", {
        isInput: kind === "input",
        muted
      }).then(() => void 0);
    },
    setBluetoothEnabled(enabled) {
      return invokeTauri("set_bluetooth_enabled", { enabled }).then(() => void 0);
    },
    toggleBluetoothDevice(id, connect) {
      return invokeTauri("toggle_bluetooth_device", { id, connect });
    },
    disconnectController() {
      return invokeTauri("disconnect_controller");
    },
    setWifiEnabled(enabled) {
      return invokeTauri("set_wifi_enabled", { enabled }).then(() => void 0);
    },
    connectWifi(ssid, password) {
      return invokeTauri("connect_wifi", { ssid, password: password ?? null });
    },
    systemPowerAction(action) {
      return invokeTauri("system_power_action", { action });
    },
    setAutostartEnabled(enabled) {
      return invokeTauri("set_autostart_enabled", { enabled });
    },
    resyncDs4windows() {
      return invokeTauri("resync_ds4windows");
    },
    setRamSettings(ramSaver, ecoSuspendMinutes) {
      return invokeTauri("set_ram_settings", { ramSaver, ecoSuspendMinutes }).then(
        () => void 0
      );
    },
    trimRamNow() {
      return invokeTauri("trim_ram_now");
    },
    getAppSettings() {
      return invokeTauri("get_app_settings");
    },
    setDisableUpdatePrompts(disabled) {
      return invokeTauri("set_disable_update_prompts", { disabled });
    },
    setBgOpacity(bgOpacity) {
      return invokeTauri("set_bg_opacity", { bgOpacity }).then(() => void 0);
    },
    sendExternalText(text, pressEnter) {
      return invokeTauri("send_external_text", { text, pressEnter }).then(() => void 0);
    },
    setAutoOskEnabled(enabled) {
      return invokeTauri("set_auto_osk_enabled", { enabled });
    },
    spotifyLaunch() {
      return invokeTauri("spotify_launch");
    },
    spotifyUnload() {
      return invokeTauri("spotify_unload").then(() => void 0);
    },
    spotifyControl(action, value, num) {
      return invokeTauri("spotify_control", {
        action,
        value: value ?? null,
        num: typeof num === "number" ? num : null
      }).then(() => void 0);
    },
    spotifyGetState() {
      return invokeTauri("spotify_get_state");
    },
    spotifyOpenLogin() {
      return invokeTauri("spotify_open_login");
    },
    spotifySetClassic(enabled) {
      return invokeTauri("spotify_set_classic", { enabled });
    },
    setSpotifySettings(nowPlayingToast, autoUnloadMinutes) {
      return invokeTauri("set_spotify_settings", {
        nowPlayingToast,
        autoUnloadMinutes
      }).then(() => void 0);
    },
    setAppSessionVolume(pid, percent) {
      return invokeTauri("set_app_session_volume", { pid, percent });
    },
    setAppSessionMute(pid, muted) {
      return invokeTauri("set_app_session_mute", { pid, muted });
    },
    setGameChatBalance(balance) {
      return invokeTauri("set_game_chat_balance", { balance }).then(() => void 0);
    },
    setPipPerfOverlay(enabled) {
      return invokeTauri("set_pip_perf_overlay", { enabled });
    },
    setVoiceDuckingEnabled(enabled) {
      return invokeTauri("set_voice_ducking_enabled", { enabled });
    },
    setVoiceDuckingActive(active) {
      return invokeTauri("set_voice_ducking_active", { active }).then(() => void 0);
    },
    getGameLibrary(forceRefresh = false) {
      return invokeTauri("get_game_library", { forceRefresh });
    },
    getGameCovers(ids) {
      return invokeTauri("get_game_covers", { ids });
    },
    launchGame(launchUri) {
      return invokeTauri("launch_game", { launchUri });
    },
    browseGameDirectory(path) {
      return invokeTauri("browse_game_directory", { path: path ?? null });
    },
    addCustomGame(title, exePath) {
      return invokeTauri("add_custom_game", {
        title: title && title.trim() ? title.trim() : null,
        exePath
      });
    },
    removeCustomGame(id) {
      return invokeTauri("remove_custom_game", { id }).then(() => void 0);
    },
    refreshGameCover(id) {
      return invokeTauri("refresh_game_cover", { id });
    },
    setAirMouseEnabled(enabled) {
      return invokeTauri("set_air_mouse_enabled", { enabled });
    },
    forceKillActiveGame() {
      return invokeTauri("force_kill_active_game");
    },
    getNativeControllerState() {
      return invokeTauri("get_native_controller_state");
    },
    setControllerStreamActive(active) {
      return invokeTauri("set_controller_stream_active", { active }).then(() => void 0);
    },
    setGyroSettings(sensitivity, invertY) {
      return invokeTauri("set_gyro_settings", { sensitivity, invertY });
    },
    calibrateGyroZero() {
      return invokeTauri("calibrate_gyro_zero");
    },
    setDisplayCalibration(tvSafeZonePct, uiScalePct) {
      return invokeTauri("set_display_calibration", {
        tvSafeZonePct,
        uiScalePct
      }).then(() => void 0);
    },
    setCouchShellMode(enabled) {
      return invokeTauri("set_couch_shell_mode", { enabled });
    },
    exitToDesktop() {
      return invokeTauri("exit_to_desktop").then(() => void 0);
    },
    enterCouchShell() {
      return invokeTauri("enter_couch_shell").then(() => void 0);
    },
    getControllerStudioStore() {
      return invokeTauri("get_controller_studio_store");
    },
    saveControllerStudioStore(store) {
      return invokeTauri("save_controller_studio_store", { store });
    },
    getDriverStatus() {
      return invokeTauri("get_driver_status");
    },
    installVirtualDrivers(target) {
      return invokeTauri("install_virtual_drivers", { target });
    },
    testControllerRumble(left, right) {
      return invokeTauri("test_controller_rumble", { left, right }).then(() => void 0);
    },
    scanDs4WindowsProfiles() {
      return invokeTauri("scan_ds4windows_profiles");
    },
    importDs4WindowsProfiles(selectedPaths) {
      return invokeTauri("import_ds4windows_profiles", {
        selectedPaths: selectedPaths && selectedPaths.length > 0 ? selectedPaths : null
      });
    },
    inspectUninstallPlan() {
      return invokeTauri("inspect_uninstall_plan");
    },
    executeCompleteUninstall(removeDrivers) {
      return invokeTauri("execute_complete_uninstall", { removeDrivers });
    }
  };

  // src/classic.ts
  var ClassicUiController = class {
    badgeRoot;
    bridge;
    osk;
    active = false;
    overlayMounted = false;
    columnIndex = 1;
    columns = ["servers", "channels", "messages", "input"];
    onReturnConsole = null;
    onDismissOverlay = null;
    onConfirmQuit = null;
    constructor(bridge, osk) {
      this.bridge = bridge;
      this.osk = osk;
      this.badgeRoot = document.createElement("div");
      this.badgeRoot.id = "couchcord-classic-overlay";
      this.badgeRoot.className = "cc-classic-overlay hidden";
      document.body.appendChild(this.badgeRoot);
    }
    setReturnHandler(fn, onDismiss, onConfirmQuit) {
      this.onReturnConsole = fn;
      if (onDismiss) {
        this.onDismissOverlay = onDismiss;
      }
      if (onConfirmQuit) {
        this.onConfirmQuit = onConfirmQuit;
      }
    }
    isActive() {
      return this.active;
    }
    setActive(enabled, snap) {
      this.active = enabled;
      document.documentElement.classList.toggle("cc-classic-mode", enabled);
      if (!enabled) {
        this.badgeRoot.classList.add("hidden");
        this.badgeRoot.innerHTML = "";
        this.overlayMounted = false;
        this.clearFocusableMarkers();
        return;
      }
      this.tagNativeFocusables();
      this.badgeRoot.classList.remove("hidden");
      this.renderOverlay(snap);
    }
    getActiveColumn() {
      return this.columns[this.columnIndex];
    }
    cycleColumn(dir) {
      sfx.tab();
      this.tagNativeFocusables();
      for (let step = 0; step < this.columns.length; step += 1) {
        this.columnIndex = (this.columnIndex + dir + this.columns.length) % this.columns.length;
        const col = this.getActiveColumn();
        const candidates = this.getColumnElements(col);
        if (candidates.length > 0) {
          this.renderOverlay(this.bridge.snapshot);
          return col === "messages" ? candidates[candidates.length - 1] : candidates[0];
        }
      }
      this.renderOverlay(this.bridge.snapshot);
      return null;
    }
    getColumnElements(col) {
      this.tagNativeFocusables();
      return Array.from(
        document.querySelectorAll(`[data-cc-classic-col="${col}"][data-cc-focusable="true"]`)
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 4 && rect.height > 4;
      });
    }
    getActiveOverlayLayer() {
      const candidates = Array.from(
        document.querySelectorAll(
          '#app-mount [class*="layer_"]:not([class*="baseLayer"]) [role="dialog"], #app-mount [class*="layer_"]:not([class*="baseLayer"]), #app-mount [role="dialog"], #app-mount [class*="standardSidebarView"]'
        )
      ).filter((el) => {
        if (el.closest("#couchcord-root, #couchcord-osk, #couchcord-classic-overlay")) return false;
        const r = el.getBoundingClientRect();
        if (r.width <= 120 || r.height <= 120) return false;
        return Boolean(
          el.querySelector(
            'button, [role="button"], [role="listitem"], [role="tab"], [role="switch"], [role="radio"], [role="checkbox"], input, [role="slider"]'
          )
        );
      });
      return candidates.length > 0 ? candidates[candidates.length - 1] : null;
    }
    hasActiveOverlayLayer() {
      return this.getActiveOverlayLayer() !== null;
    }
    tagNativeFocusables() {
      this.clearFocusableMarkers(false);
      const overlay = this.getActiveOverlayLayer();
      if (overlay) {
        const splitX = Math.max(260, window.innerWidth * 0.34);
        overlay.querySelectorAll(
          '[role="listitem"], [role="tab"], input[role="searchbox"], [role="searchbox"], nav a, nav button'
        ).forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 4 || rect.height <= 4) return;
          if (rect.left < splitX) {
            el.setAttribute("data-cc-focusable", "true");
            el.setAttribute("data-cc-classic-col", "channels");
          }
        });
        overlay.querySelectorAll(
          'button, [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="slider"], [role="combobox"], select, a[href], input:not([role="searchbox"]), [role="textbox"]'
        ).forEach((el) => {
          if (el.hasAttribute("data-cc-focusable")) return;
          if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 4 || rect.height <= 4) return;
          const isTextbox = el.getAttribute("role") === "textbox" || el.tagName === "INPUT" && ["text", "search", "email", "password", "url"].includes(
            (el.type || "text").toLowerCase()
          );
          el.setAttribute("data-cc-focusable", "true");
          el.setAttribute("data-cc-classic-col", isTextbox ? "input" : "messages");
        });
        return;
      }
      document.querySelectorAll('[data-list-item-id^="guildsnav___"]').forEach((el) => {
        el.setAttribute("data-cc-focusable", "true");
        el.setAttribute("data-cc-classic-col", "servers");
      });
      document.querySelectorAll(
        '[data-list-item-id^="channels___"], [data-list-item-id^="private-channels-"], a[href^="/channels/@me/"], [aria-label="Mute"], [aria-label="Unmute"], [aria-label="Deafen"], [aria-label="Undeafen"], [aria-label="Disconnect"], [aria-label="Leave Call"], [aria-label="Start Voice Call"], [aria-label="Join Call"], [aria-label*="Join Call" i], [class*="voiceCallWrapper"] button, [aria-label="User Settings"]'
      ).forEach((el) => {
        el.setAttribute("data-cc-focusable", "true");
        el.setAttribute("data-cc-classic-col", "channels");
      });
      document.querySelectorAll(
        '[id^="chat-messages-"], li[class*="messageListItem"], #app-mount [class*="peopleListItem"], #app-mount [role="tab"]'
      ).forEach((el) => {
        el.setAttribute("data-cc-focusable", "true");
        el.setAttribute("data-cc-classic-col", "messages");
      });
      document.querySelectorAll('[role="textbox"][contenteditable="true"], [role="textbox"]').forEach((el) => {
        el.setAttribute("data-cc-focusable", "true");
        el.setAttribute("data-cc-classic-col", "input");
      });
    }
    clearFocusableMarkers(removeFocusedClass = true) {
      document.querySelectorAll("[data-cc-classic-col]").forEach((el) => {
        el.removeAttribute("data-cc-classic-col");
        el.removeAttribute("data-cc-focusable");
        if (removeFocusedClass) {
          el.classList.remove("cc-focused");
        }
      });
    }
    ensureOverlayMounted() {
      if (this.overlayMounted) return;
      this.overlayMounted = true;
      this.badgeRoot.innerHTML = `
      <div class="cc-classic-mac-dock">
        <div class="cc-mac-controls" role="group" aria-label="Window Controls">
          <button type="button" class="cc-mac-btn is-close" data-cc-classic-win="close" title="Close CouchCord" aria-label="Close CouchCord">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/><line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/></svg>
          </button>
          <button type="button" class="cc-mac-btn is-hide" data-cc-classic-win="hide" title="Hide CouchCord" aria-label="Hide CouchCord">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="6" x2="9.5" y2="6"/></svg>
          </button>
          <button type="button" class="cc-mac-btn is-max" data-cc-classic-win="maximize" title="Maximize / Restore" aria-label="Maximize or Restore">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 2 10 2 10 5"/><polyline points="5 10 2 10 2 7"/><line x1="10" y1="2" x2="6.5" y2="5.5"/><line x1="2" y1="10" x2="5.5" y2="6.5"/></svg>
          </button>
        </div>
      </div>
      <button type="button" class="cc-classic-pill" id="cc-return-console-btn" data-cc-focusable="true" data-cc-focus-key="classic-console-btn" title="Return to Console Mode (Options / Tab)">
        <span class="cc-bumper">OPTIONS</span>
        <span>Console Mode</span>
      </button>
      <div class="cc-classic-bar">
        <span><b class="cc-bumper">L1 / R1</b> Column: <span data-cc-classic-col-label></span></span>
        <span><b class="cc-glyph cc-cross">\u2715</b> Select / Keyboard</span>
        <span><b class="cc-glyph cc-circle">\u25CB</b> Back</span>
        <span><b class="cc-glyph cc-square">\u25A1</b> <span data-cc-classic-mute-label></span></span>
        <span><b class="cc-glyph cc-triangle">\u25B3</b> <span data-cc-classic-deaf-label></span></span>
        <span><b class="cc-bumper">L3+R3 / SHARE</b> <span data-cc-classic-dismiss-label></span></span>
      </div>
    `;
      this.badgeRoot.querySelector('[data-cc-classic-win="close"]')?.addEventListener("click", () => {
        sfx.nav();
        if (this.onReturnConsole) {
          this.onReturnConsole();
        } else {
          void ipc.toggleClassicUi(false);
        }
        if (this.onConfirmQuit) {
          this.onConfirmQuit();
        } else {
          window.dispatchEvent(new CustomEvent("couchcord:request-quit"));
        }
      });
      this.badgeRoot.querySelector('[data-cc-classic-win="hide"]')?.addEventListener("click", () => {
        sfx.nav();
        if (this.onDismissOverlay) {
          this.onDismissOverlay();
        } else {
          void ipc.setHudMode(this.bridge.snapshot.inVoice ? "PIP_VOICE" : "HIDDEN");
        }
      });
      this.badgeRoot.querySelector('[data-cc-classic-win="maximize"]')?.addEventListener("click", () => {
        sfx.select();
        void ipc.toggleMaximize();
      });
      this.badgeRoot.querySelector("#cc-return-console-btn")?.addEventListener("click", () => {
        sfx.tab();
        if (this.onReturnConsole) {
          this.onReturnConsole();
        } else {
          void ipc.toggleClassicUi(false);
        }
      });
    }
    renderOverlay(snap) {
      this.ensureOverlayMounted();
      const inModal = this.hasActiveOverlayLayer();
      const colLabel = inModal ? this.getActiveColumn() === "channels" ? "Settings Menu" : this.getActiveColumn() === "input" ? "Input Box" : "Settings Controls" : this.getActiveColumn() === "servers" ? "Servers" : this.getActiveColumn() === "channels" ? "Channels & DMs" : this.getActiveColumn() === "messages" ? "Messages" : "Message Box";
      const hideBtn = this.badgeRoot.querySelector('[data-cc-classic-win="hide"]');
      if (hideBtn) {
        hideBtn.title = snap.inVoice ? "Minimize to Voice PiP (Share / L3+R3)" : "Hide to Tray (Share / L3+R3)";
      }
      const colEl = this.badgeRoot.querySelector("[data-cc-classic-col-label]");
      if (colEl) colEl.textContent = colLabel;
      const muteEl = this.badgeRoot.querySelector("[data-cc-classic-mute-label]");
      if (muteEl) muteEl.textContent = snap.selfMuted ? "Unmute" : "Mute";
      const deafEl = this.badgeRoot.querySelector("[data-cc-classic-deaf-label]");
      if (deafEl) deafEl.textContent = snap.selfDeafened ? "Undeafen" : "Deafen";
      const dismissEl = this.badgeRoot.querySelector("[data-cc-classic-dismiss-label]");
      if (dismissEl) dismissEl.textContent = snap.inVoice ? "Compact PiP" : "Hide";
      const textbox = this.bridge.findActiveTextbox();
      if (textbox && !textbox.dataset.ccOskBound) {
        textbox.dataset.ccOskBound = "1";
        textbox.addEventListener("cc-activate", () => {
          this.osk.open(textbox);
        });
      }
    }
  };

  // src/dom_bridge.ts
  var STORAGE_VC_CACHE = "couchcord.vc_cache.v1";
  var STORAGE_PINNED_VC = "couchcord.pinned_vc.v1";
  var STORAGE_VOLUME_CACHE = "couchcord.vol_cache.v1";
  var STORAGE_MUTED_CACHE = "couchcord.muted_cache.v1";
  var STORAGE_GROUP_MEMBERS_CACHE = "couchcord.group_members.v1";
  var STORAGE_SERVERS_CACHE = "couchcord.servers_cache.v1";
  var STORAGE_FRIENDS_CACHE = "couchcord.friends_cache.v1";
  var STORAGE_FRIENDS_DIR_CACHE = "couchcord.friends_dir.v1";
  var STORAGE_SELF_AUDIO_CACHE = "couchcord.self_audio.v1";
  function deduplicateText(raw) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean) return "";
    const len = clean.length;
    if (len >= 4 && len % 2 === 0) {
      const half = len / 2;
      if (clean.slice(0, half).toLowerCase() === clean.slice(half).toLowerCase()) {
        return clean.slice(0, half).trim();
      }
    }
    const words = clean.split(" ");
    if (words.length >= 2 && words.length % 2 === 0) {
      const mid = words.length / 2;
      const first = words.slice(0, mid).join(" ");
      const second = words.slice(mid).join(" ");
      if (first.toLowerCase() === second.toLowerCase()) {
        return first;
      }
      const coreFirst = first.toLowerCase().replace(/[^a-z0-9]/g, "");
      const coreSecond = second.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (coreFirst.length >= 2 && coreFirst === coreSecond) {
        return second;
      }
    }
    return clean;
  }
  function extractActivityGame(raw) {
    const clean = deduplicateText(raw);
    if (!clean) return null;
    const match = clean.match(/\bplaying\s+(.+)/i);
    if (!match) return null;
    let game = match[1].trim();
    game = game.replace(
      /,\s*(online|idle|offline|do not disturb|dnd|invisible|direct message|group dm|unread|muted|\d+\s*unread|\d+\s*members?).*$/i,
      ""
    ).replace(/\s*[•·|]\s*.*$/, "").replace(/\s+\bfor\s+\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|[smhd])\b.*$/i, "").replace(/\s*[-–—]\s*\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|[smhd])\b.*$/i, "").replace(/[,.;:\s]+$/, "").trim();
    game = deduplicateText(game);
    return game || null;
  }
  var AVATAR_COLORS = [
    "#5865F2",
    "#23A55A",
    "#E11D48",
    "#D97706",
    "#0284C7",
    "#7C3AED",
    "#059669"
  ];
  function colorForKey(key) {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
      hash = hash * 31 + key.charCodeAt(i) | 0;
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }
  function initialsOf(name) {
    const clean = name.trim();
    if (!clean) return "??";
    const parts = clean.split(/[\s_.-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  var lastStorageJson = /* @__PURE__ */ new Map();
  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      lastStorageJson.set(key, raw);
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }
  function writeJsonStorage(key, data) {
    try {
      const serialized = JSON.stringify(data);
      if (lastStorageJson.get(key) === serialized) return;
      lastStorageJson.set(key, serialized);
      localStorage.setItem(key, serialized);
    } catch {
    }
  }
  function readJsonMap(key) {
    return readJsonStorage(key, {});
  }
  function writeJsonMap(key, data) {
    writeJsonStorage(key, data);
  }
  function sameIncomingCall(a, b) {
    if (a === b) return true;
    if (!a || !b) return false;
    return a.callerName === b.callerName && a.callerAvatarUrl === b.callerAvatarUrl && a.subtitle === b.subtitle;
  }
  var DiscordDomBridge = class {
    observer = null;
    listeners = /* @__PURE__ */ new Set();
    debounceTimer = null;
    pollTimer = null;
    speakingTimer = null;
    lastEmittedVoice = null;
    cachedVcs = readJsonMap(STORAGE_VC_CACHE);
    pinnedIds = readJsonMap(STORAGE_PINNED_VC);
    volumeCache = readJsonMap(STORAGE_VOLUME_CACHE);
    mutedUsersCache = readJsonMap(STORAGE_MUTED_CACHE);
    groupMembersCache = readJsonMap(STORAGE_GROUP_MEMBERS_CACHE);
    serversCache = readJsonStorage(STORAGE_SERVERS_CACHE, []);
    friendsCache = readJsonStorage(STORAGE_FRIENDS_CACHE, []);
    friendsDirectoryCache = readJsonStorage(
      STORAGE_FRIENDS_DIR_CACHE,
      []
    );
    activeFriendsFilter = "recent";
    lastVcEntrySig = /* @__PURE__ */ new Map();
    lastGroupMembersSig = /* @__PURE__ */ new Map();
    dmSyncAttempted = false;
    started = false;
    everAuthenticated = false;
    overlayMode = "HIDDEN";
    lastObservedDmPeers = null;
    dmVerifiedSoloId = null;
    dmHadRemotePeerForId = null;
    callPollTimer = null;
    friendsSyncTimer = null;
    directoryCallTimer = null;
    friendRequestTimer = null;
    friendPickerTimer = null;
    soundboardTimer = null;
    chatActionTimer = null;
    ownVolTimer = null;
    userVolTimers = /* @__PURE__ */ new Map();
    watchingStream = false;
    activeStreamOwner = null;
    soundboardClipsCache = [];
    selfAudioCache = (() => {
      const raw = readJsonMap(STORAGE_SELF_AUDIO_CACHE);
      const st = raw.status;
      return {
        inputVol: typeof raw.inputVol === "number" ? raw.inputVol : 100,
        outputVol: typeof raw.outputVol === "number" ? raw.outputVol : 100,
        status: st === "online" || st === "idle" || st === "dnd" || st === "invisible" ? st : "online",
        noiseSuppression: typeof raw.noiseSuppression === "boolean" ? raw.noiseSuppression : null
      };
    })();
    snapshot;
    constructor() {
      this.snapshot = this.scrape();
    }
    start() {
      if (this.started) return;
      this.started = true;
      this.syncObserver();
      this.schedulePollTimer();
      this.scheduleSpeakingTimer();
      this.refreshNow();
    }
    syncObserver() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        if (this.observer) {
          this.observer.disconnect();
          this.observer = null;
        }
        return;
      }
      if (this.overlayMode === "HIDDEN") {
        if (this.observer) {
          this.observer.disconnect();
          this.observer = null;
        }
        if (this.debounceTimer !== null) {
          window.clearTimeout(this.debounceTimer);
          this.debounceTimer = null;
        }
        return;
      }
      if (this.observer) return;
      this.observer = new MutationObserver(() => {
        this.scheduleRescrape();
      });
      const target = document.getElementById("app-mount") || document.body;
      if (target) {
        this.observer.observe(target, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class", "aria-checked", "aria-label"]
        });
      }
    }
    setOverlayMode(mode) {
      if (this.overlayMode === mode) return;
      this.overlayMode = mode;
      if (this.started) {
        this.syncObserver();
        this.schedulePollTimer();
        this.scheduleSpeakingTimer();
        if (mode !== "HIDDEN") {
          this.refreshNow();
        }
      }
    }
    schedulePollTimer() {
      if (this.pollTimer !== null) {
        window.clearInterval(this.pollTimer);
      }
      const intervalMs = this.overlayMode === "HIDDEN" ? 2500 : 1500;
      this.pollTimer = window.setInterval(() => {
        if (this.overlayMode === "HIDDEN") {
          this.refreshHiddenLight();
        } else {
          this.refreshNow();
        }
      }, intervalMs);
    }
    scheduleSpeakingTimer() {
      const shouldRun = this.snapshot.inVoice && this.overlayMode !== "HIDDEN";
      if (!shouldRun) {
        if (this.speakingTimer !== null) {
          window.clearInterval(this.speakingTimer);
          this.speakingTimer = null;
        }
        return;
      }
      if (this.speakingTimer !== null) return;
      this.speakingTimer = window.setInterval(() => {
        this.refreshSpeakingFast();
      }, 120);
    }
    stop() {
      this.started = false;
      this.observer?.disconnect();
      this.observer = null;
      if (this.debounceTimer !== null) {
        window.clearTimeout(this.debounceTimer);
        this.debounceTimer = null;
      }
      if (this.pollTimer !== null) {
        window.clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
      if (this.speakingTimer !== null) {
        window.clearInterval(this.speakingTimer);
        this.speakingTimer = null;
      }
      if (this.callPollTimer !== null) {
        window.clearTimeout(this.callPollTimer);
        this.callPollTimer = null;
      }
      if (this.ownVolTimer !== null) {
        window.clearTimeout(this.ownVolTimer);
        this.ownVolTimer = null;
      }
      if (this.friendPickerTimer !== null) {
        window.clearTimeout(this.friendPickerTimer);
        this.friendPickerTimer = null;
      }
      if (this.soundboardTimer !== null) {
        window.clearTimeout(this.soundboardTimer);
        this.soundboardTimer = null;
      }
      if (this.chatActionTimer !== null) {
        window.clearTimeout(this.chatActionTimer);
        this.chatActionTimer = null;
      }
      this.userVolTimers.forEach((t) => window.clearTimeout(t));
      this.userVolTimers.clear();
    }
    subscribe(fn) {
      this.listeners.add(fn);
      fn(this.snapshot);
      return () => {
        this.listeners.delete(fn);
      };
    }
    scheduleRescrape() {
      if (this.debounceTimer !== null) return;
      const delayMs = this.overlayMode === "PIP_VOICE" ? 45 : 90;
      this.debounceTimer = window.setTimeout(() => {
        this.debounceTimer = null;
        this.refreshNow();
      }, delayMs);
    }
    extractVoiceParticipantLabel(node) {
      const focusAria = node.querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')?.getAttribute("aria-label")?.trim() || "";
      const nodeAria = (node.getAttribute("aria-label") || "").trim();
      if (nodeAria.toLowerCase().includes("invite to voice") || focusAria.toLowerCase().includes("invite to voice")) {
        return "";
      }
      const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
      const aria = nodeAria || focusAria || tile?.getAttribute("aria-label") || "";
      const cleanedAria = aria.replace(/,\s*(speaking|muted|deafened|ringing|video|camera|streaming).*$/i, "").split(",")[0].trim();
      const raw = node.getAttribute("data-dnd-name") || tile?.getAttribute("data-dnd-name") || node.querySelector('[class*="overlayTitle"], [class*="username_"], [class*="name_"]')?.textContent?.trim() || tile?.querySelector('[class*="overlayTitle"], [class*="username_"], [class*="name_"]')?.textContent?.trim() || cleanedAria || node.querySelector("img")?.getAttribute("alt")?.trim() || "";
      const cleaned = deduplicateText(raw);
      if (cleaned.toLowerCase().includes("invite to voice")) {
        return "";
      }
      return cleaned;
    }
    isVoiceParticipantSpeaking(node) {
      const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
      const speakingEl = node.querySelector('[class*="avatarSpeaking"], [class*="speaking"]') || tile?.querySelector('[class*="avatarSpeaking"], [class*="speaking"]');
      if (speakingEl) return true;
      const nodeClass = typeof node.className === "string" ? node.className.toLowerCase() : "";
      const tileClass = tile && typeof tile.className === "string" ? tile.className.toLowerCase() : "";
      if (nodeClass.includes("speaking") || tileClass.includes("speaking") || (node.getAttribute("aria-label") || "").toLowerCase().includes("speaking") || (tile?.getAttribute("aria-label") || "").toLowerCase().includes("speaking")) {
        return true;
      }
      const borderEl = node.querySelector('[class*="border_"]');
      if (borderEl) {
        const inlineShadow = borderEl.style.boxShadow || "";
        if (inlineShadow && inlineShadow !== "none" && !inlineShadow.includes("rgba(0, 0, 0, 0)")) {
          return true;
        }
        if (!inlineShadow) {
          const computedShadow = window.getComputedStyle(borderEl).boxShadow || "";
          if (computedShadow && computedShadow !== "none" && !computedShadow.includes("rgba(0, 0, 0, 0)")) {
            return true;
          }
        }
      }
      return false;
    }
    isVoiceParticipantStreaming(node, tile) {
      const streamSel = '[class*="live" i], [aria-label*="streaming" i], [aria-label*="go live" i], [data-icon*="screen"]';
      const nodeAria = (node.getAttribute("aria-label") || "").toLowerCase();
      const tileAria = (tile?.getAttribute("aria-label") || "").toLowerCase();
      return Boolean(
        nodeAria.includes("streaming") || tileAria.includes("streaming") || node.matches(streamSel) || tile?.matches(streamSel) || node.querySelector(streamSel) || tile?.querySelector(streamSel)
      );
    }
    refreshSpeakingFast() {
      if (!this.snapshot.inVoice || this.snapshot.participants.length === 0) return;
      const nodes = document.querySelectorAll(
        '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callAvatarWrapper"], [class*="modeConnected"] ~ * [class*="voiceUser"], [class*="voiceUser"]'
      );
      if (nodes.length === 0) return;
      const speakingMap = /* @__PURE__ */ new Map();
      for (const node of Array.from(nodes)) {
        const label = this.extractVoiceParticipantLabel(node);
        if (!label) continue;
        const key = label.toLowerCase();
        const spk = this.isVoiceParticipantSpeaking(node);
        speakingMap.set(key, Boolean(speakingMap.get(key)) || spk);
      }
      let changed = false;
      let nextSelfSpeaking = this.snapshot.selfSpeaking;
      const nextParticipants = this.snapshot.participants.map((p) => {
        const lookup = speakingMap.get(p.name.toLowerCase());
        if (typeof lookup !== "boolean") return p;
        const eff = p.isSelf && this.snapshot.selfMuted ? false : lookup;
        if (p.isSelf && eff !== nextSelfSpeaking) {
          nextSelfSpeaking = eff;
          changed = true;
        }
        if (eff === p.isSpeaking) {
          return p;
        }
        changed = true;
        return { ...p, isSpeaking: eff };
      });
      if (!changed) return;
      this.snapshot = { ...this.snapshot, selfSpeaking: nextSelfSpeaking, participants: nextParticipants };
      for (const listener of this.listeners) {
        listener(this.snapshot);
      }
    }
    detectAuthenticated() {
      const isLoginRoute = window.location.pathname.startsWith("/login") || window.location.pathname.startsWith("/register") || Boolean(document.querySelector('input[name="email"]'));
      if (isLoginRoute) {
        this.everAuthenticated = false;
        return false;
      }
      const hasDiscordShell = Boolean(
        document.querySelector('[data-list-item-id^="guildsnav___"], [aria-label="User area"], [class*="panels_"], [class*="panels-"]')
      );
      if (hasDiscordShell) {
        this.everAuthenticated = true;
      }
      return hasDiscordShell || this.everAuthenticated;
    }
    refreshHiddenLight() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        this.refreshNow();
        return;
      }
      const authenticated = this.detectAuthenticated();
      const disconnectBtn = document.querySelector(
        '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
      );
      const inVoice = Boolean(disconnectBtn || document.querySelector('[class*="rtcConnectionStatus"]'));
      const incomingCall = this.scrapeIncomingCall(this.friendsCache);
      if (this.lastEmittedVoice !== inVoice) {
        this.lastEmittedVoice = inVoice;
        void ipc.setVoiceState(inVoice);
      }
      const changed = authenticated !== this.snapshot.authenticated || inVoice !== this.snapshot.inVoice || Boolean(this.snapshot.outgoingCallName) || !sameIncomingCall(this.snapshot.incomingCall, incomingCall);
      if (!changed) return;
      this.snapshot = {
        ...this.snapshot,
        authenticated,
        inVoice,
        outgoingCallName: null,
        incomingCall
      };
      for (const listener of this.listeners) {
        listener(this.snapshot);
      }
    }
    refreshNow() {
      const next = this.scrape();
      this.snapshot = next;
      this.scheduleSpeakingTimer();
      if (this.lastEmittedVoice !== next.inVoice) {
        this.lastEmittedVoice = next.inVoice;
        void ipc.setVoiceState(next.inVoice);
      }
      for (const listener of this.listeners) {
        listener(next);
      }
    }
    scrape() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        return window.__COUCHCORD_WEB_DISCORD__.getSnapshot();
      }
      const authenticated = this.detectAuthenticated();
      this.suppressQuestPromos();
      const selfInfo = this.scrapeSelfArea();
      this.scrapeActiveDmGroupMembers();
      const voiceState = this.scrapeVoiceConnection(selfInfo);
      const activeDmCall = this.scrapeActiveDmOngoingCall(selfInfo.name, voiceState.dmId);
      const friends = this.overlayMode === "HIDDEN" ? this.friendsCache : this.scrapeFriends(activeDmCall);
      const incomingCall = this.scrapeIncomingCall(friends);
      const ongoingDmCalls = this.buildOngoingDmCalls(friends, activeDmCall, voiceState.dmId);
      const selfSpeaking = !selfInfo.muted && Boolean(voiceState.participants.find((p) => p.isSelf)?.isSpeaking);
      if (!voiceState.connected) {
        this.watchingStream = false;
        this.activeStreamOwner = null;
        document.documentElement.classList.remove("cc-stream-theater");
      }
      const isScreenSharing = Boolean(
        voiceState.connected && document.querySelector('[aria-label*="Stop Streaming" i]')
      );
      const isWatchingStream = Boolean(
        voiceState.connected && (this.watchingStream || document.documentElement.classList.contains("cc-stream-theater") || document.querySelector('[aria-label*="Stop Watching" i]'))
      );
      const activeStreamOwner = isWatchingStream ? this.activeStreamOwner || voiceState.participants.find((p) => p.isStreaming)?.name || null : null;
      if (this.overlayMode === "HIDDEN") {
        const servers2 = this.serversCache;
        const activeServer2 = servers2.find((s) => s.active);
        const aggregatedVcs2 = this.aggregateVoiceChannels(activeServer2?.id ?? null, [], voiceState);
        return {
          authenticated,
          inVoice: voiceState.connected,
          connectedDmId: voiceState.dmId,
          outgoingCallName: null,
          isScreenSharing,
          isWatchingStream,
          activeStreamOwner,
          soundboardClips: this.soundboardClipsCache,
          incomingCall,
          ongoingDmCalls,
          voiceChannelName: voiceState.channelName,
          voiceServerName: voiceState.serverName,
          selfName: selfInfo.name,
          selfInitials: initialsOf(selfInfo.name),
          selfAvatarUrl: selfInfo.avatarUrl,
          selfMuted: selfInfo.muted,
          selfDeafened: selfInfo.deafened,
          selfSpeaking,
          selfInputVolume: this.selfAudioCache.inputVol,
          selfOutputVolume: this.selfAudioCache.outputVol,
          selfStatus: selfInfo.status || this.selfAudioCache.status,
          noiseSuppression: this.selfAudioCache.noiseSuppression,
          participants: voiceState.participants,
          voiceChannels: aggregatedVcs2,
          textChannels: [],
          friends,
          friendsDirectory: this.friendsDirectoryCache,
          activeFriendsFilter: this.activeFriendsFilter,
          servers: servers2,
          activeChannelName: this.snapshot?.activeChannelName || "general",
          activeServerName: activeServer2?.name || "Direct Messages",
          messages: this.snapshot?.messages || []
        };
      }
      const friendsDirectory = this.scrapeFriendsDirectoryPassive();
      const servers = this.scrapeServers();
      const activeServer = servers.find((s) => s.active);
      const activeChannels = this.scrapeActiveServerVoiceChannels(activeServer, voiceState.channelId);
      const textChannels = this.scrapeActiveServerTextChannels(activeServer);
      if (activeServer && activeChannels.length > 0) {
        const entrySig = JSON.stringify(activeChannels);
        if (this.lastVcEntrySig.get(activeServer.id) !== entrySig) {
          this.lastVcEntrySig.set(activeServer.id, entrySig);
          this.cachedVcs[activeServer.id] = activeChannels;
          writeJsonMap(STORAGE_VC_CACHE, this.cachedVcs);
        }
      }
      const aggregatedVcs = this.aggregateVoiceChannels(
        activeServer?.id ?? null,
        activeChannels,
        voiceState
      );
      const { channelName, messages } = this.scrapeMessages();
      return {
        authenticated,
        inVoice: voiceState.connected,
        connectedDmId: voiceState.dmId,
        outgoingCallName: voiceState.outgoingCallName,
        isScreenSharing,
        isWatchingStream,
        activeStreamOwner,
        soundboardClips: this.soundboardClipsCache,
        incomingCall,
        ongoingDmCalls,
        voiceChannelName: voiceState.channelName,
        voiceServerName: voiceState.serverName,
        selfName: selfInfo.name,
        selfInitials: initialsOf(selfInfo.name),
        selfAvatarUrl: selfInfo.avatarUrl,
        selfMuted: selfInfo.muted,
        selfDeafened: selfInfo.deafened,
        selfSpeaking,
        selfInputVolume: this.selfAudioCache.inputVol,
        selfOutputVolume: this.selfAudioCache.outputVol,
        selfStatus: selfInfo.status || this.selfAudioCache.status,
        noiseSuppression: this.selfAudioCache.noiseSuppression,
        participants: voiceState.participants,
        voiceChannels: aggregatedVcs,
        textChannels,
        friends,
        friendsDirectory,
        activeFriendsFilter: this.activeFriendsFilter,
        servers,
        activeChannelName: channelName,
        activeServerName: activeServer?.name || "Direct Messages",
        messages
      };
    }
    suppressQuestPromos() {
      const panels = document.querySelector('[class*="panels_"], [class*="panels-"]');
      if (!panels) return;
      Array.from(panels.children).forEach((child) => {
        if (!(child instanceof HTMLElement)) return;
        if (child.querySelector(
          '[aria-label="Mute"], [aria-label="Unmute"], [aria-label="Deafen"], [aria-label="Undeafen"], [aria-label*="Disconnect" i], [aria-label*="Leave Call" i]'
        )) {
          return;
        }
        const hasQuestLink = Boolean(
          child.querySelector('a[href*="/quest"], [class*="quest" i], [data-list-item-id*="quest" i]')
        );
        const txt = (child.textContent || "").trim();
        const looksLikeQuest = hasQuestLink || /\b(accept quest|claim reward|video quest|quest ends|start quest)\b/i.test(txt);
        if (looksLikeQuest && child.style.display !== "none") {
          child.style.display = "none";
          child.setAttribute("aria-hidden", "true");
        }
      });
    }
    scrapeSelfArea() {
      const muteBtn = document.querySelector('[aria-label="Mute"], [aria-label="Unmute"]') || document.querySelector('[aria-label="User area"] button[aria-checked][aria-label*="Mute" i]');
      const userPanel = document.querySelector('[aria-label="User area"]') || muteBtn?.closest('[class*="container_"], [class*="container-"]') || document.querySelector('[class*="panels_"], [class*="panels-"]');
      const deafenBtn = document.querySelector('[aria-label="Deafen"], [aria-label="Undeafen"]') || userPanel?.querySelector('button[aria-checked][aria-label*="Deafen" i]');
      const muted = muteBtn ? muteBtn.getAttribute("aria-checked") === "true" || (muteBtn.getAttribute("aria-label") || "").toLowerCase().includes("unmute") : false;
      const deafened = deafenBtn ? deafenBtn.getAttribute("aria-checked") === "true" || (deafenBtn.getAttribute("aria-label") || "").toLowerCase().includes("undeafen") : false;
      const nameEl = userPanel?.querySelector(
        '[class*="nameTag"] [class*="username_"], [class*="panelTitleContainer"] [class*="title_"], [class*="title_"], [class*="username"]'
      ) || userPanel?.querySelector('div[role="button"] span');
      const name = deduplicateText(nameEl?.textContent || "") || "You";
      const avatarImg = userPanel?.querySelector('img[src*="avatars"], img[class*="avatar"]');
      const statusLabel = (userPanel?.querySelector('[aria-label*="Manage profile and status" i], [role="img"][aria-label]')?.getAttribute("aria-label") || "").toLowerCase();
      let status = null;
      if (statusLabel.includes("do not disturb")) status = "dnd";
      else if (statusLabel.includes("invisible") || statusLabel.includes("offline")) status = "invisible";
      else if (statusLabel.includes("idle")) status = "idle";
      else if (statusLabel.includes("online")) status = "online";
      return {
        name,
        avatarUrl: avatarImg?.src || null,
        muted,
        deafened,
        status
      };
    }
    findCancelCallButton(root) {
      if (!root) return null;
      const btns = Array.from(root.querySelectorAll('button, [role="button"]'));
      for (const btn of btns) {
        if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
          continue;
        }
        const aria = (btn.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
        const text = (btn.textContent || "").replace(/\s+/g, " ").trim();
        if (/^cancel(\s+call)?$/i.test(aria) || /^cancel(\s+call)?$/i.test(text) || /\bcancel\s+call\b/i.test(aria)) {
          return btn;
        }
      }
      return null;
    }
    extractOutgoingCallTarget(callStage, selfName, dmId, channelName, ringingNodes = []) {
      const selfLower = selfName.toLowerCase();
      const generic = /* @__PURE__ */ new Set([
        "",
        "voice channel",
        "connected",
        "direct message",
        "private call",
        "calling",
        "ringing",
        "friend"
      ]);
      const cleanCandidate = (raw) => {
        const stripped = raw.replace(/,\s*(ringing|calling|invited|waiting|speaking|muted|deafened).*$/i, "").replace(/^\s*(calling|ringing)\s+/i, "").replace(/\s+(calling|ringing)\s*$/i, "").trim();
        const deduped = deduplicateText(stripped);
        if (!deduped || deduped.toLowerCase() === selfLower || generic.has(deduped.toLowerCase())) {
          return "";
        }
        return deduped;
      };
      for (const node of ringingNodes) {
        const label = cleanCandidate(this.extractVoiceParticipantLabel(node));
        if (label) return label;
      }
      if (callStage) {
        const textNodes = callStage.querySelectorAll(
          '[data-dnd-name], [class*="overlayTitle"], [class*="username_"], [class*="name_"], [class*="title_"]'
        );
        for (const el of Array.from(textNodes)) {
          if (el.closest('button, [role="button"]')) continue;
          const candidate = cleanCandidate(el.getAttribute("data-dnd-name") || el.textContent || "");
          if (candidate) return candidate;
        }
        const imgs = callStage.querySelectorAll("img[alt]");
        for (const img of Array.from(imgs)) {
          const candidate = cleanCandidate(img.getAttribute("alt") || "");
          if (candidate) return candidate;
        }
      }
      if (dmId) {
        const matched = this.friendsCache.find((f) => f.id === dmId || f.href.endsWith(`/${dmId}`));
        if (matched) {
          const candidate = cleanCandidate(matched.name);
          if (candidate) return candidate;
        }
      }
      const channelCandidate = cleanCandidate(channelName);
      if (channelCandidate) return channelCandidate;
      if (window.location.pathname.startsWith("/channels/@me/")) {
        const headerTitle = document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() || "";
        const headerCandidate = cleanCandidate(headerTitle);
        if (headerCandidate) return headerCandidate;
      }
      return "Friend";
    }
    scrapeVoiceConnection(selfInfo) {
      const disconnectBtn = document.querySelector(
        '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
      );
      const rtcPanel = document.querySelector('[class*="rtcConnectionStatus"]') || disconnectBtn?.closest('[class*="container_"], [class*="container-"]') || null;
      const callStage = this.overlayMode === "HIDDEN" ? null : document.querySelector('[class*="voiceCallWrapper"], [class*="callContainer"]');
      const connected = Boolean(disconnectBtn || rtcPanel);
      if (!connected) {
        this.lastObservedDmPeers = null;
        this.dmVerifiedSoloId = null;
        let outgoingCallName2 = null;
        if (callStage && !this.findJoinDmCallButton() && !this.findIncomingCallControls()) {
          const hasRingingRemote = Boolean(
            this.findCancelCallButton(callStage) || callStage.querySelector(
              '[class*="ringing" i], [class*="calling" i], [aria-label*="ringing" i], [aria-label*="calling" i]'
            )
          );
          if (hasRingingRemote) {
            const dmMatch2 = window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
            outgoingCallName2 = this.extractOutgoingCallTarget(
              callStage,
              selfInfo.name,
              dmMatch2?.[1] || "",
              ""
            );
          }
        }
        if (!outgoingCallName2) {
          this.dmHadRemotePeerForId = null;
        }
        return {
          connected: false,
          channelId: "",
          guildId: "",
          dmId: "",
          channelName: "",
          serverName: "",
          outgoingCallName: outgoingCallName2,
          participants: []
        };
      }
      let channelName = "Voice Channel";
      let serverName = "Connected";
      const subtextLink = rtcPanel?.querySelector(
        'a[href*="/channels/"], [class*="channel_"], [class*="subtext"]'
      ) || rtcPanel?.closest('[class*="container_"], [class*="container-"]')?.querySelector('a[href*="/channels/"]') || null;
      const subtextHref = subtextLink?.getAttribute("href") || "";
      if (subtextLink?.textContent) {
        const parts = subtextLink.textContent.split("/").map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          channelName = deduplicateText(parts[0]) || parts[0];
          serverName = deduplicateText(parts.slice(1).join(" / ")) || parts.slice(1).join(" / ");
        } else if (parts.length === 1) {
          channelName = deduplicateText(parts[0]) || parts[0];
        }
      }
      const participants = [];
      const byName = /* @__PURE__ */ new Map();
      const vcHrefMatch = subtextHref.match(/\/channels\/(\d+|@me)\/(\d+)/);
      let connectedGuildId = vcHrefMatch && vcHrefMatch[1] !== "@me" ? vcHrefMatch[1] : "";
      let connectedVcId = vcHrefMatch?.[2] || "";
      const connectedRow = document.querySelector('[class*="modeConnected"]')?.closest('li, [class*="containerDefault"]');
      if (!connectedVcId && connectedRow) {
        const rowItem = connectedRow.querySelector('[data-list-item-id^="channels___"]');
        const rowId = rowItem?.getAttribute("data-list-item-id") || "";
        if (rowId.startsWith("channels___")) {
          connectedVcId = rowId.replace("channels___", "");
        }
      }
      if (!connectedGuildId) {
        const pathGuild = window.location.pathname.match(/\/channels\/(\d+)\//);
        if (pathGuild) connectedGuildId = pathGuild[1];
      }
      const connectedVcAnchor = connectedVcId ? document.querySelector(
        `[data-list-item-id="channels___${CSS.escape(connectedVcId)}"]`
      ) : null;
      const connectedChannelContainer = (connectedVcAnchor || document.querySelector('[class*="modeConnected"]') || document.querySelector(
        '[data-list-item-id^="channels___"][aria-selected="true"]'
      ))?.closest('li, [class*="containerDefault"]') || null;
      const rawCallStageNodes = Array.from(
        document.querySelectorAll(
          '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callContainer"] [class*="callAvatarWrapper"], [class*="callAvatarWrapper"]'
        )
      );
      const ringingStageNodes = [];
      const callStageNodes = rawCallStageNodes.filter((node) => {
        const tile = node.closest(
          '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="callAvatarWrapper"]'
        ) || node;
        const aria = `${node.getAttribute("aria-label") || ""} ${tile.getAttribute("aria-label") || ""} ${node.querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')?.getAttribute("aria-label") || ""}`;
        const isRingingOrCalling = /\b(ringing|calling|invited|waiting)\b/i.test(aria) || Boolean(
          node.querySelector('[class*="ringing" i], [class*="calling" i], [class*="pulsing" i], [class*="waiting" i]') || tile.querySelector('[class*="ringing" i], [class*="calling" i], [class*="pulsing" i], [class*="waiting" i]')
        ) || /(ringing|calling|pulsing)/i.test(`${node.className} ${tile.className}`);
        if (/\b(unavailable|disconnected|left)\b/i.test(aria)) {
          return false;
        }
        if (node.querySelector('[class*="unavailable" i], [class*="disconnected" i]') || tile.querySelector('[class*="unavailable" i], [class*="disconnected" i]') || /(unavailable|disconnected)/i.test(`${node.className} ${tile.className}`)) {
          return false;
        }
        if (isRingingOrCalling) {
          ringingStageNodes.push(node);
          return false;
        }
        const avatarOpacityWrap = Array.from(node.querySelectorAll('div[style*="opacity"]')).find(
          (el) => !String(el.className || "").includes("sprite") && Boolean(el.querySelector('img, [class*="voiceAvatar"], [class*="focusTarget"]'))
        );
        if (avatarOpacityWrap && avatarOpacityWrap.style.opacity !== "") {
          const inlineOp = parseFloat(avatarOpacityWrap.style.opacity);
          if (Number.isFinite(inlineOp) && inlineOp < 0.72) {
            ringingStageNodes.push(node);
            return false;
          }
        }
        return true;
      });
      const channelVoiceNodes = connectedChannelContainer ? Array.from(connectedChannelContainer.querySelectorAll('[class*="voiceUser"]')) : [];
      const fallbackVoiceNodes = !connectedVcId && !connectedChannelContainer ? Array.from(document.querySelectorAll('[class*="voiceUser"]')) : [];
      const isDmCall = subtextHref.includes("/channels/@me/") || !connectedVcId && window.location.pathname.startsWith("/channels/@me/");
      const userNodes = callStageNodes.length > 0 || connectedChannelContainer || isDmCall ? Array.from(/* @__PURE__ */ new Set([...callStageNodes, ...channelVoiceNodes])) : fallbackVoiceNodes;
      userNodes.forEach((node) => {
        const label = this.extractVoiceParticipantLabel(node);
        const normKey = label.toLowerCase();
        if (!label) return;
        const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
        const avatarImg = node.querySelector('img[src*="avatars"], img[class*="avatar"], img') || tile?.querySelector('img[src*="avatars"], img[class*="avatar"], img') || null;
        const isSpeaking = this.isVoiceParticipantSpeaking(node);
        const isStreaming = this.isVoiceParticipantStreaming(node, tile);
        const muted = Boolean(
          node.querySelector('[aria-label*="Muted" i], [data-icon*="mic-off"], [class*="mute"]') || tile?.querySelector('[aria-label*="Muted" i], [data-icon*="mic-off"], [class*="mute"]')
        );
        const deafened = Boolean(
          node.querySelector('[aria-label*="Deafened" i], [data-icon*="headphone-off"], [class*="deaf"]') || tile?.querySelector('[aria-label*="Deafened" i], [data-icon*="headphone-off"], [class*="deaf"]')
        );
        const id = `user:${normKey}`;
        const isSelf = normKey === selfInfo.name.toLowerCase();
        const existing = byName.get(normKey);
        if (existing) {
          existing.isSpeaking = existing.isSpeaking || isSpeaking;
          existing.isStreaming = Boolean(existing.isStreaming || isStreaming);
          existing.muted = existing.muted || muted;
          existing.deafened = existing.deafened || deafened;
          if (!existing.avatarUrl && avatarImg?.src) existing.avatarUrl = avatarImg.src;
          return;
        }
        const member = {
          id,
          name: label,
          initials: initialsOf(label),
          avatarUrl: avatarImg?.src || null,
          color: colorForKey(label),
          muted: isSelf ? selfInfo.muted : muted,
          localMuted: Boolean(this.mutedUsersCache[id]),
          deafened: isSelf ? selfInfo.deafened : deafened,
          isSpeaking,
          isStreaming,
          isSelf,
          volume: this.volumeCache[id] ?? 100
        };
        byName.set(normKey, member);
        participants.push(member);
      });
      if (!participants.some((p) => p.isSelf)) {
        participants.unshift({
          id: "user:self",
          name: selfInfo.name,
          initials: initialsOf(selfInfo.name),
          avatarUrl: selfInfo.avatarUrl,
          color: "#5865F2",
          muted: selfInfo.muted,
          deafened: selfInfo.deafened,
          isSpeaking: false,
          isSelf: true,
          volume: 100
        });
      }
      const hasCallStage = Boolean(
        document.querySelector('[class*="callContainer"], [class*="voiceCallWrapper"]')
      );
      const dmMatch = subtextHref.match(/\/channels\/@me\/([^/?#]+)/) || window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
      const dmId = dmMatch?.[1] || "";
      const addPeer = (rawPeerName, avatarUrl = null) => {
        const clean = deduplicateText(rawPeerName.replace(/^@/, ""));
        const norm = clean.toLowerCase();
        if (!clean || norm === selfInfo.name.toLowerCase() || byName.has(norm)) return;
        const id = `user:${norm}`;
        const member = {
          id,
          name: clean,
          initials: initialsOf(clean),
          avatarUrl,
          color: colorForKey(clean),
          muted: false,
          localMuted: Boolean(this.mutedUsersCache[id]),
          deafened: false,
          isSpeaking: false,
          isSelf: false,
          volume: this.volumeCache[id] ?? 100
        };
        byName.set(norm, member);
        participants.push(member);
      };
      if (isDmCall && hasCallStage) {
        const liveRemotePeers = participants.filter((p) => !p.isSelf).map((p) => ({ name: p.name, avatarUrl: p.avatarUrl }));
        if (liveRemotePeers.length > 0 && dmId) {
          this.lastObservedDmPeers = { dmId, peers: liveRemotePeers };
          this.dmVerifiedSoloId = null;
          this.dmHadRemotePeerForId = dmId;
        } else {
          this.lastObservedDmPeers = null;
          if (dmId) this.dmVerifiedSoloId = dmId;
        }
      } else if (isDmCall && !hasCallStage && participants.length <= 1) {
        if (dmId && this.lastObservedDmPeers?.dmId === dmId) {
          this.lastObservedDmPeers.peers.forEach((p) => addPeer(p.name, p.avatarUrl));
        } else if (!dmId || this.dmVerifiedSoloId !== dmId) {
          const matchedFriend = dmId ? this.friendsCache.find((f) => f.id === dmId || f.href.endsWith(`/${dmId}`)) : void 0;
          if (matchedFriend) {
            if (matchedFriend.isGroup && matchedFriend.groupMembers.length > 0) {
              matchedFriend.groupMembers.forEach((m) => addPeer(m));
            } else {
              addPeer(matchedFriend.name, matchedFriend.avatarUrl);
            }
          } else {
            const generic = /* @__PURE__ */ new Set(["voice channel", "connected", "direct message", "private call"]);
            if (channelName && !generic.has(channelName.toLowerCase())) {
              addPeer(channelName);
            }
          }
        }
      }
      let outgoingCallName = null;
      if (this.overlayMode !== "HIDDEN") {
        const hasRemotePeer = participants.some((p) => !p.isSelf);
        if (!hasRemotePeer && !this.findJoinDmCallButton() && !this.findIncomingCallControls()) {
          const hasRingingSignal = Boolean(
            ringingStageNodes.length > 0 || this.findCancelCallButton(callStage) || callStage?.querySelector(
              '[class*="ringing" i], [class*="calling" i], [aria-label*="ringing" i], [aria-label*="calling" i]'
            )
          );
          const isOutgoingDmRinging = isDmCall && hasCallStage && (!dmId || this.dmHadRemotePeerForId !== dmId);
          if (hasRingingSignal || isOutgoingDmRinging) {
            outgoingCallName = this.extractOutgoingCallTarget(
              callStage,
              selfInfo.name,
              dmId,
              channelName,
              ringingStageNodes
            );
          }
        }
      }
      return {
        connected,
        channelId: connectedVcId,
        guildId: connectedGuildId,
        dmId: isDmCall ? dmId : "",
        channelName,
        serverName,
        outgoingCallName,
        participants
      };
    }
    findJoinDmCallButton() {
      const isInDmRoute = window.location.pathname.startsWith("/channels/@me/");
      const wrappers = Array.from(
        document.querySelectorAll('[class*="voiceCallWrapper"], [class*="callContainer"]')
      );
      const isJoinLabel = (raw) => {
        const clean = raw.replace(/\s+/g, " ").trim().toLowerCase();
        if (!clean) return false;
        if (clean.includes("video") || clean.includes("camera") || clean.includes("server")) {
          return false;
        }
        return clean === "join call" || clean === "join voice" || clean === "join voice call" || clean === "join" || clean.startsWith("join call");
      };
      for (const wrap of wrappers) {
        if (!isInDmRoute && !wrap.matches('[class*="voiceCallWrapper"]') && !wrap.closest('[class*="voiceCallWrapper"]')) {
          continue;
        }
        const btns = Array.from(wrap.querySelectorAll('button, [role="button"]'));
        for (const btn of btns) {
          if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
            continue;
          }
          const aria = btn.getAttribute("aria-label") || "";
          const text = btn.textContent || "";
          if (isJoinLabel(aria) || isJoinLabel(text)) {
            return btn;
          }
        }
      }
      if (isInDmRoute) {
        const toolbarBtns = Array.from(
          document.querySelectorAll(
            'button[aria-label*="Join Call" i], [role="button"][aria-label*="Join Call" i], button[aria-label*="Join Voice Call" i], [role="button"][aria-label*="Join Voice Call" i]'
          )
        );
        for (const btn of toolbarBtns) {
          if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
            continue;
          }
          if (isJoinLabel(btn.getAttribute("aria-label") || "")) {
            return btn;
          }
        }
      }
      return null;
    }
    findStartDmCallButton() {
      const candidates = Array.from(
        document.querySelectorAll(
          '[aria-label="Start Voice Call"], [aria-label*="Start Voice Call" i], button[aria-label*="Voice Call" i], [role="button"][aria-label*="Voice Call" i]'
        )
      );
      for (const btn of candidates) {
        if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
          continue;
        }
        const aria = (btn.getAttribute("aria-label") || "").toLowerCase();
        if (aria.includes("video")) continue;
        return btn;
      }
      return null;
    }
    scrapeActiveDmOngoingCall(selfName, connectedDmId) {
      const dmMatch = window.location.pathname.match(/^\/channels\/@me\/(\d+)/);
      if (!dmMatch) return null;
      const dmId = dmMatch[1];
      if (connectedDmId && connectedDmId === dmId) return null;
      const joinBtn = this.findJoinDmCallButton();
      if (!joinBtn) return null;
      const stage = joinBtn.closest('[class*="voiceCallWrapper"], [class*="callContainer"]') || document.querySelector('[class*="voiceCallWrapper"], [class*="callContainer"]');
      if (!stage) {
        return { dmId, participants: [] };
      }
      const participants = [];
      const seen = /* @__PURE__ */ new Set();
      const selfLower = selfName.toLowerCase();
      const nodes = stage.querySelectorAll(
        '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="participant_"], [class*="callAvatarWrapper"]'
      );
      nodes.forEach((node) => {
        const tile = node.closest(
          '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="callAvatarWrapper"]'
        ) || node;
        const aria = `${node.getAttribute("aria-label") || ""} ${tile.getAttribute("aria-label") || ""}`;
        if (/\b(ringing|calling|invited|waiting|unavailable|disconnected|left)\b/i.test(aria)) {
          return;
        }
        if (node.querySelector('[class*="ringing" i], [class*="calling" i], [class*="unavailable" i], [class*="disconnected" i]') || /(ringing|calling|unavailable|disconnected)/i.test(`${node.className} ${tile.className}`)) {
          return;
        }
        const avatarOpacityWrap = Array.from(node.querySelectorAll('div[style*="opacity"]')).find(
          (el) => !String(el.className || "").includes("sprite") && Boolean(el.querySelector('img, [class*="voiceAvatar"], [class*="focusTarget"]'))
        );
        if (avatarOpacityWrap && avatarOpacityWrap.style.opacity !== "") {
          const inlineOp = parseFloat(avatarOpacityWrap.style.opacity);
          if (Number.isFinite(inlineOp) && inlineOp < 0.72) {
            return;
          }
        }
        const label = this.extractVoiceParticipantLabel(node);
        const norm = label.toLowerCase();
        if (!label || norm === selfLower || seen.has(norm)) return;
        seen.add(norm);
        const avatarImg = node.querySelector('img[src*="avatars"], img[class*="avatar"], img') || tile.querySelector('img[src*="avatars"], img[class*="avatar"], img') || null;
        const id = `user:${norm}`;
        participants.push({
          id,
          name: label,
          initials: initialsOf(label),
          avatarUrl: avatarImg?.src || null,
          color: colorForKey(label),
          muted: Boolean(node.querySelector('[aria-label*="Muted" i], [data-icon*="mic-off"]')),
          localMuted: Boolean(this.mutedUsersCache[id]),
          deafened: Boolean(node.querySelector('[aria-label*="Deafened" i], [data-icon*="headphone-off"]')),
          isSpeaking: this.isVoiceParticipantSpeaking(node),
          isStreaming: this.isVoiceParticipantStreaming(node, tile),
          isSelf: false,
          volume: this.volumeCache[id] ?? 100
        });
      });
      return { dmId, participants };
    }
    buildOngoingDmCalls(friends, activeDmCall, connectedDmId) {
      const calls = [];
      const seenDmIds = /* @__PURE__ */ new Set();
      for (const fr of friends) {
        if (!fr.activeCall) continue;
        const dmId = this.extractDmIdFromTarget(fr.href || fr.id);
        if (connectedDmId && dmId && dmId === connectedDmId) continue;
        if (dmId) seenDmIds.add(dmId);
        calls.push({
          friendId: fr.id,
          dmId: dmId || fr.id,
          name: fr.name,
          initials: fr.initials,
          avatarUrl: fr.avatarUrl,
          color: fr.color,
          href: fr.href || (dmId ? `/channels/@me/${dmId}` : ""),
          isGroup: fr.isGroup,
          participants: fr.callParticipants || []
        });
      }
      if (activeDmCall && !seenDmIds.has(activeDmCall.dmId) && activeDmCall.dmId !== connectedDmId) {
        const headerTitle = document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() || activeDmCall.participants.map((p) => p.name).join(", ") || "DM Call";
        const cleanName = deduplicateText(headerTitle) || "DM Call";
        calls.unshift({
          friendId: `/channels/@me/${activeDmCall.dmId}`,
          dmId: activeDmCall.dmId,
          name: cleanName,
          initials: initialsOf(cleanName),
          avatarUrl: activeDmCall.participants[0]?.avatarUrl || null,
          color: colorForKey(cleanName),
          href: `/channels/@me/${activeDmCall.dmId}`,
          isGroup: activeDmCall.participants.length > 1,
          participants: activeDmCall.participants
        });
      }
      return calls;
    }
    findIncomingCallControls() {
      const containers = Array.from(
        document.querySelectorAll(
          '[class*="incomingCall"], [role="dialog"], [role="alertdialog"], [class*="callContainer"]'
        )
      );
      const matchButton = (root, labels) => {
        const buttons = Array.from(root.querySelectorAll('button, [role="button"]'));
        for (const btn of buttons) {
          const aria = (btn.getAttribute("aria-label") || "").trim().toLowerCase();
          const text = (btn.textContent || "").trim().toLowerCase();
          if (labels.some((lbl) => aria === lbl || aria.startsWith(`${lbl} `) || text === lbl)) {
            return btn;
          }
        }
        return null;
      };
      for (const container of containers) {
        const acceptBtn = matchButton(container, ["join call", "accept", "answer", "join"]);
        const declineBtn = matchButton(container, ["decline", "dismiss", "ignore"]);
        if (acceptBtn && declineBtn) {
          return { container, acceptBtn, declineBtn };
        }
      }
      return null;
    }
    scrapeIncomingCall(friends) {
      const controls = this.findIncomingCallControls();
      if (!controls) return null;
      const { container } = controls;
      const extractFirstLeafName = (el) => {
        if (!el) return "";
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const text = (node.textContent || "").trim();
          if (text) return text;
          node = walker.nextNode();
        }
        return (el.textContent || "").split(/\r?\n/)[0]?.trim() || "";
      };
      const nameEl = container.querySelector(
        '[class*="displayName"], [class*="globalName"], [class*="nickname"], [class*="title_"], [class*="header_"], [class*="name_"], [class*="username_"], h2, h3'
      );
      const rawName = container.getAttribute("data-dnd-name") || container.querySelector("[data-dnd-name]")?.getAttribute("data-dnd-name") || extractFirstLeafName(nameEl) || container.querySelector("img")?.getAttribute("alt")?.trim() || "";
      const cleanedRaw = rawName.replace(/incoming\s*(voice|video)?\s*call\.*/i, "").replace(/\bis\s+calling\b.*$/i, "").replace(/\s*\([^)]+\)\s*$/, "").replace(/\s+@\S+\s*$/, "").trim();
      let cleanedName = deduplicateText(cleanedRaw);
      const generic = /* @__PURE__ */ new Set(["", "incoming call", "incoming voice call", "incoming video call", "calling"]);
      let callerName = !generic.has(cleanedName.toLowerCase()) ? cleanedName : "";
      if (callerName) {
        const lowerCaller = callerName.toLowerCase();
        const prefixFriend = friends.find(
          (f) => f.name.length >= 2 && lowerCaller.startsWith(f.name.toLowerCase()) && lowerCaller.length > f.name.length
        );
        if (prefixFriend) {
          callerName = prefixFriend.name;
        }
      }
      let callerAvatarUrl = container.querySelector(
        'img[src*="avatars"], img[src*="channel-icons"], img[class*="avatar"], img'
      )?.src || null;
      if (!callerName) {
        const linkHref = container.querySelector('a[href*="/channels/@me/"]')?.getAttribute("href") || "";
        const dmMatch = linkHref.match(/\/channels\/@me\/([^/?#]+)/) || window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
        const dmId = dmMatch?.[1] || "";
        const matched = dmId ? friends.find((f) => f.id === dmId || f.href.endsWith(`/${dmId}`)) : void 0;
        if (matched) {
          callerName = matched.name;
          if (!callerAvatarUrl) callerAvatarUrl = matched.avatarUrl;
        }
      }
      if (!callerName) {
        const aria = container.getAttribute("aria-label") || "";
        const cleanedAria = aria.replace(/incoming\s*(voice|video)?\s*call\.*/i, "").trim();
        callerName = deduplicateText(cleanedAria) || "Friend";
      }
      const subtitleText = container.querySelector('[class*="subtitle"], [class*="subtext"]')?.textContent?.trim() || "";
      const isDescriptiveSubtitle = /\b(call|video|group|ringing)\b/i.test(subtitleText);
      const subtitle = isDescriptiveSubtitle ? subtitleText : "Incoming Voice Call";
      return {
        callerName,
        callerInitials: initialsOf(callerName),
        callerAvatarUrl,
        callerColor: colorForKey(callerName),
        subtitle
      };
    }
    answerIncomingCall() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.answerIncomingCall();
        this.refreshNow();
        return ok;
      }
      const controls = this.findIncomingCallControls();
      if (!controls) return false;
      controls.acceptBtn.click();
      window.setTimeout(() => this.refreshNow(), 250);
      return true;
    }
    declineIncomingCall() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.declineIncomingCall();
        this.refreshNow();
        return ok;
      }
      const controls = this.findIncomingCallControls();
      if (!controls) return false;
      controls.declineBtn.click();
      window.setTimeout(() => this.refreshNow(), 200);
      return true;
    }
    scrapeServers() {
      const items = [];
      const seenIds = /* @__PURE__ */ new Set();
      const navRoot = document.querySelector('[data-list-id="guildsnav"]') || document.querySelector('[aria-label*="Servers" i]') || document;
      const candidates = navRoot.querySelectorAll(
        '[data-list-item-id^="guildsnav___"], [role="treeitem"], [data-dnd-name], a[href*="/channels/"]'
      );
      const ignoredIds = /* @__PURE__ */ new Set([
        "home",
        "create-join-button",
        "guild-discover-button",
        "app-directory",
        "download-apps",
        "app-download-button",
        "guild-download-apps",
        "online-friends",
        "nitro",
        "shop"
      ]);
      candidates.forEach((node) => {
        const listId = node.getAttribute("data-list-item-id") || "";
        const anchor = node.tagName === "A" ? node : node.querySelector('a[href*="/channels/"]');
        const href = anchor?.getAttribute("href") || "";
        const img = node.querySelector("img");
        const imgSrc = img?.getAttribute("src") || "";
        const idMatch = listId.match(/^guildsnav___(\d{15,22})$/) || href.match(/\/channels\/(\d{15,22})/) || imgSrc.match(/\/icons\/(\d{15,22})\//);
        const fallbackGuildId = !idMatch && listId.startsWith("guildsnav___") ? listId.replace("guildsnav___", "") : null;
        const guildId = idMatch ? idMatch[1] : fallbackGuildId && !ignoredIds.has(fallbackGuildId) ? fallbackGuildId : null;
        if (!guildId) return;
        if (seenIds.has(guildId)) return;
        seenIds.add(guildId);
        const rawLabel = node.getAttribute("data-dnd-name") || node.closest("[data-dnd-name]")?.getAttribute("data-dnd-name") || node.getAttribute("aria-label") || node.querySelector("[aria-label]")?.getAttribute("aria-label") || img?.getAttribute("alt") || node.querySelector('[class*="acronym_"]')?.textContent || "";
        const name = rawLabel.replace(/,\s*\d+\s*unread.*/i, "").replace(/,\s*unread.*/i, "").replace(/,\s*\d+\s*mentions?.*/i, "").trim() || `Server ${guildId.slice(-4)}`;
        const wrapper = node.closest('[class*="listItem"]') || node.parentElement;
        const pill = wrapper?.querySelector('[class*="pill"] span');
        const pillH = pill ? parseFloat(getComputedStyle(pill).height || "0") : 0;
        const active = node.getAttribute("aria-selected") === "true" || pillH >= 32 || window.location.pathname.includes(`/channels/${guildId}`);
        const unread = rawLabel.toLowerCase().includes("unread") || Boolean(wrapper?.querySelector('[class*="numberBadge"], [class*="iconBadge"]'));
        items.push({
          id: guildId,
          name,
          short: initialsOf(name),
          iconUrl: img?.src || null,
          color: colorForKey(guildId),
          unread,
          active,
          href: `/channels/${guildId}`
        });
      });
      if (items.length > 0) {
        this.serversCache = items;
        writeJsonStorage(STORAGE_SERVERS_CACHE, items);
        return items;
      }
      return this.serversCache;
    }
    scrapeActiveDmGroupMembers() {
      const match = window.location.pathname.match(/^\/channels\/@me\/(\d+)/);
      if (!match) return;
      const dmKey = `/channels/@me/${match[1]}`;
      const memberPane = document.querySelector('[aria-label="Members"]') || document.querySelector('[class*="members_"], [class*="membersWrap_"]');
      if (!memberPane) return;
      const names = [];
      const seen = /* @__PURE__ */ new Set();
      memberPane.querySelectorAll(
        '[class*="member_"] [class*="name_"], [class*="member_"] [class*="username_"], [role="listitem"] [class*="username"]'
      ).forEach((el) => {
        const text = el.textContent?.trim() || "";
        if (!text || seen.has(text)) return;
        seen.add(text);
        names.push(text);
      });
      if (names.length >= 2) {
        const sig = names.join("\n");
        if (this.lastGroupMembersSig.get(dmKey) !== sig) {
          this.lastGroupMembersSig.set(dmKey, sig);
          this.groupMembersCache[dmKey] = names;
          writeJsonMap(STORAGE_GROUP_MEMBERS_CACHE, this.groupMembersCache);
        }
      }
    }
    hasOngoingDmCallSignal(node, subtext) {
      if (/^(in a call|active call|ongoing call|ringing|in voice)$/i.test(subtext.trim())) {
        return true;
      }
      const rowAria = node.getAttribute("aria-label") || "";
      if (/\b(active call|ongoing call|in a call|join call|incoming call|ringing)\b/i.test(rowAria)) {
        return true;
      }
      const labelledEls = node.querySelectorAll("[aria-label]");
      for (const el of Array.from(labelledEls)) {
        if (el.closest('[class*="subText"], [class*="closeButton"]')) continue;
        const aria = el.getAttribute("aria-label") || "";
        if (/close/i.test(aria)) continue;
        if (/\b(active call|ongoing call|in a call|join call|incoming call|ringing|voice call)\b/i.test(aria)) {
          return true;
        }
      }
      const callBadge = node.querySelector(
        '[class*="callIcon" i], [class*="activeCall" i], [class*="ongoingCall" i], [class*="callBadge" i], [class*="voiceCall" i]'
      );
      if (callBadge && !callBadge.closest('[class*="subText"], [class*="avatar"], [class*="closeButton"]')) {
        return true;
      }
      const svgs = node.querySelectorAll("svg");
      for (const svg of Array.from(svgs)) {
        if (svg.closest('[class*="avatar"], [class*="subText"], [class*="closeButton"], [aria-label*="Close" i]')) {
          continue;
        }
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const style = window.getComputedStyle(svg);
        const colorStr = style.color || style.fill || "";
        const m = colorStr.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
        if (m) {
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          const a = m[4] !== void 0 ? Number(m[4]) : 1;
          if (a > 0 && g >= 120 && g > r + 35 && g > b + 20) {
            return true;
          }
        }
      }
      return false;
    }
    scrapeFriends(activeDmCall = null) {
      const friends = [];
      const seen = /* @__PURE__ */ new Set();
      const dmNodes = document.querySelectorAll(
        '[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]'
      );
      dmNodes.forEach((node) => {
        const anchor = node.tagName === "A" ? node : node.querySelector('a[href^="/channels/@me/"]');
        const href = anchor?.getAttribute("href") || "";
        const id = node.getAttribute("data-list-item-id") || href.split("/").pop() || "";
        if (!id || seen.has(id) || href === "/channels/@me") return;
        seen.add(id);
        const titleText = node.querySelector('[class*="name_"], [class*="overflow"]')?.textContent?.trim() || "";
        const rawLabel = node.getAttribute("aria-label") || anchor?.getAttribute("aria-label") || "";
        const cleanedAria = rawLabel.replace(/,\s*\d+\s*members?.*$/i, "").replace(/,\s*\d+\s*unread.*$/i, "").replace(/,\s*unread.*$/i, "").replace(/,\s*(direct message|group dm|online|offline|idle|do not disturb|dnd|muted).*$/i, "").trim();
        const name = titleText || cleanedAria;
        const lowerName = name.toLowerCase();
        if (!name || lowerName === "friends" || lowerName === "nitro" || lowerName === "shop" || lowerName === "quests" || lowerName === "quest") {
          return;
        }
        const img = node.querySelector(
          'img[src*="avatars"], img[src*="channel-icons"], img[class*="avatar"]'
        );
        const activityLeaf = node.querySelector('[class*="subText"] [class*="activityText"], [class*="subText"] [class*="text_"], [class*="subText"] strong');
        const rawSubtext = activityLeaf?.textContent?.trim() || node.querySelector('[class*="subText"]')?.textContent?.trim() || "";
        const subtext = deduplicateText(rawSubtext);
        const lower = `${rawLabel} ${subtext}`.toLowerCase();
        const memberMatch = `${subtext} ${rawLabel}`.match(/\b(\d+)\s*members?\b/i);
        const memberCount = memberMatch ? Number(memberMatch[1]) : null;
        const hasCommaNames = name.includes(",");
        const isGroup = Boolean(memberCount && memberCount >= 2) || hasCommaNames || lower.includes("group dm") || Boolean(img?.src?.includes("channel-icons"));
        const cacheKey = href || id;
        let groupMembers = this.groupMembersCache[cacheKey] || [];
        if (groupMembers.length === 0 && hasCommaNames) {
          groupMembers = name.split(",").map((part) => part.trim()).filter(Boolean);
        }
        let status = "online";
        if (lower.includes("playing ") || lower.includes("in voice")) status = "ingame";
        else if (lower.includes("idle")) status = "idle";
        else if (lower.includes("do not disturb") || lower.includes("dnd")) status = "dnd";
        else if (lower.includes("offline")) status = "offline";
        const unread = lower.includes("unread") || Boolean(node.querySelector('[class*="numberBadge"], [class*="unread"]'));
        const activityGame = extractActivityGame(subtext) || extractActivityGame(rawLabel);
        const nodeDmId = this.extractDmIdFromTarget(href || id);
        const matchesOpenDmCall = Boolean(
          activeDmCall && nodeDmId && activeDmCall.dmId === nodeDmId
        );
        const activeCall = matchesOpenDmCall || this.hasOngoingDmCallSignal(node, subtext);
        const callParticipants = matchesOpenDmCall ? activeDmCall?.participants : void 0;
        friends.push({
          id,
          name,
          initials: initialsOf(name),
          avatarUrl: img?.src || null,
          color: colorForKey(name),
          status,
          statusText: activeCall ? callParticipants && callParticipants.length > 0 ? `In Call \u2022 ${callParticipants.length} active` : "Ongoing Call" : isGroup ? memberCount ? `Group DM \u2022 ${memberCount} Members` : "Group DM" : subtext || (status === "offline" ? "Offline" : status === "idle" ? "Idle" : "Online"),
          activityGame,
          unread,
          href,
          isGroup,
          memberCount,
          groupMembers,
          activeCall,
          callParticipants
        });
      });
      if (friends.length > 0) {
        this.friendsCache = friends;
        writeJsonStorage(STORAGE_FRIENDS_CACHE, friends);
        return friends;
      }
      return this.friendsCache;
    }
    scrapeActiveServerTextChannels(activeServer) {
      if (!activeServer) return [];
      const results = [];
      const channelNodes = document.querySelectorAll(
        '[data-list-item-id^="channels___"]'
      );
      channelNodes.forEach((node) => {
        const listId = node.getAttribute("data-list-item-id") || "";
        const channelId = listId.replace("channels___", "");
        const label = node.getAttribute("aria-label") || "";
        const lowerLabel = label.toLowerCase();
        if (!channelId || listId.includes("upcoming-events") || lowerLabel.includes("(category)")) {
          return;
        }
        const isVoice = lowerLabel.includes("voice channel") || Boolean(node.querySelector('[data-icon="audio"], svg[class*="icon_"] path[d*="M11.383"]'));
        if (isVoice) return;
        const nameEl = node.querySelector('[class*="name_"], [class*="channelName"]');
        const cleanName = nameEl?.textContent?.trim() || label.replace(/,\s*(text channel|unread).*/i, "").trim() || "channel";
        results.push({
          id: channelId,
          guildId: activeServer.id,
          name: cleanName.replace(/^#/, ""),
          active: node.getAttribute("aria-selected") === "true" || window.location.pathname.endsWith(`/${channelId}`),
          unread: label.toLowerCase().includes("unread")
        });
      });
      return results.slice(0, 14);
    }
    scrapeActiveServerVoiceChannels(activeServer, connectedChannelId = "") {
      if (!activeServer) return [];
      const results = [];
      const channelNodes = document.querySelectorAll(
        '[data-list-item-id^="channels___"]'
      );
      channelNodes.forEach((node) => {
        const listId = node.getAttribute("data-list-item-id") || "";
        const channelId = listId.replace("channels___", "");
        const label = node.getAttribute("aria-label") || "";
        const lowerLabel = label.toLowerCase();
        if (!channelId || listId.includes("upcoming-events") || lowerLabel.includes("(category)")) {
          return;
        }
        const isVoice = lowerLabel.includes("voice channel") || Boolean(node.querySelector('[data-icon="audio"], svg[class*="icon_"] path[d*="M11.383"]'));
        if (!isVoice) return;
        const nameEl = node.querySelector('[class*="name_"], [class*="channelName"]');
        const cleanName = nameEl?.textContent?.trim() || label.replace(/,\s*voice channel.*/i, "").trim() || "Voice Room";
        const container = node.closest('[class*="containerDefault"], li') || node.parentElement;
        const members = [];
        const seenVcNames = /* @__PURE__ */ new Set();
        container?.querySelectorAll('[class*="voiceUser"]').forEach((u) => {
          if ((u.getAttribute("aria-label") || "").toLowerCase().includes("invite to voice")) {
            return;
          }
          const rawUName = u.getAttribute("data-dnd-name") || u.querySelector('[class*="username_"], [class*="name_"]')?.textContent?.trim() || "";
          const uName = deduplicateText(rawUName);
          const norm = uName.toLowerCase();
          if (!uName || norm.includes("invite to voice") || seenVcNames.has(norm)) return;
          seenVcNames.add(norm);
          const avatarImg = u.querySelector("img");
          const id = `user:${norm}`;
          members.push({
            id,
            name: uName,
            initials: initialsOf(uName),
            avatarUrl: avatarImg?.src || null,
            color: colorForKey(uName),
            muted: Boolean(u.querySelector('[aria-label*="Muted" i]')),
            localMuted: Boolean(this.mutedUsersCache[id]),
            deafened: Boolean(u.querySelector('[aria-label*="Deafened" i]')),
            isSpeaking: Boolean(u.querySelector('[class*="avatarSpeaking"]')),
            isStreaming: this.isVoiceParticipantStreaming(u, null),
            isSelf: false,
            volume: this.volumeCache[id] ?? 100
          });
        });
        const joined = node.getAttribute("aria-selected") === "true" || Boolean(container?.querySelector('[class*="modeConnected"], [class*="selected"]')) || connectedChannelId !== "" && channelId === connectedChannelId;
        results.push({
          id: channelId,
          guildId: activeServer.id,
          guildName: activeServer.name,
          guildShort: activeServer.short,
          guildColor: activeServer.color,
          name: cleanName,
          limit: 0,
          pinned: Boolean(this.pinnedIds[channelId]),
          joined,
          members
        });
      });
      return results;
    }
    aggregateVoiceChannels(activeGuildId, activeChannels, voiceState) {
      const merged = /* @__PURE__ */ new Map();
      const activeConnId = voiceState.connected ? voiceState.channelId : "";
      const normalizeVc = (vc) => {
        const isJoined = Boolean(
          voiceState.connected && (activeConnId && vc.id === activeConnId || !activeConnId && vc.joined)
        );
        const members = isJoined && voiceState.participants.length > 0 ? voiceState.participants : vc.members;
        return {
          ...vc,
          joined: isJoined,
          members,
          pinned: Boolean(this.pinnedIds[vc.id])
        };
      };
      for (const [guildId, list] of Object.entries(this.cachedVcs)) {
        if (guildId === activeGuildId) continue;
        for (const vc of list) {
          merged.set(vc.id, normalizeVc(vc));
        }
      }
      for (const vc of activeChannels) {
        merged.set(vc.id, normalizeVc(vc));
      }
      if (voiceState.connected && activeConnId && voiceState.guildId && !merged.has(activeConnId)) {
        const guild = this.serversCache.find((s) => s.id === voiceState.guildId);
        const guildName = guild?.name || voiceState.serverName || "Connected Server";
        merged.set(activeConnId, {
          id: activeConnId,
          guildId: voiceState.guildId || guild?.id || "",
          guildName,
          guildShort: guild?.short || initialsOf(guildName),
          guildColor: guild?.color || colorForKey(voiceState.guildId || guildName),
          name: voiceState.channelName || "Voice Channel",
          limit: 0,
          pinned: Boolean(this.pinnedIds[activeConnId]),
          joined: true,
          members: voiceState.participants
        });
      }
      return Array.from(merged.values()).sort((a, b) => {
        if (a.joined !== b.joined) return Number(b.joined) - Number(a.joined);
        const aOcc = a.members.length > 0 ? 1 : 0;
        const bOcc = b.members.length > 0 ? 1 : 0;
        if (aOcc !== bOcc) return bOcc - aOcc;
        if (a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
        return b.members.length - a.members.length;
      });
    }
    scrapeMessages() {
      const headerTitle = document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() || "general";
      const messages = [];
      const rows = Array.from(
        document.querySelectorAll('[id^="chat-messages-"], li[class*="messageListItem"]')
      ).slice(-24);
      let lastAuthor = "Member";
      let lastAvatar = null;
      rows.forEach((row, idx) => {
        const foundAuthor = Array.from(row.querySelectorAll('[class*="username_"]')).find(
          (el) => !el.closest('[class*="repliedMessage"]')
        )?.textContent?.trim() || "";
        const foundAvatar = Array.from(
          row.querySelectorAll('img[class*="avatar"], img[src*="avatars"]')
        ).find((el) => !el.closest('[class*="repliedMessage"]'))?.src || null;
        if (foundAuthor) {
          lastAuthor = foundAuthor;
          lastAvatar = foundAvatar;
        }
        const replyEl = row.querySelector('[class*="repliedMessage"]');
        const replyToAuthor = replyEl ? replyEl.querySelector('[class*="username_"], [class*="name_"]')?.textContent?.replace(/^@/, "").trim() || null : null;
        const replyToText = replyEl ? replyEl.querySelector(
          '[class*="repliedTextContent_"], [class*="repliedTextPreview_"], [class*="markup_"]'
        )?.textContent?.trim() || null : null;
        const time = row.querySelector("time")?.textContent?.trim() || "";
        const contentEl = row.querySelector('[id^="message-content-"]') || Array.from(row.querySelectorAll('[class*="markup_"]')).find(
          (el) => !el.closest('[class*="repliedMessage"]')
        );
        const text = contentEl?.textContent?.trim() || "";
        const imageUrls = [];
        const seenImages = /* @__PURE__ */ new Set();
        const imgNodes = row.querySelectorAll(
          'img[src*="attachments"], img[src*="media.discordapp"], [class*="imageWrapper"] img'
        );
        for (const img of Array.from(imgNodes)) {
          if (img.closest('[class*="repliedMessage"]')) continue;
          const src = (img.currentSrc || img.src || "").trim();
          if (!src || src.startsWith("data:image/gif") || src.includes("/avatars/") || src.includes("/emojis/") || seenImages.has(src)) {
            continue;
          }
          seenImages.add(src);
          imageUrls.push(src);
          if (imageUrls.length >= 3) break;
        }
        const reactions = [];
        const reactionNodes = row.querySelectorAll('[class*="reaction_"]');
        for (const r of Array.from(reactionNodes)) {
          const cls = typeof r.className === "string" ? r.className.toLowerCase() : "";
          const aria = r.getAttribute("aria-label") || "";
          if (cls.includes("reactionbtn") || /add reaction/i.test(aria)) continue;
          const emoji = r.querySelector("img")?.getAttribute("alt")?.trim() || r.querySelector('[class*="emoji"]')?.textContent?.trim() || "";
          const countRaw = r.querySelector('[class*="reactionCount_"]')?.textContent?.trim() || aria.match(/\b(\d+)\b/)?.[1] || "";
          const count = parseInt(countRaw, 10);
          if (!emoji || !Number.isFinite(count) || count <= 0) continue;
          const selfReacted = cls.includes("reactionme") || r.getAttribute("aria-pressed") === "true" || aria.toLowerCase().includes("you reacted") || Boolean(r.closest('[class*="reactionMe"]'));
          reactions.push({ emoji, count, selfReacted });
        }
        if (!text && imageUrls.length === 0) return;
        const resolvedAuthor = foundAuthor || lastAuthor;
        messages.push({
          id: row.id || `msg-${idx}`,
          author: resolvedAuthor,
          initials: initialsOf(resolvedAuthor),
          avatarUrl: foundAvatar || lastAvatar,
          color: colorForKey(resolvedAuthor),
          time,
          text,
          replyToAuthor,
          replyToText,
          ...imageUrls.length > 0 ? { imageUrls } : {},
          ...reactions.length > 0 ? { reactions } : {}
        });
      });
      return { channelName: headerTitle, messages };
    }
    // --------------------------------------------------------------------------
    // Programmatic Discord Actions
    // --------------------------------------------------------------------------
    joinVoiceChannel(channelId, guildId) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.joinVoiceChannel(channelId, guildId);
        this.refreshNow();
        return ok;
      }
      const schedulePostJoinRefreshes = () => {
        window.setTimeout(() => this.refreshNow(), 220);
        window.setTimeout(() => this.refreshNow(), 650);
        window.setTimeout(() => this.refreshNow(), 1300);
      };
      const direct = document.querySelector(
        `[data-list-item-id="channels___${CSS.escape(channelId)}"]`
      );
      if (direct) {
        direct.click();
        schedulePostJoinRefreshes();
        return true;
      }
      if (guildId) {
        const guildNode = this.findGuildElement(guildId);
        if (guildNode) {
          guildNode.click();
          window.setTimeout(() => {
            const retry = document.querySelector(
              `[data-list-item-id="channels___${CSS.escape(channelId)}"]`
            );
            retry?.click();
            schedulePostJoinRefreshes();
          }, 350);
          return true;
        }
      }
      return false;
    }
    findGuildElement(guildId) {
      return document.querySelector(
        `[data-list-item-id="guildsnav___${CSS.escape(guildId)}"]`
      ) || document.querySelector(`a[href*="/channels/${CSS.escape(guildId)}"]`) || document.querySelector(`img[src*="/icons/${CSS.escape(guildId)}/"]`)?.closest('[role="treeitem"], [data-dnd-name], [class*="blobContainer"], a') || null;
    }
    selectServer(guildId) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.selectServer(guildId);
        this.refreshNow();
        return ok;
      }
      const guildNode = this.findGuildElement(guildId);
      if (!guildNode) return false;
      guildNode.click();
      window.setTimeout(() => this.refreshNow(), 220);
      window.setTimeout(() => this.refreshNow(), 600);
      window.setTimeout(() => this.refreshNow(), 1150);
      return true;
    }
    selectTextChannel(channelId, guildId) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.selectTextChannel(channelId, guildId);
        this.refreshNow();
        return ok;
      }
      const direct = document.querySelector(
        `[data-list-item-id="channels___${CSS.escape(channelId)}"]`
      );
      if (direct) {
        direct.click();
        window.setTimeout(() => this.refreshNow(), 250);
        return true;
      }
      if (guildId) {
        this.selectServer(guildId);
        window.setTimeout(() => {
          document.querySelector(`[data-list-item-id="channels___${CSS.escape(channelId)}"]`)?.click();
          window.setTimeout(() => this.refreshNow(), 300);
        }, 350);
        return true;
      }
      return false;
    }
    openDiscordSettings() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        return window.__COUCHCORD_WEB_DISCORD__.openDiscordSettings();
      }
      const btn = document.querySelector('[aria-label="User Settings"]');
      if (!btn) return false;
      btn.click();
      return true;
    }
    ensureDmsLoaded(force = false) {
      if (window.__COUCHCORD_WEB_DISCORD__) return;
      const hasLiveDms = Boolean(
        document.querySelector('[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]')
      );
      if (hasLiveDms) return;
      if (!force && this.dmSyncAttempted) return;
      this.dmSyncAttempted = true;
      const homeBtn = document.querySelector('[data-list-item-id="guildsnav___home"]') || document.querySelector('a[href="/channels/@me"]');
      if (homeBtn) {
        homeBtn.click();
        window.setTimeout(() => this.refreshNow(), 320);
      }
    }
    extractDmIdFromTarget(friendIdOrHref) {
      const hrefMatch = friendIdOrHref.match(/\/channels\/@me\/(\d+)/);
      if (hrefMatch) return hrefMatch[1];
      const privateMatch = friendIdOrHref.match(/^private-channels-(\d+)$/);
      if (privateMatch) return privateMatch[1];
      return /^\d{15,22}$/.test(friendIdOrHref) ? friendIdOrHref : "";
    }
    isOnDmRoute(dmId) {
      if (!dmId) return window.location.pathname.startsWith("/channels/@me/");
      return window.location.pathname.endsWith(`/${dmId}`);
    }
    openDm(friendIdOrHref) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.openDm(friendIdOrHref);
        this.refreshNow();
        return ok;
      }
      const findTarget = () => document.querySelector(`[data-list-item-id="${CSS.escape(friendIdOrHref)}"]`) || document.querySelector(`a[href="${CSS.escape(friendIdOrHref)}"]`);
      const target = findTarget();
      if (target) {
        target.click();
        window.setTimeout(() => this.refreshNow(), 250);
        window.setTimeout(() => this.refreshNow(), 600);
        return true;
      }
      this.ensureDmsLoaded(true);
      window.setTimeout(() => {
        const retry = findTarget();
        retry?.click();
        window.setTimeout(() => this.refreshNow(), 300);
        window.setTimeout(() => this.refreshNow(), 650);
      }, 350);
      return true;
    }
    callFriend(friendIdOrHref) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.callFriend(friendIdOrHref);
        this.refreshNow();
        return ok;
      }
      if (this.callPollTimer !== null) {
        window.clearTimeout(this.callPollTimer);
        this.callPollTimer = null;
      }
      const dmId = this.extractDmIdFromTarget(friendIdOrHref);
      if (dmId && this.snapshot.inVoice && this.snapshot.connectedDmId === dmId) {
        return true;
      }
      const alreadyOnDm = Boolean(dmId && this.isOnDmRoute(dmId));
      if (!alreadyOnDm) {
        this.openDm(friendIdOrHref);
      }
      let attempts = 0;
      const maxAttempts = 16;
      const startedAt = Date.now();
      const tryTriggerCall = () => {
        attempts += 1;
        const onRoute = this.isOnDmRoute(dmId);
        const elapsed = Date.now() - startedAt;
        if (onRoute || elapsed >= 450) {
          const joinBtn = this.findJoinDmCallButton();
          if (joinBtn) {
            joinBtn.click();
            this.callPollTimer = null;
            window.setTimeout(() => this.refreshNow(), 180);
            window.setTimeout(() => this.refreshNow(), 550);
            window.setTimeout(() => this.refreshNow(), 1100);
            return;
          }
        }
        const settled = onRoute && (alreadyOnDm || elapsed >= 360) || elapsed >= 720;
        if (settled) {
          const startBtn = this.findStartDmCallButton();
          if (startBtn) {
            startBtn.click();
            this.callPollTimer = null;
            window.setTimeout(() => this.refreshNow(), 220);
            window.setTimeout(() => this.refreshNow(), 600);
            window.setTimeout(() => this.refreshNow(), 1100);
            return;
          }
        }
        if (attempts < maxAttempts) {
          this.callPollTimer = window.setTimeout(tryTriggerCall, 120);
        } else {
          this.callPollTimer = null;
        }
      };
      this.callPollTimer = window.setTimeout(tryTriggerCall, alreadyOnDm ? 20 : 280);
      return true;
    }
    inspectGroupMembers(friendIdOrHref) {
      const opened = this.openDm(friendIdOrHref);
      if (!opened) return false;
      window.setTimeout(() => {
        const showBtn = document.querySelector('[aria-label="Show Member List"]');
        showBtn?.click();
        window.setTimeout(() => {
          this.scrapeActiveDmGroupMembers();
          this.refreshNow();
        }, 280);
      }, 300);
      return true;
    }
    toggleSelfMute() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.toggleSelfMute();
        this.refreshNow();
        return ok;
      }
      const btn = document.querySelector('[aria-label="Mute"], [aria-label="Unmute"]');
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 120);
      return true;
    }
    toggleSelfDeafen() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.toggleSelfDeafen();
        this.refreshNow();
        return ok;
      }
      const btn = document.querySelector('[aria-label="Deafen"], [aria-label="Undeafen"]');
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 120);
      return true;
    }
    findCallEndButton(preferCancel) {
      const stage = document.querySelector('[class*="callContainer"], [class*="voiceCallWrapper"]');
      if (stage) {
        const cancelInStage = this.findCancelCallButton(stage) || stage.querySelector(
          '[aria-label*="Cancel" i], button[aria-label*="Leave Call" i], [role="button"][aria-label*="Leave Call" i]'
        );
        if (preferCancel && cancelInStage) return cancelInStage;
        const leaveInStage = stage.querySelector(
          '[aria-label="Leave Call"], [aria-label="Disconnect"], button[aria-label*="Leave Call" i], button[aria-label*="Disconnect" i]'
        );
        if (!preferCancel && (cancelInStage || leaveInStage)) {
          return leaveInStage || cancelInStage;
        }
        if (cancelInStage) return cancelInStage;
      }
      return document.querySelector(
        '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
      );
    }
    cancelOutgoingCall() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.cancelOutgoingCall();
        this.refreshNow();
        return ok;
      }
      const btn = this.findCallEndButton(true);
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 150);
      window.setTimeout(() => this.refreshNow(), 450);
      return true;
    }
    disconnectVoice() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.disconnectVoice();
        this.refreshNow();
        return ok;
      }
      const btn = this.findCallEndButton(false);
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 150);
      window.setTimeout(() => this.refreshNow(), 450);
      return true;
    }
    findFriendsTab(tab) {
      const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
      for (const el of tabs) {
        const text = (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (!text) continue;
        if (tab === "online" && (text === "online" || /^online\s*\d+$/.test(text))) return el;
        if (tab === "all" && (text === "all" || /^all\s*\d+$/.test(text))) return el;
        if (tab === "pending" && (text === "pending" || /^pending\s*\d+$/.test(text))) return el;
        if (tab === "add" && (text === "add friend" || text.includes("add friend"))) return el;
      }
      return null;
    }
    getActiveFriendsTabFromDom() {
      const selected = Array.from(
        document.querySelectorAll('[role="tab"][aria-selected="true"]')
      );
      for (const el of selected) {
        const text = (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().toLowerCase();
        if (text === "online" || /^online\s*\d+$/.test(text)) return "online";
        if (text === "all" || /^all\s*\d+$/.test(text)) return "all";
        if (text === "pending" || /^pending\s*\d+$/.test(text)) return "pending";
      }
      return null;
    }
    navigateToFriendsView() {
      if (this.findFriendsTab("online") || this.findFriendsTab("all") || this.findFriendsTab("pending")) {
        return true;
      }
      const friendsNav = document.querySelector('[data-list-item-id="guildsnav___online-friends"]') || document.querySelector('a[href="/channels/@me"]') || document.querySelector('[data-list-item-id="guildsnav___home"]');
      if (friendsNav) {
        friendsNav.click();
        return true;
      }
      return false;
    }
    extractDirectoryRowIdentity(row) {
      const rawListId = row.getAttribute("data-list-item-id") || "";
      const strippedId = rawListId.replace(/^people-list-/i, "").trim();
      const discEl = row.querySelector(
        '[class*="discriminator_"], [class*="usernameTag_"], [class*="handle_"]'
      );
      const username = discEl?.textContent?.replace(/^@/, "").trim() || "";
      const nameEl = row.querySelector(
        '[class*="username_"], [class*="displayName_"], [class*="name_"]'
      );
      let rawName = "";
      if (nameEl) {
        if (discEl && nameEl.contains(discEl) && discEl.textContent) {
          rawName = (nameEl.textContent || "").replace(discEl.textContent, "").trim();
        } else {
          rawName = (nameEl.textContent || "").trim();
        }
      }
      if (!rawName) {
        rawName = row.getAttribute("data-dnd-name") || row.querySelector("img")?.getAttribute("alt")?.trim() || row.getAttribute("aria-label")?.split(",")[0]?.trim() || "";
      }
      const name = deduplicateText(rawName) || username;
      const id = strippedId || (username ? `user:${username.toLowerCase()}` : `user:${name.toLowerCase()}`);
      return { id, rawListId, name, username };
    }
    scrapeFriendsDirectoryRows(tab) {
      const rawRows = Array.from(
        document.querySelectorAll('[class*="peopleListItem_"], [data-list-item-id^="people-list-"]')
      );
      const rows = rawRows.filter((el, idx) => {
        if (rawRows.indexOf(el) !== idx) return false;
        const parentRow = el.parentElement?.closest(
          '[class*="peopleListItem_"], [data-list-item-id^="people-list-"]'
        );
        return !parentRow;
      });
      const entries = [];
      const seen = /* @__PURE__ */ new Set();
      for (const row of rows) {
        const { id, name, username } = this.extractDirectoryRowIdentity(row);
        if (!name) continue;
        const dedupeKey = `${id}:${name.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        const img = row.querySelector('img[src*="avatars"], img[class*="avatar"], img');
        const subtextRaw = row.querySelector('[class*="subtext_"], [class*="subText_"], [class*="text_"]')?.textContent?.trim() || "";
        const subtext = deduplicateText(subtextRaw);
        const ariaParts = [
          row.getAttribute("aria-label") || "",
          ...Array.from(row.querySelectorAll("[aria-label]")).map(
            (el) => el.getAttribute("aria-label") || ""
          )
        ].join(" ");
        const activityGame = extractActivityGame(subtext) || extractActivityGame(ariaParts);
        const lower = `${subtext} ${ariaParts}`.toLowerCase();
        let status = tab === "online" ? "online" : "offline";
        if (activityGame || lower.includes("playing ") || lower.includes("in voice")) {
          status = "ingame";
        } else if (lower.includes("do not disturb") || lower.includes("dnd")) {
          status = "dnd";
        } else if (lower.includes("idle")) {
          status = "idle";
        } else if (lower.includes("offline")) {
          status = "offline";
        } else if (lower.includes("online")) {
          status = "online";
        }
        const hasAcceptBtn = Boolean(
          row.querySelector('button[aria-label*="Accept" i], [role="button"][aria-label*="Accept" i]')
        );
        const hasCancelBtn = Boolean(
          row.querySelector('button[aria-label*="Cancel" i], [role="button"][aria-label*="Cancel" i]')
        );
        let relation;
        if (tab === "pending" || lower.includes("friend request") || hasAcceptBtn) {
          if (lower.includes("incoming") || hasAcceptBtn) {
            relation = "pending_in";
          } else if (lower.includes("outgoing") || hasCancelBtn) {
            relation = "pending_out";
          } else {
            relation = "pending_in";
          }
        } else if (tab === "online") {
          relation = "online";
        } else {
          relation = status === "offline" ? "all" : "online";
        }
        const statusText = subtext || (relation === "pending_in" ? "Incoming Friend Request" : relation === "pending_out" ? "Outgoing Friend Request" : status === "offline" ? "Offline" : status === "idle" ? "Idle" : status === "dnd" ? "Do Not Disturb" : "Online");
        entries.push({
          id,
          name,
          ...username ? { username } : {},
          initials: initialsOf(name),
          avatarUrl: img?.src || null,
          color: colorForKey(name),
          status,
          statusText,
          activityGame,
          relation
        });
      }
      return entries;
    }
    mergeFriendsDirectoryCache(tab, scraped) {
      const keyOf = (e) => `${e.id.toLowerCase()}|${e.name.toLowerCase()}`;
      const existing = this.friendsDirectoryCache;
      let next;
      if (tab === "pending") {
        const nonPending = existing.filter(
          (e) => e.relation !== "pending_in" && e.relation !== "pending_out"
        );
        next = [...nonPending, ...scraped];
      } else if (tab === "online") {
        const scrapedKeys = new Set(scraped.map(keyOf));
        const preserved = existing.filter(
          (e) => e.relation !== "online" && !scrapedKeys.has(keyOf(e))
        );
        next = [...scraped, ...preserved];
      } else {
        const pendingOnly = existing.filter(
          (e) => e.relation === "pending_in" || e.relation === "pending_out"
        );
        next = [...scraped, ...pendingOnly];
      }
      this.friendsDirectoryCache = next;
      writeJsonStorage(STORAGE_FRIENDS_DIR_CACHE, next);
      return next;
    }
    scrapeFriendsDirectoryPassive() {
      const activeTab = this.getActiveFriendsTabFromDom();
      if (!activeTab) return this.friendsDirectoryCache;
      const rows = this.scrapeFriendsDirectoryRows(activeTab);
      return this.mergeFriendsDirectoryCache(activeTab, rows);
    }
    syncFriendsDirectory(tab) {
      this.activeFriendsFilter = tab;
      if (window.__COUCHCORD_WEB_DISCORD__) {
        window.__COUCHCORD_WEB_DISCORD__.setActiveFriendsFilter(tab);
        this.refreshNow();
        return;
      }
      if (this.friendsSyncTimer !== null) {
        window.clearTimeout(this.friendsSyncTimer);
        this.friendsSyncTimer = null;
      }
      this.navigateToFriendsView();
      let attempts = 0;
      let tabClicked = false;
      const trySync = () => {
        attempts += 1;
        const tabEl = this.findFriendsTab(tab);
        if (!tabEl) {
          if (attempts === 2) {
            document.querySelector('a[href="/channels/@me"]')?.click();
          }
          if (attempts < 15) {
            this.friendsSyncTimer = window.setTimeout(trySync, 120);
          } else {
            this.friendsSyncTimer = null;
            this.refreshNow();
          }
          return;
        }
        const isSelected = tabEl.getAttribute("aria-selected") === "true";
        if (!isSelected && !tabClicked) {
          tabEl.click();
          tabClicked = true;
          this.friendsSyncTimer = window.setTimeout(trySync, 140);
          return;
        }
        if (!isSelected && attempts < 10) {
          tabEl.click();
          this.friendsSyncTimer = window.setTimeout(trySync, 120);
          return;
        }
        const rows = this.scrapeFriendsDirectoryRows(tab);
        if (rows.length === 0 && attempts < 5) {
          this.friendsSyncTimer = window.setTimeout(trySync, 120);
          return;
        }
        this.mergeFriendsDirectoryCache(tab, rows);
        this.friendsSyncTimer = null;
        this.refreshNow();
      };
      this.friendsSyncTimer = window.setTimeout(trySync, 40);
    }
    resolveDirectoryCandidates(idOrName) {
      const needle = idOrName.trim().toLowerCase();
      const candidates = /* @__PURE__ */ new Set([needle, needle.replace(/^people-list-/, "")]);
      const dirMatch = this.friendsDirectoryCache.find(
        (e) => e.id.toLowerCase() === needle || e.name.toLowerCase() === needle || e.username && e.username.toLowerCase() === needle
      );
      if (dirMatch) {
        candidates.add(dirMatch.id.toLowerCase());
        candidates.add(dirMatch.name.toLowerCase());
        if (dirMatch.username) candidates.add(dirMatch.username.toLowerCase());
      }
      return candidates;
    }
    findDirectoryRow(idOrName) {
      const candidates = this.resolveDirectoryCandidates(idOrName);
      const rows = Array.from(
        document.querySelectorAll('[class*="peopleListItem_"], [data-list-item-id^="people-list-"]')
      );
      for (const row of rows) {
        const { id, rawListId, name, username } = this.extractDirectoryRowIdentity(row);
        if (candidates.has(id.toLowerCase()) || rawListId && candidates.has(rawListId.toLowerCase()) || name && candidates.has(name.toLowerCase()) || username && candidates.has(username.toLowerCase())) {
          return row;
        }
      }
      return null;
    }
    findMatchingRecentFriend(idOrName) {
      const candidates = this.resolveDirectoryCandidates(idOrName);
      return this.friendsCache.find(
        (f) => !f.isGroup && (candidates.has(f.id.toLowerCase()) || candidates.has(this.extractDmIdFromTarget(f.href || f.id).toLowerCase()) || candidates.has(f.name.toLowerCase()))
      );
    }
    messageDirectoryFriend(idOrName) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.messageDirectoryFriend(idOrName);
        this.refreshNow();
        return ok;
      }
      const clickRowMessage = (row) => {
        const msgBtn = row.querySelector(
          'button[aria-label*="Message" i], [role="button"][aria-label*="Message" i], [aria-label="Message"]'
        ) || row;
        msgBtn.click();
        window.setTimeout(() => this.refreshNow(), 250);
        window.setTimeout(() => this.refreshNow(), 600);
        return true;
      };
      const liveRow = this.findDirectoryRow(idOrName);
      if (liveRow) {
        return clickRowMessage(liveRow);
      }
      const recentMatch = this.findMatchingRecentFriend(idOrName);
      if (recentMatch) {
        return this.openDm(recentMatch.href || recentMatch.id);
      }
      const dirEntry = this.friendsDirectoryCache.find(
        (e) => this.resolveDirectoryCandidates(idOrName).has(e.id.toLowerCase()) || this.resolveDirectoryCandidates(idOrName).has(e.name.toLowerCase())
      );
      if (!dirEntry) return false;
      this.syncFriendsDirectory(dirEntry.relation === "online" ? "online" : "all");
      let attempts = 0;
      const pollRow = () => {
        attempts += 1;
        const row = this.findDirectoryRow(idOrName);
        if (row) {
          clickRowMessage(row);
          return;
        }
        if (attempts < 14) {
          window.setTimeout(pollRow, 130);
        }
      };
      window.setTimeout(pollRow, 180);
      return true;
    }
    callDirectoryFriend(idOrName) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.callDirectoryFriend(idOrName);
        this.refreshNow();
        return ok;
      }
      if (this.directoryCallTimer !== null) {
        window.clearTimeout(this.directoryCallTimer);
        this.directoryCallTimer = null;
      }
      const recentMatch = this.findMatchingRecentFriend(idOrName);
      if (recentMatch) {
        return this.callFriend(recentMatch.href || recentMatch.id);
      }
      const startPath = window.location.pathname;
      const hadLiveRow = Boolean(this.findDirectoryRow(idOrName));
      const opened = this.messageDirectoryFriend(idOrName);
      if (!opened) return false;
      let leftStartPath = hadLiveRow || !/^\/channels\/@me\/\d+/.test(startPath);
      let attempts = 0;
      const waitForDmRoute = () => {
        attempts += 1;
        const curPath = window.location.pathname;
        if (curPath !== startPath) {
          leftStartPath = true;
        }
        const dmMatch = curPath.match(/^\/channels\/@me\/(\d+)/);
        if (leftStartPath && dmMatch) {
          this.directoryCallTimer = null;
          this.callFriend(dmMatch[1]);
          return;
        }
        if (attempts < 28) {
          this.directoryCallTimer = window.setTimeout(waitForDmRoute, 130);
        } else {
          this.directoryCallTimer = null;
        }
      };
      this.directoryCallTimer = window.setTimeout(waitForDmRoute, 160);
      return true;
    }
    respondFriendRequest(idOrName, accept) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.respondFriendRequest(idOrName, accept);
        this.refreshNow();
        return ok;
      }
      const clickAction = (row) => {
        const btns = Array.from(row.querySelectorAll('button, [role="button"]'));
        const targetBtn = btns.find((btn) => {
          const label = `${btn.getAttribute("aria-label") || ""} ${btn.textContent || ""}`.replace(/\s+/g, " ").trim().toLowerCase();
          if (accept) return /\baccept\b/.test(label);
          return /\b(ignore|cancel|decline)\b/.test(label);
        });
        if (!targetBtn) return false;
        targetBtn.click();
        const candidates2 = this.resolveDirectoryCandidates(idOrName);
        this.friendsDirectoryCache = this.friendsDirectoryCache.filter(
          (e) => !((e.relation === "pending_in" || e.relation === "pending_out") && (candidates2.has(e.id.toLowerCase()) || candidates2.has(e.name.toLowerCase()) || e.username && candidates2.has(e.username.toLowerCase())))
        );
        writeJsonStorage(STORAGE_FRIENDS_DIR_CACHE, this.friendsDirectoryCache);
        window.setTimeout(() => this.refreshNow(), 200);
        window.setTimeout(() => this.refreshNow(), 600);
        return true;
      };
      const liveRow = this.findDirectoryRow(idOrName);
      if (liveRow && clickAction(liveRow)) {
        return true;
      }
      const candidates = this.resolveDirectoryCandidates(idOrName);
      const hasPendingEntry = this.friendsDirectoryCache.some(
        (e) => (e.relation === "pending_in" || e.relation === "pending_out") && (candidates.has(e.id.toLowerCase()) || candidates.has(e.name.toLowerCase()) || e.username && candidates.has(e.username.toLowerCase()))
      );
      if (!hasPendingEntry) return false;
      this.syncFriendsDirectory("pending");
      let attempts = 0;
      const pollPending = () => {
        attempts += 1;
        const row = this.findDirectoryRow(idOrName);
        if (row && clickAction(row)) return;
        if (attempts < 14) {
          window.setTimeout(pollPending, 130);
        }
      };
      window.setTimeout(pollPending, 180);
      return true;
    }
    sendFriendRequest(username) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.sendFriendRequest(username);
        this.refreshNow();
        return ok;
      }
      const cleanUsername = username.trim();
      if (!cleanUsername) return false;
      if (this.friendRequestTimer !== null) {
        window.clearTimeout(this.friendRequestTimer);
        this.friendRequestTimer = null;
      }
      this.navigateToFriendsView();
      let attempts = 0;
      const trySubmit = () => {
        attempts += 1;
        const addTab = this.findFriendsTab("add");
        if (!addTab) {
          if (attempts === 2) {
            document.querySelector('a[href="/channels/@me"]')?.click();
          }
          if (attempts < 15) {
            this.friendRequestTimer = window.setTimeout(trySubmit, 120);
          } else {
            this.friendRequestTimer = null;
          }
          return;
        }
        if (addTab.getAttribute("aria-selected") !== "true") {
          addTab.click();
        }
        const input = document.querySelector(
          '[name="add-friend"], input[placeholder*="username" i]'
        );
        if (!input) {
          if (attempts < 15) {
            this.friendRequestTimer = window.setTimeout(trySubmit, 120);
          } else {
            this.friendRequestTimer = null;
          }
          return;
        }
        input.focus();
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        if (setter) {
          setter.call(input, cleanUsername);
        } else {
          input.value = cleanUsername;
        }
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        this.friendRequestTimer = window.setTimeout(() => {
          this.friendRequestTimer = null;
          const container = input.closest("form") || input.parentElement?.parentElement || document;
          const buttons = Array.from(container.querySelectorAll('button, [role="button"]'));
          const submitBtn = buttons.find(
            (b) => /send friend request/i.test(`${b.textContent || ""} ${b.getAttribute("aria-label") || ""}`)
          ) || container.querySelector('button[type="submit"]');
          if (submitBtn && !submitBtn.disabled && submitBtn.getAttribute("aria-disabled") !== "true") {
            submitBtn.click();
          }
          window.setTimeout(() => this.refreshNow(), 300);
          window.setTimeout(() => this.refreshNow(), 750);
        }, 60);
      };
      this.friendRequestTimer = window.setTimeout(trySubmit, 20);
      return true;
    }
    togglePinChannel(channelId) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        window.__COUCHCORD_WEB_DISCORD__.togglePinChannel(channelId);
        this.refreshNow();
        return;
      }
      this.pinnedIds[channelId] = !this.pinnedIds[channelId];
      writeJsonMap(STORAGE_PINNED_VC, this.pinnedIds);
      this.refreshNow();
    }
    findParticipantNode(userId) {
      const targetName = userId.replace(/^user:/, "").toLowerCase();
      const targetBase = targetName.replace(/_+$/, "");
      const selfLower = this.snapshot.selfName.toLowerCase();
      const nodes = document.querySelectorAll(
        '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="voiceUser"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callAvatarWrapper"]'
      );
      const extractRaw = (node) => {
        const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]') || node;
        const focusAria = node.querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')?.getAttribute("aria-label")?.trim() || "";
        const aria = (node.getAttribute("aria-label") || focusAria || tile.getAttribute("aria-label") || "").replace(/,\s*(speaking|muted|deafened|ringing|video|camera|streaming).*$/i, "").split(",")[0].trim();
        const raw = node.getAttribute("data-dnd-name") || tile.getAttribute("data-dnd-name") || node.querySelector('[class*="username_"], [class*="name_"], [class*="overlayTitle"]')?.textContent?.trim() || tile.querySelector('[class*="username_"], [class*="name_"], [class*="overlayTitle"]')?.textContent?.trim() || aria || node.querySelector("img")?.getAttribute("alt")?.trim() || "";
        return deduplicateText(raw).toLowerCase();
      };
      const remoteDmNodes = [];
      for (const node of Array.from(nodes)) {
        const clean = extractRaw(node);
        if (!clean) continue;
        if (clean === targetName || targetBase && clean.replace(/_+$/, "") === targetBase) {
          return node;
        }
        if (node.closest('[class*="voiceCallWrapper"]') && clean !== selfLower) {
          remoteDmNodes.push(node);
        }
      }
      if (remoteDmNodes.length === 1 && targetName !== "self" && targetName !== selfLower) {
        return remoteDmNodes[0];
      }
      return null;
    }
    /** Shared pointer/mouse slider driver for Discord context menus (user volume, own mic/output volume). */
    applyDiscordSliderPercent(menu, groupSelectors, rangeSelectors, targetPct) {
      const prevVis = menu.style.visibility;
      const prevPtr = menu.style.pointerEvents;
      const prevOp = menu.style.opacity;
      menu.style.visibility = "visible";
      menu.style.pointerEvents = "auto";
      menu.style.opacity = "0";
      const queryFirst = (selectors) => {
        for (const sel of selectors) {
          const match = menu.querySelector(sel);
          if (match) return match;
        }
        return null;
      };
      const track = queryFirst(groupSelectors) || menu.querySelector('[class*="bar_"]') || menu.querySelector('[role="slider"]');
      const rangeEl = queryFirst(rangeSelectors);
      const maxVal = Number(rangeEl?.getAttribute("aria-valuemax") || rangeEl?.max || "100") || 100;
      const targetVol = Math.max(0, Math.min(maxVal, targetPct));
      if (rangeEl && rangeEl.tagName === "INPUT") {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        if (setter) {
          setter.call(rangeEl, String(targetVol));
          rangeEl.dispatchEvent(new Event("input", { bubbles: true }));
          rangeEl.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      const sliderTarget = track || rangeEl;
      if (!sliderTarget) {
        menu.style.visibility = prevVis;
        menu.style.pointerEvents = prevPtr;
        menu.style.opacity = prevOp;
        return false;
      }
      const sRect = sliderTarget.getBoundingClientRect();
      if (sRect.width > 0) {
        const ratio = Math.max(0, Math.min(1, targetVol / maxVal));
        const clickX = sRect.left + sRect.width * ratio;
        const clickY = sRect.top + sRect.height / 2;
        for (const [evType, buttons] of [
          ["pointerdown", 1],
          ["mousedown", 1],
          ["pointermove", 1],
          ["mousemove", 1],
          ["pointerup", 0],
          ["mouseup", 0],
          ["click", 0]
        ]) {
          const Ctor = evType.startsWith("pointer") ? PointerEvent : MouseEvent;
          sliderTarget.dispatchEvent(
            new Ctor(evType, {
              bubbles: true,
              cancelable: true,
              view: window,
              button: 0,
              buttons,
              clientX: clickX,
              clientY: clickY
            })
          );
        }
      }
      menu.style.visibility = prevVis;
      menu.style.pointerEvents = prevPtr;
      menu.style.opacity = prevOp;
      return true;
    }
    saveSelfAudioCache() {
      writeJsonMap(STORAGE_SELF_AUDIO_CACHE, this.selfAudioCache);
    }
    /** Sets Discord's own microphone input [0..100] or output [0..200] volume via #audio-device-context. */
    setDiscordOwnVolume(kind, percent) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const val = window.__COUCHCORD_WEB_DISCORD__.setDiscordOwnVolume(kind, percent);
        this.refreshNow();
        return val;
      }
      const maxAllowed = kind === "input" ? 100 : 200;
      const clamped = Math.max(0, Math.min(maxAllowed, Math.round(percent)));
      if (kind === "input") {
        this.selfAudioCache.inputVol = clamped;
      } else {
        this.selfAudioCache.outputVol = clamped;
      }
      this.saveSelfAudioCache();
      this.refreshNow();
      if (this.ownVolTimer !== null) {
        window.clearTimeout(this.ownVolTimer);
      }
      this.ownVolTimer = window.setTimeout(() => {
        this.ownVolTimer = null;
        const ariaBtn = kind === "input" ? "Input Options" : "Output Options";
        const altBtn = kind === "input" ? "Microphone Options" : "Audio Options";
        const trigger = document.querySelector(
          `[aria-label="User area"] [aria-label="${ariaBtn}"], [aria-label="User area"] [aria-label*="${ariaBtn}" i], [aria-label="User area"] [aria-label*="${altBtn}" i]`
        ) || document.querySelector(
          `[aria-label="${ariaBtn}"], [aria-label*="${ariaBtn}" i], [aria-label*="${altBtn}" i]`
        );
        if (!trigger) return;
        const appMount = document.getElementById("app-mount");
        const wasInert = Boolean(appMount?.inert);
        if (appMount && wasInert) appMount.inert = false;
        trigger.click();
        window.setTimeout(() => {
          const menu = document.querySelector('#audio-device-context[role="menu"]') || document.querySelector('[role="menu"]');
          if (menu) {
            const volLabel = kind === "input" ? "Input Volume" : "Output Volume";
            this.applyDiscordSliderPercent(
              menu,
              [
                `[role="group"][aria-label*="${volLabel}" i] [class*="slider_"]`,
                `[role="group"][aria-label*="${volLabel}" i] [role="slider"]`,
                `[role="group"][aria-label*="${volLabel}" i]`
              ],
              [
                `input[aria-label*="${volLabel}" i]`,
                `[role="slider"][aria-label*="${volLabel}" i]`,
                'input[type="range"]'
              ],
              clamped
            );
          }
          window.setTimeout(() => {
            const esc2 = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true });
            menu?.dispatchEvent(esc2);
            document.dispatchEvent(esc2);
            if (appMount && wasInert) appMount.inert = true;
          }, 120);
        }, 220);
      }, 160);
      return clamped;
    }
    /** Toggles Krisp / Noise Suppression via Discord's Input Options menu. */
    toggleNoiseSuppression() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.toggleNoiseSuppression();
        this.refreshNow();
        return ok;
      }
      const trigger = document.querySelector(
        '[aria-label="User area"] [aria-label="Input Options"], [aria-label="User area"] [aria-label*="Input Options" i], [aria-label="User area"] [aria-label*="Microphone Options" i]'
      ) || document.querySelector('[aria-label="Input Options"], [aria-label*="Input Options" i]');
      if (!trigger) return false;
      const appMount = document.getElementById("app-mount");
      const wasInert = Boolean(appMount?.inert);
      if (appMount && wasInert) appMount.inert = false;
      trigger.click();
      window.setTimeout(() => {
        const menu = document.querySelector('#audio-device-context[role="menu"]') || document.querySelector('[role="menu"]');
        if (menu) {
          const items = Array.from(menu.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]'));
          const krisp = items.find((el) => {
            const txt = `${el.getAttribute("aria-label") || ""} ${el.textContent || ""}`.toLowerCase();
            return txt.includes("krisp") || txt.includes("noise suppression");
          });
          if (krisp) {
            const wasChecked = krisp.getAttribute("aria-checked") === "true";
            krisp.click();
            this.selfAudioCache.noiseSuppression = !wasChecked;
            this.saveSelfAudioCache();
            this.refreshNow();
          }
        }
        window.setTimeout(() => {
          const esc2 = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true });
          menu?.dispatchEvent(esc2);
          document.dispatchEvent(esc2);
          if (appMount && wasInert) appMount.inert = true;
        }, 110);
      }, 220);
      return true;
    }
    /** Switches Discord online status via User area status picker. */
    setSelfPresence(status) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.setSelfPresence(status);
        this.refreshNow();
        return ok;
      }
      this.selfAudioCache.status = status;
      this.saveSelfAudioCache();
      this.refreshNow();
      const profileBtn = document.querySelector('[aria-label="User area"] [aria-label*="Manage profile and status" i]') || document.querySelector('[aria-label="User area"] [class*="avatarWrapper"]');
      if (!profileBtn) return false;
      profileBtn.click();
      const keywords = {
        online: ["status-picker-online", "online"],
        idle: ["status-picker-idle", "idle"],
        dnd: ["status-picker-dnd", "do not disturb"],
        invisible: ["status-picker-invisible", "invisible"]
      };
      window.setTimeout(() => {
        const items = Array.from(
          document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menuitemradio"], [id^="status-picker-"]')
        );
        const match = items.find((el) => {
          const id = (el.id || "").toLowerCase();
          const txt = (el.textContent || "").trim().toLowerCase();
          return keywords[status].some((kw) => id.includes(kw) || txt.startsWith(kw));
        });
        match?.click();
        window.setTimeout(() => {
          document.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })
          );
          this.refreshNow();
        }, 120);
      }, 220);
      return true;
    }
    openUserContextAndAct(target, _userId, opts) {
      const appMount = document.getElementById("app-mount");
      const wasInert = Boolean(appMount?.inert);
      if (appMount && wasInert) appMount.inert = false;
      const clickEl = target.querySelector('img[class*="voiceAvatar"], [class*="wrapper_"], img') || target;
      const rawRect = clickEl.getBoundingClientRect();
      const rect = rawRect.width > 0 && rawRect.height > 0 ? rawRect : target.getBoundingClientRect();
      clickEl.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          view: window,
          button: 2,
          buttons: 2,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2
        })
      );
      window.setTimeout(() => {
        const menu = document.querySelector('[role="menu"]');
        if (menu) {
          if (typeof opts.volume === "number") {
            this.applyDiscordSliderPercent(
              menu,
              [
                '#user-context-user-volume [class*="slider_"]',
                '#user-context-user-volume [role="slider"]',
                '#user-context-user-volume [role="group"]',
                '[role="slider"]'
              ],
              ['#user-context-user-volume input[type="range"]', '[role="slider"]'],
              opts.volume
            );
          }
          if (typeof opts.mute === "boolean") {
            const items = Array.from(menu.querySelectorAll('[role="menuitemcheckbox"]'));
            const muteItem = menu.querySelector('#user-context-mute[role="menuitemcheckbox"]') || items.find((el) => {
              const t = (el.textContent || "").trim().toLowerCase();
              return t === "mute" || t.includes("mute") && !t.includes("soundboard");
            });
            if (muteItem) {
              const checked = muteItem.getAttribute("aria-checked") === "true";
              if (checked !== opts.mute) {
                muteItem.click();
              }
            }
          }
        }
        window.setTimeout(() => {
          const esc2 = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true });
          menu?.dispatchEvent(esc2);
          document.dispatchEvent(esc2);
          if (appMount && wasInert) appMount.inert = true;
        }, 110);
      }, 220);
    }
    dispatchDiscordUserAction(userId, opts) {
      const target = this.findParticipantNode(userId);
      if (target) {
        this.openUserContextAndAct(target, userId, opts);
        return;
      }
      const dmRtcLink = document.querySelector(
        '[class*="rtcConnectionStatus"] a[href*="/channels/@me/"], [class*="connection_"] a[href*="/channels/@me/"]'
      );
      if (dmRtcLink) {
        dmRtcLink.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        window.setTimeout(() => {
          const mounted = this.findParticipantNode(userId);
          if (mounted) {
            this.openUserContextAndAct(mounted, userId, opts);
          }
        }, 360);
      }
    }
    setUserVolume(userId, percent) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const val = window.__COUCHCORD_WEB_DISCORD__.setUserVolume(userId, percent);
        this.refreshNow();
        return val;
      }
      const clamped = Math.max(0, Math.min(200, Math.round(percent)));
      this.volumeCache[userId] = clamped;
      writeJsonMap(STORAGE_VOLUME_CACHE, this.volumeCache);
      this.refreshNow();
      const prevTimer = this.userVolTimers.get(userId);
      if (prevTimer !== void 0) {
        window.clearTimeout(prevTimer);
      }
      const timer = window.setTimeout(() => {
        this.userVolTimers.delete(userId);
        this.dispatchDiscordUserAction(userId, { volume: clamped });
      }, 180);
      this.userVolTimers.set(userId, timer);
      return clamped;
    }
    toggleUserLocalMute(userId) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.toggleUserLocalMute(userId);
        this.refreshNow();
        return ok;
      }
      const next = !this.mutedUsersCache[userId];
      this.mutedUsersCache[userId] = next;
      writeJsonMap(STORAGE_MUTED_CACHE, this.mutedUsersCache);
      this.dispatchDiscordUserAction(userId, { mute: next });
      this.refreshNow();
      return next;
    }
    findActiveTextbox() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        return window.__COUCHCORD_WEB_DISCORD__.findActiveTextbox();
      }
      return document.querySelector('[role="textbox"][contenteditable="true"], [role="textbox"]');
    }
    sendMessageToTextbox(textbox, text, submit = true) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.sendMessageToTextbox(textbox, text, submit);
        this.refreshNow();
        return ok;
      }
      const target = textbox || this.findActiveTextbox();
      if (!target || !text.trim()) return false;
      target.focus();
      try {
        const dt = new DataTransfer();
        dt.setData("text/plain", text);
        const pasteEvent = new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: dt
        });
        target.dispatchEvent(pasteEvent);
      } catch {
        document.execCommand("insertText", false, text);
      }
      if (submit) {
        window.setTimeout(() => {
          const enter = new KeyboardEvent("keydown", {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true
          });
          target.dispatchEvent(enter);
        }, 60);
      }
      return true;
    }
    setNativeInputValue(input, value) {
      input.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) {
        setter.call(input, value);
      } else {
        input.value = value;
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    makeAppMountInteractive() {
      const appMount = document.getElementById("app-mount");
      const wasInert = Boolean(appMount?.inert);
      if (appMount && wasInert) appMount.inert = false;
      return () => {
        if (appMount && wasInert) appMount.inert = true;
      };
    }
    closePopoutCleanly(restoreInert) {
      const esc2 = new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        keyCode: 27,
        which: 27,
        bubbles: true
      });
      const popout = document.querySelector('[role="dialog"], [class*="popout"]');
      popout?.dispatchEvent(esc2);
      document.dispatchEvent(esc2);
      restoreInert?.();
    }
    runFriendPickerPopout(opts) {
      const names = opts.friendNames.map((n) => n.trim()).filter(Boolean);
      if (names.length === 0) return false;
      if (this.friendPickerTimer !== null) {
        window.clearTimeout(this.friendPickerTimer);
        this.friendPickerTimer = null;
      }
      let restoreInert = null;
      const finish = (delayMs = 220) => {
        this.friendPickerTimer = null;
        restoreInert?.();
        restoreInert = null;
        window.setTimeout(() => this.refreshNow(), delayMs);
        window.setTimeout(() => this.refreshNow(), delayMs + 450);
      };
      const selectNextFriend = (popoutRoot, input, idx) => {
        if (idx >= names.length) {
          this.friendPickerTimer = window.setTimeout(() => {
            const btns = Array.from(
              popoutRoot.querySelectorAll('button, [role="button"]')
            );
            const submitBtn = btns.find((btn) => {
              if (btn.getAttribute("aria-disabled") === "true" || btn.disabled) {
                return false;
              }
              const label = `${btn.textContent || ""} ${btn.getAttribute("aria-label") || ""}`.replace(/\s+/g, " ").trim();
              return opts.submitPattern.test(label);
            });
            submitBtn?.click();
            finish(260);
          }, 80);
          return;
        }
        const needle = names[idx].toLowerCase();
        this.setNativeInputValue(input, names[idx]);
        this.friendPickerTimer = window.setTimeout(() => {
          const rows = Array.from(
            popoutRoot.querySelectorAll(
              '[class*="friend_"], [role="checkbox"], [role="option"], [class*="row_"]'
            )
          );
          const textOf = (el) => `${el.getAttribute("aria-label") || ""} ${el.textContent || ""}`.replace(/\s+/g, " ").trim().toLowerCase();
          const match = rows.find((r) => {
            const labelEl = r.querySelector(
              '[class*="username_"], [class*="displayName_"], [class*="name_"]'
            );
            const clean = deduplicateText(labelEl?.textContent || "").toLowerCase();
            return clean === needle;
          }) || rows.find((r) => textOf(r).includes(needle));
          if (match) {
            const checkTarget = match.querySelector('[role="checkbox"], input[type="checkbox"]') || match;
            const alreadyChecked = checkTarget.getAttribute("aria-checked") === "true" || checkTarget.checked === true || match.getAttribute("aria-checked") === "true";
            if (!alreadyChecked) {
              checkTarget.click();
            }
          }
          selectNextFriend(popoutRoot, input, idx + 1);
        }, 100);
      };
      const waitForPopoutInput = (attempts = 0) => {
        const input = document.querySelector(
          'input[placeholder*="Type the username" i], [role="dialog"] input[placeholder*="username" i], [class*="popout"] input[type="text"]'
        );
        if (input) {
          const popoutRoot = input.closest('[role="dialog"], [class*="popout"], [class*="modal"]') || document;
          selectNextFriend(popoutRoot, input, 0);
          return;
        }
        if (attempts < 14) {
          this.friendPickerTimer = window.setTimeout(() => waitForPopoutInput(attempts + 1), 80);
        } else {
          finish(150);
        }
      };
      const openTrigger = (trigger) => {
        restoreInert = this.makeAppMountInteractive();
        trigger.click();
        this.friendPickerTimer = window.setTimeout(() => waitForPopoutInput(0), 60);
      };
      const immediateTrigger = opts.findTrigger();
      if (immediateTrigger) {
        openTrigger(immediateTrigger);
        return true;
      }
      if (!opts.ensureHomeFirst) return false;
      const homeNav = document.querySelector('[data-list-item-id="guildsnav___home"]') || document.querySelector('a[href="/channels/@me"]');
      if (!homeNav) return false;
      homeNav.click();
      let navAttempts = 0;
      const pollTrigger = () => {
        navAttempts += 1;
        const trigger = opts.findTrigger();
        if (trigger) {
          openTrigger(trigger);
          return;
        }
        if (navAttempts < 12) {
          this.friendPickerTimer = window.setTimeout(pollTrigger, 100);
        } else {
          this.friendPickerTimer = null;
        }
      };
      this.friendPickerTimer = window.setTimeout(pollTrigger, 120);
      return true;
    }
    createGroupDm(friendNames) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.createGroupDm(friendNames);
        this.refreshNow();
        return ok;
      }
      return this.runFriendPickerPopout({
        findTrigger: () => document.querySelector(
          '[aria-label*="Create DM" i], [class*="privateChannelsHeaderContainer"] button'
        ),
        ensureHomeFirst: true,
        friendNames,
        submitPattern: /create\s*(group\s*)?dm/i
      });
    }
    inviteFriendsToActiveDm(friendNames) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.inviteFriendsToActiveDm(friendNames);
        this.refreshNow();
        return ok;
      }
      return this.runFriendPickerPopout({
        findTrigger: () => document.querySelector('[aria-label*="Add Friends to DM" i]') || document.querySelector('[aria-label*="Create DM" i]'),
        ensureHomeFirst: false,
        friendNames,
        submitPattern: /^(add|create\s*(group\s*)?dm)$/i
      });
    }
    watchStream(memberName) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.watchStream(memberName);
        this.refreshNow();
        return ok;
      }
      const needle = (memberName || "").trim().toLowerCase();
      const tiles = Array.from(
        document.querySelectorAll(
          '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="voiceUser"]'
        )
      );
      const streamingTiles = tiles.filter((el) => {
        const tile = el.closest('[class*="tile_"], [data-selenium-video-tile]') || el;
        return this.isVoiceParticipantStreaming(el, tile);
      });
      const matchedTile = needle ? streamingTiles.find((el) => {
        const label = this.extractVoiceParticipantLabel(el).toLowerCase();
        return label === needle || label.includes(needle);
      }) || tiles.find((el) => {
        const label = this.extractVoiceParticipantLabel(el).toLowerCase();
        return label === needle || label.includes(needle);
      }) : streamingTiles[0];
      const findWatchBtn = (root) => {
        const byAria = root.querySelector('[aria-label*="Watch Stream" i]');
        if (byAria) return byAria;
        const btns = Array.from(root.querySelectorAll('button, [role="button"]'));
        return btns.find(
          (b) => /watch\s*stream/i.test(`${b.getAttribute("aria-label") || ""} ${b.textContent || ""}`)
        ) || null;
      };
      const tileContainer = matchedTile?.closest('[class*="tile_"], [data-selenium-video-tile]') || matchedTile || null;
      const watchBtn = tileContainer && findWatchBtn(tileContainer) || findWatchBtn(document);
      if (!watchBtn && !tileContainer) {
        return false;
      }
      if (watchBtn) {
        watchBtn.click();
      } else if (tileContainer) {
        const clickTarget = tileContainer.querySelector('[class*="focusTarget_"], [role="button"]') || tileContainer;
        clickTarget.click();
      }
      const inferredOwner = memberName && memberName.trim() || (matchedTile ? this.extractVoiceParticipantLabel(matchedTile) : "") || this.snapshot.participants.find((p) => p.isStreaming)?.name || null;
      document.documentElement.classList.add("cc-stream-theater");
      this.watchingStream = true;
      this.activeStreamOwner = inferredOwner;
      this.refreshNow();
      window.setTimeout(() => this.refreshNow(), 250);
      return true;
    }
    stopWatchingStream() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        document.documentElement.classList.remove("cc-stream-theater");
        const ok = window.__COUCHCORD_WEB_DISCORD__.stopWatchingStream();
        this.refreshNow();
        return ok;
      }
      document.documentElement.classList.remove("cc-stream-theater");
      this.watchingStream = false;
      this.activeStreamOwner = null;
      const stopBtn = document.querySelector('[aria-label*="Stop Watching" i]') || Array.from(document.querySelectorAll('button, [role="button"]')).find(
        (b) => /stop\s*watching/i.test(`${b.getAttribute("aria-label") || ""} ${b.textContent || ""}`)
      );
      stopBtn?.click();
      this.refreshNow();
      return true;
    }
    toggleScreenShare() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.toggleScreenShare();
        this.refreshNow();
        return ok;
      }
      const btn = document.querySelector(
        '[aria-label*="Share Your Screen" i], [aria-label*="Stop Streaming" i]'
      );
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 200);
      window.setTimeout(() => this.refreshNow(), 600);
      return true;
    }
    scrapeSoundboardNodes() {
      const nodes = Array.from(
        document.querySelectorAll(
          '[class*="soundButton" i], [data-list-item-id*="soundboard"]'
        )
      );
      const results = [];
      const seen = /* @__PURE__ */ new Set();
      nodes.forEach((el, idx) => {
        const emojiEl = el.querySelector('img, [class*="emoji" i]');
        const emoji = (emojiEl instanceof HTMLImageElement ? emojiEl.getAttribute("alt") : emojiEl?.textContent)?.trim() || "\u{1F50A}";
        const nameEl = el.querySelector(
          '[class*="soundName" i], [class*="name_" i], [class*="label" i]'
        );
        const rawName = nameEl?.textContent?.trim() || (el.getAttribute("aria-label") || "").replace(/^play\s+/i, "").replace(/,\s*soundboard.*$/i, "").trim() || el.textContent?.replace(emoji, "").trim() || "";
        const name = deduplicateText(rawName);
        if (!name) return;
        const id = el.getAttribute("data-list-item-id") || el.id || `sound:${name.toLowerCase()}:${idx}`;
        const dedupeKey = `${id.toLowerCase()}|${name.toLowerCase()}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        results.push({ el, clip: { id, name, emoji } });
      });
      return results;
    }
    runWithSoundboard(onReady) {
      if (this.soundboardTimer !== null) {
        window.clearTimeout(this.soundboardTimer);
        this.soundboardTimer = null;
      }
      const existing = this.scrapeSoundboardNodes();
      if (existing.length > 0) {
        this.soundboardClipsCache = existing.map((item) => item.clip);
        onReady(existing, () => {
        });
        return true;
      }
      const trigger = document.querySelector(
        '[aria-label*="Open Soundboard" i], [aria-label*="Soundboard" i]'
      );
      if (!trigger) return false;
      const restoreInert = this.makeAppMountInteractive();
      trigger.click();
      let attempts = 0;
      const poll = () => {
        attempts += 1;
        const items = this.scrapeSoundboardNodes();
        if (items.length > 0 || attempts >= 8) {
          this.soundboardTimer = null;
          if (items.length > 0) {
            this.soundboardClipsCache = items.map((item) => item.clip);
          }
          onReady(items, restoreInert);
          return;
        }
        this.soundboardTimer = window.setTimeout(poll, 80);
      };
      this.soundboardTimer = window.setTimeout(poll, 140);
      return true;
    }
    openSoundboard() {
      this.runWithSoundboard((_items, restoreInert) => {
        this.refreshNow();
        window.setTimeout(() => this.closePopoutCleanly(restoreInert), 80);
      });
    }
    playSoundboardClip(idOrName) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.playSoundboardClip(idOrName);
        this.refreshNow();
        return ok;
      }
      const needle = idOrName.trim().toLowerCase();
      if (!needle) return false;
      return this.runWithSoundboard((items, restoreInert) => {
        const target = items.find(
          ({ clip }) => clip.id.toLowerCase() === needle || clip.name.toLowerCase() === needle
        ) || items.find(({ clip }) => clip.name.toLowerCase().includes(needle));
        if (target) {
          target.el.click();
        }
        this.refreshNow();
        window.setTimeout(() => this.closePopoutCleanly(restoreInert), 110);
      });
    }
    findMessageRow(msgId) {
      const cleanId = msgId.trim();
      if (!cleanId) return null;
      return document.getElementById(cleanId) || document.querySelector(`[id="${CSS.escape(cleanId)}"]`) || document.querySelector(`[id="chat-messages-${CSS.escape(cleanId)}"]`);
    }
    revealMessageActions(row) {
      row.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true, cancelable: true }));
      row.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, cancelable: true }));
    }
    replyToMessage(msgId, text) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.replyToMessage(msgId, text);
        this.refreshNow();
        return ok;
      }
      const row = this.findMessageRow(msgId);
      if (!row || !text.trim()) return false;
      if (this.chatActionTimer !== null) {
        window.clearTimeout(this.chatActionTimer);
        this.chatActionTimer = null;
      }
      const triggerReply = () => {
        const replyBtn = row.querySelector('[aria-label="Reply"], [aria-label*="Reply" i]') || document.querySelector(
          '[class*="messageListItem"] [aria-label="Reply"], [class*="buttons_"] [aria-label="Reply"]'
        );
        if (!replyBtn) return false;
        replyBtn.click();
        this.chatActionTimer = window.setTimeout(() => {
          this.chatActionTimer = null;
          this.sendMessageToTextbox(null, text, true);
          window.setTimeout(() => this.refreshNow(), 250);
        }, 70);
        return true;
      };
      this.revealMessageActions(row);
      if (triggerReply()) return true;
      this.chatActionTimer = window.setTimeout(() => {
        this.chatActionTimer = null;
        if (!triggerReply()) {
          this.sendMessageToTextbox(null, text, true);
          window.setTimeout(() => this.refreshNow(), 250);
        }
      }, 90);
      return true;
    }
    reactToMessage(msgId, emoji) {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.reactToMessage(msgId, emoji);
        this.refreshNow();
        return ok;
      }
      const cleanEmoji = emoji.trim();
      const row = this.findMessageRow(msgId);
      if (!row || !cleanEmoji) return false;
      const existingReaction = Array.from(
        row.querySelectorAll('[class*="reaction_"]')
      ).find((r) => {
        const cls = typeof r.className === "string" ? r.className.toLowerCase() : "";
        if (cls.includes("reactionbtn")) return false;
        const alt = r.querySelector("img")?.getAttribute("alt")?.trim() || "";
        const txt = r.querySelector('[class*="emoji"]')?.textContent?.trim() || "";
        const aria = r.getAttribute("aria-label") || "";
        return alt === cleanEmoji || txt === cleanEmoji || aria.includes(cleanEmoji);
      });
      if (existingReaction) {
        existingReaction.click();
        window.setTimeout(() => this.refreshNow(), 150);
        return true;
      }
      if (this.chatActionTimer !== null) {
        window.clearTimeout(this.chatActionTimer);
        this.chatActionTimer = null;
      }
      const restoreInert = this.makeAppMountInteractive();
      this.revealMessageActions(row);
      const openPickerAndReact = () => {
        const addBtn = row.querySelector(
          '[aria-label="Add Reaction"], [aria-label*="Add Reaction" i]'
        ) || document.querySelector(
          '[class*="buttons_"] [aria-label="Add Reaction"], [class*="buttons_"] [aria-label*="Add Reaction" i]'
        );
        if (!addBtn) {
          restoreInert();
          return;
        }
        addBtn.click();
        this.chatActionTimer = window.setTimeout(() => {
          const picker = document.querySelector(
            '[class*="emojiPicker" i], [role="dialog"]'
          );
          const searchInput = picker?.querySelector(
            'input[placeholder*="Search" i], input[aria-label*="Search" i], input'
          );
          if (searchInput) {
            this.setNativeInputValue(searchInput, cleanEmoji.replace(/^:|:$/g, ""));
          }
          this.chatActionTimer = window.setTimeout(() => {
            this.chatActionTimer = null;
            const items = Array.from(
              (picker || document).querySelectorAll(
                '[data-name], [class*="emojiItem" i] button, [class*="emojiItem" i]'
              )
            );
            const match = items.find((el) => {
              const label = `${el.getAttribute("data-name") || ""} ${el.getAttribute("aria-label") || ""} ${el.querySelector("img")?.getAttribute("alt") || ""}`;
              return label.toLowerCase().includes(cleanEmoji.toLowerCase());
            }) || items[0];
            match?.click();
            window.setTimeout(() => {
              this.closePopoutCleanly(restoreInert);
              this.refreshNow();
            }, 120);
          }, 150);
        }, 150);
      };
      this.chatActionTimer = window.setTimeout(openPickerAndReact, 60);
      return true;
    }
    markChannelRead() {
      if (window.__COUCHCORD_WEB_DISCORD__) {
        const ok = window.__COUCHCORD_WEB_DISCORD__.markChannelRead();
        this.refreshNow();
        return ok;
      }
      const markBtn = document.querySelector('[aria-label*="Mark As Read" i]') || Array.from(
        document.querySelectorAll('button, [role="button"], [role="menuitem"]')
      ).find(
        (b) => /mark\s+as\s+read/i.test(`${b.getAttribute("aria-label") || ""} ${b.textContent || ""}`)
      );
      if (markBtn) {
        markBtn.click();
      } else {
        const target = document.querySelector('[class*="chatContent_"], main, [role="main"]') || this.findActiveTextbox() || document.body;
        target.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            keyCode: 27,
            which: 27,
            bubbles: true,
            cancelable: true
          })
        );
      }
      window.setTimeout(() => this.refreshNow(), 150);
      return true;
    }
  };

  // src/gamepad.ts
  var DPAD_REPEAT_MS = 160;
  var STICK_DEADZONE = 0.55;
  var GamepadEngine = class {
    bridge;
    hud;
    classic;
    osk;
    getState;
    onRequestClassicUi;
    onRequestDismiss;
    focusedEl = null;
    rafId = null;
    active = false;
    started = false;
    prevPressed = [];
    prevStickCombo = false;
    prevAirMouseChord = false;
    dirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
    dirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
    connected = false;
    gamepadName = "";
    lastArrowRepeatAt = 0;
    heldKeys = /* @__PURE__ */ new Set();
    kbStickComboTriggered = false;
    lastTriggerAt = 0;
    lastHtml5PadAt = 0;
    prevNativeButtons = 0;
    prevNativeStickCombo = false;
    prevNativeAirMouseChord = false;
    nativeDirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
    nativeDirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
    constructor(opts) {
      this.bridge = opts.bridge;
      this.hud = opts.hud;
      this.classic = opts.classic;
      this.osk = opts.osk;
      this.getState = opts.getState;
      this.onRequestClassicUi = opts.onRequestClassicUi;
      this.onRequestDismiss = opts.onRequestDismiss;
      this.hud.setFocusRestoreHandler((key) => {
        this.restoreFocusByKey(key);
      });
    }
    start() {
      if (this.started) return;
      this.started = true;
      window.addEventListener("gamepadconnected", this.onGamepadConnected);
      window.addEventListener("gamepaddisconnected", this.onGamepadDisconnected);
      window.addEventListener("keydown", this.onKeyDown, true);
      window.addEventListener("keyup", this.onKeyUp, true);
      window.addEventListener("blur", this.onWindowBlur);
      if (this.active) {
        this.startLoop();
      }
    }
    setActive(next) {
      if (this.active === next) return;
      this.active = next;
      if (next) {
        if (this.started) {
          this.startLoop();
        }
        return;
      }
      this.stopLoop();
      this.heldKeys.clear();
      this.kbStickComboTriggered = false;
      this.prevStickCombo = false;
      this.prevAirMouseChord = false;
      this.prevPressed = [];
      this.prevNativeButtons = 0;
      this.prevNativeStickCombo = false;
      this.prevNativeAirMouseChord = false;
      this.dirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
      this.dirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
      this.nativeDirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
      this.nativeDirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
    }
    startLoop() {
      if (this.rafId !== null) return;
      const loop = (now) => {
        if (!this.active || !this.started) {
          this.rafId = null;
          return;
        }
        this.poll(now);
        this.rafId = window.requestAnimationFrame(loop);
      };
      this.rafId = window.requestAnimationFrame(loop);
    }
    stopLoop() {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }
    stop() {
      this.started = false;
      this.active = false;
      this.stopLoop();
      window.removeEventListener("gamepadconnected", this.onGamepadConnected);
      window.removeEventListener("gamepaddisconnected", this.onGamepadDisconnected);
      window.removeEventListener("keydown", this.onKeyDown, true);
      window.removeEventListener("keyup", this.onKeyUp, true);
      window.removeEventListener("blur", this.onWindowBlur);
    }
    onGamepadConnected = (e) => {
      this.connected = true;
      this.gamepadName = e.gamepad.id.split("(")[0].trim() || "Controller";
      const status = { connected: true, name: this.gamepadName };
      this.hud.setGamepadStatus(status);
      this.hud.pushToast("Controller Connected", this.gamepadName, "green");
    };
    onGamepadDisconnected = () => {
      this.connected = false;
      this.gamepadName = "";
      this.hud.setGamepadStatus({ connected: false, name: "" });
    };
    onWindowBlur = () => {
      this.heldKeys.clear();
      this.kbStickComboTriggered = false;
    };
    onKeyUp = (e) => {
      if (!this.active && this.heldKeys.size === 0) return;
      this.heldKeys.delete(e.key);
      if (!(this.heldKeys.has("F1") && this.heldKeys.has("F2") || this.heldKeys.has("F21") && this.heldKeys.has("F22"))) {
        this.kbStickComboTriggered = false;
      }
    };
    onKeyDown = (e) => {
      if (!this.active) return;
      const state = this.getState();
      if (state.mode !== "HUD_ACTIVE" && state.mode !== "OSK_ONLY") return;
      if (this.hud.isStudioCapturing()) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (e.key === "Escape") {
          this.hud.cancelStudioCapture();
        } else {
          this.hud.handleStudioKeyCapture(e);
        }
        return;
      }
      this.heldKeys.add(e.key);
      const consume = () => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      const kbStickCombo = this.heldKeys.has("F1") && this.heldKeys.has("F2") || this.heldKeys.has("F21") && this.heldKeys.has("F22");
      if (kbStickCombo) {
        consume();
        if (!this.kbStickComboTriggered) {
          this.kbStickComboTriggered = true;
          sfx.select();
          this.onRequestDismiss();
        }
        return;
      }
      if (e.key === "F1" || e.key === "F2" || e.key === "F21" || e.key === "F22") {
        consume();
        return;
      }
      if (e.key === "Tab") {
        consume();
        this.handleOptions();
        return;
      }
      if (e.key === "F9" || e.key === "F19") {
        consume();
        sfx.select();
        this.onRequestDismiss();
        return;
      }
      if (e.key === "F10" || e.key === "F20") {
        consume();
        this.handleOptions();
        return;
      }
      if (e.key === "F3" || e.key === "F13") {
        consume();
        this.handleBumper(-1);
        return;
      }
      if (e.key === "F4" || e.key === "F14") {
        consume();
        this.handleBumper(1);
        return;
      }
      if (e.key === "F5" || e.key === "F15") {
        consume();
        this.handleSquare();
        return;
      }
      if (e.key === "F6" || e.key === "F16") {
        consume();
        this.handleTriangle();
        return;
      }
      if (e.key === "F7" || e.key === "F17" || e.code === "F7") {
        consume();
        this.handleTrigger(-1);
        return;
      }
      if (e.key === "F8" || e.key === "F18" || e.code === "F8") {
        consume();
        this.handleTrigger(1);
        return;
      }
      const target = e.target;
      const isNativeInput = state.classicUi && !this.osk.isOpen() && target instanceof Element && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.getAttribute("role") === "textbox");
      if (isNativeInput) return;
      if (e.key === "PageUp") {
        consume();
        this.scrollActiveView(-120);
        return;
      }
      if (e.key === "PageDown") {
        consume();
        this.scrollActiveView(120);
        return;
      }
      if (e.repeat && (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const now = performance.now();
        if (now - this.lastArrowRepeatAt < 110) {
          consume();
          return;
        }
        this.lastArrowRepeatAt = now;
      }
      switch (e.key) {
        case "ArrowUp":
          consume();
          this.moveFocus("up");
          break;
        case "ArrowDown":
          consume();
          this.moveFocus("down");
          break;
        case "ArrowLeft":
          consume();
          this.moveFocus("left");
          break;
        case "ArrowRight":
          consume();
          this.moveFocus("right");
          break;
        case "Enter":
        case " ":
          consume();
          this.handleCross();
          break;
        case "Escape":
          consume();
          this.handleCircle();
          break;
        case "q":
        case "Q":
          consume();
          this.handleBumper(-1);
          break;
        case "e":
        case "E":
          consume();
          this.handleBumper(1);
          break;
        case "m":
        case "M":
          if (!this.osk.isOpen()) {
            consume();
            this.handleSquare();
          }
          break;
        case "y":
        case "Y":
          if (!this.osk.isOpen()) {
            consume();
            this.handleTriangle();
          }
          break;
        default:
          if (!state.classicUi && !this.osk.isOpen() && !e.ctrlKey && !e.altKey && !e.metaKey) {
            consume();
          }
          break;
      }
    };
    poll(now) {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads[0] || pads[1] || pads[2] || pads[3];
      if (!gp) return;
      this.lastHtml5PadAt = now;
      if (!this.connected) {
        this.connected = true;
        this.gamepadName = gp.id.split("(")[0].trim() || "Controller";
        this.hud.setGamepadStatus({ connected: true, name: this.gamepadName });
      }
      const state = this.getState();
      const pressed = gp.buttons.map(
        (b, idx) => b.pressed || b.value > (idx === 6 || idx === 7 ? 0.35 : 0.5)
      );
      const justPressed = (idx) => Boolean(pressed[idx] && !this.prevPressed[idx]);
      if (state.mode === "HUD_ACTIVE" || state.mode === "OSK_ONLY") {
        if (!state.classicUi) {
          const appMount = document.getElementById("app-mount");
          if (appMount && document.activeElement instanceof HTMLElement && appMount.contains(document.activeElement)) {
            document.activeElement.blur();
          }
        }
        const airMouseChord = Boolean(pressed[4] && pressed[5] && pressed[8]);
        const stickCombo = Boolean(pressed[10] && pressed[11]);
        if (airMouseChord && !this.prevAirMouseChord) {
          sfx.select();
          void ipc.setAirMouseEnabled(true);
          this.hud.pushToast(
            "Air Mouse Active",
            "Gyro / R-Stick Move \u2022 \u2715 Click \u2022 \u25A1 Right-Click \u2022 \u25CB Exit",
            "blurple"
          );
        } else if (stickCombo && !this.prevStickCombo || justPressed(8) && !(pressed[4] && pressed[5])) {
          sfx.select();
          this.onRequestDismiss();
        } else if (justPressed(9)) {
          this.handleOptions();
        } else if (justPressed(0)) {
          this.handleCross();
        } else if (justPressed(1)) {
          this.handleCircle();
        } else if (justPressed(2)) {
          this.handleSquare();
        } else if (justPressed(3)) {
          this.handleTriangle();
        } else if (justPressed(4) && !pressed[5] && !pressed[8]) {
          this.handleBumper(-1);
        } else if (justPressed(5) && !pressed[4] && !pressed[8]) {
          this.handleBumper(1);
        } else if (justPressed(6)) {
          this.handleTrigger(-1);
        } else if (justPressed(7)) {
          this.handleTrigger(1);
        }
        this.prevAirMouseChord = airMouseChord;
        this.prevStickCombo = stickCombo;
        const axX = gp.axes[0] ?? 0;
        const axY = gp.axes[1] ?? 0;
        this.processDirection("up", Boolean(pressed[12] || axY < -STICK_DEADZONE), now);
        this.processDirection("down", Boolean(pressed[13] || axY > STICK_DEADZONE), now);
        this.processDirection("left", Boolean(pressed[14] || axX < -STICK_DEADZONE), now);
        this.processDirection("right", Boolean(pressed[15] || axX > STICK_DEADZONE), now);
        const rxY = gp.axes[3] ?? 0;
        if (Math.abs(rxY) > 0.3) {
          this.scrollActiveView(rxY * 14);
        }
      } else {
        this.prevStickCombo = false;
        this.prevAirMouseChord = false;
      }
      this.prevPressed = pressed;
    }
    onNativePadUpdate(pad) {
      const now = performance.now();
      if (!pad.connected || pad.airMouseActive || now - this.lastHtml5PadAt < 250) {
        this.prevNativeButtons = pad.buttons;
        this.prevNativeStickCombo = false;
        this.prevNativeAirMouseChord = false;
        return;
      }
      if (!this.connected) {
        this.connected = true;
        this.gamepadName = pad.name || "Controller";
        this.hud.setGamepadStatus({ connected: true, name: this.gamepadName });
      }
      const state = this.getState();
      if (!this.active || state.mode !== "HUD_ACTIVE" && state.mode !== "OSK_ONLY") {
        this.prevNativeButtons = pad.buttons;
        return;
      }
      const btns = pad.buttons >>> 0;
      const held = (bit) => Boolean(btns & 1 << bit);
      const just = (bit) => Boolean(btns & 1 << bit && !(this.prevNativeButtons & 1 << bit));
      const airMouseChord = held(4) && held(5) && (held(8) || held(16));
      const stickCombo = held(10) && held(11);
      if (airMouseChord && !this.prevNativeAirMouseChord) {
        sfx.select();
        void ipc.setAirMouseEnabled(true);
      } else if (stickCombo && !this.prevNativeStickCombo || just(8) && !(held(4) && held(5))) {
        sfx.select();
        this.onRequestDismiss();
      } else if (just(9)) {
        this.handleOptions();
      } else if (just(0)) {
        this.handleCross();
      } else if (just(1)) {
        this.handleCircle();
      } else if (just(2)) {
        this.handleSquare();
      } else if (just(3)) {
        this.handleTriangle();
      } else if (just(4) && !held(5) && !held(8) && !held(16)) {
        this.handleBumper(-1);
      } else if (just(5) && !held(4) && !held(8) && !held(16)) {
        this.handleBumper(1);
      } else if (just(6)) {
        this.handleTrigger(-1);
      } else if (just(7)) {
        this.handleTrigger(1);
      }
      this.prevNativeAirMouseChord = airMouseChord;
      this.prevNativeStickCombo = stickCombo;
      this.prevNativeButtons = btns;
      const procDir = (dir, isHeld) => {
        if (!isHeld) {
          this.nativeDirHoldStart[dir] = 0;
          this.nativeDirLastRepeat[dir] = 0;
          return;
        }
        if (this.nativeDirHoldStart[dir] === 0) {
          this.nativeDirHoldStart[dir] = now;
          this.nativeDirLastRepeat[dir] = now;
          this.moveFocus(dir);
          return;
        }
        if (now - this.nativeDirLastRepeat[dir] >= DPAD_REPEAT_MS) {
          this.nativeDirLastRepeat[dir] = now;
          this.moveFocus(dir);
        }
      };
      procDir("up", held(12) || pad.ly < -STICK_DEADZONE);
      procDir("down", held(13) || pad.ly > STICK_DEADZONE);
      procDir("left", held(14) || pad.lx < -STICK_DEADZONE);
      procDir("right", held(15) || pad.lx > STICK_DEADZONE);
      if (Math.abs(pad.ry) > 0.3) {
        this.scrollActiveView(pad.ry * 14);
      }
    }
    processDirection(dir, held, now) {
      if (!held) {
        this.dirHoldStart[dir] = 0;
        this.dirLastRepeat[dir] = 0;
        return;
      }
      if (this.dirHoldStart[dir] === 0) {
        this.dirHoldStart[dir] = now;
        this.dirLastRepeat[dir] = now;
        this.moveFocus(dir);
        return;
      }
      if (now - this.dirLastRepeat[dir] >= DPAD_REPEAT_MS) {
        this.dirLastRepeat[dir] = now;
        this.moveFocus(dir);
      }
    }
    getActiveScope() {
      if (this.osk.isOpen()) {
        return this.osk.getScopeElement();
      }
      const state = this.getState();
      if (!state.classicUi) {
        return this.hud.getScopeElement();
      }
      return this.classic.getActiveOverlayLayer() || document.body;
    }
    getFocusables() {
      const scope = this.getActiveScope();
      if (!scope) return [];
      const state = this.getState();
      if (state.classicUi && !this.osk.isOpen()) {
        this.classic.tagNativeFocusables();
      }
      return Array.from(scope.querySelectorAll('[data-cc-focusable="true"]')).filter(
        (el) => {
          const rect = el.getBoundingClientRect();
          if (!state.classicUi) {
            return rect.width > 4 && rect.height > 4;
          }
          return rect.width > 4 && rect.height > 4 && rect.bottom >= 0 && rect.top <= window.innerHeight + 600;
        }
      );
    }
    applyFocus(el, shouldScroll = true) {
      if (this.focusedEl && this.focusedEl !== el) {
        this.focusedEl.classList.remove("cc-focused");
      }
      this.focusedEl = el;
      if (!el) {
        this.hud.setLastFocusedKey(null);
        return;
      }
      el.classList.add("cc-focused");
      this.hud.setLastFocusedKey(el.getAttribute("data-cc-focus-key"));
      if (shouldScroll) {
        el.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
        const pad = 14;
        const innerScroller = el.closest("[data-cc-scroll-key]");
        if (innerScroller && !innerScroller.classList.contains("cc-main") && innerScroller.scrollHeight > innerScroller.clientHeight + 2) {
          const er = el.getBoundingClientRect();
          const sr = innerScroller.getBoundingClientRect();
          if (er.top < sr.top + pad) {
            innerScroller.scrollTop = Math.max(0, innerScroller.scrollTop - (sr.top + pad - er.top));
          } else if (er.bottom > sr.bottom - pad) {
            innerScroller.scrollTop += er.bottom - (sr.bottom - pad);
          }
        }
        const mainScroller = el.closest(".cc-main");
        if (mainScroller && mainScroller.scrollHeight > mainScroller.clientHeight + 2) {
          const er = el.getBoundingClientRect();
          const mr = mainScroller.getBoundingClientRect();
          const contentTopOffset = er.top - mr.top + mainScroller.scrollTop;
          if (contentTopOffset <= 150) {
            mainScroller.scrollTop = 0;
          } else if (er.top < mr.top + 52) {
            mainScroller.scrollTop = Math.max(0, mainScroller.scrollTop - (mr.top + 52 - er.top));
          } else if (er.bottom > mr.bottom - 28) {
            mainScroller.scrollTop += er.bottom - (mr.bottom - 28);
          }
        }
      }
    }
    restoreFocusByKey(key) {
      const list = this.getFocusables();
      if (list.length === 0) return;
      if (key) {
        const matched = list.find((el) => el.getAttribute("data-cc-focus-key") === key);
        if (matched) {
          this.applyFocus(matched, false);
          return;
        }
      }
      if (!this.focusedEl || !document.body.contains(this.focusedEl) || !list.includes(this.focusedEl)) {
        const firstMain = list.find((el) => Boolean(el.closest(".cc-main"))) || list[0];
        this.applyFocus(firstMain, false);
      }
    }
    hasSameRowSiblingInDirection(pool, current, dir) {
      const cr = current.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;
      const maxRowDelta = Math.max(28, cr.height * 0.85);
      return pool.some((el) => {
        if (el === current) return false;
        const r = el.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const dx = ex - cx;
        const onSameRow = Math.abs(ey - cy) <= maxRowDelta;
        return onSameRow && (dir === "left" ? dx < -4 : dx > 4);
      });
    }
    moveFocus(dir) {
      if ((dir === "left" || dir === "right") && this.focusedEl && !this.osk.isOpen() && !this.getState().classicUi) {
        const volUser = this.focusedEl.getAttribute("data-cc-volume-user");
        if (volUser) {
          const current = Number(this.focusedEl.getAttribute("data-cc-volume-val") || "100");
          const delta = dir === "right" ? 10 : -10;
          sfx.nav();
          this.bridge.setUserVolume(volUser, current + delta);
          return;
        }
        const ownVolKind = this.focusedEl.getAttribute("data-cc-own-vol");
        if (ownVolKind === "input" || ownVolKind === "output") {
          const current = Number(this.focusedEl.getAttribute("data-cc-own-vol-val") || "100");
          const delta = dir === "right" ? 10 : -10;
          sfx.nav();
          this.bridge.setDiscordOwnVolume(ownVolKind, current + delta);
          return;
        }
        const sysVolKind = this.focusedEl.getAttribute("data-cc-sys-vol");
        if (sysVolKind === "output" || sysVolKind === "input") {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? `[data-cc-sys-vol-step="${sysVolKind}:5"]` : `[data-cc-sys-vol-step="${sysVolKind}:-5"]`
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        const appVolPid = this.focusedEl.getAttribute("data-cc-app-vol");
        if (appVolPid) {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? `[data-cc-app-vol-step="${appVolPid}:5"]` : `[data-cc-app-vol-step="${appVolPid}:-5"]`
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.hasAttribute("data-cc-game-chat-mix")) {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? '[data-cc-mix-step="10"]' : '[data-cc-mix-step="-10"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute("data-cc-setting-slider") === "bg-opacity") {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? '[data-cc-action="opacity-up"]' : '[data-cc-action="opacity-down"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute("data-cc-setting-slider") === "safe-zone") {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? '[data-cc-action="safe-zone-up"]' : '[data-cc-action="safe-zone-down"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute("data-cc-spotify-vol") === "true") {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? '[data-cc-action="sp-vol-up"]' : '[data-cc-action="sp-vol-down"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute("data-cc-spotify-seek") === "true") {
          sfx.nav();
          this.hud.seekSpotifyDelta(dir === "right" ? 8 : -8);
          return;
        }
        if (this.focusedEl.hasAttribute("data-cc-studio-step")) {
          const stepBtn = this.focusedEl.querySelector(
            dir === "right" ? '[data-cc-studio-dir="1"]' : '[data-cc-studio-dir="-1"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
      }
      const candidates = this.getFocusables();
      if (candidates.length === 0) return;
      if (!this.focusedEl || !candidates.includes(this.focusedEl)) {
        sfx.nav();
        const firstMain = candidates.find((el) => Boolean(el.closest(".cc-main"))) || candidates[0];
        this.applyFocus(firstMain);
        return;
      }
      if (dir === "down" && this.focusedEl.closest(".cc-header")) {
        const mainFirst = candidates.find((el) => Boolean(el.closest(".cc-main")));
        if (mainFirst) {
          sfx.nav();
          this.applyFocus(mainFirst);
          return;
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-col-left")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-col-left")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-col-right"))) || candidates.find((el) => Boolean(el.closest(".cc-friends-rail-section")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-col-right")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-col-right")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-col-left")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-dm-sidebar")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-dm-sidebar")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => el.getAttribute("data-cc-focus-key") === "dm-reply-osk") || candidates.find((el) => Boolean(el.closest(".cc-dm-chat-panel")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-dm-chat-panel")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-dm-chat-panel")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => el.classList.contains("is-selected") && Boolean(el.closest(".cc-dm-sidebar"))) || candidates.find((el) => Boolean(el.closest(".cc-dm-sidebar")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-music-left")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-music-left")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-music-right")) && el.hasAttribute("data-cc-sp-track")) || candidates.find((el) => Boolean(el.closest(".cc-music-right")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-music-right")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-music-right")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => el.getAttribute("data-cc-focus-key") === "sp-play") || candidates.find((el) => Boolean(el.closest(".cc-music-left")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-servers-list")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-servers-list")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-server-inspector")) && el.classList.contains("cc-vc-card")) || candidates.find((el) => el.getAttribute("data-cc-focus-key") === "srv-reply-osk") || candidates.find((el) => Boolean(el.closest(".cc-server-inspector")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-server-inspector")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-server-inspector")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => el.classList.contains("is-selected") && Boolean(el.closest(".cc-servers-list"))) || candidates.find((el) => Boolean(el.closest(".cc-servers-list")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-settings-sidebar")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-settings-sidebar")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-settings-detail")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-settings-detail")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-settings-detail")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => el.classList.contains("is-active") && Boolean(el.closest(".cc-settings-sidebar"))) || candidates.find((el) => Boolean(el.closest(".cc-settings-sidebar")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "right" && this.focusedEl.closest(".cc-studio-left")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-studio-left")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "right")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-studio-right")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === "left" && this.focusedEl.closest(".cc-studio-right")) {
        const sameCol = candidates.filter((el) => Boolean(el.closest(".cc-studio-right")));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, "left")) {
          const target = candidates.find((el) => Boolean(el.closest(".cc-studio-left")));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      const inHeader = Boolean(this.focusedEl.closest(".cc-header"));
      const inMain = Boolean(this.focusedEl.closest(".cc-main"));
      const splitCol = this.focusedEl.closest(".cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right");
      let pool = candidates;
      if (inHeader) {
        pool = candidates.filter((el) => Boolean(el.closest(".cc-header")));
      } else if ((dir === "left" || dir === "right") && splitCol) {
        const sameCol = candidates.filter(
          (el) => el.closest(".cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right") === splitCol
        );
        if (this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, dir)) {
          pool = sameCol;
        } else if (dir === "right" && splitCol.matches(".cc-dm-chat-panel, .cc-server-inspector, .cc-music-right, .cc-settings-detail, .cc-studio-right") || dir === "left" && splitCol.matches(".cc-dm-sidebar, .cc-servers-list, .cc-music-left, .cc-settings-sidebar, .cc-studio-left")) {
          return;
        } else {
          pool = candidates.filter((el) => Boolean(el.closest(".cc-main")));
        }
      } else if ((dir === "left" || dir === "right") && inMain) {
        pool = candidates.filter((el) => Boolean(el.closest(".cc-main")));
      } else if ((dir === "up" || dir === "down") && splitCol) {
        const sameCol = candidates.filter(
          (el) => el.closest(".cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right") === splitCol
        );
        if (sameCol.length > 0 && !(dir === "up" && sameCol[0] === this.focusedEl)) {
          pool = sameCol;
        } else {
          pool = candidates.filter((el) => Boolean(el.closest(".cc-main")));
        }
      } else if (inMain) {
        pool = candidates.filter((el) => Boolean(el.closest(".cc-main")));
      }
      let best = null;
      const isConsoleHud = !this.getState().classicUi && !this.osk.isOpen();
      const rawInnerScroller = isConsoleHud ? this.focusedEl.closest("[data-cc-scroll-key]") : null;
      const innerScroller = rawInnerScroller && !rawInnerScroller.classList.contains("cc-main") ? rawInnerScroller : null;
      if ((dir === "up" || dir === "down") && innerScroller) {
        best = this.findBestDirectionalCandidate(
          pool.filter((el) => innerScroller.contains(el)),
          this.focusedEl,
          dir
        );
        if (!best) {
          const outerPool = pool.filter(
            (el) => !innerScroller.contains(el) && this.isVisibleInOwnScroller(el, null)
          );
          best = this.findBestDirectionalCandidate(outerPool, this.focusedEl, dir) ?? this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
        }
      } else if (isConsoleHud) {
        const visiblePool = pool.filter((el) => this.isVisibleInOwnScroller(el, innerScroller));
        best = this.findBestDirectionalCandidate(visiblePool, this.focusedEl, dir) ?? this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
      } else {
        best = this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
      }
      if (best) {
        sfx.nav();
        this.applyFocus(best);
      } else if (dir === "up") {
        const mainScroller = this.focusedEl.closest(".cc-main");
        if (mainScroller && mainScroller.scrollTop > 4) {
          mainScroller.scrollTop = 0;
        } else if (inMain) {
          const headerTarget = candidates.find((el) => Boolean(el.closest(".cc-header")) && el.classList.contains("is-active")) || candidates.find((el) => Boolean(el.closest(".cc-header")) && el.classList.contains("cc-tab")) || candidates.find((el) => Boolean(el.closest(".cc-header")));
          if (headerTarget) {
            sfx.nav();
            this.applyFocus(headerTarget);
          }
        }
      }
    }
    isVisibleInOwnScroller(el, activeScroller) {
      const scroller = el.closest("[data-cc-scroll-key]");
      if (!scroller || scroller === activeScroller || scroller.classList.contains("cc-main")) {
        return true;
      }
      const sr = scroller.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      return er.bottom > sr.top + 8 && er.top < sr.bottom - 8;
    }
    findBestDirectionalCandidate(pool, current, dir) {
      const currentRect = current.getBoundingClientRect();
      const cx = currentRect.left + currentRect.width / 2;
      const cy = currentRect.top + currentRect.height / 2;
      let best = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (const el of pool) {
        if (el === current) continue;
        const r = el.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const dx = ex - cx;
        const dy = ey - cy;
        let primary = 0;
        let ortho = 0;
        if (dir === "up") {
          if (dy >= -4) continue;
          const xGap = Math.max(0, currentRect.left - r.right, r.left - currentRect.right);
          primary = -dy;
          ortho = xGap * 0.65 + Math.abs(dx) * 0.05;
        } else if (dir === "down") {
          if (dy <= 4) continue;
          const xGap = Math.max(0, currentRect.left - r.right, r.left - currentRect.right);
          primary = dy;
          ortho = xGap * 0.65 + Math.abs(dx) * 0.05;
        } else if (dir === "left") {
          if (dx >= -4) continue;
          primary = -dx;
          ortho = Math.abs(dy) * 2.5;
        } else {
          if (dx <= 4) continue;
          primary = dx;
          ortho = Math.abs(dy) * 2.5;
        }
        const score = primary + ortho;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }
      return best;
    }
    handleCross() {
      const candidates = this.getFocusables();
      if (!this.focusedEl || !candidates.includes(this.focusedEl)) {
        if (candidates[0]) {
          this.applyFocus(candidates[0]);
        }
        return;
      }
      if (!this.osk.isOpen() && this.focusedEl.getAttribute("role") === "textbox") {
        sfx.select();
        this.osk.open(this.focusedEl, {
          onFocusReset: (key) => this.restoreFocusByKey(key ?? "osk-start"),
          onClose: () => this.restoreFocusByKey(null)
        });
        return;
      }
      const volUser = this.focusedEl.getAttribute("data-cc-volume-user");
      if (volUser && !this.getState().classicUi) {
        const muted = this.bridge.toggleUserLocalMute(volUser);
        sfx.mute(muted);
        return;
      }
      const ownVolKind = this.focusedEl.getAttribute("data-cc-own-vol");
      if (ownVolKind === "input" && !this.getState().classicUi) {
        sfx.mute(!this.bridge.snapshot.selfMuted);
        this.bridge.toggleSelfMute();
        return;
      }
      if (ownVolKind === "output" && !this.getState().classicUi) {
        sfx.mute(!this.bridge.snapshot.selfDeafened);
        this.bridge.toggleSelfDeafen();
        return;
      }
      const sysVolKind = this.focusedEl.getAttribute("data-cc-sys-vol");
      if ((sysVolKind === "output" || sysVolKind === "input") && !this.getState().classicUi) {
        const muteBtn = this.focusedEl.querySelector("[data-cc-sys-mute]");
        if (muteBtn) {
          muteBtn.click();
          return;
        }
      }
      const appVolPid = this.focusedEl.getAttribute("data-cc-app-vol");
      if (appVolPid && !this.getState().classicUi) {
        const muteBtn = this.focusedEl.querySelector("[data-cc-app-mute]");
        if (muteBtn) {
          muteBtn.click();
          return;
        }
      }
      sfx.select();
      this.focusedEl.click();
      window.setTimeout(() => {
        if (this.osk.isOpen()) {
          this.restoreFocusByKey(this.focusedEl?.getAttribute("data-cc-focus-key") ?? null);
        }
      }, 10);
    }
    handleCircle() {
      if (this.osk.isOpen()) {
        sfx.nav();
        this.osk.close();
        return;
      }
      if (this.hud.isMessageModalOpen()) {
        sfx.nav();
        this.hud.closeMessageModal();
        return;
      }
      if (this.hud.isSoundboardModalOpen()) {
        sfx.nav();
        this.hud.closeSoundboardModal();
        return;
      }
      if (this.hud.isGroupPickerOpen()) {
        sfx.nav();
        this.hud.closeGroupPicker();
        return;
      }
      if (this.hud.isDmModalOpen()) {
        sfx.nav();
        this.hud.closeDmModal();
        return;
      }
      if (this.hud.isGameManageModalOpen()) {
        sfx.nav();
        this.hud.closeGameManageModal();
        return;
      }
      if (this.hud.isCustomGameModalOpen()) {
        sfx.nav();
        this.hud.closeCustomGameModal();
        return;
      }
      if (this.hud.isConfirmModalOpen()) {
        sfx.nav();
        this.hud.closeConfirmModal();
        return;
      }
      if (this.hud.isUninstallModalOpen()) {
        sfx.nav();
        this.hud.closeUninstallModal();
        return;
      }
      if (this.hud.isDs4ImportModalOpen()) {
        sfx.nav();
        this.hud.closeDs4ImportModal();
        return;
      }
      if (this.hud.isStudioCapturing()) {
        sfx.nav();
        this.hud.cancelStudioCapture();
        return;
      }
      if (this.hud.isGuideModalOpen()) {
        sfx.nav();
        this.hud.closeGuideModal();
        return;
      }
      if (this.hud.isGroupModalOpen()) {
        sfx.nav();
        this.hud.closeGroupModal();
        return;
      }
      if (this.hud.isQuickModalOpen()) {
        sfx.nav();
        this.hud.closeQuickModal();
        return;
      }
      if (this.bridge.snapshot.isWatchingStream) {
        sfx.nav();
        this.bridge.stopWatchingStream?.();
        return;
      }
      if (this.hud.isDmChatOpen()) {
        sfx.nav();
        this.hud.closeDmChat();
        return;
      }
      if (this.focusedEl?.closest(".cc-incoming-banner") && this.bridge.snapshot.incomingCall) {
        const declineBtn = document.querySelector('[data-cc-action="decline-call"]');
        if (declineBtn) {
          declineBtn.click();
          return;
        }
      }
      const state = this.getState();
      if (state.classicUi) {
        sfx.nav();
        const active = document.activeElement;
        if (active && active !== document.body) {
          active.blur();
        }
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true })
        );
        return;
      }
      if (this.hud.getActiveTab() === "settings" && this.focusedEl?.closest(".cc-settings-detail")) {
        const sidebarTarget = document.querySelector(
          ".cc-settings-sidebar [data-cc-focusable].is-active, .cc-settings-sidebar [data-cc-focusable]"
        );
        if (sidebarTarget) {
          sfx.nav();
          this.applyFocus(sidebarTarget);
          return;
        }
      }
      sfx.nav();
      this.hud.setTab("hub");
    }
    handleSquare() {
      if (this.osk.isOpen()) {
        this.osk.backspace();
        return;
      }
      if (!this.getState().classicUi && this.focusedEl) {
        const closeHwnd = this.focusedEl.getAttribute("data-cc-square-close-hwnd");
        if (closeHwnd) {
          const closeChip = this.focusedEl.querySelector("[data-cc-close-hwnd]");
          if (closeChip) {
            closeChip.click();
            return;
          }
        }
        const manageGameId = this.focusedEl.getAttribute("data-cc-square-manage-id");
        if (manageGameId) {
          this.hud.openGameManageModal(manageGameId);
          return;
        }
        const friendId = this.focusedEl.getAttribute("data-cc-call-friend");
        if (friendId) {
          const friend = this.bridge.snapshot.friends.find((f) => f.id === friendId);
          if (friend) {
            if (friend.isGroup) {
              this.hud.openGroupModal(friend);
            } else {
              this.hud.openQuickModal(friend);
            }
            return;
          }
        }
      }
      sfx.mute(!this.bridge.snapshot.selfMuted);
      this.bridge.toggleSelfMute();
    }
    handleTriangle() {
      if (this.osk.isOpen()) {
        this.osk.insertSpace();
        return;
      }
      sfx.mute(!this.bridge.snapshot.selfDeafened);
      this.bridge.toggleSelfDeafen();
    }
    handleTrigger(dir) {
      const now = performance.now();
      if (now - this.lastTriggerAt < 180) {
        return;
      }
      this.lastTriggerAt = now;
      if (this.osk.isOpen()) {
        if (dir === -1) this.osk.toggleShift();
        else this.osk.toggleSymbols();
        return;
      }
      const state = this.getState();
      if (state.classicUi) {
        this.scrollActiveView(dir === -1 ? -240 : 240);
        return;
      }
      if (this.hud.isControllerStudioActive()) {
        this.hud.switchStudioSubTab(dir);
        return;
      }
      if (this.hud.getActiveTab() === "music" && this.hud.isSpotifyActive()) {
        this.hud.switchMusicView(dir);
        return;
      }
      if (this.hud.isSpotifyActive()) {
        this.hud.quickSpotifyTrigger(dir);
      }
    }
    handleBumper(dir) {
      if (this.osk.isOpen()) {
        this.moveFocus(dir === -1 ? "left" : "right");
        return;
      }
      const state = this.getState();
      if (state.classicUi) {
        const target = this.classic.cycleColumn(dir);
        if (target) this.applyFocus(target);
        return;
      }
      this.hud.switchTab(dir);
    }
    handleOptions() {
      if (this.osk.isOpen()) {
        this.osk.submit();
        return;
      }
      const state = this.getState();
      sfx.tab();
      this.onRequestClassicUi(!state.classicUi);
      window.setTimeout(() => {
        if (!this.focusedEl || !document.body.contains(this.focusedEl)) {
          this.restoreFocusByKey(null);
        }
      }, 30);
    }
    scrollActiveView(deltaY) {
      const chatPanelFeed = this.focusedEl?.closest(".cc-dm-chat-panel, .cc-server-inspector")?.querySelector(".cc-chat-feed");
      const innerList = this.focusedEl?.closest(
        ".cc-chat-feed, .cc-sp-collections, .cc-sp-tracks, .cc-sp-lyrics, [data-cc-scroll-key], .cc-games-grid, .cc-file-browser-list, .cc-sys-list, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right, .cc-studio-import-list"
      );
      const canScrollInner = innerList && innerList.scrollHeight > innerList.clientHeight + 2 && (deltaY < 0 && innerList.scrollTop > 0 || deltaY > 0 && innerList.scrollTop + innerList.clientHeight < innerList.scrollHeight - 1);
      const scroller = (canScrollInner ? innerList : null) || chatPanelFeed || this.focusedEl?.closest('.cc-main, [class*="scroller_"]') || document.querySelector(".cc-chat-feed.is-tall") || document.querySelector(".cc-main");
      if (scroller) {
        scroller.scrollBy({ top: deltaY });
      }
    }
  };

  // node_modules/@tauri-apps/api/external/tslib/tslib.es6.js
  function __classPrivateFieldGet(receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
  }
  function __classPrivateFieldSet(receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value), value;
  }

  // node_modules/@tauri-apps/api/core.js
  var _Channel_instances;
  var _Channel_onmessage;
  var _Channel_nextMessageIndex;
  var _Channel_pendingMessages;
  var _Channel_messageEndIndex;
  var _Channel_deliver;
  var _Resource_rid;
  var SERIALIZE_TO_IPC_FN = "__TAURI_TO_IPC_KEY__";
  function transformCallback(callback, once = false) {
    return window.__TAURI_INTERNALS__.transformCallback(callback, once);
  }
  var Channel = class {
    constructor(onmessage) {
      _Channel_instances.add(this);
      _Channel_onmessage.set(this, void 0);
      _Channel_nextMessageIndex.set(this, 0);
      _Channel_pendingMessages.set(this, []);
      _Channel_messageEndIndex.set(this, void 0);
      __classPrivateFieldSet(this, _Channel_onmessage, onmessage || (() => {
      }), "f");
      this.id = transformCallback((rawMessage) => {
        const index = rawMessage.index;
        if ("end" in rawMessage) {
          if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
            this.cleanupCallback();
          } else {
            __classPrivateFieldSet(this, _Channel_messageEndIndex, index, "f");
          }
          return;
        }
        const message = rawMessage.message;
        if (index == __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")) {
          __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message);
          __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
          while (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") in __classPrivateFieldGet(this, _Channel_pendingMessages, "f")) {
            const message2 = __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
            __classPrivateFieldGet(this, _Channel_instances, "m", _Channel_deliver).call(this, message2);
            delete __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f")];
            __classPrivateFieldSet(this, _Channel_nextMessageIndex, __classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") + 1, "f");
          }
          if (__classPrivateFieldGet(this, _Channel_nextMessageIndex, "f") === __classPrivateFieldGet(this, _Channel_messageEndIndex, "f")) {
            this.cleanupCallback();
          }
        } else {
          __classPrivateFieldGet(this, _Channel_pendingMessages, "f")[index] = message;
        }
      });
    }
    cleanupCallback() {
      window.__TAURI_INTERNALS__.unregisterCallback(this.id);
    }
    /**
     * The handler called for every message sent by the Rust side of this channel.
     *
     * Assigning a new handler replaces the previous one; messages that arrived
     * before a handler was set are not replayed, so set it (or pass it to the
     * constructor) before sending the channel to the backend.
     */
    set onmessage(handler) {
      __classPrivateFieldSet(this, _Channel_onmessage, handler, "f");
    }
    get onmessage() {
      return __classPrivateFieldGet(this, _Channel_onmessage, "f");
    }
    [(_Channel_onmessage = /* @__PURE__ */ new WeakMap(), _Channel_nextMessageIndex = /* @__PURE__ */ new WeakMap(), _Channel_pendingMessages = /* @__PURE__ */ new WeakMap(), _Channel_messageEndIndex = /* @__PURE__ */ new WeakMap(), _Channel_instances = /* @__PURE__ */ new WeakSet(), _Channel_deliver = function _Channel_deliver2(message) {
      try {
        __classPrivateFieldGet(this, _Channel_onmessage, "f").call(this, message);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }, SERIALIZE_TO_IPC_FN)]() {
      return `__CHANNEL__:${this.id}`;
    }
    toJSON() {
      return this[SERIALIZE_TO_IPC_FN]();
    }
  };
  async function invoke(cmd, args = {}, options) {
    return window.__TAURI_INTERNALS__.invoke(cmd, args, options);
  }
  var Resource = class {
    get rid() {
      return __classPrivateFieldGet(this, _Resource_rid, "f");
    }
    constructor(rid) {
      _Resource_rid.set(this, void 0);
      __classPrivateFieldSet(this, _Resource_rid, rid, "f");
    }
    /**
     * Destroys and cleans up this resource from memory.
     * **You should not call any method on this object anymore and should drop any reference to it.**
     *
     * @remarks Uses the `core:resources:allow-close` permission, which is part of
     * the `core:resources:default` permission set enabled by default.
     */
    async close() {
      return invoke("plugin:resources|close", {
        rid: this.rid
      });
    }
    async [(_Resource_rid = /* @__PURE__ */ new WeakMap(), Symbol.asyncDispose)]() {
      await this.close();
    }
  };

  // node_modules/@tauri-apps/plugin-process/dist-js/index.js
  async function relaunch() {
    await invoke("plugin:process|restart");
  }

  // node_modules/@tauri-apps/plugin-updater/dist-js/index.js
  var Update = class extends Resource {
    /**
     * Creates an update from the metadata returned by the backend.
     * You should not need to call this yourself, use {@linkcode check} instead.
     *
     * @param metadata The update information returned by the backend, including the resource identifier of the update.
     *
     * @example
     * ```typescript
     * import { check } from '@tauri-apps/plugin-updater';
     * // the update instance is created for you by `check`
     * const update = await check();
     * ```
     */
    constructor(metadata) {
      super(metadata.rid);
      this.available = true;
      this.currentVersion = metadata.currentVersion;
      this.version = metadata.version;
      this.date = metadata.date;
      this.body = metadata.body;
      this.rawJson = metadata.rawJson;
    }
    /**
     * Downloads the updater package. Call {@linkcode install} later to install it.
     *
     * @example
     * ```typescript
     * import { check } from '@tauri-apps/plugin-updater';
     *
     * const update = await check();
     * if (update) {
     *   let downloaded = 0;
     *   await update.download((event) => {
     *     if (event.event === 'Progress') {
     *       downloaded += event.data.chunkLength;
     *       console.log(`downloaded ${downloaded} bytes`);
     *     }
     *   });
     *   await update.install();
     * }
     * ```
     *
     * @param onEvent Callback invoked with a `Started` event when the first chunk is received, a `Progress` event for every downloaded chunk and a `Finished` event when the download completes.
     * @param options The headers and the timeout to use for the download request.
     */
    async download(onEvent, options) {
      const channel = new Channel();
      if (onEvent) {
        channel.onmessage = onEvent;
      }
      const downloadedBytesRid = await invoke("plugin:updater|download", {
        onEvent: channel,
        rid: this.rid,
        ...options,
        headers: toRustHeaders(options?.headers)
      });
      await this.downloadedBytes?.close().catch(() => {
      });
      this.downloadedBytes = new Resource(downloadedBytesRid);
    }
    /**
     * Install downloaded updater package. Must be called after {@linkcode download}.
     *
     * ## Platform-specific:
     *
     * - **Windows:** This function exits the app after launching the updater installer successfully
     * - **macOS / Linux:** You need to relaunch the app to run the newly install version
     *
     * @example
     * ```typescript
     * import { check } from '@tauri-apps/plugin-updater';
     *
     * const update = await check();
     * if (update) {
     *   await update.download();
     *   await update.install();
     * }
     * ```
     *
     * @param options Options for the installation, such as whether the Windows installer should restart the app afterwards.
     */
    async install(options) {
      if (!this.downloadedBytes) {
        throw new Error("Update.install called before Update.download");
      }
      await invoke("plugin:updater|install", {
        updateRid: this.rid,
        bytesRid: this.downloadedBytes.rid,
        ...options
      });
      this.downloadedBytes = void 0;
    }
    /**
     * Downloads the updater package and installs it
     *
     * ## Platform-specific:
     *
     * - **Windows:** This function exits the app after launching the updater installer successfully
     * - **macOS / Linux:** You need to relaunch the app to run the newly install version
     *
     * @example
     * ```typescript
     * import { check } from '@tauri-apps/plugin-updater';
     *
     * const update = await check();
     * if (update) {
     *   await update.downloadAndInstall((event) => {
     *     console.log(event.event);
     *   });
     * }
     * ```
     *
     * @param onEvent Callback invoked with a `Started` event when the first chunk is received, a `Progress` event for every downloaded chunk and a `Finished` event when the download completes.
     * @param options The headers and the timeout to use for the download request, and the installation options.
     */
    async downloadAndInstall(onEvent, options) {
      const channel = new Channel();
      if (onEvent) {
        channel.onmessage = onEvent;
      }
      await invoke("plugin:updater|download_and_install", {
        onEvent: channel,
        rid: this.rid,
        ...options,
        headers: toRustHeaders(options?.headers)
      });
    }
    /**
     * Releases the update resource and the downloaded bytes held by the backend.
     *
     * @example
     * ```typescript
     * import { check } from '@tauri-apps/plugin-updater';
     *
     * const update = await check();
     * if (update) {
     *   await update.close();
     * }
     * ```
     */
    async close() {
      await this.downloadedBytes?.close();
      await super.close();
    }
  };
  async function check(options) {
    const metadata = await invoke("plugin:updater|check", {
      ...options,
      headers: toRustHeaders(options?.headers)
    });
    return metadata ? new Update(metadata) : null;
  }
  function toRustHeaders(headers) {
    return headers ? Array.from(new Headers(headers).entries()) : void 0;
  }

  // src/controller_studio.ts
  var CURVE_LABELS = {
    linear: "Linear (1:1)",
    enhanced_precision: "Precision Aim",
    quadratic: "Quadratic",
    cubic: "Cubic Ramp",
    ease_out: "Fast Snap"
  };
  var REMAP_SOURCES = [
    { id: "south", label: "Cross / A" },
    { id: "east", label: "Circle / B" },
    { id: "west", label: "Square / X" },
    { id: "north", label: "Triangle / Y" },
    { id: "l1", label: "L1 / LB" },
    { id: "r1", label: "R1 / RB" },
    { id: "l2", label: "L2 / LT" },
    { id: "r2", label: "R2 / RT" },
    { id: "l3", label: "L3 Click" },
    { id: "r3", label: "R3 Click" },
    { id: "share", label: "Create / Back" },
    { id: "options", label: "Options / Start" },
    { id: "touch_left", label: "Touchpad Left" },
    { id: "touch_right", label: "Touchpad Right" },
    { id: "mute", label: "DualSense Mic" }
  ];
  var QUICK_KEY_CHIPS = [
    { kind: "keyboard_key", value: "F12", label: "F12" },
    { kind: "keyboard_key", value: "Enter", label: "Enter" },
    { kind: "keyboard_key", value: "Space", label: "Space" },
    { kind: "keyboard_key", value: "Escape", label: "Esc" },
    { kind: "keyboard_key", value: "Tab", label: "Tab" },
    { kind: "keyboard_key", value: "Shift", label: "Shift" },
    { kind: "mouse_button", value: "LEFT", label: "Left Click" },
    { kind: "mouse_button", value: "RIGHT", label: "Right Click" },
    { kind: "gamepad_button", value: "south", label: "Pad A" },
    { kind: "gamepad_button", value: "east", label: "Pad B" },
    { kind: "gamepad_button", value: "west", label: "Pad X" },
    { kind: "gamepad_button", value: "north", label: "Pad Y" }
  ];
  var LIGHTBAR_SWATCHES = [
    { name: "CouchCord Indigo", r: 99, g: 102, b: 241 },
    { name: "DualSense Cyan", r: 56, g: 189, b: 248 },
    { name: "Xbox Emerald", r: 34, g: 197, b: 94 },
    { name: "Crimson", r: 244, g: 63, b: 94 },
    { name: "Solar Amber", r: 245, g: 158, b: 11 },
    { name: "Pure White", r: 241, g: 245, b: 249 }
  ];
  function esc(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function escAttr(value) {
    return esc(value).replace(/'/g, "&#39;");
  }
  function evalStickCurve(x, kind) {
    const t = Math.max(0, Math.min(1, x));
    if (kind === "enhanced_precision") {
      return t < 0.35 ? t * 0.52 : 0.182 + Math.pow((t - 0.35) / 0.65, 1.35) * 0.818;
    }
    if (kind === "quadratic") return t * t;
    if (kind === "cubic") return t * t * t;
    if (kind === "ease_out") return 1 - (1 - t) * (1 - t);
    return t;
  }
  function evalStickMagnitude(rawMag, st) {
    if (rawMag <= st.innerDeadzone) return 0;
    const outer = Math.max(st.innerDeadzone + 0.05, st.outerCap);
    const norm = Math.min(1, (rawMag - st.innerDeadzone) / (outer - st.innerDeadzone));
    let curved = evalStickCurve(norm, st.curve);
    if (st.antiDeadzone > 0) {
      curved = st.antiDeadzone + curved * (1 - st.antiDeadzone);
    }
    return Math.max(0, Math.min(1, curved * st.sensitivity));
  }
  function buildCurveSvg(st) {
    const w = 220;
    const h = 150;
    const pad = 16;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;
    const pts = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const xVal = i / steps;
      const yVal = evalStickMagnitude(xVal, st);
      const px = pad + xVal * plotW;
      const py = pad + (1 - yVal) * plotH;
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    const dzX = (pad + st.innerDeadzone * plotW).toFixed(1);
    const capX = (pad + Math.min(1, st.outerCap) * plotW).toFixed(1);
    return `
    <svg viewBox="0 0 ${w} ${h}" class="cc-studio-curve-svg" aria-label="Stick Response Curve">
      <rect x="${pad}" y="${pad}" width="${plotW}" height="${plotH}" rx="4" fill="rgba(15,23,42,0.72)" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>
      <line x1="${pad}" y1="${pad + plotH}" x2="${pad + plotW}" y2="${pad}" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3 3" stroke-width="1"/>
      <line x1="${dzX}" y1="${pad}" x2="${dzX}" y2="${pad + plotH}" stroke="rgba(245,158,11,0.55)" stroke-dasharray="2 2" stroke-width="1"/>
      <line x1="${capX}" y1="${pad}" x2="${capX}" y2="${pad + plotH}" stroke="rgba(56,189,248,0.45)" stroke-dasharray="2 2" stroke-width="1"/>
      <polyline fill="none" stroke="#6366f1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(" ")}"/>
    </svg>
  `;
  }
  function buildStickScopeSvg(side, st, rawX, rawY, shapedX, shapedY) {
    const cx = 64;
    const cy = 64;
    const radius = 50;
    const dzR = Math.max(2, st.innerDeadzone * radius);
    const capR = Math.max(dzR + 3, Math.min(1, st.outerCap) * radius);
    const rawPx = cx + rawX * radius;
    const rawPy = cy + rawY * radius;
    const shpPx = cx + shapedX * radius;
    const shpPy = cy + shapedY * radius;
    return `
    <div class="cc-studio-scope-card">
      <div class="cc-studio-scope-head">
        <span>${side === "left" ? "Left Stick" : "Right Stick"}</span>
        <span class="cc-studio-mono" data-cc-studio-coords="${side}">
          (${shapedX.toFixed(2)}, ${shapedY.toFixed(2)})
        </span>
      </div>
      <svg viewBox="0 0 128 128" class="cc-studio-scope-svg" aria-label="${side} stick live scope">
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.24)" stroke-width="1.2"/>
        <circle cx="${cx}" cy="${cy}" r="${capR.toFixed(1)}" fill="none" stroke="rgba(56,189,248,0.28)" stroke-dasharray="3 3" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="${dzR.toFixed(1)}" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.48)" stroke-width="1"/>
        <line x1="${cx - radius}" y1="${cy}" x2="${cx + radius}" y2="${cy}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
        <line x1="${cx}" y1="${cy - radius}" x2="${cx}" y2="${cy + radius}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
        <circle data-cc-studio-raw-dot="${side}" cx="${rawPx.toFixed(1)}" cy="${rawPy.toFixed(1)}" r="3.5" fill="rgba(148,163,184,0.65)"/>
        <circle data-cc-studio-shaped-dot="${side}" cx="${shpPx.toFixed(1)}" cy="${shpPy.toFixed(1)}" r="5" fill="${side === "left" ? "#6366f1" : "#38bdf8"}" stroke="#ffffff" stroke-width="1.4"/>
      </svg>
    </div>
  `;
  }
  function renderStepperRow(opts) {
    return `
    <div class="cc-studio-tune-row"
         data-cc-focusable="true"
         data-cc-focus-key="${escAttr(opts.focusKey)}"
         data-cc-studio-step="${escAttr(opts.field)}"
         title="D-Pad Left/Right or \u2212/+ adjusts value">
      <div class="cc-studio-tune-meta">
        <div class="cc-studio-tune-title">${esc(opts.label)}</div>
        ${opts.sub ? `<div class="cc-studio-tune-sub">${esc(opts.sub)}</div>` : ""}
      </div>
      <div class="cc-slider-controls">
        <button type="button" class="cc-mini-btn" data-cc-studio-field="${escAttr(opts.field)}" data-cc-studio-dir="-1" data-cc-studio-delta="${opts.stepDown}" aria-label="Decrease ${escAttr(opts.label)}">\u2212</button>
        <span class="cc-vol-val cc-studio-mono">${esc(opts.valueLabel)}</span>
        <button type="button" class="cc-mini-btn" data-cc-studio-field="${escAttr(opts.field)}" data-cc-studio-dir="1" data-cc-studio-delta="${opts.stepUp}" aria-label="Increase ${escAttr(opts.label)}">+</button>
      </div>
    </div>
  `;
  }
  function renderToggleChip(focusKey, label, sub, active, toggleField) {
    return `
    <button type="button"
            class="cc-studio-toggle-row ${active ? "is-on" : ""}"
            data-cc-focusable="true"
            data-cc-focus-key="${escAttr(focusKey)}"
            data-cc-studio-toggle="${escAttr(toggleField)}"
            aria-pressed="${active ? "true" : "false"}">
      <div class="cc-studio-tune-meta">
        <div class="cc-studio-tune-title">${esc(label)}</div>
        <div class="cc-studio-tune-sub">${esc(sub)}</div>
      </div>
      <span class="cc-console-switch ${active ? "is-on" : ""}">
        <span class="cc-console-switch-knob"></span>
      </span>
    </button>
  `;
  }
  function renderTriggerBlock(side, trig, liveVal) {
    const pct = Math.round(Math.max(0, Math.min(1, liveVal)) * 100);
    const label = side === "l2" ? "L2 / Left Trigger" : "R2 / Right Trigger";
    return `
    <div class="cc-studio-subcard">
      <div class="cc-studio-trig-head">
        <strong>${label}</strong>
        <span class="cc-studio-mono" data-cc-studio-trig-val="${side}">${pct}%</span>
      </div>
      <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-trig="${side}" style="width:${pct}%"></div></div>
      ${renderStepperRow({
      focusKey: `studio-${side}-dz`,
      label: "Deadzone",
      valueLabel: `${Math.round(trig.deadzone * 100)}%`,
      field: `${side}.deadzone`,
      stepDown: -0.02,
      stepUp: 0.02
    })}
      ${renderStepperRow({
      focusKey: `studio-${side}-cap`,
      label: "Max Cap",
      valueLabel: `${Math.round(trig.maxCap * 100)}%`,
      field: `${side}.maxCap`,
      stepDown: -0.05,
      stepUp: 0.05
    })}
      ${renderStepperRow({
      focusKey: `studio-${side}-sens`,
      label: "Sensitivity",
      valueLabel: `${trig.sensitivity.toFixed(2)}x`,
      field: `${side}.sensitivity`,
      stepDown: -0.1,
      stepUp: 0.1
    })}
      ${renderToggleChip(
      `studio-${side}-hair`,
      "Hair Trigger",
      "100% instant actuation right past deadzone",
      trig.hairTrigger,
      `${side}.hairTrigger`
    )}
    </div>
  `;
  }
  function renderCurvesSubTab(ctx, profile) {
    const side = ctx.stickSide;
    const st = side === "left" ? profile.leftStick : profile.rightStick;
    const pad = ctx.nativePad;
    const rawLx = pad?.lx ?? 0;
    const rawLy = pad?.ly ?? 0;
    const rawRx = pad?.rx ?? 0;
    const rawRy = pad?.ry ?? 0;
    const shpLx = pad?.shapedLx ?? rawLx;
    const shpLy = pad?.shapedLy ?? rawLy;
    const shpRx = pad?.shapedRx ?? rawRx;
    const shpRy = pad?.shapedRy ?? rawRy;
    return `
    <div class="cc-studio-section">
      <div class="cc-studio-row-between">
        <div class="cc-studio-seg-group" role="group" aria-label="Target Stick">
          <button type="button"
                  class="cc-btn cc-btn-sm ${side === "left" ? "cc-btn-primary" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-stick-left"
                  data-cc-studio-stick="left">
            Left Stick
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm ${side === "right" ? "cc-btn-primary" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-stick-right"
                  data-cc-studio-stick="right">
            Right Stick
          </button>
        </div>
        <button type="button"
                class="cc-btn cc-btn-sm"
                data-cc-focusable="true"
                data-cc-focus-key="studio-reset-sticks"
                data-cc-action="studio-reset-stick">
          Reset ${side === "left" ? "Left" : "Right"} Defaults
        </button>
      </div>

      <div class="cc-studio-visual-grid">
        <div class="cc-studio-scopes-pair">
          ${buildStickScopeSvg("left", profile.leftStick, rawLx, rawLy, shpLx, shpLy)}
          ${buildStickScopeSvg("right", profile.rightStick, rawRx, rawRy, shpRx, shpRy)}
        </div>
        <div class="cc-studio-curve-card">
          <div class="cc-studio-scope-head">
            <span>Response Curve (${side === "left" ? "L" : "R"})</span>
            <span class="cc-studio-mono">${esc(CURVE_LABELS[st.curve])}</span>
          </div>
          ${buildCurveSvg(st)}
        </div>
      </div>

      <div class="cc-studio-curve-presets">
        ${Object.keys(CURVE_LABELS).map(
      (k) => `
          <button type="button"
                  class="cc-btn cc-btn-sm ${st.curve === k ? "cc-btn-primary" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-curve-${k}"
                  data-cc-studio-curve="${k}">
            ${esc(CURVE_LABELS[k])}
          </button>
        `
    ).join("")}
      </div>

      <div class="cc-studio-two-col">
        ${renderStepperRow({
      focusKey: "studio-st-inner",
      label: "Inner Deadzone",
      sub: "Eliminates stick drift at rest",
      valueLabel: `${Math.round(st.innerDeadzone * 100)}%`,
      field: `stick.${side}.innerDeadzone`,
      stepDown: -0.01,
      stepUp: 0.01
    })}
        ${renderStepperRow({
      focusKey: "studio-st-outer",
      label: "Outer Cap",
      sub: "Max radial saturation threshold",
      valueLabel: `${Math.round(st.outerCap * 100)}%`,
      field: `stick.${side}.outerCap`,
      stepDown: -0.02,
      stepUp: 0.02
    })}
        ${renderStepperRow({
      focusKey: "studio-st-anti",
      label: "Anti-Deadzone",
      sub: "Counteracts large in-game deadzones",
      valueLabel: `${Math.round(st.antiDeadzone * 100)}%`,
      field: `stick.${side}.antiDeadzone`,
      stepDown: -0.02,
      stepUp: 0.02
    })}
        ${renderStepperRow({
      focusKey: "studio-st-axial",
      label: "Axial Cardinal Snap",
      sub: "Snaps slight off-axis movement to X/Y",
      valueLabel: `${Math.round(st.axialSnap * 100)}%`,
      field: `stick.${side}.axialSnap`,
      stepDown: -0.02,
      stepUp: 0.02
    })}
        ${renderStepperRow({
      focusKey: "studio-st-sens",
      label: "Stick Sensitivity",
      sub: "Output slope multiplier",
      valueLabel: `${st.sensitivity.toFixed(2)}x`,
      field: `stick.${side}.sensitivity`,
      stepDown: -0.05,
      stepUp: 0.05
    })}
        ${renderToggleChip(
      "studio-st-inverty",
      "Invert Y Axis",
      "Flips vertical output for flight or classic aim",
      st.invertY,
      `stick.${side}.invertY`
    )}
      </div>

      <div class="cc-studio-two-col">
        ${renderTriggerBlock("l2", profile.l2, pad?.l2 ?? 0)}
        ${renderTriggerBlock("r2", profile.r2, pad?.r2 ?? 0)}
      </div>
    </div>
  `;
  }
  function formatRuleSummary(profile, source) {
    const rule = profile.mappings.find((m) => m.source === source);
    if (!rule) return "Native Default";
    if (rule.targetKind === "unbound") return "Unbound (Muted)";
    if (rule.targetKind === "macro") {
      const mac = profile.macros.find((m) => m.id === rule.macroId || m.id === rule.targetValue);
      return mac ? `Macro: ${mac.name}` : "Macro";
    }
    if (rule.targetKind === "keyboard_key") return `Key: ${rule.targetValue}`;
    if (rule.targetKind === "mouse_button") return `Mouse: ${rule.targetValue}`;
    return `Pad: ${rule.targetValue}`;
  }
  function renderMappingSubTab(ctx, profile) {
    const captureSource = ctx.captureSource;
    const macroList = profile.macros;
    const editMacro = macroList.find((m) => m.id === ctx.macroEditId) || macroList[0] || null;
    const pad = ctx.nativePad;
    const tpX = Math.round((pad?.touchX ?? 0.5) * 100);
    const tpY = Math.round((pad?.touchY ?? 0.5) * 100);
    const tpModeLabels = {
      touch_mouse: "Touch Mouse + Scroll",
      zone_buttons: "Left/Right Zone Buttons",
      passthrough: "Native Passthrough"
    };
    const gyroTriggers = {
      air_mouse_only: "Air Mouse Chord Only",
      always_on: "Always Active",
      hold_l2: "While Holding L2",
      hold_r1: "While Holding R1"
    };
    const macroModes = {
      on_press: "Run Once on Press",
      while_held: "Repeat While Held",
      toggle: "Toggle On/Off"
    };
    return `
    <div class="cc-studio-section">
      ${captureSource ? `
        <div class="cc-studio-capture-banner">
          <div>
            <strong>Capturing Binding for ${esc(REMAP_SOURCES.find((s) => s.id === captureSource)?.label || captureSource)}</strong>
            <div class="cc-studio-tune-sub">Press any physical keyboard key now, click a chip below, or press Circle / Esc to cancel.</div>
          </div>
          <div class="cc-studio-capture-chips">
            ${QUICK_KEY_CHIPS.map(
      (chip, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-chip-${idx}"
                      data-cc-studio-bind-kind="${chip.kind}"
                      data-cc-studio-bind-val="${escAttr(chip.value)}">
                ${esc(chip.label)}
              </button>
            `
    ).join("")}
            ${macroList.map(
      (mac, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-chip-mac-${idx}"
                      data-cc-studio-bind-kind="macro"
                      data-cc-studio-bind-val="${escAttr(mac.id)}">
                Macro: ${esc(mac.name)}
              </button>
            `
    ).join("")}
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-danger"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-chip-unbind"
                    data-cc-studio-bind-kind="unbound"
                    data-cc-studio-bind-val="">
              Unbind
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-chip-clear"
                    data-cc-studio-clear-rule="${escAttr(captureSource)}">
              Reset Native
            </button>
          </div>
        </div>
      ` : ""}

      <div class="cc-studio-subcard">
        <div class="cc-studio-row-between">
          <div>
            <strong>Button &amp; Input Remapper</strong>
            <div class="cc-studio-tune-sub">Map any button to keyboard keys, mouse clicks, gamepad inputs, or macros.</div>
          </div>
        </div>
        <div class="cc-studio-remap-grid">
          ${REMAP_SOURCES.map((src) => {
      const summary = formatRuleSummary(profile, src.id);
      const isCustom = summary !== "Native Default";
      const isCapturing = captureSource === src.id;
      return `
              <button type="button"
                      class="cc-studio-remap-row ${isCustom ? "is-custom" : ""} ${isCapturing ? "is-capturing" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-map-${escAttr(src.id)}"
                      data-cc-studio-capture="${escAttr(src.id)}">
                <span class="cc-studio-remap-src">${esc(src.label)}</span>
                <span class="cc-studio-remap-dst">${isCapturing ? "Press Key..." : esc(summary)}</span>
              </button>
            `;
    }).join("")}
        </div>
      </div>

      <div class="cc-studio-two-col">
        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Macros (${macroList.length})</strong>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-macro-add"
                    data-cc-action="studio-macro-add">
              + New Macro
            </button>
          </div>
          ${macroList.length === 0 ? '<div class="cc-empty-inline">No macros in this profile yet. Create one to automate multi-key or timed combos.</div>' : `
            <div class="cc-studio-macro-list">
              ${macroList.map(
      (m) => `
                <div class="cc-studio-macro-item ${editMacro?.id === m.id ? "is-active" : ""}">
                  <button type="button"
                          class="cc-studio-macro-select"
                          data-cc-focusable="true"
                          data-cc-focus-key="studio-mac-sel-${escAttr(m.id)}"
                          data-cc-studio-macro-sel="${escAttr(m.id)}">
                    <strong>${esc(m.name)}</strong>
                    <span>${esc(macroModes[m.mode])} \u2022 ${m.steps.length} steps</span>
                  </button>
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-btn-danger"
                          data-cc-focusable="true"
                          data-cc-focus-key="studio-mac-del-${escAttr(m.id)}"
                          data-cc-studio-macro-del="${escAttr(m.id)}">
                    Del
                  </button>
                </div>
              `
    ).join("")}
            </div>
          `}
          ${editMacro ? `
            <div class="cc-studio-macro-editor">
              <div class="cc-studio-row-between">
                <span class="cc-studio-tune-sub">Editing: <strong>${esc(editMacro.name)}</strong></span>
                <button type="button"
                        class="cc-btn cc-btn-sm"
                        data-cc-focusable="true"
                        data-cc-focus-key="studio-mac-mode"
                        data-cc-studio-macro-mode="${escAttr(editMacro.id)}">
                  Mode: ${esc(macroModes[editMacro.mode])}
                </button>
              </div>
              <div class="cc-studio-step-list">
                ${editMacro.steps.map(
      (st, i) => `
                  <div class="cc-studio-step-pill">
                    <span>${i + 1}. ${esc(st.action)}: <strong>${esc(st.value)}</strong> (${st.delayMs}ms)</span>
                    <button type="button"
                            class="cc-mini-btn"
                            data-cc-focusable="true"
                            data-cc-focus-key="studio-step-del-${i}"
                            data-cc-studio-step-del="${editMacro.id}:${i}">\xD7</button>
                  </div>
                `
    ).join("")}
              </div>
              <div class="cc-studio-capture-chips">
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-key" data-cc-studio-mstep="${escAttr(editMacro.id)}:key_tap">+ Key Step (OSK)</button>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-click" data-cc-studio-mstep="${escAttr(editMacro.id)}:mouse_click">+ Left Click</button>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-wait" data-cc-studio-mstep="${escAttr(editMacro.id)}:wait_ms">+ Wait 50ms</button>
              </div>
            </div>
          ` : ""}
        </div>

        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Touchpad &amp; Gyro Aim</strong>
            <span class="cc-studio-mono" data-cc-studio-touch-label>${pad?.touchActive ? `${pad.touchCount} Finger (${tpX}%, ${tpY}%)` : "Touchpad Idle"}</span>
          </div>
          <div class="cc-studio-touchpad-box">
            <svg viewBox="0 0 200 90" class="cc-studio-touchpad-svg" aria-label="Touchpad live surface">
              <rect x="2" y="2" width="196" height="86" rx="10" fill="rgba(15,23,42,0.78)" stroke="rgba(148,163,184,0.24)" stroke-width="1.2"/>
              <line x1="100" y1="6" x2="100" y2="84" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3 3" stroke-width="1"/>
              <circle data-cc-studio-touch-dot cx="${Math.round(tpX * 2)}" cy="${Math.round(tpY * 0.9)}" r="8" fill="#38bdf8" opacity="${pad?.touchActive ? "0.95" : "0.18"}"/>
            </svg>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-tp-mode"
                  data-cc-action="studio-cycle-tp-mode">
            Touchpad Mode: ${esc(tpModeLabels[profile.touchpad.mode])}
          </button>
          ${renderStepperRow({
      focusKey: "studio-tp-sens",
      label: "Touchpad Pointer Speed",
      valueLabel: `${profile.touchpad.sensitivity.toFixed(2)}x`,
      field: "touchpad.sensitivity",
      stepDown: -0.1,
      stepUp: 0.1
    })}
          ${renderToggleChip("studio-tp-tap", "Tap to Left-Click", "Single finger tap clicks cursor", profile.touchpad.tapToClick, "touchpad.tapToClick")}
          ${renderToggleChip("studio-tp-scroll", "Two-Finger Scroll", "Vertical scroll wheel on touchpad", profile.touchpad.twoFingerScroll, "touchpad.twoFingerScroll")}
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-gyro-trig"
                  data-cc-action="studio-cycle-gyro-trigger">
            Gyro Aim Trigger: ${esc(gyroTriggers[profile.gyro.trigger])}
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-gyro-target"
                  data-cc-action="studio-toggle-gyro-target">
            Gyro Output: ${profile.gyro.outputTarget === "mouse" ? "Mouse Aim" : "Right Stick Aim"}
          </button>
          ${renderStepperRow({
      focusKey: "studio-gyro-sens",
      label: "Gyro Aim Sensitivity",
      valueLabel: `${profile.gyro.sensitivity.toFixed(2)}x`,
      field: "gyro.sensitivity",
      stepDown: -0.1,
      stepUp: 0.1
    })}
          ${renderToggleChip("studio-gyro-inv", "Invert Gyro Pitch (Y)", "Flips up/down tilt response", profile.gyro.invertY, "gyro.invertY")}
        </div>
      </div>
    </div>
  `;
  }
  function renderLightbarSubTab(ctx, profile) {
    const lb = profile.lightbar;
    const pad = ctx.nativePad;
    const lPct = Math.round((pad?.rumbleLeft ?? 0) / 255 * 100);
    const rPct = Math.round((pad?.rumbleRight ?? 0) / 255 * 100);
    const previewCss = `rgb(${lb.r}, ${lb.g}, ${lb.b})`;
    return `
    <div class="cc-studio-section">
      <div class="cc-studio-two-col">
        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Lightbar &amp; Sony LEDs</strong>
            <span class="cc-studio-mono">RGB(${lb.r}, ${lb.g}, ${lb.b})</span>
          </div>
          <div class="cc-studio-led-strip" style="background:${previewCss};box-shadow:0 0 18px rgba(${lb.r},${lb.g},${lb.b},0.45);"></div>
          <div class="cc-studio-swatches">
            ${LIGHTBAR_SWATCHES.map(
      (sw, idx) => `
              <button type="button"
                      class="cc-studio-swatch ${lb.r === sw.r && lb.g === sw.g && lb.b === sw.b ? "is-active" : ""}"
                      style="background:rgb(${sw.r},${sw.g},${sw.b})"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-swatch-${idx}"
                      data-cc-studio-rgb="${sw.r},${sw.g},${sw.b}"
                      title="${escAttr(sw.name)}"
                      aria-label="${escAttr(sw.name)}"></button>
            `
    ).join("")}
          </div>
          ${renderStepperRow({ focusKey: "studio-rgb-r", label: "Red Channel", valueLabel: String(lb.r), field: "lightbar.r", stepDown: -15, stepUp: 15 })}
          ${renderStepperRow({ focusKey: "studio-rgb-g", label: "Green Channel", valueLabel: String(lb.g), field: "lightbar.g", stepDown: -15, stepUp: 15 })}
          ${renderStepperRow({ focusKey: "studio-rgb-b", label: "Blue Channel", valueLabel: String(lb.b), field: "lightbar.b", stepDown: -15, stepUp: 15 })}
          ${renderToggleChip("studio-lb-bat", "Battery-Level Shift", "Shifts bar toward amber/red below 25%", lb.batteryIndicator, "lightbar.batteryIndicator")}
          ${renderToggleChip("studio-lb-pulse", "Charging Breathe Pulse", "Subtle brightness pulse over USB charge", lb.chargingPulse, "lightbar.chargingPulse")}
          ${renderToggleChip("studio-lb-leds", "Player Indicator LEDs", "Light player slot LEDs below DualSense touchpad", lb.playerLeds, "lightbar.playerLeds")}
        </div>

        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Rumble &amp; Force Feedback</strong>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-test-rumble"
                    data-cc-action="studio-test-rumble">
              ${ctx.rumbleTestActive ? "Pulsing Motors..." : "Test Rumble (360ms)"}
            </button>
          </div>
          <div class="cc-studio-tune-sub">
            Scales both native HID rumble and ViGEm XInput passback feedback sent by PC games.
          </div>
          ${renderStepperRow({
      focusKey: "studio-rumble-l",
      label: "Left Heavy Motor Scale",
      valueLabel: `${profile.rumbleLeftPct}%`,
      field: "rumbleLeftPct",
      stepDown: -10,
      stepUp: 10
    })}
          ${renderStepperRow({
      focusKey: "studio-rumble-r",
      label: "Right Light Motor Scale",
      valueLabel: `${profile.rumbleRightPct}%`,
      field: "rumbleRightPct",
      stepDown: -10,
      stepUp: 10
    })}
          <div class="cc-studio-motor-meter">
            <div class="cc-studio-trig-head"><span>Live Heavy Motor</span><span class="cc-studio-mono" data-cc-studio-rumble-lbl="left">${lPct}%</span></div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-rumble="left" style="width:${lPct}%"></div></div>
          </div>
          <div class="cc-studio-motor-meter">
            <div class="cc-studio-trig-head"><span>Live Light Motor</span><span class="cc-studio-mono" data-cc-studio-rumble-lbl="right">${rPct}%</span></div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-rumble="right" style="width:${rPct}%"></div></div>
          </div>
        </div>
      </div>
    </div>
  `;
  }
  function renderAutoProfilesSubTab(ctx, store) {
    const activeExe = ctx.nativePad?.autoSwitchedExe;
    const quickCandidates = [];
    const seen = new Set(store.autoRules.map((r) => r.matchExe.toLowerCase()));
    ctx.runningApps.forEach((app) => {
      if (app.exeName && !seen.has(app.exeName.toLowerCase())) {
        seen.add(app.exeName.toLowerCase());
        quickCandidates.push({ exe: app.exeName, title: app.title || app.exeName });
      }
    });
    ctx.gameLibrary.slice(0, 8).forEach((g) => {
      const uriPart = g.launchUri.split(/[/\\]/).pop() || "";
      const candidateExe = uriPart.toLowerCase().endsWith(".exe") ? uriPart : `${g.title.replace(/[^a-zA-Z0-9]+/g, "")}.exe`;
      if (candidateExe && !seen.has(candidateExe.toLowerCase())) {
        seen.add(candidateExe.toLowerCase());
        quickCandidates.push({ exe: candidateExe, title: g.title });
      }
    });
    return `
    <div class="cc-studio-section">
      <div class="cc-studio-subcard">
        <div class="cc-studio-row-between">
          <div>
            <strong>Foreground App &amp; Game Auto-Switching</strong>
            <div class="cc-studio-tune-sub">
              CouchCord monitors the active Windows foreground .exe and automatically switches output mode, HidHide cloaking, stick curves, and Lightbar. Returning to Desktop falls back to your Desktop Default profile.
            </div>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-auto-add-osk"
                  data-cc-action="studio-auto-add-osk">
            + Custom .exe Rule
          </button>
        </div>
        <div class="cc-studio-active-exe" data-cc-studio-active-exe>
          ${activeExe ? `Auto-Switched Active: ${esc(activeExe)}` : "Foreground Monitor Ready (Desktop Fallback Active)"}
        </div>
      </div>

      <div class="cc-studio-subcard">
        <strong>Configured Rules (${store.autoRules.length})</strong>
        ${store.autoRules.length === 0 ? '<div class="cc-empty-inline">No game auto-switch rules yet. Bind a game below or add a custom .exe.</div>' : `
          <div class="cc-studio-rules-list">
            ${store.autoRules.map((rule) => {
      const prof = store.profiles.find((p) => p.id === rule.profileId);
      return `
                  <div class="cc-studio-rule-row">
                    <div>
                      <div class="cc-studio-tune-title">${esc(rule.title || rule.matchExe)}</div>
                      <div class="cc-studio-tune-sub cc-studio-mono">${esc(rule.matchExe)}</div>
                    </div>
                    <div class="cc-sys-row-actions">
                      <button type="button"
                              class="cc-btn cc-btn-sm"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-prof-${escAttr(rule.id)}"
                              data-cc-studio-rule-cycle="${escAttr(rule.id)}">
                        Profile: ${esc(prof?.name || "Missing")}
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm ${rule.enabled ? "cc-btn-active-green" : ""}"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-tog-${escAttr(rule.id)}"
                              data-cc-studio-rule-toggle="${escAttr(rule.id)}">
                        ${rule.enabled ? "Enabled" : "Paused"}
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-btn-danger"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-del-${escAttr(rule.id)}"
                              data-cc-studio-rule-del="${escAttr(rule.id)}">
                        Remove
                      </button>
                    </div>
                  </div>
                `;
    }).join("")}
          </div>
        `}
      </div>

      ${quickCandidates.length > 0 ? `
        <div class="cc-studio-subcard">
          <strong>Quick-Bind Detected Apps &amp; Games</strong>
          <div class="cc-studio-quick-apps">
            ${quickCandidates.slice(0, 8).map(
      (item, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-qbind-${idx}"
                      data-cc-studio-quick-rule="${escAttr(item.exe)}::${escAttr(item.title)}">
                + ${esc(item.title)} (${esc(item.exe)})
              </button>
            `
    ).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;
  }
  function renderControllerStudioTab(ctx) {
    const store = ctx.store;
    if (!store) {
      return `
      <div class="cc-studio-loading">
        <div class="cc-panel">
          <div class="cc-panel-title">Controller Studio</div>
          <div class="cc-empty-inline">Loading controller engine, virtual driver status, and profiles...</div>
        </div>
      </div>
    `;
    }
    const profile = store.profiles.find((p) => p.id === store.activeProfileId) || store.profiles[0];
    const drv = ctx.driverStatus;
    const pad = ctx.nativePad;
    const isVirtual = profile.outputMode !== "passthrough";
    const needDrivers = isVirtual && drv && (!drv.vigemInstalled || profile.hidePhysicalPad && !drv.hidhideInstalled);
    const batLabel = pad && typeof pad.batteryPercent === "number" ? `${pad.charging ? "\u26A1 " : "\u{1F50B} "}${pad.batteryPercent}%` : pad?.transport || "Waiting";
    const modeCards = [
      {
        id: "passthrough",
        title: "Native Passthrough",
        sub: "0 virtual controllers \u2022 lowest RAM \u2022 full DualSense features"
      },
      {
        id: "virtual_x360",
        title: "Virtual Xbox 360",
        sub: "ViGEm XInput emulation for legacy & Game Pass titles"
      },
      {
        id: "virtual_ds4",
        title: "Virtual DualShock 4",
        sub: "Emulated DS4 with lightbar, rumble & gyro support"
      }
    ];
    const rightBody = ctx.subTab === "curves" ? renderCurvesSubTab(ctx, profile) : ctx.subTab === "mapping" ? renderMappingSubTab(ctx, profile) : ctx.subTab === "lightbar" ? renderLightbarSubTab(ctx, profile) : renderAutoProfilesSubTab(ctx, store);
    return `
    <div class="cc-studio-embedded">
      <div class="cc-studio-summary-bar">
        <div class="cc-studio-summary-pad">
          <div class="cc-studio-row-between">
            <div class="cc-studio-summary-title">Active Hardware &amp; Drivers</div>
            <span class="cc-studio-status-tag ${pad?.connected ? "is-ok" : ""}" data-cc-studio-pad-pill>
              ${pad?.connected ? `${esc(pad.kind || "Controller")} \u2022 ${esc(batLabel)}` : "No Native Pad"}
            </span>
          </div>
          <div class="cc-studio-tune-sub">
            ${esc(pad?.name || "Connect DualSense, DualShock 4, or Xbox controller")}
          </div>
          <div class="cc-studio-driver-inline">
            <span>ViGEmBus: <strong class="${drv?.vigemInstalled ? "cc-drv-ok" : "cc-drv-warn"}">${drv?.vigemInstalled ? esc(drv.vigemVersionNote || "Ready") : "Not Installed"}</strong></span>
            <span aria-hidden="true">\xB7</span>
            <span>HidHide: <strong class="${drv?.hidhideInstalled ? "cc-drv-ok" : "cc-drv-warn"}">${drv?.hidhideInstalled ? drv.hidhideActive ? `Cloaking ${drv.cloakedDeviceCount} pad` : "Ready" : "Not Installed"}</strong></span>
          </div>
          ${!drv?.vigemInstalled || !drv?.hidhideInstalled ? `
            <button type="button"
                    class="cc-btn cc-btn-primary cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-install-drivers"
                    data-cc-action="studio-install-drivers"
                    ${ctx.driverInstallBusy ? "disabled" : ""}>
              ${ctx.driverInstallBusy ? "Installing ViGEmBus + HidHide..." : "Install Virtual Drivers (ViGEmBus + HidHide)"}
            </button>
          ` : ""}
          ${needDrivers ? '<div class="cc-studio-warn-note">Selected output mode needs ViGEmBus / HidHide installed to avoid double-input.</div>' : ""}
        </div>

        <div class="cc-studio-summary-profiles">
          <div class="cc-studio-row-between">
            <div class="cc-studio-block-label">Profiles (${store.profiles.length})</div>
            ${ctx.studioSaving ? '<span class="cc-studio-tune-sub">Saving...</span>' : ""}
          </div>
          <div class="cc-studio-profile-chips">
            ${store.profiles.map(
      (p) => `
              <button type="button"
                      class="cc-studio-profile-chip ${p.id === profile.id ? "is-active" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-prof-${escAttr(p.id)}"
                      data-cc-studio-select-profile="${escAttr(p.id)}">
                <strong>${esc(p.name)}</strong>
                <span>${p.outputMode === "passthrough" ? "Passthrough" : p.outputMode === "virtual_x360" ? "X360" : "DS4"}${store.desktopProfileId === p.id ? " \xB7 Default" : ""}</span>
              </button>
            `
    ).join("")}
          </div>
          <div class="cc-studio-profile-actions-inline">
            <button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="studio-prof-new" data-cc-action="studio-prof-new">+ New</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-prof-dup" data-cc-action="studio-prof-dup">Duplicate</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-prof-desktop" data-cc-action="studio-prof-set-desktop" ${store.desktopProfileId === profile.id ? "disabled" : ""}>Set Desktop</button>
            <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="studio-prof-del" data-cc-action="studio-prof-del" ${store.profiles.length <= 1 ? "disabled" : ""}>Delete</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-open-ds4-import" data-cc-action="open-ds4-import">Import DS4Windows .xml</button>
          </div>
        </div>
      </div>

      <div class="cc-studio-output-strip">
        <div class="cc-studio-output-modes">
          ${modeCards.map(
      (m) => `
            <button type="button"
                    class="cc-studio-mode-btn ${profile.outputMode === m.id ? "is-active" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-mode-${m.id}"
                    data-cc-studio-output-mode="${m.id}">
              <strong>${esc(m.title)}</strong>
              <span>${esc(m.sub)}</span>
            </button>
          `
    ).join("")}
        </div>
        ${isVirtual ? renderToggleChip(
      "studio-hide-phys",
      "Cloak Physical Pad (HidHide)",
      "Hides raw DualSense/DS4 from games while CouchCord reads it cleanly",
      profile.hidePhysicalPad,
      "hidePhysicalPad"
    ) : '<div class="cc-studio-tune-sub">Passthrough leaves physical hardware uncloaked and uses zero virtual controllers.</div>'}
      </div>

      <div class="cc-studio-pane">
        <div class="cc-studio-subtabs">
          <span class="cc-bumper">L2</span>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === "curves" ? "cc-btn-primary" : ""}" data-cc-focusable="true" data-cc-focus-key="studio-sub-curves" data-cc-studio-subtab="curves">Curves &amp; Triggers</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === "mapping" ? "cc-btn-primary" : ""}" data-cc-focusable="true" data-cc-focus-key="studio-sub-mapping" data-cc-studio-subtab="mapping">Mapping, Macros &amp; Gyro</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === "lightbar" ? "cc-btn-primary" : ""}" data-cc-focusable="true" data-cc-focus-key="studio-sub-lightbar" data-cc-studio-subtab="lightbar">Lightbar &amp; Rumble</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === "autoprofiles" ? "cc-btn-primary" : ""}" data-cc-focusable="true" data-cc-focus-key="studio-sub-autoprofiles" data-cc-studio-subtab="autoprofiles">Auto-Profiles (.exe)</button>
          <span class="cc-bumper">R2</span>
        </div>
        ${rightBody}
      </div>
    </div>
  `;
  }
  function patchControllerStudioLiveDom(root, pad) {
    if (!pad) return;
    const cx = 64;
    const cy = 64;
    const r = 50;
    const patchStick = (side, rawX, rawY, shpX, shpY) => {
      const rawDot = root.querySelector(`[data-cc-studio-raw-dot="${side}"]`);
      if (rawDot) {
        rawDot.setAttribute("cx", (cx + rawX * r).toFixed(1));
        rawDot.setAttribute("cy", (cy + rawY * r).toFixed(1));
      }
      const shpDot = root.querySelector(`[data-cc-studio-shaped-dot="${side}"]`);
      if (shpDot) {
        shpDot.setAttribute("cx", (cx + shpX * r).toFixed(1));
        shpDot.setAttribute("cy", (cy + shpY * r).toFixed(1));
      }
      const coords = root.querySelector(`[data-cc-studio-coords="${side}"]`);
      if (coords) {
        coords.textContent = `(${shpX.toFixed(2)}, ${shpY.toFixed(2)})`;
      }
    };
    patchStick("left", pad.lx, pad.ly, pad.shapedLx ?? pad.lx, pad.shapedLy ?? pad.ly);
    patchStick("right", pad.rx, pad.ry, pad.shapedRx ?? pad.rx, pad.shapedRy ?? pad.ry);
    const patchTrig = (side, val) => {
      const pct = Math.round(Math.max(0, Math.min(1, val)) * 100);
      const bar = root.querySelector(`[data-cc-studio-trig="${side}"]`);
      if (bar) bar.style.width = `${pct}%`;
      const lbl = root.querySelector(`[data-cc-studio-trig-val="${side}"]`);
      if (lbl) lbl.textContent = `${pct}%`;
    };
    patchTrig("l2", pad.l2);
    patchTrig("r2", pad.r2);
    const touchDot = root.querySelector("[data-cc-studio-touch-dot]");
    const tpX = Math.round((pad.touchX ?? 0.5) * 100);
    const tpY = Math.round((pad.touchY ?? 0.5) * 100);
    if (touchDot) {
      touchDot.setAttribute("cx", String(Math.round(tpX * 2)));
      touchDot.setAttribute("cy", String(Math.round(tpY * 0.9)));
      touchDot.setAttribute("opacity", pad.touchActive ? "0.95" : "0.18");
    }
    const touchLbl = root.querySelector("[data-cc-studio-touch-label]");
    if (touchLbl) {
      touchLbl.textContent = pad.touchActive ? `${pad.touchCount} Finger (${tpX}%, ${tpY}%)` : "Touchpad Idle";
    }
    const patchRumble = (side, rawByte) => {
      const pct = Math.round(Math.max(0, Math.min(255, rawByte)) / 255 * 100);
      const bar = root.querySelector(`[data-cc-studio-rumble="${side}"]`);
      if (bar) bar.style.width = `${pct}%`;
      const lbl = root.querySelector(`[data-cc-studio-rumble-lbl="${side}"]`);
      if (lbl) lbl.textContent = `${pct}%`;
    };
    patchRumble("left", pad.rumbleLeft ?? 0);
    patchRumble("right", pad.rumbleRight ?? 0);
    const exeEl = root.querySelector("[data-cc-studio-active-exe]");
    if (exeEl) {
      exeEl.textContent = pad.autoSwitchedExe ? `Auto-Switched Active: ${pad.autoSwitchedExe}` : "Foreground Monitor Ready (Desktop Fallback Active)";
    }
    const pillEl = root.querySelector("[data-cc-studio-pad-pill]");
    if (pillEl) {
      const batLabel = typeof pad.batteryPercent === "number" ? `${pad.charging ? "\u26A1 " : "\u{1F50B} "}${pad.batteryPercent}%` : pad.transport || "Waiting";
      pillEl.textContent = pad.connected ? `${pad.kind || "Controller"} \u2022 ${batLabel}` : "No Native Pad";
      pillEl.classList.toggle("is-ok", pad.connected);
    }
  }
  function renderDs4ImportModalHtml(args) {
    return `
    <div id="couchcord-ds4-import-modal" class="cc-modal-backdrop" role="dialog" aria-label="Import DS4Windows Profiles">
      <div class="cc-modal cc-studio-modal">
        <div class="cc-modal-title">Import DS4Windows .xml Profiles</div>
        <div class="cc-modal-sub">
          Scans %APPDATA%\\DS4Windows\\Profiles &amp; Auto Profiles.xml so you can migrate deadzones, curves, lightbar colors, keybinds, and per-game rules directly into CouchCord.
        </div>
        ${args.loading ? '<div class="cc-empty-inline">Scanning DS4Windows profile folders...</div>' : args.items.length === 0 ? '<div class="cc-empty-inline">No DS4Windows .xml profiles found in standard AppData or Documents folders.</div>' : `
          <div class="cc-studio-import-list" data-cc-scroll-key="ds4-import-list">
            ${args.items.map((item, idx) => {
      const checked = args.selectedPaths.has(item.filePath);
      const modeLabel = item.outputMode === "passthrough" ? "Passthrough" : item.outputMode === "virtual_x360" ? "Virtual X360" : "Virtual DS4";
      return `
                  <button type="button"
                          class="cc-studio-import-row ${checked ? "is-selected" : ""}"
                          role="checkbox"
                          aria-checked="${checked ? "true" : "false"}"
                          data-cc-focusable="true"
                          data-cc-focus-key="ds4-imp-${idx}"
                          data-cc-ds4-toggle-path="${escAttr(item.filePath)}">
                    <span class="cc-update-checkbox">${checked ? "\u2713" : ""}</span>
                    <div class="cc-studio-import-meta">
                      <strong>${esc(item.name)}</strong>
                      <span>${esc(modeLabel)} \u2022 ${item.mappedRules} custom bindings${item.warnings.length > 0 ? ` \u2022 ${esc(item.warnings[0])}` : ""}</span>
                    </div>
                  </button>
                `;
    }).join("")}
          </div>
        `}
        <div class="cc-modal-actions">
          <button type="button"
                  class="cc-btn cc-btn-primary"
                  data-cc-focusable="true"
                  data-cc-focus-key="ds4-imp-confirm"
                  data-cc-action="confirm-ds4-import"
                  ${args.loading || args.importing || args.selectedPaths.size === 0 ? "disabled" : ""}>
            ${args.importing ? "Importing..." : `Import Selected (${args.selectedPaths.size})`}
          </button>
          <button type="button"
                  class="cc-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="ds4-imp-cancel"
                  data-cc-action="close-ds4-import">
            Cancel (\u25CB)
          </button>
        </div>
      </div>
    </div>
  `;
  }
  function renderUninstallModalHtml(args) {
    const p = args.plan;
    return `
    <div id="couchcord-uninstall-modal" class="cc-modal-backdrop" role="dialog" aria-label="Uninstall CouchCord Completely">
      <div class="cc-modal cc-studio-modal">
        <div class="cc-modal-title">Completely Uninstall CouchCord</div>
        <div class="cc-modal-sub">
          Removes CouchCord application files, WebView caches, startup tasks, controller profiles, and releases all HidHide cloaks.
        </div>
        ${args.loading || !p ? '<div class="cc-empty-inline">Inspecting CouchCord folders, scheduled tasks, and installed drivers...</div>' : `
          <div class="cc-studio-uninstall-list">
            <div class="cc-studio-drv-row">
              <span>Application Removal</span>
              <span class="cc-drv-ok">${p.hasInstaller ? esc(p.installerKind) : "Portable Binary Self-Cleanup"}</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>HidHide Controller Cloak Release</span>
              <span class="cc-drv-ok">Always Released Safely</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>Windows Startup Scheduled Task</span>
              <span>${p.autostartTaskPresent ? "Will be removed" : "Not configured"}</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>Legacy DS4Windows Profile Sync</span>
              <span>${p.ds4ProfileSynced ? "CouchCord.xml will be removed" : "None"}</span>
            </div>
            <div class="cc-studio-uninstall-dirs">
              <div class="cc-studio-tune-sub">Data &amp; Cache Folders to Delete:</div>
              ${p.dataDirs.map((d) => `<div class="cc-studio-mono cc-studio-dir-item">${esc(d)}</div>`).join("")}
            </div>
          </div>

          <button type="button"
                  class="cc-update-opt-out"
                  role="checkbox"
                  aria-checked="${args.removeDrivers ? "true" : "false"}"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-drivers-toggle"
                  data-cc-action="toggle-uninstall-drivers">
            <span class="cc-update-checkbox">${args.removeDrivers ? "\u2713" : ""}</span>
            <span>Also uninstall ViGEmBus &amp; HidHide kernel drivers${!p.vigemInstalled && !p.hidhideInstalled ? " (currently not installed)" : ""}</span>
          </button>
        `}
        <div class="cc-modal-actions">
          <button type="button"
                  class="cc-btn cc-btn-danger"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-confirm-exec"
                  data-cc-action="execute-complete-uninstall"
                  ${args.loading || args.busy ? "disabled" : ""}>
            ${args.busy ? "Uninstalling..." : "Uninstall Everything Now (\u2715)"}
          </button>
          <button type="button"
                  class="cc-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-cancel"
                  data-cc-action="close-uninstall-modal"
                  ${args.busy ? "disabled" : ""}>
            Cancel (\u25CB)
          </button>
        </div>
      </div>
    </div>
  `;
  }

  // src/hud.ts
  var sysIpc = ipc;
  function safeStorageGet(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  function safeStorageSet(key, val) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(key, val);
      }
    } catch {
    }
  }
  var QUICK_PRESETS = [
    "Hopping on in 5! \u{1F3AE}",
    "Join voice? \u{1F3A7}",
    "Invite me to lobby! \u{1F680}",
    "GGs, great run! \u{1F525}"
  ];
  var ICONS = {
    gamepad: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="11" x2="10" y2="11"/><line x1="8" y1="9" x2="8" y2="13"/><line x1="15" y1="12" x2="15.01" y2="12"/><line x1="18" y1="10" x2="18.01" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>',
    radio: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>',
    users: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    grid: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    volume: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    mic: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    headphones: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>',
    volumeX: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
    cpu: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>',
    music: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    settings: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
    user: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
  };
  var SVG_SQUARE = '<svg viewBox="0 0 14 14" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.2" width="9.6" height="9.6" rx="1.6"/></svg>';
  var CouchCordHud = class {
    root;
    backdropEl;
    headerEl;
    mainEl;
    footerEl;
    toastsEl;
    modalSlotEl;
    theaterBarEl;
    bridge;
    osk;
    visible = false;
    activeTab = "hub";
    selectedGuildId = null;
    quickPingTarget = null;
    groupModalTargetId = null;
    dmActionTargetId = null;
    dmChatTargetId = null;
    friendsFilter = "recent";
    groupPickerMode = null;
    groupPickerSelected = /* @__PURE__ */ new Set();
    soundboardModalOpen = false;
    activeMessageTarget = null;
    lightboxImageUrl = null;
    confirmModal = null;
    guideModalOpen = false;
    onboardingCompleted = true;
    systemSnap = null;
    syncedControllers = null;
    gameLibrary = [];
    gameLibraryLoading = false;
    gameCovers = /* @__PURE__ */ new Map();
    gameCoversLoading = false;
    attemptedWebCovers = /* @__PURE__ */ new Set();
    gameCoverRefreshingId = null;
    customGameModalOpen = false;
    customGameTitle = "";
    customGameExePath = "";
    customGameListing = null;
    customGameBrowseLoading = false;
    customGameSubmitting = false;
    customGameError = "";
    gameManageTargetId = null;
    spotifySnap = null;
    spotifyFilter = "all";
    spotifyRecentSearches = [];
    systemRefreshTimer = null;
    systemRefreshIntervalMs = 0;
    bgOpacity = 0.58;
    ramSaver = true;
    ecoSuspendMinutes = 3;
    autoOsk = true;
    spotifyNowPlayingToast = true;
    spotifyAutoUnloadMinutes = 10;
    preferredAudioOutputId = null;
    preferredAudioInputId = null;
    audioHijackGuard = true;
    disableUpdatePrompts = false;
    persistedSettingsLoaded = false;
    updateCheckStarted = false;
    updateCheckManual = false;
    updatePromptRequested = false;
    updatePromptDismissed = false;
    updateState = "idle";
    updateError = "";
    updateDownloadPercent = null;
    updateLastProgressRender = 0;
    availableUpdate = null;
    pipPerfOverlay = false;
    voiceDucking = false;
    oobeStep = 0;
    couchShellMode = false;
    tvSafeZonePct = 0;
    uiScalePct = 100;
    gyroSensitivity = 1;
    gyroInvertY = false;
    gyroBias = { x: 0, y: 0, z: 0 };
    gyroCalibrating = false;
    gyroStatusMsg = "";
    nativePad = null;
    controllerStore = null;
    driverStatus = null;
    driverInstallBusy = false;
    studioSubTab = "curves";
    studioStickSide = "left";
    studioCaptureSource = null;
    studioMacroEditId = null;
    studioSaving = false;
    settingsCategory = "controller";
    ds4ImportModalOpen = false;
    ds4ScanLoading = false;
    ds4ScanItems = [];
    ds4SelectedPaths = /* @__PURE__ */ new Set();
    ds4Importing = false;
    uninstallModalOpen = false;
    uninstallLoading = false;
    uninstallPlan = null;
    uninstallRemoveDrivers = false;
    uninstallBusy = false;
    rumbleTestActive = false;
    toasts = [];
    lowBatteryNotifiedKeys = /* @__PURE__ */ new Set();
    gamepadStatus = { connected: false, name: "" };
    lastFocusedKey = null;
    preModalFocusKey = null;
    preDmChatFocusKey = null;
    autoScannedGuildIds = /* @__PURE__ */ new Set();
    lastRenderSig = "";
    lastHeaderSig = "";
    lastFooterSig = "";
    lastMainSig = "";
    lastTabStageKey = "";
    lastModalKey = "none";
    lastTheaterKey = "";
    lastFeedKey = "";
    hadIncomingCall = false;
    hideAnimTimer = null;
    enterAnimTimer = null;
    displayCountdown = 0;
    displayCountdownTimer = null;
    sysVolDebounce = { output: null, input: null };
    sysVolHoldUntil = { output: 0, input: 0 };
    sysMuteHoldUntil = { output: 0, input: 0 };
    gameChatBalance = 0;
    gameChatDebounce = null;
    appVolDebounce = /* @__PURE__ */ new Map();
    appVolHoldUntil = /* @__PURE__ */ new Map();
    appMuteHoldUntil = /* @__PURE__ */ new Map();
    spVolDebounce = null;
    spVolHoldUntil = 0;
    spSeekDebounce = null;
    spSeekHoldUntil = 0;
    onFocusRestore = null;
    onRequestClassicUi = null;
    onRequestDismiss = null;
    onPerfOverlayChange = null;
    onVoiceDuckingChange = null;
    lastSnapshot;
    constructor(bridge, osk) {
      this.bridge = bridge;
      this.osk = osk;
      this.lastSnapshot = bridge.snapshot;
      const savedOp = Number(safeStorageGet("couchcord.bg_opacity.v1") || "0.58");
      if (Number.isFinite(savedOp)) {
        this.bgOpacity = Math.max(0.15, Math.min(0.95, savedOp));
      }
      const savedRam = safeStorageGet("couchcord.ram_saver.v1");
      if (savedRam !== null) this.ramSaver = savedRam !== "false";
      const savedEco = Number(safeStorageGet("couchcord.eco_minutes.v1") || "3");
      if (Number.isFinite(savedEco)) this.ecoSuspendMinutes = savedEco;
      const savedSafe = Number(safeStorageGet("couchcord.safe_zone.v1") || "0");
      if (Number.isFinite(savedSafe)) {
        this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, savedSafe)) * 10) / 10;
      }
      const savedScale = Number(safeStorageGet("couchcord.ui_scale.v1") || "100");
      if (Number.isFinite(savedScale)) {
        this.uiScalePct = Math.round(Math.max(90, Math.min(135, savedScale)));
      }
      this.applyDisplayCalibrationVars();
      try {
        const savedSearches = JSON.parse(safeStorageGet("couchcord.sp_searches.v1") || "[]");
        if (Array.isArray(savedSearches)) {
          this.spotifyRecentSearches = savedSearches.filter((s) => typeof s === "string").slice(0, 6);
        }
      } catch {
        this.spotifyRecentSearches = [];
      }
      this.root = document.createElement("div");
      this.root.id = "couchcord-root";
      this.root.className = "cc-hud hidden";
      this.backdropEl = document.createElement("div");
      this.backdropEl.className = "cc-backdrop";
      this.headerEl = document.createElement("header");
      this.headerEl.className = "cc-header";
      this.mainEl = document.createElement("main");
      this.mainEl.className = "cc-main";
      this.footerEl = document.createElement("footer");
      this.footerEl.className = "cc-footer";
      this.toastsEl = document.createElement("div");
      this.toastsEl.id = "couchcord-toasts";
      this.toastsEl.className = "cc-toasts";
      this.modalSlotEl = document.createElement("div");
      this.modalSlotEl.id = "couchcord-modal-slot";
      this.theaterBarEl = document.createElement("div");
      this.theaterBarEl.id = "couchcord-theater-slot";
      this.backdropEl.append(
        this.theaterBarEl,
        this.headerEl,
        this.mainEl,
        this.footerEl,
        this.toastsEl,
        this.modalSlotEl
      );
      this.root.appendChild(this.backdropEl);
      document.body.appendChild(this.root);
      this.root.addEventListener("click", (e) => {
        this.handleRootClick(e);
      });
      window.addEventListener("couchcord:request-quit", () => {
        this.openQuitModal();
      });
    }
    setFocusRestoreHandler(fn) {
      this.onFocusRestore = fn;
    }
    setModeHandlers(opts) {
      this.onRequestClassicUi = opts.onClassicUi;
      this.onRequestDismiss = opts.onDismiss;
      if (opts.onPerfOverlayChange) {
        this.onPerfOverlayChange = opts.onPerfOverlayChange;
      }
      if (opts.onVoiceDuckingChange) {
        this.onVoiceDuckingChange = opts.onVoiceDuckingChange;
      }
    }
    emitAudioPrefsSync() {
      this.onPerfOverlayChange?.(this.pipPerfOverlay);
      this.onVoiceDuckingChange?.(this.voiceDucking);
      window.dispatchEvent(
        new CustomEvent("couchcord:audio-prefs", {
          detail: {
            pipPerfOverlay: this.pipPerfOverlay,
            voiceDucking: this.voiceDucking
          }
        })
      );
    }
    setLastFocusedKey(key) {
      this.lastFocusedKey = key;
    }
    getScopeElement() {
      const confirmModal = this.modalSlotEl.querySelector("#couchcord-confirm-modal");
      if (confirmModal) return confirmModal;
      const customGameModal = this.modalSlotEl.querySelector("#couchcord-custom-game-modal");
      if (customGameModal) return customGameModal;
      const lightboxModal = this.modalSlotEl.querySelector("#couchcord-lightbox-modal");
      if (lightboxModal) return lightboxModal;
      const msgModal = this.modalSlotEl.querySelector("#couchcord-msg-modal");
      if (msgModal) return msgModal;
      const sbModal = this.modalSlotEl.querySelector("#couchcord-soundboard-modal");
      if (sbModal) return sbModal;
      const gpModal = this.modalSlotEl.querySelector("#couchcord-group-picker-modal");
      if (gpModal) return gpModal;
      const guideModal = this.modalSlotEl.querySelector("#couchcord-guide-modal");
      if (guideModal) return guideModal;
      const dmModal = this.modalSlotEl.querySelector("#couchcord-dm-modal");
      if (dmModal) return dmModal;
      const groupModal = this.modalSlotEl.querySelector("#couchcord-group-modal");
      if (groupModal) return groupModal;
      const modal = this.modalSlotEl.querySelector("#couchcord-quick-modal");
      return modal || this.root;
    }
    isGroupPickerOpen() {
      return this.groupPickerMode !== null;
    }
    isSoundboardModalOpen() {
      return this.soundboardModalOpen;
    }
    isMessageModalOpen() {
      return this.activeMessageTarget !== null || this.lightboxImageUrl !== null;
    }
    isQuickModalOpen() {
      return this.quickPingTarget !== null;
    }
    isGroupModalOpen() {
      return this.groupModalTargetId !== null;
    }
    isDmModalOpen() {
      return this.dmActionTargetId !== null;
    }
    isCustomGameModalOpen() {
      return this.customGameModalOpen;
    }
    isGameManageModalOpen() {
      return this.gameManageTargetId !== null;
    }
    isConfirmModalOpen() {
      return this.confirmModal !== null;
    }
    isGuideModalOpen() {
      return this.guideModalOpen;
    }
    isDs4ImportModalOpen() {
      return this.ds4ImportModalOpen;
    }
    isUninstallModalOpen() {
      return this.uninstallModalOpen;
    }
    isStudioCapturing() {
      return this.isControllerStudioActive() && this.studioCaptureSource !== null;
    }
    cancelStudioCapture() {
      if (!this.studioCaptureSource) return;
      this.studioCaptureSource = null;
      this.render(this.lastSnapshot);
    }
    handleStudioKeyCapture(e) {
      if (!this.isStudioCapturing()) return false;
      const raw = e.key;
      if (!raw || ["Control", "Shift", "Alt", "Meta", "Dead"].includes(raw)) {
        return true;
      }
      const label = raw === " " ? "Space" : raw.length === 1 ? raw.toUpperCase() : raw;
      this.applyStudioBinding("keyboard_key", label);
      return true;
    }
    switchStudioSubTab(dir) {
      if (!this.isControllerStudioActive()) return;
      const order = ["curves", "mapping", "lightbar", "autoprofiles"];
      const idx = order.indexOf(this.studioSubTab);
      this.studioSubTab = order[(idx + dir + order.length) % order.length];
      this.studioCaptureSource = null;
      sfx.tab();
      this.lastFocusedKey = `studio-sub-${this.studioSubTab}`;
      this.render(this.lastSnapshot);
    }
    closeDs4ImportModal() {
      if (!this.ds4ImportModalOpen) return;
      this.ds4ImportModalOpen = false;
      this.ds4Importing = false;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    closeUninstallModal() {
      if (!this.uninstallModalOpen || this.uninstallBusy) return;
      this.uninstallModalOpen = false;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    isDmChatOpen() {
      return this.activeTab === "friends" && this.dmChatTargetId !== null;
    }
    clearDisplayCountdown() {
      if (this.displayCountdownTimer !== null) {
        window.clearInterval(this.displayCountdownTimer);
        this.displayCountdownTimer = null;
      }
      this.displayCountdown = 0;
    }
    closeConfirmModal() {
      if (!this.confirmModal) return;
      if (this.confirmModal.kind === "update-available" || this.confirmModal.kind === "update-voice-confirm") {
        this.updatePromptDismissed = true;
        this.updatePromptRequested = false;
      }
      this.clearDisplayCountdown();
      this.confirmModal = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    syncControllerStream() {
      const want = this.visible && (this.guideModalOpen || this.isControllerStudioActive());
      void ipc.setControllerStreamActive(want);
      if (want) {
        void ipc.getNativeControllerState().then((pad) => {
          if (pad) this.setNativeControllerState(pad);
        });
      }
    }
    openGuideModal(startStep = 0) {
      sfx.select();
      this.clearDisplayCountdown();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.confirmModal = null;
      this.oobeStep = startStep;
      this.guideModalOpen = true;
      this.lastFocusedKey = startStep === 3 ? "oobe-gyro-calibrate" : "guide-next";
      this.syncControllerStream();
      this.refreshSystemSnapshot();
      this.render(this.lastSnapshot);
    }
    closeGuideModal() {
      if (!this.guideModalOpen) return;
      this.guideModalOpen = false;
      this.onboardingCompleted = true;
      document.documentElement.classList.remove("cc-overscan-guide");
      this.syncControllerStream();
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      void sysIpc.completeOnboarding?.();
      this.render(this.lastSnapshot);
    }
    openQuitModal() {
      sfx.select();
      this.clearDisplayCountdown();
      this.guideModalOpen = false;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.preModalFocusKey = this.lastFocusedKey;
      this.confirmModal = {
        title: "Close CouchCord?",
        subtitle: "Quit exits CouchCord completely, or choose Hide to Tray to keep background notifications.",
        confirmLabel: "Quit CouchCord (\u2715)",
        altLabel: "Hide to Tray",
        kind: "quit-couchcord"
      };
      this.lastFocusedKey = "confirm-primary";
      if (this.visible) {
        this.render(this.lastSnapshot);
      }
    }
    applyPersistedSettings(cfg) {
      this.ramSaver = Boolean(cfg.ramSaver);
      this.ecoSuspendMinutes = typeof cfg.ecoSuspendMinutes === "number" && Number.isFinite(cfg.ecoSuspendMinutes) ? cfg.ecoSuspendMinutes : 3;
      if (typeof cfg.autoOsk === "boolean") {
        this.autoOsk = cfg.autoOsk;
      }
      if (typeof cfg.spotifyNowPlayingToast === "boolean") {
        this.spotifyNowPlayingToast = cfg.spotifyNowPlayingToast;
      }
      if (typeof cfg.spotifyAutoUnloadMinutes === "number") {
        this.spotifyAutoUnloadMinutes = cfg.spotifyAutoUnloadMinutes;
      }
      if (cfg.preferredAudioOutputId !== void 0) {
        this.preferredAudioOutputId = cfg.preferredAudioOutputId ?? null;
      }
      if (cfg.preferredAudioInputId !== void 0) {
        this.preferredAudioInputId = cfg.preferredAudioInputId ?? null;
      }
      if (typeof cfg.audioHijackGuard === "boolean") {
        this.audioHijackGuard = cfg.audioHijackGuard;
      }
      if (typeof cfg.pipPerfOverlay === "boolean") {
        this.pipPerfOverlay = cfg.pipPerfOverlay;
      }
      if (typeof cfg.voiceDucking === "boolean") {
        this.voiceDucking = cfg.voiceDucking;
      }
      if (typeof cfg.disableUpdatePrompts === "boolean") {
        this.disableUpdatePrompts = cfg.disableUpdatePrompts;
      }
      if (typeof cfg.couchShellMode === "boolean") {
        this.couchShellMode = cfg.couchShellMode;
      }
      if (typeof cfg.tvSafeZonePct === "number" && Number.isFinite(cfg.tvSafeZonePct)) {
        this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, cfg.tvSafeZonePct)) * 10) / 10;
      }
      if (typeof cfg.uiScalePct === "number" && Number.isFinite(cfg.uiScalePct)) {
        this.uiScalePct = Math.round(Math.max(90, Math.min(135, cfg.uiScalePct)));
      }
      this.applyDisplayCalibrationVars();
      if (typeof cfg.gyroSensitivity === "number" && Number.isFinite(cfg.gyroSensitivity)) {
        this.gyroSensitivity = Math.round(Math.max(0.4, Math.min(2.5, cfg.gyroSensitivity)) * 10) / 10;
      }
      if (typeof cfg.gyroInvertY === "boolean") {
        this.gyroInvertY = cfg.gyroInvertY;
      }
      if (typeof cfg.gyroBiasX === "number" && typeof cfg.gyroBiasY === "number" && typeof cfg.gyroBiasZ === "number") {
        this.gyroBias = { x: cfg.gyroBiasX, y: cfg.gyroBiasY, z: cfg.gyroBiasZ };
      }
      this.persistedSettingsLoaded = true;
      this.emitAudioPrefsSync();
      if (typeof cfg.onboardingCompleted === "boolean") {
        this.onboardingCompleted = cfg.onboardingCompleted;
        if (!cfg.onboardingCompleted && !this.guideModalOpen) {
          this.oobeStep = 0;
          this.guideModalOpen = true;
          this.lastFocusedKey = "guide-next";
          void ipc.setControllerStreamActive(true);
        }
      }
      const op = Number(cfg.bgOpacity);
      if (Number.isFinite(op)) {
        this.bgOpacity = Math.round(Math.max(0.15, Math.min(0.95, op)) * 100) / 100;
        document.documentElement.style.setProperty("--cc-bg-opacity", this.bgOpacity.toFixed(2));
      }
      if (this.visible) {
        this.render(this.lastSnapshot);
      }
      if (this.activeTab === "settings" && !this.disableUpdatePrompts && this.updateState === "idle") {
        void this.checkForUpdates();
      }
    }
    setSpotifySnapshot(sp) {
      if (sp && this.spotifySnap) {
        const now = Date.now();
        const next = { ...sp };
        if (now < this.spVolHoldUntil) {
          next.volume = this.spotifySnap.volume;
        }
        if (now < this.spSeekHoldUntil) {
          next.progressPct = this.spotifySnap.progressPct;
        }
        this.spotifySnap = next;
      } else {
        this.spotifySnap = sp;
      }
      if (this.visible && (this.activeTab === "music" || this.activeTab === "settings" || sp?.isPlaying)) {
        this.render(this.lastSnapshot);
        this.patchSpotifyProgress();
      }
    }
    patchSpotifyProgress() {
      if (!this.visible || this.activeTab !== "music" || !this.spotifySnap) return;
      const prog = Math.max(0, Math.min(100, this.spotifySnap.progressPct ?? 0));
      const fill = this.root.querySelector(".cc-sp-seek-bar .cc-telemetry-fill");
      if (fill) {
        fill.style.width = `${prog}%`;
      }
      const elapsedEl = this.root.querySelector(".cc-sp-elapsed");
      if (elapsedEl) {
        elapsedEl.textContent = this.spotifySnap.elapsedText || "0:00";
      }
      const durEl = this.root.querySelector(".cc-sp-duration");
      if (durEl) {
        durEl.textContent = this.spotifySnap.durationText || "0:00";
      }
      this.syncActiveLyricLine(true);
    }
    formatGpuTelemetryValue(hasGpu, gpuPct, gpuTempC) {
      const temp = typeof gpuTempC === "number" ? `${Math.round(gpuTempC)}\xB0C` : null;
      if (hasGpu) {
        return temp ? `${gpuPct}% \u2022 ${temp}` : `${gpuPct}%`;
      }
      return temp ?? "N/A";
    }
    patchSystemTelemetry() {
      if (!this.visible || !this.systemSnap) return;
      const sys = this.systemSnap;
      if (this.activeTab === "settings") {
        const ramPill = this.mainEl.querySelector("[data-cc-ram-pill]");
        if (ramPill) ramPill.textContent = `${sys.ramMb} MB`;
        const heroRam = this.mainEl.querySelector("[data-cc-hero-ram]");
        if (heroRam) {
          heroRam.textContent = `${sys.ramMb} MB \u2022 ${this.ramSaver ? "Eco Guard" : "Standard"}`;
        }
        return;
      }
      if (this.activeTab !== "system") return;
      const cpuPct = Math.max(0, Math.min(100, sys.cpuPercent ?? 0));
      const ramPct = Math.max(0, Math.min(100, sys.ramPercent ?? 0));
      const ramUsedGb = ((sys.ramUsedMb ?? 0) / 1024).toFixed(1);
      const ramTotalGb = ((sys.ramTotalMb ?? 0) / 1024).toFixed(1);
      const hasGpu = typeof sys.gpuPercent === "number";
      const gpuPct = hasGpu ? Math.max(0, Math.min(100, sys.gpuPercent ?? 0)) : 0;
      const gpuName = sys.gpuName || "Graphics Adapter";
      const gpuVram = typeof sys.gpuVramUsedMb === "number" && typeof sys.gpuVramTotalMb === "number" && sys.gpuVramTotalMb > 0 ? `${(sys.gpuVramUsedMb / 1024).toFixed(1)} / ${(sys.gpuVramTotalMb / 1024).toFixed(1)} GB VRAM` : gpuName;
      const applyTile = (key, valText, pct, subText) => {
        const tile = this.mainEl.querySelector(`[data-cc-telemetry-tile="${key}"]`);
        if (!tile) return;
        const valEl = tile.querySelector(".cc-telemetry-val");
        if (valEl) valEl.textContent = valText;
        const fillEl = tile.querySelector(".cc-telemetry-fill");
        if (fillEl) {
          fillEl.style.width = `${pct}%`;
          fillEl.classList.toggle("is-hot", pct >= 85);
          fillEl.classList.toggle("is-warn", pct >= 65 && pct < 85);
        }
        if (subText !== void 0) {
          const subEl = tile.querySelector(".cc-sys-sub");
          if (subEl) subEl.textContent = subText;
        }
      };
      applyTile("cpu", `${cpuPct}%`, cpuPct);
      applyTile(
        "ram",
        `${ramPct}%`,
        ramPct,
        sys.ramTotalMb ? `${ramUsedGb} / ${ramTotalGb} GB \u2022 CouchCord ${sys.ramMb} MB` : `CouchCord ${sys.ramMb} MB`
      );
      applyTile(
        "gpu",
        this.formatGpuTelemetryValue(hasGpu, gpuPct, sys.gpuTempC),
        gpuPct,
        gpuVram
      );
    }
    syncActiveLyricLine(smooth) {
      const box = this.root.querySelector(".cc-sp-lyrics");
      if (!box || !this.spotifySnap) return;
      const activeIdx = this.spotifySnap.activeLyricIndex ?? null;
      const rows = Array.from(box.querySelectorAll(".cc-sp-lyric-line"));
      rows.forEach((row, idx) => {
        const isActive = activeIdx !== null && idx === activeIdx;
        const isPassed = activeIdx !== null && idx < activeIdx;
        row.classList.toggle("is-active", isActive);
        row.classList.toggle("is-passed", isPassed);
      });
      if (activeIdx !== null && rows[activeIdx]) {
        const target = rows[activeIdx];
        const top = Math.max(0, target.offsetTop - box.clientHeight / 2 + target.offsetHeight / 2);
        if (Math.abs(box.scrollTop - top) > 4) {
          box.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
        }
      }
    }
    getActiveTab() {
      return this.activeTab;
    }
    isControllerStudioActive() {
      return this.activeTab === "settings" && this.settingsCategory === "controller";
    }
    isSpotifyActive() {
      return Boolean(this.spotifySnap?.active && !this.spotifySnap?.needsLogin);
    }
    switchMusicView(dir) {
      const order = ["home", "playlists", "liked", "queue", "search"];
      const curr = this.spotifySnap?.activeView || "home";
      const idx = order.indexOf(curr);
      const nextIdx = idx === -1 ? 0 : (idx + dir + order.length) % order.length;
      const nextView = order[nextIdx];
      this.spotifyFilter = "all";
      if (this.spotifySnap) {
        this.spotifySnap = { ...this.spotifySnap, activeView: nextView };
      }
      sfx.tab();
      this.lastFocusedKey = nextView === "search" ? "sp-search-osk" : `sp-view-${nextView}`;
      void ipc.spotifyControl("set-view", nextView);
      this.render(this.lastSnapshot);
    }
    quickSpotifyTrigger(dir) {
      if (!this.isSpotifyActive()) return;
      sfx.select();
      if (dir === -1) {
        void ipc.spotifyControl("toggle-play");
        this.pushToast(
          "Spotify Playback",
          this.spotifySnap?.isPlaying ? "Paused" : "Playing",
          "green"
        );
      } else {
        void ipc.spotifyControl("next");
        this.pushToast("Spotify Playback", "Skipped to Next Track", "green");
      }
    }
    seekSpotifyDelta(deltaPct) {
      if (!this.spotifySnap) return;
      const next = Math.max(0, Math.min(100, (this.spotifySnap.progressPct ?? 0) + deltaPct));
      this.spSeekHoldUntil = Date.now() + 1800;
      this.spotifySnap = { ...this.spotifySnap, progressPct: next };
      this.patchSpotifyProgress();
      if (this.spSeekDebounce !== null) {
        window.clearTimeout(this.spSeekDebounce);
      }
      this.spSeekDebounce = window.setTimeout(() => {
        this.spSeekDebounce = null;
        void ipc.spotifyControl("seek", null, next);
      }, 110);
    }
    recordSpotifySearch(query) {
      const clean = query.trim();
      if (!clean) return;
      this.spotifyRecentSearches = [
        clean,
        ...this.spotifyRecentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase())
      ].slice(0, 6);
      safeStorageSet("couchcord.sp_searches.v1", JSON.stringify(this.spotifyRecentSearches));
    }
    applyDisplayCalibrationVars() {
      document.documentElement.style.setProperty("--cc-safe-inset", `${this.tvSafeZonePct.toFixed(1)}%`);
      document.documentElement.style.setProperty("--cc-ui-scale", (this.uiScalePct / 100).toFixed(2));
      safeStorageSet("couchcord.safe_zone.v1", this.tvSafeZonePct.toFixed(1));
      safeStorageSet("couchcord.ui_scale.v1", String(this.uiScalePct));
    }
    setDisplayCalibration(safePct, scalePct) {
      this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, safePct)) * 10) / 10;
      this.uiScalePct = Math.round(Math.max(90, Math.min(135, scalePct)));
      this.applyDisplayCalibrationVars();
      void ipc.setDisplayCalibration(this.tvSafeZonePct, this.uiScalePct);
      this.render(this.lastSnapshot);
    }
    adjustGyroSettings(nextSens, nextInvertY) {
      this.gyroSensitivity = Math.round(Math.max(0.4, Math.min(2.5, nextSens)) * 10) / 10;
      this.gyroInvertY = nextInvertY;
      void ipc.setGyroSettings(this.gyroSensitivity, this.gyroInvertY);
      this.render(this.lastSnapshot);
    }
    setNativeControllerState(pad) {
      this.nativePad = pad;
      if (pad.connected && (!this.gamepadStatus.connected || !this.gamepadStatus.name)) {
        this.gamepadStatus = { connected: true, name: pad.name || pad.kind || "Controller" };
      }
      this.patchLiveGuideTelemetry();
      if (this.visible && this.isControllerStudioActive()) {
        patchControllerStudioLiveDom(this.mainEl, this.nativePad);
      }
    }
    loadControllerStudioData() {
      void ipc.getControllerStudioStore().then((store) => {
        if (store) {
          this.controllerStore = store;
          if (this.visible && this.activeTab === "settings") {
            this.render(this.lastSnapshot);
          }
        }
      });
      void ipc.getDriverStatus().then((drv) => {
        if (drv) {
          this.driverStatus = drv;
          if (this.visible && this.activeTab === "settings") {
            this.render(this.lastSnapshot);
          }
        }
      });
    }
    commitControllerStore(nextStore, toastMsg) {
      this.controllerStore = nextStore;
      this.studioSaving = true;
      if (this.visible) {
        this.render(this.lastSnapshot);
      }
      void ipc.saveControllerStudioStore(nextStore).then((saved) => {
        this.studioSaving = false;
        if (saved) {
          this.controllerStore = saved;
          if (toastMsg) {
            this.pushToast("Controller Studio", toastMsg, "green");
          }
        } else {
          this.pushToast("Save Failed", ipc.getLastError() || "Could not save controller profile", "rose");
        }
        window.setTimeout(() => {
          void ipc.getDriverStatus().then((drv) => {
            if (drv) {
              this.driverStatus = drv;
              if (this.visible && this.activeTab === "settings") {
                this.render(this.lastSnapshot);
              }
            }
          });
        }, 180);
        if (this.visible) {
          this.render(this.lastSnapshot);
        }
      });
    }
    getActiveStudioProfile() {
      if (!this.controllerStore || this.controllerStore.profiles.length === 0) return null;
      return this.controllerStore.profiles.find((p) => p.id === this.controllerStore.activeProfileId) || this.controllerStore.profiles[0];
    }
    mutateActiveProfile(mutator, toastMsg) {
      if (!this.controllerStore) return;
      const nextStore = structuredClone(this.controllerStore);
      const target = nextStore.profiles.find((p) => p.id === nextStore.activeProfileId) || nextStore.profiles[0];
      if (!target) return;
      mutator(target);
      this.commitControllerStore(nextStore, toastMsg);
    }
    adjustStudioField(field, delta) {
      const clamp = (v, lo, hi, prec = 2) => {
        const m = Math.pow(10, prec);
        return Math.round(Math.max(lo, Math.min(hi, v)) * m) / m;
      };
      this.mutateActiveProfile((p) => {
        if (field.startsWith("stick.")) {
          const [, side, key] = field.split(".");
          const st = side === "left" ? p.leftStick : p.rightStick;
          if (key === "innerDeadzone") st.innerDeadzone = clamp(st.innerDeadzone + delta, 0, 0.35);
          else if (key === "outerCap") st.outerCap = clamp(st.outerCap + delta, 0.6, 1);
          else if (key === "antiDeadzone") st.antiDeadzone = clamp(st.antiDeadzone + delta, 0, 0.3);
          else if (key === "axialSnap") st.axialSnap = clamp(st.axialSnap + delta, 0, 0.25);
          else if (key === "sensitivity") st.sensitivity = clamp(st.sensitivity + delta, 0.5, 2);
        } else if (field.startsWith("l2.") || field.startsWith("r2.")) {
          const [side, key] = field.split(".");
          const tr = side === "l2" ? p.l2 : p.r2;
          if (key === "deadzone") tr.deadzone = clamp(tr.deadzone + delta, 0, 0.35);
          else if (key === "maxCap") tr.maxCap = clamp(tr.maxCap + delta, 0.35, 1);
          else if (key === "sensitivity") tr.sensitivity = clamp(tr.sensitivity + delta, 0.5, 2);
        } else if (field === "touchpad.sensitivity") {
          p.touchpad.sensitivity = clamp(p.touchpad.sensitivity + delta, 0.4, 3);
        } else if (field === "gyro.sensitivity") {
          p.gyro.sensitivity = clamp(p.gyro.sensitivity + delta, 0.3, 3);
        } else if (field === "lightbar.r") {
          p.lightbar.r = Math.round(clamp(p.lightbar.r + delta, 0, 255, 0));
        } else if (field === "lightbar.g") {
          p.lightbar.g = Math.round(clamp(p.lightbar.g + delta, 0, 255, 0));
        } else if (field === "lightbar.b") {
          p.lightbar.b = Math.round(clamp(p.lightbar.b + delta, 0, 255, 0));
        } else if (field === "rumbleLeftPct") {
          p.rumbleLeftPct = Math.round(clamp(p.rumbleLeftPct + delta, 0, 150, 0));
        } else if (field === "rumbleRightPct") {
          p.rumbleRightPct = Math.round(clamp(p.rumbleRightPct + delta, 0, 150, 0));
        }
      });
    }
    toggleStudioField(field) {
      this.mutateActiveProfile((p) => {
        if (field === "hidePhysicalPad") p.hidePhysicalPad = !p.hidePhysicalPad;
        else if (field === "stick.left.invertY") p.leftStick.invertY = !p.leftStick.invertY;
        else if (field === "stick.right.invertY") p.rightStick.invertY = !p.rightStick.invertY;
        else if (field === "l2.hairTrigger") p.l2.hairTrigger = !p.l2.hairTrigger;
        else if (field === "r2.hairTrigger") p.r2.hairTrigger = !p.r2.hairTrigger;
        else if (field === "touchpad.tapToClick") p.touchpad.tapToClick = !p.touchpad.tapToClick;
        else if (field === "touchpad.twoFingerScroll") p.touchpad.twoFingerScroll = !p.touchpad.twoFingerScroll;
        else if (field === "gyro.invertY") p.gyro.invertY = !p.gyro.invertY;
        else if (field === "lightbar.batteryIndicator") p.lightbar.batteryIndicator = !p.lightbar.batteryIndicator;
        else if (field === "lightbar.chargingPulse") p.lightbar.chargingPulse = !p.lightbar.chargingPulse;
        else if (field === "lightbar.playerLeds") p.lightbar.playerLeds = !p.lightbar.playerLeds;
      });
    }
    applyStudioBinding(kind, value) {
      const src = this.studioCaptureSource;
      if (!src) return;
      this.studioCaptureSource = null;
      sfx.select();
      this.mutateActiveProfile((p) => {
        p.mappings = p.mappings.filter((m) => m.source !== src);
        p.mappings.push({
          source: src,
          targetKind: kind,
          targetValue: value,
          macroId: kind === "macro" ? value : null
        });
      }, `Bound ${src}`);
    }
    openDs4ImportModal() {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.ds4ImportModalOpen = true;
      this.ds4ScanLoading = true;
      this.ds4ScanItems = [];
      this.ds4SelectedPaths.clear();
      this.lastFocusedKey = "ds4-imp-cancel";
      this.render(this.lastSnapshot);
      void ipc.scanDs4WindowsProfiles().then((items) => {
        this.ds4ScanLoading = false;
        this.ds4ScanItems = items || [];
        this.ds4SelectedPaths = new Set(this.ds4ScanItems.map((x) => x.filePath));
        if (this.ds4ScanItems.length > 0) {
          this.lastFocusedKey = "ds4-imp-0";
        }
        if (this.ds4ImportModalOpen) {
          this.render(this.lastSnapshot);
        }
      });
    }
    openUninstallModal() {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.uninstallModalOpen = true;
      this.uninstallLoading = true;
      this.uninstallPlan = null;
      this.uninstallRemoveDrivers = false;
      this.uninstallBusy = false;
      this.lastFocusedKey = "uninstall-cancel";
      this.render(this.lastSnapshot);
      void ipc.inspectUninstallPlan().then((plan) => {
        this.uninstallLoading = false;
        this.uninstallPlan = plan;
        if (this.uninstallModalOpen) {
          this.render(this.lastSnapshot);
        }
      });
    }
    patchLiveGuideTelemetry() {
      if (!this.visible || !this.guideModalOpen || !this.nativePad) return;
      const modal = this.modalSlotEl.querySelector("#couchcord-guide-modal");
      if (!modal) return;
      const pad = this.nativePad;
      const metaEl = modal.querySelector("[data-cc-pad-meta]");
      if (metaEl) {
        const bat = typeof pad.batteryPercent === "number" ? `${pad.charging ? "\u26A1 " : "\u{1F50B} "}${pad.batteryPercent}%` : pad.transport || "Ready";
        metaEl.textContent = pad.connected ? `${pad.name || pad.kind} \u2022 ${pad.transport} \u2022 ${bat}` : "Press any button on your DualSense, DualShock 4, or Xbox controller";
      }
      const btns = pad.buttons >>> 0;
      modal.querySelectorAll("[data-cc-pad-btn]").forEach((el) => {
        const bit = Number(el.getAttribute("data-cc-pad-btn") || "-1");
        const active = bit >= 0 && Boolean(btns & 1 << bit);
        el.classList.toggle("is-lit", active);
      });
      const lsEl = modal.querySelector('[data-cc-pad-stick="left"]');
      if (lsEl) {
        lsEl.textContent = `L (${pad.lx.toFixed(2)}, ${pad.ly.toFixed(2)})`;
        lsEl.classList.toggle("is-lit", Math.hypot(pad.lx, pad.ly) > 0.25);
      }
      const rsEl = modal.querySelector('[data-cc-pad-stick="right"]');
      if (rsEl) {
        rsEl.textContent = `R (${pad.rx.toFixed(2)}, ${pad.ry.toFixed(2)})`;
        rsEl.classList.toggle("is-lit", Math.hypot(pad.rx, pad.ry) > 0.25);
      }
      const trigEl = modal.querySelector("[data-cc-pad-triggers]");
      if (trigEl) {
        trigEl.textContent = `L2 ${Math.round(pad.l2 * 100)}% \u2022 R2 ${Math.round(pad.r2 * 100)}%`;
        trigEl.classList.toggle("is-lit", pad.l2 > 0.1 || pad.r2 > 0.1);
      }
      const gyroEl = modal.querySelector("[data-cc-pad-gyro]");
      if (gyroEl) {
        gyroEl.textContent = pad.hasGyro ? `Gyro IMU: X ${pad.gyroX} \u2022 Y ${pad.gyroY} \u2022 Z ${pad.gyroZ}` : "XInput Pad: Right-Stick Precision Fallback Ready";
      }
    }
    setBgOpacity(next) {
      this.bgOpacity = Math.round(Math.max(0.15, Math.min(0.95, next)) * 100) / 100;
      safeStorageSet("couchcord.bg_opacity.v1", this.bgOpacity.toFixed(2));
      document.documentElement.style.setProperty("--cc-bg-opacity", this.bgOpacity.toFixed(2));
      void ipc.setBgOpacity(this.bgOpacity);
      this.render(this.lastSnapshot);
    }
    getControllers() {
      return this.syncedControllers ?? this.systemSnap?.controllers ?? [];
    }
    handleControllerBatteries(controllers) {
      for (const ctrl of controllers) {
        const key = ctrl.name || "Controller";
        if (typeof ctrl.percent === "number" && ctrl.percent <= 15 && !ctrl.charging) {
          if (!this.lowBatteryNotifiedKeys.has(key)) {
            this.lowBatteryNotifiedKeys.add(key);
            this.pushToast(
              "Controller Battery Low",
              `${key} is at ${Math.round(ctrl.percent)}% \u2014 plug in USB`,
              "rose"
            );
          }
        } else if (ctrl.charging || typeof ctrl.percent === "number" && ctrl.percent > 20) {
          this.lowBatteryNotifiedKeys.delete(key);
        }
      }
    }
    setControllers(controllers) {
      const list = Array.isArray(controllers) ? controllers : [];
      this.syncedControllers = list;
      if (this.systemSnap) {
        this.systemSnap = { ...this.systemSnap, controllers: list };
      }
      this.handleControllerBatteries(list);
      if (this.visible) {
        this.render(this.lastSnapshot);
      }
    }
    refreshSystemSnapshot() {
      void ipc.getSystemSnapshot().then((rawSys) => {
        if (!rawSys) return;
        const sys = { ...rawSys };
        const now = Date.now();
        if (this.systemSnap) {
          if (now < this.sysVolHoldUntil.output) {
            sys.defaultOutputVolume = this.systemSnap.defaultOutputVolume;
          }
          if (now < this.sysVolHoldUntil.input) {
            sys.defaultInputVolume = this.systemSnap.defaultInputVolume;
          }
          if (now < this.sysMuteHoldUntil.output) {
            sys.defaultOutputMuted = this.systemSnap.defaultOutputMuted;
          }
          if (now < this.sysMuteHoldUntil.input) {
            sys.defaultInputMuted = this.systemSnap.defaultInputMuted;
          }
          if (Array.isArray(sys.appAudioSessions) && Array.isArray(this.systemSnap.appAudioSessions)) {
            const prevByPid = new Map(this.systemSnap.appAudioSessions.map((s) => [s.pid, s]));
            sys.appAudioSessions = sys.appAudioSessions.map((s) => {
              const prev = prevByPid.get(s.pid);
              if (!prev) return s;
              const holdVol = now < (this.appVolHoldUntil.get(s.pid) ?? 0);
              const holdMute = now < (this.appMuteHoldUntil.get(s.pid) ?? 0);
              return {
                ...s,
                volume: holdVol ? prev.volume : s.volume,
                muted: holdMute ? prev.muted : s.muted
              };
            });
          }
        }
        this.systemSnap = sys;
        if (sys.preferredAudioOutputId !== void 0) {
          this.preferredAudioOutputId = sys.preferredAudioOutputId ?? null;
        }
        if (sys.preferredAudioInputId !== void 0) {
          this.preferredAudioInputId = sys.preferredAudioInputId ?? null;
        }
        if (typeof sys.audioHijackGuard === "boolean") {
          this.audioHijackGuard = sys.audioHijackGuard;
        }
        if (Array.isArray(sys.controllers)) {
          this.syncedControllers = sys.controllers;
          this.handleControllerBatteries(sys.controllers);
        }
        if (this.visible) {
          this.render(this.lastSnapshot);
        }
      });
    }
    syncSystemRefreshLoop() {
      const desiredMs = !this.visible ? 0 : this.activeTab === "system" || this.activeTab === "settings" || this.activeTab === "games" ? 4e3 : 1e4;
      if (desiredMs === 0) {
        if (this.systemRefreshTimer !== null) {
          window.clearInterval(this.systemRefreshTimer);
          this.systemRefreshTimer = null;
        }
        this.systemRefreshIntervalMs = 0;
        return;
      }
      if (this.systemRefreshTimer !== null && this.systemRefreshIntervalMs === desiredMs) {
        return;
      }
      if (this.systemRefreshTimer !== null) {
        window.clearInterval(this.systemRefreshTimer);
        this.systemRefreshTimer = null;
      }
      this.systemRefreshIntervalMs = desiredMs;
      this.refreshSystemSnapshot();
      this.systemRefreshTimer = window.setInterval(() => {
        if (this.visible) {
          this.refreshSystemSnapshot();
        }
      }, desiredMs);
    }
    closeDmChat() {
      if (!this.dmChatTargetId) return;
      this.dmChatTargetId = null;
      this.lastFocusedKey = this.preDmChatFocusKey;
      this.preDmChatFocusKey = null;
      this.render(this.lastSnapshot);
    }
    closeQuickModal() {
      if (!this.quickPingTarget) return;
      this.quickPingTarget = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    closeGroupModal() {
      if (!this.groupModalTargetId) return;
      this.groupModalTargetId = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    closeDmModal() {
      if (!this.dmActionTargetId) return;
      this.dmActionTargetId = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    openDmModal(friend) {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = friend.id;
      this.lastFocusedKey = "dm-call-btn";
      if (friend.isGroup && friend.groupMembers.length === 0) {
        this.bridge.inspectGroupMembers(friend.href || friend.id);
      }
      this.render(this.lastSnapshot);
    }
    openQuickModal(friend) {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.groupModalTargetId = null;
      this.quickPingTarget = friend;
      this.lastFocusedKey = "quick-preset-0";
      this.render(this.lastSnapshot);
    }
    openGroupModal(friend) {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = friend.id;
      this.lastFocusedKey = "group-sync-btn";
      if (friend.groupMembers.length === 0) {
        this.bridge.inspectGroupMembers(friend.href || friend.id);
      }
      this.render(this.lastSnapshot);
    }
    openGroupPicker(mode) {
      sfx.select();
      if (!this.groupModalTargetId && !this.dmActionTargetId && !this.quickPingTarget) {
        this.preModalFocusKey = this.lastFocusedKey;
      }
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.soundboardModalOpen = false;
      this.activeMessageTarget = null;
      this.lightboxImageUrl = null;
      this.groupPickerMode = mode;
      this.groupPickerSelected.clear();
      if ((this.lastSnapshot.friendsDirectory || []).length === 0) {
        this.bridge.syncFriendsDirectory("all");
      }
      this.lastFocusedKey = "gp-pick-0";
      this.render(this.lastSnapshot);
    }
    closeGroupPicker() {
      if (!this.groupPickerMode) return;
      this.groupPickerMode = null;
      this.groupPickerSelected.clear();
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    openSoundboardModal() {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.groupPickerMode = null;
      this.activeMessageTarget = null;
      this.lightboxImageUrl = null;
      this.soundboardModalOpen = true;
      this.bridge.openSoundboard?.();
      this.lastFocusedKey = (this.lastSnapshot.soundboardClips || []).length > 0 ? "sb-clip-0" : "sb-close";
      this.render(this.lastSnapshot);
    }
    closeSoundboardModal() {
      if (!this.soundboardModalOpen) return;
      this.soundboardModalOpen = false;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    openMessageModal(msg) {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.groupPickerMode = null;
      this.soundboardModalOpen = false;
      this.lightboxImageUrl = null;
      this.activeMessageTarget = msg;
      this.lastFocusedKey = "msg-act-reply";
      this.render(this.lastSnapshot);
    }
    closeMessageModal() {
      if (this.lightboxImageUrl) {
        this.lightboxImageUrl = null;
        this.lastFocusedKey = this.activeMessageTarget ? "msg-act-reply" : this.preModalFocusKey;
        if (!this.activeMessageTarget) {
          this.preModalFocusKey = null;
        }
        this.render(this.lastSnapshot);
        return;
      }
      if (!this.activeMessageTarget) return;
      this.activeMessageTarget = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    openGameManageModal(gameId) {
      const game = this.gameLibrary.find((g) => g.id === gameId);
      if (!game) return;
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.groupPickerMode = null;
      this.soundboardModalOpen = false;
      this.activeMessageTarget = null;
      this.lightboxImageUrl = null;
      this.customGameModalOpen = false;
      this.gameManageTargetId = game.id;
      this.lastFocusedKey = "gm-play";
      this.render(this.lastSnapshot);
    }
    closeGameManageModal() {
      if (!this.gameManageTargetId) return;
      this.gameManageTargetId = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    openCustomGameModal() {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.groupPickerMode = null;
      this.soundboardModalOpen = false;
      this.activeMessageTarget = null;
      this.lightboxImageUrl = null;
      this.gameManageTargetId = null;
      this.customGameModalOpen = true;
      this.customGameTitle = "";
      this.customGameExePath = "";
      this.customGameError = "";
      this.customGameSubmitting = false;
      this.lastFocusedKey = "cg-entry-0";
      this.render(this.lastSnapshot);
      this.loadDirectoryForModal(this.customGameListing?.currentPath || null);
    }
    closeCustomGameModal() {
      if (!this.customGameModalOpen) return;
      this.customGameModalOpen = false;
      this.customGameError = "";
      this.customGameSubmitting = false;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }
    deriveTitleFromPath(path) {
      const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
      const file = parts[parts.length - 1] || "";
      return file.replace(/\.(exe|lnk|url|bat|cmd)$/i, "").replace(/[._-]+/g, " ").replace(/\b(win64|win32|x64|x86|shipping|launcher)\b/gi, "").replace(/\s+/g, " ").trim();
    }
    loadDirectoryForModal(path) {
      this.customGameBrowseLoading = true;
      this.customGameError = "";
      this.render(this.lastSnapshot);
      void ipc.browseGameDirectory(path ?? null).then((listing) => {
        this.customGameBrowseLoading = false;
        if (listing) {
          this.customGameListing = listing;
          this.lastFocusedKey = listing.entries.length > 0 ? "cg-entry-0" : listing.parentPath ? "cg-parent" : "cg-osk-path";
        } else {
          this.customGameError = ipc.getLastError() || "Unable to read folder";
        }
        if (this.customGameModalOpen) {
          this.render(this.lastSnapshot);
        }
      });
    }
    submitCustomGameModal() {
      const exePath = this.customGameExePath.trim();
      if (!exePath) {
        this.customGameError = "Browse for a game executable or enter its path first.";
        sfx.nav();
        this.render(this.lastSnapshot);
        return;
      }
      if (this.customGameSubmitting) return;
      this.customGameSubmitting = true;
      this.customGameError = "";
      sfx.select();
      this.render(this.lastSnapshot);
      const titleVal = this.customGameTitle.trim() || null;
      void ipc.addCustomGame(titleVal, exePath).then((added) => {
        this.customGameSubmitting = false;
        if (!added) {
          this.customGameError = ipc.getLastError() || "Could not add game executable";
          if (this.customGameModalOpen) {
            this.render(this.lastSnapshot);
          }
          return;
        }
        this.customGameModalOpen = false;
        this.lastFocusedKey = `games-tab-go-${added.id}`;
        this.preModalFocusKey = null;
        this.pushToast(
          "Custom Game Added",
          added.hasCover ? `${added.title} \u2022 Cover Art Cached` : added.title,
          "green"
        );
        this.attemptedWebCovers.delete(added.id);
        this.gameCovers.delete(added.id);
        this.loadGameLibrary(false);
        this.render(this.lastSnapshot);
      });
    }
    onTabActivated() {
      if (this.activeTab !== "settings" && (this.confirmModal?.kind === "update-available" || this.confirmModal?.kind === "update-voice-confirm")) {
        this.closeConfirmModal();
      }
      if (this.activeTab === "friends") {
        this.bridge.ensureDmsLoaded();
        if (this.friendsFilter !== "recent") {
          this.bridge.syncFriendsDirectory(this.friendsFilter);
        }
      } else if (this.activeTab === "servers") {
        const targetGuild = this.selectedGuildId || this.lastSnapshot.servers.find((s) => s.active)?.id || this.lastSnapshot.servers[0]?.id || null;
        if (targetGuild && !this.autoScannedGuildIds.has(targetGuild)) {
          const hasVcs = this.lastSnapshot.voiceChannels.some((vc) => vc.guildId === targetGuild);
          const srv = this.lastSnapshot.servers.find((s) => s.id === targetGuild);
          if (!hasVcs && !srv?.active) {
            this.autoScannedGuildIds.add(targetGuild);
            this.bridge.selectServer(targetGuild);
          }
        }
      } else if (this.activeTab === "music") {
        void ipc.spotifyGetState().then((sp) => {
          if (sp) this.setSpotifySnapshot(sp);
        });
      } else if (this.activeTab === "settings") {
        this.loadControllerStudioData();
        if (this.availableUpdate && this.updatePromptRequested && !this.updatePromptDismissed && !this.confirmModal) {
          this.openUpdatePrompt();
        } else {
          void this.checkForUpdates();
        }
      }
      if (this.activeTab === "games" || this.activeTab === "hub" || this.isControllerStudioActive()) {
        if (this.gameLibrary.length === 0) {
          this.loadGameLibrary(false);
        } else if (this.activeTab === "games") {
          this.loadMissingGameCovers();
        }
      }
      this.syncSystemRefreshLoop();
      this.syncControllerStream();
      sfx.tab();
      this.lastFocusedKey = null;
      if (this.mainEl) {
        this.mainEl.scrollTop = 0;
      }
      this.render(this.lastSnapshot);
    }
    async checkForUpdates(manual = false) {
      if (this.activeTab !== "settings" || this.updateState === "checking") return;
      if (manual) {
        this.updatePromptRequested = true;
        this.updatePromptDismissed = false;
        this.updateCheckStarted = true;
      } else {
        if (!this.persistedSettingsLoaded || this.disableUpdatePrompts || this.updateCheckStarted) {
          return;
        }
        this.updateCheckStarted = true;
        this.updatePromptRequested = true;
      }
      this.updateCheckManual = manual;
      this.updateState = "checking";
      this.updateError = "";
      this.render(this.lastSnapshot);
      try {
        if (window.__COUCHCORD_WEB_MOCK__) {
          this.availableUpdate = null;
          this.updateState = "up-to-date";
          this.updatePromptRequested = false;
          this.updatePromptDismissed = false;
          this.updateCheckManual = false;
          this.render(this.lastSnapshot);
          return;
        }
        const update = await check({ timeout: 15e3 });
        if (this.availableUpdate && this.availableUpdate !== update) {
          await this.availableUpdate.close();
        }
        this.availableUpdate = update;
        if (update) {
          this.updateState = "available";
          if (this.activeTab === "settings" && this.updatePromptRequested) {
            this.openUpdatePrompt();
          }
        } else {
          this.updateState = "up-to-date";
          this.updatePromptRequested = false;
          this.updatePromptDismissed = false;
        }
      } catch (error) {
        this.updateState = "error";
        this.updateError = String(error instanceof Error ? error.message : error);
        this.updatePromptRequested = false;
        if (manual) {
          this.pushToast("Update Check Failed", this.updateError, "rose");
        }
      }
      this.updateCheckManual = false;
      this.render(this.lastSnapshot);
    }
    openUpdatePrompt() {
      const update = this.availableUpdate;
      if (!update || this.confirmModal) return;
      this.preModalFocusKey = this.lastFocusedKey;
      this.confirmModal = {
        title: `CouchCord ${update.version} is available`,
        subtitle: `${update.currentVersion} \u2192 ${update.version}. CouchCord will restart after the update is installed.`,
        releaseNotes: update.body || "",
        confirmLabel: "Update now",
        altLabel: "Not now",
        kind: "update-available"
      };
      this.lastFocusedKey = "confirm-primary";
      this.render(this.lastSnapshot);
    }
    toggleUpdatePrompts() {
      const previous = this.disableUpdatePrompts;
      this.disableUpdatePrompts = !previous;
      if (this.disableUpdatePrompts && this.updateState === "checking" && !this.updateCheckManual) {
        this.updatePromptRequested = false;
      }
      this.render(this.lastSnapshot);
      void ipc.setDisableUpdatePrompts(this.disableUpdatePrompts).then((saved) => {
        if (saved !== this.disableUpdatePrompts) {
          this.disableUpdatePrompts = previous;
          this.pushToast(
            "Update Preference Not Saved",
            ipc.getLastError() || "Could not save update preferences",
            "rose"
          );
          this.render(this.lastSnapshot);
          return;
        }
        if (!this.disableUpdatePrompts && this.activeTab === "settings" && this.updateState === "idle") {
          void this.checkForUpdates();
        }
      });
    }
    async installAvailableUpdate() {
      const update = this.availableUpdate;
      if (!update) {
        this.updateState = "error";
        this.updateError = "The update is no longer available. Check for updates again.";
        this.render(this.lastSnapshot);
        return;
      }
      this.updatePromptRequested = false;
      this.updatePromptDismissed = true;
      this.updateDownloadPercent = 0;
      this.updateState = "downloading";
      this.render(this.lastSnapshot);
      let downloaded = 0;
      let contentLength = 0;
      try {
        await update.downloadAndInstall((event) => {
          if (event.event === "Started") {
            contentLength = event.data.contentLength ?? 0;
            downloaded = 0;
          } else if (event.event === "Progress") {
            downloaded += event.data.chunkLength;
            this.updateDownloadPercent = contentLength > 0 ? Math.min(100, Math.floor(downloaded / contentLength * 100)) : null;
          } else if (event.event === "Finished") {
            this.updateState = "installing";
            this.updateDownloadPercent = 100;
          }
          if (Date.now() - this.updateLastProgressRender > 250) {
            this.updateLastProgressRender = Date.now();
            this.render(this.lastSnapshot);
          }
        });
        this.updateState = "installing";
        this.render(this.lastSnapshot);
        await relaunch();
      } catch (error) {
        this.updateState = "error";
        this.updateError = String(error instanceof Error ? error.message : error);
        this.pushToast("Update Failed", this.updateError, "rose");
        this.render(this.lastSnapshot);
        try {
          await update.close();
        } catch (closeError) {
          console.error("[CouchCord] Failed to release updater resource:", closeError);
        }
        this.availableUpdate = null;
      }
    }
    switchTab(dir) {
      const order = [
        "hub",
        "friends",
        "servers",
        "games",
        "music",
        "system",
        "settings"
      ];
      const idx = order.indexOf(this.activeTab);
      this.activeTab = order[(idx + dir + order.length) % order.length];
      this.onTabActivated();
    }
    setTab(tab) {
      const normalized = tab === "controller" ? "settings" : tab;
      if (tab === "controller") {
        this.settingsCategory = "controller";
      }
      if (this.activeTab === normalized && tab !== "controller") return;
      this.activeTab = normalized;
      this.onTabActivated();
    }
    setGamepadStatus(status) {
      const changed = this.gamepadStatus.connected !== status.connected || this.gamepadStatus.name !== status.name;
      this.gamepadStatus = status;
      if (changed && this.visible) {
        this.render(this.lastSnapshot);
      }
    }
    pushToast(title, subtitle = "", tone = "blurple") {
      const id = Date.now() + Math.random();
      this.toasts = [...this.toasts.slice(-2), { id, title, subtitle, tone, leaving: false }];
      if (this.visible) {
        this.renderToasts();
      }
      window.setTimeout(() => {
        const target = this.toasts.find((t) => t.id === id);
        if (target) {
          target.leaving = true;
        }
        const el = this.toastsEl.querySelector(`[data-cc-toast-id="${id}"]`);
        if (el) {
          el.classList.add("is-leaving");
        }
        window.setTimeout(() => {
          this.toasts = this.toasts.filter((t) => t.id !== id);
          if (this.visible) {
            this.renderToasts();
          }
        }, 170);
      }, 3e3);
    }
    setVisible(visible, snap, immediate = false) {
      this.visible = visible;
      this.lastSnapshot = snap;
      if (!visible) {
        this.syncSystemRefreshLoop();
        this.syncControllerStream();
        this.lastRenderSig = "";
        this.hadIncomingCall = false;
        document.documentElement.classList.remove("cc-stream-theater", "cc-overscan-guide");
        this.theaterBarEl.innerHTML = "";
        this.lastTheaterKey = "";
        if (this.enterAnimTimer !== null) {
          window.clearTimeout(this.enterAnimTimer);
          this.enterAnimTimer = null;
        }
        if (immediate) {
          if (this.hideAnimTimer !== null) {
            window.clearTimeout(this.hideAnimTimer);
            this.hideAnimTimer = null;
          }
          this.gameCovers.clear();
          this.root.classList.add("hidden");
          this.root.classList.remove("is-entering", "is-leaving");
          this.mainEl.innerHTML = "";
          this.modalSlotEl.innerHTML = "";
          this.lastHeaderSig = "";
          this.lastFooterSig = "";
          this.lastMainSig = "";
          this.lastTabStageKey = "";
          this.lastModalKey = "none";
          return;
        }
        if (!this.root.classList.contains("hidden") && !this.root.classList.contains("is-leaving")) {
          this.root.classList.remove("is-entering");
          this.root.classList.add("is-leaving");
          if (this.hideAnimTimer !== null) {
            window.clearTimeout(this.hideAnimTimer);
          }
          this.hideAnimTimer = window.setTimeout(() => {
            this.hideAnimTimer = null;
            if (this.visible) return;
            this.gameCovers.clear();
            this.root.classList.add("hidden");
            this.root.classList.remove("is-leaving");
            this.mainEl.innerHTML = "";
            this.modalSlotEl.innerHTML = "";
            this.lastHeaderSig = "";
            this.lastFooterSig = "";
            this.lastMainSig = "";
            this.lastTabStageKey = "";
            this.lastModalKey = "none";
          }, 145);
        } else if (this.root.classList.contains("hidden")) {
          this.gameCovers.clear();
        }
        return;
      }
      if (this.hideAnimTimer !== null) {
        window.clearTimeout(this.hideAnimTimer);
        this.hideAnimTimer = null;
      }
      const wasHidden = this.root.classList.contains("hidden") || this.root.classList.contains("is-leaving");
      this.root.classList.remove("hidden", "is-leaving");
      if (wasHidden) {
        this.root.classList.add("is-entering");
        if (this.enterAnimTimer !== null) {
          window.clearTimeout(this.enterAnimTimer);
        }
        this.enterAnimTimer = window.setTimeout(() => {
          this.enterAnimTimer = null;
          this.root.classList.remove("is-entering");
        }, 160);
      }
      this.syncSystemRefreshLoop();
      this.syncControllerStream();
      if (this.activeTab === "settings") {
        this.loadControllerStudioData();
      }
      if (this.activeTab === "games" || this.activeTab === "hub" || this.isControllerStudioActive()) {
        if (this.gameLibrary.length === 0) {
          this.loadGameLibrary(false);
        } else if (this.activeTab === "games") {
          this.loadMissingGameCovers();
        }
      }
      this.render(snap);
      this.renderToasts();
    }
    loadGameLibrary(forceRefresh = false) {
      if (forceRefresh) {
        this.gameCovers.clear();
        this.attemptedWebCovers.clear();
      }
      if (this.gameLibraryLoading && !forceRefresh) return;
      this.gameLibraryLoading = true;
      void ipc.getGameLibrary(forceRefresh).then((games) => {
        this.gameLibraryLoading = false;
        if (Array.isArray(games)) {
          this.gameLibrary = games;
          this.loadMissingGameCovers();
          if (this.visible && (this.activeTab === "games" || this.activeTab === "hub")) {
            this.render(this.lastSnapshot);
          }
        }
      });
    }
    loadMissingGameCovers() {
      if (this.gameCoversLoading || !this.visible || this.gameLibrary.length === 0) return;
      const prioritized = [...this.gameLibrary].sort(
        (a, b) => Number(b.isRunning) - Number(a.isRunning)
      );
      const missingIds = prioritized.slice(0, 24).map((g) => g.id).filter((id) => Boolean(id) && !this.gameCovers.has(id));
      if (missingIds.length === 0) return;
      this.gameCoversLoading = true;
      void ipc.getGameCovers(missingIds).then((covers) => {
        this.gameCoversLoading = false;
        if (!this.visible) {
          this.gameCovers.clear();
          return;
        }
        let added = false;
        if (covers && typeof covers === "object") {
          for (const [id, dataUrl] of Object.entries(covers)) {
            if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
              if (!this.gameCovers.has(id) && this.gameCovers.size >= 24) {
                const oldestKey = this.gameCovers.keys().next().value;
                if (oldestKey !== void 0) {
                  this.gameCovers.delete(oldestKey);
                }
              }
              this.gameCovers.set(id, dataUrl);
              added = true;
            }
          }
        }
        if (added && this.visible && this.activeTab === "games") {
          this.render(this.lastSnapshot);
        }
        if (this.activeTab === "games") {
          const webCandidates = prioritized.filter(
            (g) => g.id && g.store !== "Running" && !this.gameCovers.has(g.id) && !this.attemptedWebCovers.has(g.id)
          ).slice(0, 4);
          for (const candidate of webCandidates) {
            this.attemptedWebCovers.add(candidate.id);
            void ipc.refreshGameCover(candidate.id).then((url) => {
              if (url && url.startsWith("data:image/") && this.visible) {
                this.gameCovers.set(candidate.id, url);
                if (this.activeTab === "games") {
                  this.render(this.lastSnapshot);
                }
              }
            });
          }
        }
      });
    }
    getActiveGame() {
      const apps = this.systemSnap?.runningApps || this.systemSnap?.apps || [];
      return apps.find((a) => a.isGame) || null;
    }
    isPreferredAudioDisplaced() {
      const sys = this.systemSnap;
      const prefId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
      if (!prefId || !sys || sys.audioOutputs.length === 0) return false;
      const prefDev = sys.audioOutputs.find((d) => d.id === prefId);
      const currentDef = sys.audioOutputs.find((d) => d.isDefault);
      return Boolean(prefDev && !prefDev.isDefault) || Boolean(currentDef && currentDef.id !== prefId);
    }
    getPreferredAudioOutputName() {
      const sys = this.systemSnap;
      const prefId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
      if (!prefId || !sys) return "TV Audio";
      return sys.audioOutputs.find((d) => d.id === prefId)?.name || "TV Audio";
    }
    render(snap) {
      this.lastSnapshot = snap;
      if (!this.visible) return;
      if (!this.selectedGuildId && snap.servers.length > 0) {
        const active = snap.servers.find((s) => s.active) || snap.servers[0];
        this.selectedGuildId = active.id;
      }
      const primaryCtrl = this.getControllers()[0] ?? null;
      const activeGame = this.getActiveGame();
      const audioDisplaced = this.isPreferredAudioDisplaced();
      const renderSig = JSON.stringify({
        t: this.activeTab,
        s: this.selectedGuildId,
        dm: this.dmChatTargetId,
        ff: this.activeTab === "friends" ? this.friendsFilter : null,
        qp: this.quickPingTarget?.id ?? null,
        gm: this.groupModalTargetId,
        da: this.dmActionTargetId,
        gpm: this.groupPickerMode,
        gps: this.groupPickerMode ? Array.from(this.groupPickerSelected).sort().join(",") : "",
        sb: this.soundboardModalOpen,
        mm: this.activeMessageTarget?.id ?? null,
        lb: this.lightboxImageUrl,
        mix: this.gameChatBalance,
        cm: this.confirmModal,
        gd: this.guideModalOpen,
        sys: this.activeTab === "system" || this.activeTab === "settings" || this.activeTab === "games" ? {
          sys: this.systemSnap ? {
            ...this.systemSnap,
            cpuPercent: 0,
            ramPercent: 0,
            ramUsedMb: 0,
            ramMb: 0,
            gpuPercent: null,
            gpuVramUsedMb: null,
            gpuTempC: null
          } : null,
          ctrls: this.syncedControllers
        } : {
          ctrl: primaryCtrl,
          disp: audioDisplaced,
          prefOut: this.preferredAudioOutputId,
          game: activeGame?.hwnd ?? null,
          ds4: this.systemSnap?.ds4Synced,
          auto: this.systemSnap?.autostartEnabled
        },
        sp: this.activeTab === "music" ? this.spotifySnap ? { ...this.spotifySnap, elapsedText: "", progressPct: 0, activeLyricIndex: null } : null : this.spotifySnap?.active ? {
          active: true,
          nl: this.spotifySnap.needsLogin,
          p: this.spotifySnap.isPlaying,
          t: this.spotifySnap.trackTitle,
          a: this.spotifySnap.artistName,
          c: this.spotifySnap.coverUrl
        } : null,
        spf: this.activeTab === "music" ? this.spotifyFilter : null,
        spr: this.activeTab === "music" ? this.spotifyRecentSearches : null,
        games: this.activeTab === "games" ? this.gameLibrary : null,
        gcr: this.activeTab === "games" ? this.gameCoverRefreshingId : null,
        covers: this.activeTab === "games" ? Array.from(this.gameCovers.keys()) : null,
        cgm: this.customGameModalOpen ? {
          open: true,
          title: this.customGameTitle,
          exe: this.customGameExePath,
          cur: this.customGameListing?.currentPath ?? "",
          len: this.customGameListing?.entries.length ?? 0,
          ld: this.customGameBrowseLoading,
          sub: this.customGameSubmitting,
          err: this.customGameError
        } : null,
        gmm: this.gameManageTargetId,
        op: this.bgOpacity,
        ram: this.ramSaver,
        eco: this.ecoSuspendMinutes,
        aosk: this.autoOsk,
        ahg: this.audioHijackGuard,
        ppo: this.pipPerfOverlay,
        vd: this.voiceDucking,
        spt: this.spotifyNowPlayingToast,
        spu: this.spotifyAutoUnloadMinutes,
        shell: this.couchShellMode,
        sz: this.tvSafeZonePct,
        sc: this.uiScalePct,
        oobe: this.oobeStep,
        gy: { s: this.gyroSensitivity, inv: this.gyroInvertY, b: this.gyroBias, cal: this.gyroCalibrating, msg: this.gyroStatusMsg },
        gp: this.gamepadStatus,
        scCat: this.activeTab === "settings" ? this.settingsCategory : null,
        st: this.isControllerStudioActive() ? {
          sub: this.studioSubTab,
          side: this.studioStickSide,
          cap: this.studioCaptureSource,
          mac: this.studioMacroEditId,
          sav: this.studioSaving,
          bus: this.driverInstallBusy,
          rmb: this.rumbleTestActive,
          drv: this.driverStatus,
          store: this.controllerStore
        } : this.activeTab === "settings" ? {
          mode: this.getActiveStudioProfile()?.outputMode ?? null,
          upd: this.updateState,
          updPct: this.updateDownloadPercent,
          updErr: this.updateError,
          updOptOut: this.disableUpdatePrompts,
          availVer: this.availableUpdate?.version ?? null
        } : null,
        d4: this.ds4ImportModalOpen ? {
          ld: this.ds4ScanLoading,
          imp: this.ds4Importing,
          items: this.ds4ScanItems.length,
          sel: Array.from(this.ds4SelectedPaths).sort().join(",")
        } : null,
        un: this.uninstallModalOpen ? {
          ld: this.uninstallLoading,
          busy: this.uninstallBusy,
          drv: this.uninstallRemoveDrivers,
          has: this.uninstallPlan?.hasInstaller ?? false
        } : null,
        sfx: sfx.enabled,
        snap
      });
      if (renderSig === this.lastRenderSig) {
        this.patchSpotifyProgress();
        this.patchSystemTelemetry();
        if (this.isControllerStudioActive()) {
          patchControllerStudioLiveDom(this.mainEl, this.nativePad);
        }
        return;
      }
      this.lastRenderSig = renderSig;
      const hasIncoming = Boolean(snap.incomingCall);
      if (hasIncoming && !this.hadIncomingCall) {
        sfx.incomingCall();
        if (!this.confirmModal && !this.guideModalOpen && !this.quickPingTarget && !this.groupModalTargetId && !this.dmActionTargetId && !this.groupPickerMode && !this.soundboardModalOpen && !this.activeMessageTarget && !this.lightboxImageUrl && !this.osk.isOpen()) {
          this.lastFocusedKey = "incoming-answer";
        }
      }
      this.hadIncomingCall = hasIncoming;
      const theaterKey = snap.isWatchingStream ? `watch:${snap.activeStreamOwner || ""}` : "";
      document.documentElement.classList.toggle("cc-stream-theater", Boolean(snap.isWatchingStream));
      if (theaterKey !== this.lastTheaterKey) {
        this.lastTheaterKey = theaterKey;
        this.theaterBarEl.innerHTML = snap.isWatchingStream ? `
          <div class="cc-theater-bar">
            <div class="cc-theater-info">
              <span class="cc-live-dot"></span>
              <span>Watching ${escapeHtml(snap.activeStreamOwner || "Stream")} \u2022 \u25CB Exit Theater</span>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-danger cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="theater-exit"
                    data-cc-action="exit-theater">
              Exit Theater (\u25CB)
            </button>
          </div>
        ` : "";
      }
      const headerSig = JSON.stringify({
        t: this.activeTab,
        iv: snap.inVoice,
        spPlaying: Boolean(this.spotifySnap?.isPlaying),
        sfx: sfx.enabled,
        gp: this.gamepadStatus,
        bat: primaryCtrl ? { n: primaryCtrl.name, p: primaryCtrl.percent, c: primaryCtrl.charging } : null
      });
      if (headerSig !== this.lastHeaderSig) {
        this.headerEl.innerHTML = this.renderHeader(snap, primaryCtrl);
        this.lastHeaderSig = headerSig;
      }
      const incomingBannerHtml = snap.incomingCall ? this.renderIncomingCallBanner(snap.incomingCall) : "";
      const bodyHtml = this.activeTab === "hub" ? this.renderHubTab(snap) : this.activeTab === "friends" ? this.renderFriendsTab(snap) : this.activeTab === "servers" ? this.renderServersTab(snap) : this.activeTab === "games" ? this.renderGamesTab() : this.activeTab === "music" ? this.renderMusicTab() : this.activeTab === "system" ? this.renderSystemTab() : this.renderSettingsTab(snap);
      const musicSubKey = this.activeTab === "music" ? this.spotifySnap?.active ? this.spotifySnap.needsLogin ? "login" : this.spotifySnap.authenticated ? this.spotifySnap.activeView || "home" : "boot" : "standby" : this.activeTab === "settings" ? `${this.settingsCategory}:${this.settingsCategory === "controller" ? this.studioSubTab : ""}` : "";
      const tabStageKey = `${this.activeTab}:${this.dmChatTargetId ?? ""}:${this.activeTab === "friends" ? this.friendsFilter : ""}:${musicSubKey}`;
      const mainSig = `${tabStageKey}::${incomingBannerHtml}::${bodyHtml}`;
      this.mainEl.classList.toggle("is-settings-fullbleed", this.activeTab === "settings");
      if (mainSig !== this.lastMainSig) {
        const stageChanged = tabStageKey !== this.lastTabStageKey;
        this.lastTabStageKey = tabStageKey;
        const prevMainScroll = this.mainEl.scrollTop;
        const scrollMap = /* @__PURE__ */ new Map();
        this.mainEl.querySelectorAll("[data-cc-scroll-key]").forEach((el) => {
          const key = el.getAttribute("data-cc-scroll-key");
          if (key) scrollMap.set(key, el.scrollTop);
        });
        const prevFeed = this.mainEl.querySelector(".cc-chat-feed");
        const prevFeedScroll = prevFeed?.scrollTop ?? 0;
        const prevFeedAtBottom = prevFeed ? prevFeed.scrollHeight - prevFeed.scrollTop - prevFeed.clientHeight <= 24 : true;
        const currentFeedKey = `${this.activeTab}:${this.dmChatTargetId ?? ""}:${snap.activeServerName}:${snap.activeChannelName}`;
        const feedChanged = currentFeedKey !== this.lastFeedKey;
        this.lastFeedKey = currentFeedKey;
        this.mainEl.innerHTML = `
        ${incomingBannerHtml}
        <div class="cc-tab-stage ${stageChanged ? "is-entering" : ""}">
          ${bodyHtml}
        </div>
      `;
        if (!stageChanged && prevMainScroll > 0) {
          this.mainEl.scrollTop = prevMainScroll;
        }
        if (!stageChanged) {
          this.mainEl.querySelectorAll("[data-cc-scroll-key]").forEach((el) => {
            const key = el.getAttribute("data-cc-scroll-key");
            if (!key) return;
            const saved = scrollMap.get(key);
            if (typeof saved === "number" && saved > 0) {
              el.scrollTop = saved;
            }
          });
        }
        const nextFeed = this.mainEl.querySelector(".cc-chat-feed");
        if (nextFeed) {
          if (feedChanged || prevFeedAtBottom) {
            nextFeed.scrollTop = nextFeed.scrollHeight;
          } else {
            nextFeed.scrollTop = prevFeedScroll;
          }
        }
        this.syncActiveLyricLine(false);
        this.lastMainSig = mainSig;
      }
      const footerSig = JSON.stringify({
        t: this.activeTab,
        ic: Boolean(snap.incomingCall),
        m: snap.selfMuted,
        d: snap.selfDeafened,
        iv: snap.inVoice,
        sp: this.isSpotifyActive()
      });
      if (footerSig !== this.lastFooterSig) {
        this.footerEl.innerHTML = this.renderFooter(snap);
        this.lastFooterSig = footerSig;
      }
      const groupTarget = this.groupModalTargetId ? snap.friends.find((f) => f.id === this.groupModalTargetId) || null : null;
      const dmTarget = this.dmActionTargetId ? snap.friends.find((f) => f.id === this.dmActionTargetId) || null : null;
      let modalKey = "none";
      let modalHtml = "";
      if (this.confirmModal) {
        const m = this.confirmModal;
        const updateState = m.kind === "update-available" ? `${this.disableUpdatePrompts ? 1 : 0}:${m.releaseNotes ?? ""}` : "";
        modalKey = `confirm:${m.kind}:${m.hwnd ?? ""}:${m.powerAction ?? ""}:${m.title}:${updateState}`;
        modalHtml = this.renderConfirmModal(m);
      } else if (this.uninstallModalOpen) {
        modalKey = `uninst:${this.uninstallLoading ? 1 : 0}:${this.uninstallBusy ? 1 : 0}:${this.uninstallRemoveDrivers ? 1 : 0}:${this.uninstallPlan?.dataDirs.length ?? 0}`;
        modalHtml = renderUninstallModalHtml({
          loading: this.uninstallLoading,
          busy: this.uninstallBusy,
          plan: this.uninstallPlan,
          removeDrivers: this.uninstallRemoveDrivers
        });
      } else if (this.ds4ImportModalOpen) {
        modalKey = `ds4imp:${this.ds4ScanLoading ? 1 : 0}:${this.ds4Importing ? 1 : 0}:${this.ds4ScanItems.length}:${Array.from(this.ds4SelectedPaths).sort().join(",")}`;
        modalHtml = renderDs4ImportModalHtml({
          loading: this.ds4ScanLoading,
          importing: this.ds4Importing,
          items: this.ds4ScanItems,
          selectedPaths: this.ds4SelectedPaths
        });
      } else if (this.customGameModalOpen) {
        modalKey = `cgm:${this.customGameTitle}:${this.customGameExePath}:${this.customGameListing?.currentPath ?? ""}:${this.customGameListing?.entries.length ?? 0}:${this.customGameBrowseLoading ? 1 : 0}:${this.customGameSubmitting ? 1 : 0}:${this.customGameError}`;
        modalHtml = this.renderCustomGameModal();
      } else if (this.gameManageTargetId) {
        const targetGame = this.gameLibrary.find((g) => g.id === this.gameManageTargetId) || null;
        if (targetGame) {
          const hasCov = this.gameCovers.has(targetGame.id) ? 1 : 0;
          const ref = this.gameCoverRefreshingId === targetGame.id ? 1 : 0;
          modalKey = `gmm:${targetGame.id}:${hasCov}:${ref}:${targetGame.isRunning ? 1 : 0}`;
          modalHtml = this.renderGameManageModal(targetGame);
        }
      } else if (this.lightboxImageUrl) {
        modalKey = `lightbox:${this.lightboxImageUrl}`;
        modalHtml = this.renderLightboxModal(this.lightboxImageUrl);
      } else if (this.activeMessageTarget) {
        const m = this.activeMessageTarget;
        modalKey = `msg:${m.id}:${m.reactions?.length ?? 0}`;
        modalHtml = this.renderMessageModal(m);
      } else if (this.soundboardModalOpen) {
        const clips = snap.soundboardClips || [];
        modalKey = `soundboard:${clips.map((c) => c.id).join(",")}`;
        modalHtml = this.renderSoundboardModal(snap);
      } else if (this.groupPickerMode) {
        modalKey = `gpick:${this.groupPickerMode}:${Array.from(this.groupPickerSelected).sort().join(",")}:${snap.friendsDirectory.length}:${snap.friends.length}`;
        modalHtml = this.renderGroupPickerModal(snap);
      } else if (this.guideModalOpen) {
        const ctrlReady = this.gamepadStatus.connected || this.getControllers().length > 0 || Boolean(this.nativePad?.connected);
        const ds4Ready = Boolean(this.systemSnap?.ds4Synced);
        const tvReady = Boolean(this.systemSnap?.preferredAudioOutputId ?? this.preferredAudioOutputId);
        const bootReady = Boolean(this.systemSnap?.autostartEnabled);
        const spReady = Boolean(this.spotifySnap?.authenticated);
        document.documentElement.classList.toggle("cc-overscan-guide", this.oobeStep === 1);
        modalKey = `guide:${this.oobeStep}:${ctrlReady ? 1 : 0}:${ds4Ready ? 1 : 0}:${tvReady ? 1 : 0}:${bootReady ? 1 : 0}:${spReady ? 1 : 0}:${this.tvSafeZonePct}:${this.uiScalePct}:${this.couchShellMode ? 1 : 0}:${this.gyroSensitivity}:${this.gyroInvertY ? 1 : 0}:${this.gyroBias.x}:${this.gyroBias.y}:${this.gyroBias.z}:${this.gyroCalibrating ? 1 : 0}:${this.gyroStatusMsg}:${this.audioHijackGuard ? 1 : 0}:${this.systemSnap?.display?.width ?? 0}`;
        modalHtml = this.renderGuideModal();
      } else if (this.quickPingTarget) {
        modalKey = `quick:${this.quickPingTarget.id}`;
        modalHtml = this.renderQuickModal(this.quickPingTarget);
      } else if (groupTarget) {
        modalKey = `group:${groupTarget.id}:${groupTarget.groupMembers.length}:${Boolean(groupTarget.activeCall)}`;
        modalHtml = this.renderGroupModal(groupTarget);
      } else if (dmTarget) {
        modalKey = `dm:${dmTarget.id}:${dmTarget.groupMembers.length}:${Boolean(dmTarget.activeCall)}`;
        modalHtml = this.renderDmActionModal(dmTarget);
      }
      if (!this.guideModalOpen) {
        document.documentElement.classList.remove("cc-overscan-guide");
      }
      if (modalKey !== this.lastModalKey) {
        this.modalSlotEl.innerHTML = modalHtml;
        this.lastModalKey = modalKey;
        if (this.guideModalOpen) {
          this.patchLiveGuideTelemetry();
        }
      }
      this.onFocusRestore?.(this.lastFocusedKey);
    }
    renderHeader(snap, primaryCtrl) {
      const gpName = this.gamepadStatus.connected ? this.gamepadStatus.name || primaryCtrl?.name || "Controller" : primaryCtrl ? primaryCtrl.name || "Controller" : "D-Pad Ready";
      const isConnected = this.gamepadStatus.connected || Boolean(primaryCtrl);
      const hasBat = Boolean(primaryCtrl && typeof primaryCtrl.percent === "number");
      const batPct = hasBat ? primaryCtrl.percent : 0;
      const isLowBat = Boolean(primaryCtrl && hasBat && batPct <= 15 && !primaryCtrl.charging);
      const compactGpLabel = hasBat ? `${primaryCtrl.charging ? "\u26A1" : ""}${Math.round(batPct)}%` : isConnected ? "Pad" : "Ready";
      return `
      <div class="cc-header-left">
        <div class="cc-mac-controls" role="group" aria-label="Window Controls">
          <button type="button" class="cc-mac-btn is-close" data-cc-focusable="true" data-cc-focus-key="hdr-close" data-cc-action="close-app" title="Close CouchCord" aria-label="Close CouchCord">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/><line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/></svg>
          </button>
          <button type="button" class="cc-mac-btn is-hide" data-cc-focusable="true" data-cc-focus-key="hdr-hide" data-cc-action="hide-overlay" title="${snap.inVoice ? "Minimize to Voice PiP (Share / L3+R3)" : "Hide to Tray (Share / L3+R3)"}" aria-label="Hide CouchCord">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="6" x2="9.5" y2="6"/></svg>
          </button>
          <button type="button" class="cc-mac-btn is-max" data-cc-focusable="true" data-cc-focus-key="hdr-max" data-cc-action="toggle-maximize" title="Maximize / Restore" aria-label="Maximize or Restore">
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 2 10 2 10 5"/><polyline points="5 10 2 10 2 7"/><line x1="10" y1="2" x2="6.5" y2="5.5"/><line x1="2" y1="10" x2="5.5" y2="6.5"/></svg>
          </button>
        </div>

        <div class="cc-brand">
          <div class="cc-brand-badge">${ICONS.gamepad}</div>
          <span class="cc-brand-title">CouchCord</span>
        </div>
      </div>

      <nav class="cc-tabs" aria-label="Console Tabs">
        <button type="button" class="cc-bumper-btn" data-cc-action="tab-prev" title="Previous Tab (L1 / Q)">L1</button>
        <button type="button" class="cc-tab ${this.activeTab === "hub" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-hub" data-cc-tab="hub">${ICONS.radio}<span>Voice Hub</span></button>
        <button type="button" class="cc-tab ${this.activeTab === "friends" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-friends" data-cc-tab="friends">${ICONS.users}<span>Friends</span></button>
        <button type="button" class="cc-tab ${this.activeTab === "servers" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-servers" data-cc-tab="servers">${ICONS.grid}<span>Servers</span></button>
        <button type="button" class="cc-tab ${this.activeTab === "games" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-games" data-cc-tab="games">${ICONS.gamepad}<span>Games</span></button>
        <button type="button" class="cc-tab ${this.activeTab === "music" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-music" data-cc-tab="music">${ICONS.music}<span>Music</span>${this.spotifySnap?.isPlaying ? '<span class="cc-sp-tab-dot" title="Playing"></span>' : ""}</button>
        <button type="button" class="cc-tab ${this.activeTab === "system" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-system" data-cc-tab="system">${ICONS.cpu}<span>System</span></button>
        <button type="button" class="cc-tab ${this.activeTab === "settings" ? "is-active" : ""}" data-cc-focusable="true" data-cc-focus-key="tab-settings" data-cc-tab="settings">${ICONS.settings}<span>Settings</span></button>
        <button type="button" class="cc-bumper-btn" data-cc-action="tab-next" title="Next Tab (R1 / E)">R1</button>
      </nav>

      <div class="cc-header-right">
        <button type="button"
                class="cc-gp-badge ${isConnected ? "is-connected" : ""} ${isLowBat ? "is-low-bat" : ""}"
                data-cc-focusable="true"
                data-cc-focus-key="hdr-pad"
                data-cc-settings-jump="controller"
                title="${escapeAttr(gpName)}${hasBat ? ` (${Math.round(batPct)}%)` : ""} \u2014 Open Controller Settings">
          ${ICONS.gamepad}
          <span class="cc-gp-badge-val">${escapeHtml(compactGpLabel)}</span>
        </button>
        <button type="button" class="cc-classic-btn" data-cc-focusable="true" data-cc-focus-key="hdr-classic" data-cc-action="classic-ui">
          ${ICONS.monitor}
          <span>Classic UI</span>
          <span class="cc-bumper">OPTIONS</span>
        </button>
      </div>
    `;
    }
    renderFooter(snap) {
      return `
      <div class="cc-prompts">
        <span><b class="cc-glyph cc-cross">\u2715</b> ${snap.incomingCall ? "Answer" : "Select"}</span>
        <span><b class="cc-glyph cc-circle">\u25CB</b> Back</span>
        <span><b class="cc-glyph cc-square">${SVG_SQUARE}</b> ${snap.selfMuted ? "Unmute" : "Mute"}</span>
        <span><b class="cc-glyph cc-triangle">\u25B3</b> ${snap.selfDeafened ? "Undeafen" : "Deafen"}</span>
        <span><b class="cc-bumper">L1 / R1</b> Tabs</span>
        ${this.activeTab === "music" && this.isSpotifyActive() ? '<span><b class="cc-bumper">L2 / R2</b> Views</span>' : this.isSpotifyActive() ? '<span><b class="cc-bumper">L2 / R2</b> \u266A Play/Next</span>' : ""}
      </div>
      <div class="cc-prompts-right">
        <span><b class="cc-bumper">SHARE</b> ${snap.inVoice ? "PiP" : "Hide"}</span>
        <span><b class="cc-bumper">OPTIONS</b> Classic</span>
      </div>
    `;
    }
    renderToasts() {
      const container = this.toastsEl;
      if (!container) return;
      const activeIds = new Set(this.toasts.map((t) => String(t.id)));
      Array.from(container.children).forEach((child) => {
        const tid = child.getAttribute("data-cc-toast-id");
        if (!tid || !activeIds.has(tid)) {
          child.remove();
        }
      });
      for (const t of this.toasts) {
        const tid = String(t.id);
        let node = container.querySelector(`[data-cc-toast-id="${tid}"]`);
        if (!node) {
          const wrapper = document.createElement("div");
          wrapper.innerHTML = `
          <div class="cc-toast tone-${t.tone} ${t.leaving ? "is-leaving" : ""}" data-cc-toast-id="${tid}">
            <div class="cc-toast-bar"></div>
            <div>
              <div class="cc-toast-title">${escapeHtml(t.title)}</div>
              ${t.subtitle ? `<div class="cc-toast-sub">${escapeHtml(t.subtitle)}</div>` : ""}
            </div>
          </div>
        `;
          node = wrapper.firstElementChild;
          if (node) container.appendChild(node);
        } else if (t.leaving) {
          node.classList.add("is-leaving");
        }
      }
    }
    renderIncomingCallBanner(call) {
      return `
      <section class="cc-incoming-banner" role="alert" aria-label="Incoming Call">
        <div class="cc-incoming-caller">
          <div class="cc-avatar is-lg is-ringing" style="background:${escapeAttr(call.callerColor)}">
            ${call.callerAvatarUrl ? `<img src="${escapeAttr(call.callerAvatarUrl)}" alt="" />` : escapeHtml(call.callerInitials)}
          </div>
          <div class="cc-incoming-meta">
            <div class="cc-live-badge"><span class="cc-live-dot"></span> ${escapeHtml(call.subtitle)}</div>
            <div class="cc-incoming-name">${escapeHtml(call.callerName)}</div>
          </div>
        </div>
        <div class="cc-incoming-actions">
          <button type="button"
                  class="cc-btn cc-btn-answer"
                  data-cc-focusable="true"
                  data-cc-focus-key="incoming-answer"
                  data-cc-action="answer-call">
            <b class="cc-glyph cc-cross">\u2715</b> Answer
          </button>
          <button type="button"
                  class="cc-btn cc-btn-danger"
                  data-cc-focusable="true"
                  data-cc-focus-key="incoming-decline"
                  data-cc-action="decline-call">
            Decline
          </button>
        </div>
      </section>
    `;
    }
    isFriendConnected(snap, fr) {
      if (!snap.inVoice || !snap.connectedDmId) return false;
      return fr.id === snap.connectedDmId || fr.id === `private-channels-${snap.connectedDmId}` || fr.href.endsWith(`/${snap.connectedDmId}`);
    }
    renderHubTab(snap) {
      const activeGame = this.getActiveGame();
      const returnGameHtml = activeGame ? `
        <button type="button"
                class="cc-btn cc-btn-sm cc-btn-primary cc-return-game-pill"
                data-cc-focusable="true"
                data-cc-focus-key="dock-return-game"
                data-cc-action="refocus-game">
          \u{1F3AE} Return to Game \u2022 ${escapeHtml(activeGame.title.slice(0, 22))}
        </button>
      ` : "";
      const isOutgoingRinging = Boolean(
        snap.inVoice && snap.outgoingCallName && !snap.participants.some((p) => !p.isSelf)
      );
      const dockHtml = snap.inVoice ? `
        <div class="cc-card cc-dock is-connected ${isOutgoingRinging ? "is-ringing" : ""}">
          <div class="cc-dock-head">
            <div>
              <div class="cc-live-badge ${isOutgoingRinging ? "is-ringing" : ""}"><span class="cc-live-dot"></span> ${isOutgoingRinging ? "Ringing..." : "Voice Connected"}</div>
              <h2 class="cc-h2">${escapeHtml(
        snap.voiceChannelName || (isOutgoingRinging ? snap.outgoingCallName || "Outgoing Call" : "Voice Channel")
      )}</h2>
              <div class="cc-muted-text">${escapeHtml(
        isOutgoingRinging ? `Calling ${snap.outgoingCallName}` : snap.voiceServerName || "Active Call"
      )}</div>
            </div>
            <button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="dock-leave" data-cc-action="${isOutgoingRinging ? "cancel-call" : "disconnect"}">
              ${isOutgoingRinging ? "Cancel Call" : "Leave"}
            </button>
          </div>

          <div class="cc-member-list">
            ${snap.participants.map(
        (m) => `
              <div class="cc-member-row ${m.isSpeaking ? "is-speaking" : ""}"
                   data-cc-focusable="true"
                   data-cc-focus-key="member-${escapeAttr(m.id)}"
                   data-cc-volume-user="${m.isSelf ? "" : escapeAttr(m.id)}"
                   data-cc-volume-val="${m.volume}"
                   data-cc-action="${m.isSelf ? "toggle-mute" : "noop"}">
                <div class="cc-member-info">
                  <div class="cc-avatar ${m.isSpeaking ? "is-speaking" : ""}" style="background:${escapeAttr(m.color)}">
                    ${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}
                  </div>
                  <div class="cc-member-text">
                    <div class="cc-member-name">${escapeHtml(m.name)} ${m.isSelf ? '<span class="cc-you">YOU</span>' : ""}${m.isStreaming ? '<span class="cc-live-stream-pill">\u{1F534} LIVE</span>' : ""}</div>
                    <div class="cc-member-state">${m.isSpeaking ? "Speaking" : m.localMuted ? "Local Muted \u2022 \u2715 Unmute" : m.deafened ? "Deafened" : m.muted ? "Muted" : !m.isSelf ? "Connected \u2022 \u25C0\u25B6 Vol \u2022 \u2715 Mute" : "Connected"}</div>
                  </div>
                </div>
                <div class="cc-member-controls">
                  ${!m.isSelf ? `
                    <div class="cc-vol-pill" title="Left / Right D-pad to adjust volume">
                      <button type="button" class="cc-vol-step" data-cc-vol-delta="-10" data-cc-vol-id="${escapeAttr(m.id)}" aria-label="Decrease volume">\u2212</button>
                      <div class="cc-vol-track"><div class="cc-vol-track-fill" style="width:${Math.min(100, Math.round(m.volume / 2))}%"></div></div>
                      <span>${m.volume}%</span>
                      <button type="button" class="cc-vol-step" data-cc-vol-delta="10" data-cc-vol-id="${escapeAttr(m.id)}" aria-label="Increase volume">+</button>
                    </div>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-mute-pill-btn ${m.localMuted ? "is-active-danger" : ""}"
                            data-cc-user-mute="${escapeAttr(m.id)}"
                            title="Mute / Unmute ${escapeAttr(m.name)} (\u2715)">
                      ${m.localMuted ? ICONS.micOff : ICONS.mic}
                      <span>${m.localMuted ? "Muted" : "Mute"}</span>
                    </button>
                    ${m.isStreaming ? `<button type="button"
                                   class="cc-btn cc-btn-sm cc-btn-answer"
                                   data-cc-focusable="true"
                                   data-cc-focus-key="member-watch-${escapeAttr(m.id)}"
                                   data-cc-watch-stream="${escapeAttr(m.name)}">
                             ${snap.isWatchingStream && snap.activeStreamOwner === m.name ? "Watching" : "Watch"}
                           </button>` : ""}
                  ` : ""}
                  ${m.muted ? '<span class="cc-status-tag is-danger">Muted</span>' : ""}
                  ${m.deafened ? '<span class="cc-status-tag is-danger">Deaf</span>' : ""}
                </div>
              </div>
            `
      ).join("")}
          </div>

          <div class="cc-dock-actions">
            <button type="button" class="cc-btn ${snap.selfMuted ? "is-active-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="dock-mute" data-cc-action="toggle-mute">
              <b class="cc-glyph cc-square">${SVG_SQUARE}</b> ${snap.selfMuted ? "Unmute" : "Mute"}
            </button>
            <button type="button" class="cc-btn ${snap.selfDeafened ? "is-active-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="dock-deafen" data-cc-action="toggle-deafen">
              <b class="cc-glyph cc-triangle">\u25B3</b> ${snap.selfDeafened ? "Undeafen" : "Deafen"}
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dock-pip" data-cc-action="enter-pip">
              <b class="cc-bumper">L3+R3</b> PiP
            </button>
            <button type="button" class="cc-btn ${snap.isScreenSharing ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="dock-share-screen" data-cc-action="toggle-screen-share">
              \u{1F5A5} ${snap.isScreenSharing ? "Stop Share" : "Screen"}
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dock-soundboard" data-cc-action="open-soundboard">
              \u{1F3B5} Soundboard
            </button>
          </div>
          ${returnGameHtml}
          ${this.renderDiscordAudioBar(snap)}
          ${this.renderGameChatBalanceSlider("dock-game-chat-mix", true)}
        </div>
      ` : (() => {
        const quickVc = snap.voiceChannels[0] || null;
        const quickRejoinHtml = quickVc ? `
              <button type="button"
                      class="cc-quick-rejoin"
                      data-cc-focusable="true"
                      data-cc-focus-key="dock-quick-rejoin"
                      data-cc-join-vc="${escapeAttr(quickVc.id)}"
                      data-cc-join-guild="${escapeAttr(quickVc.guildId)}">
                <div class="cc-vc-left">
                  <div class="cc-srv-badge" style="background:${escapeAttr(quickVc.guildColor)}">${escapeHtml(quickVc.guildShort)}</div>
                  <div class="cc-vc-info">
                    <div class="cc-vc-meta">Quick Join \u2022 ${escapeHtml(quickVc.guildName)}</div>
                    <div class="cc-vc-title">${escapeHtml(quickVc.name)}</div>
                  </div>
                </div>
                <span class="cc-join-pill">\u2715 Join</span>
              </button>
            ` : `
              <div class="cc-quick-rejoin is-idle">
                <div class="cc-vc-left">
                  <div class="cc-srv-badge" style="background:#5865f2">${ICONS.headphones}</div>
                  <div class="cc-vc-info">
                    <div class="cc-vc-meta">Headset &amp; Mic Synced</div>
                    <div class="cc-vc-title">Pick a room or ring a friend</div>
                  </div>
                </div>
              </div>
            `;
        return `
            <div class="cc-card cc-dock">
              <div class="cc-dock-top">
                <div class="cc-headset-badge">${ICONS.headphones}<span>Controller Headset Ready</span></div>
                <h2 class="cc-h2">Jump straight into voice</h2>
                <p class="cc-body-text">
                  Join a live squad room on the right or ring a friend below with one press.
                </p>
                ${quickRejoinHtml}
              </div>

              <div class="cc-self-strip">
                <div class="cc-member-info">
                  <div class="cc-avatar ${snap.selfSpeaking ? "is-speaking" : ""}" style="background:#5865F2">
                    ${snap.selfAvatarUrl ? `<img src="${escapeAttr(snap.selfAvatarUrl)}" alt="" />` : escapeHtml(snap.selfInitials)}
                  </div>
                  <div class="cc-member-text">
                    <div class="cc-member-name">${escapeHtml(snap.selfName)}</div>
                    <div class="cc-member-state">${snap.selfDeafened ? "Deafened" : snap.selfMuted ? "Mic Muted" : "Open Mic Ready"}</div>
                  </div>
                </div>
                <div class="cc-dock-actions-inline">
                  <button type="button" class="cc-btn ${snap.selfMuted ? "is-active-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="dock-mute" data-cc-action="toggle-mute">
                    ${snap.selfMuted ? ICONS.micOff : ICONS.mic}
                    <span>${snap.selfMuted ? "Muted" : "Mute"}</span>
                  </button>
                  <button type="button" class="cc-btn ${snap.selfDeafened ? "is-active-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="dock-deafen" data-cc-action="toggle-deafen">
                    ${snap.selfDeafened ? ICONS.volumeX : ICONS.headphones}
                    <span>${snap.selfDeafened ? "Deaf" : "Audio"}</span>
                  </button>
                </div>
              </div>
              ${returnGameHtml}
              ${this.renderDiscordAudioBar(snap)}
            </div>
          `;
      })();
      const ongoingDmListHtml = snap.ongoingDmCalls.map(
        (dm) => `
          <button type="button"
                  class="cc-vc-card is-dm-call"
                  data-cc-focusable="true"
                  data-cc-focus-key="dm-call-${escapeAttr(dm.dmId)}"
                  data-cc-call-btn="${escapeAttr(dm.friendId)}">
            <div class="cc-vc-left">
              <div class="cc-srv-badge" style="background:${escapeAttr(dm.color)}">
                ${dm.avatarUrl ? `<img src="${escapeAttr(dm.avatarUrl)}" alt="" />` : escapeHtml(dm.initials)}
              </div>
              <div class="cc-vc-info">
                <div class="cc-vc-meta">${dm.isGroup ? "Group DM Call" : "Direct Message Call"} \u2022 Ongoing</div>
                <div class="cc-vc-title">${escapeHtml(dm.name)}</div>
                ${dm.participants.length > 0 ? `<div class="cc-vc-members">${escapeHtml(dm.participants.map((p) => p.name).join(", "))}</div>` : ""}
              </div>
            </div>
            <div class="cc-vc-right">
              ${dm.participants.length > 0 ? `
                <div class="cc-vc-avatars">
                  ${dm.participants.slice(0, 3).map(
          (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
        ).join("")}
                </div>
                <span class="cc-occ-pill is-live">${dm.participants.length} In Call</span>
              ` : '<span class="cc-occ-pill is-live">In Call</span>'}
              <span class="cc-join-pill is-join">Join Call</span>
            </div>
          </button>
        `
      ).join("");
      const voiceListHtml = snap.voiceChannels.length > 0 || snap.ongoingDmCalls.length > 0 ? ongoingDmListHtml + snap.voiceChannels.slice(0, Math.max(2, 7 - snap.ongoingDmCalls.length)).map(
        (vc) => `
          <div class="cc-vc-row">
            <button type="button"
                    class="cc-vc-card ${vc.joined ? "is-joined" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="vc-${escapeAttr(vc.id)}"
                    data-cc-join-vc="${escapeAttr(vc.id)}"
                    data-cc-join-guild="${escapeAttr(vc.guildId)}"
                    data-cc-vc-joined="${vc.joined ? "true" : "false"}">
              <div class="cc-vc-left">
                <div class="cc-srv-badge" style="background:${escapeAttr(vc.guildColor)}">${escapeHtml(vc.guildShort)}</div>
                <div class="cc-vc-info">
                  <div class="cc-vc-meta">${escapeHtml(vc.guildName)} ${vc.pinned ? "\u2022 \u2605 Pinned" : ""}</div>
                  <div class="cc-vc-title">${escapeHtml(vc.name)}</div>
                  ${vc.members.length > 0 ? `<div class="cc-vc-members">${escapeHtml(vc.members.map((m) => m.name).join(", "))}</div>` : ""}
                </div>
              </div>
              <div class="cc-vc-right">
                ${vc.members.length > 0 ? `
                  <div class="cc-vc-avatars">
                    ${vc.members.slice(0, 3).map(
          (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
        ).join("")}
                  </div>
                  <span class="cc-occ-pill is-live">${vc.members.length} Active</span>
                ` : '<span class="cc-occ-pill">Empty</span>'}
                <span class="cc-join-pill ${vc.joined ? "is-leave" : ""}">${vc.joined ? "Connected \u2022 Leave" : "Join"}</span>
              </div>
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-vc-pin-btn ${vc.pinned ? "is-pinned" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="vc-pin-${escapeAttr(vc.id)}"
                    data-cc-pin-vc="${escapeAttr(vc.id)}"
                    title="${vc.pinned ? "Unpin Room" : "Pin Room to Top"}">
              ${vc.pinned ? "\u2605" : "\u2606"}
            </button>
          </div>
        `
      ).join("") : `
          <div class="cc-empty-card">
            <div class="cc-h3">No cached voice rooms yet</div>
            <p class="cc-body-text">Select a server below or open the Servers tab to scan its voice rooms.</p>
            <div class="cc-server-chips">
              ${snap.servers.slice(0, 4).map(
        (s) => `
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="quick-srv-${escapeAttr(s.id)}" data-cc-select-srv="${escapeAttr(s.id)}">
                  ${escapeHtml(s.name)}
                </button>
              `
      ).join("")}
            </div>
          </div>
        `;
      const prioritizedFriends = [...snap.friends].sort((a, b) => {
        const aLive = a.activeCall && !this.isFriendConnected(snap, a) ? 1 : 0;
        const bLive = b.activeCall && !this.isFriendConnected(snap, b) ? 1 : 0;
        return bLive - aLive;
      });
      const friendsRailHtml = prioritizedFriends.length > 0 ? prioritizedFriends.slice(0, 5).map((fr) => {
        const isConnected = this.isFriendConnected(snap, fr);
        const isJoinableCall = Boolean(fr.activeCall && !isConnected);
        return `
          <div class="cc-friend-card ${isJoinableCall ? "is-in-call" : ""}"
               data-cc-focusable="true"
               data-cc-focus-key="hub-fr-${escapeAttr(fr.id)}"
               data-cc-call-friend="${escapeAttr(fr.id)}"
               data-cc-friend-json="${escapeAttr(fr.id)}">
            <div class="cc-friend-top">
              <div class="cc-avatar-wrap">
                <div class="cc-avatar" style="background:${escapeAttr(fr.color)}">
                  ${fr.avatarUrl ? `<img src="${escapeAttr(fr.avatarUrl)}" alt="" />` : escapeHtml(fr.initials)}
                </div>
                <span class="cc-status-dot status-${fr.status}"></span>
              </div>
              <div class="cc-friend-meta">
                <div class="cc-friend-name ${fr.isGroup ? "is-group" : ""}">
                  ${escapeHtml(fr.name)}
                  ${fr.isGroup ? `<span class="cc-group-badge">GROUP${fr.memberCount ? ` \u2022 ${fr.memberCount}` : ""}</span>` : ""}
                  ${isJoinableCall ? '<span class="cc-occ-pill is-live cc-mini-live-pill">In Call</span>' : ""}
                </div>
                <div class="cc-friend-sub ${fr.isGroup ? "is-group" : ""}">
                  ${escapeHtml(
          fr.isGroup && fr.groupMembers.length > 0 && !isJoinableCall ? fr.groupMembers.join(", ") : fr.statusText
        )}
                </div>
                ${fr.activityGame ? `<span class="cc-game-pill">\u{1F3AE} ${escapeHtml(fr.activityGame)}</span>` : ""}
              </div>
              ${fr.unread ? '<span class="cc-unread-dot" title="Unread"></span>' : ""}
            </div>
            <div class="cc-friend-actions">
              <span class="cc-call-tag ${isJoinableCall ? "is-join" : isConnected ? "is-joined" : ""}">${isConnected ? "\u2713 Connected" : isJoinableCall ? "\u2715 Join Call" : "\u2715 Call"}</span>
              ${fr.isGroup ? `<button type="button" class="cc-ping-tag cc-mini-btn" data-cc-members-btn="${escapeAttr(fr.id)}">Members</button>` : '<span class="cc-ping-tag">\u25A1 Ping</span>'}
            </div>
          </div>
        `;
      }).join("") : `<div class="cc-empty-inline">Open Direct Messages in Discord to populate your online friends rail.</div>`;
      const hubMusicHtml = this.renderHubMusicMiniPlayer();
      return `
      <div class="cc-hub-grid">
        <section class="cc-col-left">
          <div class="cc-section-title">${snap.inVoice ? "Live Party Dock" : "Audio & Quick Resume"}</div>
          ${dockHtml}
          ${hubMusicHtml}
        </section>

        <section class="cc-col-right">
          <div class="cc-section-title">Active &amp; Pinned Voice Channels</div>
          <div class="cc-vc-list" data-cc-scroll-key="vc-list">
            ${voiceListHtml}
          </div>
        </section>
      </div>

      <section class="cc-friends-rail-section">
        <div class="cc-section-title">Online Friends \u2014 One-Press DM Call (\u2715) or Quick-Ping (\u25A1)</div>
        <div class="cc-friends-rail">
          ${friendsRailHtml}
        </div>
      </section>
    `;
    }
    renderHubMusicMiniPlayer() {
      const sp = this.spotifySnap;
      if (!sp || !this.isSpotifyActive()) return "";
      return `
      <div class="cc-card cc-hub-music-card">
        <div class="cc-hub-music-top">
          <div class="cc-hub-music-left">
            <div class="cc-hub-music-art">
              <span class="cc-sp-tile-fallback">\u266A</span>
              ${sp.coverUrl ? `<img src="${escapeAttr(sp.coverUrl)}" alt="" />` : ""}
            </div>
            <div class="cc-hub-music-meta">
              <div class="cc-hub-music-kicker">
                ${sp.isPlaying ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : ""}
                <span>Spotify \u2022 ${sp.isPlaying ? "Playing" : "Paused"}</span>
              </div>
              <div class="cc-hub-music-title">${escapeHtml(sp.trackTitle || "Spotify Ready")}</div>
              <div class="cc-hub-music-sub">${escapeHtml(sp.artistName || "Tap Music to browse")}</div>
            </div>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-hub-music-open"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-open"
                  data-cc-tab="music">
            Music
          </button>
        </div>
        <div class="cc-hub-music-actions">
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-prev"
                  data-cc-sp-cmd="prev"
                  title="Previous Track">
            \u23EE Prev
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-sp-green-pill"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-play"
                  data-cc-sp-cmd="toggle-play"
                  title="${sp.isPlaying ? "Pause" : "Play"}">
            ${sp.isPlaying ? "\u23F8 Pause" : "\u25B6 Play"}
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-next"
                  data-cc-sp-cmd="next"
                  title="Next Track">
            Next \u23ED
          </button>
        </div>
      </div>
    `;
    }
    getGamePosterPalette(title) {
      const palettes = [
        {
          gradient: "linear-gradient(135deg, #1e1b4b 0%, #3730a3 52%, #0284c7 100%)",
          glow: "radial-gradient(circle at 82% 20%, rgba(56, 189, 248, 0.42), transparent 55%)"
        },
        {
          gradient: "linear-gradient(135deg, #3b0764 0%, #6d28d9 52%, #db2777 100%)",
          glow: "radial-gradient(circle at 80% 22%, rgba(244, 114, 182, 0.4), transparent 55%)"
        },
        {
          gradient: "linear-gradient(135deg, #064e3b 0%, #0f766e 52%, #0284c7 100%)",
          glow: "radial-gradient(circle at 80% 22%, rgba(52, 211, 153, 0.4), transparent 55%)"
        },
        {
          gradient: "linear-gradient(135deg, #450a0a 0%, #991b1b 48%, #d97706 100%)",
          glow: "radial-gradient(circle at 80% 22%, rgba(251, 191, 36, 0.38), transparent 55%)"
        },
        {
          gradient: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 54%, #6366f1 100%)",
          glow: "radial-gradient(circle at 78% 20%, rgba(129, 140, 248, 0.44), transparent 55%)"
        },
        {
          gradient: "linear-gradient(135deg, #1f2937 0%, #4338ca 50%, #06b6d4 100%)",
          glow: "radial-gradient(circle at 82% 20%, rgba(34, 211, 238, 0.4), transparent 55%)"
        }
      ];
      let hash = 2166136261;
      for (let i = 0; i < title.length; i++) {
        hash ^= title.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const picked = palettes[Math.abs(hash) % palettes.length];
      const words = title.replace(/[^a-zA-Z0-9\s]/g, " ").trim().split(/\s+/).filter(Boolean);
      const monogram = words.length >= 2 ? `${words[0][0]}${words[1][0]}`.toUpperCase() : (words[0] || "GM").slice(0, 2).toUpperCase();
      return { ...picked, monogram };
    }
    formatGameSubtitle(g, isRunning) {
      if (isRunning || g.isRunning) return "Active Session";
      const raw = g.lastPlayed;
      if (typeof raw === "number" && raw > 0) {
        const tsMs = raw > 1e12 ? raw : raw * 1e3;
        const diffHours = (Date.now() - tsMs) / 36e5;
        if (diffHours >= 0 && diffHours < 24) return "Played Today";
        if (diffHours >= 24 && diffHours < 48) return "Played Yesterday";
        const diffDays = Math.floor(diffHours / 24);
        if (diffDays >= 2 && diffDays <= 30) return `Played ${diffDays}d ago`;
      }
      return "Ready to Play";
    }
    renderGameCard(g, keyPrefix, compact = false) {
      const rawStore = (g.store || "PC").trim().toUpperCase();
      const storeLabel = escapeHtml(
        rawStore.includes("STEAM") ? "STEAM" : rawStore.includes("EPIC") ? "EPIC" : rawStore.includes("CUSTOM") ? "CUSTOM" : rawStore || "PC"
      );
      const storeTone = rawStore.includes("STEAM") ? "is-steam" : rawStore.includes("EPIC") ? "is-epic" : rawStore.includes("CUSTOM") ? "is-custom" : "is-pc";
      const safeId = escapeAttr(g.id);
      const isRunning = Boolean(g.isRunning && g.hwnd);
      const coverUrl = this.gameCovers.get(g.id) || null;
      const poster = this.getGamePosterPalette(g.title || "Game");
      const subtitle = escapeHtml(this.formatGameSubtitle(g, isRunning));
      const canManage = !compact && !isRunning && g.store !== "Running";
      const actionAttrs = isRunning ? `data-cc-focus-hwnd="${g.hwnd}" data-cc-square-close-hwnd="${g.hwnd}" data-cc-square-close-title="${escapeAttr(g.title)}"` : `data-cc-launch-game="${escapeAttr(g.launchUri)}" data-cc-game-title="${escapeAttr(g.title)}"${canManage ? ` data-cc-square-manage-id="${safeId}"` : ""}`;
      return `
      <div class="cc-game-card ${compact ? "is-compact" : ""} ${g.isRunning ? "is-running" : ""} ${coverUrl ? "has-cover" : "is-poster"}"
           role="button"
           tabindex="-1"
           data-cc-focusable="true"
           data-cc-focus-key="${keyPrefix}-go-${safeId}"
           ${actionAttrs}
           title="${escapeAttr(g.title)}">
        <div class="cc-game-art" ${coverUrl ? "" : `style="background:${poster.glow}, ${poster.gradient};"`}>
          ${coverUrl ? `<img class="cc-game-cover-img" src="${escapeAttr(coverUrl)}" alt="${escapeAttr(g.title)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" />` : `<div class="cc-game-poster-crest" aria-hidden="true">
                   <span class="cc-game-poster-glyph">${ICONS.gamepad}</span>
                   <span class="cc-game-poster-mono">${escapeHtml(poster.monogram)}</span>
                 </div>`}
          <div class="cc-game-art-scrim"></div>
          <div class="cc-game-badges">
            ${g.isRunning ? '<span class="cc-game-badge is-running"><span class="cc-game-live-dot"></span>PLAYING</span>' : "<span></span>"}
            <span class="cc-game-badge ${storeTone}">${storeLabel}</span>
          </div>
          <div class="cc-game-overlay-info">
            <div class="cc-game-title">${escapeHtml(g.title)}</div>
            <div class="cc-game-footer">
              <span class="cc-game-sub">${subtitle}</span>
              <div class="cc-game-prompts">
                ${isRunning ? `<span class="cc-game-prompt is-resume"><b class="cc-game-key is-cross">\u2715</b> RESUME</span>
                       <button type="button"
                               class="cc-game-close-chip"
                               data-cc-close-hwnd="${g.hwnd}"
                               data-cc-close-title="${escapeAttr(g.title)}"
                               title="Close ${escapeAttr(g.title)}">
                         <b class="cc-game-key is-square">${SVG_SQUARE}</b> CLOSE
                       </button>` : `<span class="cc-game-prompt is-play"><b class="cc-game-key is-cross">\u2715</b> PLAY</span>${canManage ? `<button type="button"
                                     class="cc-game-manage-chip"
                                     data-cc-manage-game="${safeId}"
                                     title="Cover Art &amp; Options">
                               <b class="cc-game-key is-square">${SVG_SQUARE}</b> Options
                             </button>` : ""}`}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    }
    renderGamesTab() {
      const sys = this.systemSnap;
      const activeGame = this.getActiveGame();
      const detectedLaunchers = sys?.launchers || [];
      const sortedGames = [...this.gameLibrary].sort(
        (a, b) => Number(b.isRunning) - Number(a.isRunning)
      );
      const customCount = sortedGames.filter((g) => g.removable).length;
      const metaParts = [
        `${sortedGames.length} ${sortedGames.length === 1 ? "Game" : "Games"}`,
        customCount > 0 ? `${customCount} Custom` : null,
        "Auto Web Cover Art"
      ].filter(Boolean);
      return `
      <div class="cc-games-page">
        <section class="cc-card cc-games-hero">
          <div class="cc-games-hero-head">
            <div class="cc-games-hero-copy">
              <h2 class="cc-h2">Game Library</h2>
              <div class="cc-games-meta-line">${escapeHtml(metaParts.join(" \xB7 "))}</div>
            </div>
            <div class="cc-games-tab-actions">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-add-custom"
                      data-cc-action="open-add-custom-game">
                + Add Custom Game
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-refresh"
                      data-cc-action="refresh-games">
                ${this.gameLibraryLoading ? "Scanning..." : "Scan Library"}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-air-mouse"
                      data-cc-action="toggle-air-mouse">
                Air Mouse
              </button>
            </div>
          </div>

          ${activeGame ? `
            <div class="cc-games-active-bar">
              <div class="cc-games-active-info">
                <span class="cc-games-active-kicker">Active Session</span>
                <span class="cc-games-active-name">${escapeHtml(activeGame.title)}</span>
              </div>
              <div class="cc-dock-actions-inline">
                <button type="button"
                        class="cc-btn cc-btn-sm cc-btn-primary"
                        data-cc-focusable="true"
                        data-cc-focus-key="games-return-active"
                        data-cc-action="refocus-game">
                  Return to Game
                </button>
                <button type="button"
                        class="cc-btn cc-btn-sm cc-btn-danger"
                        data-cc-focusable="true"
                        data-cc-focus-key="games-force-kill"
                        data-cc-action="force-kill-game">
                  Force Kill
                </button>
              </div>
            </div>
          ` : ""}

          <div class="cc-games-launchers-strip">
            <span class="cc-games-strip-label">Launchers</span>
            <div class="cc-games-launchers-row">
              ${detectedLaunchers.length > 0 ? detectedLaunchers.map(
        (launcher) => `
                      <button type="button"
                              class="cc-btn cc-btn-sm ${launcher.running ? "cc-btn-active-green" : ""}"
                              data-cc-focusable="true"
                              data-cc-focus-key="games-launcher-${escapeAttr(launcher.id)}"
                              data-cc-launcher-id="${escapeAttr(launcher.id)}"
                              data-cc-launcher-name="${escapeAttr(launcher.name)}">
                        ${launcher.running ? `Return to ${escapeHtml(launcher.name)}` : escapeHtml(launcher.name)}
                      </button>
                    `
      ).join("") : `
                    <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="games-playnite" data-cc-action="sys-playnite">
                      ${sys?.playniteRunning ? "Return to Playnite" : "Launch Playnite"}
                    </button>
                  `}
            </div>
          </div>
        </section>

        <section class="cc-games-library-section">
          <div class="cc-games-grid-head">
            <div class="cc-section-title" style="margin-bottom:0;">Installed &amp; Custom Games (${sortedGames.length})</div>
            <div class="cc-games-grid-hint">\u2715 Launch \xB7 \u25A1 Cover &amp; Options</div>
          </div>
          ${sortedGames.length > 0 ? `
            <div class="cc-games-grid is-dedicated">
              ${sortedGames.map((g) => this.renderGameCard(g, "games-tab", false)).join("")}
            </div>
            ${sortedGames.length > 6 ? `
              <div class="cc-games-bottom-bar">
                <button type="button"
                        class="cc-btn cc-btn-sm"
                        data-cc-focusable="true"
                        data-cc-focus-key="games-scroll-top"
                        data-cc-action="games-scroll-top">
                  \u2191 Back to Top
                </button>
              </div>
            ` : ""}
          ` : `
            <div class="cc-empty-card">
              <h3 class="cc-h3">No installed games detected yet</h3>
              <p class="cc-body-text">
                Select Add Custom Game above to browse folders for any executable, or press Scan Library to search Steam and Epic installs.
              </p>
            </div>
          `}
        </section>
      </div>
    `;
    }
    renderGameManageModal(game) {
      const safeId = escapeAttr(game.id);
      const hasCover = this.gameCovers.has(game.id);
      const isRefreshing = this.gameCoverRefreshingId === game.id;
      return `
      <div id="couchcord-game-manage-modal" class="cc-modal-backdrop" role="dialog" aria-label="Game Options">
        <div class="cc-modal cc-game-manage-modal">
          <div class="cc-modal-title">${escapeHtml(game.title)}</div>
          <div class="cc-modal-sub">${escapeHtml(game.store)} \xB7 ${escapeHtml(game.launchUri)}</div>
          <div class="cc-modal-actions cc-game-manage-actions">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-play"
                    data-cc-action="gm-play">
              ${game.isRunning ? "Return to Game" : "Play Game"}
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-cover"
                    data-cc-refresh-cover="${safeId}"
                    data-cc-game-title="${escapeAttr(game.title)}"
                    ${isRefreshing ? "disabled" : ""}>
              ${isRefreshing ? "Searching Online..." : hasCover ? "Refresh Cover Art" : "Fetch Cover Art"}
            </button>
            ${game.removable ? `<button type="button"
                           class="cc-btn cc-btn-danger"
                           data-cc-focusable="true"
                           data-cc-focus-key="gm-remove"
                           data-cc-remove-game="${safeId}"
                           data-cc-game-title="${escapeAttr(game.title)}">
                     Remove Custom Game
                   </button>` : ""}
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-close"
                    data-cc-action="gm-close">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderCustomGameModal() {
      const listing = this.customGameListing;
      const roots = listing?.quickRoots || [];
      const entries = listing?.entries || [];
      return `
      <div id="couchcord-custom-game-modal" class="cc-modal-backdrop" role="dialog" aria-label="Add Custom Game">
        <div class="cc-modal cc-custom-game-modal">
          <div class="cc-custom-game-head">
            <div>
              <div class="cc-modal-title">Add Custom Game</div>
              <div class="cc-modal-sub">Browse folders with D-Pad / \u2715 or enter an executable path with the Controller Keyboard</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-close"
                    data-cc-action="cg-close">
              Close (\u25CB)
            </button>
          </div>

          <div class="cc-cg-roots-row">
            ${listing?.parentPath ? `<button type="button"
                           class="cc-btn cc-btn-sm"
                           data-cc-focusable="true"
                           data-cc-focus-key="cg-parent"
                           data-cc-action="cg-parent">
                     \u2B06 Up Folder
                   </button>` : ""}
            ${roots.slice(0, 7).map(
        (r, idx) => `
              <button type="button"
                      class="cc-channel-pill cc-cg-root-pill ${listing?.currentPath === r.path ? "is-active" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cg-root-${idx}"
                      data-cc-cg-root="${escapeAttr(r.path)}">
                \u{1F4C1} ${escapeHtml(r.label)}
              </button>
            `
      ).join("")}
          </div>

          <div class="cc-cg-path-bar">
            <span class="cc-cg-path-label">Current Folder:</span>
            <span class="cc-cg-path-val">${escapeHtml(listing?.currentPath || "Loading drives & folders...")}</span>
          </div>

          <div class="cc-file-browser-list" data-cc-scroll-key="cg-browser-list">
            ${this.customGameBrowseLoading ? '<div class="cc-empty-inline">Reading folder contents...</div>' : entries.length > 0 ? entries.map(
        (entry, idx) => entry.isDir ? `
                    <button type="button"
                            class="cc-file-row is-dir"
                            data-cc-focusable="true"
                            data-cc-focus-key="cg-entry-${idx}"
                            data-cc-cg-dir="${escapeAttr(entry.path)}">
                      <span class="cc-file-icon">\u{1F4C1}</span>
                      <span class="cc-file-name">${escapeHtml(entry.name)}</span>
                      <span class="cc-file-tag">Open Folder \u2192</span>
                    </button>
                  ` : `
                    <button type="button"
                            class="cc-file-row is-exe ${this.customGameExePath === entry.path ? "is-selected" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="cg-entry-${idx}"
                            data-cc-cg-file="${escapeAttr(entry.path)}">
                      <span class="cc-file-icon">\u{1F3AE}</span>
                      <span class="cc-file-name">${escapeHtml(entry.name)}</span>
                      <span class="cc-file-tag is-exe">${this.customGameExePath === entry.path ? "Selected \u2713" : "Pick .exe"}</span>
                    </button>
                  `
      ).join("") : '<div class="cc-empty-inline">No subfolders or launchable executables found here. Choose another drive/folder above or type the path with OSK below.</div>'}
          </div>

          <div class="cc-cg-inputs-grid">
            <button type="button"
                    class="cc-chat-composer cc-cg-input-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-osk-path"
                    data-cc-action="cg-osk-path">
              <span class="cc-chat-composer-placeholder">${this.customGameExePath ? escapeHtml(this.customGameExePath) : "Game executable path (.exe / .lnk / .url)..."}</span>
              <span class="cc-join-pill">\u2715 Type Path</span>
            </button>

            <button type="button"
                    class="cc-chat-composer cc-cg-input-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-osk-title"
                    data-cc-action="cg-osk-title">
              <span class="cc-chat-composer-placeholder">${this.customGameTitle ? escapeHtml(this.customGameTitle) : "Game Title (optional \u2014 auto-detected for cover lookup)"}</span>
              <span class="cc-join-pill">\u2715 Edit Title</span>
            </button>
          </div>

          ${this.customGameError ? `<div class="cc-cg-error">${escapeHtml(this.customGameError)}</div>` : ""}

          <div class="cc-modal-actions">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-submit"
                    data-cc-action="cg-submit"
                    ${!this.customGameExePath || this.customGameSubmitting ? "disabled" : ""}>
              ${this.customGameSubmitting ? "Adding & Fetching Cover Art..." : "\u2713 Add Game & Fetch Cover"}
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-cancel"
                    data-cc-action="cg-close">
              Cancel (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderChatFeed(messages, emptyText, tall = false) {
      return `
      <div class="cc-chat-feed ${tall ? "is-tall" : ""}">
        ${messages.length > 0 ? messages.map(
        (m, idx) => `
              <div class="cc-msg-row"
                   data-cc-focusable="true"
                   data-cc-focus-key="msg-${idx}"
                   data-cc-msg-id="${escapeAttr(m.id)}"
                   data-cc-msg-row="true">
                <div class="cc-msg-avatar" style="background:${escapeAttr(m.color)}">
                  ${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}
                </div>
                <div class="cc-msg-body">
                  ${m.replyToAuthor || m.replyToText ? `
                    <div class="cc-msg-reply-quote">
                      <span class="cc-msg-reply-author">\u21A9 ${escapeHtml(m.replyToAuthor || "Reply")}</span>
                      ${m.replyToText ? `<span class="cc-msg-reply-snippet">${escapeHtml(m.replyToText)}</span>` : ""}
                    </div>
                  ` : ""}
                  <div class="cc-msg-meta">
                    <span class="cc-msg-author">${escapeHtml(m.author)}</span>
                    ${m.time ? `<span class="cc-msg-time">${escapeHtml(m.time)}</span>` : ""}
                  </div>
                  ${m.text ? `<div class="cc-msg-text">${escapeHtml(m.text)}</div>` : ""}
                  ${m.imageUrls && m.imageUrls.length > 0 ? `
                    <div class="cc-msg-images">
                      ${m.imageUrls.slice(0, 4).map((url) => `<img class="cc-msg-thumb" src="${escapeAttr(url)}" alt="Attachment" loading="lazy" />`).join("")}
                    </div>
                  ` : ""}
                  ${m.reactions && m.reactions.length > 0 ? `
                    <div class="cc-msg-reactions">
                      ${m.reactions.map(
          (r) => `<span class="cc-reaction-pill ${r.selfReacted ? "is-self" : ""}">${escapeHtml(r.emoji)} <b>${r.count}</b></span>`
        ).join("")}
                    </div>
                  ` : ""}
                </div>
              </div>
            `
      ).join("") : `<div class="cc-empty-inline">${escapeHtml(emptyText)}</div>`}
      </div>
    `;
    }
    renderFriendsToolbar(snap) {
      const pendingCount = (snap.friendsDirectory || []).filter(
        (d) => d.relation.startsWith("pending")
      ).length;
      return `
      <div class="cc-friends-toolbar">
        <div class="cc-friends-toolbar-group">
          <button type="button"
                  class="cc-btn cc-friends-tab-btn ${this.friendsFilter === "recent" ? "cc-btn-primary is-active" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-tab-recent"
                  data-cc-friends-tab="recent">
            Recent DMs
          </button>
          <button type="button"
                  class="cc-btn cc-friends-tab-btn ${this.friendsFilter === "online" ? "cc-btn-primary is-active" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-tab-online"
                  data-cc-friends-tab="online">
            Online
          </button>
          <button type="button"
                  class="cc-btn cc-friends-tab-btn ${this.friendsFilter === "all" ? "cc-btn-primary is-active" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-tab-all"
                  data-cc-friends-tab="all">
            All Friends
          </button>
          <button type="button"
                  class="cc-btn cc-friends-tab-btn ${this.friendsFilter === "pending" ? "cc-btn-primary is-active" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-tab-pending"
                  data-cc-friends-tab="pending">
            Pending (${pendingCount})
          </button>
        </div>
        <div class="cc-friends-toolbar-actions">
          <button type="button"
                  class="cc-btn cc-friends-tab-btn cc-friends-add-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-add-friend"
                  data-cc-action="friends-add">
            \u2795 Add Friend
          </button>
          <button type="button"
                  class="cc-btn cc-friends-tab-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-new-group"
                  data-cc-action="open-group-picker-create">
            \u2795 New Group
          </button>
          <button type="button"
                  class="cc-btn cc-friends-tab-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="fr-sync-dir"
                  data-cc-action="friends-sync">
            \u21BB Sync
          </button>
        </div>
      </div>
    `;
    }
    renderFriendsDirectory(snap, toolbarHtml) {
      const dirEntries = (snap.friendsDirectory || []).filter((entry) => {
        if (this.friendsFilter === "online") {
          return entry.status !== "offline" && !entry.relation.startsWith("pending");
        }
        if (this.friendsFilter === "all") {
          return !entry.relation.startsWith("pending");
        }
        return entry.relation.startsWith("pending");
      });
      const heading = this.friendsFilter === "online" ? "Online Friends" : this.friendsFilter === "all" ? "All Friends" : "Pending Friend Requests";
      const emptyMsg = this.friendsFilter === "pending" ? "No pending incoming or outgoing friend requests." : this.friendsFilter === "online" ? "No friends currently online. Press \u21BB Sync to refresh from Discord." : "No friends synced yet. Press \u21BB Sync to load your Discord friends list.";
      if (dirEntries.length === 0) {
        return `
        ${toolbarHtml}
        <div class="cc-empty-card">
          <h2 class="cc-h2">${heading}</h2>
          <p class="cc-body-text">${emptyMsg}</p>
        </div>
      `;
      }
      return `
      ${toolbarHtml}
      <div class="cc-section-head">
        <h2 class="cc-h2">${heading}</h2>
        <p class="cc-body-text">Call, open DM chat, or manage friend requests directly with your controller.</p>
      </div>
      <div class="cc-friends-grid">
        ${dirEntries.map((entry, idx) => {
        const keyId = escapeAttr(entry.id || String(idx));
        const targetId = escapeAttr(entry.id || entry.name);
        const targetName = escapeAttr(entry.name);
        const badgeHtml = entry.relation === "pending_in" ? '<span class="cc-dir-badge is-incoming">Incoming</span>' : entry.relation === "pending_out" ? '<span class="cc-dir-badge is-outgoing">Outgoing</span>' : '<span class="cc-dir-badge">Friend</span>';
        const subText = entry.username && entry.username !== entry.name ? `@${entry.username}${entry.statusText ? ` \u2022 ${entry.statusText}` : ""}` : entry.statusText || (entry.relation === "pending_in" ? "Incoming Friend Request" : entry.relation === "pending_out" ? "Outgoing Friend Request" : "");
        const actionsHtml = entry.relation === "pending_in" ? `
                  <button type="button"
                          class="cc-btn cc-btn-answer"
                          data-cc-focusable="true"
                          data-cc-focus-key="dir-accept-${keyId}"
                          data-cc-dir-accept="${targetId}"
                          data-cc-dir-name="${targetName}">
                    Accept
                  </button>
                  <button type="button"
                          class="cc-btn cc-btn-danger"
                          data-cc-focusable="true"
                          data-cc-focus-key="dir-decline-${keyId}"
                          data-cc-dir-decline="${targetId}"
                          data-cc-dir-name="${targetName}">
                    Decline
                  </button>
                ` : entry.relation === "pending_out" ? `
                  <button type="button"
                          class="cc-btn cc-btn-danger"
                          data-cc-focusable="true"
                          data-cc-focus-key="dir-decline-${keyId}"
                          data-cc-dir-decline="${targetId}"
                          data-cc-dir-name="${targetName}"
                          data-cc-dir-cancel="true">
                    Cancel Request
                  </button>
                ` : `
                  <button type="button"
                          class="cc-btn cc-btn-primary"
                          data-cc-focusable="true"
                          data-cc-focus-key="dir-call-${keyId}"
                          data-cc-dir-call="${targetId}"
                          data-cc-dir-name="${targetName}">
                    Call
                  </button>
                  <button type="button"
                          class="cc-btn"
                          data-cc-focusable="true"
                          data-cc-focus-key="dir-msg-${keyId}"
                          data-cc-dir-msg="${targetId}"
                          data-cc-dir-name="${targetName}">
                    Chat
                  </button>
                `;
        return `
              <div class="cc-friend-card is-large cc-dir-card">
                <div class="cc-friend-top">
                  <div class="cc-avatar-wrap">
                    <div class="cc-avatar is-lg" style="background:${escapeAttr(entry.color)}">
                      ${entry.avatarUrl ? `<img src="${escapeAttr(entry.avatarUrl)}" alt="" />` : escapeHtml(entry.initials)}
                    </div>
                    <span class="cc-status-dot status-${entry.status}"></span>
                  </div>
                  <div class="cc-friend-meta">
                    <div class="cc-friend-name is-dir">
                      <span class="cc-dir-name-text">${escapeHtml(entry.name)}</span>
                      ${badgeHtml}
                    </div>
                    <div class="cc-friend-sub">${escapeHtml(subText)}</div>
                    ${entry.activityGame ? `<span class="cc-game-pill">\u{1F3AE} ${escapeHtml(entry.activityGame)}</span>` : ""}
                  </div>
                </div>
                <div class="cc-friend-actions">
                  ${actionsHtml}
                </div>
              </div>
            `;
      }).join("")}
      </div>
    `;
    }
    renderFriendsTab(snap) {
      const activeChatFriend = this.dmChatTargetId ? snap.friends.find((f) => f.id === this.dmChatTargetId) || null : null;
      if (activeChatFriend) {
        const sidebarHtml = snap.friends.map(
          (fr) => `
          <button type="button"
                  class="cc-dm-tile ${fr.id === activeChatFriend.id ? "is-selected" : ""}"
                  data-cc-focusable="true"
                  data-cc-focus-key="dm-side-${escapeAttr(fr.id)}"
                  data-cc-open-dm="${escapeAttr(fr.id)}">
            <div class="cc-avatar-wrap">
              <div class="cc-avatar" style="background:${escapeAttr(fr.color)}">
                ${fr.avatarUrl ? `<img src="${escapeAttr(fr.avatarUrl)}" alt="" />` : escapeHtml(fr.initials)}
              </div>
              <span class="cc-status-dot status-${fr.status}"></span>
            </div>
            <div class="cc-dm-tile-info">
              <div class="cc-dm-tile-name">${escapeHtml(fr.name)}</div>
              <div class="cc-dm-tile-sub">${escapeHtml(fr.isGroup ? `Group${fr.memberCount ? ` \u2022 ${fr.memberCount}` : ""}` : fr.statusText)}</div>
            </div>
            ${fr.unread ? '<span class="cc-unread-dot"></span>' : ""}
          </button>
        `
        ).join("");
        const activeCallPeer = snap.inVoice ? snap.participants.find((p) => !p.isSelf && p.name.toLowerCase() === activeChatFriend.name.toLowerCase()) || snap.participants.find((p) => !p.isSelf) : void 0;
        const isConnectedToThisDm = this.isFriendConnected(snap, activeChatFriend);
        const hasOngoingDmCall = Boolean(activeChatFriend.activeCall && !isConnectedToThisDm);
        return `
        <div class="cc-dm-split">
          <div class="cc-dm-sidebar">
            <div class="cc-dm-sidebar-head">
              <div class="cc-section-title">Conversations</div>
              <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="dm-back-grid" data-cc-action="close-dm-chat">
                \u2190 All
              </button>
            </div>
            <div class="cc-dm-sidebar-list" data-cc-scroll-key="dm-sidebar">
              ${sidebarHtml}
            </div>
          </div>

          <div class="cc-dm-chat-panel cc-card">
            <div class="cc-inspector-head">
              <div class="cc-member-info">
                <div class="cc-avatar is-lg" style="background:${escapeAttr(activeChatFriend.color)}">
                  ${activeChatFriend.avatarUrl ? `<img src="${escapeAttr(activeChatFriend.avatarUrl)}" alt="" />` : escapeHtml(activeChatFriend.initials)}
                </div>
                <div>
                  <h2 class="cc-h2">${escapeHtml(activeChatFriend.name)}</h2>
                  <div class="cc-muted-text">
                    ${escapeHtml(
          activeChatFriend.isGroup && activeChatFriend.groupMembers.length > 0 ? `Members: ${activeChatFriend.groupMembers.join(", ")}` : activeChatFriend.statusText
        )}
                  </div>
                </div>
              </div>
              <div class="cc-dock-actions-inline">
                ${activeCallPeer ? `
                  <div class="cc-dm-call-vol"
                       data-cc-focusable="true"
                       data-cc-focus-key="dm-peer-vol"
                       data-cc-volume-user="${escapeAttr(activeCallPeer.id)}"
                       data-cc-volume-val="${activeCallPeer.volume}"
                       title="D-Pad Left / Right adjusts call volume \u2022 \u2715 Mutes">
                    <button type="button" class="cc-mini-btn" data-cc-vol-delta="-10" data-cc-vol-id="${escapeAttr(activeCallPeer.id)}" aria-label="Decrease volume">\u2212</button>
                    <span class="cc-vol-val">${activeCallPeer.volume}%</span>
                    <button type="button" class="cc-mini-btn" data-cc-vol-delta="10" data-cc-vol-id="${escapeAttr(activeCallPeer.id)}" aria-label="Increase volume">+</button>
                    <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${activeCallPeer.localMuted ? "is-active-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="dm-peer-mute" data-cc-user-mute="${escapeAttr(activeCallPeer.id)}">
                      ${activeCallPeer.localMuted ? ICONS.micOff : ICONS.mic}
                      <span>${activeCallPeer.localMuted ? "Muted" : "Mute"}</span>
                    </button>
                  </div>
                ` : ""}
                ${isConnectedToThisDm ? `<button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="dm-call-active" data-cc-action="disconnect">Leave Call</button>` : `<button type="button" class="cc-btn ${hasOngoingDmCall ? "cc-btn-answer" : "cc-btn-primary"}" data-cc-focusable="true" data-cc-focus-key="dm-call-active" data-cc-call-btn="${escapeAttr(activeChatFriend.id)}">${hasOngoingDmCall ? "Join Call" : "Call"}</button>`}
                ${activeChatFriend.isGroup ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-members-active" data-cc-members-btn="${escapeAttr(activeChatFriend.id)}">Members</button>` : `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-ping-active" data-cc-ping-btn="${escapeAttr(activeChatFriend.id)}">Ping</button>`}
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-invite-btn" data-cc-action="open-group-picker-invite">
                  \u2795 Invite
                </button>
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-mark-read" data-cc-action="mark-read">
                  \u2713 Mark Read
                </button>
              </div>
            </div>

            ${hasOngoingDmCall ? `
              <div class="cc-dm-ongoing-call">
                <div class="cc-dm-ongoing-info">
                  <span class="cc-live-dot"></span>
                  <div>
                    <div class="cc-dm-ongoing-title">Ongoing Call</div>
                    <div class="cc-dm-ongoing-sub">${activeChatFriend.callParticipants && activeChatFriend.callParticipants.length > 0 ? escapeHtml(`In call: ${activeChatFriend.callParticipants.map((p) => p.name).join(", ")}`) : "Someone is currently in this call"}</div>
                  </div>
                </div>
                <button type="button" class="cc-btn cc-btn-answer" data-cc-focusable="true" data-cc-focus-key="dm-join-ongoing" data-cc-call-btn="${escapeAttr(activeChatFriend.id)}">
                  \u2715 Join Call
                </button>
              </div>
            ` : ""}

            ${this.renderChatFeed(
          snap.messages.slice(-14),
          "No visible messages yet \u2014 send one below with the Controller Keyboard.",
          true
        )}

            <button type="button" class="cc-chat-composer" data-cc-focusable="true" data-cc-focus-key="dm-reply-osk" data-cc-action="open-osk">
              <span class="cc-chat-composer-placeholder">Message ${escapeHtml(activeChatFriend.name)}...</span>
              <span class="cc-join-pill">\u2715 Keyboard</span>
            </button>
          </div>
        </div>
      `;
      }
      const toolbarHtml = this.renderFriendsToolbar(snap);
      if (this.friendsFilter !== "recent") {
        return this.renderFriendsDirectory(snap, toolbarHtml);
      }
      if (snap.friends.length === 0) {
        return `
        ${toolbarHtml}
        <div class="cc-empty-card">
          <h2 class="cc-h2">Friends &amp; Direct Messages</h2>
          <p class="cc-body-text">No DM conversations detected yet. Switch to Classic UI once to sync your DM sidebar, or browse Online / All Friends above.</p>
        </div>
      `;
      }
      const sortedFriends = [...snap.friends].sort((a, b) => {
        const aLive = a.activeCall && !this.isFriendConnected(snap, a) ? 1 : 0;
        const bLive = b.activeCall && !this.isFriendConnected(snap, b) ? 1 : 0;
        return bLive - aLive;
      });
      return `
      ${toolbarHtml}
      <div class="cc-section-head">
        <h2 class="cc-h2">Friends &amp; Instant DM Calls</h2>
        <p class="cc-body-text">Select a card for options, or use Call / Join Call / Chat directly.</p>
      </div>
      <div class="cc-friends-grid">
        ${sortedFriends.map((fr) => {
        const isConnected = this.isFriendConnected(snap, fr);
        const isJoinableCall = Boolean(fr.activeCall && !isConnected);
        return `
          <div class="cc-friend-card is-large ${isJoinableCall ? "is-in-call" : ""}"
               data-cc-focusable="true"
               data-cc-focus-key="tab-fr-${escapeAttr(fr.id)}"
               data-cc-call-friend="${escapeAttr(fr.id)}"
               data-cc-friend-json="${escapeAttr(fr.id)}">
            <div class="cc-friend-top">
              <div class="cc-avatar-wrap">
                <div class="cc-avatar is-lg" style="background:${escapeAttr(fr.color)}">
                  ${fr.avatarUrl ? `<img src="${escapeAttr(fr.avatarUrl)}" alt="" />` : escapeHtml(fr.initials)}
                </div>
                <span class="cc-status-dot status-${fr.status}"></span>
              </div>
              <div class="cc-friend-meta">
                <div class="cc-friend-name ${fr.isGroup ? "is-group" : ""}">
                  ${escapeHtml(fr.name)}
                  ${fr.isGroup ? `<span class="cc-group-badge">GROUP${fr.memberCount ? ` \u2022 ${fr.memberCount}` : ""}</span>` : ""}
                  ${isJoinableCall ? '<span class="cc-occ-pill is-live cc-mini-live-pill">In Call</span>' : ""}
                </div>
                <div class="cc-friend-sub ${fr.isGroup ? "is-group" : ""}">
                  ${escapeHtml(
          fr.isGroup && fr.groupMembers.length > 0 && !isJoinableCall ? `Members: ${fr.groupMembers.join(", ")}` : fr.statusText
        )}
                </div>
                ${fr.activityGame ? `<span class="cc-game-pill">\u{1F3AE} ${escapeHtml(fr.activityGame)}</span>` : ""}
              </div>
              ${fr.unread ? '<span class="cc-unread-dot"></span>' : ""}
            </div>
            <div class="cc-friend-actions">
              ${isConnected ? `<button type="button" class="cc-btn cc-btn-danger" data-cc-action="disconnect">Leave</button>` : `<button type="button" class="cc-btn ${isJoinableCall ? "cc-btn-answer" : "cc-btn-primary"}" data-cc-call-btn="${escapeAttr(fr.id)}">${isJoinableCall ? "Join Call" : "Call"}</button>`}
              <button type="button" class="cc-btn" data-cc-open-dm="${escapeAttr(fr.id)}">Chat</button>
              ${fr.isGroup ? `<button type="button" class="cc-btn" data-cc-members-btn="${escapeAttr(fr.id)}">Members</button>` : `<button type="button" class="cc-btn" data-cc-ping-btn="${escapeAttr(fr.id)}">Ping</button>`}
            </div>
          </div>
        `;
      }).join("")}
      </div>
    `;
    }
    renderServersTab(snap) {
      const selected = snap.servers.find((s) => s.id === this.selectedGuildId) || snap.servers[0];
      const guildVcs = selected ? snap.voiceChannels.filter((vc) => vc.guildId === selected.id) : [];
      return `
      <div class="cc-servers-grid">
        <div class="cc-servers-list" data-cc-scroll-key="srv-list">
          <div class="cc-section-title">Your Servers (${snap.servers.length})</div>
          ${snap.servers.length > 0 ? snap.servers.map(
        (srv) => `
            <button type="button"
                    class="cc-server-tile ${selected?.id === srv.id ? "is-selected" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="srv-${escapeAttr(srv.id)}"
                    data-cc-select-srv="${escapeAttr(srv.id)}">
              <div class="cc-srv-badge is-lg" style="background:${escapeAttr(srv.color)}">
                ${srv.iconUrl ? `<img src="${escapeAttr(srv.iconUrl)}" alt="" />` : escapeHtml(srv.short)}
              </div>
              <div class="cc-server-info">
                <div class="cc-server-name">${escapeHtml(srv.name)}</div>
                <div class="cc-server-sub">${srv.active ? "Loaded" : "Select to inspect"}${srv.unread ? " \u2022 Unread" : ""}</div>
              </div>
            </button>
          `
      ).join("") : `
            <div class="cc-empty-card">
              <div class="cc-h3">No servers detected yet</div>
              <p class="cc-body-text">Discord may still be loading your server sidebar. Open Classic UI or refresh the bridge.</p>
              <div class="cc-server-chips">
                <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="srv-sync-classic" data-cc-action="classic-ui">Open Classic UI</button>
              </div>
            </div>
          `}
        </div>

        <div class="cc-server-inspector cc-card" data-cc-scroll-key="srv-inspector">
          <div class="cc-inspector-head">
            <div>
              <h2 class="cc-h2">${escapeHtml(selected?.name || snap.activeServerName)}</h2>
              <div class="cc-muted-text">#${escapeHtml(snap.activeChannelName)}</div>
            </div>
            <div class="cc-dock-actions-inline">
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="srv-mark-read" data-cc-action="mark-read">
                \u2713 Mark Read
              </button>
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="srv-reply-top" data-cc-action="open-osk">
                Reply with Controller Keyboard
              </button>
            </div>
          </div>

          <div class="cc-section-title">Voice Channels</div>
          <div class="cc-vc-list is-compact" data-cc-scroll-key="srv-vc-list">
            ${guildVcs.length > 0 ? guildVcs.map(
        (vc) => `
                  <div class="cc-vc-row">
                    <button type="button"
                            class="cc-vc-card ${vc.joined ? "is-joined" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="srv-vc-${escapeAttr(vc.id)}"
                            data-cc-join-vc="${escapeAttr(vc.id)}"
                            data-cc-join-guild="${escapeAttr(vc.guildId)}"
                            data-cc-vc-joined="${vc.joined ? "true" : "false"}">
                      <div class="cc-vc-left">
                        <div class="cc-vc-info">
                          <div class="cc-vc-title">${escapeHtml(vc.name)}${vc.pinned ? " \u2605" : ""}</div>
                          ${vc.members.length > 0 ? `<div class="cc-vc-members">${escapeHtml(vc.members.map((m) => m.name).join(", "))}</div>` : ""}
                        </div>
                      </div>
                      <div class="cc-vc-right">
                        ${vc.members.length > 0 ? `
                          <div class="cc-vc-avatars">
                            ${vc.members.slice(0, 3).map(
          (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
        ).join("")}
                          </div>
                        ` : ""}
                        <span class="cc-join-pill ${vc.joined ? "is-leave" : ""}">${vc.joined ? "Connected \u2022 Leave" : `Join (${vc.members.length})`}</span>
                      </div>
                    </button>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-vc-pin-btn ${vc.pinned ? "is-pinned" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="srv-vc-pin-${escapeAttr(vc.id)}"
                            data-cc-pin-vc="${escapeAttr(vc.id)}"
                            title="${vc.pinned ? "Unpin Room" : "Pin Room to Top"}">
                      ${vc.pinned ? "\u2605" : "\u2606"}
                    </button>
                  </div>
                `
      ).join("") : '<div class="cc-empty-inline">Select this server tile to load its voice channels.</div>'}
          </div>

          <div class="cc-section-title">Text Channels</div>
          ${snap.textChannels.length > 0 ? `
            <div class="cc-channel-pills">
              ${snap.textChannels.map(
        (ch) => `
                <button type="button"
                        class="cc-channel-pill ${ch.active ? "is-active" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="srv-ch-${escapeAttr(ch.id)}"
                        data-cc-select-channel="${escapeAttr(ch.id)}"
                        data-cc-channel-guild="${escapeAttr(ch.guildId)}">
                  <span># ${escapeHtml(ch.name)}</span>
                  ${ch.unread ? '<span class="cc-unread-dot"></span>' : ""}
                </button>
              `
      ).join("")}
            </div>
          ` : '<div class="cc-empty-inline">Select this server tile to load its text channels.</div>'}

          <div class="cc-section-title">Recent Chat (#${escapeHtml(snap.activeChannelName)})</div>
          ${this.renderChatFeed(
        snap.messages,
        "No visible messages in the current text channel.",
        false
      )}
          <button type="button" class="cc-chat-composer" data-cc-focusable="true" data-cc-focus-key="srv-reply-osk" data-cc-action="open-osk">
            <span class="cc-chat-composer-placeholder">Message #${escapeHtml(snap.activeChannelName)}...</span>
            <span class="cc-join-pill">\u2715 Keyboard</span>
          </button>
        </div>
      </div>
    `;
    }
    renderMusicTab() {
      const sp = this.spotifySnap;
      const autoUnloadLabel = this.spotifyAutoUnloadMinutes === 0 ? "Off" : `${this.spotifyAutoUnloadMinutes} min`;
      if (!sp || !sp.active) {
        return `
        <div class="cc-card cc-sp-standby">
          <div class="cc-sp-standby-top">
            <div class="cc-sp-brand-pill">
              <span class="cc-sp-brand-dot" aria-hidden="true">${ICONS.music}</span>
              <span>Spotify Console Player</span>
              <span class="cc-sp-ram-tag">0 MB Idle RAM</span>
            </div>
            <div class="cc-sp-meta-row">
              <span class="cc-badge-pill ${this.spotifyNowPlayingToast ? "is-good" : ""}">
                Top-Right Song Toast: ${this.spotifyNowPlayingToast ? "On" : "Off"}
              </span>
              <span class="cc-badge-pill">Auto-Unload Paused: ${autoUnloadLabel}</span>
            </div>
          </div>

          <div class="cc-sp-standby-hero">
            <div class="cc-sp-hero-emblem" aria-hidden="true">${ICONS.music}</div>
            <div class="cc-sp-hero-copy">
              <h2 class="cc-sp-hero-title">Listen While You Play</h2>
              <p class="cc-sp-hero-sub">
                Spotify stays completely unloaded until you launch it here \u2014 keeping startup RAM at 0 MB while gaming. Launch on demand, browse your library with your controller, and unload anytime to reclaim every megabyte.
              </p>
              <div class="cc-sp-standby-actions">
                <button type="button" class="cc-btn cc-sp-launch-btn" data-cc-focusable="true" data-cc-focus-key="sp-launch" data-cc-action="sp-launch">
                  \u25B6 Launch Spotify Player
                </button>
                <button type="button" class="cc-btn cc-sp-secondary-btn" data-cc-focusable="true" data-cc-focus-key="sp-open-settings" data-cc-tab="settings">
                  Toast &amp; RAM Settings
                </button>
              </div>
            </div>
          </div>

          <div class="cc-sp-standby-features">
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Zero Startup Overhead</div>
              <div class="cc-sp-feature-sub">Lazy WebView spawns only on demand and auto-unloads when paused.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Top-Right Song Toast</div>
              <div class="cc-sp-feature-sub">Click-through album art &amp; track popup over fullscreen games.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">10-Foot Controller Deck</div>
              <div class="cc-sp-feature-sub">D-pad transport, playlist browsing, OSK search, and volume mix.</div>
            </div>
          </div>
        </div>
      `;
      }
      if (sp.needsLogin) {
        return `
        <div class="cc-card cc-sp-standby">
          <div class="cc-sp-standby-top">
            <div class="cc-sp-brand-pill">
              <span class="cc-sp-brand-dot" aria-hidden="true">${ICONS.music}</span>
              <span>Spotify Account Required</span>
            </div>
            <div class="cc-sp-meta-row">
              <span class="cc-badge-pill">Session Cookies Saved Automatically</span>
            </div>
          </div>

          <div class="cc-sp-standby-hero">
            <div class="cc-sp-hero-emblem" aria-hidden="true">${ICONS.music}</div>
            <div class="cc-sp-hero-copy">
              <h2 class="cc-sp-hero-title">Sign in to Spotify</h2>
              <p class="cc-sp-hero-sub">
                Open the Spotify sign-in page directly to log in. Your session cookies are saved automatically, and Spotify runs cleanly in the background afterward.
              </p>
              <div class="cc-sp-standby-actions">
                <button type="button" class="cc-btn cc-sp-launch-btn" data-cc-focusable="true" data-cc-focus-key="sp-open-login" data-cc-action="sp-open-login">
                  Sign In on Spotify
                </button>
                <button type="button" class="cc-btn cc-btn-danger cc-sp-secondary-btn" data-cc-focusable="true" data-cc-focus-key="sp-unload" data-cc-action="sp-unload">
                  Unload Spotify (0 MB)
                </button>
              </div>
            </div>
          </div>

          <div class="cc-sp-standby-features">
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Direct Sign-In Page</div>
              <div class="cc-sp-feature-sub">Opens accounts.spotify.com straight to email &amp; password with Controller Keyboard support.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Automatic Handoff</div>
              <div class="cc-sp-feature-sub">As soon as sign-in finishes, CouchCord returns to your Console Music deck.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Instant 0 MB Unload</div>
              <div class="cc-sp-feature-sub">Close the WebView anytime without affecting Discord voice or games.</div>
            </div>
          </div>
        </div>
      `;
      }
      if (!sp.authenticated) {
        return `
        <div class="cc-card cc-sp-standby">
          <div class="cc-sp-standby-top">
            <div class="cc-sp-brand-pill">
              <span class="cc-sp-brand-dot" aria-hidden="true">${ICONS.music}</span>
              <span>Starting Spotify</span>
            </div>
            <div class="cc-sp-meta-row">
              <span class="cc-badge-pill is-good">Loading Web Player...</span>
            </div>
          </div>

          <div class="cc-sp-standby-hero">
            <div class="cc-sp-hero-emblem cc-sp-pulse" aria-hidden="true">${ICONS.music}</div>
            <div class="cc-sp-hero-copy">
              <h2 class="cc-sp-hero-title">Connecting to Spotify...</h2>
              <p class="cc-sp-hero-sub">
                Syncing your Home shelves, playlists, stations, and playback state. Your Console Music deck will appear automatically in a moment.
              </p>
              <div class="cc-sp-standby-actions">
                <button type="button" class="cc-btn cc-sp-launch-btn" data-cc-focusable="true" data-cc-focus-key="sp-open-classic" data-cc-action="sp-open-classic">
                  Open Classic Spotify
                </button>
                <button type="button" class="cc-btn cc-btn-danger cc-sp-secondary-btn" data-cc-focusable="true" data-cc-focus-key="sp-unload" data-cc-action="sp-unload">
                  Cancel &amp; Unload (0 MB)
                </button>
              </div>
            </div>
          </div>

          <div class="cc-sp-standby-features">
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">L2 / R2 Sub-Views</div>
              <div class="cc-sp-feature-sub">Cycle Home, Library, Liked Songs, Queue, and Search instantly.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Auto-Syncing Library</div>
              <div class="cc-sp-feature-sub">No need to open Classic UI\u2014everything loads right here.</div>
            </div>
            <div class="cc-sp-feature-tile">
              <div class="cc-sp-feature-title">Top-Right Song Toast</div>
              <div class="cc-sp-feature-sub">Track changes pop up cleanly over fullscreen games.</div>
            </div>
          </div>
        </div>
      `;
      }
      const vol = Math.max(0, Math.min(100, sp.volume ?? 100));
      const prog = Math.max(0, Math.min(100, sp.progressPct ?? 0));
      const repeatLabel = sp.repeatMode === "track" ? "Repeat 1" : sp.repeatMode === "context" ? "Repeat All" : "Repeat Off";
      const view = sp.activeView || "home";
      const filteredCollections = this.spotifyFilter === "all" ? sp.collections : sp.collections.filter((c) => c.kind === this.spotifyFilter);
      const hasCollectionFilters = (view === "home" || view === "playlists" || view === "search") && sp.collections.length > 0;
      const lyricsLines = sp.lyricsLines || [];
      return `
      <div class="cc-music-grid cc-sp-tv-shell">
        <div class="cc-music-left">
          <section class="cc-card cc-sp-deck" data-cc-scroll-key="sp-deck">
            <div class="cc-sp-deck-top">
              <div class="cc-sp-status-pill">
                <span class="cc-sp-brand-dot" aria-hidden="true">${ICONS.music}</span>
                ${sp.isPlaying ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span><span>Playing</span>' : "<span>Spotify TV</span>"}
              </div>
              <div class="cc-sys-row-actions">
                <button type="button" class="cc-btn cc-btn-sm ${view === "lyrics" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-view-lyrics" data-cc-sp-view="lyrics">
                  Lyrics
                </button>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="sp-open-classic" data-cc-action="sp-open-classic">
                  Classic
                </button>
                <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="sp-unload" data-cc-action="sp-unload">
                  Unload
                </button>
              </div>
            </div>

            <div class="cc-sp-tv-stage">
              <div class="cc-sp-cover ${sp.isPlaying ? "is-playing" : ""}">
                <span class="cc-sp-tile-fallback">\u266A</span>
                ${sp.coverUrl ? `<img src="${escapeAttr(sp.coverUrl)}" alt="" />` : ""}
              </div>
              <div class="cc-sp-tv-meta-row">
                <div class="cc-sp-track-meta">
                  <div class="cc-sp-track-title">${escapeHtml(sp.trackTitle || "No track playing")}</div>
                  <div class="cc-sp-track-artist">${escapeHtml(sp.artistName || "Choose music on the right")}</div>
                  ${sp.albumName && sp.albumName.trim().toLowerCase() !== (sp.artistName || "").trim().toLowerCase() && sp.albumName.trim().toLowerCase() !== (sp.trackTitle || "").trim().toLowerCase() ? `<div class="cc-sp-track-album">${escapeHtml(sp.albumName)}</div>` : ""}
                </div>
                <button type="button"
                        class="cc-btn cc-btn-sm cc-sp-like-btn ${sp.isLiked ? "is-liked" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-like"
                        data-cc-sp-cmd="toggle-like"
                        aria-label="${sp.isLiked ? "Remove from Liked Songs" : "Save to Liked Songs"}">
                  ${sp.isLiked ? "\u2665" : "\u2661"}
                </button>
              </div>
            </div>

            <div class="cc-sp-progress-wrap" data-cc-focusable="true" data-cc-focus-key="sp-seek-row" data-cc-spotify-seek="true" title="D-Pad Left / Right to seek">
              <div class="cc-telemetry-bar cc-sp-seek-bar"><div class="cc-telemetry-fill cc-sp-fill" style="width:${prog}%"></div></div>
              <div class="cc-sp-time-row">
                <span class="cc-sp-elapsed">${escapeHtml(sp.elapsedText || "0:00")}</span>
                <span class="cc-sp-seek-hint">\u25C0 / \u25B6 Seek</span>
                <span class="cc-sp-duration">${escapeHtml(sp.durationText || "0:00")}</span>
              </div>
            </div>

            <div class="cc-sp-transport">
              <button type="button" class="cc-btn cc-sp-icon-btn ${sp.shuffle ? "is-on" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-shuffle" data-cc-sp-cmd="shuffle" title="Shuffle">\u{1F500}</button>
              <button type="button" class="cc-btn cc-sp-icon-btn" data-cc-focusable="true" data-cc-focus-key="sp-prev" data-cc-sp-cmd="prev" title="Previous">\u23EE</button>
              <button type="button" class="cc-btn cc-sp-play-btn" data-cc-focusable="true" data-cc-focus-key="sp-play" data-cc-sp-cmd="toggle-play" title="${sp.isPlaying ? "Pause" : "Play"}">
                ${sp.isPlaying ? "\u23F8" : "\u25B6"}
              </button>
              <button type="button" class="cc-btn cc-sp-icon-btn" data-cc-focusable="true" data-cc-focus-key="sp-next" data-cc-sp-cmd="next" title="Next">\u23ED</button>
              <button type="button" class="cc-btn cc-sp-icon-btn ${sp.repeatMode !== "off" ? "is-on" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-repeat" data-cc-sp-cmd="repeat" title="${repeatLabel}">
                ${sp.repeatMode === "track" ? "\u{1F502}" : "\u{1F501}"}
              </button>
            </div>

            <div class="cc-setting-row cc-sp-vol-row" data-cc-focusable="true" data-cc-focus-key="sp-vol-row" data-cc-spotify-vol="true">
              <div class="cc-sp-vol-head">
                <span class="cc-sp-vol-label">\u{1F50A} Volume</span>
                <div class="cc-telemetry-bar cc-sp-vol-bar">
                  <div class="cc-telemetry-fill cc-sp-fill" style="width:${vol}%"></div>
                </div>
                <div class="cc-slider-controls">
                  <button type="button" class="cc-mini-btn" data-cc-action="sp-vol-down" aria-label="Spotify Volume Down">\u2212</button>
                  <span class="cc-slider-pill cc-sp-vol-pct">${vol}%</span>
                  <button type="button" class="cc-mini-btn" data-cc-action="sp-vol-up" aria-label="Spotify Volume Up">+</button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div class="cc-music-right">
          <section class="cc-card cc-sp-browser">
            <div class="cc-sp-view-bar">
              <button type="button" class="cc-bumper-btn" data-cc-action="sp-view-prev" title="Previous Music View (L2)">L2</button>
              <div class="cc-sp-view-pills">
                <button type="button" class="cc-btn cc-btn-sm ${view === "home" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-view-home" data-cc-sp-view="home">Home</button>
                <button type="button" class="cc-btn cc-btn-sm ${view === "playlists" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-view-playlists" data-cc-sp-view="playlists">Library</button>
                <button type="button" class="cc-btn cc-btn-sm ${view === "liked" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-view-liked" data-cc-sp-view="liked">\u2665 Liked</button>
                <button type="button" class="cc-btn cc-btn-sm ${view === "queue" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-view-queue" data-cc-sp-view="queue">Up Next</button>
                <button type="button" class="cc-btn cc-btn-sm ${view === "search" ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sp-search-osk" data-cc-action="sp-search-osk">Search</button>
              </div>
              <button type="button" class="cc-bumper-btn" data-cc-action="sp-view-next" title="Next Music View (R2)">R2</button>
              <button type="button" class="cc-btn cc-btn-sm cc-sp-sync-btn" data-cc-focusable="true" data-cc-focus-key="sp-sync" data-cc-sp-cmd="sync" title="Refresh Spotify View">\u21BB</button>
            </div>

            ${view === "search" ? `
              <div class="cc-sp-search-box">
                <button type="button" class="cc-chat-composer cc-sp-search-trigger" data-cc-focusable="true" data-cc-focus-key="sp-search-bar" data-cc-action="sp-search-osk">
                  <span class="cc-chat-composer-placeholder">${sp.searchQuery ? escapeHtml(sp.searchQuery) : "What do you want to listen to?"}</span>
                  <span class="cc-join-pill cc-sp-kbd-pill">\u2715 Keyboard</span>
                </button>
                ${this.spotifyRecentSearches.length > 0 ? `
                  <div class="cc-sp-filter-row cc-sp-recent-row">
                    ${this.spotifyRecentSearches.map(
        (q, idx) => `
                      <button type="button" class="cc-channel-pill cc-sp-chip" data-cc-focusable="true" data-cc-focus-key="sp-rec-${idx}" data-cc-sp-recent="${escapeAttr(q)}">
                        \u{1F552} ${escapeHtml(q)}
                      </button>
                    `
      ).join("")}
                  </div>
                ` : ""}
              </div>
            ` : ""}

            ${view === "lyrics" ? `
              <div class="cc-sp-section-heading cc-sp-mt-md">Lyrics ${sp.trackTitle ? `\u2022 ${escapeHtml(sp.trackTitle)}` : ""}</div>
              <div class="cc-sys-list cc-sp-lyrics" data-cc-scroll-key="sp-lyrics">
                ${lyricsLines.length > 0 ? lyricsLines.map((line, idx) => {
        const activeIdx = sp.activeLyricIndex ?? null;
        const cls = activeIdx !== null && idx === activeIdx ? "is-active" : activeIdx !== null && idx < activeIdx ? "is-passed" : "";
        return `<div class="cc-sp-lyric-line ${cls}" data-cc-lyric-idx="${idx}">${escapeHtml(line)}</div>`;
      }).join("") : '<div class="cc-empty-inline">No lyrics available for the current track, or start playing a song to load lyrics.</div>'}
              </div>
            ` : `
              ${sp.tracks.length > 0 ? `
                <div class="cc-sp-subhead cc-sp-mt-sm">
                  <div class="cc-sp-section-heading">
                    ${view === "queue" ? `Up Next (${sp.tracks.length})` : sp.activeCollectionTitle ? `${escapeHtml(sp.activeCollectionTitle)}` : `Tracks (${sp.tracks.length})`}
                  </div>
                  ${view !== "queue" ? '<button type="button" class="cc-btn cc-btn-sm cc-sp-green-pill" data-cc-focusable="true" data-cc-focus-key="sp-play-context" data-cc-sp-cmd="play-context">\u25B6 Play All</button>' : ""}
                </div>
                <div class="cc-sys-list cc-sp-track-table ${sp.collections.length === 0 ? "is-expanded" : "cc-sp-tracks"}" data-cc-scroll-key="sp-tracks">
                  ${sp.tracks.map(
        (tr, idx) => `
                    <button type="button"
                            class="cc-sp-track-row ${tr.isPlaying ? "is-active" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sp-tr-${idx}"
                            data-cc-sp-track="${idx}">
                      <span class="cc-sp-tr-num">${tr.isPlaying ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : idx + 1}</span>
                      <div class="cc-sp-row-thumb"><span class="cc-sp-tile-fallback">\u266A</span>${tr.coverUrl ? `<img src="${escapeAttr(tr.coverUrl)}" alt="" />` : ""}</div>
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">${escapeHtml(tr.title)}</div>
                        <div class="cc-sys-sub">${escapeHtml(tr.artist || tr.album || "Spotify")}</div>
                      </div>
                      <span class="cc-sp-tr-dur">${escapeHtml(tr.duration || (tr.isPlaying ? "Now" : ""))}</span>
                    </button>
                  `
      ).join("")}
                </div>
              ` : ""}

              ${hasCollectionFilters ? `
                <div class="cc-sp-subhead cc-sp-mt-sm">
                  <div class="cc-sp-section-heading">
                    ${view === "home" ? "Jump Back In" : view === "search" ? "Browse Results" : "Your Library"}
                  </div>
                  <div class="cc-sp-filter-row cc-sp-mb-0">
                    ${[
        ["all", "All"],
        ["playlist", "Playlists"],
        ["album", "Albums"],
        ["station", "Stations"],
        ["artist", "Artists"]
      ].map(
        ([fKey, fLabel]) => `
                      <button type="button"
                              class="cc-channel-pill cc-sp-chip ${this.spotifyFilter === fKey ? "is-active" : ""}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sp-filt-${fKey}"
                              data-cc-sp-filter="${fKey}">
                        ${fLabel}
                      </button>
                    `
      ).join("")}
                  </div>
                </div>
                <div class="cc-sp-card-grid ${sp.tracks.length === 0 ? "is-expanded" : "cc-sp-collections"}" data-cc-scroll-key="sp-collections">
                  ${filteredCollections.length > 0 ? filteredCollections.map(
        (col, idx) => `
                        <button type="button"
                                class="cc-sp-card-tile ${col.isActive ? "is-active" : ""}"
                                data-cc-focusable="true"
                                data-cc-focus-key="sp-col-${idx}"
                                data-cc-sp-collection="${escapeAttr(col.href)}">
                          <div class="cc-sp-tile-art">
                            <span class="cc-sp-tile-fallback">\u266A</span>
                            ${col.coverUrl ? `<img src="${escapeAttr(col.coverUrl)}" alt="" />` : ""}
                            <span class="cc-sp-tile-play" aria-hidden="true">\u25B6</span>
                          </div>
                          <div class="cc-sp-tile-title">${escapeHtml(col.title)}</div>
                          <div class="cc-sp-tile-sub">${escapeHtml(col.subtitle)}</div>
                        </button>
                      `
      ).join("") : '<div class="cc-empty-inline">No items match this filter. Select All or switch views with L2 / R2.</div>'}
                </div>
              ` : sp.tracks.length === 0 ? '<div class="cc-empty-inline cc-sp-mt-lg">Use L2 / R2 to switch between Home, Library, Liked Songs, Up Next, and Search \u2014 or press \u21BB Sync.</div>' : ""}
            `}
          </section>
        </div>
      </div>
    `;
    }
    renderSystemTab() {
      const sys = this.systemSnap;
      const activeGame = this.getActiveGame();
      const fgApp = activeGame || sys?.apps[0] || null;
      const prefOutId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
      const prefInId = sys?.preferredAudioInputId ?? this.preferredAudioInputId;
      const audioDisplaced = this.isPreferredAudioDisplaced();
      const prefOutName = this.getPreferredAudioOutputName();
      const netLabel = sys?.ethernetConnected ? "Wired Ethernet Connected" : sys?.wifiConnectedSsid ? `Wi-Fi Connected (${sys.wifiConnectedSsid})` : sys?.wifiEnabled ? "Wi-Fi Enabled (Disconnected)" : "Offline (Wi-Fi Off)";
      const cpuPct = Math.max(0, Math.min(100, sys?.cpuPercent ?? 0));
      const ramPct = Math.max(0, Math.min(100, sys?.ramPercent ?? 0));
      const ramUsedGb = ((sys?.ramUsedMb ?? 0) / 1024).toFixed(1);
      const ramTotalGb = ((sys?.ramTotalMb ?? 0) / 1024).toFixed(1);
      const hasGpu = typeof sys?.gpuPercent === "number";
      const gpuPct = hasGpu ? Math.max(0, Math.min(100, sys?.gpuPercent ?? 0)) : 0;
      const gpuName = sys?.gpuName || "Graphics Adapter";
      const gpuVram = typeof sys?.gpuVramUsedMb === "number" && typeof sys?.gpuVramTotalMb === "number" && sys.gpuVramTotalMb > 0 ? `${(sys.gpuVramUsedMb / 1024).toFixed(1)} / ${(sys.gpuVramTotalMb / 1024).toFixed(1)} GB VRAM` : sys ? gpuName : "Sampling...";
      const toneClass = (pct) => pct >= 85 ? "is-hot" : pct >= 65 ? "is-warn" : "";
      const disp = sys?.display ?? null;
      const hdrOn = Boolean(disp?.hdrEnabled ?? disp?.hdr);
      const hdrSupported = disp?.hdrSupported !== false;
      const rates = disp?.availableRates ?? disp?.availableRefreshRates;
      let nextHz = (disp?.refreshHz ?? 60) >= 120 ? 60 : 120;
      if (rates && rates.length > 1) {
        const sorted = [...rates].sort((a, b) => a - b);
        const idx = sorted.indexOf(disp.refreshHz);
        nextHz = sorted[(idx + 1) % sorted.length];
      } else if (disp?.maxRefreshHz && disp.maxRefreshHz > disp.refreshHz) {
        nextHz = disp.maxRefreshHz;
      }
      const detectedLaunchers = sys?.launchers || [];
      const controllers = this.getControllers();
      return `
      <div class="cc-system-grid">
        <section class="cc-card cc-telemetry-card">
          <div class="cc-dock-head">
            <div>
              <div class="cc-section-title">PC Performance Monitor</div>
              <h2 class="cc-h2">${escapeHtml(gpuName)}</h2>
            </div>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="sys-refresh" data-cc-action="sys-refresh">
              Refresh Stats
            </button>
          </div>
          <div class="cc-telemetry-grid">
            <div class="cc-telemetry-tile" data-cc-telemetry-tile="cpu">
              <div class="cc-telemetry-head">
                <span class="cc-telemetry-label">CPU Usage</span>
                <span class="cc-telemetry-val">${sys ? `${cpuPct}%` : "--"}</span>
              </div>
              <div class="cc-telemetry-bar"><div class="cc-telemetry-fill ${toneClass(cpuPct)}" style="width:${cpuPct}%"></div></div>
              <div class="cc-sys-sub">System processor load</div>
            </div>
            <div class="cc-telemetry-tile" data-cc-telemetry-tile="ram">
              <div class="cc-telemetry-head">
                <span class="cc-telemetry-label">RAM Usage</span>
                <span class="cc-telemetry-val">${sys ? `${ramPct}%` : "--"}</span>
              </div>
              <div class="cc-telemetry-bar"><div class="cc-telemetry-fill ${toneClass(ramPct)}" style="width:${ramPct}%"></div></div>
              <div class="cc-sys-sub">${sys?.ramTotalMb ? `${ramUsedGb} / ${ramTotalGb} GB \u2022 CouchCord ${sys.ramMb} MB` : `CouchCord ${sys?.ramMb ?? 0} MB`}</div>
            </div>
            <div class="cc-telemetry-tile" data-cc-telemetry-tile="gpu">
              <div class="cc-telemetry-head">
                <span class="cc-telemetry-label">GPU Usage</span>
                <span class="cc-telemetry-val">${this.formatGpuTelemetryValue(hasGpu, gpuPct, sys?.gpuTempC)}</span>
              </div>
              <div class="cc-telemetry-bar"><div class="cc-telemetry-fill ${toneClass(gpuPct)}" style="width:${gpuPct}%"></div></div>
              <div class="cc-sys-sub">${escapeHtml(gpuVram)}</div>
            </div>
          </div>
        </section>

        <section class="cc-card">
          <div class="cc-dock-head">
            <div>
              <div class="cc-section-title">Launchers &amp; Running Apps</div>
              <h2 class="cc-h2">${fgApp ? escapeHtml(fgApp.title) : "Desktop &amp; Games"}</h2>
            </div>
          </div>

          <div class="cc-action-grid" style="margin-top:14px;">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-return-game"
                    data-cc-action="refocus-game"
                    ${activeGame ? "" : "disabled"}>
              ${activeGame ? `\u{1F3AE} Return to ${escapeHtml(activeGame.title.slice(0, 18))}` : "\u{1F3AE} Return to Game"}
            </button>
            <button type="button" class="cc-btn ${fgApp ? "cc-btn-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="sys-close-fg" data-cc-action="sys-close-fg" ${fgApp ? `data-cc-close-hwnd="${fgApp.hwnd}" data-cc-close-title="${escapeAttr(fgApp.title)}"` : "disabled"}>
              ${fgApp ? `Close ${escapeHtml(fgApp.title.slice(0, 18))}` : "No App Detected"}
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-air-mouse"
                    data-cc-action="toggle-air-mouse">
              \u{1F5B1}\uFE0F Air Mouse
            </button>
            <button type="button"
                    class="cc-btn cc-btn-danger"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-force-kill"
                    data-cc-action="force-kill-game">
              \u26A1 Force Kill Frozen Game
            </button>
          </div>

          ${detectedLaunchers.length > 0 ? `
            <div class="cc-section-title" style="margin-top:16px;">Game Launchers</div>
            <div class="cc-launcher-grid">
              ${detectedLaunchers.map(
        (launcher) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${launcher.running ? "cc-btn-active-green" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="sys-launcher-${escapeAttr(launcher.id)}"
                        data-cc-launcher-id="${escapeAttr(launcher.id)}"
                        data-cc-launcher-name="${escapeAttr(launcher.name)}">
                  ${launcher.running ? `\u21A9 ${escapeHtml(launcher.name)}` : `\u{1F680} ${escapeHtml(launcher.name)}`}
                </button>
              `
      ).join("")}
            </div>
          ` : `
            <div class="cc-action-grid" style="margin-top:10px;">
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sys-playnite" data-cc-action="sys-playnite">
                ${sys?.playniteRunning ? "Return to Playnite" : "Launch Playnite Fullscreen"}
              </button>
            </div>
          `}

          <div class="cc-section-title" style="margin-top:18px;">Open Applications (${sys?.apps.length ?? 0})</div>
          <div class="cc-sys-list" data-cc-scroll-key="sys-apps">
            ${sys && sys.apps.length > 0 ? sys.apps.map(
        (app, idx) => `
                  <div class="cc-sys-row ${app.isGame ? "is-active" : ""}">
                    <div class="cc-sys-meta">
                      <div class="cc-sys-title">${app.isGame ? "\u{1F3AE} " : ""}${escapeHtml(app.title)}</div>
                      <div class="cc-sys-sub">${escapeHtml(app.exeName)} \u2022 PID ${app.pid}</div>
                    </div>
                    <div class="cc-sys-row-actions">
                      <button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="sys-app-focus-${idx}" data-cc-focus-hwnd="${app.hwnd}">
                        Switch
                      </button>
                      <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="sys-app-close-${idx}" data-cc-close-hwnd="${app.hwnd}" data-cc-close-title="${escapeAttr(app.title)}">
                        Close
                      </button>
                    </div>
                  </div>
                `
      ).join("") : '<div class="cc-empty-inline">Scanning open windows...</div>'}
          </div>
        </section>

        <section class="cc-card">
          <div class="cc-section-title">Couch Shell &amp; PC Power</div>
          <div class="cc-action-grid is-two" style="margin-bottom:12px;">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-exit-desktop"
                    data-cc-action="exit-to-desktop">
              \u{1F5A5} Exit to Windows Desktop
            </button>
            <button type="button"
                    class="cc-btn ${this.couchShellMode ? "cc-btn-active-green" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-shell-toggle"
                    data-cc-action="set-toggle-shell-mode">
              \u{1F6CB} Couch Shell Boot: ${this.couchShellMode ? "On" : "Off"}
            </button>
          </div>
          <div class="cc-action-grid is-three" style="margin-bottom:18px;">
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sys-pwr-sleep" data-cc-power="sleep">
              Sleep PC
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sys-pwr-restart" data-cc-power="restart">
              Restart
            </button>
            <button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="sys-pwr-shutdown" data-cc-power="shutdown">
              Shut Down
            </button>
          </div>

          <div class="cc-section-title">Audio Output &amp; Microphone</div>
          ${audioDisplaced ? `
            <button type="button"
                    class="cc-btn cc-btn-primary cc-restore-tv-banner"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-restore-tv"
                    data-cc-action="restore-tv-audio">
              \u{1F50A} Restore TV Audio (${escapeHtml(prefOutName)})
            </button>
          ` : ""}
          ${this.renderSystemEndpointSlider("output", "Master Volume", sys?.defaultOutputVolume ?? 100, Boolean(sys?.defaultOutputMuted))}
          <div class="cc-sys-list" data-cc-scroll-key="sys-out">
            ${sys && sys.audioOutputs.length > 0 ? sys.audioOutputs.map((dev, idx) => {
        const isPinned = Boolean(prefOutId && prefOutId === dev.id);
        return `
                  <div class="cc-audio-row-wrap">
                    <button type="button"
                            class="cc-sys-row ${dev.isDefault ? "is-active" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-out-${idx}"
                            data-cc-audio-id="${escapeAttr(dev.id)}"
                            data-cc-audio-name="${escapeAttr(dev.name)}">
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">\u{1F50A} ${escapeHtml(dev.name)}</div>
                        <div class="cc-sys-sub">${isPinned ? "\u2605 Pinned TV Audio" : "Output Speaker / TV"}</div>
                      </div>
                      <span class="cc-badge-pill ${dev.isDefault ? "is-good" : ""}">${dev.isDefault ? "Default" : "Set Output"}</span>
                    </button>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? "cc-btn-active-green" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-out-pin-${idx}"
                            data-cc-pin-audio="output"
                            data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                            data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                            data-cc-pin-active="${isPinned ? "true" : "false"}"
                            title="${isPinned ? "Unpin TV Audio" : "Pin as Preferred TV Audio"}">
                      ${isPinned ? "\u2605 Pinned" : "\u2605 Pin TV"}
                    </button>
                  </div>
                `;
      }).join("") : '<div class="cc-empty-inline">No playback devices detected.</div>'}
          </div>

          <div class="cc-section-title" style="margin-top:16px;">Microphone Input</div>
          ${this.renderSystemEndpointSlider("input", "Mic Gain", sys?.defaultInputVolume ?? 100, Boolean(sys?.defaultInputMuted))}
          <div class="cc-sys-list" data-cc-scroll-key="sys-in">
            ${sys && sys.audioInputs.length > 0 ? sys.audioInputs.map((dev, idx) => {
        const isPinned = Boolean(prefInId && prefInId === dev.id);
        return `
                  <div class="cc-audio-row-wrap">
                    <button type="button"
                            class="cc-sys-row ${dev.isDefault ? "is-active" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-in-${idx}"
                            data-cc-audio-id="${escapeAttr(dev.id)}"
                            data-cc-audio-name="${escapeAttr(dev.name)}">
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">\u{1F399}\uFE0F ${escapeHtml(dev.name)}</div>
                        <div class="cc-sys-sub">${isPinned ? "\u2605 Pinned Microphone" : "Recording Microphone"}</div>
                      </div>
                      <span class="cc-badge-pill ${dev.isDefault ? "is-good" : ""}">${dev.isDefault ? "Default" : "Set Mic"}</span>
                    </button>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? "cc-btn-active-green" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-in-pin-${idx}"
                            data-cc-pin-audio="input"
                            data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                            data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                            data-cc-pin-active="${isPinned ? "true" : "false"}"
                            title="${isPinned ? "Unpin Microphone" : "Pin as Preferred Microphone"}">
                      ${isPinned ? "\u2605 Pinned" : "\u2605 Pin Mic"}
                    </button>
                  </div>
                `;
      }).join("") : '<div class="cc-empty-inline">No microphones detected.</div>'}
          </div>
        </section>

        <section class="cc-card">
          <div class="cc-section-title">Per-App Audio Mixer &amp; Game/Chat Balance</div>
          ${this.renderGameChatBalanceSlider("sys-game-chat-mix", false)}
          ${this.renderAppAudioMixer(sys?.appAudioSessions)}
        </section>

        <section class="cc-card">
          <div class="cc-dock-head">
            <div>
              <div class="cc-section-title">Bluetooth &amp; Controllers</div>
              <div class="cc-badge-pill ${sys?.bluetoothEnabled ? "is-good" : "is-warn"}">
                ${sys?.bluetoothEnabled ? "Bluetooth Radio On" : "Bluetooth Radio Off"}
              </div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button" class="cc-btn cc-btn-sm ${sys?.bluetoothEnabled ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sys-bt-radio" data-cc-action="sys-bt-radio" data-cc-bt-next="${sys?.bluetoothEnabled ? "false" : "true"}">
                ${sys?.bluetoothEnabled ? "Turn Off" : "Turn On"}
              </button>
              <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="sys-bt-disc-pad" data-cc-action="sys-bt-disc-pad">
                Disconnect Pad
              </button>
            </div>
          </div>

          ${controllers.length > 0 ? `
            <div class="cc-ctrl-battery-strip">
              ${controllers.map((ctrl) => {
        const hasPct = typeof ctrl.percent === "number";
        const isLow = hasPct && ctrl.percent <= 15 && !ctrl.charging;
        const pctText = hasPct ? `${Math.round(ctrl.percent)}%` : escapeHtml(ctrl.levelLabel || (ctrl.wired ? "Wired" : "Connected"));
        return `
                <span class="cc-badge-pill ${isLow ? "is-warn" : "is-good"}">
                  \u{1F3AE} ${escapeHtml(ctrl.name || "Controller")} \u2022 ${ctrl.charging ? "\u26A1" : "\u{1F50B}"} ${pctText}${ctrl.charging ? " (Charging)" : ""}
                </span>
              `;
      }).join("")}
            </div>
          ` : ""}

          <div class="cc-sys-list" style="margin-top:14px;" data-cc-scroll-key="sys-bt">
            ${sys && sys.bluetoothDevices.length > 0 ? sys.bluetoothDevices.map(
        (bt, idx) => `
                  <div class="cc-sys-row ${bt.connected ? "is-active" : ""}">
                    <div class="cc-sys-meta">
                      <div class="cc-sys-title">${escapeHtml(bt.name)}</div>
                      <div class="cc-sys-sub">${escapeHtml(bt.category)} \u2022 ${bt.connected ? "Connected" : "Paired"}</div>
                    </div>
                    <button type="button"
                            class="cc-btn cc-btn-sm ${bt.connected ? "cc-btn-danger" : "cc-btn-primary"}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-bt-dev-${idx}"
                            data-cc-bt-id="${escapeAttr(bt.id)}"
                            data-cc-bt-connect="${bt.connected ? "false" : "true"}"
                            data-cc-bt-name="${escapeAttr(bt.name)}">
                      ${bt.connected ? "Disconnect" : "Connect"}
                    </button>
                  </div>
                `
      ).join("") : '<div class="cc-empty-inline">No paired Bluetooth devices found.</div>'}
          </div>
        </section>

        <section class="cc-card cc-display-card">
          <div class="cc-dock-head">
            <div>
              <div class="cc-section-title">TV &amp; Display</div>
              <h2 class="cc-h2">${disp ? `${disp.width}\xD7${disp.height} @ ${disp.refreshHz} Hz` : "Primary Display"}</h2>
            </div>
            ${disp ? `
              <span class="cc-badge-pill ${hdrOn ? "is-good" : ""}">
                HDR ${hdrOn ? "On" : "Off"}
              </span>
            ` : ""}
          </div>
          ${disp ? `
            <div class="cc-display-summary">
              <span class="cc-badge-pill">${disp.width}\xD7${disp.height} @ ${disp.refreshHz} Hz</span>
              <span class="cc-badge-pill">Scale ${disp.scalePercent}%</span>
              <span class="cc-badge-pill ${hdrOn ? "is-good" : ""}">HDR ${hdrOn ? "Enabled" : "Disabled"}</span>
            </div>
            <div class="cc-action-grid" style="margin-top:14px;">
              <button type="button"
                      class="cc-btn ${hdrOn ? "cc-btn-active-green" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-disp-hdr"
                      data-cc-action="sys-disp-hdr"
                      data-cc-hdr-next="${hdrOn ? "false" : "true"}"
                      ${hdrSupported ? "" : "disabled"}>
                ${hdrSupported ? `HDR: ${hdrOn ? "On" : "Off"}` : "HDR: Not Supported"}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-disp-hz"
                      data-cc-disp-mode="${disp.width}:${disp.height}:${nextHz}">
                Switch to ${nextHz} Hz
              </button>
            </div>
            <div class="cc-section-title" style="margin-top:14px;">Safe Resolution Presets</div>
            <div class="cc-display-presets">
              ${[
        ["1080p", 1920, 1080],
        ["1440p", 2560, 1440],
        ["4K", 3840, 2160]
      ].map(([label, w, h]) => {
        const isCurrent = disp.width === w && disp.height === h;
        return `
                <button type="button"
                        class="cc-btn cc-btn-sm ${isCurrent ? "cc-btn-active-green" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="sys-disp-${label}"
                        data-cc-disp-mode="${w}:${h}:${disp.refreshHz || 60}">
                  ${label}
                </button>
              `;
      }).join("")}
            </div>
          ` : '<div class="cc-empty-inline">Reading active TV / monitor display mode...</div>'}
        </section>

        <section class="cc-card">
          <div class="cc-dock-head">
            <div>
              <div class="cc-section-title">Internet &amp; Wi-Fi</div>
              <div class="cc-badge-pill ${sys?.ethernetConnected || sys?.wifiConnectedSsid ? "is-good" : "is-warn"}">
                ${escapeHtml(netLabel)}
              </div>
            </div>
            <button type="button" class="cc-btn cc-btn-sm ${sys?.wifiEnabled ? "cc-btn-active-green" : ""}" data-cc-focusable="true" data-cc-focus-key="sys-wifi-toggle" data-cc-action="sys-wifi-toggle" data-cc-wifi-next="${sys?.wifiEnabled ? "false" : "true"}">
              ${sys?.wifiEnabled ? "Wi-Fi On" : "Wi-Fi Off"}
            </button>
          </div>

          <div class="cc-sys-list" style="margin-top:14px; max-height:220px;" data-cc-scroll-key="sys-wifi">
            ${sys && sys.wifiNetworks.length > 0 ? sys.wifiNetworks.map(
        (net, idx) => `
                  <button type="button"
                          class="cc-sys-row ${net.connected ? "is-active" : ""}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sys-wifi-${idx}"
                          data-cc-wifi-ssid="${escapeAttr(net.ssid)}">
                    <div class="cc-sys-meta cc-text-left">
                      <div class="cc-sys-title">${escapeHtml(net.ssid)}</div>
                      <div class="cc-sys-sub">Signal: ${escapeHtml(net.signal)}</div>
                    </div>
                    <span class="cc-badge-pill ${net.connected ? "is-good" : ""}">${net.connected ? "Connected" : "Connect"}</span>
                  </button>
                `
      ).join("") : '<div class="cc-empty-inline">No visible Wi-Fi networks.</div>'}
          </div>
        </section>
      </div>
    `;
    }
    renderConsoleToggle(opts) {
      return `
      <button type="button"
              class="cc-setting-toggle ${opts.isOn ? "is-on" : ""}"
              role="switch"
              aria-checked="${opts.isOn ? "true" : "false"}"
              data-cc-focusable="true"
              data-cc-focus-key="${escapeAttr(opts.focusKey)}"
              data-cc-action="${escapeAttr(opts.action)}"
              ${opts.extraAttrs || ""}>
        <span class="cc-toggle-state">${opts.isOn ? "ON" : "OFF"}</span>
        <span class="cc-toggle-track"><span class="cc-toggle-thumb"></span></span>
      </button>
    `;
    }
    renderSettingsTab(snap) {
      const sys = this.systemSnap;
      const opacityPct = Math.round(this.bgOpacity * 100);
      const ecoLabel = this.ecoSuspendMinutes === 0 ? "OFF" : `${this.ecoSuspendMinutes} MIN`;
      const spUnloadLabel = this.spotifyAutoUnloadMinutes === 0 ? "OFF" : `${this.spotifyAutoUnloadMinutes} MIN`;
      const updateStatusText = this.updateState === "checking" ? "Checking GitHub for updates..." : this.updateState === "up-to-date" ? "You're up to date." : this.updateState === "available" ? `Version ${this.availableUpdate?.version || ""} is ready.` : this.updateState === "downloading" ? this.updateDownloadPercent === null ? "Downloading update..." : `Downloading update... ${this.updateDownloadPercent}%` : this.updateState === "installing" ? "Installing update and restarting CouchCord..." : this.updateState === "error" ? `Update check failed: ${this.updateError}` : "Check for a newer stable release on GitHub.";
      const updateActionLabel = this.updateState === "checking" ? "Checking..." : this.updateState === "downloading" || this.updateState === "installing" ? "Updating..." : this.updateState === "available" ? "Review update" : this.updateState === "error" ? "Try again" : "Check for updates";
      const updateActionDisabled = this.updateState === "checking" || this.updateState === "downloading" || this.updateState === "installing";
      const controllers = this.getControllers();
      const primaryCtrl = controllers[0] ?? null;
      const ctrlConnected = this.gamepadStatus.connected || Boolean(primaryCtrl);
      const ctrlName = primaryCtrl?.name || this.gamepadStatus.name || "DualSense / XInput";
      const ctrlBatText = primaryCtrl && typeof primaryCtrl.percent === "number" ? `${primaryCtrl.charging ? "\u26A1 " : ""}${Math.round(primaryCtrl.percent)}%` : primaryCtrl?.wired ? "USB Wired" : ctrlConnected ? "Connected" : "Standby";
      const disp = sys?.display ?? null;
      const resTier = disp ? disp.width >= 3840 ? "4K UHD" : disp.height >= 1440 ? "1440p QHD" : disp.height >= 1080 ? "1080p FHD" : `${disp.width}\xD7${disp.height}` : "Auto Display";
      const hdrActive = Boolean(disp?.hdrEnabled ?? disp?.hdr);
      const displayText = disp ? `${resTier} \xB7 ${disp.refreshHz} Hz \xB7 ${hdrActive ? "HDR" : "SDR"}` : "4K / 1080p \xB7 Auto Hz";
      const memText = sys ? `${sys.ramMb} MB \xB7 ${this.ramSaver ? "Eco Guard" : "Standard"}` : `Measuring...`;
      const activeProf = this.getActiveStudioProfile();
      const studioModeShort = activeProf?.outputMode === "virtual_x360" ? "Xbox 360" : activeProf?.outputMode === "virtual_ds4" ? "DS4" : "Passthrough";
      const categories = [
        {
          id: "controller",
          icon: ICONS.gamepad,
          label: "Controller & Input",
          meta: `${studioModeShort} \xB7 ${ctrlBatText}`,
          title: "Controller & Input",
          subtitle: "Virtual Xbox 360 / DS4 emulation, HidHide device hiding, stick curves, remapping, macros, and per-game auto-profiles."
        },
        {
          id: "display",
          icon: ICONS.monitor,
          label: "Display & Shell",
          meta: `${this.uiScalePct}% Scale \xB7 ${this.couchShellMode ? "Shell On" : "Windowed"}`,
          title: "Display & Shell",
          subtitle: "Windows startup shell behavior, TV overscan safe-zone, 10-foot scaling, and overlay translucency."
        },
        {
          id: "audio",
          icon: ICONS.headphones,
          label: "Sound & Party Audio",
          meta: `${sfx.enabled ? "SFX On" : "SFX Off"} \xB7 ${this.audioHijackGuard ? "Audio Shield" : "Standard"}`,
          title: "Sound & Party Audio",
          subtitle: "Console navigation SFX, controller headphone hijack guard, smart voice ducking, and Spotify overlay preferences."
        },
        {
          id: "memory",
          icon: ICONS.cpu,
          label: "Memory & Eco",
          meta: memText,
          title: "Memory & Performance",
          subtitle: "Keep background memory lean while gaming by trimming WebView2 working set and suspending idle tabs."
        },
        {
          id: "profile",
          icon: ICONS.user,
          label: "Profile & Device",
          meta: snap.selfName || "Discord Player",
          title: "Profile & Connected Hardware",
          subtitle: "Signed-in Discord account, connected controller hardware status, and live output display summary."
        },
        {
          id: "system",
          icon: ICONS.shield,
          label: "System & Updates",
          meta: this.availableUpdate ? `v${this.availableUpdate.version} ready` : "v0.3.1 \xB7 Uninstall",
          title: "System, Updates & Clean Uninstall",
          subtitle: "Manage CouchCord software updates, DS4Windows profile synchronization, or completely uninstall CouchCord."
        }
      ];
      const currentCat = categories.find((c) => c.id === this.settingsCategory) || categories[0];
      const statusLabels = {
        online: "Online",
        idle: "Idle",
        dnd: "Do Not Disturb",
        invisible: "Invisible"
      };
      let detailBodyHtml = "";
      if (this.settingsCategory === "controller") {
        detailBodyHtml = renderControllerStudioTab({
          store: this.controllerStore,
          driverStatus: this.driverStatus,
          driverInstallBusy: this.driverInstallBusy,
          subTab: this.studioSubTab,
          stickSide: this.studioStickSide,
          captureSource: this.studioCaptureSource,
          macroEditId: this.studioMacroEditId,
          studioSaving: this.studioSaving,
          nativePad: this.nativePad,
          gameLibrary: this.gameLibrary,
          runningApps: this.systemSnap?.apps || [],
          rumbleTestActive: this.rumbleTestActive
        });
      } else if (this.settingsCategory === "display") {
        detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Start on Windows Boot</div>
              <div class="cc-ps-row-sub">Launch CouchCord silently at Windows sign-in</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: Boolean(sys?.autostartEnabled),
          focusKey: "set-autostart",
          action: "set-toggle-autostart",
          extraAttrs: `data-cc-autostart-next="${sys?.autostartEnabled ? "false" : "true"}"`
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Couch Shell Mode (Fullscreen Boot)</div>
              <div class="cc-ps-row-sub">Boot straight into the TV console overlay while keeping Desktop 1-click away</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.couchShellMode,
          focusKey: "set-couch-shell",
          action: "set-toggle-shell-mode"
        })}
          </div>

          <div class="cc-ps-row cc-ps-row-meter"
               data-cc-focusable="true"
               data-cc-focus-key="set-safe-zone-slider"
               data-cc-setting-slider="safe-zone"
               title="D-Pad Left / Right adjusts TV overscan margin">
            <div class="cc-meter-header">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">TV Safe-Zone Margin</div>
                <div class="cc-ps-row-sub">Inset the overlay inside TV overscan edges (${this.tvSafeZonePct.toFixed(1)}%)</div>
              </div>
              <span class="cc-ps-hint">\u25C4 D-Pad \u25BA</span>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-action="safe-zone-down" aria-label="Decrease safe zone">\u2212</button>
              <div class="cc-console-meter" aria-hidden="true">
                <div class="cc-console-meter-fill" style="width:${Math.round(this.tvSafeZonePct / 6 * 100)}%"></div>
                <div class="cc-console-meter-ticks"></div>
              </div>
              <span class="cc-slider-pill">${this.tvSafeZonePct.toFixed(1)}%</span>
              <button type="button" class="cc-mini-btn" data-cc-action="safe-zone-up" aria-label="Increase safe zone">+</button>
            </div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">10-Foot UI Scale</div>
              <div class="cc-ps-row-sub">Adjust interface scale for living-room TV viewing distance</div>
            </div>
            <div class="cc-sys-row-actions">
              ${[90, 100, 115, 130].map(
          (pct) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${this.uiScalePct === pct ? "cc-btn-active-green" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="set-scale-${pct}"
                        data-cc-oobe-scale="${pct}">
                  ${pct}%
                </button>
              `
        ).join("")}
            </div>
          </div>

          <div class="cc-ps-row cc-ps-row-meter"
               data-cc-focusable="true"
               data-cc-focus-key="set-opacity-slider"
               data-cc-setting-slider="bg-opacity"
               title="D-Pad Left / Right adjusts transparency">
            <div class="cc-meter-header">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Background Transparency</div>
                <div class="cc-ps-row-sub">Lower percentage reveals more of your running game behind the overlay</div>
              </div>
              <span class="cc-ps-hint">\u25C4 D-Pad \u25BA</span>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-action="opacity-down" aria-label="Decrease transparency">\u2212</button>
              <div class="cc-console-meter" aria-hidden="true">
                <div class="cc-console-meter-fill" style="width:${opacityPct}%"></div>
                <div class="cc-console-meter-ticks"></div>
              </div>
              <span class="cc-slider-pill">${opacityPct}%</span>
              <button type="button" class="cc-mini-btn" data-cc-action="opacity-up" aria-label="Increase transparency">+</button>
            </div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Auto-Open Controller Keyboard</div>
              <div class="cc-ps-row-sub">Show transparent on-screen keyboard on text inputs when navigating by controller</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.autoOsk,
          focusKey: "set-auto-osk",
          action: "set-toggle-auto-osk"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Console Setup &amp; Calibration Wizard</div>
              <div class="cc-ps-row-sub">Run the 5-step controller, TV safe-zone, HDMI audio &amp; gyro setup guide</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-open-guide"
                    data-cc-action="open-guide">
              Open Setup Guide
            </button>
          </div>
        </div>
      `;
      } else if (this.settingsCategory === "audio") {
        detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Controller Navigation SFX</div>
              <div class="cc-ps-row-sub">Play subtle console UI tones on D-pad movement, selections, and tab changes</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: sfx.enabled,
          focusKey: "set-sfx",
          action: "toggle-sfx"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Prevent Controller Audio Hijack</div>
              <div class="cc-ps-row-sub">Restore your pinned TV or headset audio if a DualSense jack steals Windows default output</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.audioHijackGuard,
          focusKey: "set-audio-hijack-guard",
          action: "set-audio-hijack-guard"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Voice PiP Perf Strip</div>
              <div class="cc-ps-row-sub">Show compact CPU, GPU, temperature, RAM &amp; battery footer inside Voice PiP</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.pipPerfOverlay,
          focusKey: "set-pip-perf",
          action: "set-toggle-pip-perf"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Smart Voice Auto-Ducking (-28%)</div>
              <div class="cc-ps-row-sub">Gently lowers other desktop audio when party members speak in voice chat</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.voiceDucking,
          focusKey: "set-voice-ducking",
          action: "set-toggle-voice-ducking"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Voice Mic &amp; Output Quick State</div>
              <div class="cc-ps-row-sub">Signed in as ${escapeHtml(snap.selfName || "Discord User")}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button" class="cc-btn cc-btn-sm ${snap.selfMuted ? "cc-btn-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="set-mic-mute" data-cc-action="toggle-mute">
                ${snap.selfMuted ? "Unmute Mic" : "Mute Mic"}
              </button>
              <button type="button" class="cc-btn cc-btn-sm ${snap.selfDeafened ? "cc-btn-danger" : ""}" data-cc-focusable="true" data-cc-focus-key="set-deafen" data-cc-action="toggle-deafen">
                ${snap.selfDeafened ? "Undeafen" : "Deafen"}
              </button>
            </div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Top-Right Song Change Overlay</div>
              <div class="cc-ps-row-sub">Show album art and track title briefly when Spotify switches songs</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.spotifyNowPlayingToast,
          focusKey: "set-sp-toast",
          action: "set-sp-toast"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Auto-Unload Paused Spotify</div>
              <div class="cc-ps-row-sub">Automatically closes the Spotify WebView after idle pause to reclaim memory</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-console-cycle-btn ${this.spotifyAutoUnloadMinutes > 0 ? "is-active" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-sp-autounload"
                      data-cc-action="set-sp-autounload">
                <span class="cc-cycle-dot"></span>
                <span>${spUnloadLabel}</span>
              </button>
              ${this.spotifySnap?.active ? '<button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="set-sp-unload" data-cc-action="sp-unload">Unload Now</button>' : ""}
            </div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Discord User Settings</div>
              <div class="cc-ps-row-sub">Open native Discord settings for mic devices, keybinds, and account preferences</div>
            </div>
            <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-discord-settings" data-cc-action="open-discord-settings">
              Open Discord Settings
            </button>
          </div>
        </div>
      `;
      } else if (this.settingsCategory === "memory") {
        detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Live Memory Footprint</div>
              <div class="cc-ps-row-sub">Combined CouchCord native + WebView2 working set</div>
            </div>
            <div class="cc-sys-row-actions">
              <span class="cc-ps-value-mono" data-cc-ram-pill="true">${sys ? `${sys.ramMb} MB` : "Measuring..."}</span>
              <button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-trim-now" data-cc-action="set-trim-ram">
                Trim Now
              </button>
            </div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Auto RAM Saver</div>
              <div class="cc-ps-row-sub">Trim working set automatically when hidden to tray or in Voice PiP</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.ramSaver,
          focusKey: "set-ram-saver",
          action: "set-toggle-ramsaver"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Idle WebView2 Eco-Suspend</div>
              <div class="cc-ps-row-sub">Deep-sleep renderer after idle hide while not in voice chat</div>
            </div>
            <button type="button"
                    class="cc-btn cc-console-cycle-btn ${this.ecoSuspendMinutes > 0 ? "is-active" : ""}"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-eco-suspend"
                    data-cc-action="set-cycle-ecosuspend">
              <span class="cc-cycle-dot"></span>
              <span>${ecoLabel}</span>
            </button>
          </div>
        </div>
      `;
      } else if (this.settingsCategory === "profile") {
        detailBodyHtml = `
        <div class="cc-ps-profile-summary">
          <div class="cc-hero-avatar-wrap">
            <div class="cc-hero-avatar">
              ${snap.selfAvatarUrl ? `<img src="${escapeAttr(snap.selfAvatarUrl)}" alt="" />` : escapeHtml(snap.selfInitials || "CC")}
            </div>
            <span class="cc-status-dot status-${snap.selfStatus}"></span>
          </div>
          <div class="cc-ps-profile-meta">
            <div class="cc-ps-profile-name">${escapeHtml(snap.selfName || "Discord Player")}</div>
            <div class="cc-ps-profile-sub">
              <span>${statusLabels[snap.selfStatus]}</span>
              <span aria-hidden="true">\xB7</span>
              <span>Discord Desktop Session</span>
            </div>
          </div>
          <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-profile-discord" data-cc-action="open-discord-settings">
            Discord Account
          </button>
        </div>

        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Primary Controller</div>
              <div class="cc-ps-row-sub">${escapeHtml(ctrlName)}</div>
            </div>
            <div class="cc-ps-row-value">${escapeHtml(ctrlBatText)}</div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Active Output Display</div>
              <div class="cc-ps-row-sub">Detected Windows desktop display configuration</div>
            </div>
            <div class="cc-ps-row-value">${escapeHtml(displayText)}</div>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Gyro Air Mouse Calibration</div>
              <div class="cc-ps-row-sub">${this.gyroSensitivity.toFixed(1)}x Sensitivity \xB7 ${this.gyroInvertY ? "Y Inverted" : "Standard Y"}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-open-gyro"
                      data-cc-action="open-gyro-calibration">
                Calibrate Gyro
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-test-air-mouse"
                      data-cc-action="toggle-air-mouse">
                Air Mouse
              </button>
            </div>
          </div>
        </div>
      `;
      } else {
        detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">CouchCord Updates</div>
              <div class="cc-ps-row-sub">${escapeHtml(updateStatusText)}</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-check-updates"
                    data-cc-action="check-for-updates"
                    ${updateActionDisabled ? "disabled" : ""}>
              ${escapeHtml(updateActionLabel)}
            </button>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Don't Check Automatically on Open</div>
              <div class="cc-ps-row-sub">Suppress automatic update prompts when opening Settings; manual checks remain available</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.disableUpdatePrompts,
          focusKey: "set-update-opt-out",
          action: "toggle-update-prompts"
        })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Re-sync Legacy DS4Windows Profiles</div>
              <div class="cc-ps-row-sub">Regenerate CouchCord.xml and Auto Profiles.xml bindings if using external DS4Windows (${sys?.ds4Synced ? "Synced" : "Native Only"})</div>
            </div>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-resync-ds4" data-cc-action="set-resync-ds4">
              Re-sync
            </button>
          </div>

          <div class="cc-ps-row is-danger">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Uninstall CouchCord Completely</div>
              <div class="cc-ps-row-sub">Remove CouchCord app, profiles, WebView cache, startup task, HidHide cloaks, and optionally ViGEmBus/HidHide drivers</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-danger"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-uninstall-complete"
                    data-cc-action="open-uninstall-modal">
              Uninstall Completely...
            </button>
          </div>
        </div>
      `;
      }
      return `
      <div class="cc-settings-shell">
        <aside class="cc-settings-sidebar" data-cc-scroll-key="settings-sidebar" aria-label="Settings Categories">
          <div class="cc-settings-sidebar-title">Settings</div>
          <nav class="cc-settings-cat-list">
            ${categories.map(
        (cat) => `
              <button type="button"
                      class="cc-settings-cat-btn ${this.settingsCategory === cat.id ? "is-active" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-cat-${cat.id}"
                      data-cc-settings-cat="${cat.id}">
                <span class="cc-settings-cat-icon">${cat.icon}</span>
                <span class="cc-settings-cat-text">
                  <strong>${escapeHtml(cat.label)}</strong>
                  <span>${escapeHtml(cat.meta)}</span>
                </span>
              </button>
            `
      ).join("")}
          </nav>
        </aside>

        <section class="cc-settings-detail" data-cc-scroll-key="settings-detail">
          <header class="cc-settings-detail-head">
            <h2 class="cc-settings-detail-title">${escapeHtml(currentCat.title)}</h2>
            <p class="cc-settings-detail-sub">${escapeHtml(currentCat.subtitle)}</p>
          </header>
          <div class="cc-settings-detail-body">
            ${detailBodyHtml}
          </div>
        </section>
      </div>
    `;
    }
    renderDiscordAudioBar(snap) {
      const statusLabels = {
        online: "Online",
        idle: "Idle",
        dnd: "DND",
        invisible: "Invisible"
      };
      const krispActive = snap.noiseSuppression === true;
      const audioDisplaced = this.isPreferredAudioDisplaced();
      const prefName = this.getPreferredAudioOutputName();
      return `
      <div class="cc-own-audio-bar">
        ${audioDisplaced ? `
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary cc-restore-tv-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="dock-restore-tv"
                  data-cc-action="restore-tv-audio">
            \u{1F50A} Restore TV Audio (${escapeHtml(prefName)})
          </button>
        ` : ""}
        <div class="cc-own-audio-chip ${snap.selfMuted ? "is-muted" : ""}"
             data-cc-focusable="true"
             data-cc-focus-key="dock-own-mic"
             data-cc-own-vol="input"
             data-cc-own-vol-val="${snap.selfInputVolume}"
             title="D-Pad Left/Right adjusts Discord mic volume \u2022 \u2715 Mutes Mic">
          <div class="cc-own-audio-top">
            <span class="cc-own-audio-label">\u{1F399}\uFE0F Mic Vol</span>
            <div class="cc-slider-controls">
              <button type="button" class="cc-mini-btn" data-cc-own-vol-step="input:-10" aria-label="Decrease Discord mic volume">\u2212</button>
              <span class="cc-vol-val">${snap.selfInputVolume}%</span>
              <button type="button" class="cc-mini-btn" data-cc-own-vol-step="input:10" aria-label="Increase Discord mic volume">+</button>
              <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${snap.selfMuted ? "is-active-danger" : ""}" data-cc-action="toggle-mute" title="Mute / Unmute Mic (\u2715)">
                ${snap.selfMuted ? "Muted" : "Mute"}
              </button>
            </div>
          </div>
          <div class="cc-vol-track"><div class="cc-vol-track-fill ${snap.selfMuted ? "is-muted" : ""}" style="width:${Math.max(0, Math.min(100, snap.selfInputVolume))}%"></div></div>
        </div>
        <div class="cc-own-audio-chip ${snap.selfDeafened ? "is-muted" : ""}"
             data-cc-focusable="true"
             data-cc-focus-key="dock-own-out"
             data-cc-own-vol="output"
             data-cc-own-vol-val="${snap.selfOutputVolume}"
             title="D-Pad Left/Right adjusts Discord output volume \u2022 \u2715 Deafens">
          <div class="cc-own-audio-top">
            <span class="cc-own-audio-label">\u{1F50A} Discord Out</span>
            <div class="cc-slider-controls">
              <button type="button" class="cc-mini-btn" data-cc-own-vol-step="output:-10" aria-label="Decrease Discord output volume">\u2212</button>
              <span class="cc-vol-val">${snap.selfOutputVolume}%</span>
              <button type="button" class="cc-mini-btn" data-cc-own-vol-step="output:10" aria-label="Increase Discord output volume">+</button>
              <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${snap.selfDeafened ? "is-active-danger" : ""}" data-cc-action="toggle-deafen" title="Deafen / Undeafen Audio (\u2715)">
                ${snap.selfDeafened ? "Deaf" : "Audio"}
              </button>
            </div>
          </div>
          <div class="cc-vol-track"><div class="cc-vol-track-fill ${snap.selfDeafened ? "is-muted" : ""}" style="width:${Math.max(0, Math.min(100, Math.round(snap.selfOutputVolume / 2)))}%"></div></div>
        </div>
        <button type="button"
                class="cc-btn cc-btn-sm ${krispActive ? "cc-btn-active-green" : ""}"
                data-cc-focusable="true"
                data-cc-focus-key="dock-krisp"
                data-cc-action="toggle-krisp">
          Krisp: ${snap.noiseSuppression === null ? "Auto" : krispActive ? "On" : "Off"}
        </button>
        <button type="button"
                class="cc-btn cc-btn-sm"
                data-cc-focusable="true"
                data-cc-focus-key="dock-status"
                data-cc-action="cycle-status">
          <span class="cc-status-dot status-${snap.selfStatus}"></span>
          <span>${statusLabels[snap.selfStatus]}</span>
        </button>
      </div>
    `;
    }
    renderSystemEndpointSlider(kind, label, volume, muted) {
      return `
      <div class="cc-sys-vol-row ${muted ? "is-muted" : ""}"
           data-cc-focusable="true"
           data-cc-focus-key="sys-vol-${kind}"
           data-cc-sys-vol="${kind}"
           data-cc-sys-vol-val="${volume}"
           title="D-Pad Left/Right adjusts Windows ${escapeAttr(label)} \u2022 Press \u2715 to Mute">
        <div class="cc-sys-vol-main">
          <div class="cc-sys-meta" style="text-align:left;">
            <div class="cc-sys-title">${kind === "output" ? "\u{1F50A}" : "\u{1F399}\uFE0F"} ${escapeHtml(label)}: ${volume}%</div>
            <div class="cc-sys-sub">${muted ? "\u{1F507} Muted in Windows \u2022 \u25C0 \u25B6 Vol \u2022 \u2715 Unmute" : "\u25C0 \u25B6 Adjust Level \u2022 \u2715 Mute"}</div>
          </div>
          <div class="cc-slider-controls">
            <button type="button" class="cc-mini-btn" data-cc-sys-vol-step="${kind}:-5" aria-label="Decrease ${escapeAttr(label)}">\u2212</button>
            <span class="cc-vol-val">${volume}%</span>
            <button type="button" class="cc-mini-btn" data-cc-sys-vol-step="${kind}:5" aria-label="Increase ${escapeAttr(label)}">+</button>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-mute-pill-btn ${muted ? "is-active-danger" : ""}"
                    data-cc-sys-mute="${kind}"
                    data-cc-sys-muted="${muted ? "true" : "false"}">
              ${muted ? ICONS.micOff : ICONS.mic}
              <span>${muted ? "Muted \u2022 \u2715" : "Mute \u2022 \u2715"}</span>
            </button>
          </div>
        </div>
      <div class="cc-vol-track"><div class="cc-vol-track-fill ${muted ? "is-muted" : ""}" style="width:${Math.max(0, Math.min(100, volume))}%"></div></div>
      </div>
    `;
    }
    renderGameChatBalanceSlider(focusKey, compact = false) {
      const bal = this.gameChatBalance;
      const thumbPct = Math.max(0, Math.min(100, Math.round((bal + 100) / 2)));
      const mixLabel = bal === 0 ? "Balanced (50/50)" : bal < 0 ? `Game +${Math.abs(bal)}%` : `Chat +${bal}%`;
      return `
      <div class="cc-sys-vol-row cc-mix-row ${compact ? "is-compact" : ""}"
           data-cc-focusable="true"
           data-cc-focus-key="${escapeAttr(focusKey)}"
           data-cc-game-chat-mix="${bal}"
           title="D-Pad Left/Right shifts balance between Game audio and Voice Chat">
        <div class="cc-sys-vol-main">
          <div class="cc-sys-meta" style="text-align:left;">
            <div class="cc-sys-title">\u{1F3AE} Game \u25C4\u2500\u2500\u25CF\u2500\u2500\u25BA Chat Balance</div>
            <div class="cc-sys-sub">${escapeHtml(mixLabel)} \u2022 \u25C0 Game / Chat \u25B6</div>
          </div>
          <div class="cc-slider-controls">
            <button type="button" class="cc-mini-btn" data-cc-mix-step="-10" aria-label="Favor Game audio">\u2212</button>
            <span class="cc-vol-val">${escapeHtml(mixLabel)}</span>
            <button type="button" class="cc-mini-btn" data-cc-mix-step="10" aria-label="Favor Chat audio">+</button>
          </div>
        </div>
        <div class="cc-mix-track">
          <div class="cc-mix-center-mark"></div>
          <div class="cc-mix-thumb" style="left:${thumbPct}%"></div>
        </div>
      </div>
    `;
    }
    renderAppAudioMixer(sessions) {
      if (!sessions || sessions.length === 0) {
        return '<div class="cc-empty-inline">No active per-app WASAPI audio streams detected yet.</div>';
      }
      return `
      <div class="cc-sys-list cc-app-mixer-list" data-cc-scroll-key="sys-app-mixer">
        ${sessions.map(
        (s) => `
          <div class="cc-sys-vol-row cc-app-vol-row ${s.muted ? "is-muted" : ""}"
               data-cc-focusable="true"
               data-cc-focus-key="sys-app-vol-${s.pid}"
               data-cc-app-vol="${s.pid}"
               data-cc-app-vol-val="${s.volume}"
               data-cc-app-muted="${s.muted ? "true" : "false"}"
               title="D-Pad Left/Right adjusts app volume \u2022 Press \u2715 to Mute">
            <div class="cc-sys-vol-main">
              <div class="cc-sys-meta" style="text-align:left;">
                <div class="cc-sys-title">${s.isGame ? "\u{1F3AE}" : s.isComms ? "\u{1F399}\uFE0F" : "\u{1F50A}"} ${escapeHtml(s.displayName || s.exeName)}</div>
                <div class="cc-sys-sub">${escapeHtml(s.exeName)} \u2022 PID ${s.pid} \u2022 ${s.muted ? "Muted \u2022 \u2715 Unmute" : "\u25C0 \u25B6 Vol \u2022 \u2715 Mute"}</div>
              </div>
              <div class="cc-slider-controls">
                <button type="button" class="cc-mini-btn" data-cc-app-vol-step="${s.pid}:-5" aria-label="Decrease ${escapeAttr(s.displayName || s.exeName)} volume">\u2212</button>
                <span class="cc-vol-val">${s.volume}%</span>
                <button type="button" class="cc-mini-btn" data-cc-app-vol-step="${s.pid}:5" aria-label="Increase ${escapeAttr(s.displayName || s.exeName)} volume">+</button>
                <button type="button"
                        class="cc-btn cc-btn-sm cc-mute-pill-btn ${s.muted ? "is-active-danger" : ""}"
                        data-cc-app-mute="${s.pid}"
                        data-cc-app-muted="${s.muted ? "true" : "false"}">
                  ${s.muted ? ICONS.volumeX : ICONS.headphones}
                  <span>${s.muted ? "Muted \u2022 \u2715" : "Mute \u2022 \u2715"}</span>
                </button>
              </div>
            </div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill ${s.muted ? "is-muted" : ""}" style="width:${Math.max(0, Math.min(100, s.volume))}%"></div></div>
          </div>
        `
      ).join("")}
      </div>
    `;
    }
    openOskWithRestore(triggerKey) {
      this.osk.open(this.bridge.findActiveTextbox(), {
        onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
        onClose: () => this.onFocusRestore?.(triggerKey)
      });
    }
    renderConfirmModal(modal) {
      const primaryClass = modal.kind === "confirm-display" || modal.kind === "update-available" || modal.kind === "update-voice-confirm" ? "cc-btn-primary" : "cc-btn-danger";
      return `
      <div id="couchcord-confirm-modal" class="cc-modal-backdrop" role="dialog" aria-label="${escapeAttr(modal.title)}">
        <div class="cc-modal">
          <div class="cc-modal-title">${escapeHtml(modal.title)}</div>
          <div class="cc-modal-sub">${escapeHtml(modal.subtitle)}</div>
          ${modal.kind === "update-available" && modal.releaseNotes ? `<div class="cc-update-notes">${escapeHtml(modal.releaseNotes)}</div>` : ""}
          ${modal.kind === "update-available" ? `
            <button type="button"
                    class="cc-update-opt-out"
                    role="checkbox"
                    aria-checked="${this.disableUpdatePrompts ? "true" : "false"}"
                    data-cc-focusable="true"
                    data-cc-focus-key="update-opt-out"
                    data-cc-action="toggle-update-prompts">
              <span class="cc-update-checkbox" aria-hidden="true">${this.disableUpdatePrompts ? "\u2713" : ""}</span>
              <span>Don't ask me about updates again</span>
            </button>
          ` : ""}
          ${modal.kind === "confirm-display" ? `<div class="cc-display-countdown" id="cc-display-countdown">Reverting automatically in ${this.displayCountdown}s</div>` : ""}
          <div class="cc-modal-actions">
            <button type="button" class="cc-btn ${primaryClass}" data-cc-focusable="true" data-cc-focus-key="confirm-primary" data-cc-confirm-exec="primary">
              ${escapeHtml(modal.confirmLabel)}
            </button>
            ${modal.altLabel ? `
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="confirm-alt" data-cc-confirm-exec="alt">
                ${escapeHtml(modal.altLabel)}
              </button>
            ` : ""}
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="confirm-cancel" data-cc-confirm-cancel="true">
              Cancel (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderGuideModal() {
      const sys = this.systemSnap;
      const ctrlReady = this.gamepadStatus.connected || this.getControllers().length > 0 || Boolean(this.nativePad?.connected);
      const ds4Ready = Boolean(sys?.ds4Synced);
      const tvAudioReady = Boolean(sys?.preferredAudioOutputId ?? this.preferredAudioOutputId);
      const autoBootReady = Boolean(sys?.autostartEnabled);
      const disp = sys?.display ?? null;
      const outputs = (sys?.audioOutputs || []).slice(0, 4);
      const prefOutId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
      const steps = ["1 Controller", "2 TV & Scale", "3 Audio", "4 Gyro", "5 Accounts"];
      const stepTitles = [
        "Controller & Global Chords",
        "TV Safe-Zone & 10-Foot Scale",
        "HDMI / Headset Audio Pinning",
        "Gyro Air Mouse Calibration",
        "Accounts & Couch Shell"
      ];
      const padButtons = [
        [0, "\u2715 / A"],
        [1, "\u25CB / B"],
        [2, "\u25A1 / X"],
        [3, "\u25B3 / Y"],
        [4, "L1 / LB"],
        [5, "R1 / RB"],
        [6, "L2 / LT"],
        [7, "R2 / RT"],
        [12, "\u25B2"],
        [13, "\u25BC"],
        [14, "\u25C0"],
        [15, "\u25B6"],
        [10, "L3"],
        [11, "R3"],
        [16, "PS / Guide"]
      ];
      let stepBody = "";
      if (this.oobeStep === 0) {
        const pad = this.nativePad;
        const metaText = pad?.connected ? `${pad.name || pad.kind} \u2022 ${pad.transport}${typeof pad.batteryPercent === "number" ? ` \u2022 ${pad.charging ? "\u26A1 " : "\u{1F50B} "}${pad.batteryPercent}%` : ""}` : ctrlReady ? `${this.gamepadStatus.name || this.getControllers()[0]?.name || "Controller Connected"}` : "Press any button on DualSense, DualShock 4, or Xbox pad";
        stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill ${ctrlReady ? "is-good" : "is-warn"}" data-cc-pad-meta="true">${escapeHtml(metaText)}</span>
            <span class="cc-badge-pill ${ds4Ready ? "is-good" : ""}">${ds4Ready ? "\u2713 DS4Windows Synced" : "\u2713 Native HID/XInput Active"}</span>
          </div>
          <div class="cc-oobe-pad-grid">
            ${padButtons.map(
          ([bit, label]) => `
              <span class="cc-oobe-btn-chip" data-cc-pad-btn="${bit}">${label}</span>
            `
        ).join("")}
          </div>
          <div class="cc-oobe-sticks-row">
            <span class="cc-oobe-btn-chip" data-cc-pad-stick="left">L (0.00, 0.00)</span>
            <span class="cc-oobe-btn-chip" data-cc-pad-stick="right">R (0.00, 0.00)</span>
            <span class="cc-oobe-btn-chip" data-cc-pad-triggers="true">L2 0% \u2022 R2 0%</span>
          </div>
        </div>
        <div class="cc-guide-grid" style="margin-top:12px;">
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + \u25B3</span> or Hold PS</div>
            <div class="cc-guide-tile-sub">Toggle Console HUD anytime over fullscreen games and launchers.</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + \u25A1</span> System OSK</div>
            <div class="cc-guide-tile-sub">Open the controller keyboard inside Discord or any Windows app.</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + L1 + R1</span> Air Mouse</div>
            <div class="cc-guide-tile-sub">Control Windows cursor with DualSense Gyro or Right Stick (\u25CB exits).</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">L3 + R3</span> Voice PiP \u2022 <span class="cc-bumper">L1 / R1</span> Tabs</div>
            <div class="cc-guide-tile-sub">Collapse into compact Voice PiP during games or switch HUD tabs.</div>
          </div>
        </div>
      `;
      } else if (this.oobeStep === 1) {
        stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill is-good">${disp ? `${disp.width}\xD7${disp.height} @ ${disp.refreshHz} Hz` : "1080p / 4K Auto Display"}</span>
            <span class="cc-badge-pill">Safe Zone: ${this.tvSafeZonePct.toFixed(1)}% \u2022 Scale: ${this.uiScalePct}%</span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">TV Overscan Safe-Zone Margin</div>
              <div class="cc-sys-sub">Match the glowing corner brackets cleanly inside your TV borders</div>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-safe-down" data-cc-action="safe-zone-down">\u2212</button>
              <span class="cc-slider-pill">${this.tvSafeZonePct.toFixed(1)}%</span>
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-safe-up" data-cc-action="safe-zone-up">+</button>
            </div>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">10-Foot UI Text &amp; Card Scale</div>
              <div class="cc-sys-sub">Enlarge text and touch targets for couch distance on 4K TVs</div>
            </div>
            <div class="cc-sys-row-actions">
              ${[90, 100, 115, 130].map(
          (pct) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${this.uiScalePct === pct ? "cc-btn-active-green" : ""}"
                        data-cc-focusable="true"
                        data-cc-focus-key="oobe-scale-${pct}"
                        data-cc-oobe-scale="${pct}">
                  ${pct}%
                </button>
              `
        ).join("")}
            </div>
          </div>
        </div>
      `;
      } else if (this.oobeStep === 2) {
        stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill ${tvAudioReady ? "is-good" : "is-warn"}">${tvAudioReady ? "\u2713 Preferred TV Audio Pinned" : "Select your TV / Headset Speaker"}</span>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="oobe-audio-chime"
                    data-cc-action="oobe-audio-chime">
              \u{1F50A} Test Chime
            </button>
          </div>
          <div class="cc-oobe-audio-list">
            ${outputs.length > 0 ? outputs.map((dev, idx) => {
          const isPinned = Boolean(prefOutId && prefOutId === dev.id);
          return `
                  <div class="cc-audio-row-wrap">
                    <button type="button"
                            class="cc-sys-row ${dev.isDefault ? "is-active" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="oobe-out-${idx}"
                            data-cc-audio-id="${escapeAttr(dev.id)}"
                            data-cc-audio-name="${escapeAttr(dev.name)}">
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">\u{1F50A} ${escapeHtml(dev.name)}</div>
                        <div class="cc-sys-sub">${dev.isDefault ? "Active Windows Default" : "Click to set active output"}</div>
                      </div>
                      <span class="cc-badge-pill ${dev.isDefault ? "is-good" : ""}">${dev.isDefault ? "Active" : "Use"}</span>
                    </button>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? "cc-btn-active-green" : ""}"
                            data-cc-focusable="true"
                            data-cc-focus-key="oobe-out-pin-${idx}"
                            data-cc-pin-audio="output"
                            data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                            data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                            data-cc-pin-active="${isPinned ? "true" : "false"}">
                      ${isPinned ? "\u2605 Pinned" : "\u2605 Pin TV"}
                    </button>
                  </div>
                `;
        }).join("") : '<div class="cc-empty-inline">Scanning audio playback outputs...</div>'}
          </div>
          <div class="cc-setting-row" style="margin-top:10px;">
            <div>
              <div class="cc-sys-title">Controller Audio Hijack Guard</div>
              <div class="cc-sys-sub">Automatically restores TV audio if DualSense speaker/jack steals default output</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.audioHijackGuard,
          focusKey: "oobe-hijack-guard",
          action: "set-audio-hijack-guard"
        })}
          </div>
        </div>
      `;
      } else if (this.oobeStep === 3) {
        const pad = this.nativePad;
        const gyroLine = pad?.hasGyro ? `Gyro IMU: X ${pad.gyroX} \u2022 Y ${pad.gyroY} \u2022 Z ${pad.gyroZ}` : pad?.connected ? "XInput Pad: Right-Stick Precision Air Mouse Active" : "Waiting for controller IMU telemetry...";
        stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill is-good" data-cc-pad-gyro="true">${escapeHtml(gyroLine)}</span>
            <span class="cc-badge-pill">Zero Bias: (${this.gyroBias.x}, ${this.gyroBias.y}, ${this.gyroBias.z})</span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Rest-State Drift Calibration</div>
              <div class="cc-sys-sub">${escapeHtml(this.gyroStatusMsg || "Set controller flat on a table or lap and hold still before calibrating.")}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="oobe-gyro-calibrate"
                      data-cc-action="oobe-gyro-calibrate"
                      ${this.gyroCalibrating ? "disabled" : ""}>
                ${this.gyroCalibrating ? "Calibrating..." : "Calibrate Zero"}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="oobe-gyro-test"
                      data-cc-action="toggle-air-mouse">
                \u{1F5B1}\uFE0F Test Air Mouse
              </button>
            </div>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Gyro Sensitivity</div>
              <div class="cc-sys-sub">Controls pointer travel speed during Air Mouse</div>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-gyro-sens-down" data-cc-action="oobe-gyro-sens-down">\u2212</button>
              <span class="cc-slider-pill">${this.gyroSensitivity.toFixed(1)}x</span>
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-gyro-sens-up" data-cc-action="oobe-gyro-sens-up">+</button>
            </div>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Invert Vertical Gyro Axis (Y)</div>
              <div class="cc-sys-sub">Flip up/down pitch direction for Air Mouse movement</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.gyroInvertY,
          focusKey: "oobe-gyro-invert",
          action: "oobe-gyro-invert"
        })}
          </div>
        </div>
      `;
      } else {
        const spAuthed = Boolean(this.spotifySnap?.authenticated);
        stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Discord Account</div>
              <div class="cc-sys-sub">${this.lastSnapshot.authenticated ? `Signed in as ${escapeHtml(this.lastSnapshot.selfName || "Discord Player")}` : "Discord sign-in opens automatically behind the console HUD"}</div>
            </div>
            <span class="cc-badge-pill ${this.lastSnapshot.authenticated ? "is-good" : "is-warn"}">
              ${this.lastSnapshot.authenticated ? "\u2713 Signed In" : "Sign-In Ready"}
            </span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Spotify Web Player</div>
              <div class="cc-sys-sub">${spAuthed ? "Authenticated & synced for Voice Hub playback" : "Optional sign-in directly to accounts.spotify.com"}</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm ${spAuthed ? "cc-btn-active-green" : "cc-btn-primary"}"
                    data-cc-focusable="true"
                    data-cc-focus-key="oobe-sp-login"
                    data-cc-action="sp-open-login">
              ${spAuthed ? "\u2713 Re-Open Spotify" : "Sign In to Spotify"}
            </button>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Start on Windows Boot</div>
              <div class="cc-sys-sub">Launch CouchCord silently or in Console Shell when signing into Windows</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: autoBootReady,
          focusKey: "oobe-autostart",
          action: "set-toggle-autostart",
          extraAttrs: `data-cc-autostart-next="${autoBootReady ? "false" : "true"}"`
        })}
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Couch Shell Mode (Fullscreen Console Boot)</div>
              <div class="cc-sys-sub">Boot straight into TV fullscreen HUD with 1-click Exit to Desktop anytime</div>
            </div>
            ${this.renderConsoleToggle({
          isOn: this.couchShellMode,
          focusKey: "oobe-shell-mode",
          action: "set-toggle-shell-mode"
        })}
          </div>
        </div>
      `;
      }
      const overscanBrackets = this.oobeStep === 1 ? `
      <div class="cc-overscan-frame" aria-hidden="true">
        <span class="cc-corner tl"></span>
        <span class="cc-corner tr"></span>
        <span class="cc-corner bl"></span>
        <span class="cc-corner br"></span>
      </div>
    ` : "";
      return `
      <div id="couchcord-guide-modal" class="cc-modal-backdrop" role="dialog" aria-label="CouchCord Console Setup Wizard">
        ${overscanBrackets}
        <div class="cc-modal cc-guide-modal cc-oobe-modal">
          <div class="cc-oobe-head">
            <div>
              <div class="cc-modal-title">Console Setup &amp; Calibration</div>
              <div class="cc-modal-sub">${escapeHtml(stepTitles[this.oobeStep])}</div>
            </div>
            <span class="cc-badge-pill">Step ${this.oobeStep + 1} / 5</span>
          </div>

          <div class="cc-oobe-stepper">
            ${steps.map(
        (label, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm cc-oobe-step-btn ${this.oobeStep === idx ? "cc-btn-primary" : ""}"
                      data-cc-focusable="true"
                      data-cc-focus-key="guide-step-${idx}"
                      data-cc-oobe-step="${idx}">
                ${label}
              </button>
            `
      ).join("")}
          </div>

          ${stepBody}

          <div class="cc-modal-actions cc-oobe-actions">
            ${this.oobeStep > 0 ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="guide-prev" data-cc-oobe-prev="true">\u2190 Back</button>` : ""}
            ${this.oobeStep < 4 ? `<button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="guide-next" data-cc-oobe-next="true">Next Step \u2192</button>` : `<button type="button" class="cc-btn cc-btn-active-green" data-cc-focusable="true" data-cc-focus-key="guide-close" data-cc-guide-close="true">Finish Setup (\u2715)</button>`}
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="guide-skip" data-cc-guide-close="true">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderQuickModal(friend) {
      return `
      <div id="couchcord-quick-modal" class="cc-modal-backdrop" role="dialog" aria-label="Quick Message">
        <div class="cc-modal">
          <div class="cc-modal-title">Quick-Ping ${escapeHtml(friend.name)}</div>
          <div class="cc-modal-sub">Select a preset with Cross (\u2715) or close with Circle (\u25CB)</div>
          <div class="cc-preset-list">
            ${QUICK_PRESETS.map(
        (text, idx) => `
              <button type="button"
                      class="cc-preset-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="quick-preset-${idx}"
                      data-cc-send-preset="${escapeAttr(text)}">
                ${escapeHtml(text)}
              </button>
            `
      ).join("")}
          </div>
        </div>
      </div>
    `;
    }
    renderDmActionModal(friend) {
      const membersHtml = friend.isGroup ? `
        <div class="cc-group-members-list">
          ${friend.groupMembers.length > 0 ? friend.groupMembers.map(
        (m) => `<div class="cc-group-member-pill"><span class="cc-group-member-dot"></span><span>${escapeHtml(m)}</span></div>`
      ).join("") : '<div class="cc-empty-inline">Fetching member list from Discord...</div>'}
        </div>
      ` : "";
      return `
      <div id="couchcord-dm-modal" class="cc-modal-backdrop" role="dialog" aria-label="DM Options">
        <div class="cc-modal">
          <div class="cc-modal-title">${escapeHtml(friend.name)}</div>
          <div class="cc-modal-sub">${escapeHtml(friend.statusText)}</div>
          ${membersHtml}
          <div class="cc-modal-actions">
            <button type="button" class="cc-btn ${friend.activeCall ? "cc-btn-answer" : "cc-btn-primary"}" data-cc-focusable="true" data-cc-focus-key="dm-call-btn" data-cc-dm-call="${escapeAttr(friend.id)}">
              ${friend.activeCall ? "Join Call" : "Call"}
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-chat-btn" data-cc-dm-chat="${escapeAttr(friend.id)}">
              Open Chat
            </button>
            ${friend.isGroup ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-sync-btn" data-cc-group-sync="${escapeAttr(friend.id)}">Sync Members</button>` : `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-ping-btn" data-cc-dm-ping="${escapeAttr(friend.id)}">Quick Ping</button>`}
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-close-btn" data-cc-dm-close="true">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderGroupModal(group) {
      const members = group.groupMembers;
      const countLabel = group.memberCount || members.length;
      return `
      <div id="couchcord-group-modal" class="cc-modal-backdrop" role="dialog" aria-label="Group DM Members">
        <div class="cc-modal">
          <div class="cc-modal-title">${escapeHtml(group.name)}</div>
          <div class="cc-modal-sub">${countLabel ? `${countLabel} Members in Group DM` : "Group DM Members"}</div>
          <div class="cc-group-members-list">
            ${members.length > 0 ? members.map(
        (memberName) => `
                  <div class="cc-group-member-pill">
                    <span class="cc-group-member-dot"></span>
                    <span>${escapeHtml(memberName)}</span>
                  </div>
                `
      ).join("") : '<div class="cc-empty-inline">Fetching member list from Discord... Press Sync Members if this stays empty.</div>'}
          </div>
          <div class="cc-modal-actions">
            <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="group-sync-btn" data-cc-group-sync="${escapeAttr(group.id)}">
              Sync Members
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-invite-btn" data-cc-group-invite="${escapeAttr(group.id)}">
              \u2795 Invite
            </button>
            <button type="button" class="cc-btn ${group.activeCall ? "cc-btn-answer" : ""}" data-cc-focusable="true" data-cc-focus-key="group-call-btn" data-cc-group-call="${escapeAttr(group.id)}">
              ${group.activeCall ? "Join Call" : "Call Group"}
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-chat-btn" data-cc-group-chat="${escapeAttr(group.id)}">
              Open Chat
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-close-btn" data-cc-group-close="true">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    getDedupedPickerFriends(snap) {
      const seen = /* @__PURE__ */ new Set();
      const out = [];
      for (const d of snap.friendsDirectory || []) {
        if (d.relation.startsWith("pending")) continue;
        const pickKey = d.username || d.name;
        const dedupe = `${d.name.trim().toLowerCase()}|${(d.username || "").trim().toLowerCase()}`;
        const nameKey = d.name.trim().toLowerCase();
        if (!pickKey || seen.has(dedupe) || seen.has(nameKey)) continue;
        seen.add(dedupe);
        seen.add(nameKey);
        if (d.username) seen.add(d.username.trim().toLowerCase());
        out.push({
          pickKey,
          name: d.name,
          subtitle: d.username && d.username !== d.name ? `@${d.username}` : d.statusText || d.status,
          initials: d.initials,
          avatarUrl: d.avatarUrl,
          color: d.color,
          status: d.status
        });
      }
      for (const f of snap.friends || []) {
        if (f.isGroup) continue;
        const nameKey = f.name.trim().toLowerCase();
        if (!f.name || seen.has(nameKey)) continue;
        seen.add(nameKey);
        out.push({
          pickKey: f.name,
          name: f.name,
          subtitle: f.statusText || f.status,
          initials: f.initials,
          avatarUrl: f.avatarUrl,
          color: f.color,
          status: f.status
        });
      }
      return out;
    }
    renderGroupPickerModal(snap) {
      const friends = this.getDedupedPickerFriends(snap);
      const isCreate = this.groupPickerMode === "create";
      const selectedCount = this.groupPickerSelected.size;
      return `
      <div id="couchcord-group-picker-modal" class="cc-modal-backdrop" role="dialog" aria-label="${isCreate ? "Create Group DM" : "Invite Friends"}">
        <div class="cc-modal cc-group-picker-modal">
          <div class="cc-modal-title">${isCreate ? "Create Group DM" : "Invite Friends to DM"}</div>
          <div class="cc-modal-sub">
            Press \u2715 to toggle friends (${selectedCount} selected) \u2022 Confirm when ready
          </div>
          <div class="cc-gp-list" data-cc-scroll-key="gp-picker-list">
            ${friends.length > 0 ? friends.map((fr, idx) => {
        const checked = this.groupPickerSelected.has(fr.pickKey);
        return `
                  <button type="button"
                          class="cc-gp-row ${checked ? "is-checked" : ""}"
                          data-cc-focusable="true"
                          data-cc-focus-key="gp-pick-${idx}"
                          data-cc-gp-toggle="${escapeAttr(fr.pickKey)}">
                    <div class="cc-member-info">
                      <div class="cc-avatar-wrap">
                        <div class="cc-avatar" style="background:${escapeAttr(fr.color)}">
                          ${fr.avatarUrl ? `<img src="${escapeAttr(fr.avatarUrl)}" alt="" />` : escapeHtml(fr.initials)}
                        </div>
                        <span class="cc-status-dot status-${fr.status}"></span>
                      </div>
                      <div class="cc-member-text" style="text-align:left;">
                        <div class="cc-member-name">${escapeHtml(fr.name)}</div>
                        <div class="cc-member-state">${escapeHtml(fr.subtitle)}</div>
                      </div>
                    </div>
                    <span class="cc-gp-check ${checked ? "is-checked" : ""}">${checked ? "\u2611" : "\u2610"}</span>
                  </button>
                `;
      }).join("") : '<div class="cc-empty-inline">No friends available yet. Open All Friends and press \u21BB Sync first.</div>'}
          </div>
          <div class="cc-modal-actions">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="gp-confirm"
                    data-cc-action="gp-confirm">
              ${isCreate ? "Create Group DM" : "Send Invite"}${selectedCount > 0 ? ` (${selectedCount})` : ""}
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="gp-cancel"
                    data-cc-action="gp-cancel">
              Cancel (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderSoundboardModal(snap) {
      const clips = snap.soundboardClips || [];
      return `
      <div id="couchcord-soundboard-modal" class="cc-modal-backdrop" role="dialog" aria-label="Discord Soundboard">
        <div class="cc-modal cc-soundboard-modal">
          <div class="cc-modal-title">\u{1F3B5} Soundboard</div>
          <div class="cc-modal-sub">Press \u2715 on a sound to play it in voice \u2022 \u25CB to close</div>
          ${clips.length > 0 ? `
            <div class="cc-soundboard-grid" data-cc-scroll-key="sb-grid">
              ${clips.map(
        (clip, idx) => `
                <button type="button"
                        class="cc-soundboard-tile"
                        data-cc-focusable="true"
                        data-cc-focus-key="sb-clip-${idx}"
                        data-cc-sb-clip="${escapeAttr(clip.id || clip.name)}"
                        data-cc-sb-name="${escapeAttr(clip.name)}">
                  <span class="cc-soundboard-emoji">${escapeHtml(clip.emoji || "\u{1F3B5}")}</span>
                  <span class="cc-soundboard-name">${escapeHtml(clip.name)}</span>
                </button>
              `
      ).join("")}
            </div>
          ` : '<div class="cc-empty-inline" style="margin:16px 0;">No soundboard clips detected yet. Join a server voice channel or press Refresh.</div>'}
          <div class="cc-modal-actions">
            <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="sb-refresh" data-cc-action="sb-refresh">
              \u21BB Refresh Clips
            </button>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sb-close" data-cc-action="sb-close">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderMessageModal(msg) {
      const quickEmojis = ["\u{1F44D}", "\u2764\uFE0F", "\u{1F602}", "\u{1F525}"];
      const images = msg.imageUrls || [];
      return `
      <div id="couchcord-msg-modal" class="cc-modal-backdrop" role="dialog" aria-label="Message Actions">
        <div class="cc-modal cc-msg-modal">
          <div class="cc-modal-title">${escapeHtml(msg.author)}</div>
          <div class="cc-modal-sub">${escapeHtml(msg.time || "Message Actions")}</div>
          ${msg.replyToAuthor || msg.replyToText ? `
            <div class="cc-msg-reply-quote" style="margin-bottom:10px;">
              <span class="cc-msg-reply-author">\u21A9 ${escapeHtml(msg.replyToAuthor || "Reply")}</span>
              ${msg.replyToText ? `<span class="cc-msg-reply-snippet">${escapeHtml(msg.replyToText)}</span>` : ""}
            </div>
          ` : ""}
          ${msg.text ? `<div class="cc-msg-modal-body">${escapeHtml(msg.text)}</div>` : ""}
          <div class="cc-msg-react-bar">
            ${quickEmojis.map(
        (emoji, idx) => `
              <button type="button"
                      class="cc-btn cc-msg-react-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="msg-react-${idx}"
                      data-cc-msg-react="${escapeAttr(emoji)}">
                ${emoji}
              </button>
            `
      ).join("")}
          </div>
          <div class="cc-modal-actions">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="msg-act-reply"
                    data-cc-action="msg-reply-osk">
              \u21A9 Reply (OSK)
            </button>
            ${images.slice(0, 3).map(
        (url, idx) => `
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="${idx === 0 ? "msg-act-image" : `msg-act-image-${idx}`}"
                      data-cc-msg-view-img="${escapeAttr(url)}">
                \u{1F5BC} ${images.length > 1 ? `View Image ${idx + 1}` : "View Image"}
              </button>
            `
      ).join("")}
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="msg-act-close"
                    data-cc-action="msg-modal-close">
              Close (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    renderLightboxModal(url) {
      return `
      <div id="couchcord-lightbox-modal" class="cc-modal-backdrop cc-lightbox" role="dialog" aria-label="Image Viewer">
        <div class="cc-lightbox-inner">
          <img class="cc-lightbox-img" src="${escapeAttr(url)}" alt="Attachment preview" />
          <div class="cc-modal-actions" style="justify-content:center;">
            <button type="button"
                    class="cc-btn cc-btn-danger"
                    data-cc-focusable="true"
                    data-cc-focus-key="lightbox-close"
                    data-cc-action="lightbox-close">
              Close Image (\u25CB)
            </button>
          </div>
        </div>
      </div>
    `;
    }
    openDisplayConfirmModal(width, height, refreshHz) {
      this.clearDisplayCountdown();
      this.preModalFocusKey = this.lastFocusedKey;
      this.displayCountdown = 10;
      this.confirmModal = {
        title: `Keep ${width}\xD7${height} @ ${refreshHz} Hz?`,
        subtitle: "Confirm this display mode before the 10-second safety timer reverts it.",
        confirmLabel: "Keep Display Mode (\u2715)",
        kind: "confirm-display"
      };
      this.lastFocusedKey = "confirm-primary";
      this.render(this.lastSnapshot);
      this.displayCountdownTimer = window.setInterval(() => {
        if (!this.confirmModal || this.confirmModal.kind !== "confirm-display") {
          this.clearDisplayCountdown();
          return;
        }
        this.displayCountdown = Math.max(0, this.displayCountdown - 1);
        const el = this.modalSlotEl.querySelector("#cc-display-countdown");
        if (el) {
          el.textContent = `Reverting automatically in ${this.displayCountdown}s`;
        }
        if (this.displayCountdown <= 0) {
          this.closeConfirmModal();
          this.refreshSystemSnapshot();
        }
      }, 1e3);
    }
    adjustSpotifyVolume(delta) {
      const curr = this.spotifySnap?.volume ?? 100;
      const next = Math.max(0, Math.min(100, curr + delta));
      this.spVolHoldUntil = Date.now() + 1800;
      if (this.spotifySnap) {
        this.spotifySnap = { ...this.spotifySnap, volume: next };
        const fill = this.mainEl.querySelector(".cc-sp-vol-bar .cc-telemetry-fill");
        if (fill) fill.style.width = `${next}%`;
        const pctEl = this.mainEl.querySelector(".cc-sp-vol-pct");
        if (pctEl) pctEl.textContent = `${next}%`;
      }
      if (this.spVolDebounce !== null) {
        window.clearTimeout(this.spVolDebounce);
      }
      this.spVolDebounce = window.setTimeout(() => {
        this.spVolDebounce = null;
        void ipc.spotifyControl("set-volume", null, next);
      }, 110);
    }
    handleRootClick(e) {
      const target = e.target;
      if (!target) return;
      const snap = this.lastSnapshot;
      if (target.id === "couchcord-confirm-modal") {
        this.closeConfirmModal();
        return;
      }
      if (target.id === "couchcord-custom-game-modal") {
        this.closeCustomGameModal();
        return;
      }
      if (target.id === "couchcord-game-manage-modal") {
        this.closeGameManageModal();
        return;
      }
      if (target.id === "couchcord-guide-modal") {
        this.closeGuideModal();
        return;
      }
      if (target.id === "couchcord-quick-modal") {
        this.closeQuickModal();
        return;
      }
      if (target.id === "couchcord-group-modal") {
        this.closeGroupModal();
        return;
      }
      if (target.id === "couchcord-dm-modal") {
        this.closeDmModal();
        return;
      }
      if (target.id === "couchcord-group-picker-modal") {
        this.closeGroupPicker();
        return;
      }
      if (target.id === "couchcord-soundboard-modal") {
        this.closeSoundboardModal();
        return;
      }
      if (target.id === "couchcord-msg-modal" || target.id === "couchcord-lightbox-modal") {
        this.closeMessageModal();
        return;
      }
      if (target.id === "couchcord-ds4-import-modal") {
        this.closeDs4ImportModal();
        return;
      }
      if (target.id === "couchcord-uninstall-modal") {
        this.closeUninstallModal();
        return;
      }
      const settingsJump = target.closest("[data-cc-settings-jump]");
      if (settingsJump) {
        const cat = settingsJump.getAttribute("data-cc-settings-jump") || "controller";
        this.settingsCategory = cat;
        this.activeTab = "settings";
        this.onTabActivated();
        return;
      }
      const settingsCatBtn = target.closest("[data-cc-settings-cat]");
      if (settingsCatBtn) {
        const cat = settingsCatBtn.getAttribute("data-cc-settings-cat") || "controller";
        if (this.settingsCategory !== cat) {
          this.settingsCategory = cat;
          this.studioCaptureSource = null;
          sfx.tab();
          this.lastFocusedKey = `set-cat-${cat}`;
          if (cat === "controller") {
            this.loadControllerStudioData();
            if (this.gameLibrary.length === 0) {
              this.loadGameLibrary(false);
            }
          }
          this.syncControllerStream();
          this.render(this.lastSnapshot);
        }
        return;
      }
      const stSubBtn = target.closest("[data-cc-studio-subtab]");
      if (stSubBtn) {
        const sub = stSubBtn.getAttribute("data-cc-studio-subtab") || "curves";
        if (this.studioSubTab !== sub) {
          this.studioSubTab = sub;
          this.studioCaptureSource = null;
          sfx.tab();
          this.render(this.lastSnapshot);
        }
        return;
      }
      const stSideBtn = target.closest("[data-cc-studio-stick]");
      if (stSideBtn) {
        const side = stSideBtn.getAttribute("data-cc-studio-stick") === "right" ? "right" : "left";
        if (this.studioStickSide !== side) {
          this.studioStickSide = side;
          sfx.nav();
          this.render(this.lastSnapshot);
        }
        return;
      }
      const stCurveBtn = target.closest("[data-cc-studio-curve]");
      if (stCurveBtn) {
        const curve = stCurveBtn.getAttribute("data-cc-studio-curve") || "linear";
        sfx.select();
        this.mutateActiveProfile((p) => {
          if (this.studioStickSide === "left") p.leftStick.curve = curve;
          else p.rightStick.curve = curve;
        });
        return;
      }
      const stFieldBtn = target.closest("[data-cc-studio-field]");
      if (stFieldBtn) {
        const field = stFieldBtn.getAttribute("data-cc-studio-field") || "";
        const delta = Number(stFieldBtn.getAttribute("data-cc-studio-delta") || "0");
        if (field && Number.isFinite(delta)) {
          sfx.nav();
          this.adjustStudioField(field, delta);
        }
        return;
      }
      const stToggleBtn = target.closest("[data-cc-studio-toggle]");
      if (stToggleBtn) {
        const field = stToggleBtn.getAttribute("data-cc-studio-toggle") || "";
        if (field) {
          sfx.select();
          this.toggleStudioField(field);
        }
        return;
      }
      const stModeBtn = target.closest("[data-cc-studio-output-mode]");
      if (stModeBtn) {
        const mode = stModeBtn.getAttribute("data-cc-studio-output-mode") || "passthrough";
        sfx.select();
        this.mutateActiveProfile((p) => {
          p.outputMode = mode;
          p.hidePhysicalPad = mode !== "passthrough";
        }, `Output mode: ${mode === "passthrough" ? "Native Passthrough" : mode === "virtual_x360" ? "Virtual Xbox 360" : "Virtual DS4"}`);
        return;
      }
      const stProfBtn = target.closest("[data-cc-studio-select-profile]");
      if (stProfBtn && this.controllerStore) {
        const id = stProfBtn.getAttribute("data-cc-studio-select-profile") || "";
        if (id && id !== this.controllerStore.activeProfileId) {
          sfx.select();
          this.studioCaptureSource = null;
          this.commitControllerStore({ ...this.controllerStore, activeProfileId: id });
        }
        return;
      }
      const stCapBtn = target.closest("[data-cc-studio-capture]");
      if (stCapBtn) {
        const src = stCapBtn.getAttribute("data-cc-studio-capture") || "";
        if (src) {
          sfx.select();
          this.studioCaptureSource = this.studioCaptureSource === src ? null : src;
          this.render(this.lastSnapshot);
        }
        return;
      }
      const stBindChip = target.closest("[data-cc-studio-bind-kind]");
      if (stBindChip) {
        const kind = stBindChip.getAttribute("data-cc-studio-bind-kind") || "unbound";
        const val = stBindChip.getAttribute("data-cc-studio-bind-val") || "";
        this.applyStudioBinding(kind, val);
        return;
      }
      const stClearRule = target.closest("[data-cc-studio-clear-rule]");
      if (stClearRule) {
        const src = stClearRule.getAttribute("data-cc-studio-clear-rule") || "";
        if (src) {
          sfx.nav();
          this.studioCaptureSource = null;
          this.mutateActiveProfile((p) => {
            p.mappings = p.mappings.filter((m) => m.source !== src);
          }, "Reset to Native Default");
        }
        return;
      }
      const stMacroSel = target.closest("[data-cc-studio-macro-sel]");
      if (stMacroSel) {
        const id = stMacroSel.getAttribute("data-cc-studio-macro-sel") || "";
        if (id) {
          sfx.nav();
          this.studioMacroEditId = id;
          this.render(this.lastSnapshot);
        }
        return;
      }
      const stMacroDel = target.closest("[data-cc-studio-macro-del]");
      if (stMacroDel) {
        const id = stMacroDel.getAttribute("data-cc-studio-macro-del") || "";
        if (id) {
          sfx.select();
          this.mutateActiveProfile((p) => {
            p.macros = p.macros.filter((m) => m.id !== id);
            p.mappings = p.mappings.filter((m) => m.macroId !== id);
          }, "Macro deleted");
        }
        return;
      }
      const stMacroMode = target.closest("[data-cc-studio-macro-mode]");
      if (stMacroMode) {
        const id = stMacroMode.getAttribute("data-cc-studio-macro-mode") || "";
        const order = ["on_press", "while_held", "toggle"];
        sfx.select();
        this.mutateActiveProfile((p) => {
          const m = p.macros.find((item) => item.id === id);
          if (m) m.mode = order[(order.indexOf(m.mode) + 1) % order.length];
        });
        return;
      }
      const stStepDel = target.closest("[data-cc-studio-step-del]");
      if (stStepDel) {
        const [id, idxRaw] = (stStepDel.getAttribute("data-cc-studio-step-del") || "").split(":");
        const idx = Number(idxRaw);
        if (id && Number.isFinite(idx)) {
          sfx.nav();
          this.mutateActiveProfile((p) => {
            const m = p.macros.find((item) => item.id === id);
            if (m) m.steps.splice(idx, 1);
          });
        }
        return;
      }
      const stStepAdd = target.closest("[data-cc-studio-mstep]");
      if (stStepAdd) {
        const [id, kind] = (stStepAdd.getAttribute("data-cc-studio-mstep") || "").split(":");
        if (!id || !kind) return;
        if (kind === "key_tap") {
          sfx.select();
          this.osk.open(null, {
            targetLabel: "Macro Key Name (e.g. F10, Space, Enter, E)",
            onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
            onClose: () => this.onFocusRestore?.("studio-mstep-key"),
            onSubmitText: (txt) => {
              const clean = txt.trim();
              if (!clean) return;
              this.mutateActiveProfile((p) => {
                const m = p.macros.find((item) => item.id === id);
                if (m) m.steps.push({ action: "key_tap", value: clean, delayMs: 40 });
              });
            }
          });
        } else if (kind === "mouse_click") {
          sfx.select();
          this.mutateActiveProfile((p) => {
            const m = p.macros.find((item) => item.id === id);
            if (m) m.steps.push({ action: "mouse_click", value: "LEFT", delayMs: 40 });
          });
        } else if (kind === "wait_ms") {
          sfx.select();
          this.mutateActiveProfile((p) => {
            const m = p.macros.find((item) => item.id === id);
            if (m) m.steps.push({ action: "wait_ms", value: "50", delayMs: 50 });
          });
        }
        return;
      }
      const stRgbBtn = target.closest("[data-cc-studio-rgb]");
      if (stRgbBtn) {
        const [r, g, b] = (stRgbBtn.getAttribute("data-cc-studio-rgb") || "").split(",").map(Number);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
          sfx.select();
          this.mutateActiveProfile((p) => {
            p.lightbar.r = r;
            p.lightbar.g = g;
            p.lightbar.b = b;
          });
        }
        return;
      }
      const stRuleCycle = target.closest("[data-cc-studio-rule-cycle]");
      if (stRuleCycle && this.controllerStore) {
        const id = stRuleCycle.getAttribute("data-cc-studio-rule-cycle") || "";
        const nextStore = structuredClone(this.controllerStore);
        const rule = nextStore.autoRules.find((r) => r.id === id);
        if (rule && nextStore.profiles.length > 0) {
          const idx = nextStore.profiles.findIndex((p) => p.id === rule.profileId);
          rule.profileId = nextStore.profiles[(idx + 1) % nextStore.profiles.length].id;
          sfx.select();
          this.commitControllerStore(nextStore);
        }
        return;
      }
      const stRuleToggle = target.closest("[data-cc-studio-rule-toggle]");
      if (stRuleToggle && this.controllerStore) {
        const id = stRuleToggle.getAttribute("data-cc-studio-rule-toggle") || "";
        const nextStore = structuredClone(this.controllerStore);
        const rule = nextStore.autoRules.find((r) => r.id === id);
        if (rule) {
          rule.enabled = !rule.enabled;
          sfx.select();
          this.commitControllerStore(nextStore);
        }
        return;
      }
      const stRuleDel = target.closest("[data-cc-studio-rule-del]");
      if (stRuleDel && this.controllerStore) {
        const id = stRuleDel.getAttribute("data-cc-studio-rule-del") || "";
        const nextStore = structuredClone(this.controllerStore);
        nextStore.autoRules = nextStore.autoRules.filter((r) => r.id !== id);
        sfx.select();
        this.commitControllerStore(nextStore, "Auto-profile rule removed");
        return;
      }
      const stQuickRule = target.closest("[data-cc-studio-quick-rule]");
      if (stQuickRule && this.controllerStore) {
        const [exe, title] = (stQuickRule.getAttribute("data-cc-studio-quick-rule") || "").split("::");
        if (exe) {
          const nextStore = structuredClone(this.controllerStore);
          nextStore.autoRules.push({
            id: `rule-${Date.now()}`,
            matchExe: exe,
            title: title || exe,
            profileId: nextStore.activeProfileId,
            enabled: true
          });
          sfx.select();
          this.commitControllerStore(nextStore, `Bound ${exe} to active profile`);
        }
        return;
      }
      const ds4TogglePath = target.closest("[data-cc-ds4-toggle-path]");
      if (ds4TogglePath) {
        const path = ds4TogglePath.getAttribute("data-cc-ds4-toggle-path") || "";
        if (path) {
          sfx.nav();
          if (this.ds4SelectedPaths.has(path)) this.ds4SelectedPaths.delete(path);
          else this.ds4SelectedPaths.add(path);
          this.render(this.lastSnapshot);
        }
        return;
      }
      const oobeStepBtn = target.closest("[data-cc-oobe-step]");
      if (oobeStepBtn) {
        const nextStep = Math.max(0, Math.min(4, Number(oobeStepBtn.getAttribute("data-cc-oobe-step") || "0")));
        sfx.tab();
        this.oobeStep = nextStep;
        this.lastFocusedKey = `guide-step-${nextStep}`;
        this.render(this.lastSnapshot);
        return;
      }
      if (target.closest("[data-cc-oobe-prev]")) {
        sfx.nav();
        this.oobeStep = Math.max(0, this.oobeStep - 1);
        this.lastFocusedKey = this.oobeStep === 0 ? "guide-next" : "guide-prev";
        this.render(this.lastSnapshot);
        return;
      }
      if (target.closest("[data-cc-oobe-next]")) {
        sfx.select();
        this.oobeStep = Math.min(4, this.oobeStep + 1);
        this.lastFocusedKey = this.oobeStep === 4 ? "guide-close" : "guide-next";
        this.render(this.lastSnapshot);
        return;
      }
      const oobeScaleBtn = target.closest("[data-cc-oobe-scale]");
      if (oobeScaleBtn) {
        const scalePct = Number(oobeScaleBtn.getAttribute("data-cc-oobe-scale") || "100");
        sfx.select();
        this.setDisplayCalibration(this.tvSafeZonePct, scalePct);
        this.pushToast("10-Foot UI Scale", `${scalePct}% applied`, "green");
        return;
      }
      if (target.closest("[data-cc-guide-close]")) {
        sfx.select();
        this.closeGuideModal();
        return;
      }
      if (target.closest("[data-cc-guide-system]")) {
        sfx.tab();
        this.closeGuideModal();
        this.setTab("system");
        return;
      }
      if (target.closest("[data-cc-confirm-cancel]")) {
        sfx.nav();
        this.closeConfirmModal();
        return;
      }
      const confirmExec = target.closest("[data-cc-confirm-exec]");
      if (confirmExec) {
        const modal = this.confirmModal;
        if (!modal) return;
        const mode = confirmExec.getAttribute("data-cc-confirm-exec");
        if (modal.kind === "update-available") {
          if (mode === "primary" && this.lastSnapshot.inVoice) {
            this.confirmModal = {
              title: "Update during voice chat?",
              subtitle: "Restarting CouchCord may disconnect your active call. Update now or choose Not now to defer.",
              confirmLabel: "Restart and update",
              altLabel: "Not now",
              kind: "update-voice-confirm"
            };
            this.lastFocusedKey = "confirm-primary";
            this.render(this.lastSnapshot);
            sfx.select();
            return;
          }
          this.closeConfirmModal();
          sfx.select();
          if (mode === "primary") {
            void this.installAvailableUpdate();
          }
          return;
        }
        if (modal.kind === "update-voice-confirm") {
          this.closeConfirmModal();
          sfx.select();
          if (mode === "primary") {
            void this.installAvailableUpdate();
          }
          return;
        }
        this.closeConfirmModal();
        sfx.select();
        if (modal.kind === "close-app" && modal.hwnd) {
          const force = mode === "alt";
          void ipc.closeAppWindow(modal.hwnd, force).then((msg) => {
            this.pushToast("Application", msg || "Closed", "rose");
            window.setTimeout(() => this.refreshSystemSnapshot(), 450);
          });
        } else if (modal.kind === "power" && modal.powerAction) {
          void ipc.systemPowerAction(modal.powerAction).then((msg) => {
            if (msg) this.pushToast("Power Control", msg, "rose");
          });
        } else if (modal.kind === "quit-couchcord") {
          if (mode === "alt") {
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode("HIDDEN");
            }
          } else {
            void ipc.quitApp();
          }
        } else if (modal.kind === "confirm-display") {
          void sysIpc.confirmDisplayMode?.().then(() => {
            this.pushToast("Display Mode Confirmed", modal.title.replace("Keep ", "").replace("?", ""), "green");
            this.refreshSystemSnapshot();
          });
        } else if (modal.kind === "force-kill-game") {
          void ipc.forceKillActiveGame().then((msg) => {
            this.pushToast("Force Kill", msg || "Terminated active game", "rose");
            window.setTimeout(() => {
              this.refreshSystemSnapshot();
              this.loadGameLibrary(true);
            }, 450);
          });
        }
        return;
      }
      const presetBtn = target.closest("[data-cc-send-preset]");
      if (presetBtn) {
        const text = presetBtn.getAttribute("data-cc-send-preset") || "";
        const friend = this.quickPingTarget;
        if (!friend || !text) return;
        sfx.select();
        this.bridge.openDm(friend.href || friend.id);
        window.setTimeout(() => {
          this.bridge.sendMessageToTextbox(null, text, true);
        }, 320);
        this.pushToast(`Sent to ${friend.name}`, text, "blurple");
        this.closeQuickModal();
        return;
      }
      const grpSync = target.closest("[data-cc-group-sync]");
      if (grpSync) {
        const id = grpSync.getAttribute("data-cc-group-sync") || "";
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          sfx.select();
          this.bridge.inspectGroupMembers(grp.href || grp.id);
          this.pushToast("Syncing Group Members", grp.name, "blurple");
        }
        return;
      }
      const grpCall = target.closest("[data-cc-group-call]");
      if (grpCall) {
        const id = grpCall.getAttribute("data-cc-group-call") || "";
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          sfx.joinVoice();
          this.bridge.callFriend(grp.href || grp.id);
          this.closeGroupModal();
        }
        return;
      }
      const grpChat = target.closest("[data-cc-group-chat]");
      if (grpChat) {
        const id = grpChat.getAttribute("data-cc-group-chat") || "";
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          sfx.select();
          this.bridge.openDm(grp.href || grp.id);
          this.closeGroupModal();
          if (this.onRequestClassicUi) {
            this.onRequestClassicUi(true);
          } else {
            void ipc.toggleClassicUi(true);
          }
        }
        return;
      }
      if (target.closest("[data-cc-group-close]")) {
        sfx.nav();
        this.closeGroupModal();
        return;
      }
      const grpInvite = target.closest("[data-cc-group-invite]");
      if (grpInvite) {
        const id = grpInvite.getAttribute("data-cc-group-invite") || "";
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          this.bridge.openDm(grp.href || grp.id);
        }
        this.openGroupPicker("invite");
        return;
      }
      const gpToggle = target.closest("[data-cc-gp-toggle]");
      if (gpToggle) {
        const name = gpToggle.getAttribute("data-cc-gp-toggle") || "";
        if (name) {
          sfx.nav();
          if (this.groupPickerSelected.has(name)) {
            this.groupPickerSelected.delete(name);
          } else {
            this.groupPickerSelected.add(name);
          }
          this.render(this.lastSnapshot);
        }
        return;
      }
      const sbClip = target.closest("[data-cc-sb-clip]");
      if (sbClip) {
        const idOrName = sbClip.getAttribute("data-cc-sb-clip") || "";
        const label = sbClip.getAttribute("data-cc-sb-name") || idOrName;
        if (idOrName) {
          sfx.select();
          this.bridge.playSoundboardClip?.(idOrName);
          this.pushToast("Soundboard", `Playing ${label}`, "blurple");
        }
        return;
      }
      const msgReact = target.closest("[data-cc-msg-react]");
      if (msgReact && this.activeMessageTarget) {
        const emoji = msgReact.getAttribute("data-cc-msg-react") || "";
        const msg = this.activeMessageTarget;
        if (emoji) {
          sfx.select();
          this.bridge.reactToMessage?.(msg.id, emoji);
          this.pushToast("Reaction Added", `${emoji} on ${msg.author}'s message`, "blurple");
          this.closeMessageModal();
        }
        return;
      }
      const msgViewImg = target.closest("[data-cc-msg-view-img]");
      if (msgViewImg) {
        const url = msgViewImg.getAttribute("data-cc-msg-view-img") || "";
        if (url) {
          sfx.select();
          this.lightboxImageUrl = url;
          this.lastFocusedKey = "lightbox-close";
          this.render(this.lastSnapshot);
        }
        return;
      }
      const dmCall = target.closest("[data-cc-dm-call]");
      if (dmCall) {
        const id = dmCall.getAttribute("data-cc-dm-call") || "";
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          sfx.joinVoice();
          this.bridge.callFriend(fr.href || fr.id);
          this.closeDmModal();
          this.pushToast(
            fr.activeCall ? `Joining ${fr.name}'s Call...` : `Calling ${fr.name}...`,
            "Direct Voice",
            "green"
          );
        }
        return;
      }
      const dmChat = target.closest("[data-cc-dm-chat]");
      if (dmChat) {
        const id = dmChat.getAttribute("data-cc-dm-chat") || "";
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          sfx.select();
          this.bridge.openDm(fr.href || fr.id);
          this.closeDmModal();
          this.preDmChatFocusKey = this.preModalFocusKey ?? this.lastFocusedKey;
          this.dmChatTargetId = fr.id;
          this.activeTab = "friends";
          this.lastFocusedKey = "dm-reply-osk";
          this.render(this.lastSnapshot);
        }
        return;
      }
      const dmPing = target.closest("[data-cc-dm-ping]");
      if (dmPing) {
        const id = dmPing.getAttribute("data-cc-dm-ping") || "";
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          this.closeDmModal();
          this.openQuickModal(fr);
        }
        return;
      }
      if (target.closest("[data-cc-dm-close]")) {
        sfx.nav();
        this.closeDmModal();
        return;
      }
      const pinVc = target.closest("[data-cc-pin-vc]");
      if (pinVc) {
        const vcId = pinVc.getAttribute("data-cc-pin-vc") || "";
        if (vcId) {
          sfx.select();
          this.bridge.togglePinChannel(vcId);
        }
        return;
      }
      const pinAudio = target.closest("[data-cc-pin-audio]");
      if (pinAudio) {
        const kind = pinAudio.getAttribute("data-cc-pin-audio");
        const id = pinAudio.getAttribute("data-cc-pin-audio-id") || "";
        const name = pinAudio.getAttribute("data-cc-pin-audio-name") || "Audio Device";
        const isActive = pinAudio.getAttribute("data-cc-pin-active") === "true";
        const isInput = kind === "input";
        const nextId = isActive ? null : id;
        sfx.select();
        if (isInput) {
          this.preferredAudioInputId = nextId;
        } else {
          this.preferredAudioOutputId = nextId;
        }
        if (this.systemSnap) {
          this.systemSnap = isInput ? { ...this.systemSnap, preferredAudioInputId: nextId } : { ...this.systemSnap, preferredAudioOutputId: nextId };
          this.render(this.lastSnapshot);
        }
        void sysIpc.setPreferredAudioDevice?.(isInput, nextId)?.then(() => {
          this.pushToast(
            isInput ? "Preferred Microphone" : "Preferred TV Audio",
            nextId ? `Pinned ${name}` : "Unpinned",
            nextId ? "green" : "blurple"
          );
          this.refreshSystemSnapshot();
        });
        return;
      }
      const ownVolStep = target.closest("[data-cc-own-vol-step]");
      if (ownVolStep) {
        const [kind, deltaRaw] = (ownVolStep.getAttribute("data-cc-own-vol-step") || "").split(":");
        const delta = Number(deltaRaw || "0");
        if ((kind === "input" || kind === "output") && delta) {
          sfx.nav();
          const cur = kind === "input" ? snap.selfInputVolume : snap.selfOutputVolume;
          this.bridge.setDiscordOwnVolume(kind, cur + delta);
        }
        return;
      }
      const volDelta = target.closest("[data-cc-vol-delta]");
      if (volDelta) {
        const userId = volDelta.getAttribute("data-cc-vol-id") || "";
        const delta = Number(volDelta.getAttribute("data-cc-vol-delta") || "0");
        const current = snap.participants.find((p) => p.id === userId)?.volume ?? 100;
        sfx.nav();
        this.bridge.setUserVolume(userId, current + delta);
        return;
      }
      const userMute = target.closest("[data-cc-user-mute]");
      if (userMute) {
        const userId = userMute.getAttribute("data-cc-user-mute") || "";
        const muted = this.bridge.toggleUserLocalMute(userId);
        sfx.mute(muted);
        return;
      }
      const sysVolStep = target.closest("[data-cc-sys-vol-step]");
      if (sysVolStep) {
        const [kind, deltaRaw] = (sysVolStep.getAttribute("data-cc-sys-vol-step") || "").split(":");
        const delta = Number(deltaRaw || "0");
        if ((kind === "output" || kind === "input") && delta) {
          sfx.nav();
          const cur = kind === "output" ? this.systemSnap?.defaultOutputVolume ?? 100 : this.systemSnap?.defaultInputVolume ?? 100;
          const next = Math.max(0, Math.min(100, cur + delta));
          this.sysVolHoldUntil[kind] = Date.now() + 1800;
          if (this.systemSnap) {
            this.systemSnap = kind === "output" ? { ...this.systemSnap, defaultOutputVolume: next } : { ...this.systemSnap, defaultInputVolume: next };
            this.render(this.lastSnapshot);
          }
          const prevTimer = this.sysVolDebounce[kind];
          if (prevTimer !== null) {
            window.clearTimeout(prevTimer);
          }
          this.sysVolDebounce[kind] = window.setTimeout(() => {
            this.sysVolDebounce[kind] = null;
            void ipc.setEndpointVolume(kind, next);
          }, 90);
        }
        return;
      }
      const sysMute = target.closest("[data-cc-sys-mute]");
      if (sysMute) {
        const kind = sysMute.getAttribute("data-cc-sys-mute");
        if (kind === "output" || kind === "input") {
          const nextMuted = sysMute.getAttribute("data-cc-sys-muted") !== "true";
          this.sysMuteHoldUntil[kind] = Date.now() + 1800;
          sfx.mute(nextMuted);
          if (this.systemSnap) {
            this.systemSnap = kind === "output" ? { ...this.systemSnap, defaultOutputMuted: nextMuted } : { ...this.systemSnap, defaultInputMuted: nextMuted };
            this.render(this.lastSnapshot);
          }
          void ipc.setEndpointMute(kind, nextMuted);
        }
        return;
      }
      const watchStream = target.closest("[data-cc-watch-stream]");
      if (watchStream) {
        const owner = watchStream.getAttribute("data-cc-watch-stream") || "";
        sfx.select();
        if (snap.isWatchingStream && owner && snap.activeStreamOwner === owner) {
          this.bridge.stopWatchingStream?.();
          this.pushToast("Stream Theater", "Exited stream view", "rose");
        } else {
          this.bridge.watchStream?.(owner || void 0);
          this.pushToast("Watching Stream", owner || "Live Stream", "green");
        }
        return;
      }
      const appVolStep = target.closest("[data-cc-app-vol-step]");
      if (appVolStep) {
        const [pidRaw, deltaRaw] = (appVolStep.getAttribute("data-cc-app-vol-step") || "").split(":");
        const pid = Number(pidRaw || "0");
        const delta = Number(deltaRaw || "0");
        if (pid && delta && this.systemSnap?.appAudioSessions) {
          const curr = this.systemSnap.appAudioSessions.find((s) => s.pid === pid)?.volume ?? 100;
          const next = Math.max(0, Math.min(100, curr + delta));
          sfx.nav();
          this.appVolHoldUntil.set(pid, Date.now() + 1800);
          this.systemSnap = {
            ...this.systemSnap,
            appAudioSessions: this.systemSnap.appAudioSessions.map(
              (s) => s.pid === pid ? { ...s, volume: next } : s
            )
          };
          this.render(this.lastSnapshot);
          const prev = this.appVolDebounce.get(pid);
          if (prev !== void 0) window.clearTimeout(prev);
          this.appVolDebounce.set(
            pid,
            window.setTimeout(() => {
              this.appVolDebounce.delete(pid);
              void sysIpc.setAppSessionVolume?.(pid, next);
            }, 90)
          );
        }
        return;
      }
      const appMute = target.closest("[data-cc-app-mute]");
      if (appMute) {
        const pid = Number(appMute.getAttribute("data-cc-app-mute") || "0");
        if (pid && this.systemSnap?.appAudioSessions) {
          const nextMuted = appMute.getAttribute("data-cc-app-muted") !== "true";
          this.appMuteHoldUntil.set(pid, Date.now() + 1800);
          sfx.mute(nextMuted);
          this.systemSnap = {
            ...this.systemSnap,
            appAudioSessions: this.systemSnap.appAudioSessions.map(
              (s) => s.pid === pid ? { ...s, muted: nextMuted } : s
            )
          };
          this.render(this.lastSnapshot);
          void sysIpc.setAppSessionMute?.(pid, nextMuted);
        }
        return;
      }
      const mixStep = target.closest("[data-cc-mix-step]");
      if (mixStep) {
        const delta = Number(mixStep.getAttribute("data-cc-mix-step") || "0");
        if (delta) {
          sfx.nav();
          const next = Math.max(-100, Math.min(100, this.gameChatBalance + delta));
          this.gameChatBalance = next;
          this.render(this.lastSnapshot);
          if (this.gameChatDebounce !== null) {
            window.clearTimeout(this.gameChatDebounce);
          }
          this.gameChatDebounce = window.setTimeout(() => {
            this.gameChatDebounce = null;
            void sysIpc.setGameChatBalance?.(next);
          }, 90);
        }
        return;
      }
      const callBtn = target.closest("[data-cc-call-btn]");
      if (callBtn) {
        const frId = callBtn.getAttribute("data-cc-call-btn") || "";
        const fr = snap.friends.find((f) => f.id === frId);
        const ongoing = snap.ongoingDmCalls.find((c) => c.friendId === frId || c.dmId === frId);
        const dest = fr?.href || ongoing?.href || frId;
        const name = fr?.name || ongoing?.name || "Friend";
        const isJoining = Boolean(fr?.activeCall || ongoing);
        sfx.joinVoice();
        this.bridge.callFriend(dest);
        this.pushToast(
          isJoining ? `Joining ${name}'s Call...` : `Calling ${name}...`,
          "Direct Voice",
          "green"
        );
        return;
      }
      const openDm = target.closest("[data-cc-open-dm]");
      if (openDm) {
        const frId = openDm.getAttribute("data-cc-open-dm") || "";
        const fr = snap.friends.find((f) => f.id === frId);
        sfx.select();
        this.bridge.openDm(fr?.href || frId);
        this.preDmChatFocusKey = this.lastFocusedKey;
        this.dmChatTargetId = frId;
        this.activeTab = "friends";
        this.lastFocusedKey = "dm-reply-osk";
        this.render(this.lastSnapshot);
        return;
      }
      const pingBtn = target.closest("[data-cc-ping-btn]");
      if (pingBtn) {
        const frId = pingBtn.getAttribute("data-cc-ping-btn") || "";
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openQuickModal(fr);
        return;
      }
      const frTabBtn = target.closest("[data-cc-friends-tab]");
      if (frTabBtn) {
        const next = frTabBtn.getAttribute("data-cc-friends-tab") || "recent";
        this.friendsFilter = next;
        sfx.tab();
        if (next !== "recent") {
          this.bridge.syncFriendsDirectory(next);
        }
        this.lastFocusedKey = `fr-tab-${next}`;
        this.render(this.lastSnapshot);
        return;
      }
      const dirCall = target.closest("[data-cc-dir-call]");
      if (dirCall) {
        const idOrName = dirCall.getAttribute("data-cc-dir-call") || "";
        const name = dirCall.getAttribute("data-cc-dir-name") || idOrName;
        sfx.joinVoice();
        const ok = this.bridge.callDirectoryFriend(idOrName);
        this.pushToast(
          ok ? `Calling ${name}...` : "Direct Call",
          ok ? "Direct Voice" : `Could not call ${name}`,
          ok ? "green" : "rose"
        );
        return;
      }
      const dirMsg = target.closest("[data-cc-dir-msg]");
      if (dirMsg) {
        const idOrName = dirMsg.getAttribute("data-cc-dir-msg") || "";
        const name = dirMsg.getAttribute("data-cc-dir-name") || idOrName;
        sfx.select();
        const ok = this.bridge.messageDirectoryFriend(idOrName);
        if (ok) {
          const matched = this.lastSnapshot.friends.find(
            (f) => f.id === idOrName || f.name.toLowerCase() === name.toLowerCase()
          );
          if (matched) {
            this.preDmChatFocusKey = this.lastFocusedKey;
            this.dmChatTargetId = matched.id;
            this.activeTab = "friends";
            this.lastFocusedKey = "dm-reply-osk";
            this.render(this.lastSnapshot);
          } else {
            this.pushToast(`Opening Chat with ${name}`, "Direct Messages", "blurple");
          }
        } else {
          this.pushToast("Open Chat", `Could not open chat with ${name}`, "rose");
        }
        return;
      }
      const dirAccept = target.closest("[data-cc-dir-accept]");
      if (dirAccept) {
        const idOrName = dirAccept.getAttribute("data-cc-dir-accept") || "";
        const name = dirAccept.getAttribute("data-cc-dir-name") || idOrName;
        sfx.joinVoice();
        const ok = this.bridge.respondFriendRequest(idOrName, true);
        this.pushToast(
          ok ? "Friend Request Accepted" : "Friend Request",
          ok ? `${name} added to friends` : `Could not accept ${name}`,
          ok ? "green" : "rose"
        );
        if (ok) this.bridge.syncFriendsDirectory("pending");
        return;
      }
      const dirDecline = target.closest("[data-cc-dir-decline]");
      if (dirDecline) {
        const idOrName = dirDecline.getAttribute("data-cc-dir-decline") || "";
        const name = dirDecline.getAttribute("data-cc-dir-name") || idOrName;
        const isCancel = dirDecline.getAttribute("data-cc-dir-cancel") === "true";
        sfx.leaveVoice();
        const ok = this.bridge.respondFriendRequest(idOrName, false);
        this.pushToast(
          isCancel ? "Request Cancelled" : "Request Declined",
          ok ? name : `Could not update ${name}`,
          "rose"
        );
        if (ok) this.bridge.syncFriendsDirectory("pending");
        return;
      }
      const membersBtn = target.closest("[data-cc-members-btn]");
      if (membersBtn) {
        const frId = membersBtn.getAttribute("data-cc-members-btn") || "";
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openGroupModal(fr);
        return;
      }
      const tabBtn = target.closest("[data-cc-tab]");
      if (tabBtn) {
        const tab = tabBtn.getAttribute("data-cc-tab");
        if (tab) this.setTab(tab);
        return;
      }
      const chanBtn = target.closest("[data-cc-select-channel]");
      if (chanBtn) {
        const chId = chanBtn.getAttribute("data-cc-select-channel") || "";
        const guildId = chanBtn.getAttribute("data-cc-channel-guild") || void 0;
        sfx.select();
        this.bridge.selectTextChannel(chId, guildId);
        return;
      }
      const joinVc = target.closest("[data-cc-join-vc]");
      if (joinVc) {
        const vcId = joinVc.getAttribute("data-cc-join-vc") || "";
        const guildId = joinVc.getAttribute("data-cc-join-guild") || void 0;
        const alreadyJoined = joinVc.getAttribute("data-cc-vc-joined") === "true";
        if (alreadyJoined) {
          this.bridge.disconnectVoice();
          this.pushToast("Left Voice Channel", "Disconnected from voice", "rose");
          return;
        }
        sfx.joinVoice();
        this.bridge.joinVoiceChannel(vcId, guildId);
        this.pushToast("Joining Voice Channel", "", "green");
        return;
      }
      const srvBtn = target.closest("[data-cc-select-srv]");
      if (srvBtn) {
        const guildId = srvBtn.getAttribute("data-cc-select-srv") || "";
        this.selectedGuildId = guildId;
        sfx.select();
        this.bridge.selectServer(guildId);
        return;
      }
      const closeHwndBtn = target.closest("[data-cc-close-hwnd]");
      if (closeHwndBtn) {
        const hwnd = Number(closeHwndBtn.getAttribute("data-cc-close-hwnd") || "0");
        const title = closeHwndBtn.getAttribute("data-cc-close-title") || "Application";
        if (hwnd) {
          sfx.select();
          this.preModalFocusKey = this.lastFocusedKey;
          this.confirmModal = {
            title: `Close ${title}?`,
            subtitle: "Choose Close Window to ask nicely, or Force Kill if a game is frozen.",
            confirmLabel: "Close Window (\u2715)",
            altLabel: "Force Kill",
            kind: "close-app",
            hwnd
          };
          this.lastFocusedKey = "confirm-primary";
          this.render(this.lastSnapshot);
        }
        return;
      }
      const focusHwndBtn = target.closest("[data-cc-focus-hwnd]");
      if (focusHwndBtn) {
        const hwnd = Number(focusHwndBtn.getAttribute("data-cc-focus-hwnd") || "0");
        if (hwnd) {
          sfx.select();
          void ipc.focusAppWindow(hwnd).then(() => this.refreshSystemSnapshot());
        }
        return;
      }
      const audioBtn = target.closest("[data-cc-audio-id]");
      if (audioBtn) {
        const id = audioBtn.getAttribute("data-cc-audio-id") || "";
        const name = audioBtn.getAttribute("data-cc-audio-name") || "Audio Device";
        if (id) {
          sfx.select();
          void ipc.setDefaultAudioDevice(id).then(() => {
            this.pushToast("Default Audio Switched", name, "green");
            this.refreshSystemSnapshot();
          });
        }
        return;
      }
      const launcherBtn = target.closest("[data-cc-launcher-id]");
      if (launcherBtn) {
        const id = launcherBtn.getAttribute("data-cc-launcher-id") || "";
        const name = launcherBtn.getAttribute("data-cc-launcher-name") || "Launcher";
        if (id) {
          sfx.select();
          void sysIpc.launchOrFocusLauncher?.(id)?.then((msg) => {
            this.pushToast(name, msg || "Launched", msg ? "green" : "blurple");
            window.setTimeout(() => this.refreshSystemSnapshot(), 600);
          });
        }
        return;
      }
      const dispModeBtn = target.closest("[data-cc-disp-mode]");
      if (dispModeBtn) {
        const parts = (dispModeBtn.getAttribute("data-cc-disp-mode") || "").split(":");
        const width = Number(parts[0] || "0");
        const height = Number(parts[1] || "0");
        const refreshHz = Number(parts[2] || "60");
        if (width > 0 && height > 0 && refreshHz > 0) {
          const prevDisp = this.systemSnap?.display;
          if (prevDisp && prevDisp.width === width && prevDisp.height === height && prevDisp.refreshHz === refreshHz) {
            sfx.nav();
            this.pushToast("Display Mode Active", `${width}\xD7${height} @ ${refreshHz} Hz`, "green");
            return;
          }
          sfx.select();
          void sysIpc.setDisplayMode?.(width, height, refreshHz)?.then((res) => {
            if (res && typeof res === "object" && !ipc.getLastError()) {
              const applied = res;
              const aw = applied.width || width;
              const ah = applied.height || height;
              const ahz = applied.refreshHz || refreshHz;
              if (this.systemSnap) {
                this.systemSnap = { ...this.systemSnap, display: applied };
              }
              if (prevDisp && prevDisp.width === aw && prevDisp.height === ah && prevDisp.refreshHz === ahz) {
                this.render(this.lastSnapshot);
                this.pushToast("Display Mode Active", `${aw}\xD7${ah} @ ${ahz} Hz`, "green");
              } else {
                this.openDisplayConfirmModal(aw, ah, ahz);
              }
            } else {
              this.pushToast(
                "Display Mode Unsupported",
                ipc.getLastError() || `${width}\xD7${height} @ ${refreshHz} Hz failed`,
                "rose"
              );
            }
          });
        }
        return;
      }
      const btBtn = target.closest("[data-cc-bt-id]");
      if (btBtn) {
        const id = btBtn.getAttribute("data-cc-bt-id") || "";
        const connect = btBtn.getAttribute("data-cc-bt-connect") === "true";
        const name = btBtn.getAttribute("data-cc-bt-name") || "Bluetooth Device";
        if (id) {
          sfx.select();
          void ipc.toggleBluetoothDevice(id, connect).then((msg) => {
            this.pushToast(name, msg || (connect ? "Connect requested" : "Disconnected"), "blurple");
            window.setTimeout(() => this.refreshSystemSnapshot(), 600);
          });
        }
        return;
      }
      const manageGameBtn = target.closest("[data-cc-manage-game]");
      if (manageGameBtn) {
        const id = manageGameBtn.getAttribute("data-cc-manage-game") || "";
        if (id) {
          this.openGameManageModal(id);
        }
        return;
      }
      const launchGameBtn = target.closest("[data-cc-launch-game]");
      if (launchGameBtn) {
        const launchUri = launchGameBtn.getAttribute("data-cc-launch-game") || "";
        const title = launchGameBtn.getAttribute("data-cc-game-title") || "Game";
        if (launchUri) {
          sfx.select();
          void ipc.launchGame(launchUri).then((msg) => {
            if (msg !== null) {
              this.pushToast("Launching Game", msg || title, "green");
            } else {
              this.pushToast("Launch Failed", ipc.getLastError() || `Could not launch ${title}`, "rose");
            }
            window.setTimeout(() => {
              this.refreshSystemSnapshot();
              this.loadGameLibrary(false);
            }, 1200);
          });
        }
        return;
      }
      const refreshCoverBtn = target.closest("[data-cc-refresh-cover]");
      if (refreshCoverBtn) {
        const id = refreshCoverBtn.getAttribute("data-cc-refresh-cover") || "";
        const title = refreshCoverBtn.getAttribute("data-cc-game-title") || "Game";
        if (id && !this.gameCoverRefreshingId) {
          sfx.select();
          this.gameCoverRefreshingId = id;
          this.render(this.lastSnapshot);
          void ipc.refreshGameCover(id).then((url) => {
            this.gameCoverRefreshingId = null;
            if (url && url.startsWith("data:image/")) {
              this.gameCovers.set(id, url);
              this.pushToast("Cover Art Updated", title, "green");
            } else {
              this.pushToast("Cover Art Not Found", `No cover image matched "${title}" online`, "rose");
            }
            this.render(this.lastSnapshot);
          });
        }
        return;
      }
      const removeGameBtn = target.closest("[data-cc-remove-game]");
      if (removeGameBtn) {
        const id = removeGameBtn.getAttribute("data-cc-remove-game") || "";
        const title = removeGameBtn.getAttribute("data-cc-game-title") || "Game";
        if (id) {
          sfx.nav();
          if (this.gameManageTargetId === id) {
            this.gameManageTargetId = null;
            this.lastFocusedKey = this.preModalFocusKey ?? "games-add-custom";
            this.preModalFocusKey = null;
          }
          void ipc.removeCustomGame(id).then(() => {
            this.gameLibrary = this.gameLibrary.filter((g) => g.id !== id);
            this.gameCovers.delete(id);
            this.pushToast("Removed Custom Game", title, "rose");
            this.render(this.lastSnapshot);
          });
        }
        return;
      }
      const cgRootBtn = target.closest("[data-cc-cg-root]");
      if (cgRootBtn) {
        const dirPath = cgRootBtn.getAttribute("data-cc-cg-root") || "";
        if (dirPath) {
          sfx.select();
          this.loadDirectoryForModal(dirPath);
        }
        return;
      }
      const cgDirBtn = target.closest("[data-cc-cg-dir]");
      if (cgDirBtn) {
        const dirPath = cgDirBtn.getAttribute("data-cc-cg-dir") || "";
        if (dirPath) {
          sfx.select();
          this.loadDirectoryForModal(dirPath);
        }
        return;
      }
      const cgFileBtn = target.closest("[data-cc-cg-file]");
      if (cgFileBtn) {
        const exePath = cgFileBtn.getAttribute("data-cc-cg-file") || "";
        if (exePath) {
          sfx.select();
          this.customGameExePath = exePath;
          if (!this.customGameTitle.trim()) {
            this.customGameTitle = this.deriveTitleFromPath(exePath);
          }
          this.customGameError = "";
          this.lastFocusedKey = "cg-submit";
          this.render(this.lastSnapshot);
        }
        return;
      }
      const wifiBtn = target.closest("[data-cc-wifi-ssid]");
      if (wifiBtn) {
        const ssid = wifiBtn.getAttribute("data-cc-wifi-ssid") || "";
        if (ssid) {
          sfx.select();
          void ipc.connectWifi(ssid).then((msg) => {
            if (msg === null && ipc.getLastError().includes("NEEDS_PASSWORD")) {
              this.osk.open(null, {
                targetLabel: `Wi-Fi Password for ${ssid}`,
                onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
                onClose: () => this.onFocusRestore?.(wifiBtn.getAttribute("data-cc-focus-key")),
                onSubmitText: (pw) => {
                  void ipc.connectWifi(ssid, pw).then((res) => {
                    if (res !== null) {
                      this.pushToast("Wi-Fi Connected", res || `Connected to ${ssid}`, "green");
                    } else {
                      this.pushToast(
                        "Wi-Fi Error",
                        ipc.getLastError() || `Could not connect to ${ssid}`,
                        "rose"
                      );
                    }
                    window.setTimeout(() => this.refreshSystemSnapshot(), 1500);
                  });
                }
              });
              return;
            }
            if (msg !== null) {
              this.pushToast("Wi-Fi", msg || `Connecting to ${ssid}`, "green");
            } else {
              this.pushToast("Wi-Fi Error", ipc.getLastError() || `Failed to connect to ${ssid}`, "rose");
            }
            window.setTimeout(() => this.refreshSystemSnapshot(), 1500);
          });
        }
        return;
      }
      const powerBtn = target.closest("[data-cc-power]");
      if (powerBtn) {
        const action = powerBtn.getAttribute("data-cc-power") || "sleep";
        const label = action === "sleep" ? "Sleep PC" : action === "restart" ? "Restart PC" : "Shut Down PC";
        sfx.select();
        this.preModalFocusKey = this.lastFocusedKey;
        this.confirmModal = {
          title: `Confirm ${label}?`,
          subtitle: "Any unsaved game or app progress may be interrupted.",
          confirmLabel: `${label} (\u2715)`,
          kind: "power",
          powerAction: action
        };
        this.lastFocusedKey = "confirm-primary";
        this.render(this.lastSnapshot);
        return;
      }
      const spCmdBtn = target.closest("[data-cc-sp-cmd]");
      if (spCmdBtn) {
        const cmd = spCmdBtn.getAttribute("data-cc-sp-cmd") || "";
        if (cmd) {
          sfx.select();
          void ipc.spotifyControl(cmd);
        }
        return;
      }
      const spViewBtn = target.closest("[data-cc-sp-view]");
      if (spViewBtn) {
        const view = spViewBtn.getAttribute("data-cc-sp-view") || "playlists";
        this.spotifyFilter = "all";
        if (this.spotifySnap) {
          this.spotifySnap = { ...this.spotifySnap, activeView: view };
          this.render(this.lastSnapshot);
        }
        sfx.tab();
        void ipc.spotifyControl("set-view", view);
        return;
      }
      const spFilterBtn = target.closest("[data-cc-sp-filter]");
      if (spFilterBtn) {
        const f = spFilterBtn.getAttribute("data-cc-sp-filter") || "all";
        this.spotifyFilter = f;
        sfx.nav();
        this.render(this.lastSnapshot);
        return;
      }
      const spRecentBtn = target.closest("[data-cc-sp-recent]");
      if (spRecentBtn) {
        const query = spRecentBtn.getAttribute("data-cc-sp-recent") || "";
        if (query) {
          sfx.select();
          this.recordSpotifySearch(query);
          void ipc.spotifyControl("search", query);
          this.pushToast("Searching Spotify", query, "green");
        }
        return;
      }
      const spSeekRow = target.closest('[data-cc-spotify-seek="true"]');
      if (spSeekRow) {
        const bar = spSeekRow.querySelector(".cc-sp-seek-bar");
        if (bar) {
          const r = bar.getBoundingClientRect();
          if (r.width > 8) {
            const pct = Math.max(0, Math.min(100, Math.round((e.clientX - r.left) / r.width * 100)));
            sfx.nav();
            if (this.spotifySnap) {
              this.spotifySnap = { ...this.spotifySnap, progressPct: pct };
              this.render(this.lastSnapshot);
            }
            void ipc.spotifyControl("seek", null, pct);
          }
        }
        return;
      }
      const spColBtn = target.closest("[data-cc-sp-collection]");
      if (spColBtn) {
        const href = spColBtn.getAttribute("data-cc-sp-collection") || "";
        if (href) {
          sfx.select();
          void ipc.spotifyControl("play-collection", href, 0);
        }
        return;
      }
      const spTrackBtn = target.closest("[data-cc-sp-track]");
      if (spTrackBtn) {
        const idx = Number(spTrackBtn.getAttribute("data-cc-sp-track"));
        if (Number.isFinite(idx)) {
          sfx.select();
          void ipc.spotifyControl("play-track", null, idx);
        }
        return;
      }
      const actionEl = target.closest("[data-cc-action]");
      if (actionEl) {
        const action = actionEl.getAttribute("data-cc-action") || "";
        switch (action) {
          case "tab-prev":
            this.switchTab(-1);
            return;
          case "tab-next":
            this.switchTab(1);
            return;
          case "toggle-sfx":
            sfx.enabled = !sfx.enabled;
            if (sfx.enabled) sfx.select();
            this.render(this.lastSnapshot);
            return;
          case "classic-ui":
            sfx.tab();
            if (this.onRequestClassicUi) {
              this.onRequestClassicUi(true);
            } else {
              void ipc.toggleClassicUi(true);
            }
            return;
          case "hide-overlay":
            sfx.select();
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode(snap.inVoice ? "PIP_VOICE" : "HIDDEN");
            }
            return;
          case "close-app":
            this.openQuitModal();
            return;
          case "toggle-maximize":
            sfx.nav();
            void ipc.toggleMaximize();
            return;
          case "toggle-mute":
            sfx.mute(!snap.selfMuted);
            this.bridge.toggleSelfMute();
            return;
          case "toggle-deafen":
            sfx.mute(!snap.selfDeafened);
            this.bridge.toggleSelfDeafen();
            return;
          case "disconnect":
            sfx.leaveVoice();
            this.bridge.disconnectVoice();
            this.pushToast("Disconnected", "Voice session ended", "rose");
            return;
          case "cancel-call":
            sfx.leaveVoice();
            if (!this.bridge.cancelOutgoingCall()) {
              this.bridge.disconnectVoice();
            }
            this.pushToast("Call Cancelled", snap.outgoingCallName || "Outgoing call ended", "rose");
            return;
          case "open-group-picker-create":
            this.openGroupPicker("create");
            return;
          case "open-group-picker-invite":
            this.openGroupPicker("invite");
            return;
          case "gp-confirm": {
            const names = Array.from(this.groupPickerSelected);
            if (names.length === 0) {
              sfx.nav();
              this.pushToast("Select Friends", "Choose at least one friend first", "rose");
              return;
            }
            sfx.select();
            const mode = this.groupPickerMode;
            const b = this.bridge;
            const ok = mode === "create" ? b.createGroupDm?.(names) !== false : b.inviteFriendsToActiveDm?.(names) !== false;
            this.pushToast(
              mode === "create" ? "Group DM" : "Group Invite",
              ok ? `${mode === "create" ? "Created with" : "Invited"} ${names.length} friend${names.length === 1 ? "" : "s"}` : "Action could not complete in Discord",
              ok ? "green" : "rose"
            );
            this.closeGroupPicker();
            return;
          }
          case "gp-cancel":
            sfx.nav();
            this.closeGroupPicker();
            return;
          case "toggle-screen-share": {
            sfx.select();
            const ok = this.bridge.toggleScreenShare?.() !== false;
            this.pushToast(
              "Screen Share",
              snap.isScreenSharing ? "Stopping screen share..." : ok ? "Opening screen share..." : "Join voice first",
              ok ? "blurple" : "rose"
            );
            return;
          }
          case "open-soundboard":
            this.openSoundboardModal();
            return;
          case "sb-refresh":
            sfx.select();
            this.bridge.openSoundboard?.();
            this.pushToast("Soundboard", "Refreshing clips from Discord...", "blurple");
            return;
          case "sb-close":
            sfx.nav();
            this.closeSoundboardModal();
            return;
          case "exit-theater":
            sfx.nav();
            this.bridge.stopWatchingStream?.();
            return;
          case "msg-reply-osk": {
            const msg = this.activeMessageTarget;
            if (!msg) return;
            sfx.select();
            const restoreKey = this.preModalFocusKey;
            this.activeMessageTarget = null;
            this.lightboxImageUrl = null;
            this.preModalFocusKey = null;
            this.render(this.lastSnapshot);
            this.osk.open(null, {
              targetLabel: `Reply to ${msg.author}`,
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.(restoreKey),
              onSubmitText: (text) => {
                const trimmed = text.trim();
                if (!trimmed) return;
                this.bridge.replyToMessage?.(msg.id, trimmed);
                this.pushToast(`Replied to ${msg.author}`, trimmed, "green");
              }
            });
            return;
          }
          case "msg-modal-close":
          case "lightbox-close":
            sfx.nav();
            this.closeMessageModal();
            return;
          case "mark-read":
            sfx.select();
            this.bridge.markChannelRead?.();
            this.pushToast("Marked as Read", "Channel cleared", "green");
            return;
          case "friends-add":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "Enter Discord Username to Add Friend",
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("fr-add-friend"),
              onSubmitText: (username) => {
                const u = username.trim();
                if (!u) return;
                const ok = this.bridge.sendFriendRequest(u);
                this.pushToast(
                  ok ? "Friend Request Sent" : "Friend Request",
                  ok ? `Sent friend request to ${u}` : `Could not send request to ${u}`,
                  ok ? "green" : "rose"
                );
                if (ok) {
                  this.bridge.syncFriendsDirectory("pending");
                }
              }
            });
            return;
          case "friends-sync":
            sfx.select();
            if (this.friendsFilter === "recent") {
              this.bridge.ensureDmsLoaded();
              this.bridge.syncFriendsDirectory("online");
            } else {
              this.bridge.syncFriendsDirectory(this.friendsFilter);
            }
            this.pushToast("Syncing Friends", "Refreshing Discord friends directory...", "blurple");
            return;
          case "enter-pip":
            sfx.select();
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode("PIP_VOICE");
            }
            return;
          case "answer-call":
            sfx.joinVoice();
            this.bridge.answerIncomingCall();
            this.activeTab = "hub";
            this.lastFocusedKey = null;
            this.pushToast("Answered Call", snap.incomingCall?.callerName || "", "green");
            return;
          case "decline-call":
            sfx.leaveVoice();
            this.bridge.declineIncomingCall();
            this.lastFocusedKey = null;
            this.pushToast("Call Declined", snap.incomingCall?.callerName || "", "rose");
            return;
          case "open-osk":
            sfx.select();
            this.openOskWithRestore(actionEl.getAttribute("data-cc-focus-key"));
            return;
          case "toggle-krisp": {
            sfx.select();
            const ok = this.bridge.toggleNoiseSuppression();
            this.pushToast(
              "Krisp Noise Suppression",
              ok ? "Toggled in Discord" : "Open voice controls first",
              ok ? "green" : "rose"
            );
            return;
          }
          case "cycle-status": {
            const order = ["online", "idle", "dnd", "invisible"];
            const next = order[(order.indexOf(snap.selfStatus) + 1) % order.length];
            sfx.select();
            this.bridge.setSelfPresence(next);
            this.pushToast("Discord Status", next.toUpperCase(), "blurple");
            return;
          }
          case "close-dm-chat":
            sfx.nav();
            this.closeDmChat();
            return;
          case "restore-tv-audio": {
            const prefName = this.getPreferredAudioOutputName();
            sfx.select();
            void sysIpc.restorePreferredAudio?.()?.then(() => {
              this.pushToast("Restored TV Audio", prefName, "green");
              this.refreshSystemSnapshot();
            });
            return;
          }
          case "refocus-game":
            sfx.select();
            void sysIpc.refocusActiveGame?.()?.then((msg) => {
              if (msg) {
                this.pushToast("Returning to Game", msg, "green");
              }
              this.refreshSystemSnapshot();
            });
            return;
          case "open-add-custom-game":
            this.openCustomGameModal();
            return;
          case "cg-close":
            sfx.nav();
            this.closeCustomGameModal();
            return;
          case "cg-parent":
            if (this.customGameListing?.parentPath) {
              sfx.select();
              this.loadDirectoryForModal(this.customGameListing.parentPath);
            }
            return;
          case "cg-osk-path":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "Enter Game Executable Path (e.g. C:\\Games\\Game.exe)",
              initialText: this.customGameExePath,
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("cg-osk-path"),
              onSubmitText: (text) => {
                const cleaned = text.trim().replace(/^"|"$/g, "");
                if (!cleaned) return;
                this.customGameExePath = cleaned;
                if (!this.customGameTitle.trim()) {
                  this.customGameTitle = this.deriveTitleFromPath(cleaned);
                }
                this.customGameError = "";
                this.render(this.lastSnapshot);
              }
            });
            return;
          case "cg-osk-title":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "Enter Game Title (Used for Cover Art Lookup)",
              initialText: this.customGameTitle,
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("cg-osk-title"),
              onSubmitText: (text) => {
                this.customGameTitle = text.trim();
                this.render(this.lastSnapshot);
              }
            });
            return;
          case "cg-submit":
            this.submitCustomGameModal();
            return;
          case "gm-close":
            sfx.nav();
            this.closeGameManageModal();
            return;
          case "gm-play": {
            const game = this.gameManageTargetId ? this.gameLibrary.find((g) => g.id === this.gameManageTargetId) || null : null;
            this.closeGameManageModal();
            if (game) {
              sfx.select();
              if (game.isRunning && game.hwnd) {
                void ipc.focusAppWindow(game.hwnd).then((msg) => {
                  if (msg) this.pushToast("Returning to Game", msg, "green");
                });
              } else if (game.launchUri) {
                void ipc.launchGame(game.launchUri).then((msg) => {
                  if (msg !== null) {
                    this.pushToast("Launching Game", msg || game.title, "green");
                  } else {
                    this.pushToast("Launch Failed", ipc.getLastError() || `Could not launch ${game.title}`, "rose");
                  }
                  window.setTimeout(() => {
                    this.refreshSystemSnapshot();
                    this.loadGameLibrary(false);
                  }, 1200);
                });
              }
            }
            return;
          }
          case "games-scroll-top":
            sfx.nav();
            if (this.mainEl) {
              this.mainEl.scrollTo({ top: 0, behavior: "auto" });
            }
            this.lastFocusedKey = "games-add-custom";
            this.onFocusRestore?.("games-add-custom");
            return;
          case "refresh-games":
            sfx.select();
            this.loadGameLibrary(true);
            this.pushToast("Scanning Game Library", "Checking Steam, Epic & Custom games...", "blurple");
            return;
          case "toggle-air-mouse":
            sfx.select();
            void ipc.setAirMouseEnabled(true).then((enabled) => {
              if (enabled !== false) {
                this.pushToast(
                  "Air Mouse Active",
                  "R-Stick Move \u2022 \u2715 Click \u2022 \u25A1 Right-Click \u2022 \u25CB Exit",
                  "blurple"
                );
              } else {
                this.pushToast("Air Mouse", ipc.getLastError() || "Unavailable", "rose");
              }
            });
            return;
          case "force-kill-game": {
            const activeGame = this.getActiveGame();
            sfx.select();
            this.preModalFocusKey = this.lastFocusedKey;
            this.confirmModal = {
              title: "Force Kill Frozen Game?",
              subtitle: activeGame ? `Immediately terminate ${activeGame.title}? Unsaved progress will be lost.` : "Immediately terminate the active game process? Unsaved progress will be lost.",
              confirmLabel: "\u26A1 Force Kill (\u2715)",
              kind: "force-kill-game"
            };
            this.lastFocusedKey = "confirm-primary";
            this.render(this.lastSnapshot);
            return;
          }
          case "sys-refresh":
            sfx.select();
            this.refreshSystemSnapshot();
            this.pushToast("Refreshed System", "Apps, Audio, Bluetooth & Wi-Fi", "blurple");
            return;
          case "sys-playnite":
            sfx.select();
            void ipc.launchOrFocusPlaynite().then((msg) => {
              if (msg) {
                this.pushToast("Playnite", msg, "green");
              } else {
                this.pushToast("Playnite", "Check %LOCALAPPDATA%\\Playnite installation", "rose");
              }
            });
            return;
          case "sys-bt-radio": {
            const next = actionEl.getAttribute("data-cc-bt-next") === "true";
            sfx.select();
            void ipc.setBluetoothEnabled(next).then(() => {
              this.pushToast("Bluetooth Radio", next ? "Turned On" : "Turned Off", "blurple");
              window.setTimeout(() => this.refreshSystemSnapshot(), 600);
            });
            return;
          }
          case "sys-bt-disc-pad":
            sfx.select();
            void ipc.disconnectController().then((count) => {
              this.pushToast(
                "Controller Bluetooth",
                count && count > 0 ? `Disconnected ${count} controller(s)` : "No active BT controller found",
                count && count > 0 ? "rose" : "blurple"
              );
              window.setTimeout(() => this.refreshSystemSnapshot(), 500);
            });
            return;
          case "sys-wifi-toggle": {
            const next = actionEl.getAttribute("data-cc-wifi-next") === "true";
            sfx.select();
            void ipc.setWifiEnabled(next).then(() => {
              this.pushToast("Wi-Fi Adapter", next ? "Turned On" : "Turned Off", "blurple");
              window.setTimeout(() => this.refreshSystemSnapshot(), 800);
            });
            return;
          }
          case "sys-disp-hdr": {
            const next = actionEl.getAttribute("data-cc-hdr-next") === "true";
            sfx.select();
            void sysIpc.setDisplayHdr?.(next)?.then(() => {
              this.pushToast("HDR Display", next ? "Enabled" : "Disabled", next ? "green" : "blurple");
              window.setTimeout(() => this.refreshSystemSnapshot(), 500);
            });
            return;
          }
          case "set-toggle-autostart": {
            const next = actionEl.getAttribute("data-cc-autostart-next") === "true";
            sfx.select();
            void ipc.setAutostartEnabled(next).then((enabled) => {
              if (this.systemSnap && typeof enabled === "boolean") {
                this.systemSnap = { ...this.systemSnap, autostartEnabled: enabled };
                this.render(this.lastSnapshot);
              }
              this.pushToast(
                "Windows Boot Startup",
                enabled ? "Enabled (Task Scheduler)" : "Disabled",
                enabled ? "green" : "rose"
              );
              this.refreshSystemSnapshot();
            });
            return;
          }
          case "opacity-down":
            sfx.nav();
            this.setBgOpacity(this.bgOpacity - 0.1);
            return;
          case "opacity-up":
            sfx.nav();
            this.setBgOpacity(this.bgOpacity + 0.1);
            return;
          case "set-trim-ram":
            sfx.select();
            void ipc.trimRamNow().then((mb) => {
              if (typeof mb === "number") {
                this.pushToast("Memory Trimmed", `Current working set: ${mb} MB`, "green");
              }
              this.refreshSystemSnapshot();
            });
            return;
          case "set-toggle-ramsaver":
            this.ramSaver = !this.ramSaver;
            safeStorageSet("couchcord.ram_saver.v1", String(this.ramSaver));
            sfx.select();
            void ipc.setRamSettings(this.ramSaver, this.ecoSuspendMinutes);
            this.pushToast("Auto RAM Saver", this.ramSaver ? "Enabled" : "Disabled", "blurple");
            this.render(this.lastSnapshot);
            return;
          case "set-cycle-ecosuspend": {
            const cycle = [0, 2, 3, 5];
            const nextIdx = (cycle.indexOf(this.ecoSuspendMinutes) + 1) % cycle.length;
            this.ecoSuspendMinutes = cycle[nextIdx];
            safeStorageSet("couchcord.eco_minutes.v1", String(this.ecoSuspendMinutes));
            sfx.select();
            void ipc.setRamSettings(this.ramSaver, this.ecoSuspendMinutes);
            this.pushToast(
              "Idle Eco-Suspend",
              this.ecoSuspendMinutes === 0 ? "Disabled" : `Sleep renderer after ${this.ecoSuspendMinutes} min`,
              "blurple"
            );
            this.render(this.lastSnapshot);
            return;
          }
          case "set-resync-ds4":
            sfx.select();
            void ipc.resyncDs4windows().then((ok) => {
              this.pushToast(
                "DS4Windows Sync",
                ok ? "CouchCord profile and Auto Profiles synced" : "DS4Windows folder not found",
                ok ? "green" : "rose"
              );
              this.refreshSystemSnapshot();
            });
            return;
          case "set-toggle-auto-osk":
            this.autoOsk = !this.autoOsk;
            sfx.select();
            void ipc.setAutoOskEnabled(this.autoOsk);
            this.pushToast("Auto Controller Keyboard", this.autoOsk ? "Enabled" : "Disabled", "blurple");
            this.render(this.lastSnapshot);
            return;
          case "set-audio-hijack-guard":
            this.audioHijackGuard = !this.audioHijackGuard;
            sfx.select();
            if (this.systemSnap) {
              this.systemSnap = { ...this.systemSnap, audioHijackGuard: this.audioHijackGuard };
            }
            void sysIpc.setAudioHijackGuard?.(this.audioHijackGuard);
            this.pushToast(
              "Controller Audio Hijack Guard",
              this.audioHijackGuard ? "Enabled" : "Disabled",
              this.audioHijackGuard ? "green" : "blurple"
            );
            this.render(this.lastSnapshot);
            return;
          case "set-toggle-pip-perf":
            this.pipPerfOverlay = !this.pipPerfOverlay;
            sfx.select();
            void ipc.setPipPerfOverlay(this.pipPerfOverlay);
            this.emitAudioPrefsSync();
            this.pushToast(
              "Voice PiP Perf Strip",
              this.pipPerfOverlay ? "Enabled" : "Disabled",
              this.pipPerfOverlay ? "green" : "blurple"
            );
            this.render(this.lastSnapshot);
            return;
          case "set-toggle-voice-ducking":
            this.voiceDucking = !this.voiceDucking;
            sfx.select();
            void ipc.setVoiceDuckingEnabled(this.voiceDucking);
            this.emitAudioPrefsSync();
            this.pushToast(
              "Smart Voice Auto-Ducking",
              this.voiceDucking ? "Enabled (-28%)" : "Disabled",
              this.voiceDucking ? "green" : "blurple"
            );
            this.render(this.lastSnapshot);
            return;
          case "check-for-updates":
            sfx.select();
            if (this.availableUpdate) {
              this.updatePromptRequested = true;
              this.updatePromptDismissed = false;
              this.openUpdatePrompt();
            } else {
              void this.checkForUpdates(true);
            }
            return;
          case "toggle-update-prompts":
            sfx.select();
            this.toggleUpdatePrompts();
            return;
          case "open-guide":
            this.openGuideModal(0);
            return;
          case "open-gyro-calibration":
            this.openGuideModal(3);
            return;
          case "set-toggle-shell-mode": {
            const nextShell = !this.couchShellMode;
            this.couchShellMode = nextShell;
            sfx.select();
            void ipc.setCouchShellMode(nextShell).then((saved) => {
              if (typeof saved === "boolean") {
                this.couchShellMode = saved;
              }
              this.pushToast(
                "Couch Shell Mode",
                this.couchShellMode ? "Fullscreen console boot enabled" : "Standard tray startup enabled",
                this.couchShellMode ? "green" : "blurple"
              );
              this.render(this.lastSnapshot);
            });
            this.render(this.lastSnapshot);
            return;
          }
          case "exit-to-desktop":
            sfx.select();
            this.pushToast("Windows Desktop", "CouchCord minimized to tray in background", "blurple");
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.exitToDesktop();
            }
            return;
          case "safe-zone-down":
            sfx.nav();
            this.setDisplayCalibration(this.tvSafeZonePct - 0.5, this.uiScalePct);
            return;
          case "safe-zone-up":
            sfx.nav();
            this.setDisplayCalibration(this.tvSafeZonePct + 0.5, this.uiScalePct);
            return;
          case "oobe-audio-chime":
            sfx.joinVoice();
            this.pushToast("Audio Chime", `Testing ${this.getPreferredAudioOutputName()}`, "green");
            return;
          case "oobe-gyro-calibrate":
            if (this.gyroCalibrating) return;
            sfx.select();
            this.gyroCalibrating = true;
            this.gyroStatusMsg = "Sampling stationary IMU for 300ms... Keep controller still.";
            this.render(this.lastSnapshot);
            void ipc.calibrateGyroZero().then((cfg) => {
              this.gyroCalibrating = false;
              if (cfg) {
                this.gyroBias = { x: cfg.biasX, y: cfg.biasY, z: cfg.biasZ };
                this.gyroStatusMsg = `Calibrated! Bias locked at (${cfg.biasX}, ${cfg.biasY}, ${cfg.biasZ}).`;
                this.pushToast("Gyro Calibrated", "Zero-drift baseline saved", "green");
              } else {
                this.gyroStatusMsg = ipc.getLastError() || "No gyroscope active; Right-Stick Air Mouse ready.";
                this.pushToast("Gyro Calibration", this.gyroStatusMsg, "rose");
              }
              this.render(this.lastSnapshot);
            });
            return;
          case "oobe-gyro-sens-down":
            sfx.nav();
            this.adjustGyroSettings(this.gyroSensitivity - 0.2, this.gyroInvertY);
            return;
          case "oobe-gyro-sens-up":
            sfx.nav();
            this.adjustGyroSettings(this.gyroSensitivity + 0.2, this.gyroInvertY);
            return;
          case "oobe-gyro-invert":
            sfx.select();
            this.adjustGyroSettings(this.gyroSensitivity, !this.gyroInvertY);
            return;
          case "open-discord-settings":
            sfx.tab();
            this.bridge.openDiscordSettings();
            if (this.onRequestClassicUi) {
              this.onRequestClassicUi(true);
            } else {
              void ipc.toggleClassicUi(true);
            }
            return;
          case "sp-launch":
            sfx.select();
            this.pushToast("Spotify Player", "Starting lazy Spotify player...", "green");
            void ipc.spotifyLaunch().then((sp) => {
              if (sp) {
                this.setSpotifySnapshot(sp);
              } else {
                const err = ipc.getLastError();
                this.pushToast("Spotify Launch Failed", err || "Could not start Spotify WebView", "rose");
              }
              this.refreshSystemSnapshot();
            });
            return;
          case "sp-unload":
            sfx.nav();
            void ipc.spotifyUnload().then(() => {
              this.setSpotifySnapshot({
                active: false,
                authenticated: false,
                needsLogin: false,
                classicUi: false,
                isPlaying: false,
                shuffle: false,
                repeatMode: "off",
                volume: 100,
                trackTitle: "",
                artistName: "",
                albumName: "",
                coverUrl: null,
                elapsedText: "0:00",
                durationText: "0:00",
                progressPct: 0,
                collections: [],
                tracks: [],
                activeView: "playlists",
                searchQuery: ""
              });
              this.pushToast("Spotify Unloaded", "Reclaimed Spotify WebView RAM", "blurple");
              this.refreshSystemSnapshot();
            });
            return;
          case "sp-open-login":
            sfx.tab();
            void ipc.spotifyOpenLogin().then((sp) => {
              if (sp) {
                this.setSpotifySnapshot(sp);
              } else {
                const err = ipc.getLastError();
                this.pushToast("Spotify Sign-In Error", err || "Could not open Spotify sign-in", "rose");
              }
            });
            return;
          case "sp-open-classic":
            sfx.tab();
            void ipc.spotifySetClassic(true).then((sp) => {
              if (sp) {
                this.setSpotifySnapshot(sp);
              } else {
                const err = ipc.getLastError();
                this.pushToast("Spotify Window Error", err || "Could not open Spotify window", "rose");
              }
            });
            return;
          case "sp-vol-down":
            sfx.nav();
            this.adjustSpotifyVolume(-10);
            return;
          case "sp-vol-up":
            sfx.nav();
            this.adjustSpotifyVolume(10);
            return;
          case "sp-view-prev":
            this.switchMusicView(-1);
            return;
          case "sp-view-next":
            this.switchMusicView(1);
            return;
          case "sp-search-osk":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "Search Spotify Songs, Artists, Playlists",
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("sp-search-osk"),
              onSubmitText: (query) => {
                this.recordSpotifySearch(query);
                void ipc.spotifyControl("search", query);
                this.pushToast("Searching Spotify", query, "green");
              }
            });
            return;
          case "set-sp-toast":
            this.spotifyNowPlayingToast = !this.spotifyNowPlayingToast;
            sfx.select();
            void ipc.setSpotifySettings(this.spotifyNowPlayingToast, this.spotifyAutoUnloadMinutes);
            this.pushToast(
              "Top-Right Song Toast",
              this.spotifyNowPlayingToast ? "Enabled" : "Disabled",
              "blurple"
            );
            this.render(this.lastSnapshot);
            return;
          case "set-sp-autounload": {
            const cycle = [0, 5, 10, 20];
            const idx = cycle.indexOf(this.spotifyAutoUnloadMinutes);
            this.spotifyAutoUnloadMinutes = cycle[(idx + 1) % cycle.length];
            sfx.select();
            void ipc.setSpotifySettings(this.spotifyNowPlayingToast, this.spotifyAutoUnloadMinutes);
            this.render(this.lastSnapshot);
            return;
          }
          case "studio-install-drivers": {
            if (this.driverInstallBusy) return;
            this.driverInstallBusy = true;
            sfx.select();
            this.render(this.lastSnapshot);
            void ipc.installVirtualDrivers("both").then((msg) => {
              this.driverInstallBusy = false;
              if (msg) {
                this.pushToast("Virtual Drivers Installed", msg, "green");
              } else {
                this.pushToast("Driver Install Failed", ipc.getLastError() || "winget install failed", "rose");
              }
              this.loadControllerStudioData();
            });
            return;
          }
          case "studio-reset-stick":
            sfx.select();
            this.mutateActiveProfile((p) => {
              const d = {
                innerDeadzone: 0.08,
                outerCap: 1,
                antiDeadzone: 0,
                axialSnap: 0,
                curve: "linear",
                sensitivity: 1,
                invertY: false
              };
              if (this.studioStickSide === "left") p.leftStick = d;
              else p.rightStick = d;
            }, `Reset ${this.studioStickSide} stick curve`);
            return;
          case "studio-prof-new":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "New Controller Profile Name",
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("studio-prof-new"),
              onSubmitText: (name) => {
                const clean = name.trim();
                if (!clean || !this.controllerStore) return;
                const base = this.getActiveStudioProfile();
                if (!base) return;
                const nextStore = structuredClone(this.controllerStore);
                const copy = structuredClone(base);
                copy.id = `prof-${Date.now()}`;
                copy.name = clean;
                nextStore.profiles.push(copy);
                nextStore.activeProfileId = copy.id;
                this.commitControllerStore(nextStore, `Created profile "${clean}"`);
              }
            });
            return;
          case "studio-prof-dup": {
            if (!this.controllerStore) return;
            const base = this.getActiveStudioProfile();
            if (!base) return;
            const nextStore = structuredClone(this.controllerStore);
            const copy = structuredClone(base);
            copy.id = `prof-${Date.now()}`;
            copy.name = `${base.name} Copy`;
            nextStore.profiles.push(copy);
            nextStore.activeProfileId = copy.id;
            sfx.select();
            this.commitControllerStore(nextStore, `Duplicated "${base.name}"`);
            return;
          }
          case "studio-prof-set-desktop": {
            if (!this.controllerStore) return;
            const nextStore = structuredClone(this.controllerStore);
            nextStore.desktopProfileId = nextStore.activeProfileId;
            sfx.select();
            this.commitControllerStore(nextStore, "Updated Desktop Default profile");
            return;
          }
          case "studio-prof-del": {
            if (!this.controllerStore || this.controllerStore.profiles.length <= 1) return;
            const nextStore = structuredClone(this.controllerStore);
            const delId = nextStore.activeProfileId;
            nextStore.profiles = nextStore.profiles.filter((p) => p.id !== delId);
            nextStore.activeProfileId = nextStore.profiles[0].id;
            if (nextStore.desktopProfileId === delId) {
              nextStore.desktopProfileId = nextStore.profiles[0].id;
            }
            sfx.select();
            this.commitControllerStore(nextStore, "Profile deleted");
            return;
          }
          case "studio-macro-add":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "New Macro Name (e.g. Quick Loot)",
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("studio-macro-add"),
              onSubmitText: (name) => {
                const clean = name.trim();
                if (!clean) return;
                const id = `macro-${Date.now()}`;
                this.studioMacroEditId = id;
                this.mutateActiveProfile((p) => {
                  p.macros.push({
                    id,
                    name: clean,
                    mode: "on_press",
                    steps: [{ action: "key_tap", value: "Space", delayMs: 40 }]
                  });
                }, `Added macro "${clean}"`);
              }
            });
            return;
          case "studio-cycle-tp-mode": {
            const order = ["touch_mouse", "zone_buttons", "passthrough"];
            sfx.select();
            this.mutateActiveProfile((p) => {
              p.touchpad.mode = order[(order.indexOf(p.touchpad.mode) + 1) % order.length];
            });
            return;
          }
          case "studio-cycle-gyro-trigger": {
            const order = ["air_mouse_only", "always_on", "hold_l2", "hold_r1"];
            sfx.select();
            this.mutateActiveProfile((p) => {
              p.gyro.trigger = order[(order.indexOf(p.gyro.trigger) + 1) % order.length];
            });
            return;
          }
          case "studio-toggle-gyro-target":
            sfx.select();
            this.mutateActiveProfile((p) => {
              p.gyro.outputTarget = p.gyro.outputTarget === "mouse" ? "right_stick" : "mouse";
            });
            return;
          case "studio-test-rumble": {
            const prof = this.getActiveStudioProfile();
            const left = Math.min(255, Math.round(200 * (prof?.rumbleLeftPct ?? 100) / 100));
            const right = Math.min(255, Math.round(200 * (prof?.rumbleRightPct ?? 100) / 100));
            this.rumbleTestActive = true;
            sfx.select();
            this.render(this.lastSnapshot);
            void ipc.testControllerRumble(left, right);
            window.setTimeout(() => {
              this.rumbleTestActive = false;
              if (this.visible && this.isControllerStudioActive()) {
                this.render(this.lastSnapshot);
              }
            }, 420);
            return;
          }
          case "studio-auto-add-osk":
            sfx.select();
            this.osk.open(null, {
              targetLabel: "Process Executable Name (e.g. Helldivers2.exe)",
              onFocusReset: (key) => this.onFocusRestore?.(key ?? "osk-start"),
              onClose: () => this.onFocusRestore?.("studio-auto-add-osk"),
              onSubmitText: (exeRaw) => {
                const exe = exeRaw.trim();
                if (!exe || !this.controllerStore) return;
                const nextStore = structuredClone(this.controllerStore);
                nextStore.autoRules.push({
                  id: `rule-${Date.now()}`,
                  matchExe: exe.toLowerCase().endsWith(".exe") ? exe : `${exe}.exe`,
                  title: exe.replace(/\.exe$/i, ""),
                  profileId: nextStore.activeProfileId,
                  enabled: true
                });
                this.commitControllerStore(nextStore, `Added auto-profile rule for ${exe}`);
              }
            });
            return;
          case "open-ds4-import":
            this.openDs4ImportModal();
            return;
          case "close-ds4-import":
            sfx.nav();
            this.closeDs4ImportModal();
            return;
          case "confirm-ds4-import": {
            if (this.ds4Importing || this.ds4SelectedPaths.size === 0) return;
            this.ds4Importing = true;
            sfx.select();
            this.render(this.lastSnapshot);
            const selected = Array.from(this.ds4SelectedPaths);
            void ipc.importDs4WindowsProfiles(selected).then((res) => {
              this.ds4Importing = false;
              this.closeDs4ImportModal();
              if (res) {
                this.pushToast(
                  "DS4Windows Import Complete",
                  `Imported ${res.importedProfiles.length} profile(s) & ${res.importedAutoRules.length} auto rule(s)`,
                  "green"
                );
                this.loadControllerStudioData();
              } else {
                this.pushToast("Import Failed", ipc.getLastError() || "Could not import XML profiles", "rose");
              }
            });
            return;
          }
          case "open-uninstall-modal":
            this.openUninstallModal();
            return;
          case "close-uninstall-modal":
            sfx.nav();
            this.closeUninstallModal();
            return;
          case "toggle-uninstall-drivers":
            sfx.select();
            this.uninstallRemoveDrivers = !this.uninstallRemoveDrivers;
            this.render(this.lastSnapshot);
            return;
          case "execute-complete-uninstall": {
            if (this.uninstallBusy) return;
            this.uninstallBusy = true;
            sfx.select();
            this.render(this.lastSnapshot);
            void ipc.executeCompleteUninstall(this.uninstallRemoveDrivers).then((msg) => {
              this.uninstallBusy = false;
              this.uninstallModalOpen = false;
              if (msg) {
                this.pushToast("Uninstalling CouchCord", msg, "rose");
              } else {
                this.pushToast("Uninstall Error", ipc.getLastError() || "Could not launch clean uninstall", "rose");
              }
              this.render(this.lastSnapshot);
            });
            return;
          }
          default:
            break;
        }
      }
      const msgRow = target.closest("[data-cc-msg-row]");
      if (msgRow) {
        const msgId = msgRow.getAttribute("data-cc-msg-id") || "";
        const msg = snap.messages.find((m) => m.id === msgId) || null;
        if (msg) {
          this.openMessageModal(msg);
        } else {
          sfx.select();
          this.openOskWithRestore(msgRow.getAttribute("data-cc-focus-key"));
        }
        return;
      }
      const friendCard = target.closest("[data-cc-call-friend]");
      if (friendCard) {
        const frId = friendCard.getAttribute("data-cc-call-friend") || "";
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openDmModal(fr);
      }
    }
  };
  function escapeHtml(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function escapeAttr(value) {
    return escapeHtml(value).replace(/'/g, "&#39;");
  }

  // src/osk.ts
  var ROWS_LOWER = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l", "'"],
    ["SHIFT", "z", "x", "c", "v", "b", "n", "m", ",", "BKSP"],
    ["SYM", "SPACE", ".", "?", "!", "SEND"]
  ];
  var ROWS_UPPER = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
    ["A", "S", "D", "F", "G", "H", "J", "K", "L", '"'],
    ["SHIFT", "Z", "X", "C", "V", "B", "N", "M", ";", "BKSP"],
    ["SYM", "SPACE", ":", "?", "!", "SEND"]
  ];
  var ROWS_SYMBOLS = [
    ["!", "@", "#", "$", "%", "^", "&", "*", "(", ")"],
    ["-", "_", "=", "+", "[", "]", "{", "}", "\\", "|"],
    ["/", "<", ">", "~", "`", ":", ";", '"', "'", "?"],
    ["\u{1F3AE}", "\u{1F525}", "\u{1F3A7}", "\u{1F44D}", "\u{1F602}", "\u{1F680}", "\u2764\uFE0F", "\u{1F440}", "QUICK", "BKSP"],
    ["ABC", "SPACE", ".", ",", "!", "SEND"]
  ];
  var ROWS_QUICK = [
    ["GG!", "Nice!", "On my way!", "Ready up!"],
    ["One sec", "Brb", "Wait up", "Join VC"],
    ["Run it back", "Good try", "Gotta go", "Check chat"],
    ["\u{1F3AE}", "\u{1F525}", "\u{1F3A7}", "\u{1F44D}", "\u{1F602}", "SYM", "BKSP"],
    ["ABC", "SPACE", "?", "!", "SEND"]
  ];
  var ControllerOsk = class {
    root;
    bridge;
    targetTextbox = null;
    buffer = "";
    layout = "lower";
    openState = false;
    standalone = false;
    onCloseCb = null;
    onFocusReset = null;
    onSubmitTextCb = null;
    customLabel = null;
    closeTimer = null;
    constructor(bridge) {
      this.bridge = bridge;
      this.root = document.createElement("div");
      this.root.id = "couchcord-osk";
      this.root.className = "cc-osk hidden";
      document.body.appendChild(this.root);
    }
    isOpen() {
      return this.openState;
    }
    getScopeElement() {
      return this.root;
    }
    revealRoot() {
      if (this.closeTimer !== null) {
        window.clearTimeout(this.closeTimer);
        this.closeTimer = null;
      }
      this.render();
      this.root.classList.remove("hidden", "is-open");
      window.requestAnimationFrame(() => {
        if (this.openState) {
          this.root.classList.add("is-open");
        }
      });
      this.onFocusReset?.("osk-start");
    }
    open(textbox, opts) {
      this.standalone = false;
      this.targetTextbox = opts?.onSubmitText ? null : textbox || this.bridge.findActiveTextbox();
      this.buffer = opts?.initialText ?? "";
      this.layout = "lower";
      this.openState = true;
      this.onCloseCb = opts?.onClose ?? null;
      this.onFocusReset = opts?.onFocusReset ?? null;
      this.onSubmitTextCb = opts?.onSubmitText ?? null;
      this.customLabel = opts?.targetLabel ?? null;
      this.revealRoot();
    }
    openStandalone(opts) {
      this.standalone = true;
      this.targetTextbox = null;
      this.buffer = "";
      this.layout = "lower";
      this.openState = true;
      this.onCloseCb = opts?.onClose ?? null;
      this.onFocusReset = opts?.onFocusReset ?? null;
      this.onSubmitTextCb = null;
      this.customLabel = null;
      this.revealRoot();
    }
    isStandalone() {
      return this.standalone;
    }
    close() {
      if (!this.openState) return;
      this.openState = false;
      this.standalone = false;
      this.root.classList.remove("is-open");
      if (this.closeTimer !== null) {
        window.clearTimeout(this.closeTimer);
      }
      this.closeTimer = window.setTimeout(() => {
        this.closeTimer = null;
        if (!this.openState) {
          this.root.classList.add("hidden");
          this.root.innerHTML = "";
        }
      }, 120);
      this.onCloseCb?.();
    }
    rerenderPreservingFocus() {
      const prevKey = this.root.querySelector(".cc-focused")?.getAttribute("data-cc-focus-key") ?? "osk-start";
      this.render();
      this.onFocusReset?.(prevKey);
    }
    toggleShift() {
      sfx.nav();
      const wasCaseLayout = this.layout === "lower" || this.layout === "upper";
      this.layout = this.layout === "upper" ? "lower" : "upper";
      if (wasCaseLayout && this.patchCaseInPlace()) {
        return;
      }
      this.rerenderPreservingFocus();
    }
    toggleSymbols() {
      sfx.nav();
      if (this.layout === "symbols") {
        this.layout = "quick";
      } else if (this.layout === "quick") {
        this.layout = "lower";
      } else {
        this.layout = "symbols";
      }
      this.rerenderPreservingFocus();
    }
    toggleQuick() {
      sfx.nav();
      this.layout = this.layout === "quick" ? "lower" : "quick";
      this.rerenderPreservingFocus();
    }
    backspace() {
      if (!this.buffer.length) return;
      sfx.nav();
      const chars = Array.from(this.buffer);
      chars.pop();
      this.buffer = chars.join("");
      this.updatePreview();
    }
    insertSpace() {
      sfx.nav();
      this.buffer += " ";
      this.updatePreview();
    }
    submit(pressEnter = true) {
      const text = this.buffer;
      if (!text.trim()) {
        this.close();
        return;
      }
      sfx.select();
      if (this.standalone) {
        if (this.closeTimer !== null) {
          window.clearTimeout(this.closeTimer);
          this.closeTimer = null;
        }
        this.buffer = "";
        this.openState = false;
        this.standalone = false;
        this.root.classList.remove("is-open");
        this.root.classList.add("hidden");
        this.root.innerHTML = "";
        void ipc.sendExternalText(text, pressEnter);
        return;
      }
      if (this.onSubmitTextCb) {
        const cb = this.onSubmitTextCb;
        this.onSubmitTextCb = null;
        this.customLabel = null;
        this.buffer = "";
        this.close();
        cb(text.trim());
        return;
      }
      this.bridge.sendMessageToTextbox(this.targetTextbox, text.trim(), true);
      this.buffer = "";
      this.close();
    }
    pressKey(token) {
      switch (token) {
        case "SHIFT":
          this.toggleShift();
          break;
        case "SYM":
          this.layout = "symbols";
          sfx.nav();
          this.rerenderPreservingFocus();
          break;
        case "QUICK":
          this.toggleQuick();
          break;
        case "ABC":
          this.layout = "lower";
          sfx.nav();
          this.rerenderPreservingFocus();
          break;
        case "BKSP":
          this.backspace();
          break;
        case "SPACE":
          this.insertSpace();
          break;
        case "SEND":
          this.submit();
          break;
        default:
          sfx.nav();
          if (this.layout === "quick" && token.length > 2 && this.buffer.length > 0 && !this.buffer.endsWith(" ")) {
            this.buffer += " ";
          }
          this.buffer += token;
          if (this.layout === "upper") {
            this.layout = "lower";
            this.updatePreview();
            if (!this.patchCaseInPlace()) {
              this.rerenderPreservingFocus();
            }
          } else {
            this.updatePreview();
          }
          break;
      }
    }
    updatePreview() {
      const previewEl = this.root.querySelector(".cc-osk-preview-text");
      if (previewEl) {
        previewEl.textContent = this.buffer || "Type with Cross (\u2715) \u2022 Send with Options";
        previewEl.classList.toggle("is-placeholder", !this.buffer);
      }
    }
    getRows() {
      if (this.layout === "upper") return ROWS_UPPER;
      if (this.layout === "symbols") return ROWS_SYMBOLS;
      if (this.layout === "quick") return ROWS_QUICK;
      return ROWS_LOWER;
    }
    getKeyLabel(token) {
      if (token === "SHIFT") return this.layout === "upper" ? "\u21E7 CAPS" : "\u21E7 Shift";
      if (token === "SYM") return "#+= Sym";
      if (token === "QUICK") return "\u26A1 Quick";
      if (token === "ABC") return "ABC";
      if (token === "BKSP") return "\u232B Back";
      if (token === "SPACE") return "Space";
      if (token === "SEND") return "Send \u21B5";
      return token;
    }
    patchCaseInPlace() {
      const rows = this.getRows();
      const buttons = this.root.querySelectorAll(".cc-osk-key[data-cc-row][data-cc-col]");
      if (buttons.length === 0) return false;
      let matched = 0;
      buttons.forEach((btn) => {
        const r = Number(btn.getAttribute("data-cc-row"));
        const c = Number(btn.getAttribute("data-cc-col"));
        const token = rows[r]?.[c];
        if (typeof token !== "string") return;
        matched += 1;
        btn.setAttribute("data-cc-osk-key", token);
        btn.textContent = this.getKeyLabel(token);
      });
      return matched > 0;
    }
    render() {
      const targetLabel = this.standalone ? "Typing into Active App / Game" : this.customLabel || this.targetTextbox?.getAttribute("aria-label") || `Message #${this.bridge.snapshot.activeChannelName}`;
      const rowsHtml = this.getRows().map((row, rIdx) => {
        const keysHtml = row.map((token, kIdx) => {
          const isWide = token === "SPACE" || this.layout === "quick" && token.length > 3 && !["QUICK", "BKSP", "SEND"].includes(token);
          const isAction = ["SHIFT", "SYM", "QUICK", "ABC", "BKSP", "SEND"].includes(token);
          const isSend = token === "SEND";
          const label = this.getKeyLabel(token);
          const classes = [
            "cc-osk-key",
            isWide ? "is-space" : "",
            isAction ? "is-action" : "",
            isSend ? "is-send" : ""
          ].filter(Boolean).join(" ");
          const focusKey = rIdx === 1 && kIdx === 0 ? "osk-start" : `osk-r${rIdx}-c${kIdx}`;
          return `<button type="button" class="${classes}" data-cc-focusable="true" data-cc-focus-key="${focusKey}" data-cc-osk-key="${escapeAttr2(token)}" data-cc-row="${rIdx}" data-cc-col="${kIdx}">${escapeHtml2(label)}</button>`;
        }).join("");
        return `<div class="cc-osk-row">${keysHtml}</div>`;
      }).join("");
      this.root.innerHTML = `
      <div class="cc-osk-panel" role="dialog" aria-label="Controller On-Screen Keyboard">
        <div class="cc-osk-header">
          <div class="cc-osk-target">${escapeHtml2(targetLabel)}</div>
          <div class="cc-osk-preview">
            <span class="cc-osk-preview-text ${this.buffer ? "" : "is-placeholder"}">${escapeHtml2(
        this.buffer || "Type with Cross (\u2715) \u2022 Send with Options"
      )}</span>
          </div>
          ${this.standalone ? '<button type="button" class="cc-osk-close" data-cc-focusable="true" data-cc-focus-key="osk-type" data-cc-osk-type="true">Type Text</button>' : ""}
          <button type="button" class="cc-osk-close" data-cc-focusable="true" data-cc-focus-key="osk-close" data-cc-osk-close="true">Close (\u25CB)</button>
        </div>
        <div class="cc-osk-grid">${rowsHtml}</div>
        <div class="cc-osk-hints">
          <span><b class="cc-glyph cc-cross">\u2715</b> Type</span>
          <span><b class="cc-glyph cc-square">\u25A1</b> Backspace</span>
          <span><b class="cc-glyph cc-triangle">\u25B3</b> Space</span>
          <span><b class="cc-bumper">L2</b> Shift</span>
          <span><b class="cc-bumper">R2</b> Sym / Quick</span>
          <span><b class="cc-bumper">OPTIONS</b> Send</span>
          <span><b class="cc-glyph cc-circle">\u25CB</b> Close</span>
        </div>
      </div>
    `;
      this.root.querySelectorAll("[data-cc-osk-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const token = btn.getAttribute("data-cc-osk-key") || "";
          this.pressKey(token);
        });
      });
      this.root.querySelector("[data-cc-osk-type]")?.addEventListener("click", () => {
        this.submit(false);
      });
      this.root.querySelector("[data-cc-osk-close]")?.addEventListener("click", () => {
        this.close();
      });
    }
  };
  function escapeHtml2(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function escapeAttr2(value) {
    return escapeHtml2(value).replace(/'/g, "&#39;");
  }

  // src/pip.ts
  var MIC_OFF_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
  var DEAF_SVG = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>';
  var CompactVoicePip = class {
    root;
    listEl;
    perfEl;
    lastStructSig = "";
    rowEls = /* @__PURE__ */ new Map();
    perfOverlayEnabled = false;
    lastPerf = null;
    constructor() {
      this.root = document.createElement("div");
      this.root.id = "couchcord-pip";
      this.root.className = "cc-pip hidden";
      this.listEl = document.createElement("div");
      this.listEl.className = "cc-pip-list";
      this.perfEl = document.createElement("div");
      this.perfEl.className = "cc-pip-perf hidden";
      this.root.appendChild(this.listEl);
      this.root.appendChild(this.perfEl);
      document.body.appendChild(this.root);
    }
    setPerfOverlayEnabled(enabled) {
      this.perfOverlayEnabled = Boolean(enabled);
      this.syncPerfFooter();
    }
    setTelemetry(perf) {
      this.lastPerf = perf;
      this.syncPerfFooter();
    }
    syncPerfFooter() {
      if (!this.perfOverlayEnabled || !this.lastPerf || this.root.classList.contains("hidden")) {
        this.perfEl.classList.add("hidden");
        return;
      }
      const perf = this.lastPerf;
      const parts = [`CPU ${Math.round(perf.cpuPercent)}%`];
      if (typeof perf.gpuPercent === "number") {
        const tempSuffix = typeof perf.gpuTempC === "number" ? ` ${Math.round(perf.gpuTempC)}\xB0C` : "";
        parts.push(`GPU ${Math.round(perf.gpuPercent)}%${tempSuffix}`);
      } else if (typeof perf.gpuTempC === "number") {
        parts.push(`GPU ${Math.round(perf.gpuTempC)}\xB0C`);
      }
      parts.push(`RAM ${Math.round(perf.ramPercent)}%`);
      if (typeof perf.batteryPercent === "number") {
        parts.push(`\u{1F50B}${Math.round(perf.batteryPercent)}%`);
      }
      this.perfEl.textContent = parts.join(" \u2022 ");
      this.perfEl.classList.remove("hidden");
    }
    render(visible, snap) {
      if (!visible || !snap.inVoice) {
        if (!this.root.classList.contains("hidden")) {
          this.root.classList.add("hidden");
        }
        this.perfEl.classList.add("hidden");
        if (this.lastStructSig !== "") {
          this.lastStructSig = "";
          this.rowEls.clear();
          this.listEl.innerHTML = "";
        }
        return;
      }
      if (this.root.classList.contains("hidden")) {
        this.root.classList.remove("hidden");
      }
      const stable = [...snap.participants].sort((a, b) => a.id.localeCompare(b.id)).slice(0, 5);
      const structSig = stable.map(
        (m) => `${m.id}|${m.name}|${m.avatarUrl || ""}|${m.deafened ? 1 : 0}|${m.muted || m.localMuted ? 1 : 0}`
      ).join(";;");
      if (structSig !== this.lastStructSig) {
        this.lastStructSig = structSig;
        this.rowEls.clear();
        this.listEl.innerHTML = stable.map((member) => {
          const avatarHtml = member.avatarUrl ? `<img src="${escapeAttr3(member.avatarUrl)}" alt="" class="cc-pip-avatar-img" />` : `<span>${escapeHtml3(member.initials)}</span>`;
          return `
            <div class="cc-pip-row ${member.isSpeaking ? "is-speaking" : "is-silent"}" data-cc-pip-id="${escapeAttr3(member.id)}">
              <div class="cc-pip-avatar-wrap">
                <div class="cc-pip-avatar" style="background:${escapeAttr3(member.color)}">
                  ${avatarHtml}
                </div>
              </div>
              <span class="cc-pip-name">${escapeHtml3(member.name)}</span>
              ${member.deafened ? `<span class="cc-pip-status-icon">${DEAF_SVG}</span>` : member.muted || member.localMuted ? `<span class="cc-pip-status-icon">${MIC_OFF_SVG}</span>` : ""}
            </div>
          `;
        }).join("");
        this.listEl.querySelectorAll("[data-cc-pip-id]").forEach((el) => {
          const id = el.getAttribute("data-cc-pip-id");
          if (id) this.rowEls.set(id, el);
        });
      }
      for (const member of stable) {
        const row = this.rowEls.get(member.id);
        if (!row) continue;
        const speaking = Boolean(member.isSpeaking);
        row.classList.toggle("is-speaking", speaking);
        row.classList.toggle("is-silent", !speaking);
        row.style.order = speaking ? "0" : "1";
      }
      this.syncPerfFooter();
    }
  };
  function escapeHtml3(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function escapeAttr3(value) {
    return escapeHtml3(value).replace(/'/g, "&#39;");
  }

  // src/web_runtime.ts
  var SETTINGS_KEY = "couchcord.web.settings.v1";
  function readPersistedSettings() {
    const defaults = {
      ramSaver: true,
      ecoSuspendMinutes: 3,
      bgOpacity: 0.58,
      autoOsk: true,
      spotifyNowPlayingToast: true,
      spotifyAutoUnloadMinutes: 10,
      preferredAudioOutputId: "out-hdmi",
      preferredAudioInputId: "in-headset",
      audioHijackGuard: true,
      onboardingCompleted: true,
      pipPerfOverlay: false,
      voiceDucking: false,
      disableUpdatePrompts: false,
      couchShellMode: false,
      tvSafeZonePct: 0,
      uiScalePct: 100,
      gyroSensitivity: 1,
      gyroInvertY: false,
      gyroBiasX: 0,
      gyroBiasY: 0,
      gyroBiasZ: 0
    };
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  }
  function savePersistedSettings(settings) {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
    }
  }
  function makeCoverDataUrl(title, c1, c2) {
    const safe = title.replace(/[<>&"']/g, "");
    const initials = safe.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="300" height="400" rx="20" fill="url(#g)"/><circle cx="240" cy="64" r="70" fill="rgba(255,255,255,0.08)"/><text x="26" y="210" fill="rgba(255,255,255,0.92)" font-family="Segoe UI,system-ui,sans-serif" font-size="64" font-weight="900">${initials}</text><text x="26" y="346" fill="#ffffff" font-family="Segoe UI,system-ui,sans-serif" font-size="22" font-weight="800">${safe}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  function initWebRuntime() {
    if (window.__TAURI_INTERNALS__ || window.__TAURI__) return;
    window.__COUCHCORD_WEB_MOCK__ = true;
    let settings = readPersistedSettings();
    let hudState = {
      mode: "HUD_ACTIVE",
      inVoice: false,
      classicUi: false,
      isMaximized: true,
      paintGeneration: 1
    };
    let controllerStreamActive = false;
    let controllerStreamTimer = null;
    let simGyroBiasX = settings.gyroBiasX ?? 0;
    let simGyroBiasY = settings.gyroBiasY ?? 0;
    let simGyroBiasZ = settings.gyroBiasZ ?? 0;
    let simRumbleUntil = 0;
    let simRumbleLeft = 0;
    let simRumbleRight = 0;
    const evalCurve = (x, kind) => {
      const t = Math.max(0, Math.min(1, x));
      if (kind === "enhanced_precision") {
        return t < 0.35 ? t * 0.52 : 0.182 + ((t - 0.35) / 0.65) ** 1.35 * 0.818;
      }
      if (kind === "quadratic") return t * t;
      if (kind === "cubic") return t * t * t;
      if (kind === "ease_out") return 1 - (1 - t) * (1 - t);
      return t;
    };
    const shapeStickPair = (lx, ly, st) => {
      const mag = Math.hypot(lx, ly);
      if (mag <= st.innerDeadzone || mag < 1e-4) return [0, 0];
      const outer = Math.max(st.innerDeadzone + 0.05, st.outerCap);
      const norm = Math.min(1, (mag - st.innerDeadzone) / (outer - st.innerDeadzone));
      let curved = evalCurve(norm, st.curve);
      if (st.antiDeadzone > 0) {
        curved = st.antiDeadzone + curved * (1 - st.antiDeadzone);
      }
      const outMag = Math.max(0, Math.min(1, curved * st.sensitivity));
      const scale = outMag / mag;
      const sx = Math.max(-1, Math.min(1, lx * scale));
      const sy = Math.max(-1, Math.min(1, (st.invertY ? -ly : ly) * scale));
      return [sx, sy];
    };
    const makeDefaultProfiles = () => [
      {
        id: "default-native",
        name: "Native Passthrough (Default)",
        outputMode: "passthrough",
        hidePhysicalPad: false,
        leftStick: { innerDeadzone: 0.08, outerCap: 1, antiDeadzone: 0, axialSnap: 0, curve: "linear", sensitivity: 1, invertY: false },
        rightStick: { innerDeadzone: 0.08, outerCap: 1, antiDeadzone: 0, axialSnap: 0, curve: "linear", sensitivity: 1, invertY: false },
        l2: { deadzone: 0.03, maxCap: 1, hairTrigger: false, sensitivity: 1 },
        r2: { deadzone: 0.03, maxCap: 1, hairTrigger: false, sensitivity: 1 },
        mappings: [],
        macros: [
          {
            id: "macro-push-clip",
            name: "Save Instant Replay (Alt+F10)",
            mode: "on_press",
            steps: [{ action: "key_tap", value: "F10", delayMs: 40 }]
          }
        ],
        touchpad: { mode: "touch_mouse", sensitivity: 1.25, tapToClick: true, twoFingerScroll: true, invertScroll: false },
        gyro: { trigger: "air_mouse_only", outputTarget: "mouse", sensitivity: 1, invertY: false },
        lightbar: { r: 99, g: 102, b: 241, batteryIndicator: true, chargingPulse: true, playerLeds: true },
        rumbleLeftPct: 100,
        rumbleRightPct: 100
      },
      {
        id: "preset-x360",
        name: "Xbox 360 Compatibility",
        outputMode: "virtual_x360",
        hidePhysicalPad: true,
        leftStick: { innerDeadzone: 0.08, outerCap: 0.98, antiDeadzone: 0, axialSnap: 0.04, curve: "linear", sensitivity: 1, invertY: false },
        rightStick: { innerDeadzone: 0.07, outerCap: 1, antiDeadzone: 0.05, axialSnap: 0, curve: "enhanced_precision", sensitivity: 1.1, invertY: false },
        l2: { deadzone: 0.04, maxCap: 0.95, hairTrigger: true, sensitivity: 1.15 },
        r2: { deadzone: 0.04, maxCap: 0.95, hairTrigger: true, sensitivity: 1.15 },
        mappings: [
          { source: "share", targetKind: "keyboard_key", targetValue: "F12", macroId: null },
          { source: "touch_right", targetKind: "mouse_button", targetValue: "LEFT", macroId: null }
        ],
        macros: [
          {
            id: "macro-quick-heal",
            name: "Quick Comms Ping",
            mode: "on_press",
            steps: [
              { action: "key_tap", value: "G", delayMs: 30 },
              { action: "wait_ms", value: "80", delayMs: 80 }
            ]
          }
        ],
        touchpad: { mode: "touch_mouse", sensitivity: 1.35, tapToClick: true, twoFingerScroll: true, invertScroll: false },
        gyro: { trigger: "hold_l2", outputTarget: "mouse", sensitivity: 1.2, invertY: false },
        lightbar: { r: 34, g: 197, b: 94, batteryIndicator: true, chargingPulse: true, playerLeds: true },
        rumbleLeftPct: 100,
        rumbleRightPct: 100
      },
      {
        id: "preset-ds4-fps",
        name: "DualSense Precision FPS",
        outputMode: "virtual_ds4",
        hidePhysicalPad: true,
        leftStick: { innerDeadzone: 0.06, outerCap: 0.95, antiDeadzone: 0.04, axialSnap: 0, curve: "ease_out", sensitivity: 1.05, invertY: false },
        rightStick: { innerDeadzone: 0.05, outerCap: 1, antiDeadzone: 0.06, axialSnap: 0, curve: "cubic", sensitivity: 1.25, invertY: false },
        l2: { deadzone: 0.02, maxCap: 0.75, hairTrigger: true, sensitivity: 1.3 },
        r2: { deadzone: 0.02, maxCap: 0.75, hairTrigger: true, sensitivity: 1.3 },
        mappings: [],
        macros: [],
        touchpad: { mode: "zone_buttons", sensitivity: 1.2, tapToClick: false, twoFingerScroll: false, invertScroll: false },
        gyro: { trigger: "hold_l2", outputTarget: "mouse", sensitivity: 1.45, invertY: false },
        lightbar: { r: 56, g: 189, b: 248, batteryIndicator: false, chargingPulse: false, playerLeds: true },
        rumbleLeftPct: 70,
        rumbleRightPct: 85
      }
    ];
    let controllerStore = {
      activeProfileId: "default-native",
      desktopProfileId: "default-native",
      profiles: makeDefaultProfiles(),
      autoRules: [
        { id: "rule-cp77", matchExe: "Cyberpunk2077.exe", title: "Cyberpunk 2077", profileId: "default-native", enabled: true },
        { id: "rule-er", matchExe: "eldenring.exe", title: "Elden Ring", profileId: "preset-x360", enabled: true }
      ]
    };
    let driverStatus = {
      vigemInstalled: true,
      hidhideInstalled: true,
      hidhideActive: false,
      activeOutputMode: "passthrough",
      virtualTargetConnected: false,
      cloakedDeviceCount: 0,
      vigemVersionNote: "ViGEmBus v1.22 Ready",
      hidhideNote: "HidHide v1.5 Ready"
    };
    const mockDs4Xmls = [
      {
        filePath: "C:\\Users\\CouchGamer\\AppData\\Roaming\\DS4Windows\\Profiles\\Competitive FPS.xml",
        name: "Competitive FPS",
        outputMode: "virtual_x360",
        mappedRules: 3,
        warnings: []
      },
      {
        filePath: "C:\\Users\\CouchGamer\\AppData\\Roaming\\DS4Windows\\Profiles\\PS4 Remote Classic.xml",
        name: "PS4 Remote Classic",
        outputMode: "virtual_ds4",
        mappedRules: 1,
        warnings: ["Lightbar rainbow effect converted to static RGB accent"]
      }
    ];
    const syncDriverPreviewFromStore = () => {
      const active = controllerStore.profiles.find((p) => p.id === controllerStore.activeProfileId) || controllerStore.profiles[0];
      const mode = active?.outputMode ?? "passthrough";
      driverStatus = {
        ...driverStatus,
        activeOutputMode: mode,
        virtualTargetConnected: mode !== "passthrough" && driverStatus.vigemInstalled,
        hidhideActive: mode !== "passthrough" && Boolean(active?.hidePhysicalPad) && driverStatus.hidhideInstalled,
        cloakedDeviceCount: mode !== "passthrough" && Boolean(active?.hidePhysicalPad) && driverStatus.hidhideInstalled ? 1 : 0
      };
    };
    const getSimulatedPad = () => {
      const t = Date.now() / 1e3;
      const active = controllerStore.profiles.find((p) => p.id === controllerStore.activeProfileId) || controllerStore.profiles[0];
      const lx = controllerStreamActive ? Number((Math.sin(t * 1.15) * 0.42).toFixed(3)) : 0;
      const ly = controllerStreamActive ? Number((Math.cos(t * 0.92) * 0.34).toFixed(3)) : 0;
      const rx = controllerStreamActive ? Number((Math.sin(t * 1.7 + 1.1) * 0.56).toFixed(3)) : 0;
      const ry = controllerStreamActive ? Number((Math.cos(t * 1.35 + 0.6) * 0.38).toFixed(3)) : 0;
      const [shapedLx, shapedLy] = shapeStickPair(lx, ly, active.leftStick);
      const [shapedRx, shapedRy] = shapeStickPair(rx, ry, active.rightStick);
      const rumbleLive = Date.now() < simRumbleUntil;
      return {
        connected: true,
        name: "Sony DualSense Wireless Controller (Preview)",
        kind: "DualSense",
        transport: "USB",
        buttons: 0,
        lx,
        ly,
        rx,
        ry,
        shapedLx,
        shapedLy,
        shapedRx,
        shapedRy,
        l2: controllerStreamActive ? Number((Math.max(0, Math.sin(t * 0.8)) * 0.65).toFixed(2)) : 0,
        r2: controllerStreamActive ? Number((Math.max(0, Math.cos(t * 0.8)) * 0.55).toFixed(2)) : 0,
        gyroX: Math.round(Math.sin(t * 1.4) * 18) + (simGyroBiasX - (settings.gyroBiasX ?? 0)),
        gyroY: Math.round(Math.cos(t * 1.1) * 14) + (simGyroBiasY - (settings.gyroBiasY ?? 0)),
        gyroZ: Math.round(Math.sin(t * 0.9) * 10) + (simGyroBiasZ - (settings.gyroBiasZ ?? 0)),
        hasGyro: true,
        touchActive: controllerStreamActive && Math.sin(t * 0.6) > 0.25,
        touchCount: controllerStreamActive && Math.sin(t * 0.6) > 0.25 ? 1 : 0,
        touchX: Number((0.5 + Math.sin(t * 1.3) * 0.32).toFixed(3)),
        touchY: Number((0.5 + Math.cos(t * 1.1) * 0.28).toFixed(3)),
        batteryPercent: 84,
        charging: true,
        airMouseActive: false,
        activeProfileId: active.id,
        activeProfileName: active.name,
        activeOutputMode: active.outputMode,
        autoSwitchedExe: null,
        rumbleLeft: rumbleLive ? simRumbleLeft : 0,
        rumbleRight: rumbleLive ? simRumbleRight : 0
      };
    };
    let activeServerId = "srv-weekend";
    let activeTextChannelId = "tc-general";
    let activeDmId = null;
    let activeFriendsFilter = "recent";
    let connectedVcId = null;
    let connectedDmCallId = null;
    let selfMuted = false;
    let selfDeafened = false;
    let selfSpeaking = false;
    let selfInputVol = 100;
    let selfOutputVol = 100;
    let selfStatus = "online";
    let noiseSuppression = true;
    let isScreenSharing = false;
    let isWatchingStream = false;
    let activeStreamOwner = null;
    let incomingCall = null;
    let outgoingCallName = null;
    const userVolumes = /* @__PURE__ */ new Map();
    const userLocalMuted = /* @__PURE__ */ new Map();
    const pinnedVcIds = /* @__PURE__ */ new Set(["vc-lounge"]);
    const servers = [
      { id: "srv-weekend", name: "Weekend Squad", short: "WS", iconUrl: null, color: "#5865F2", unread: true, active: true, href: "/channels/srv-weekend/tc-general" },
      { id: "srv-raiders", name: "Co-Op Raiders", short: "CR", iconUrl: null, color: "#23A55A", unread: false, active: false, href: "/channels/srv-raiders/tc-raid-chat" },
      { id: "srv-lounge", name: "Indie Lounge", short: "IL", iconUrl: null, color: "#E11D48", unread: false, active: false, href: "/channels/srv-lounge/tc-indie" }
    ];
    const textChannelsByServer = {
      "srv-weekend": [
        { id: "tc-general", guildId: "srv-weekend", name: "general", active: true, unread: false },
        { id: "tc-clips", guildId: "srv-weekend", name: "game-clips", active: false, unread: true },
        { id: "tc-looking", guildId: "srv-weekend", name: "looking-for-group", active: false, unread: false }
      ],
      "srv-raiders": [
        { id: "tc-raid-chat", guildId: "srv-raiders", name: "raid-planning", active: true, unread: false },
        { id: "tc-builds", guildId: "srv-raiders", name: "loadouts", active: false, unread: false }
      ],
      "srv-lounge": [
        { id: "tc-indie", guildId: "srv-lounge", name: "recommendations", active: true, unread: false },
        { id: "tc-soundtrack", guildId: "srv-lounge", name: "soundtracks", active: false, unread: false }
      ]
    };
    const voiceChannels = [
      {
        id: "vc-lounge",
        guildId: "srv-weekend",
        guildName: "Weekend Squad",
        guildShort: "WS",
        guildColor: "#5865F2",
        name: "Living Room VC",
        limit: 8,
        pinned: true,
        joined: false,
        members: [
          { id: "u-alex", name: "Alex", initials: "AL", avatarUrl: null, color: "#23A55A", muted: false, deafened: false, isSpeaking: true, isStreaming: true, isSelf: false, volume: 100 },
          { id: "u-maya", name: "Maya", initials: "MA", avatarUrl: null, color: "#0284C7", muted: false, deafened: false, isSpeaking: false, isStreaming: false, isSelf: false, volume: 100 }
        ]
      },
      {
        id: "vc-ranked",
        guildId: "srv-weekend",
        guildName: "Weekend Squad",
        guildShort: "WS",
        guildColor: "#5865F2",
        name: "Squad Comms",
        limit: 4,
        pinned: false,
        joined: false,
        members: []
      },
      {
        id: "vc-raid",
        guildId: "srv-raiders",
        guildName: "Co-Op Raiders",
        guildShort: "CR",
        guildColor: "#23A55A",
        name: "Boss Attempts",
        limit: 6,
        pinned: false,
        joined: false,
        members: [
          { id: "u-jordan", name: "Jordan", initials: "JO", avatarUrl: null, color: "#D97706", muted: true, deafened: false, isSpeaking: false, isStreaming: false, isSelf: false, volume: 100 }
        ]
      },
      {
        id: "vc-chill",
        guildId: "srv-lounge",
        guildName: "Indie Lounge",
        guildShort: "IL",
        guildColor: "#E11D48",
        name: "Late Night Chill",
        limit: 0,
        pinned: false,
        joined: false,
        members: []
      }
    ];
    const friends = [
      {
        id: "fr-alex",
        name: "Alex",
        initials: "AL",
        avatarUrl: null,
        color: "#23A55A",
        status: "ingame",
        statusText: "Playing Helldivers 2",
        activityGame: "Helldivers 2",
        unread: true,
        href: "/channels/@me/fr-alex",
        isGroup: false,
        memberCount: null,
        groupMembers: [],
        activeCall: false
      },
      {
        id: "fr-maya",
        name: "Maya",
        initials: "MA",
        avatarUrl: null,
        color: "#0284C7",
        status: "online",
        statusText: "Online",
        activityGame: null,
        unread: false,
        href: "/channels/@me/fr-maya",
        isGroup: false,
        memberCount: null,
        groupMembers: [],
        activeCall: true,
        callParticipants: [
          { id: "u-maya", name: "Maya", initials: "MA", avatarUrl: null, color: "#0284C7", muted: false, deafened: false, isSpeaking: true, isSelf: false, volume: 100 }
        ]
      },
      {
        id: "fr-jordan",
        name: "Jordan",
        initials: "JO",
        avatarUrl: null,
        color: "#D97706",
        status: "ingame",
        statusText: "Playing Elden Ring",
        activityGame: "Elden Ring",
        unread: false,
        href: "/channels/@me/fr-jordan",
        isGroup: false,
        memberCount: null,
        groupMembers: []
      },
      {
        id: "fr-couch-trio",
        name: "Couch Trio",
        initials: "CT",
        avatarUrl: null,
        color: "#7C3AED",
        status: "online",
        statusText: "3 Members",
        activityGame: null,
        unread: false,
        href: "/channels/@me/fr-couch-trio",
        isGroup: true,
        memberCount: 3,
        groupMembers: ["Alex", "Maya", "CouchGamer"]
      },
      {
        id: "fr-sam",
        name: "Sam",
        initials: "SA",
        avatarUrl: null,
        color: "#059669",
        status: "idle",
        statusText: "Idle",
        activityGame: null,
        unread: false,
        href: "/channels/@me/fr-sam",
        isGroup: false,
        memberCount: null,
        groupMembers: []
      }
    ];
    let friendsDirectory = [
      { id: "fr-alex", name: "Alex", username: "alex_plays", initials: "AL", avatarUrl: null, color: "#23A55A", status: "ingame", statusText: "Playing Helldivers 2", activityGame: "Helldivers 2", relation: "online" },
      { id: "fr-maya", name: "Maya", username: "maya_gg", initials: "MA", avatarUrl: null, color: "#0284C7", status: "online", statusText: "Online", activityGame: null, relation: "online" },
      { id: "fr-jordan", name: "Jordan", username: "jordan_r", initials: "JO", avatarUrl: null, color: "#D97706", status: "ingame", statusText: "Playing Elden Ring", activityGame: "Elden Ring", relation: "online" },
      { id: "fr-sam", name: "Sam", username: "samurai_99", initials: "SA", avatarUrl: null, color: "#059669", status: "idle", statusText: "Idle", activityGame: null, relation: "all" },
      { id: "fr-taylor", name: "Taylor", username: "taylor_tv", initials: "TA", avatarUrl: null, color: "#E11D48", status: "offline", statusText: "Offline", activityGame: null, relation: "all" },
      { id: "req-riley", name: "Riley", username: "riley_coop", initials: "RI", avatarUrl: null, color: "#5865F2", status: "online", statusText: "Incoming Friend Request", activityGame: null, relation: "pending_in" }
    ];
    const messagesByBucket = {
      "tc-general": [
        { id: "m1", author: "Alex", initials: "AL", avatarUrl: null, color: "#23A55A", time: "8:12 PM", text: "TV calibration looks crisp at 120Hz. Hop into Living Room VC when ready!", reactions: [{ emoji: "\u{1F525}", count: 2, selfReacted: true }] },
        { id: "m2", author: "Maya", initials: "MA", avatarUrl: null, color: "#0284C7", time: "8:14 PM", text: "Grabbing a snack, queuing up Helldivers in 2 mins \u{1F3AE}", replyToAuthor: "Alex", replyToText: "TV calibration looks crisp at 120Hz." }
      ],
      "tc-clips": [
        { id: "m3", author: "Jordan", initials: "JO", avatarUrl: null, color: "#D97706", time: "7:48 PM", text: "That extraction dive with 0.2s left on the clock was unreal!" }
      ],
      "tc-looking": [
        { id: "m4", author: "Alex", initials: "AL", avatarUrl: null, color: "#23A55A", time: "7:10 PM", text: "Need 1 more for difficulty 8 tonight." }
      ],
      "tc-raid-chat": [
        { id: "m5", author: "Jordan", initials: "JO", avatarUrl: null, color: "#D97706", time: "6:55 PM", text: "Meet in Boss Attempts VC before 9 PM." }
      ],
      "tc-builds": [
        { id: "m6", author: "Sam", initials: "SA", avatarUrl: null, color: "#059669", time: "5:30 PM", text: "Running heavy armor + arc thrower tonight." }
      ],
      "tc-indie": [
        { id: "m7", author: "Maya", initials: "MA", avatarUrl: null, color: "#0284C7", time: "4:20 PM", text: "Hades II runs locked at 120fps on the couch rig!" }
      ],
      "tc-soundtrack": [
        { id: "m8", author: "CouchGamer", initials: "CG", avatarUrl: null, color: "#5865F2", time: "3:15 PM", text: "Synthwave playlist in Music tab hits different on the soundbar." }
      ],
      "fr-alex": [
        { id: "dm1", author: "Alex", initials: "AL", avatarUrl: null, color: "#23A55A", time: "8:11 PM", text: "Yo, controller charged up? Ready for a few drops?" }
      ],
      "fr-maya": [
        { id: "dm2", author: "Maya", initials: "MA", avatarUrl: null, color: "#0284C7", time: "8:05 PM", text: "Started a quick DM call while waiting on the squad." }
      ],
      "fr-jordan": [
        { id: "dm3", author: "Jordan", initials: "JO", avatarUrl: null, color: "#D97706", time: "Yesterday", text: "GGs! Let me know when you launch Elden Ring." }
      ],
      "fr-couch-trio": [
        { id: "dm4", author: "Alex", initials: "AL", avatarUrl: null, color: "#23A55A", time: "7:55 PM", text: "Squad group chat is live." }
      ],
      "fr-sam": [
        { id: "dm5", author: "Sam", initials: "SA", avatarUrl: null, color: "#059669", time: "Yesterday", text: "Catch you on tomorrow night!" }
      ]
    };
    const soundboardClips = [
      { id: "sb-horn", name: "Airhorn", emoji: "\u{1F4E3}" },
      { id: "sb-gg", name: "GG Drumroll", emoji: "\u{1F941}" },
      { id: "sb-quack", name: "Quack", emoji: "\u{1F986}" },
      { id: "sb-golf", name: "Golf Clap", emoji: "\u{1F44F}" }
    ];
    const getActiveBucket = () => activeDmId || activeTextChannelId;
    const getVoiceParticipants = () => {
      const selfMember = {
        id: "u-self",
        name: "CouchGamer",
        initials: "CG",
        avatarUrl: null,
        color: "#5865F2",
        muted: selfMuted,
        deafened: selfDeafened,
        isSpeaking: !selfMuted && selfSpeaking,
        isStreaming: isScreenSharing,
        isSelf: true,
        volume: 100
      };
      if (connectedVcId) {
        const vc = voiceChannels.find((c) => c.id === connectedVcId);
        if (!vc) return [];
        return [
          selfMember,
          ...vc.members.map((m) => ({
            ...m,
            volume: userVolumes.get(m.id) ?? m.volume,
            localMuted: userLocalMuted.get(m.id) ?? false
          }))
        ];
      }
      if (connectedDmCallId) {
        const fr = friends.find((f) => f.id === connectedDmCallId);
        if (!fr) return [selfMember];
        const peer = {
          id: `u-${fr.id}`,
          name: fr.name,
          initials: fr.initials,
          avatarUrl: fr.avatarUrl,
          color: fr.color,
          muted: false,
          deafened: false,
          isSpeaking: true,
          isSelf: false,
          volume: userVolumes.get(`u-${fr.id}`) ?? 100,
          localMuted: userLocalMuted.get(`u-${fr.id}`) ?? false
        };
        return [selfMember, peer];
      }
      return [];
    };
    const buildSnapshot = () => {
      const activeServer = servers.find((s) => s.id === activeServerId) || servers[0];
      const textChannels = (textChannelsByServer[activeServer.id] || []).map((c) => ({
        ...c,
        active: !activeDmId && c.id === activeTextChannelId
      }));
      const activeTextCh = textChannels.find((c) => c.id === activeTextChannelId) || textChannels[0];
      const activeDm = activeDmId ? friends.find((f) => f.id === activeDmId) : null;
      const participants = getVoiceParticipants();
      const inVoice = Boolean(connectedVcId || connectedDmCallId);
      const joinedVc = connectedVcId ? voiceChannels.find((c) => c.id === connectedVcId) : null;
      const joinedDm = connectedDmCallId ? friends.find((f) => f.id === connectedDmCallId) : null;
      const mappedVcs = voiceChannels.map((vc) => ({
        ...vc,
        pinned: pinnedVcIds.has(vc.id),
        joined: vc.id === connectedVcId,
        members: vc.id === connectedVcId ? participants : vc.members.map((m) => ({
          ...m,
          volume: userVolumes.get(m.id) ?? m.volume,
          localMuted: userLocalMuted.get(m.id) ?? false
        }))
      }));
      const ongoingDmCalls = friends.filter((f) => f.activeCall && f.id !== connectedDmCallId).map((f) => ({
        friendId: f.id,
        dmId: f.id,
        name: f.name,
        initials: f.initials,
        avatarUrl: f.avatarUrl,
        color: f.color,
        href: f.href,
        isGroup: f.isGroup,
        participants: f.callParticipants || []
      }));
      const activeChannelName = activeDm ? activeDm.name : activeTextCh?.name || "general";
      const activeServerName = activeDm ? "Direct Messages" : activeServer.name;
      return {
        authenticated: true,
        inVoice,
        connectedDmId: connectedDmCallId ?? void 0,
        outgoingCallName,
        isScreenSharing,
        isWatchingStream,
        activeStreamOwner,
        soundboardClips,
        incomingCall,
        ongoingDmCalls,
        voiceChannelName: joinedVc ? joinedVc.name : joinedDm ? `${joinedDm.name} Call` : "",
        voiceServerName: joinedVc ? joinedVc.guildName : joinedDm ? "Direct Voice" : "",
        selfName: "CouchGamer",
        selfInitials: "CG",
        selfAvatarUrl: null,
        selfMuted,
        selfDeafened,
        selfSpeaking: inVoice && !selfMuted && selfSpeaking,
        selfInputVolume: selfInputVol,
        selfOutputVolume: selfOutputVol,
        selfStatus,
        noiseSuppression,
        participants,
        voiceChannels: mappedVcs,
        textChannels,
        friends: friends.map((f) => ({ ...f })),
        friendsDirectory: friendsDirectory.map((d) => ({ ...d })),
        activeFriendsFilter,
        servers: servers.map((s) => ({ ...s, active: !activeDmId && s.id === activeServerId })),
        activeChannelName,
        activeServerName,
        messages: [...messagesByBucket[getActiveBucket()] || []]
      };
    };
    let notifyClassicDom = () => {
    };
    const syncVoiceToState = (inVoice) => {
      if (hudState.inVoice !== inVoice) {
        hudState = { ...hudState, inVoice };
        if (!inVoice && hudState.mode === "PIP_VOICE") {
          hudState = { ...hudState, mode: "HIDDEN" };
        }
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
      }
    };
    const discordBackend = {
      getSnapshot: buildSnapshot,
      setActiveFriendsFilter(tab) {
        activeFriendsFilter = tab;
      },
      joinVoiceChannel(channelId, guildId) {
        const target = voiceChannels.find((v) => v.id === channelId || v.name === channelId);
        if (!target) return false;
        connectedDmCallId = null;
        connectedVcId = target.id;
        if (guildId) activeServerId = guildId;
        outgoingCallName = null;
        syncVoiceToState(true);
        notifyClassicDom();
        return true;
      },
      disconnectVoice() {
        connectedVcId = null;
        connectedDmCallId = null;
        isScreenSharing = false;
        isWatchingStream = false;
        activeStreamOwner = null;
        outgoingCallName = null;
        syncVoiceToState(false);
        notifyClassicDom();
        return true;
      },
      selectServer(guildId) {
        const srv = servers.find((s) => s.id === guildId || s.href === guildId);
        if (!srv) return false;
        activeDmId = null;
        activeServerId = srv.id;
        srv.unread = false;
        const firstCh = textChannelsByServer[srv.id]?.[0];
        if (firstCh) activeTextChannelId = firstCh.id;
        notifyClassicDom();
        return true;
      },
      selectTextChannel(channelId, guildId) {
        if (guildId) activeServerId = guildId;
        const list = textChannelsByServer[activeServerId] || [];
        const found = list.find((c) => c.id === channelId || c.name === channelId);
        if (!found) return false;
        activeDmId = null;
        activeTextChannelId = found.id;
        found.unread = false;
        notifyClassicDom();
        return true;
      },
      openDm(friendIdOrHref) {
        const fr = friends.find(
          (f) => f.id === friendIdOrHref || f.href === friendIdOrHref || f.name.toLowerCase() === friendIdOrHref.toLowerCase()
        );
        if (!fr) return false;
        activeDmId = fr.id;
        fr.unread = false;
        notifyClassicDom();
        return true;
      },
      callFriend(friendIdOrHref) {
        const fr = friends.find(
          (f) => f.id === friendIdOrHref || f.href === friendIdOrHref || f.name.toLowerCase() === friendIdOrHref.toLowerCase()
        );
        if (!fr) return false;
        connectedVcId = null;
        connectedDmCallId = fr.id;
        activeDmId = fr.id;
        outgoingCallName = null;
        syncVoiceToState(true);
        notifyClassicDom();
        return true;
      },
      cancelOutgoingCall() {
        outgoingCallName = null;
        return true;
      },
      answerIncomingCall() {
        if (!incomingCall) return false;
        const caller = friends.find((f) => f.name === incomingCall?.callerName) || friends[0];
        incomingCall = null;
        connectedVcId = null;
        connectedDmCallId = caller.id;
        syncVoiceToState(true);
        notifyClassicDom();
        return true;
      },
      declineIncomingCall() {
        incomingCall = null;
        notifyClassicDom();
        return true;
      },
      toggleSelfMute() {
        selfMuted = !selfMuted;
        if (!selfMuted) selfDeafened = false;
        notifyClassicDom();
        return true;
      },
      toggleSelfDeafen() {
        selfDeafened = !selfDeafened;
        if (selfDeafened) selfMuted = true;
        notifyClassicDom();
        return true;
      },
      setUserVolume(userId, percent) {
        const clamped = Math.max(0, Math.min(200, Math.round(percent)));
        userVolumes.set(userId, clamped);
        return clamped;
      },
      toggleUserLocalMute(userId) {
        const next = !(userLocalMuted.get(userId) ?? false);
        userLocalMuted.set(userId, next);
        return true;
      },
      setDiscordOwnVolume(kind, percent) {
        const clamped = Math.max(0, Math.min(200, Math.round(percent)));
        if (kind === "input") selfInputVol = clamped;
        else selfOutputVol = clamped;
        return clamped;
      },
      toggleNoiseSuppression() {
        noiseSuppression = !noiseSuppression;
        return true;
      },
      setSelfPresence(status) {
        selfStatus = status;
        return true;
      },
      togglePinChannel(channelId) {
        if (pinnedVcIds.has(channelId)) pinnedVcIds.delete(channelId);
        else pinnedVcIds.add(channelId);
      },
      sendMessageToTextbox(_textbox, text) {
        const clean = text.trim();
        if (!clean) return false;
        const bucket = getActiveBucket();
        if (!messagesByBucket[bucket]) messagesByBucket[bucket] = [];
        const now = /* @__PURE__ */ new Date();
        const time = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        messagesByBucket[bucket].push({
          id: `msg-${Date.now()}`,
          author: "CouchGamer",
          initials: "CG",
          avatarUrl: null,
          color: "#5865F2",
          time,
          text: clean
        });
        notifyClassicDom();
        return true;
      },
      replyToMessage(msgId, text) {
        const bucket = getActiveBucket();
        const list = messagesByBucket[bucket] || [];
        const orig = list.find((m) => m.id === msgId);
        const now = /* @__PURE__ */ new Date();
        const time = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        list.push({
          id: `msg-${Date.now()}`,
          author: "CouchGamer",
          initials: "CG",
          avatarUrl: null,
          color: "#5865F2",
          time,
          text: text.trim(),
          replyToAuthor: orig?.author ?? null,
          replyToText: orig?.text ?? null
        });
        messagesByBucket[bucket] = list;
        notifyClassicDom();
        return true;
      },
      reactToMessage(msgId, emoji) {
        const bucket = getActiveBucket();
        const list = messagesByBucket[bucket] || [];
        const target = list.find((m) => m.id === msgId);
        if (!target) return false;
        const reactions = [...target.reactions || []];
        const existing = reactions.find((r) => r.emoji === emoji);
        if (existing) {
          if (existing.selfReacted) {
            existing.count -= 1;
            existing.selfReacted = false;
          } else {
            existing.count += 1;
            existing.selfReacted = true;
          }
          target.reactions = reactions.filter((r) => r.count > 0);
        } else {
          reactions.push({ emoji, count: 1, selfReacted: true });
          target.reactions = reactions;
        }
        notifyClassicDom();
        return true;
      },
      markChannelRead() {
        const list = textChannelsByServer[activeServerId] || [];
        list.forEach((c) => {
          if (c.id === activeTextChannelId) c.unread = false;
        });
        const srv = servers.find((s) => s.id === activeServerId);
        if (srv) srv.unread = list.some((c) => c.unread);
        return true;
      },
      messageDirectoryFriend(idOrName) {
        const fr = friends.find(
          (f) => f.id === idOrName || f.name.toLowerCase() === idOrName.toLowerCase()
        );
        if (fr) {
          activeDmId = fr.id;
          return true;
        }
        const dir = friendsDirectory.find(
          (d) => d.id === idOrName || d.name.toLowerCase() === idOrName.toLowerCase()
        );
        if (!dir) return false;
        const created = {
          id: dir.id,
          name: dir.name,
          initials: dir.initials,
          avatarUrl: dir.avatarUrl,
          color: dir.color,
          status: dir.status,
          statusText: dir.statusText,
          activityGame: dir.activityGame,
          unread: false,
          href: `/channels/@me/${dir.id}`,
          isGroup: false,
          memberCount: null,
          groupMembers: []
        };
        friends.unshift(created);
        activeDmId = created.id;
        return true;
      },
      callDirectoryFriend(idOrName) {
        this.messageDirectoryFriend(idOrName);
        if (activeDmId) {
          return this.callFriend(activeDmId);
        }
        return false;
      },
      respondFriendRequest(idOrName, accept) {
        const idx = friendsDirectory.findIndex(
          (d) => d.id === idOrName || d.name.toLowerCase() === idOrName.toLowerCase()
        );
        if (idx === -1) return false;
        const target = friendsDirectory[idx];
        if (accept) {
          target.relation = "online";
          target.statusText = "Online";
          if (!friends.some((f) => f.id === target.id)) {
            friends.push({
              id: target.id,
              name: target.name,
              initials: target.initials,
              avatarUrl: target.avatarUrl,
              color: target.color,
              status: target.status,
              statusText: "Online",
              unread: false,
              href: `/channels/@me/${target.id}`,
              isGroup: false,
              memberCount: null,
              groupMembers: []
            });
          }
        } else {
          friendsDirectory = friendsDirectory.filter((_, i) => i !== idx);
        }
        return true;
      },
      sendFriendRequest(username) {
        const clean = username.trim();
        if (!clean) return false;
        const id = `req-${Date.now()}`;
        friendsDirectory.push({
          id,
          name: clean,
          username: clean.toLowerCase(),
          initials: clean.slice(0, 2).toUpperCase(),
          avatarUrl: null,
          color: "#5865F2",
          status: "offline",
          statusText: "Outgoing Friend Request",
          relation: "pending_out"
        });
        return true;
      },
      createGroupDm(friendNames) {
        if (!friendNames.length) return false;
        const id = `grp-${Date.now()}`;
        const title = friendNames.slice(0, 3).join(", ");
        friends.unshift({
          id,
          name: title,
          initials: "GR",
          avatarUrl: null,
          color: "#7C3AED",
          status: "online",
          statusText: `${friendNames.length + 1} Members`,
          unread: false,
          href: `/channels/@me/${id}`,
          isGroup: true,
          memberCount: friendNames.length + 1,
          groupMembers: [...friendNames, "CouchGamer"]
        });
        activeDmId = id;
        messagesByBucket[id] = [];
        return true;
      },
      inviteFriendsToActiveDm(friendNames) {
        if (!activeDmId) return false;
        const grp = friends.find((f) => f.id === activeDmId);
        if (!grp) return false;
        const merged = Array.from(/* @__PURE__ */ new Set([...grp.groupMembers, ...friendNames]));
        grp.groupMembers = merged;
        grp.isGroup = merged.length > 2;
        grp.memberCount = merged.length;
        return true;
      },
      watchStream(memberName) {
        if (!connectedVcId && !connectedDmCallId) return false;
        isWatchingStream = true;
        activeStreamOwner = memberName || "Alex";
        return true;
      },
      stopWatchingStream() {
        isWatchingStream = false;
        activeStreamOwner = null;
        return true;
      },
      toggleScreenShare() {
        if (!connectedVcId && !connectedDmCallId) return false;
        isScreenSharing = !isScreenSharing;
        return true;
      },
      playSoundboardClip(idOrName) {
        const clip = soundboardClips.find((c) => c.id === idOrName || c.name === idOrName);
        window.__COUCHCORD_HUD_EVENT__?.({
          kind: "toast",
          title: clip ? `${clip.emoji} ${clip.name}` : "Soundboard",
          subtitle: "Played in voice channel",
          tone: "blurple"
        });
        return true;
      },
      findActiveTextbox() {
        return document.querySelector('#app-mount [role="textbox"]');
      },
      openDiscordSettings() {
        return true;
      }
    };
    window.__COUCHCORD_WEB_DISCORD__ = discordBackend;
    const renderClassicDiscordDom = () => {
      const mount = document.getElementById("app-mount");
      if (!mount || mount.getAttribute("data-cc-web-mock") !== "1") return;
      const snap = buildSnapshot();
      const listCh = textChannelsByServer[activeServerId] || [];
      const srvVcs = voiceChannels.filter((v) => v.guildId === activeServerId);
      mount.innerHTML = `
      <div style="display:grid;grid-template-columns:76px 260px 1fr;width:100vw;height:100vh;background:#313338;color:#f2f3f5;font-family:'Segoe UI',system-ui,sans-serif;">
        <nav aria-label="Servers" data-list-id="guildsnav" style="background:#1e1f22;display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px 0;overflow-y:auto;">
          ${servers.map(
        (s) => `
            <button type="button"
                    data-list-item-id="guildsnav___${s.id}"
                    data-cc-web-srv="${s.id}"
                    aria-label="${s.name}"
                    style="width:50px;height:50px;border-radius:${s.id === activeServerId && !activeDmId ? "16px" : "50%"};border:none;background:${s.color};color:#fff;font-weight:800;font-size:15px;cursor:pointer;">
              ${s.short}
            </button>`
      ).join("")}
        </nav>
        <aside style="background:#2b2d31;display:flex;flex-direction:column;border-right:1px solid rgba(255,255,255,0.06);">
          <div style="padding:14px 16px;font-weight:800;font-size:16px;border-bottom:1px solid rgba(255,255,255,0.06);">
            ${snap.activeServerName}
          </div>
          <div style="flex:1;overflow-y:auto;padding:10px 8px;display:flex;flex-direction:column;gap:4px;">
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:4px 8px;letter-spacing:0.06em;">TEXT CHANNELS</div>
            ${listCh.map(
        (c) => `
              <button type="button"
                      data-list-item-id="channels___${c.id}"
                      data-cc-web-tc="${c.id}"
                      style="text-align:left;border:none;border-radius:8px;padding:8px 10px;background:${!activeDmId && c.id === activeTextChannelId ? "rgba(255,255,255,0.1)" : "transparent"};color:#dbdee1;cursor:pointer;font-weight:600;">
                # ${c.name}
              </button>`
      ).join("")}
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:10px 8px 4px;letter-spacing:0.06em;">VOICE CHANNELS</div>
            ${srvVcs.map(
        (v) => `
              <button type="button"
                      data-list-item-id="channels___${v.id}"
                      data-cc-web-vc="${v.id}"
                      style="text-align:left;border:none;border-radius:8px;padding:8px 10px;background:${v.id === connectedVcId ? "rgba(35,165,90,0.2)" : "transparent"};color:#dbdee1;cursor:pointer;font-weight:600;">
                \u{1F50A} ${v.name} (${v.members.length + (v.id === connectedVcId ? 1 : 0)})
              </button>`
      ).join("")}
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:10px 8px 4px;letter-spacing:0.06em;">DIRECT MESSAGES</div>
            ${friends.map(
        (f) => `
              <a href="#dm-${f.id}"
                 data-list-item-id="private-channels-${f.id}"
                 data-cc-web-dm="${f.id}"
                 style="text-decoration:none;border-radius:8px;padding:8px 10px;background:${activeDmId === f.id ? "rgba(255,255,255,0.1)" : "transparent"};color:#dbdee1;font-weight:600;display:block;">
                ${f.name}
              </a>`
      ).join("")}
          </div>
          <div aria-label="User area" class="panels_web" style="background:#232428;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:14px;">CouchGamer</div>
              <div style="font-size:12px;color:#949ba4;">${snap.inVoice ? `In ${snap.voiceChannelName}` : "Online"}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" aria-label="${selfMuted ? "Unmute" : "Mute"}" data-cc-web-mute style="background:#313338;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">${selfMuted ? "\u{1F507}" : "\u{1F399}\uFE0F"}</button>
              <button type="button" aria-label="${selfDeafened ? "Undeafen" : "Deafen"}" data-cc-web-deaf style="background:#313338;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">\u{1F3A7}</button>
              ${snap.inVoice ? '<button type="button" aria-label="Disconnect" data-cc-web-leave style="background:#da373c;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">\u2715</button>' : ""}
            </div>
          </div>
        </aside>
        <main style="display:flex;flex-direction:column;height:100vh;padding-bottom:48px;box-sizing:border-box;">
          <header style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.06);font-weight:800;font-size:17px;">
            ${activeDmId ? `@ ${snap.activeChannelName}` : `# ${snap.activeChannelName}`}
          </header>
          <div style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:12px;">
            ${snap.messages.map(
        (m) => `
              <div id="chat-messages-${m.id}" class="messageListItem" style="padding:8px 12px;border-radius:10px;background:rgba(255,255,255,0.03);">
                <div style="display:flex;align-items:baseline;gap:8px;">
                  <strong style="color:#fff;">${m.author}</strong>
                  <span style="font-size:12px;color:#949ba4;">${m.time}</span>
                </div>
                <div id="message-content-${m.id}" style="margin-top:4px;color:#dbdee1;">${m.text}</div>
              </div>`
      ).join("")}
          </div>
          <div style="padding:12px 20px;">
            <div role="textbox"
                 contenteditable="true"
                 aria-label="Message ${snap.activeChannelName}"
                 data-cc-web-textbox
                 style="background:#383a40;border-radius:10px;padding:12px 16px;color:#dbdee1;min-height:22px;outline:none;">
              Message #${snap.activeChannelName} (Press Cross / Enter for Controller OSK)
            </div>
          </div>
        </main>
      </div>
    `;
      mount.querySelectorAll("[data-cc-web-srv]").forEach((el) => {
        el.addEventListener("click", () => {
          const id = el.getAttribute("data-cc-web-srv");
          if (id) discordBackend.selectServer(id);
        });
      });
      mount.querySelectorAll("[data-cc-web-tc]").forEach((el) => {
        el.addEventListener("click", () => {
          const id = el.getAttribute("data-cc-web-tc");
          if (id) discordBackend.selectTextChannel(id);
        });
      });
      mount.querySelectorAll("[data-cc-web-vc]").forEach((el) => {
        el.addEventListener("click", () => {
          const id = el.getAttribute("data-cc-web-vc");
          if (id) discordBackend.joinVoiceChannel(id);
        });
      });
      mount.querySelectorAll("[data-cc-web-dm]").forEach((el) => {
        el.addEventListener("click", (e) => {
          e.preventDefault();
          const id = el.getAttribute("data-cc-web-dm");
          if (id) discordBackend.openDm(id);
        });
      });
      mount.querySelector("[data-cc-web-mute]")?.addEventListener("click", () => {
        discordBackend.toggleSelfMute();
      });
      mount.querySelector("[data-cc-web-deaf]")?.addEventListener("click", () => {
        discordBackend.toggleSelfDeafen();
      });
      mount.querySelector("[data-cc-web-leave]")?.addEventListener("click", () => {
        discordBackend.disconnectVoice();
      });
    };
    notifyClassicDom = () => {
      renderClassicDiscordDom();
    };
    renderClassicDiscordDom();
    let btEnabled = true;
    let wifiEnabled = true;
    let autostartEnabled = false;
    let preferredOutputId = settings.preferredAudioOutputId ?? "out-hdmi";
    let preferredInputId = settings.preferredAudioInputId ?? "in-headset";
    let audioHijackGuard = settings.audioHijackGuard ?? true;
    let defaultOutputId = "out-hdmi";
    let defaultInputId = "in-headset";
    let defaultOutputVolume = 78;
    let defaultOutputMuted = false;
    let defaultInputVolume = 92;
    let defaultInputMuted = false;
    let ramMb = 164;
    const btDevices = [
      { id: "bt-ds5", name: "DualSense Wireless Controller", connected: true, category: "Controller" },
      { id: "bt-sony", name: "WH-1000XM5 Living Room", connected: false, category: "Audio" }
    ];
    const wifiNetworks = [
      { ssid: "LivingRoom_5G", signal: "96%", connected: true },
      { ssid: "LivingRoom_2.4G", signal: "88%", connected: false },
      { ssid: "Guest_WiFi", signal: "72%", connected: false }
    ];
    const displayState = {
      name: "LG OLED C3 4K TV",
      width: 3840,
      height: 2160,
      refreshHz: 120,
      availableRates: [60, 120],
      scalePercent: 150,
      hdrSupported: true,
      hdrEnabled: true
    };
    const appSessions = [
      { pid: 4120, exeName: "Discord.exe", displayName: "Discord Voice", volume: 100, muted: false, isComms: true, isGame: false },
      { pid: 8810, exeName: "Cyberpunk2077.exe", displayName: "Cyberpunk 2077", volume: 82, muted: false, isComms: false, isGame: true },
      { pid: 5230, exeName: "Spotify.exe", displayName: "Spotify Web Player", volume: 68, muted: false, isComms: false, isGame: false },
      { pid: 2940, exeName: "Playnite.FullscreenApp.exe", displayName: "Playnite Fullscreen", volume: 90, muted: false, isComms: false, isGame: false }
    ];
    const runningApps = [
      { hwnd: 101, pid: 8810, title: "Cyberpunk 2077 (Phantom Liberty)", exeName: "Cyberpunk2077.exe", isGame: true },
      { hwnd: 102, pid: 2940, title: "Playnite Fullscreen", exeName: "Playnite.FullscreenApp.exe", isGame: false }
    ];
    const launchers = [
      { id: "playnite", name: "Playnite", running: true, hwnd: 102 },
      { id: "steam", name: "Steam Big Picture", running: true, hwnd: 103 },
      { id: "epic", name: "Epic Games", running: false, hwnd: null },
      { id: "xbox", name: "Xbox App", running: false, hwnd: null }
    ];
    const gameLibrary = [
      { id: "game-cp77", title: "Cyberpunk 2077", store: "Steam", launchUri: "steam://run/1091500", lastPlayed: Date.now() - 36e5, isRunning: true, hwnd: 101, hasCover: true },
      { id: "game-hd2", title: "Helldivers 2", store: "Steam", launchUri: "steam://run/553850", lastPlayed: Date.now() - 864e5, isRunning: false, hwnd: null, hasCover: true },
      { id: "game-er", title: "Elden Ring", store: "Steam", launchUri: "steam://run/1245620", lastPlayed: Date.now() - 1728e5, isRunning: false, hwnd: null, hasCover: true },
      { id: "game-bg3", title: "Baldur's Gate 3", store: "GOG", launchUri: "goggalaxy://runGame/1456460669", lastPlayed: Date.now() - 2592e5, isRunning: false, hwnd: null, hasCover: true },
      { id: "game-fh5", title: "Forza Horizon 5", store: "Xbox", launchUri: "ms-xbox://fh5", lastPlayed: Date.now() - 4e8, isRunning: false, hwnd: null, hasCover: true },
      { id: "game-hades2", title: "Hades II", store: "Steam", launchUri: "steam://run/1145350", lastPlayed: Date.now() - 5e8, isRunning: false, hwnd: null, hasCover: true }
    ];
    const gameCoverMap = {
      "game-cp77": makeCoverDataUrl("Cyberpunk 2077", "#eab308", "#be123c"),
      "game-hd2": makeCoverDataUrl("Helldivers 2", "#f59e0b", "#1e293b"),
      "game-er": makeCoverDataUrl("Elden Ring", "#b45309", "#0f172a"),
      "game-bg3": makeCoverDataUrl("Baldur's Gate 3", "#7c3aed", "#1e1b4b"),
      "game-fh5": makeCoverDataUrl("Forza Horizon 5", "#ec4899", "#2563eb"),
      "game-hades2": makeCoverDataUrl("Hades II", "#10b981", "#0f172a")
    };
    const getSystemSnapshot = () => {
      const cpu = 22 + Math.round(Math.sin(Date.now() / 3200) * 6 + 6);
      const gpu = 48 + Math.round(Math.cos(Date.now() / 4100) * 9 + 8);
      return {
        apps: [...runningApps],
        playniteRunning: launchers[0].running,
        playniteInstalled: true,
        audioOutputs: [
          { id: "out-hdmi", name: "LG OLED TV (HDMI Audio)", isDefault: defaultOutputId === "out-hdmi", isInput: false },
          { id: "out-headset", name: "Arctis Nova Pro Wireless", isDefault: defaultOutputId === "out-headset", isInput: false },
          { id: "out-soundbar", name: "Sonos Arc eARC", isDefault: defaultOutputId === "out-soundbar", isInput: false }
        ],
        audioInputs: [
          { id: "in-headset", name: "Arctis Nova ClearCast Mic", isDefault: defaultInputId === "in-headset", isInput: true },
          { id: "in-ds5", name: "DualSense Controller Mic", isDefault: defaultInputId === "in-ds5", isInput: true }
        ],
        bluetoothSupported: true,
        bluetoothEnabled: btEnabled,
        bluetoothDevices: btDevices.map((d) => ({ ...d })),
        wifiEnabled,
        wifiConnectedSsid: wifiEnabled ? wifiNetworks.find((w) => w.connected)?.ssid ?? null : null,
        wifiNetworks: wifiNetworks.map((w) => ({ ...w })),
        ethernetConnected: true,
        autostartEnabled,
        ds4Synced: true,
        ramMb,
        cpuPercent: cpu,
        ramUsedMb: 12840,
        ramTotalMb: 32768,
        ramPercent: 39,
        gpuPercent: gpu,
        gpuName: "NVIDIA GeForce RTX 4080",
        gpuVramUsedMb: 6420,
        gpuVramTotalMb: 16384,
        gpuTempC: 61,
        defaultOutputVolume,
        defaultOutputMuted,
        defaultInputVolume,
        defaultInputMuted,
        controllers: [
          { name: "DualSense Wireless Controller", kind: "DualSense", percent: 84, levelLabel: "84%", charging: false, wired: false }
        ],
        launchers: launchers.map((l) => ({ ...l })),
        display: { ...displayState },
        preferredAudioOutputId: preferredOutputId,
        preferredAudioInputId: preferredInputId,
        audioHijackGuard,
        appAudioSessions: appSessions.map((s) => ({ ...s }))
      };
    };
    const spotifyCollections = [
      { id: "sp-col-1", title: "Couch Gaming Mix", subtitle: "Playlist \u2022 24 songs", kind: "playlist", coverUrl: makeCoverDataUrl("Couch Mix", "#1db954", "#0f172a"), href: "/playlist/1", isActive: true },
      { id: "sp-col-2", title: "Neon Night Drive", subtitle: "Playlist \u2022 Synthwave", kind: "playlist", coverUrl: makeCoverDataUrl("Neon Drive", "#ec4899", "#312e81"), href: "/playlist/2", isActive: false },
      { id: "sp-col-3", title: "Lo-Fi Chill Beats", subtitle: "Album \u2022 Late Night", kind: "album", coverUrl: makeCoverDataUrl("Lo-Fi Beats", "#0284c7", "#0f172a"), href: "/album/3", isActive: false },
      { id: "sp-col-4", title: "Boss Rush Radio", subtitle: "Station \u2022 Electronic", kind: "station", coverUrl: makeCoverDataUrl("Boss Rush", "#f59e0b", "#1e293b"), href: "/station/4", isActive: false }
    ];
    const spotifyTracks = [
      { id: "tr-1", title: "Midnight Grid", artist: "Kavinsky & Synth", album: "Couch Gaming Mix", duration: "3:42", coverUrl: makeCoverDataUrl("Midnight Grid", "#1db954", "#111827"), href: "/track/1", isPlaying: true },
      { id: "tr-2", title: "Orbital Drop", artist: "Power Glove", album: "Neon Night Drive", duration: "4:15", coverUrl: makeCoverDataUrl("Orbital Drop", "#ec4899", "#1e1b4b"), href: "/track/2", isPlaying: false },
      { id: "tr-3", title: "Rain on Neon Glass", artist: "Lorn", album: "Lo-Fi Chill Beats", duration: "3:18", coverUrl: makeCoverDataUrl("Neon Glass", "#0284c7", "#0f172a"), href: "/track/3", isPlaying: false },
      { id: "tr-4", title: "Hyperdrive Echo", artist: "Carpenter Brut", album: "Boss Rush Radio", duration: "3:54", coverUrl: makeCoverDataUrl("Hyperdrive", "#f59e0b", "#1e293b"), href: "/track/4", isPlaying: false }
    ];
    let spotifyTrackIdx = 0;
    let spotifyElapsedSec = 42;
    const spotifyDurationSec = 222;
    let spotifyState = {
      active: false,
      authenticated: true,
      needsLogin: false,
      classicUi: false,
      isPlaying: false,
      isLiked: true,
      shuffle: false,
      repeatMode: "off",
      volume: 76,
      trackTitle: spotifyTracks[0].title,
      artistName: spotifyTracks[0].artist,
      albumName: spotifyTracks[0].album,
      coverUrl: spotifyTracks[0].coverUrl,
      elapsedText: "0:42",
      durationText: "3:42",
      progressPct: 19,
      activeCollectionTitle: spotifyCollections[0].title,
      collections: spotifyCollections,
      tracks: spotifyTracks,
      lyricsLines: [
        "Signal locked on the living room screen",
        "Neon glow across the dark skyline",
        "Hold the line as the bass drops deep",
        "Cruising past midnight at 120 frames"
      ],
      activeLyricIndex: 1,
      activeView: "playlists",
      searchQuery: ""
    };
    const formatTime = (sec) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${m}:${s < 10 ? "0" : ""}${s}`;
    };
    const syncSpotifyUi = () => {
      const track = spotifyTracks[spotifyTrackIdx] || spotifyTracks[0];
      spotifyState = {
        ...spotifyState,
        trackTitle: track.title,
        artistName: track.artist,
        albumName: track.album,
        coverUrl: track.coverUrl,
        elapsedText: formatTime(spotifyElapsedSec),
        durationText: track.duration,
        progressPct: Math.min(100, Math.round(spotifyElapsedSec / spotifyDurationSec * 100)),
        tracks: spotifyTracks.map((t, i) => ({ ...t, isPlaying: i === spotifyTrackIdx && spotifyState.isPlaying })),
        activeLyricIndex: Math.floor(spotifyElapsedSec / spotifyDurationSec * 4) % 4
      };
      window.__COUCHCORD_SPOTIFY_SYNC__?.({ ...spotifyState });
    };
    const showNowPlayingToast = () => {
      if (!settings.spotifyNowPlayingToast || !spotifyState.active) return;
      window.__COUCHCORD_HUD_EVENT__?.({
        kind: "toast",
        title: `\u266A ${spotifyState.trackTitle}`,
        subtitle: `Spotify \u2022 ${spotifyState.artistName}`,
        tone: "green"
      });
    };
    let restoreDockEl = null;
    function renderWebRestoreDock() {
      const showDock = hudState.mode === "PIP_VOICE" || hudState.mode === "HIDDEN";
      if (!showDock) {
        if (restoreDockEl) {
          restoreDockEl.remove();
          restoreDockEl = null;
        }
        return;
      }
      if (!restoreDockEl) {
        restoreDockEl = document.createElement("div");
        restoreDockEl.id = "couchcord-web-restore-dock";
        restoreDockEl.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:99999;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(13,17,28,0.9);border:1px solid rgba(99,102,241,0.45);box-shadow:0 12px 32px rgba(0,0,0,0.55);backdrop-filter:blur(14px);font-family:Segoe UI,system-ui,sans-serif;font-size:13px;color:#f8fafc;";
        restoreDockEl.innerHTML = `
        <span style="font-weight:800;color:#c7d2fe;">CouchCord ${hudState.mode === "PIP_VOICE" ? "PiP" : "Tray"}</span>
        <button type="button" data-cc-web-open-hud style="background:#5865F2;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">Open HUD (Ctrl+Alt+Shift+D)</button>
        <button type="button" data-cc-web-open-osk style="background:rgba(255,255,255,0.1);color:#fff;border:1px solid rgba(255,255,255,0.16);border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer;">OSK (Ctrl+Alt+Shift+K)</button>
      `;
        restoreDockEl.querySelector("[data-cc-web-open-hud]")?.addEventListener("click", () => {
          hudState = { ...hudState, mode: "HUD_ACTIVE", paintGeneration: (hudState.paintGeneration || 0) + 1 };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
        });
        restoreDockEl.querySelector("[data-cc-web-open-osk]")?.addEventListener("click", () => {
          hudState = { ...hudState, mode: "OSK_ONLY", paintGeneration: (hudState.paintGeneration || 0) + 1 };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
        });
        document.body.appendChild(restoreDockEl);
      } else {
        const label = restoreDockEl.querySelector("span");
        if (label) {
          label.textContent = `CouchCord ${hudState.mode === "PIP_VOICE" ? "PiP" : "Tray"}`;
        }
      }
    }
    window.setInterval(() => {
      if (connectedVcId || connectedDmCallId) {
        selfSpeaking = !selfMuted && Math.random() > 0.45;
        const vc = voiceChannels.find((c) => c.id === connectedVcId);
        if (vc) {
          vc.members.forEach((m) => {
            if (!m.muted) m.isSpeaking = Math.random() > 0.4;
          });
        }
        if (hudState.mode === "PIP_VOICE" && settings.pipPerfOverlay) {
          const sys = getSystemSnapshot();
          window.__COUCHCORD_PIP_TELEMETRY__?.({
            cpuPercent: sys.cpuPercent ?? 24,
            gpuPercent: sys.gpuPercent ?? 52,
            gpuTempC: sys.gpuTempC ?? 61,
            ramPercent: sys.ramPercent ?? 39,
            batteryPercent: 84
          });
        }
      }
      if (spotifyState.active && spotifyState.isPlaying) {
        spotifyElapsedSec += 1;
        if (spotifyElapsedSec >= spotifyDurationSec) {
          spotifyElapsedSec = 0;
          spotifyTrackIdx = (spotifyTrackIdx + 1) % spotifyTracks.length;
          syncSpotifyUi();
          showNowPlayingToast();
        } else {
          syncSpotifyUi();
        }
      }
    }, 1e3);
    const toggleHudMode = () => {
      const nextMode = hudState.mode === "HUD_ACTIVE" ? hudState.inVoice ? "PIP_VOICE" : "HIDDEN" : "HUD_ACTIVE";
      hudState = { ...hudState, mode: nextMode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
      window.__COUCHCORD_SYNC__?.({ ...hudState });
      renderWebRestoreDock();
    };
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.altKey && e.shiftKey) {
        const k = e.key.toUpperCase();
        if (k === "D") {
          e.preventDefault();
          toggleHudMode();
        } else if (k === "K") {
          e.preventDefault();
          const nextMode = hudState.mode === "OSK_ONLY" ? hudState.inVoice ? "PIP_VOICE" : "HIDDEN" : "OSK_ONLY";
          hudState = { ...hudState, mode: nextMode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
        } else if (k === "M") {
          e.preventDefault();
          window.__COUCHCORD_TOGGLE_MUTE__?.();
        }
      }
    });
    let prevPsTriangle = false;
    const pollToggleChord = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads[0] || pads[1] || pads[2] || pads[3];
      const psHeld = Boolean(gp?.buttons?.[16]?.pressed);
      const triHeld = Boolean(gp?.buttons?.[3]?.pressed);
      const chord = psHeld && triHeld;
      if (chord && !prevPsTriangle) {
        toggleHudMode();
      }
      prevPsTriangle = chord;
      window.requestAnimationFrame(pollToggleChord);
    };
    window.requestAnimationFrame(pollToggleChord);
    const invoke2 = async (cmd, args = {}) => {
      switch (cmd) {
        case "get_couchcord_state":
          return { ...hudState };
        case "set_hud_mode": {
          const mode = args.mode || "HUD_ACTIVE";
          hudState = { ...hudState, mode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
          renderWebRestoreDock();
          return { ...hudState };
        }
        case "toggle_classic_ui": {
          hudState = {
            ...hudState,
            classicUi: Boolean(args.enabled),
            paintGeneration: (hudState.paintGeneration || 0) + 1
          };
          return { ...hudState };
        }
        case "toggle_hud_maximize": {
          hudState = { ...hudState, isMaximized: !hudState.isMaximized };
          return { ...hudState };
        }
        case "set_voice_state": {
          hudState = { ...hudState, inVoice: Boolean(args.inVoice) };
          return { ...hudState };
        }
        case "overlay_paint_ready":
          return void 0;
        case "quit_app": {
          hudState = { ...hudState, mode: "HIDDEN" };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
          return void 0;
        }
        case "get_app_settings":
          return { ...settings };
        case "set_bg_opacity":
          settings.bgOpacity = Number(args.bgOpacity ?? settings.bgOpacity);
          savePersistedSettings(settings);
          return void 0;
        case "set_ram_settings":
          settings.ramSaver = Boolean(args.ramSaver);
          settings.ecoSuspendMinutes = Number(args.ecoSuspendMinutes ?? settings.ecoSuspendMinutes);
          savePersistedSettings(settings);
          return void 0;
        case "set_auto_osk_enabled":
          settings.autoOsk = Boolean(args.enabled);
          savePersistedSettings(settings);
          return settings.autoOsk;
        case "set_spotify_settings":
          settings.spotifyNowPlayingToast = Boolean(args.nowPlayingToast);
          settings.spotifyAutoUnloadMinutes = Number(args.autoUnloadMinutes ?? 10);
          savePersistedSettings(settings);
          return void 0;
        case "set_pip_perf_overlay":
          settings.pipPerfOverlay = Boolean(args.enabled);
          savePersistedSettings(settings);
          return settings.pipPerfOverlay;
        case "set_voice_ducking_enabled":
          settings.voiceDucking = Boolean(args.enabled);
          savePersistedSettings(settings);
          return settings.voiceDucking;
        case "set_voice_ducking_active":
          return void 0;
        case "set_disable_update_prompts":
          settings.disableUpdatePrompts = Boolean(args.disabled);
          savePersistedSettings(settings);
          return settings.disableUpdatePrompts;
        case "complete_onboarding":
          settings.onboardingCompleted = true;
          savePersistedSettings(settings);
          return void 0;
        case "get_system_snapshot":
          return getSystemSnapshot();
        case "set_default_audio_device": {
          const id = String(args.id || "");
          if (id.startsWith("in-")) defaultInputId = id;
          else defaultOutputId = id;
          return void 0;
        }
        case "set_preferred_audio_device": {
          const id = args.id ?? null;
          if (args.isInput) {
            preferredInputId = id;
            settings.preferredAudioInputId = id;
          } else {
            preferredOutputId = id;
            settings.preferredAudioOutputId = id;
          }
          savePersistedSettings(settings);
          return void 0;
        }
        case "restore_preferred_audio":
          if (preferredOutputId) defaultOutputId = preferredOutputId;
          if (preferredInputId) defaultInputId = preferredInputId;
          return "Restored preferred output & input routing";
        case "set_audio_hijack_guard":
          audioHijackGuard = Boolean(args.enabled);
          settings.audioHijackGuard = audioHijackGuard;
          savePersistedSettings(settings);
          return void 0;
        case "set_endpoint_volume":
          if (args.isInput) defaultInputVolume = Number(args.percent ?? 100);
          else defaultOutputVolume = Number(args.percent ?? 100);
          return void 0;
        case "set_endpoint_mute":
          if (args.isInput) defaultInputMuted = Boolean(args.muted);
          else defaultOutputMuted = Boolean(args.muted);
          return void 0;
        case "set_app_session_volume": {
          const pid = Number(args.pid);
          const pct = Number(args.percent ?? 100);
          const s = appSessions.find((item) => item.pid === pid);
          if (s) s.volume = pct;
          return pct;
        }
        case "set_app_session_mute": {
          const pid = Number(args.pid);
          const muted = Boolean(args.muted);
          const s = appSessions.find((item) => item.pid === pid);
          if (s) s.muted = muted;
          return muted;
        }
        case "set_game_chat_balance":
          return void 0;
        case "set_bluetooth_enabled":
          btEnabled = Boolean(args.enabled);
          return void 0;
        case "toggle_bluetooth_device": {
          const id = String(args.id || "");
          const connect = Boolean(args.connect);
          const dev = btDevices.find((d) => d.id === id);
          if (dev) dev.connected = connect;
          return dev ? `${dev.name} ${connect ? "connected" : "disconnected"}` : "Updated Bluetooth device";
        }
        case "disconnect_controller":
          if (btDevices[0]) btDevices[0].connected = false;
          return 1;
        case "set_wifi_enabled":
          wifiEnabled = Boolean(args.enabled);
          return void 0;
        case "connect_wifi": {
          const ssid = String(args.ssid || "");
          wifiNetworks.forEach((n) => {
            n.connected = n.ssid === ssid;
          });
          return `Connected to ${ssid}`;
        }
        case "set_display_hdr":
          displayState.hdrEnabled = Boolean(args.enabled);
          return { ...displayState };
        case "set_display_mode":
          displayState.width = Number(args.width ?? displayState.width);
          displayState.height = Number(args.height ?? displayState.height);
          displayState.refreshHz = Number(args.refreshHz ?? displayState.refreshHz);
          return { ...displayState };
        case "confirm_display_mode":
          return void 0;
        case "trim_ram_now": {
          const freed = Math.max(12, Math.round(ramMb * 0.24));
          ramMb = Math.max(96, ramMb - freed);
          return freed;
        }
        case "set_autostart_enabled":
          autostartEnabled = Boolean(args.enabled);
          return autostartEnabled;
        case "resync_ds4windows":
          return true;
        case "set_air_mouse_enabled":
          return Boolean(args.enabled);
        case "get_native_controller_state":
          return getSimulatedPad();
        case "set_controller_stream_active": {
          controllerStreamActive = Boolean(args.active);
          if (controllerStreamActive && controllerStreamTimer === null) {
            controllerStreamTimer = window.setInterval(() => {
              if (!controllerStreamActive) return;
              window.__COUCHCORD_NATIVE_PAD__?.(getSimulatedPad());
            }, 120);
          } else if (!controllerStreamActive && controllerStreamTimer !== null) {
            window.clearInterval(controllerStreamTimer);
            controllerStreamTimer = null;
          }
          return void 0;
        }
        case "set_gyro_settings":
          settings.gyroSensitivity = Number(args.sensitivity ?? settings.gyroSensitivity ?? 1);
          settings.gyroInvertY = Boolean(args.invertY);
          savePersistedSettings(settings);
          return {
            sensitivity: settings.gyroSensitivity,
            deadzone: 38,
            invertY: settings.gyroInvertY,
            biasX: settings.gyroBiasX ?? 0,
            biasY: settings.gyroBiasY ?? 0,
            biasZ: settings.gyroBiasZ ?? 0
          };
        case "calibrate_gyro_zero":
          simGyroBiasX = 12;
          simGyroBiasY = -8;
          simGyroBiasZ = 5;
          settings.gyroBiasX = simGyroBiasX;
          settings.gyroBiasY = simGyroBiasY;
          settings.gyroBiasZ = simGyroBiasZ;
          savePersistedSettings(settings);
          return {
            sensitivity: settings.gyroSensitivity ?? 1,
            deadzone: 38,
            invertY: Boolean(settings.gyroInvertY),
            biasX: simGyroBiasX,
            biasY: simGyroBiasY,
            biasZ: simGyroBiasZ
          };
        case "set_display_calibration":
          settings.tvSafeZonePct = Number(args.tvSafeZonePct ?? 0);
          settings.uiScalePct = Number(args.uiScalePct ?? 100);
          savePersistedSettings(settings);
          return void 0;
        case "set_couch_shell_mode":
          settings.couchShellMode = Boolean(args.enabled);
          savePersistedSettings(settings);
          return settings.couchShellMode;
        case "exit_to_desktop":
          hudState = { ...hudState, mode: "HIDDEN" };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
          return void 0;
        case "enter_couch_shell":
          hudState = { ...hudState, mode: "HUD_ACTIVE", isMaximized: true };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          return void 0;
        case "focus_app_window": {
          const hwnd = Number(args.hwnd);
          const app = runningApps.find((a) => a.hwnd === hwnd);
          return `Focused ${app?.title || "window"}`;
        }
        case "close_app_window": {
          const hwnd = Number(args.hwnd);
          const idx = runningApps.findIndex((a) => a.hwnd === hwnd);
          const title = idx >= 0 ? runningApps[idx].title : "App";
          if (idx >= 0) runningApps.splice(idx, 1);
          return `Closed ${title}`;
        }
        case "launch_or_focus_playnite":
          launchers[0].running = true;
          return "Playnite Fullscreen focused";
        case "launch_or_focus_launcher": {
          const id = String(args.id || "");
          const l = launchers.find((item) => item.id === id);
          if (l) {
            l.running = true;
            l.hwnd = l.hwnd || 105;
          }
          return `${l?.name || id} focused`;
        }
        case "refocus_active_game":
          return `Returned to ${runningApps[0]?.title || "Desktop"}`;
        case "force_kill_active_game": {
          const game = runningApps.find((a) => a.isGame);
          if (game) {
            const idx = runningApps.indexOf(game);
            runningApps.splice(idx, 1);
            const libEntry = gameLibrary.find((g) => g.hwnd === game.hwnd);
            if (libEntry) {
              libEntry.isRunning = false;
              libEntry.hwnd = null;
            }
            return `Terminated ${game.title}`;
          }
          return "No active game running";
        }
        case "system_power_action":
          return `Simulated ${String(args.action || "sleep")} command (web preview)`;
        case "send_external_text":
          window.__COUCHCORD_HUD_EVENT__?.({
            kind: "toast",
            title: "External Text Sent",
            subtitle: String(args.text || ""),
            tone: "green"
          });
          return void 0;
        case "get_game_library":
          return gameLibrary.map((g) => ({ ...g }));
        case "get_game_covers": {
          const ids = Array.isArray(args.ids) ? args.ids : [];
          const out = {};
          ids.forEach((id) => {
            if (gameCoverMap[id]) out[id] = gameCoverMap[id];
          });
          return out;
        }
        case "browse_game_directory": {
          const rawPath = String(args.path || "C:\\Games");
          const normalized = rawPath.replace(/\//g, "\\").replace(/\\+$/, "") || "C:\\Games";
          const quickRoots = [
            { label: "Games (C:\\Games)", path: "C:\\Games" },
            { label: "Program Files (x86)", path: "C:\\Program Files (x86)" },
            { label: "Downloads", path: "C:\\Users\\CouchGamer\\Downloads" }
          ];
          const tree = {
            "C:\\Games": {
              currentPath: "C:\\Games",
              parentPath: "C:\\",
              quickRoots,
              entries: [
                { name: "Hollow Knight", path: "C:\\Games\\Hollow Knight", isDir: true, isLaunchable: false },
                { name: "RetroArch", path: "C:\\Games\\RetroArch", isDir: true, isLaunchable: false },
                { name: "Celeste", path: "C:\\Games\\Celeste", isDir: true, isLaunchable: false },
                { name: "Hades Launcher.lnk", path: "C:\\Games\\Hades Launcher.lnk", isDir: false, isLaunchable: true }
              ]
            },
            "C:\\Games\\Hollow Knight": {
              currentPath: "C:\\Games\\Hollow Knight",
              parentPath: "C:\\Games",
              quickRoots,
              entries: [
                { name: "hollow_knight_Data", path: "C:\\Games\\Hollow Knight\\hollow_knight_Data", isDir: true, isLaunchable: false },
                { name: "hollow_knight.exe", path: "C:\\Games\\Hollow Knight\\hollow_knight.exe", isDir: false, isLaunchable: true }
              ]
            },
            "C:\\Games\\RetroArch": {
              currentPath: "C:\\Games\\RetroArch",
              parentPath: "C:\\Games",
              quickRoots,
              entries: [
                { name: "retroarch.exe", path: "C:\\Games\\RetroArch\\retroarch.exe", isDir: false, isLaunchable: true }
              ]
            },
            "C:\\Games\\Celeste": {
              currentPath: "C:\\Games\\Celeste",
              parentPath: "C:\\Games",
              quickRoots,
              entries: [
                { name: "Celeste.exe", path: "C:\\Games\\Celeste\\Celeste.exe", isDir: false, isLaunchable: true }
              ]
            },
            "C:\\Program Files (x86)": {
              currentPath: "C:\\Program Files (x86)",
              parentPath: "C:\\",
              quickRoots,
              entries: [
                { name: "Steam", path: "C:\\Program Files (x86)\\Steam", isDir: true, isLaunchable: false },
                { name: "Minecraft Launcher", path: "C:\\Program Files (x86)\\Minecraft Launcher", isDir: true, isLaunchable: false }
              ]
            },
            "C:\\Users\\CouchGamer\\Downloads": {
              currentPath: "C:\\Users\\CouchGamer\\Downloads",
              parentPath: "C:\\Users\\CouchGamer",
              quickRoots,
              entries: [
                { name: "Palworld-Win64.exe", path: "C:\\Users\\CouchGamer\\Downloads\\Palworld-Win64.exe", isDir: false, isLaunchable: true }
              ]
            }
          };
          const matched = tree[normalized] || {
            currentPath: normalized,
            parentPath: normalized.includes("\\") ? normalized.slice(0, normalized.lastIndexOf("\\")) || "C:\\" : null,
            quickRoots,
            entries: [
              { name: "Games", path: "C:\\Games", isDir: true, isLaunchable: false },
              { name: "Game.exe", path: `${normalized}\\Game.exe`, isDir: false, isLaunchable: true }
            ]
          };
          return matched;
        }
        case "add_custom_game": {
          const exePath = String(args.exePath || "").trim();
          const fileName = exePath.split(/[/\\]/).pop() || "Custom Game.exe";
          const stem = fileName.replace(/\.(exe|lnk|url|bat|cmd)$/i, "").replace(/[_-]+/g, " ").trim() || "Custom Game";
          const title = typeof args.title === "string" && args.title.trim() ? args.title.trim() : stem;
          const id = `custom-${Date.now()}`;
          const cover = makeCoverDataUrl(title, "#f59e0b", "#1e1b4b");
          gameCoverMap[id] = cover;
          const entry = {
            id,
            title,
            store: "Custom",
            launchUri: exePath,
            lastPlayed: Date.now(),
            isRunning: false,
            hwnd: null,
            hasCover: true,
            removable: true
          };
          gameLibrary.unshift(entry);
          return { ...entry };
        }
        case "remove_custom_game": {
          const id = String(args.id || "");
          const idx = gameLibrary.findIndex((g) => g.id === id);
          if (idx >= 0) gameLibrary.splice(idx, 1);
          delete gameCoverMap[id];
          return void 0;
        }
        case "refresh_game_cover": {
          const id = String(args.id || "");
          const g = gameLibrary.find((item) => item.id === id);
          if (!g) return null;
          const cover = gameCoverMap[id] || makeCoverDataUrl(g.title, "#6366f1", "#0f172a");
          gameCoverMap[id] = cover;
          g.hasCover = true;
          return cover;
        }
        case "launch_game": {
          const uri = String(args.launchUri || "");
          const game = gameLibrary.find((g) => g.launchUri === uri);
          if (game) {
            game.isRunning = true;
            game.hwnd = game.hwnd || 200 + gameLibrary.indexOf(game);
            if (!runningApps.some((a) => a.hwnd === game.hwnd)) {
              runningApps.unshift({
                hwnd: game.hwnd,
                pid: 9e3 + gameLibrary.indexOf(game),
                title: game.title,
                exeName: `${game.title.replace(/\s+/g, "")}.exe`,
                isGame: true
              });
            }
          }
          return `Launched ${game?.title || uri}`;
        }
        case "spotify_launch": {
          spotifyState.active = true;
          spotifyState.authenticated = true;
          spotifyState.needsLogin = false;
          spotifyState.isPlaying = true;
          syncSpotifyUi();
          showNowPlayingToast();
          return { ...spotifyState };
        }
        case "spotify_open_login": {
          spotifyState.active = true;
          spotifyState.authenticated = true;
          spotifyState.needsLogin = false;
          spotifyState.classicUi = false;
          syncSpotifyUi();
          return { ...spotifyState };
        }
        case "spotify_unload":
          spotifyState.active = false;
          spotifyState.isPlaying = false;
          return void 0;
        case "spotify_get_state":
          return { ...spotifyState };
        case "spotify_set_classic":
          spotifyState.classicUi = Boolean(args.enabled);
          return { ...spotifyState };
        case "spotify_control": {
          const action = String(args.action || "");
          const val = typeof args.value === "string" ? args.value : "";
          const num = typeof args.num === "number" ? args.num : null;
          spotifyState.active = true;
          if (action === "toggle_play" || action === "play_pause") {
            spotifyState.isPlaying = !spotifyState.isPlaying;
            if (spotifyState.isPlaying) showNowPlayingToast();
          } else if (action === "next") {
            spotifyTrackIdx = (spotifyTrackIdx + 1) % spotifyTracks.length;
            spotifyElapsedSec = 0;
            spotifyState.isPlaying = true;
            syncSpotifyUi();
            showNowPlayingToast();
            return void 0;
          } else if (action === "prev") {
            spotifyTrackIdx = (spotifyTrackIdx - 1 + spotifyTracks.length) % spotifyTracks.length;
            spotifyElapsedSec = 0;
            spotifyState.isPlaying = true;
            syncSpotifyUi();
            showNowPlayingToast();
            return void 0;
          } else if (action === "shuffle") {
            spotifyState.shuffle = !spotifyState.shuffle;
          } else if (action === "repeat") {
            const order = ["off", "context", "track"];
            spotifyState.repeatMode = order[(order.indexOf(spotifyState.repeatMode) + 1) % order.length];
          } else if (action === "like") {
            spotifyState.isLiked = !spotifyState.isLiked;
          } else if (action === "volume" && num !== null) {
            spotifyState.volume = Math.max(0, Math.min(100, num));
          } else if (action === "seek" && num !== null) {
            spotifyElapsedSec = Math.round(Math.max(0, Math.min(100, num)) / 100 * spotifyDurationSec);
          } else if (action === "view" && val) {
            spotifyState.activeView = val;
          } else if (action === "search") {
            spotifyState.searchQuery = val;
            spotifyState.activeView = "tracks";
          } else if (action === "play_track" && val) {
            const idx = spotifyTracks.findIndex((t) => t.id === val || t.href === val || t.title === val);
            if (idx >= 0) {
              spotifyTrackIdx = idx;
              spotifyElapsedSec = 0;
              spotifyState.isPlaying = true;
              syncSpotifyUi();
              showNowPlayingToast();
              return void 0;
            }
          } else if (action === "open_collection" && val) {
            spotifyCollections.forEach((c) => {
              c.isActive = c.id === val || c.href === val;
              if (c.isActive) spotifyState.activeCollectionTitle = c.title;
            });
            spotifyState.activeView = "tracks";
          }
          syncSpotifyUi();
          return void 0;
        }
        case "get_controller_studio_store":
          return structuredClone(controllerStore);
        case "save_controller_studio_store": {
          if (args.store && typeof args.store === "object") {
            controllerStore = structuredClone(args.store);
            syncDriverPreviewFromStore();
          }
          return structuredClone(controllerStore);
        }
        case "get_driver_status":
          syncDriverPreviewFromStore();
          return { ...driverStatus };
        case "install_virtual_drivers": {
          const target = String(args.target || "both");
          if (target === "vigem" || target === "both") {
            driverStatus.vigemInstalled = true;
            driverStatus.vigemVersionNote = "ViGEmBus v1.22 Ready";
          }
          if (target === "hidhide" || target === "both") {
            driverStatus.hidhideInstalled = true;
            driverStatus.hidhideNote = "HidHide v1.5 Ready";
          }
          syncDriverPreviewFromStore();
          return `Installed ${target} virtual controller driver stack (preview)`;
        }
        case "test_controller_rumble": {
          simRumbleLeft = Number(args.left ?? 180);
          simRumbleRight = Number(args.right ?? 180);
          simRumbleUntil = Date.now() + 360;
          return void 0;
        }
        case "scan_ds4windows_profiles":
          return mockDs4Xmls.map((item) => ({ ...item }));
        case "import_ds4windows_profiles": {
          const selected = Array.isArray(args.selectedPaths) ? args.selectedPaths : null;
          const targets = selected ? mockDs4Xmls.filter((x) => selected.includes(x.filePath)) : mockDs4Xmls;
          const importedProfiles = [];
          targets.forEach((item, idx) => {
            const id = `ds4-${Date.now()}-${idx}`;
            const prof = {
              ...makeDefaultProfiles()[1],
              id,
              name: `${item.name} (DS4W)`,
              outputMode: item.outputMode
            };
            controllerStore.profiles.push(prof);
            importedProfiles.push(prof);
          });
          const importedAutoRules = [];
          const res = {
            importedProfiles,
            importedAutoRules,
            skippedNotes: []
          };
          return res;
        }
        case "inspect_uninstall_plan": {
          const plan = {
            hasInstaller: true,
            installerKind: "NSIS Uninstaller",
            vigemInstalled: driverStatus.vigemInstalled,
            hidhideInstalled: driverStatus.hidhideInstalled,
            dataDirs: [
              "%LOCALAPPDATA%\\CouchCord",
              "%LOCALAPPDATA%\\com.couchcord.app",
              "%APPDATA%\\CouchCord"
            ],
            autostartTaskPresent: autostartEnabled,
            ds4ProfileSynced: true
          };
          return plan;
        }
        case "execute_complete_uninstall": {
          const removeDrivers = Boolean(args.removeDrivers);
          if (removeDrivers) {
            driverStatus.vigemInstalled = false;
            driverStatus.hidhideInstalled = false;
          }
          driverStatus.hidhideActive = false;
          driverStatus.virtualTargetConnected = false;
          hudState = { ...hudState, mode: "HIDDEN" };
          window.__COUCHCORD_SYNC__?.({ ...hudState });
          renderWebRestoreDock();
          return `Clean uninstall triggered${removeDrivers ? " (including virtual drivers)" : ""}`;
        }
        default:
          return null;
      }
    };
    window.__TAURI_INTERNALS__ = { invoke: invoke2 };
  }

  // src/main.ts
  function safeStorageGet2(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  function bootstrap() {
    if (document.getElementById("couchcord-root")) return;
    initWebRuntime();
    const savedOpacity = Number(safeStorageGet2("couchcord.bg_opacity.v1") || "0.58");
    if (Number.isFinite(savedOpacity)) {
      const clampedOpacity = Math.max(0.15, Math.min(0.95, savedOpacity));
      document.documentElement.style.setProperty("--cc-bg-opacity", clampedOpacity.toFixed(2));
    }
    const savedSafeZone = Number(safeStorageGet2("couchcord.safe_zone.v1") || "0");
    if (Number.isFinite(savedSafeZone)) {
      const clampedSafe = Math.max(0, Math.min(6, savedSafeZone));
      document.documentElement.style.setProperty("--cc-safe-inset", `${clampedSafe.toFixed(1)}%`);
    }
    const savedUiScale = Number(safeStorageGet2("couchcord.ui_scale.v1") || "100");
    if (Number.isFinite(savedUiScale)) {
      const clampedScale = Math.max(90, Math.min(135, savedUiScale));
      document.documentElement.style.setProperty("--cc-ui-scale", (clampedScale / 100).toFixed(2));
    }
    let currentState = {
      mode: "HUD_ACTIVE",
      inVoice: false,
      classicUi: false,
      isMaximized: true
    };
    let wasHudShown = false;
    let wasClassicShown = false;
    let lastPaintGen = -1;
    let isDismissing = false;
    let isHiddenRendered = false;
    let enterTimer = null;
    let voiceDuckingEnabled = false;
    let isDuckingActive = false;
    let unduckTimer = null;
    const bridge = new DiscordDomBridge();
    const osk = new ControllerOsk(bridge);
    const hud = new CouchCordHud(bridge, osk);
    const pip = new CompactVoicePip();
    const classic = new ClassicUiController(bridge, osk);
    const renderAll = () => {
      if (isDismissing) return;
      const isHiddenMode = currentState.mode === "HIDDEN";
      bridge.setOverlayMode(currentState.mode === "OSK_ONLY" ? "HIDDEN" : currentState.mode);
      gamepad.setActive(currentState.mode === "HUD_ACTIVE" || currentState.mode === "OSK_ONLY");
      document.documentElement.classList.toggle("cc-hidden-mode", isHiddenMode);
      if (isHiddenMode && isHiddenRendered) {
        return;
      }
      const snap = bridge.snapshot;
      const isAuthRoute = window.location.pathname.startsWith("/login") || window.location.pathname.startsWith("/register");
      const isOskOnly = currentState.mode === "OSK_ONLY";
      if (snap.authenticated || isAuthRoute || isOskOnly) {
        document.documentElement.classList.remove("cc-booting");
      }
      const effectiveInVoice = snap.inVoice || currentState.inVoice;
      const effectiveSnap = { ...snap, inVoice: effectiveInVoice };
      const hideNative = isOskOnly || currentState.mode === "PIP_VOICE" || isHiddenMode && !currentState.classicUi && !isAuthRoute || !currentState.classicUi && !isAuthRoute && (snap.authenticated || wasHudShown);
      document.documentElement.classList.toggle("cc-hide-discord", hideNative);
      document.documentElement.classList.toggle("cc-pip-window", currentState.mode === "PIP_VOICE");
      document.documentElement.classList.toggle("cc-osk-only", isOskOnly);
      document.documentElement.classList.toggle(
        "cc-maximized",
        currentState.mode === "HUD_ACTIVE" && Boolean(currentState.isMaximized)
      );
      const appMount = document.getElementById("app-mount");
      if (appMount) {
        appMount.inert = hideNative;
        if (hideNative && document.activeElement instanceof HTMLElement && appMount.contains(document.activeElement)) {
          document.activeElement.blur();
        }
      }
      const showHud = currentState.mode === "HUD_ACTIVE" && !currentState.classicUi && (snap.authenticated || !isAuthRoute && wasHudShown);
      const showPip = currentState.mode === "PIP_VOICE" && effectiveInVoice;
      const showClassic = currentState.mode === "HUD_ACTIVE" && currentState.classicUi;
      if (!showHud) {
        if (enterTimer !== null) {
          window.clearTimeout(enterTimer);
          enterTimer = null;
        }
        const hudRoot = document.getElementById("couchcord-root");
        hudRoot?.classList.remove("is-entering", "is-leaving");
      }
      hud.setVisible(showHud, effectiveSnap);
      pip.render(showPip, effectiveSnap);
      classic.setActive(showClassic, effectiveSnap);
      if (isOskOnly) {
        if (!osk.isOpen() || !osk.isStandalone()) {
          osk.openStandalone({
            onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? "osk-start"),
            onClose: () => {
              if (currentState.mode === "OSK_ONLY") {
                requestDismiss();
              }
            }
          });
        } else {
          const currentFocusKey = document.querySelector(".cc-osk .cc-focused")?.getAttribute("data-cc-focus-key") ?? "osk-start";
          gamepad.restoreFocusByKey(currentFocusKey);
        }
        window.focus();
      } else if (osk.isOpen() && osk.isStandalone()) {
        osk.close();
      }
      if (showClassic && !wasClassicShown) {
        window.focus();
        window.setTimeout(() => gamepad.restoreFocusByKey(null), 120);
        window.setTimeout(() => gamepad.restoreFocusByKey(null), 450);
      }
      wasClassicShown = showClassic;
      if (showHud && !wasHudShown) {
        window.focus();
      }
      wasHudShown = showHud;
      isHiddenRendered = isHiddenMode;
    };
    const requestClassicUi = (enabled) => {
      isHiddenRendered = false;
      currentState = { ...currentState, classicUi: enabled };
      renderAll();
      void ipc.toggleClassicUi(enabled).then((synced) => {
        if (synced) {
          currentState = { ...currentState, ...synced };
          renderAll();
        }
      });
    };
    const requestDismiss = () => {
      if (isDismissing) return;
      isDismissing = true;
      gamepad.setActive(false);
      const effectiveSnap = {
        ...bridge.snapshot,
        inVoice: bridge.snapshot.inVoice || currentState.inVoice
      };
      const targetMode = effectiveSnap.inVoice ? "PIP_VOICE" : "HIDDEN";
      const hudRoot = document.getElementById("couchcord-root");
      const shouldAnimateLeave = !currentState.classicUi && currentState.mode === "HUD_ACTIVE" && Boolean(hudRoot) && !hudRoot?.classList.contains("hidden");
      const finishDismiss = () => {
        currentState = { ...currentState, mode: targetMode };
        isHiddenRendered = false;
        hud.setVisible(false, effectiveSnap, true);
        pip.render(false, effectiveSnap);
        classic.setActive(false, effectiveSnap);
        if (targetMode === "HIDDEN") {
          document.documentElement.classList.add("cc-hidden-mode");
          document.documentElement.classList.remove(
            "cc-pip-window",
            "cc-osk-only",
            "cc-maximized"
          );
          if (!currentState.classicUi) {
            document.documentElement.classList.add("cc-hide-discord");
          } else {
            document.documentElement.classList.remove("cc-hide-discord");
          }
          const appMount = document.getElementById("app-mount");
          if (appMount) appMount.inert = !currentState.classicUi;
          isHiddenRendered = true;
        }
        void ipc.setHudMode(targetMode).then((synced) => {
          isDismissing = false;
          if (synced) {
            currentState = { ...currentState, ...synced };
          }
          renderAll();
        });
      };
      if (shouldAnimateLeave && hudRoot) {
        if (enterTimer !== null) {
          window.clearTimeout(enterTimer);
          enterTimer = null;
        }
        hudRoot.classList.remove("is-entering");
        hudRoot.classList.add("is-leaving");
        window.setTimeout(() => {
          hudRoot.classList.remove("is-leaving");
          if (!isDismissing) return;
          finishDismiss();
        }, 95);
        return;
      }
      finishDismiss();
    };
    hud.setModeHandlers({
      onClassicUi: requestClassicUi,
      onDismiss: requestDismiss
    });
    classic.setReturnHandler(
      () => requestClassicUi(false),
      () => requestDismiss()
    );
    const gamepad = new GamepadEngine({
      bridge,
      hud,
      classic,
      osk,
      getState: () => currentState,
      onRequestClassicUi: requestClassicUi,
      onRequestDismiss: requestDismiss
    });
    window.__COUCHCORD_SYNC__ = (next) => {
      isDismissing = false;
      isHiddenRendered = false;
      currentState = { ...currentState, ...next };
      renderAll();
      if (typeof next.paintGeneration === "number" && next.paintGeneration !== lastPaintGen && next.mode !== "HIDDEN") {
        const gen = next.paintGeneration;
        lastPaintGen = gen;
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            void ipc.overlayPaintReady(gen);
          });
        });
      }
    };
    window.__COUCHCORD_SPOTIFY_SYNC__ = (sp) => {
      hud.setSpotifySnapshot(sp);
    };
    window.__COUCHCORD_BATTERY_SYNC__ = (controllers) => {
      hud.setControllers(controllers);
    };
    window.__COUCHCORD_PIP_TELEMETRY__ = (perf) => {
      pip.setTelemetry(perf);
    };
    window.__COUCHCORD_NATIVE_PAD__ = (pad) => {
      hud.setNativeControllerState(pad);
      gamepad.onNativePadUpdate(pad);
    };
    window.__COUCHCORD_HUD_EVENT__ = (ev) => {
      if (ev?.kind === "toast" && ev.title) {
        const tone = ev.tone === "green" || ev.tone === "rose" ? ev.tone : "blurple";
        hud.pushToast(ev.title, ev.subtitle || "", tone);
      }
    };
    window.__COUCHCORD_OPEN_OSK__ = () => {
      if (osk.isOpen()) {
        osk.close();
        return;
      }
      const prevKey = document.querySelector(".cc-focused")?.getAttribute("data-cc-focus-key") ?? null;
      osk.open(bridge.findActiveTextbox(), {
        onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? "osk-start"),
        onClose: () => gamepad.restoreFocusByKey(prevKey)
      });
    };
    window.__COUCHCORD_TOGGLE_MUTE__ = () => {
      const nextMuted = !bridge.snapshot.selfMuted;
      const toggled = bridge.toggleSelfMute();
      if (toggled) {
        sfx.mute(nextMuted);
        hud.pushToast(nextMuted ? "Microphone Muted" : "Microphone Unmuted", "Shortcut Ctrl+Alt+Shift+M", nextMuted ? "rose" : "green");
      }
    };
    document.addEventListener(
      "focusin",
      (e) => {
        if (currentState.classicUi || currentState.mode !== "HUD_ACTIVE" && currentState.mode !== "OSK_ONLY") return;
        const appMount = document.getElementById("app-mount");
        if (appMount && e.target instanceof HTMLElement && appMount.contains(e.target)) {
          e.target.blur();
        }
      },
      true
    );
    document.addEventListener(
      "click",
      (e) => {
        if (!e.isTrusted || !currentState.classicUi || currentState.mode !== "HUD_ACTIVE") return;
        const target = e.target?.closest?.('[role="textbox"]');
        if (!target) return;
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const hasPad = Boolean(pads[0] || pads[1] || pads[2] || pads[3]);
        if (hasPad && !osk.isOpen()) {
          osk.open(target, {
            onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? "osk-start"),
            onClose: () => gamepad.restoreFocusByKey(null)
          });
        }
      },
      true
    );
    bridge.subscribe((snap) => {
      if (voiceDuckingEnabled) {
        const shouldDuck = Boolean(
          snap.inVoice && snap.participants.some((p) => !p.isSelf && p.isSpeaking) || snap.incomingCall
        );
        if (shouldDuck) {
          if (unduckTimer !== null) {
            window.clearTimeout(unduckTimer);
            unduckTimer = null;
          }
          if (!isDuckingActive) {
            isDuckingActive = true;
            void ipc.setVoiceDuckingActive(true);
          }
        } else if (isDuckingActive && unduckTimer === null) {
          unduckTimer = window.setTimeout(() => {
            unduckTimer = null;
            isDuckingActive = false;
            void ipc.setVoiceDuckingActive(false);
          }, 1500);
        }
      }
      renderAll();
    });
    window.addEventListener("couchcord:audio-prefs", (e) => {
      const detail = e.detail;
      if (!detail) return;
      if (typeof detail.pipPerfOverlay === "boolean") {
        pip.setPerfOverlayEnabled(detail.pipPerfOverlay);
      }
      if (typeof detail.voiceDucking === "boolean") {
        voiceDuckingEnabled = detail.voiceDucking;
        if (!voiceDuckingEnabled) {
          if (unduckTimer !== null) {
            window.clearTimeout(unduckTimer);
            unduckTimer = null;
          }
          if (isDuckingActive) {
            isDuckingActive = false;
            void ipc.setVoiceDuckingActive(false);
          }
        }
      }
    });
    bridge.start();
    gamepad.start();
    void ipc.getAppSettings().then((appSettings) => {
      if (appSettings) {
        hud.applyPersistedSettings(appSettings);
        pip.setPerfOverlayEnabled(Boolean(appSettings.pipPerfOverlay));
        voiceDuckingEnabled = Boolean(appSettings.voiceDucking);
      }
    });
    void ipc.spotifyGetState().then((sp) => {
      if (sp) {
        hud.setSpotifySnapshot(sp);
      }
    });
    void ipc.getState().then((initial) => {
      if (initial) {
        currentState = initial;
      }
      renderAll();
    });
  }
  bootstrap();
})();

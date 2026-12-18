(function () {
  'use strict';

  // =========================================================================
  // 1. Shared HTML Escaping & Storage Helpers
  // =========================================================================
  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/'/g, '&#39;');
  }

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
    } catch {}
  }

  // =========================================================================
  // 2. Web Audio Synthesizer (Zero External Assets)
  // =========================================================================
  /**
   * Zero-asset Web Audio API synthesizer for CouchCord console navigation SFX.
   */
  class ConsoleAudio {
    ctx= null;
    enabled = true;

    ensureContext() {
      if (typeof window === 'undefined') return null;
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ||
          (window).webkitAudioContext;
        if (Ctor) {
          this.ctx = new Ctor();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    playTone(
      freq,
      type = 'sine',
      duration = 0.08,
      vol = 0.05,
      delay = 0
    ) {
      if (!this.enabled) return;
      try {
        const ctx = this.ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration + 0.02);
      } catch {
        // Audio playback blocked before user gesture
      }
    }

    nav() {
      this.playTone(440, 'sine', 0.045, 0.028);
    }

    tab() {
      this.playTone(520, 'triangle', 0.06, 0.04);
      this.playTone(660, 'triangle', 0.06, 0.032, 0.03);
    }

    select() {
      this.playTone(587.33, 'sine', 0.07, 0.045);
      this.playTone(880, 'sine', 0.09, 0.045, 0.04);
    }

    joinVoice() {
      this.playTone(440, 'sine', 0.11, 0.06, 0);
      this.playTone(554.37, 'sine', 0.11, 0.06, 0.07);
      this.playTone(659.25, 'sine', 0.16, 0.07, 0.14);
    }

    leaveVoice() {
      this.playTone(587.33, 'sine', 0.1, 0.055, 0);
      this.playTone(440, 'sine', 0.14, 0.055, 0.08);
    }

    mute(isMuted) {
      if (isMuted) {
        this.playTone(480, 'triangle', 0.07, 0.045, 0);
        this.playTone(360, 'triangle', 0.09, 0.045, 0.05);
      } else {
        this.playTone(360, 'triangle', 0.07, 0.045, 0);
        this.playTone(520, 'triangle', 0.09, 0.045, 0.05);
      }
    }

    incomingCall() {
      this.playTone(587.33, 'sine', 0.1, 0.05, 0);
      this.playTone(783.99, 'sine', 0.12, 0.05, 0.09);
    }
  }

  const sfx = new ConsoleAudio();

  // =========================================================================
  // 3. Tauri IPC Bridge
  // =========================================================================
  let lastIpcError = '';

  async function invokeTauri(cmd, args) {
    lastIpcError = '';
    const invoker =
      window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
    if (!invoker) {
      lastIpcError = 'Tauri IPC bridge is unavailable';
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

  const ipc = {
    getLastError() {
      return lastIpcError;
    },
    setVoiceState(inVoice) {
      return invokeTauri('set_voice_state', { inVoice });
    },

    overlayPaintReady(generation) {
      return invokeTauri('overlay_paint_ready', { generation }).then(() => undefined);
    },

    setHudMode(mode) {
      return invokeTauri('set_hud_mode', { mode });
    },

    toggleClassicUi(enabled) {
      return invokeTauri('toggle_classic_ui', { enabled });
    },

    toggleMaximize() {
      return invokeTauri('toggle_hud_maximize');
    },

    quitApp() {
      return invokeTauri('quit_app').then(() => undefined);
    },

    getState() {
      return invokeTauri('get_couchcord_state');
    },

    getSystemSnapshot() {
      return invokeTauri('get_system_snapshot');
    },

    focusAppWindow(hwnd) {
      return invokeTauri('focus_app_window', { hwnd });
    },

    closeAppWindow(hwnd, force = false) {
      return invokeTauri('close_app_window', { hwnd, force });
    },

    launchOrFocusPlaynite() {
      return invokeTauri('launch_or_focus_playnite');
    },

    launchOrFocusLauncher(id) {
      return invokeTauri('launch_or_focus_launcher', { id });
    },

    refocusActiveGame() {
      return invokeTauri('refocus_active_game');
    },

    setDefaultAudioDevice(id) {
      return invokeTauri('set_default_audio_device', { id }).then(() => undefined);
    },
    setPreferredAudioDevice(isInput, id) {
      return invokeTauri('set_preferred_audio_device', { isInput, id }).then(() => undefined);
    },
    restorePreferredAudio() {
      return invokeTauri('restore_preferred_audio');
    },
    setAudioHijackGuard(enabled) {
      return invokeTauri('set_audio_hijack_guard', { enabled }).then(() => undefined);
    },
    setDisplayHdr(enabled) {
      return invokeTauri('set_display_hdr', { enabled });
    },
    setDisplayMode(width, height, refreshHz) {
      return invokeTauri('set_display_mode', { width, height, refreshHz });
    },
    confirmDisplayMode() {
      return invokeTauri('confirm_display_mode').then(() => undefined);
    },
    completeOnboarding() {
      return invokeTauri('complete_onboarding').then(() => undefined);
    },
    setEndpointVolume(kind, volume) {
      return invokeTauri('set_endpoint_volume', {
        isInput: kind === 'input',
        percent: volume
      }).then(() => undefined);
    },
    setEndpointMute(kind, muted) {
      return invokeTauri('set_endpoint_mute', {
        isInput: kind === 'input',
        muted
      }).then(() => undefined);
    },

    setBluetoothEnabled(enabled) {
      return invokeTauri('set_bluetooth_enabled', { enabled }).then(() => undefined);
    },

    toggleBluetoothDevice(id, connect) {
      return invokeTauri('toggle_bluetooth_device', { id, connect });
    },

    disconnectController() {
      return invokeTauri('disconnect_controller');
    },

    setWifiEnabled(enabled) {
      return invokeTauri('set_wifi_enabled', { enabled }).then(() => undefined);
    },

    connectWifi(ssid, password = null) {
      return invokeTauri('connect_wifi', { ssid, password: password ?? null });
    },

    systemPowerAction(action) {
      return invokeTauri('system_power_action', { action });
    },

    setAutostartEnabled(enabled) {
      return invokeTauri('set_autostart_enabled', { enabled });
    },

    resyncDs4windows() {
      return invokeTauri('resync_ds4windows');
    },

    setRamSettings(ramSaver, ecoSuspendMinutes) {
      return invokeTauri('set_ram_settings', { ramSaver, ecoSuspendMinutes }).then(
        () => undefined
      );
    },

    trimRamNow() {
      return invokeTauri('trim_ram_now');
    },

    getAppSettings() {
      return invokeTauri('get_app_settings');
    },

    setBgOpacity(bgOpacity) {
      return invokeTauri('set_bg_opacity', { bgOpacity }).then(() => undefined);
    },

    sendExternalText(text, pressEnter) {
      return invokeTauri('send_external_text', { text, pressEnter }).then(() => undefined);
    },

    setAutoOskEnabled(enabled) {
      return invokeTauri('set_auto_osk_enabled', { enabled });
    },

    spotifyLaunch() {
      return invokeTauri('spotify_launch');
    },

    spotifyUnload() {
      return invokeTauri('spotify_unload').then(() => undefined);
    },

    spotifyControl(action, value, num) {
      return invokeTauri('spotify_control', {
        action,
        value: value ?? null,
        num: typeof num === 'number' ? num : null
      }).then(() => undefined);
    },

    spotifyGetState() {
      return invokeTauri('spotify_get_state');
    },

    spotifySetClassic(enabled) {
      return invokeTauri('spotify_set_classic', { enabled });
    },

    setSpotifySettings(nowPlayingToast, autoUnloadMinutes) {
      return invokeTauri('set_spotify_settings', {
        nowPlayingToast,
        autoUnloadMinutes
      }).then(() => undefined);
    },

    setAppSessionVolume(pid, percent) {
      return invokeTauri('set_app_session_volume', { pid, percent });
    },

    setAppSessionMute(pid, muted) {
      return invokeTauri('set_app_session_mute', { pid, muted });
    },

    setGameChatBalance(balance) {
      return invokeTauri('set_game_chat_balance', { balance }).then(() => undefined);
    },

    setPipPerfOverlay(enabled) {
      return invokeTauri('set_pip_perf_overlay', { enabled });
    },

    setVoiceDuckingEnabled(enabled) {
      return invokeTauri('set_voice_ducking_enabled', { enabled });
    },

    setVoiceDuckingActive(active) {
      return invokeTauri('set_voice_ducking_active', { active }).then(() => undefined);
    },

    getGameLibrary(forceRefresh = false) {
      return invokeTauri('get_game_library', { forceRefresh });
    },

    getGameCovers(ids) {
      return invokeTauri('get_game_covers', { ids });
    },

    launchGame(launchUri) {
      return invokeTauri('launch_game', { launchUri });
    },

    setAirMouseEnabled(enabled) {
      return invokeTauri('set_air_mouse_enabled', { enabled });
    },

    forceKillActiveGame() {
      return invokeTauri('force_kill_active_game');
    }
  };

  // =========================================================================
  // 4. Discord DOM Bridge
  // =========================================================================
  const STORAGE_VC_CACHE = 'couchcord.vc_cache.v1';
  const STORAGE_PINNED_VC = 'couchcord.pinned_vc.v1';
  const STORAGE_VOLUME_CACHE = 'couchcord.vol_cache.v1';
  const STORAGE_MUTED_CACHE = 'couchcord.muted_cache.v1';
  const STORAGE_GROUP_MEMBERS_CACHE = 'couchcord.group_members.v1';
  const STORAGE_SERVERS_CACHE = 'couchcord.servers_cache.v1';
  const STORAGE_FRIENDS_CACHE = 'couchcord.friends_cache.v1';
  const STORAGE_FRIENDS_DIR_CACHE = 'couchcord.friends_dir.v1';
  const STORAGE_SELF_AUDIO_CACHE = 'couchcord.self_audio.v1';

  /** Collapses duplicated text spans like "FortniteFortnite" -> "Fortnite". */
  function deduplicateText(raw) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    const len = clean.length;
    if (len >= 4 && len % 2 === 0) {
      const half = len / 2;
      if (clean.slice(0, half).toLowerCase() === clean.slice(half).toLowerCase()) {
        return clean.slice(0, half).trim();
      }
    }
    const words = clean.split(' ');
    if (words.length >= 2 && words.length % 2 === 0) {
      const mid = words.length / 2;
      const first = words.slice(0, mid).join(' ');
      const second = words.slice(mid).join(' ');
      if (first.toLowerCase() === second.toLowerCase()) {
        return first;
      }
      // Handle Discord concatenating Display Name + Username (e.g. "haydude haydude_")
      const coreFirst = first.toLowerCase().replace(/[^a-z0-9]/g, '');
      const coreSecond = second.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (coreFirst.length >= 2 && coreFirst === coreSecond) {
        return second;
      }
    }
    return clean;
  }

  /** Parses `"Playing <Game>"` from subtext or aria-label and strips Discord status suffixes. */
  function extractActivityGame(raw) {
    const clean = deduplicateText(raw);
    if (!clean) return null;
    const match = clean.match(/\bplaying\s+(.+)/i);
    if (!match) return null;
    let game = match[1].trim();
    game = game
      .replace(
        /,\s*(online|idle|offline|do not disturb|dnd|invisible|direct message|group dm|unread|muted|\d+\s*unread|\d+\s*members?).*$/i,
        ''
      )
      .replace(/\s*[•·|]\s*.*$/, '')
      .replace(/\s+\bfor\s+\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|[smhd])\b.*$/i, '')
      .replace(/\s*[-–—]\s*\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|[smhd])\b.*$/i, '')
      .replace(/[,.;:\s]+$/, '')
      .trim();
    game = deduplicateText(game);
    return game || null;
  }

  const AVATAR_COLORS = [
    '#5865F2',
    '#23A55A',
    '#E11D48',
    '#D97706',
    '#0284C7',
    '#7C3AED',
    '#059669'
  ];

  function colorForKey(key) {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
      hash = (hash * 31 + key.charCodeAt(i)) | 0;
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  function initialsOf(name) {
    const clean = name.trim();
    if (!clean) return '??';
    const parts = clean.split(/[\s_.-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  const lastStorageJson = new Map();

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
      // Ignore storage quota errors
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
    return (
      a.callerName === b.callerName &&
      a.callerAvatarUrl === b.callerAvatarUrl &&
      a.subtitle === b.subtitle
    );
  }

  class DiscordDomBridge {
    observer= null;
    listeners = new Set();
    debounceTimer= null;
    pollTimer= null;
    speakingTimer= null;
    lastEmittedVoice= null;
    cachedVcs= readJsonMap(STORAGE_VC_CACHE);
    pinnedIds= readJsonMap(STORAGE_PINNED_VC);
    volumeCache= readJsonMap(STORAGE_VOLUME_CACHE);
    mutedUsersCache= readJsonMap(STORAGE_MUTED_CACHE);
    groupMembersCache= readJsonMap(STORAGE_GROUP_MEMBERS_CACHE);
    serversCache= readJsonStorage(STORAGE_SERVERS_CACHE, []);
    friendsCache= readJsonStorage(STORAGE_FRIENDS_CACHE, []);
    friendsDirectoryCache= readJsonStorage(STORAGE_FRIENDS_DIR_CACHE, []);
    activeFriendsFilter= 'recent';
    lastVcEntrySig = new Map();
    lastGroupMembersSig = new Map();
    dmSyncAttempted = false;
    started = false;
    everAuthenticated = false;
    overlayMode= 'HIDDEN';
    lastObservedDmPeers= null;
    dmVerifiedSoloId= null;
    dmHadRemotePeerForId= null;
    callPollTimer= null;
    friendsSyncTimer= null;
    directoryCallTimer= null;
    friendRequestTimer= null;
    friendPickerTimer= null;
    soundboardTimer= null;
    chatActionTimer= null;
    ownVolTimer= null;
    userVolTimers = new Map();
    watchingStream = false;
    activeStreamOwner= null;
    soundboardClipsCache= [];
    selfAudioCache= (() => {
      const raw = readJsonMap(STORAGE_SELF_AUDIO_CACHE);
      const st = raw.status;
      return {
        inputVol: typeof raw.inputVol === 'number' ? raw.inputVol : 100,
        outputVol: typeof raw.outputVol === 'number' ? raw.outputVol : 100,
        status: st === 'online' || st === 'idle' || st === 'dnd' || st === 'invisible' ? st : 'online',
        noiseSuppression: typeof raw.noiseSuppression === 'boolean' ? raw.noiseSuppression : null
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

      // Periodic fallback scrape (lightweight poll while hidden to save CPU/RAM)
      this.schedulePollTimer();
      this.scheduleSpeakingTimer();

      this.refreshNow();
    }

    syncObserver() {
      if (this.overlayMode === 'HIDDEN') {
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

      const target = document.getElementById('app-mount') || document.body;
      if (target) {
        this.observer.observe(target, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'aria-checked', 'aria-label']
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
        if (mode !== 'HIDDEN') {
          this.refreshNow();
        }
      }
    }

    schedulePollTimer() {
      if (this.pollTimer !== null) {
        window.clearInterval(this.pollTimer);
      }
      const intervalMs = this.overlayMode === 'HIDDEN' ? 2500 : 1500;
      this.pollTimer = window.setInterval(() => {
        if (this.overlayMode === 'HIDDEN') {
          this.refreshHiddenLight();
        } else {
          this.refreshNow();
        }
      }, intervalMs);
    }

    scheduleSpeakingTimer() {
      const shouldRun = this.snapshot.inVoice && this.overlayMode !== 'HIDDEN';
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
      const delayMs = this.overlayMode === 'PIP_VOICE' ? 45 : 90;
      this.debounceTimer = window.setTimeout(() => {
        this.debounceTimer = null;
        this.refreshNow();
      }, delayMs);
    }

    extractVoiceParticipantLabel(node) {
      const focusAria =
        node
          .querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')
          ?.getAttribute('aria-label')
          ?.trim() || '';
      const nodeAria = (node.getAttribute('aria-label') || '').trim();
      if (
        nodeAria.toLowerCase().includes('invite to voice') ||
        focusAria.toLowerCase().includes('invite to voice')
      ) {
        return '';
      }
      const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
      const aria = nodeAria || focusAria || tile?.getAttribute('aria-label') || '';
      const cleanedAria = aria
        .replace(/,\s*(speaking|muted|deafened|ringing|video|camera|streaming).*$/i, '')
        .split(',')[0]
        .trim();
      const raw =
        node.getAttribute('data-dnd-name') ||
        tile?.getAttribute('data-dnd-name') ||
        node.querySelector('[class*="overlayTitle"], [class*="username_"], [class*="name_"]')
          ?.textContent?.trim() ||
        tile?.querySelector('[class*="overlayTitle"], [class*="username_"], [class*="name_"]')
          ?.textContent?.trim() ||
        cleanedAria ||
        node.querySelector('img')?.getAttribute('alt')?.trim() ||
        '';
      const cleaned = deduplicateText(raw);
      if (cleaned.toLowerCase().includes('invite to voice')) {
        return '';
      }
      return cleaned;
    }

    isVoiceParticipantSpeaking(node) {
      const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
      const speakingEl =
        node.querySelector('[class*="avatarSpeaking"], [class*="speaking"]') ||
        tile?.querySelector('[class*="avatarSpeaking"], [class*="speaking"]');
      if (speakingEl) return true;

      const nodeClass = typeof node.className === 'string' ? node.className.toLowerCase() : '';
      const tileClass = tile && typeof tile.className === 'string' ? tile.className.toLowerCase() : '';
      if (
        nodeClass.includes('speaking') ||
        tileClass.includes('speaking') ||
        (node.getAttribute('aria-label') || '').toLowerCase().includes('speaking') ||
        (tile?.getAttribute('aria-label') || '').toLowerCase().includes('speaking')
      ) {
        return true;
      }

      const borderEl = node.querySelector('[class*="border_"]');
      if (borderEl) {
        const inlineShadow = borderEl.style.boxShadow || '';
        if (inlineShadow && inlineShadow !== 'none' && !inlineShadow.includes('rgba(0, 0, 0, 0)')) {
          return true;
        }
        if (!inlineShadow) {
          const computedShadow = window.getComputedStyle(borderEl).boxShadow || '';
          if (computedShadow && computedShadow !== 'none' && !computedShadow.includes('rgba(0, 0, 0, 0)')) {
            return true;
          }
        }
      }
      return false;
    }

    isVoiceParticipantStreaming(node, tile) {
      const streamSel =
        '[class*="live" i], [aria-label*="streaming" i], [aria-label*="go live" i], [data-icon*="screen"]';
      const nodeAria = (node.getAttribute('aria-label') || '').toLowerCase();
      const tileAria = (tile?.getAttribute('aria-label') || '').toLowerCase();
      return Boolean(
        nodeAria.includes('streaming') ||
          tileAria.includes('streaming') ||
          node.matches(streamSel) ||
          tile?.matches(streamSel) ||
          node.querySelector(streamSel) ||
          tile?.querySelector(streamSel)
      );
    }

    refreshSpeakingFast() {
      if (!this.snapshot.inVoice || this.snapshot.participants.length === 0) return;
      const nodes = document.querySelectorAll(
        '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callAvatarWrapper"], [class*="modeConnected"] ~ * [class*="voiceUser"], [class*="voiceUser"]'
      );
      if (nodes.length === 0) return;

      const speakingMap = new Map();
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
        if (typeof lookup !== 'boolean') return p;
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
      const isLoginRoute =
        window.location.pathname.startsWith('/login') ||
        window.location.pathname.startsWith('/register') ||
        Boolean(document.querySelector('input[name="email"]'));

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

      const changed =
        authenticated !== this.snapshot.authenticated ||
        inVoice !== this.snapshot.inVoice ||
        Boolean(this.snapshot.outgoingCallName) ||
        !sameIncomingCall(this.snapshot.incomingCall, incomingCall);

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
      const authenticated = this.detectAuthenticated();
      this.suppressQuestPromos();

      const selfInfo = this.scrapeSelfArea();
      this.scrapeActiveDmGroupMembers();
      const voiceState = this.scrapeVoiceConnection(selfInfo);
      const activeDmCall = this.scrapeActiveDmOngoingCall(selfInfo.name, voiceState.dmId);
      const friends =
        this.overlayMode === 'HIDDEN' ? this.friendsCache : this.scrapeFriends(activeDmCall);
      const incomingCall = this.scrapeIncomingCall(friends);
      const ongoingDmCalls = this.buildOngoingDmCalls(friends, activeDmCall, voiceState.dmId);

      const selfSpeaking =
        !selfInfo.muted && Boolean(voiceState.participants.find((p) => p.isSelf)?.isSpeaking);

      if (!voiceState.connected) {
        this.watchingStream = false;
        this.activeStreamOwner = null;
        document.documentElement.classList.remove('cc-stream-theater');
      }
      const isScreenSharing = Boolean(
        voiceState.connected && document.querySelector('[aria-label*="Stop Streaming" i]')
      );
      const isWatchingStream = Boolean(
        voiceState.connected &&
          (this.watchingStream ||
            document.documentElement.classList.contains('cc-stream-theater') ||
            document.querySelector('[aria-label*="Stop Watching" i]'))
      );
      const activeStreamOwner = isWatchingStream
        ? this.activeStreamOwner || voiceState.participants.find((p) => p.isStreaming)?.name || null
        : null;

      // While hidden in tray, skip heavy server/channel/message scraping to cut CPU/RAM wakeups
      if (this.overlayMode === 'HIDDEN') {
        const servers = this.serversCache;
        const activeServer = servers.find((s) => s.active);
        const aggregatedVcs = this.aggregateVoiceChannels(activeServer?.id ?? null, [], voiceState);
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
          voiceChannels: aggregatedVcs,
          textChannels: [],
          friends,
          friendsDirectory: this.friendsDirectoryCache,
          activeFriendsFilter: this.activeFriendsFilter,
          servers,
          activeChannelName: this.snapshot?.activeChannelName || 'general',
          activeServerName: activeServer?.name || 'Direct Messages',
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
        activeServerName: activeServer?.name || 'Direct Messages',
        messages
      };
    }

    suppressQuestPromos() {
      const panels = document.querySelector('[class*="panels_"], [class*="panels-"]');
      if (!panels) return;
      Array.from(panels.children).forEach((child) => {
        if (!(child instanceof HTMLElement)) return;
        if (
          child.querySelector(
            '[aria-label="Mute"], [aria-label="Unmute"], [aria-label="Deafen"], [aria-label="Undeafen"], [aria-label*="Disconnect" i], [aria-label*="Leave Call" i]'
          )
        ) {
          return;
        }
        const hasQuestLink = Boolean(
          child.querySelector('a[href*="/quest"], [class*="quest" i], [data-list-item-id*="quest" i]')
        );
        const txt = (child.textContent || '').trim();
        const looksLikeQuest =
          hasQuestLink || /\b(accept quest|claim reward|video quest|quest ends|start quest)\b/i.test(txt);
        if (looksLikeQuest && child.style.display !== 'none') {
          child.style.display = 'none';
          child.setAttribute('aria-hidden', 'true');
        }
      });
    }

    scrapeSelfArea() {
      const muteBtn =
        document.querySelector('[aria-label="Mute"], [aria-label="Unmute"]') ||
        document.querySelector('[aria-label="User area"] button[aria-checked][aria-label*="Mute" i]');
      const userPanel =
        document.querySelector('[aria-label="User area"]') ||
        muteBtn?.closest('[class*="container_"], [class*="container-"]') ||
        document.querySelector('[class*="panels_"], [class*="panels-"]');
      const deafenBtn =
        document.querySelector('[aria-label="Deafen"], [aria-label="Undeafen"]') ||
        userPanel?.querySelector('button[aria-checked][aria-label*="Deafen" i]');

      const muted = muteBtn
        ? muteBtn.getAttribute('aria-checked') === 'true' ||
          (muteBtn.getAttribute('aria-label') || '').toLowerCase().includes('unmute')
        : false;

      const deafened = deafenBtn
        ? deafenBtn.getAttribute('aria-checked') === 'true' ||
          (deafenBtn.getAttribute('aria-label') || '').toLowerCase().includes('undeafen')
        : false;

      const nameEl =
        userPanel?.querySelector(
          '[class*="nameTag"] [class*="username_"], [class*="panelTitleContainer"] [class*="title_"], [class*="title_"], [class*="username"]'
        ) ||
        userPanel?.querySelector('div[role="button"] span');
      const name = deduplicateText(nameEl?.textContent || '') || 'You';
      const avatarImg = userPanel?.querySelector('img[src*="avatars"], img[class*="avatar"]');
      const statusLabel = (
        userPanel?.querySelector('[aria-label*="Manage profile and status" i], [role="img"][aria-label]')?.getAttribute('aria-label') ||
        ''
      ).toLowerCase();
      let status= null;
      if (statusLabel.includes('do not disturb')) status = 'dnd';
      else if (statusLabel.includes('invisible') || statusLabel.includes('offline')) status = 'invisible';
      else if (statusLabel.includes('idle')) status = 'idle';
      else if (statusLabel.includes('online')) status = 'online';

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
        if (btn.getAttribute('aria-disabled') === 'true' || btn.disabled) {
          continue;
        }
        const aria = (btn.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        const text = (btn.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^cancel(\s+call)?$/i.test(aria) || /^cancel(\s+call)?$/i.test(text) || /\bcancel\s+call\b/i.test(aria)) {
          return btn;
        }
      }
      return null;
    }

    extractOutgoingCallTarget(
      callStage,
      selfName,
      dmId,
      channelName,
      ringingNodes = []
    ) {
      const selfLower = selfName.toLowerCase();
      const generic = new Set([
        '',
        'voice channel',
        'connected',
        'direct message',
        'private call',
        'calling',
        'ringing',
        'friend'
      ]);

      const cleanCandidate = (raw) => {
        const stripped = raw
          .replace(/,\s*(ringing|calling|invited|waiting|speaking|muted|deafened).*$/i, '')
          .replace(/^\s*(calling|ringing)\s+/i, '')
          .replace(/\s+(calling|ringing)\s*$/i, '')
          .trim();
        const deduped = deduplicateText(stripped);
        if (!deduped || deduped.toLowerCase() === selfLower || generic.has(deduped.toLowerCase())) {
          return '';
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
          const candidate = cleanCandidate(el.getAttribute('data-dnd-name') || el.textContent || '');
          if (candidate) return candidate;
        }
        const imgs = callStage.querySelectorAll('img[alt]');
        for (const img of Array.from(imgs)) {
          const candidate = cleanCandidate(img.getAttribute('alt') || '');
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

      if (window.location.pathname.startsWith('/channels/@me/')) {
        const headerTitle =
          document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() || '';
        const headerCandidate = cleanCandidate(headerTitle);
        if (headerCandidate) return headerCandidate;
      }

      return 'Friend';
    }

    scrapeVoiceConnection(selfInfo) {
      const disconnectBtn = document.querySelector(
        '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
      );
      const rtcPanel =
        document.querySelector('[class*="rtcConnectionStatus"]') ||
        disconnectBtn?.closest('[class*="container_"], [class*="container-"]') ||
        null;
      const callStage =
        this.overlayMode === 'HIDDEN'
          ? null
          : document.querySelector('[class*="voiceCallWrapper"], [class*="callContainer"]');

      const connected = Boolean(disconnectBtn || rtcPanel);
      if (!connected) {
        this.lastObservedDmPeers = null;
        this.dmVerifiedSoloId = null;

        let outgoingCallName = null;
        if (
          callStage &&
          !this.findJoinDmCallButton() &&
          !this.findIncomingCallControls()
        ) {
          const hasRingingRemote = Boolean(
            this.findCancelCallButton(callStage) ||
              callStage.querySelector(
                '[class*="ringing" i], [class*="calling" i], [aria-label*="ringing" i], [aria-label*="calling" i]'
              )
          );
          if (hasRingingRemote) {
            const dmMatch = window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
            outgoingCallName = this.extractOutgoingCallTarget(
              callStage,
              selfInfo.name,
              dmMatch?.[1] || '',
              ''
            );
          }
        }

        if (!outgoingCallName) {
          this.dmHadRemotePeerForId = null;
        }

        return {
          connected: false,
          channelId: '',
          guildId: '',
          dmId: '',
          channelName: '',
          serverName: '',
          outgoingCallName,
          participants: []
        };
      }

      let channelName = 'Voice Channel';
      let serverName = 'Connected';
      const subtextLink =
        rtcPanel?.querySelector(
          'a[href*="/channels/"], [class*="channel_"], [class*="subtext"]'
        ) ||
        rtcPanel
          ?.closest('[class*="container_"], [class*="container-"]')
          ?.querySelector('a[href*="/channels/"]') ||
        null;
      const subtextHref = subtextLink?.getAttribute('href') || '';
      if (subtextLink?.textContent) {
        const parts = subtextLink.textContent.split('/').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          channelName = deduplicateText(parts[0]) || parts[0];
          serverName = deduplicateText(parts.slice(1).join(' / ')) || parts.slice(1).join(' / ');
        } else if (parts.length === 1) {
          channelName = deduplicateText(parts[0]) || parts[0];
        }
      }

      const participants= [];
      const byName = new Map();

      const vcHrefMatch = subtextHref.match(/\/channels\/(\d+|@me)\/(\d+)/);
      let connectedGuildId = vcHrefMatch && vcHrefMatch[1] !== '@me' ? vcHrefMatch[1] : '';
      let connectedVcId = vcHrefMatch?.[2] || '';
      const connectedRow = document
        .querySelector('[class*="modeConnected"]')
        ?.closest('li, [class*="containerDefault"]');
      if (!connectedVcId && connectedRow) {
        const rowItem = connectedRow.querySelector('[data-list-item-id^="channels___"]');
        const rowId = rowItem?.getAttribute('data-list-item-id') || '';
        if (rowId.startsWith('channels___')) {
          connectedVcId = rowId.replace('channels___', '');
        }
      }
      if (!connectedGuildId) {
        const pathGuild = window.location.pathname.match(/\/channels\/(\d+)\//);
        if (pathGuild) connectedGuildId = pathGuild[1];
      }

      const connectedVcAnchor = connectedVcId
        ? document.querySelector(
            `[data-list-item-id="channels___${CSS.escape(connectedVcId)}"]`
          )
        : null;
      const connectedChannelContainer =
        (
          connectedVcAnchor ||
          document.querySelector('[class*="modeConnected"]') ||
          document.querySelector(
            '[data-list-item-id^="channels___"][aria-selected="true"]'
          )
        )?.closest('li, [class*="containerDefault"]') || null;

      const rawCallStageNodes = Array.from(
        document.querySelectorAll(
          '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callContainer"] [class*="callAvatarWrapper"], [class*="callAvatarWrapper"]'
        )
      );
      const ringingStageNodes = [];
      const callStageNodes = rawCallStageNodes.filter((node) => {
        const tile =
          node.closest(
            '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="callAvatarWrapper"]'
          ) || node;
        const aria = `${node.getAttribute('aria-label') || ''} ${tile.getAttribute('aria-label') || ''} ${
          node.querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')?.getAttribute('aria-label') || ''
        }`;
        const isRingingOrCalling =
          /\b(ringing|calling|invited|waiting)\b/i.test(aria) ||
          Boolean(
            node.querySelector('[class*="ringing" i], [class*="calling" i], [class*="pulsing" i], [class*="waiting" i]') ||
              tile.querySelector('[class*="ringing" i], [class*="calling" i], [class*="pulsing" i], [class*="waiting" i]')
          ) ||
          /(ringing|calling|pulsing)/i.test(`${node.className} ${tile.className}`);

        if (/\b(unavailable|disconnected|left)\b/i.test(aria)) {
          return false;
        }
        if (
          node.querySelector('[class*="unavailable" i], [class*="disconnected" i]') ||
          tile.querySelector('[class*="unavailable" i], [class*="disconnected" i]') ||
          /(unavailable|disconnected)/i.test(`${node.className} ${tile.className}`)
        ) {
          return false;
        }
        if (isRingingOrCalling) {
          ringingStageNodes.push(node);
          return false;
        }
        const avatarOpacityWrap = Array.from(node.querySelectorAll('div[style*="opacity"]')).find(
          (el) =>
            !String(el.className || '').includes('sprite') &&
            Boolean(el.querySelector('img, [class*="voiceAvatar"], [class*="focusTarget"]'))
        );
        if (avatarOpacityWrap && avatarOpacityWrap.style.opacity !== '') {
          const inlineOp = parseFloat(avatarOpacityWrap.style.opacity);
          if (Number.isFinite(inlineOp) && inlineOp < 0.72) {
            ringingStageNodes.push(node);
            return false;
          }
        }
        return true;
      });
      const channelVoiceNodes = connectedChannelContainer
        ? Array.from(connectedChannelContainer.querySelectorAll('[class*="voiceUser"]'))
        : [];
      const fallbackVoiceNodes =
        !connectedVcId && !connectedChannelContainer
          ? Array.from(document.querySelectorAll('[class*="voiceUser"]'))
          : [];
      const isDmCall =
        subtextHref.includes('/channels/@me/') ||
        (!connectedVcId && window.location.pathname.startsWith('/channels/@me/'));
      const userNodes =
        callStageNodes.length > 0 || connectedChannelContainer || isDmCall
          ? Array.from(new Set([...callStageNodes, ...channelVoiceNodes]))
          : fallbackVoiceNodes;

      userNodes.forEach((node) => {
        const label = this.extractVoiceParticipantLabel(node);
        const normKey = label.toLowerCase();
        if (!label) return;

        const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]');
        const avatarImg =
          node.querySelector('img[src*="avatars"], img[class*="avatar"], img') ||
          tile?.querySelector('img[src*="avatars"], img[class*="avatar"], img') ||
          null;
        const isSpeaking = this.isVoiceParticipantSpeaking(node);
        const isStreaming = this.isVoiceParticipantStreaming(node, tile);

        const muted = Boolean(
          node.querySelector('[aria-label*="Muted" i], [data-icon*="mic-off"], [class*="mute"]') ||
            tile?.querySelector('[aria-label*="Muted" i], [data-icon*="mic-off"], [class*="mute"]')
        );
        const deafened = Boolean(
          node.querySelector('[aria-label*="Deafened" i], [data-icon*="headphone-off"], [class*="deaf"]') ||
            tile?.querySelector('[aria-label*="Deafened" i], [data-icon*="headphone-off"], [class*="deaf"]')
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

        const member= {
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

      // Guarantee self entry appears in participants if connected and not already listed
      if (!participants.some((p) => p.isSelf)) {
        participants.unshift({
          id: 'user:self',
          name: selfInfo.name,
          initials: initialsOf(selfInfo.name),
          avatarUrl: selfInfo.avatarUrl,
          color: '#5865F2',
          muted: selfInfo.muted,
          deafened: selfInfo.deafened,
          isSpeaking: false,
          isSelf: true,
          volume: 100
        });
      }

      // DM Call Peer Tracking:
      // 1) When callContainer is mounted (`hasCallStage`), it is authoritative:
      //    - If remote peers are visible, cache them (`lastObservedDmPeers`) and clear `dmVerifiedSoloId`.
      //    - If only self is visible, mark `dmVerifiedSoloId = dmId` so they never ghost back.
      // 2) When unmounted (`!hasCallStage`), use `lastObservedDmPeers` or (only if not verified solo) `@me` RTC link / cache.
      const hasCallStage = Boolean(
        document.querySelector('[class*="callContainer"], [class*="voiceCallWrapper"]')
      );
      const dmMatch =
        subtextHref.match(/\/channels\/@me\/([^/?#]+)/) ||
        window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
      const dmId = dmMatch?.[1] || '';

      const addPeer = (rawPeerName, avatarUrl = null) => {
        const clean = deduplicateText(rawPeerName.replace(/^@/, ''));
        const norm = clean.toLowerCase();
        if (!clean || norm === selfInfo.name.toLowerCase() || byName.has(norm)) return;
        const id = `user:${norm}`;
        const member= {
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
        const liveRemotePeers = participants
          .filter((p) => !p.isSelf)
          .map((p) => ({ name: p.name, avatarUrl: p.avatarUrl }));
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
          const matchedFriend = dmId
            ? this.friendsCache.find((f) => f.id === dmId || f.href.endsWith(`/${dmId}`))
            : undefined;
          if (matchedFriend) {
            if (matchedFriend.isGroup && matchedFriend.groupMembers.length > 0) {
              matchedFriend.groupMembers.forEach((m) => addPeer(m));
            } else {
              addPeer(matchedFriend.name, matchedFriend.avatarUrl);
            }
          } else {
            const generic = new Set(['voice channel', 'connected', 'direct message', 'private call']);
            if (channelName && !generic.has(channelName.toLowerCase())) {
              addPeer(channelName);
            }
          }
        }
      }

      let outgoingCallName = null;
      if (this.overlayMode !== 'HIDDEN') {
        const hasRemotePeer = participants.some((p) => !p.isSelf);
        if (!hasRemotePeer && !this.findJoinDmCallButton() && !this.findIncomingCallControls()) {
          const hasRingingSignal = Boolean(
            ringingStageNodes.length > 0 ||
              this.findCancelCallButton(callStage) ||
              callStage?.querySelector(
                '[class*="ringing" i], [class*="calling" i], [aria-label*="ringing" i], [aria-label*="calling" i]'
              )
          );
          const isOutgoingDmRinging =
            isDmCall && hasCallStage && (!dmId || this.dmHadRemotePeerForId !== dmId);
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
        dmId: isDmCall ? dmId : '',
        channelName,
        serverName,
        outgoingCallName,
        participants
      };
    }

    findJoinDmCallButton() {
      const isInDmRoute = window.location.pathname.startsWith('/channels/@me/');
      const wrappers = Array.from(
        document.querySelectorAll('[class*="voiceCallWrapper"], [class*="callContainer"]')
      );

      const isJoinLabel = (raw) => {
        const clean = raw.replace(/\s+/g, ' ').trim().toLowerCase();
        if (!clean) return false;
        if (clean.includes('video') || clean.includes('camera') || clean.includes('server')) {
          return false;
        }
        return (
          clean === 'join call' ||
          clean === 'join voice' ||
          clean === 'join voice call' ||
          clean === 'join' ||
          clean.startsWith('join call')
        );
      };

      for (const wrap of wrappers) {
        if (
          !isInDmRoute &&
          !wrap.matches('[class*="voiceCallWrapper"]') &&
          !wrap.closest('[class*="voiceCallWrapper"]')
        ) {
          continue;
        }
        const btns = Array.from(wrap.querySelectorAll('button, [role="button"]'));
        for (const btn of btns) {
          if (btn.getAttribute('aria-disabled') === 'true' || (btn).disabled) {
            continue;
          }
          const aria = btn.getAttribute('aria-label') || '';
          const text = btn.textContent || '';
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
          if (btn.getAttribute('aria-disabled') === 'true' || (btn).disabled) {
            continue;
          }
          if (isJoinLabel(btn.getAttribute('aria-label') || '')) {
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
        if (btn.getAttribute('aria-disabled') === 'true' || (btn).disabled) {
          continue;
        }
        const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (aria.includes('video')) continue;
        return btn;
      }
      return null;
    }

    scrapeActiveDmOngoingCall(
      selfName,
      connectedDmId) {
      const dmMatch = window.location.pathname.match(/^\/channels\/@me\/(\d+)/);
      if (!dmMatch) return null;
      const dmId = dmMatch[1];
      if (connectedDmId && connectedDmId === dmId) return null;

      const joinBtn = this.findJoinDmCallButton();
      if (!joinBtn) return null;

      const stage =
        joinBtn.closest('[class*="voiceCallWrapper"], [class*="callContainer"]') ||
        document.querySelector('[class*="voiceCallWrapper"], [class*="callContainer"]');
      if (!stage) {
        return { dmId, participants: [] };
      }

      const participants= [];
      const seen = new Set();
      const selfLower = selfName.toLowerCase();
      const nodes = stage.querySelectorAll(
        '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="participant_"], [class*="callAvatarWrapper"]'
      );

      nodes.forEach((node) => {
        const tile =
          node.closest(
            '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="callAvatarWrapper"]'
          ) || node;
        const aria = `${node.getAttribute('aria-label') || ''} ${tile.getAttribute('aria-label') || ''}`;
        if (/\b(ringing|calling|invited|waiting|unavailable|disconnected|left)\b/i.test(aria)) {
          return;
        }
        if (
          node.querySelector('[class*="ringing" i], [class*="calling" i], [class*="unavailable" i], [class*="disconnected" i]') ||
          /(ringing|calling|unavailable|disconnected)/i.test(`${node.className} ${tile.className}`)
        ) {
          return;
        }
        const avatarOpacityWrap = Array.from(node.querySelectorAll('div[style*="opacity"]')).find(
          (el) =>
            !String(el.className || '').includes('sprite') &&
            Boolean(el.querySelector('img, [class*="voiceAvatar"], [class*="focusTarget"]'))
        );
        if (avatarOpacityWrap && avatarOpacityWrap.style.opacity !== '') {
          const inlineOp = parseFloat(avatarOpacityWrap.style.opacity);
          if (Number.isFinite(inlineOp) && inlineOp < 0.72) {
            return;
          }
        }

        const label = this.extractVoiceParticipantLabel(node);
        const norm = label.toLowerCase();
        if (!label || norm === selfLower || seen.has(norm)) return;
        seen.add(norm);
        const avatarImg =
          node.querySelector('img[src*="avatars"], img[class*="avatar"], img') ||
          tile.querySelector('img[src*="avatars"], img[class*="avatar"], img') ||
          null;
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

    buildOngoingDmCalls(
      friends,
      activeDmCall,
      connectedDmId) {
      const calls= [];
      const seenDmIds = new Set();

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
          href: fr.href || (dmId ? `/channels/@me/${dmId}` : ''),
          isGroup: fr.isGroup,
          participants: fr.callParticipants || []
        });
      }

      if (activeDmCall && !seenDmIds.has(activeDmCall.dmId) && activeDmCall.dmId !== connectedDmId) {
        const headerTitle =
          document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() ||
          activeDmCall.participants.map((p) => p.name).join(', ') ||
          'DM Call';
        const cleanName = deduplicateText(headerTitle) || 'DM Call';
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
          const aria = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
          const text = (btn.textContent || '').trim().toLowerCase();
          if (labels.some((lbl) => aria === lbl || aria.startsWith(`${lbl} `) || text === lbl)) {
            return btn;
          }
        }
        return null;
      };

      for (const container of containers) {
        const acceptBtn = matchButton(container, ['join call', 'accept', 'answer', 'join']);
        const declineBtn = matchButton(container, ['decline', 'dismiss', 'ignore']);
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
        if (!el) return '';
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const text = (node.textContent || '').trim();
          if (text) return text;
          node = walker.nextNode();
        }
        return (el.textContent || '').split(/\r?\n/)[0]?.trim() || '';
      };

      const nameEl = container.querySelector(
        '[class*="displayName"], [class*="globalName"], [class*="nickname"], [class*="title_"], [class*="header_"], [class*="name_"], [class*="username_"], h2, h3'
      );
      const rawName =
        container.getAttribute('data-dnd-name') ||
        container.querySelector('[data-dnd-name]')?.getAttribute('data-dnd-name') ||
        extractFirstLeafName(nameEl) ||
        container.querySelector('img')?.getAttribute('alt')?.trim() ||
        '';

      const cleanedRaw = rawName
        .replace(/incoming\s*(voice|video)?\s*call\.*/i, '')
        .replace(/\bis\s+calling\b.*$/i, '')
        .replace(/\s*\([^)]+\)\s*$/, '')
        .replace(/\s+@\S+\s*$/, '')
        .trim();
      let cleanedName = deduplicateText(cleanedRaw);

      const generic = new Set(['', 'incoming call', 'incoming voice call', 'incoming video call', 'calling']);
      let callerName = !generic.has(cleanedName.toLowerCase()) ? cleanedName : '';

      // If Discord still concatenated DisplayName + username, match known friend prefix
      if (callerName) {
        const lowerCaller = callerName.toLowerCase();
        const prefixFriend = friends.find(
          (f) => f.name.length >= 2 && lowerCaller.startsWith(f.name.toLowerCase()) && lowerCaller.length > f.name.length
        );
        if (prefixFriend) {
          callerName = prefixFriend.name;
        }
      }

      let callerAvatarUrl=
        container.querySelector(
          'img[src*="avatars"], img[src*="channel-icons"], img[class*="avatar"], img'
        )?.src || null;

      if (!callerName) {
        const linkHref = container.querySelector('a[href*="/channels/@me/"]')?.getAttribute('href') || '';
        const dmMatch =
          linkHref.match(/\/channels\/@me\/([^/?#]+)/) ||
          window.location.pathname.match(/\/channels\/@me\/([^/?#]+)/);
        const dmId = dmMatch?.[1] || '';
        const matched = dmId
          ? friends.find((f) => f.id === dmId || f.href.endsWith(`/${dmId}`))
          : undefined;
        if (matched) {
          callerName = matched.name;
          if (!callerAvatarUrl) callerAvatarUrl = matched.avatarUrl;
        }
      }

      if (!callerName) {
        const aria = container.getAttribute('aria-label') || '';
        const cleanedAria = aria.replace(/incoming\s*(voice|video)?\s*call\.*/i, '').trim();
        callerName = deduplicateText(cleanedAria) || 'Friend';
      }

      const subtitleText =
        container.querySelector('[class*="subtitle"], [class*="subtext"]')?.textContent?.trim() ||
        '';
      const isDescriptiveSubtitle = /\b(call|video|group|ringing)\b/i.test(subtitleText);
      const subtitle = isDescriptiveSubtitle ? subtitleText : 'Incoming Voice Call';

      return {
        callerName,
        callerInitials: initialsOf(callerName),
        callerAvatarUrl,
        callerColor: colorForKey(callerName),
        subtitle
      };
    }

    answerIncomingCall() {
      const controls = this.findIncomingCallControls();
      if (!controls) return false;
      controls.acceptBtn.click();
      window.setTimeout(() => this.refreshNow(), 250);
      return true;
    }

    declineIncomingCall() {
      const controls = this.findIncomingCallControls();
      if (!controls) return false;
      controls.declineBtn.click();
      window.setTimeout(() => this.refreshNow(), 200);
      return true;
    }

    scrapeServers() {
      const items= [];
      const seenIds = new Set();
      const navRoot =
        document.querySelector('[data-list-id="guildsnav"]') ||
        document.querySelector('[aria-label*="Servers" i]') ||
        document;

      const candidates = navRoot.querySelectorAll(
        '[data-list-item-id^="guildsnav___"], [role="treeitem"], [data-dnd-name], a[href*="/channels/"]'
      );

      const ignoredIds = new Set([
        'home',
        'create-join-button',
        'guild-discover-button',
        'app-directory',
        'download-apps',
        'app-download-button',
        'guild-download-apps',
        'online-friends',
        'nitro',
        'shop'
      ]);

      candidates.forEach((node) => {
        const listId = node.getAttribute('data-list-item-id') || '';
        const anchor =
          node.tagName === 'A'
            ? (node)
            : node.querySelector('a[href*="/channels/"]');
        const href = anchor?.getAttribute('href') || '';
        const img = node.querySelector('img');
        const imgSrc = img?.getAttribute('src') || '';

        const idMatch =
          listId.match(/^guildsnav___(\d{15,22})$/) ||
          href.match(/\/channels\/(\d{15,22})/) ||
          imgSrc.match(/\/icons\/(\d{15,22})\//);

        const fallbackGuildId =
          !idMatch && listId.startsWith('guildsnav___')
            ? listId.replace('guildsnav___', '')
            : null;

        const guildId = idMatch
          ? idMatch[1]
          : fallbackGuildId && !ignoredIds.has(fallbackGuildId)
          ? fallbackGuildId
          : null;

        if (!guildId) return;
        if (seenIds.has(guildId)) return;
        seenIds.add(guildId);

        const rawLabel =
          node.getAttribute('data-dnd-name') ||
          node.closest('[data-dnd-name]')?.getAttribute('data-dnd-name') ||
          node.getAttribute('aria-label') ||
          node.querySelector('[aria-label]')?.getAttribute('aria-label') ||
          img?.getAttribute('alt') ||
          node.querySelector('[class*="acronym_"]')?.textContent ||
          '';

        const name =
          rawLabel
            .replace(/,\s*\d+\s*unread.*/i, '')
            .replace(/,\s*unread.*/i, '')
            .replace(/,\s*\d+\s*mentions?.*/i, '')
            .trim() || `Server ${guildId.slice(-4)}`;

        const wrapper = node.closest('[class*="listItem"]') || node.parentElement;
        const pill = wrapper?.querySelector('[class*="pill"] span');
        const pillH = pill ? parseFloat(getComputedStyle(pill).height || '0') : 0;
        const active =
          node.getAttribute('aria-selected') === 'true' ||
          pillH >= 32 ||
          window.location.pathname.includes(`/channels/${guildId}`);

        const unread =
          rawLabel.toLowerCase().includes('unread') ||
          Boolean(wrapper?.querySelector('[class*="numberBadge"], [class*="iconBadge"]'));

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

      const memberPane =
        document.querySelector('[aria-label="Members"]') ||
        document.querySelector('[class*="members_"], [class*="membersWrap_"]');
      if (!memberPane) return;

      const names= [];
      const seen = new Set();
      memberPane
        .querySelectorAll(
          '[class*="member_"] [class*="name_"], [class*="member_"] [class*="username_"], [role="listitem"] [class*="username"]'
        )
        .forEach((el) => {
          const text = el.textContent?.trim() || '';
          if (!text || seen.has(text)) return;
          seen.add(text);
          names.push(text);
        });

      if (names.length >= 2) {
        const sig = names.join('\n');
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

      const rowAria = node.getAttribute('aria-label') || '';
      if (/\b(active call|ongoing call|in a call|join call|incoming call|ringing)\b/i.test(rowAria)) {
        return true;
      }

      const labelledEls = node.querySelectorAll('[aria-label]');
      for (const el of Array.from(labelledEls)) {
        if (el.closest('[class*="subText"], [class*="closeButton"]')) continue;
        const aria = el.getAttribute('aria-label') || '';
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

      const svgs = node.querySelectorAll('svg');
      for (const svg of Array.from(svgs)) {
        if (svg.closest('[class*="avatar"], [class*="subText"], [class*="closeButton"], [aria-label*="Close" i]')) {
          continue;
        }
        const rect = svg.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const style = window.getComputedStyle(svg);
        const colorStr = style.color || style.fill || '';
        const m = colorStr.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
        if (m) {
          const r = Number(m[1]);
          const g = Number(m[2]);
          const b = Number(m[3]);
          const a = m[4] !== undefined ? Number(m[4]) : 1;
          if (a > 0 && g >= 120 && g > r + 35 && g > b + 20) {
            return true;
          }
        }
      }

      return false;
    }

    scrapeFriends(
      activeDmCall = null
    ) {
      const friends= [];
      const seen = new Set();
      const dmNodes = document.querySelectorAll(
        '[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]'
      );

      dmNodes.forEach((node) => {
        const anchor =
          node.tagName === 'A'
            ? (node)
            : node.querySelector('a[href^="/channels/@me/"]');
        const href = anchor?.getAttribute('href') || '';
        const id =
          node.getAttribute('data-list-item-id') ||
          href.split('/').pop() ||
          '';
        if (!id || seen.has(id) || href === '/channels/@me') return;
        seen.add(id);

        const titleText =
          node.querySelector('[class*="name_"], [class*="overflow"]')?.textContent?.trim() || '';
        const rawLabel =
          node.getAttribute('aria-label') ||
          anchor?.getAttribute('aria-label') ||
          '';

        // Preserve comma-separated Group DM member lists (do not truncate at first comma)
        const cleanedAria = rawLabel
          .replace(/,\s*\d+\s*members?.*$/i, '')
          .replace(/,\s*\d+\s*unread.*$/i, '')
          .replace(/,\s*unread.*$/i, '')
          .replace(/,\s*(direct message|group dm|online|offline|idle|do not disturb|dnd|muted).*$/i, '')
          .trim();

        const name = titleText || cleanedAria;
        const lowerName = name.toLowerCase();
        if (
          !name ||
          lowerName === 'friends' ||
          lowerName === 'nitro' ||
          lowerName === 'shop' ||
          lowerName === 'quests' ||
          lowerName === 'quest'
        ) {
          return;
        }

        const img = node.querySelector(
          'img[src*="avatars"], img[src*="channel-icons"], img[class*="avatar"]'
        );
        const activityLeaf = node.querySelector('[class*="subText"] [class*="activityText"], [class*="subText"] [class*="text_"], [class*="subText"] strong');
        const rawSubtext =
          activityLeaf?.textContent?.trim() ||
          node.querySelector('[class*="subText"]')?.textContent?.trim() ||
          '';
        const subtext = deduplicateText(rawSubtext);
        const lower = `${rawLabel} ${subtext}`.toLowerCase();

        const memberMatch = `${subtext} ${rawLabel}`.match(/\b(\d+)\s*members?\b/i);
        const memberCount = memberMatch ? Number(memberMatch[1]) : null;
        const hasCommaNames = name.includes(',');
        const isGroup =
          Boolean(memberCount && memberCount >= 2) ||
          hasCommaNames ||
          lower.includes('group dm') ||
          Boolean(img?.src?.includes('channel-icons'));

        const cacheKey = href || id;
        let groupMembers = this.groupMembersCache[cacheKey] || [];
        if (groupMembers.length === 0 && hasCommaNames) {
          groupMembers = name
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
        }

        let status= 'online';
        if (lower.includes('playing ') || lower.includes('in voice')) status = 'ingame';
        else if (lower.includes('idle')) status = 'idle';
        else if (lower.includes('do not disturb') || lower.includes('dnd')) status = 'dnd';
        else if (lower.includes('offline')) status = 'offline';

        const unread =
          lower.includes('unread') ||
          Boolean(node.querySelector('[class*="numberBadge"], [class*="unread"]'));

        const activityGame = extractActivityGame(subtext) || extractActivityGame(rawLabel);

        const nodeDmId = this.extractDmIdFromTarget(href || id);
        const matchesOpenDmCall = Boolean(
          activeDmCall && nodeDmId && activeDmCall.dmId === nodeDmId
        );
        const activeCall = matchesOpenDmCall || this.hasOngoingDmCallSignal(node, subtext);
        const callParticipants = matchesOpenDmCall ? activeDmCall?.participants : undefined;

        friends.push({
          id,
          name,
          initials: initialsOf(name),
          avatarUrl: img?.src || null,
          color: colorForKey(name),
          status,
          statusText: activeCall
            ? callParticipants && callParticipants.length > 0
              ? `In Call • ${callParticipants.length} active`
              : 'Ongoing Call'
            : isGroup
            ? memberCount
              ? `Group DM • ${memberCount} Members`
              : 'Group DM'
            : subtext || (status === 'offline' ? 'Offline' : status === 'idle' ? 'Idle' : 'Online'),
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

      // Preserve Discord's chronological DM sidebar order (most recent conversations first)
      if (friends.length > 0) {
        this.friendsCache = friends;
        writeJsonStorage(STORAGE_FRIENDS_CACHE, friends);
        return friends;
      }
      return this.friendsCache;
    }

    scrapeActiveServerTextChannels(activeServer) {
      if (!activeServer) return [];
      const results= [];
      const channelNodes = document.querySelectorAll(
        '[data-list-item-id^="channels___"]'
      );

      channelNodes.forEach((node) => {
        const listId = node.getAttribute('data-list-item-id') || '';
        const channelId = listId.replace('channels___', '');
        const label = node.getAttribute('aria-label') || '';
        const lowerLabel = label.toLowerCase();
        if (
          !channelId ||
          listId.includes('upcoming-events') ||
          lowerLabel.includes('(category)')
        ) {
          return;
        }
        const isVoice =
          lowerLabel.includes('voice channel') ||
          Boolean(node.querySelector('[data-icon="audio"], svg[class*="icon_"] path[d*="M11.383"]'));

        if (isVoice) return;

        const nameEl = node.querySelector('[class*="name_"], [class*="channelName"]');
        const cleanName =
          nameEl?.textContent?.trim() ||
          label.replace(/,\s*(text channel|unread).*/i, '').trim() ||
          'channel';

        results.push({
          id: channelId,
          guildId: activeServer.id,
          name: cleanName.replace(/^#/, ''),
          active:
            node.getAttribute('aria-selected') === 'true' ||
            window.location.pathname.endsWith(`/${channelId}`),
          unread: label.toLowerCase().includes('unread')
        });
      });

      return results.slice(0, 14);
    }

    scrapeActiveServerVoiceChannels(
      activeServer,
      connectedChannelId = ''
    ) {
      if (!activeServer) return [];
      const results= [];
      const channelNodes = document.querySelectorAll(
        '[data-list-item-id^="channels___"]'
      );

      channelNodes.forEach((node) => {
        const listId = node.getAttribute('data-list-item-id') || '';
        const channelId = listId.replace('channels___', '');
        const label = node.getAttribute('aria-label') || '';
        const lowerLabel = label.toLowerCase();
        if (
          !channelId ||
          listId.includes('upcoming-events') ||
          lowerLabel.includes('(category)')
        ) {
          return;
        }
        const isVoice =
          lowerLabel.includes('voice channel') ||
          Boolean(node.querySelector('[data-icon="audio"], svg[class*="icon_"] path[d*="M11.383"]'));

        if (!isVoice) return;

        const nameEl = node.querySelector('[class*="name_"], [class*="channelName"]');
        const cleanName =
          nameEl?.textContent?.trim() ||
          label.replace(/,\s*voice channel.*/i, '').trim() ||
          'Voice Room';

        const container = node.closest('[class*="containerDefault"], li') || node.parentElement;
        const members= [];
        const seenVcNames = new Set();
        container?.querySelectorAll('[class*="voiceUser"]').forEach((u) => {
          if ((u.getAttribute('aria-label') || '').toLowerCase().includes('invite to voice')) {
            return;
          }
          const rawUName =
            u.getAttribute('data-dnd-name') ||
            u.querySelector('[class*="username_"], [class*="name_"]')?.textContent?.trim() ||
            '';
          const uName = deduplicateText(rawUName);
          const norm = uName.toLowerCase();
          if (!uName || norm.includes('invite to voice') || seenVcNames.has(norm)) return;
          seenVcNames.add(norm);
          const avatarImg = u.querySelector('img');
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

        const joined =
          node.getAttribute('aria-selected') === 'true' ||
          Boolean(container?.querySelector('[class*="modeConnected"], [class*="selected"]')) ||
          (connectedChannelId !== '' && channelId === connectedChannelId);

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

    aggregateVoiceChannels(
      activeGuildId,
      activeChannels,
      voiceState) {
      const merged = new Map();
      const activeConnId = voiceState.connected ? voiceState.channelId : '';

      const normalizeVc = (vc) => {
        const isJoined = Boolean(
          voiceState.connected &&
            ((activeConnId && vc.id === activeConnId) ||
              (!activeConnId && vc.joined))
        );
        const members =
          isJoined && voiceState.participants.length > 0
            ? voiceState.participants
            : vc.members;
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

      // Guarantee a connected server VC remains visible in Voice Hub & Servers even if
      // its server wasn't previously cached (e.g. while browsing @me).
      if (voiceState.connected && activeConnId && voiceState.guildId && !merged.has(activeConnId)) {
        const guild = this.serversCache.find((s) => s.id === voiceState.guildId);
        const guildName = guild?.name || voiceState.serverName || 'Connected Server';
        merged.set(activeConnId, {
          id: activeConnId,
          guildId: voiceState.guildId || guild?.id || '',
          guildName,
          guildShort: guild?.short || initialsOf(guildName),
          guildColor: guild?.color || colorForKey(voiceState.guildId || guildName),
          name: voiceState.channelName || 'Voice Channel',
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
      const headerTitle =
        document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() ||
        'general';

      const messages = [];
      const rows = Array.from(
        document.querySelectorAll('[id^="chat-messages-"], li[class*="messageListItem"]')
      ).slice(-24);

      let lastAuthor = 'Member';
      let lastAvatar = null;

      rows.forEach((row, idx) => {
        const foundAuthor =
          Array.from(row.querySelectorAll('[class*="username_"]')).find(
            (el) => !el.closest('[class*="repliedMessage"]')
          )?.textContent?.trim() || '';
        const foundAvatar =
          Array.from(
            row.querySelectorAll('img[class*="avatar"], img[src*="avatars"]')
          ).find((el) => !el.closest('[class*="repliedMessage"]'))?.src || null;

        if (foundAuthor) {
          lastAuthor = foundAuthor;
          lastAvatar = foundAvatar;
        }

        const replyEl = row.querySelector('[class*="repliedMessage"]');
        const replyToAuthor = replyEl
          ? replyEl
              .querySelector('[class*="username_"], [class*="name_"]')
              ?.textContent?.replace(/^@/, '')
              .trim() || null
          : null;
        const replyToText = replyEl
          ? replyEl
              .querySelector(
                '[class*="repliedTextContent_"], [class*="repliedTextPreview_"], [class*="markup_"]'
              )
              ?.textContent?.trim() || null
          : null;

        const time = row.querySelector('time')?.textContent?.trim() || '';
        const contentEl =
          row.querySelector('[id^="message-content-"]') ||
          Array.from(row.querySelectorAll('[class*="markup_"]')).find(
            (el) => !el.closest('[class*="repliedMessage"]')
          );
        const text = contentEl?.textContent?.trim() || '';

        const imageUrls = [];
        const seenImages = new Set();
        const imgNodes = row.querySelectorAll(
          'img[src*="attachments"], img[src*="media.discordapp"], [class*="imageWrapper"] img'
        );
        for (const img of Array.from(imgNodes)) {
          if (img.closest('[class*="repliedMessage"]')) continue;
          const src = (img.currentSrc || img.src || '').trim();
          if (
            !src ||
            src.startsWith('data:image/gif') ||
            src.includes('/avatars/') ||
            src.includes('/emojis/') ||
            seenImages.has(src)
          ) {
            continue;
          }
          seenImages.add(src);
          imageUrls.push(src);
          if (imageUrls.length >= 3) break;
        }

        const reactions = [];
        const reactionNodes = row.querySelectorAll('[class*="reaction_"]');
        for (const r of Array.from(reactionNodes)) {
          const cls = typeof r.className === 'string' ? r.className.toLowerCase() : '';
          const aria = r.getAttribute('aria-label') || '';
          if (cls.includes('reactionbtn') || /add reaction/i.test(aria)) continue;
          const emoji =
            r.querySelector('img')?.getAttribute('alt')?.trim() ||
            r.querySelector('[class*="emoji"]')?.textContent?.trim() ||
            '';
          const countRaw =
            r.querySelector('[class*="reactionCount_"]')?.textContent?.trim() ||
            aria.match(/\b(\d+)\b/)?.[1] ||
            '';
          const count = parseInt(countRaw, 10);
          if (!emoji || !Number.isFinite(count) || count <= 0) continue;
          const selfReacted =
            cls.includes('reactionme') ||
            r.getAttribute('aria-pressed') === 'true' ||
            aria.toLowerCase().includes('you reacted') ||
            Boolean(r.closest('[class*="reactionMe"]'));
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
          ...(imageUrls.length > 0 ? { imageUrls } : {}),
          ...(reactions.length > 0 ? { reactions } : {})
        });
      });

      return { channelName: headerTitle, messages };
    }

    // --------------------------------------------------------------------------
    // Programmatic Discord Actions
    // --------------------------------------------------------------------------
    joinVoiceChannel(channelId, guildId) {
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
      return (
        document.querySelector(
          `[data-list-item-id="guildsnav___${CSS.escape(guildId)}"]`
        ) ||
        document.querySelector(`a[href*="/channels/${CSS.escape(guildId)}"]`) ||
        document
          .querySelector(`img[src*="/icons/${CSS.escape(guildId)}/"]`)
          ?.closest('[role="treeitem"], [data-dnd-name], [class*="blobContainer"], a') ||
        null
      );
    }

    selectServer(guildId) {
      const guildNode = this.findGuildElement(guildId);
      if (!guildNode) return false;
      guildNode.click();
      window.setTimeout(() => this.refreshNow(), 220);
      window.setTimeout(() => this.refreshNow(), 600);
      window.setTimeout(() => this.refreshNow(), 1150);
      return true;
    }

    selectTextChannel(channelId, guildId) {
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
          document
            .querySelector(`[data-list-item-id="channels___${CSS.escape(channelId)}"]`)
            ?.click();
          window.setTimeout(() => this.refreshNow(), 300);
        }, 350);
        return true;
      }
      return false;
    }

    openDiscordSettings() {
      const btn = document.querySelector('[aria-label="User Settings"]');
      if (!btn) return false;
      btn.click();
      return true;
    }

    ensureDmsLoaded(force = false) {
      const hasLiveDms = Boolean(
        document.querySelector('[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]')
      );
      if (hasLiveDms) return;
      if (!force && this.dmSyncAttempted) return;
      this.dmSyncAttempted = true;

      const homeBtn =
        document.querySelector('[data-list-item-id="guildsnav___home"]') ||
        document.querySelector('a[href="/channels/@me"]');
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
      return /^\d{15,22}$/.test(friendIdOrHref) ? friendIdOrHref : '';
    }

    isOnDmRoute(dmId) {
      if (!dmId) return window.location.pathname.startsWith('/channels/@me/');
      return window.location.pathname.endsWith(`/${dmId}`);
    }

    openDm(friendIdOrHref) {
      const findTarget = () =>
        document.querySelector(`[data-list-item-id="${CSS.escape(friendIdOrHref)}"]`) ||
        document.querySelector(`a[href="${CSS.escape(friendIdOrHref)}"]`);

      const target = findTarget();
      if (target) {
        target.click();
        window.setTimeout(() => this.refreshNow(), 250);
        window.setTimeout(() => this.refreshNow(), 600);
        return true;
      }

      // If Discord is currently viewing a server, jump to @me first, then open the DM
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

        const settled = (onRoute && (alreadyOnDm || elapsed >= 360)) || elapsed >= 720;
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
      const btn = document.querySelector('[aria-label="Mute"], [aria-label="Unmute"]');
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 120);
      return true;
    }

    toggleSelfDeafen() {
      const btn = document.querySelector('[aria-label="Deafen"], [aria-label="Undeafen"]');
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 120);
      return true;
    }

    findCallEndButton(preferCancel) {
      const stage = document.querySelector('[class*="callContainer"], [class*="voiceCallWrapper"]');
      if (stage) {
        const cancelInStage =
          this.findCancelCallButton(stage) ||
          stage.querySelector(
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
      const btn = this.findCallEndButton(true);
      if (!btn) return false;
      btn.click();
      window.setTimeout(() => this.refreshNow(), 150);
      window.setTimeout(() => this.refreshNow(), 450);
      return true;
    }

    disconnectVoice() {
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
        const text = (el.textContent || el.getAttribute('aria-label') || '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        if (!text) continue;
        if (tab === 'online' && (text === 'online' || /^online\s*\d+$/.test(text))) return el;
        if (tab === 'all' && (text === 'all' || /^all\s*\d+$/.test(text))) return el;
        if (tab === 'pending' && (text === 'pending' || /^pending\s*\d+$/.test(text))) return el;
        if (tab === 'add' && (text === 'add friend' || text.includes('add friend'))) return el;
      }
      return null;
    }

    getActiveFriendsTabFromDom() {
      const selected = Array.from(
        document.querySelectorAll('[role="tab"][aria-selected="true"]')
      );
      for (const el of selected) {
        const text = (el.textContent || el.getAttribute('aria-label') || '')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        if (text === 'online' || /^online\s*\d+$/.test(text)) return 'online';
        if (text === 'all' || /^all\s*\d+$/.test(text)) return 'all';
        if (text === 'pending' || /^pending\s*\d+$/.test(text)) return 'pending';
      }
      return null;
    }

    navigateToFriendsView() {
      if (this.findFriendsTab('online') || this.findFriendsTab('all') || this.findFriendsTab('pending')) {
        return true;
      }
      const friendsNav =
        document.querySelector('[data-list-item-id="guildsnav___online-friends"]') ||
        document.querySelector('a[href="/channels/@me"]') ||
        document.querySelector('[data-list-item-id="guildsnav___home"]');
      if (friendsNav) {
        friendsNav.click();
        return true;
      }
      return false;
    }

    extractDirectoryRowIdentity(row) {
      const rawListId = row.getAttribute('data-list-item-id') || '';
      const strippedId = rawListId.replace(/^people-list-/i, '').trim();

      const discEl = row.querySelector(
        '[class*="discriminator_"], [class*="usernameTag_"], [class*="handle_"]'
      );
      const username = discEl?.textContent?.replace(/^@/, '').trim() || '';

      const nameEl = row.querySelector(
        '[class*="username_"], [class*="displayName_"], [class*="name_"]'
      );
      let rawName = '';
      if (nameEl) {
        if (discEl && nameEl.contains(discEl) && discEl.textContent) {
          rawName = (nameEl.textContent || '').replace(discEl.textContent, '').trim();
        } else {
          rawName = (nameEl.textContent || '').trim();
        }
      }
      if (!rawName) {
        rawName =
          row.getAttribute('data-dnd-name') ||
          row.querySelector('img')?.getAttribute('alt')?.trim() ||
          row.getAttribute('aria-label')?.split(',')[0]?.trim() ||
          '';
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
      const seen = new Set();

      for (const row of rows) {
        const { id, name, username } = this.extractDirectoryRowIdentity(row);
        if (!name) continue;
        const dedupeKey = `${id}:${name.toLowerCase()}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);

        const img = row.querySelector('img[src*="avatars"], img[class*="avatar"], img');
        const subtextRaw =
          row.querySelector('[class*="subtext_"], [class*="subText_"], [class*="text_"]')
            ?.textContent?.trim() || '';
        const subtext = deduplicateText(subtextRaw);
        const ariaParts = [
          row.getAttribute('aria-label') || '',
          ...Array.from(row.querySelectorAll('[aria-label]')).map(
            (el) => el.getAttribute('aria-label') || ''
          )
        ].join(' ');
        const activityGame = extractActivityGame(subtext) || extractActivityGame(ariaParts);
        const lower = `${subtext} ${ariaParts}`.toLowerCase();

        let status = tab === 'online' ? 'online' : 'offline';
        if (activityGame || lower.includes('playing ') || lower.includes('in voice')) {
          status = 'ingame';
        } else if (lower.includes('do not disturb') || lower.includes('dnd')) {
          status = 'dnd';
        } else if (lower.includes('idle')) {
          status = 'idle';
        } else if (lower.includes('offline')) {
          status = 'offline';
        } else if (lower.includes('online')) {
          status = 'online';
        }

        const hasAcceptBtn = Boolean(
          row.querySelector('button[aria-label*="Accept" i], [role="button"][aria-label*="Accept" i]')
        );
        const hasCancelBtn = Boolean(
          row.querySelector('button[aria-label*="Cancel" i], [role="button"][aria-label*="Cancel" i]')
        );

        let relation;
        if (tab === 'pending' || lower.includes('friend request') || hasAcceptBtn) {
          if (lower.includes('incoming') || hasAcceptBtn) {
            relation = 'pending_in';
          } else if (lower.includes('outgoing') || hasCancelBtn) {
            relation = 'pending_out';
          } else {
            relation = 'pending_in';
          }
        } else if (tab === 'online') {
          relation = 'online';
        } else {
          relation = status === 'offline' ? 'all' : 'online';
        }

        const statusText =
          subtext ||
          (relation === 'pending_in'
            ? 'Incoming Friend Request'
            : relation === 'pending_out'
            ? 'Outgoing Friend Request'
            : status === 'offline'
            ? 'Offline'
            : status === 'idle'
            ? 'Idle'
            : status === 'dnd'
            ? 'Do Not Disturb'
            : 'Online');

        entries.push({
          id,
          name,
          ...(username ? { username } : {}),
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

      if (tab === 'pending') {
        const nonPending = existing.filter(
          (e) => e.relation !== 'pending_in' && e.relation !== 'pending_out'
        );
        next = [...nonPending, ...scraped];
      } else if (tab === 'online') {
        const scrapedKeys = new Set(scraped.map(keyOf));
        const preserved = existing.filter(
          (e) => e.relation !== 'online' && !scrapedKeys.has(keyOf(e))
        );
        next = [...scraped, ...preserved];
      } else {
        const pendingOnly = existing.filter(
          (e) => e.relation === 'pending_in' || e.relation === 'pending_out'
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

        const isSelected = tabEl.getAttribute('aria-selected') === 'true';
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
      const candidates = new Set([needle, needle.replace(/^people-list-/, '')]);
      const dirMatch = this.friendsDirectoryCache.find(
        (e) =>
          e.id.toLowerCase() === needle ||
          e.name.toLowerCase() === needle ||
          (e.username && e.username.toLowerCase() === needle)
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
        if (
          candidates.has(id.toLowerCase()) ||
          (rawListId && candidates.has(rawListId.toLowerCase())) ||
          (name && candidates.has(name.toLowerCase())) ||
          (username && candidates.has(username.toLowerCase()))
        ) {
          return row;
        }
      }
      return null;
    }

    findMatchingRecentFriend(idOrName) {
      const candidates = this.resolveDirectoryCandidates(idOrName);
      return this.friendsCache.find(
        (f) =>
          !f.isGroup &&
          (candidates.has(f.id.toLowerCase()) ||
            candidates.has(this.extractDmIdFromTarget(f.href || f.id).toLowerCase()) ||
            candidates.has(f.name.toLowerCase()))
      );
    }

    messageDirectoryFriend(idOrName) {
      const clickRowMessage = (row) => {
        const msgBtn =
          row.querySelector(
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

      const dirEntry = this.friendsDirectoryCache.find((e) =>
        this.resolveDirectoryCandidates(idOrName).has(e.id.toLowerCase()) ||
        this.resolveDirectoryCandidates(idOrName).has(e.name.toLowerCase())
      );
      if (!dirEntry) return false;

      this.syncFriendsDirectory(dirEntry.relation === 'online' ? 'online' : 'all');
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
      const clickAction = (row) => {
        const btns = Array.from(row.querySelectorAll('button, [role="button"]'));
        const targetBtn = btns.find((btn) => {
          const label = `${btn.getAttribute('aria-label') || ''} ${btn.textContent || ''}`
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
          if (accept) return /\baccept\b/.test(label);
          return /\b(ignore|cancel|decline)\b/.test(label);
        });
        if (!targetBtn) return false;
        targetBtn.click();

        const candidates = this.resolveDirectoryCandidates(idOrName);
        this.friendsDirectoryCache = this.friendsDirectoryCache.filter(
          (e) =>
            !(
              (e.relation === 'pending_in' || e.relation === 'pending_out') &&
              (candidates.has(e.id.toLowerCase()) ||
                candidates.has(e.name.toLowerCase()) ||
                (e.username && candidates.has(e.username.toLowerCase())))
            )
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
        (e) =>
          (e.relation === 'pending_in' || e.relation === 'pending_out') &&
          (candidates.has(e.id.toLowerCase()) ||
            candidates.has(e.name.toLowerCase()) ||
            (e.username && candidates.has(e.username.toLowerCase())))
      );
      if (!hasPendingEntry) return false;

      this.syncFriendsDirectory('pending');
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
        const addTab = this.findFriendsTab('add');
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

        if (addTab.getAttribute('aria-selected') !== 'true') {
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
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) {
          setter.call(input, cleanUsername);
        } else {
          input.value = cleanUsername;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));

        this.friendRequestTimer = window.setTimeout(() => {
          this.friendRequestTimer = null;
          const container = input.closest('form') || input.parentElement?.parentElement || document;
          const buttons = Array.from(container.querySelectorAll('button, [role="button"]'));
          const submitBtn =
            buttons.find((b) =>
              /send friend request/i.test(`${b.textContent || ''} ${b.getAttribute('aria-label') || ''}`)
            ) || container.querySelector('button[type="submit"]');
          if (submitBtn && !submitBtn.disabled && submitBtn.getAttribute('aria-disabled') !== 'true') {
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
      this.pinnedIds[channelId] = !this.pinnedIds[channelId];
      writeJsonMap(STORAGE_PINNED_VC, this.pinnedIds);
      this.refreshNow();
    }

    findParticipantNode(userId) {
      const targetName = userId.replace(/^user:/, '').toLowerCase();
      const targetBase = targetName.replace(/_+$/, '');
      const selfLower = this.snapshot.selfName.toLowerCase();
      const nodes = document.querySelectorAll(
        '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="voiceUser"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callAvatarWrapper"]'
      );
      const extractRaw = (node) => {
        const tile = node.closest('[class*="tile_"], [data-selenium-video-tile]') || node;
        const focusAria =
          node
            .querySelector('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')
            ?.getAttribute('aria-label')
            ?.trim() || '';
        const aria = (node.getAttribute('aria-label') || focusAria || tile.getAttribute('aria-label') || '')
          .replace(/,\s*(speaking|muted|deafened|ringing|video|camera|streaming).*$/i, '')
          .split(',')[0]
          .trim();
        const raw =
          node.getAttribute('data-dnd-name') ||
          tile.getAttribute('data-dnd-name') ||
          node.querySelector('[class*="username_"], [class*="name_"], [class*="overlayTitle"]')?.textContent?.trim() ||
          tile.querySelector('[class*="username_"], [class*="name_"], [class*="overlayTitle"]')?.textContent?.trim() ||
          aria ||
          node.querySelector('img')?.getAttribute('alt')?.trim() ||
          '';
        return deduplicateText(raw).toLowerCase();
      };
      const remoteDmNodes= [];
      for (const node of Array.from(nodes)) {
        const clean = extractRaw(node);
        if (!clean) continue;
        if (clean === targetName || (targetBase && clean.replace(/_+$/, '') === targetBase)) {
          return node;
        }
        if (node.closest('[class*="voiceCallWrapper"]') && clean !== selfLower) {
          remoteDmNodes.push(node);
        }
      }
      if (remoteDmNodes.length === 1 && targetName !== 'self' && targetName !== selfLower) {
        return remoteDmNodes[0];
      }
      return null;
    }

    /** Shared pointer/mouse slider driver for Discord context menus (user volume, own mic/output volume). */
    applyDiscordSliderPercent(
      menu,
      groupSelectors,
      rangeSelectors,
      targetPct) {
      const prevVis = menu.style.visibility;
      const prevPtr = menu.style.pointerEvents;
      const prevOp = menu.style.opacity;
      menu.style.visibility = 'visible';
      menu.style.pointerEvents = 'auto';
      menu.style.opacity = '0';

      const queryFirst = (selectors) => {
        for (const sel of selectors) {
          const match = menu.querySelector(sel);
          if (match) return match;
        }
        return null;
      };
      const track =
        queryFirst(groupSelectors) ||
        menu.querySelector('[class*="bar_"]') ||
        menu.querySelector('[role="slider"]');
      const rangeEl = queryFirst(rangeSelectors);
      const maxVal = Number(rangeEl?.getAttribute('aria-valuemax') || rangeEl?.max || '100') || 100;
      const targetVol = Math.max(0, Math.min(maxVal, targetPct));

      if (rangeEl && rangeEl.tagName === 'INPUT') {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter) {
          setter.call(rangeEl, String(targetVol));
          rangeEl.dispatchEvent(new Event('input', { bubbles: true }));
          rangeEl.dispatchEvent(new Event('change', { bubbles: true }));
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
          ['pointerdown', 1],
          ['mousedown', 1],
          ['pointermove', 1],
          ['mousemove', 1],
          ['pointerup', 0],
          ['mouseup', 0],
          ['click', 0]
        ]) {
          const Ctor = evType.startsWith('pointer') ? PointerEvent : MouseEvent;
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
      const maxAllowed = kind === 'input' ? 100 : 200;
      const clamped = Math.max(0, Math.min(maxAllowed, Math.round(percent)));
      if (kind === 'input') {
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
        const ariaBtn = kind === 'input' ? 'Input Options' : 'Output Options';
        const altBtn = kind === 'input' ? 'Microphone Options' : 'Audio Options';
        const trigger =
          document.querySelector(
            `[aria-label="User area"] [aria-label="${ariaBtn}"], [aria-label="User area"] [aria-label*="${ariaBtn}" i], [aria-label="User area"] [aria-label*="${altBtn}" i]`
          ) ||
          document.querySelector(
            `[aria-label="${ariaBtn}"], [aria-label*="${ariaBtn}" i], [aria-label*="${altBtn}" i]`
          );
        if (!trigger) return;

        const appMount = document.getElementById('app-mount');
        const wasInert = Boolean(appMount && appMount.inert);
        if (appMount && wasInert) appMount.inert = false;

        trigger.click();

        window.setTimeout(() => {
          const menu =
            document.querySelector('#audio-device-context[role="menu"]') ||
            document.querySelector('[role="menu"]');
          if (menu) {
            const volLabel = kind === 'input' ? 'Input Volume' : 'Output Volume';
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
            const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
            if (menu) menu.dispatchEvent(esc);
            document.dispatchEvent(esc);
            if (appMount && wasInert) appMount.inert = true;
          }, 120);
        }, 220);
      }, 160);

      return clamped;
    }

    /** Toggles Krisp / Noise Suppression via Discord's Input Options menu. */
    toggleNoiseSuppression() {
      const trigger =
        document.querySelector(
          '[aria-label="User area"] [aria-label="Input Options"], [aria-label="User area"] [aria-label*="Input Options" i], [aria-label="User area"] [aria-label*="Microphone Options" i]'
        ) ||
        document.querySelector('[aria-label="Input Options"], [aria-label*="Input Options" i]');
      if (!trigger) return false;
      const appMount = document.getElementById('app-mount');
      const wasInert = Boolean(appMount && appMount.inert);
      if (appMount && wasInert) appMount.inert = false;
      trigger.click();
      window.setTimeout(() => {
        const menu =
          document.querySelector('#audio-device-context[role="menu"]') ||
          document.querySelector('[role="menu"]');
        if (menu) {
          const items = Array.from(menu.querySelectorAll('[role="menuitemcheckbox"], [role="menuitem"]'));
          const krisp = items.find((el) => {
            const txt = `${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`.toLowerCase();
            return txt.includes('krisp') || txt.includes('noise suppression');
          });
          if (krisp) {
            const wasChecked = krisp.getAttribute('aria-checked') === 'true';
            krisp.click();
            this.selfAudioCache.noiseSuppression = !wasChecked;
            this.saveSelfAudioCache();
            this.refreshNow();
          }
        }
        window.setTimeout(() => {
          const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
          if (menu) menu.dispatchEvent(esc);
          document.dispatchEvent(esc);
          if (appMount && wasInert) appMount.inert = true;
        }, 110);
      }, 220);
      return true;
    }

    /** Switches Discord online status via User area status picker. */
    setSelfPresence(status) {
      this.selfAudioCache.status = status;
      this.saveSelfAudioCache();
      this.refreshNow();

      const profileBtn =
        document.querySelector('[aria-label="User area"] [aria-label*="Manage profile and status" i]') ||
        document.querySelector('[aria-label="User area"] [class*="avatarWrapper"]');
      if (!profileBtn) return false;
      profileBtn.click();

      const keywords= {
        online: ['status-picker-online', 'online'],
        idle: ['status-picker-idle', 'idle'],
        dnd: ['status-picker-dnd', 'do not disturb'],
        invisible: ['status-picker-invisible', 'invisible']
      };

      window.setTimeout(() => {
        const items = Array.from(
          document.querySelectorAll('[role="menu"] [role="menuitem"], [role="menuitemradio"], [id^="status-picker-"]')
        );
        const match = items.find((el) => {
          const id = (el.id || '').toLowerCase();
          const txt = (el.textContent || '').trim().toLowerCase();
          return keywords[status].some((kw) => id.includes(kw) || txt.startsWith(kw));
        });
        match?.click();
        window.setTimeout(() => {
          document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })
          );
          this.refreshNow();
        }, 120);
      }, 220);

      return true;
    }

    openUserContextAndAct(
      target,
      _userId,
      opts) {
      const appMount = document.getElementById('app-mount');
      const wasInert = Boolean(appMount && appMount.inert);
      if (appMount && wasInert) appMount.inert = false;

      const clickEl =
        target.querySelector('img[class*="voiceAvatar"], [class*="wrapper_"], img') ||
        target;
      const rawRect = clickEl.getBoundingClientRect();
      const rect = rawRect.width > 0 && rawRect.height > 0 ? rawRect : target.getBoundingClientRect();
      clickEl.dispatchEvent(
        new MouseEvent('contextmenu', {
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
          if (typeof opts.volume === 'number') {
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

          if (typeof opts.mute === 'boolean') {
            const items = Array.from(menu.querySelectorAll('[role="menuitemcheckbox"]'));
            const muteItem =
              menu.querySelector('#user-context-mute[role="menuitemcheckbox"]') ||
              items.find((el) => {
                const t = (el.textContent || '').trim().toLowerCase();
                return t === 'mute' || (t.includes('mute') && !t.includes('soundboard'));
              });
            if (muteItem) {
              const checked = muteItem.getAttribute('aria-checked') === 'true';
              if (checked !== opts.mute) {
                muteItem.click();
              }
            }
          }
        }

        window.setTimeout(() => {
          const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
          if (menu) menu.dispatchEvent(esc);
          document.dispatchEvent(esc);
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
        dmRtcLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        window.setTimeout(() => {
          const mounted = this.findParticipantNode(userId);
          if (mounted) {
            this.openUserContextAndAct(mounted, userId, opts);
          }
        }, 360);
      }
    }

    setUserVolume(userId, percent) {
      const clamped = Math.max(0, Math.min(200, Math.round(percent)));
      this.volumeCache[userId] = clamped;
      writeJsonMap(STORAGE_VOLUME_CACHE, this.volumeCache);
      this.refreshNow();

      const prevTimer = this.userVolTimers.get(userId);
      if (prevTimer !== undefined) {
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
      const next = !this.mutedUsersCache[userId];
      this.mutedUsersCache[userId] = next;
      writeJsonMap(STORAGE_MUTED_CACHE, this.mutedUsersCache);
      this.dispatchDiscordUserAction(userId, { mute: next });
      this.refreshNow();
      return next;
    }

    findActiveTextbox() {
      return document.querySelector('[role="textbox"][contenteditable="true"], [role="textbox"]');
    }

    sendMessageToTextbox(textbox, text, submit = true) {
      const target = textbox || this.findActiveTextbox();
      if (!target || !text.trim()) return false;

      target.focus();

      // Slate.js / Discord textboxes respond reliably to DataTransfer paste events
      try {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt
        });
        target.dispatchEvent(pasteEvent);
      } catch {
        document.execCommand('insertText', false, text);
      }

      if (submit) {
        window.setTimeout(() => {
          const enter = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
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
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      if (setter) {
        setter.call(input, value);
      } else {
        input.value = value;
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    makeAppMountInteractive() {
      const appMount = document.getElementById('app-mount');
      const wasInert = Boolean(appMount?.inert);
      if (appMount && wasInert) appMount.inert = false;
      return () => {
        if (appMount && wasInert) appMount.inert = true;
      };
    }

    closePopoutCleanly(restoreInert) {
      const esc = new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        keyCode: 27,
        which: 27,
        bubbles: true
      });
      const popout = document.querySelector('[role="dialog"], [class*="popout"]');
      popout?.dispatchEvent(esc);
      document.dispatchEvent(esc);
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
              if (btn.getAttribute('aria-disabled') === 'true' || btn.disabled) {
                return false;
              }
              const label = `${btn.textContent || ''} ${btn.getAttribute('aria-label') || ''}`
                .replace(/\s+/g, ' ')
                .trim();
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
          const textOf = (el) =>
            `${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`
              .replace(/\s+/g, ' ')
              .trim()
              .toLowerCase();
          const match =
            rows.find((r) => {
              const labelEl = r.querySelector(
                '[class*="username_"], [class*="displayName_"], [class*="name_"]'
              );
              const clean = deduplicateText(labelEl?.textContent || '').toLowerCase();
              return clean === needle;
            }) || rows.find((r) => textOf(r).includes(needle));

          if (match) {
            const checkTarget =
              match.querySelector('[role="checkbox"], input[type="checkbox"]') || match;
            const alreadyChecked =
              checkTarget.getAttribute('aria-checked') === 'true' ||
              checkTarget.checked === true ||
              match.getAttribute('aria-checked') === 'true';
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
          const popoutRoot =
            input.closest('[role="dialog"], [class*="popout"], [class*="modal"]') ||
            document;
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

      const homeNav =
        document.querySelector('[data-list-item-id="guildsnav___home"]') ||
        document.querySelector('a[href="/channels/@me"]');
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
      return this.runFriendPickerPopout({
        findTrigger: () =>
          document.querySelector(
            '[aria-label*="Create DM" i], [class*="privateChannelsHeaderContainer"] button'
          ),
        ensureHomeFirst: true,
        friendNames,
        submitPattern: /create\s*(group\s*)?dm/i
      });
    }

    inviteFriendsToActiveDm(friendNames) {
      return this.runFriendPickerPopout({
        findTrigger: () =>
          document.querySelector('[aria-label*="Add Friends to DM" i]') ||
          document.querySelector('[aria-label*="Create DM" i]'),
        ensureHomeFirst: false,
        friendNames,
        submitPattern: /^(add|create\s*(group\s*)?dm)$/i
      });
    }

    watchStream(memberName) {
      const needle = (memberName || '').trim().toLowerCase();
      const tiles = Array.from(
        document.querySelectorAll(
          '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="voiceUser"]'
        )
      );
      const streamingTiles = tiles.filter((el) => {
        const tile = el.closest('[class*="tile_"], [data-selenium-video-tile]') || el;
        return this.isVoiceParticipantStreaming(el, tile);
      });

      const matchedTile = needle
        ? streamingTiles.find((el) => {
            const label = this.extractVoiceParticipantLabel(el).toLowerCase();
            return label === needle || label.includes(needle);
          }) ||
          tiles.find((el) => {
            const label = this.extractVoiceParticipantLabel(el).toLowerCase();
            return label === needle || label.includes(needle);
          })
        : streamingTiles[0];

      const findWatchBtn = (root) => {
        const byAria = root.querySelector('[aria-label*="Watch Stream" i]');
        if (byAria) return byAria;
        const btns = Array.from(root.querySelectorAll('button, [role="button"]'));
        return (
          btns.find((b) =>
            /watch\s*stream/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
          ) || null
        );
      };

      const tileContainer =
        matchedTile?.closest('[class*="tile_"], [data-selenium-video-tile]') ||
        matchedTile ||
        null;
      const watchBtn = (tileContainer && findWatchBtn(tileContainer)) || findWatchBtn(document);
      if (!watchBtn && !tileContainer) {
        return false;
      }

      if (watchBtn) {
        watchBtn.click();
      } else if (tileContainer) {
        const clickTarget =
          tileContainer.querySelector('[class*="focusTarget_"], [role="button"]') ||
          tileContainer;
        clickTarget.click();
      }

      const inferredOwner =
        (memberName && memberName.trim()) ||
        (matchedTile ? this.extractVoiceParticipantLabel(matchedTile) : '') ||
        this.snapshot.participants.find((p) => p.isStreaming)?.name ||
        null;

      document.documentElement.classList.add('cc-stream-theater');
      this.watchingStream = true;
      this.activeStreamOwner = inferredOwner;
      this.refreshNow();
      window.setTimeout(() => this.refreshNow(), 250);
      return true;
    }

    stopWatchingStream() {
      document.documentElement.classList.remove('cc-stream-theater');
      this.watchingStream = false;
      this.activeStreamOwner = null;

      const stopBtn =
        document.querySelector('[aria-label*="Stop Watching" i]') ||
        Array.from(document.querySelectorAll('button, [role="button"]')).find((b) =>
          /stop\s*watching/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
        );
      stopBtn?.click();

      this.refreshNow();
      return true;
    }

    toggleScreenShare() {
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
      const seen = new Set();

      nodes.forEach((el, idx) => {
        const emojiEl = el.querySelector('img, [class*="emoji" i]');
        const emoji =
          (emojiEl instanceof HTMLImageElement ? emojiEl.getAttribute('alt') : emojiEl?.textContent)
            ?.trim() || '🔊';
        const nameEl = el.querySelector(
          '[class*="soundName" i], [class*="name_" i], [class*="label" i]'
        );
        const rawName =
          nameEl?.textContent?.trim() ||
          (el.getAttribute('aria-label') || '')
            .replace(/^play\s+/i, '')
            .replace(/,\s*soundboard.*$/i, '')
            .trim() ||
          el.textContent?.replace(emoji, '').trim() ||
          '';
        const name = deduplicateText(rawName);
        if (!name) return;

        const id =
          el.getAttribute('data-list-item-id') || el.id || `sound:${name.toLowerCase()}:${idx}`;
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
        onReady(existing, () => {});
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
      const needle = idOrName.trim().toLowerCase();
      if (!needle) return false;

      return this.runWithSoundboard((items, restoreInert) => {
        const target =
          items.find(
            ({ clip }) =>
              clip.id.toLowerCase() === needle || clip.name.toLowerCase() === needle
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
      return (
        document.getElementById(cleanId) ||
        document.querySelector(`[id="${CSS.escape(cleanId)}"]`) ||
        document.querySelector(`[id="chat-messages-${CSS.escape(cleanId)}"]`)
      );
    }

    revealMessageActions(row) {
      row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, cancelable: true }));
      row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
    }

    replyToMessage(msgId, text) {
      const row = this.findMessageRow(msgId);
      if (!row || !text.trim()) return false;

      if (this.chatActionTimer !== null) {
        window.clearTimeout(this.chatActionTimer);
        this.chatActionTimer = null;
      }

      const triggerReply = () => {
        const replyBtn =
          row.querySelector('[aria-label="Reply"], [aria-label*="Reply" i]') ||
          document.querySelector(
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
      const cleanEmoji = emoji.trim();
      const row = this.findMessageRow(msgId);
      if (!row || !cleanEmoji) return false;

      const existingReaction = Array.from(
        row.querySelectorAll('[class*="reaction_"]')
      ).find((r) => {
        const cls = typeof r.className === 'string' ? r.className.toLowerCase() : '';
        if (cls.includes('reactionbtn')) return false;
        const alt = r.querySelector('img')?.getAttribute('alt')?.trim() || '';
        const txt = r.querySelector('[class*="emoji"]')?.textContent?.trim() || '';
        const aria = r.getAttribute('aria-label') || '';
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
        const addBtn =
          row.querySelector(
            '[aria-label="Add Reaction"], [aria-label*="Add Reaction" i]'
          ) ||
          document.querySelector(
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
            this.setNativeInputValue(searchInput, cleanEmoji.replace(/^:|:$/g, ''));
          }
          this.chatActionTimer = window.setTimeout(() => {
            this.chatActionTimer = null;
            const items = Array.from(
              (picker || document).querySelectorAll(
                '[data-name], [class*="emojiItem" i] button, [class*="emojiItem" i]'
              )
            );
            const match =
              items.find((el) => {
                const label = `${el.getAttribute('data-name') || ''} ${el.getAttribute('aria-label') || ''} ${
                  el.querySelector('img')?.getAttribute('alt') || ''
                }`;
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
      const markBtn =
        document.querySelector('[aria-label*="Mark As Read" i]') ||
        Array.from(
          document.querySelectorAll('button, [role="button"], [role="menuitem"]')
        ).find((b) =>
          /mark\s+as\s+read/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
        );

      if (markBtn) {
        markBtn.click();
      } else {
        const target =
          document.querySelector('[class*="chatContent_"], main, [role="main"]') ||
          this.findActiveTextbox() ||
          document.body;
        target.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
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
  }

  // =========================================================================
  // 5. Custom Controller On-Screen Keyboard (OSK)
  // =========================================================================
  const ROWS_LOWER = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', "'"],
    ['SHIFT', 'z', 'x', 'c', 'v', 'b', 'n', 'm', ',', 'BKSP'],
    ['SYM', 'SPACE', '.', '?', '!', 'SEND']
  ];

  const ROWS_UPPER = [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '"'],
    ['SHIFT', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ';', 'BKSP'],
    ['SYM', 'SPACE', ':', '?', '!', 'SEND']
  ];

  const ROWS_SYMBOLS = [
    ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'],
    ['-', '_', '=', '+', '[', ']', '{', '}', '\\', '|'],
    ['/', '<', '>', '~', '`', ':', ';', '"', "'", '?'],
    ['🎮', '🔥', '🎧', '👍', '😂', '🚀', '❤️', '👀', 'QUICK', 'BKSP'],
    ['ABC', 'SPACE', '.', ',', '!', 'SEND']
  ];

  const ROWS_QUICK = [
    ['GG!', 'Nice!', 'On my way!', 'Ready up!'],
    ['One sec', 'Brb', 'Wait up', 'Join VC'],
    ['Run it back', 'Good try', 'Gotta go', 'Check chat'],
    ['🎮', '🔥', '🎧', '👍', '😂', 'SYM', 'BKSP'],
    ['ABC', 'SPACE', '?', '!', 'SEND']
  ];

  class ControllerOsk {
    root;
    bridge;
    targetTextbox= null;
    buffer = '';
    layout= 'lower';
    openState = false;
    standalone = false;
    onCloseCb= null;
    onFocusReset= null;
    onSubmitTextCb= null;
    customLabel= null;
    closeTimer= null;

    constructor(bridge) {
      this.bridge = bridge;
      this.root = document.createElement('div');
      this.root.id = 'couchcord-osk';
      this.root.className = 'cc-osk hidden';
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
      this.root.classList.remove('hidden', 'is-open');
      window.requestAnimationFrame(() => {
        if (this.openState) {
          this.root.classList.add('is-open');
        }
      });
      this.onFocusReset?.('osk-start');
    }

    open(
      textbox,
      opts) {
      this.standalone = false;
      this.targetTextbox = opts?.onSubmitText ? null : textbox || this.bridge.findActiveTextbox();
      this.buffer = '';
      this.layout = 'lower';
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
      this.buffer = '';
      this.layout = 'lower';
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
      this.root.classList.remove('is-open');
      if (this.closeTimer !== null) {
        window.clearTimeout(this.closeTimer);
      }
      this.closeTimer = window.setTimeout(() => {
        this.closeTimer = null;
        if (!this.openState) {
          this.root.classList.add('hidden');
          this.root.innerHTML = '';
        }
      }, 120);
      this.onCloseCb?.();
    }

    rerenderPreservingFocus() {
      const prevKey =
        this.root.querySelector('.cc-focused')?.getAttribute('data-cc-focus-key') ??
        'osk-start';
      this.render();
      this.onFocusReset?.(prevKey);
    }

    toggleShift() {
      sfx.nav();
      const wasCaseLayout = this.layout === 'lower' || this.layout === 'upper';
      this.layout = this.layout === 'upper' ? 'lower' : 'upper';
      if (wasCaseLayout && this.patchCaseInPlace()) {
        return;
      }
      this.rerenderPreservingFocus();
    }

    toggleSymbols() {
      sfx.nav();
      if (this.layout === 'symbols') {
        this.layout = 'quick';
      } else if (this.layout === 'quick') {
        this.layout = 'lower';
      } else {
        this.layout = 'symbols';
      }
      this.rerenderPreservingFocus();
    }

    toggleQuick() {
      sfx.nav();
      this.layout = this.layout === 'quick' ? 'lower' : 'quick';
      this.rerenderPreservingFocus();
    }

    backspace() {
      if (!this.buffer.length) return;
      sfx.nav();
      // Handle multi-char emojis cleanly
      const chars = Array.from(this.buffer);
      chars.pop();
      this.buffer = chars.join('');
      this.updatePreview();
    }

    insertSpace() {
      sfx.nav();
      this.buffer += ' ';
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
        this.buffer = '';
        this.openState = false;
        this.standalone = false;
        this.root.classList.remove('is-open');
        this.root.classList.add('hidden');
        this.root.innerHTML = '';
        void ipc.sendExternalText(text, pressEnter);
        return;
      }
      if (this.onSubmitTextCb) {
        const cb = this.onSubmitTextCb;
        this.onSubmitTextCb = null;
        this.customLabel = null;
        this.buffer = '';
        this.close();
        cb(text.trim());
        return;
      }
      this.bridge.sendMessageToTextbox(this.targetTextbox, text.trim(), true);
      this.buffer = '';
      this.close();
    }

    pressKey(token) {
      switch (token) {
        case 'SHIFT':
          this.toggleShift();
          break;
        case 'SYM':
          this.layout = 'symbols';
          sfx.nav();
          this.rerenderPreservingFocus();
          break;
        case 'QUICK':
          this.toggleQuick();
          break;
        case 'ABC':
          this.layout = 'lower';
          sfx.nav();
          this.rerenderPreservingFocus();
          break;
        case 'BKSP':
          this.backspace();
          break;
        case 'SPACE':
          this.insertSpace();
          break;
        case 'SEND':
          this.submit();
          break;
        default:
          sfx.nav();
          if (this.layout === 'quick' && token.length > 2 && this.buffer.length > 0 && !this.buffer.endsWith(' ')) {
            this.buffer += ' ';
          }
          this.buffer += token;
          if (this.layout === 'upper') {
            this.layout = 'lower';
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
      const previewEl = this.root.querySelector('.cc-osk-preview-text');
      if (previewEl) {
        previewEl.textContent = this.buffer || 'Type with Cross (✕) • Send with Options';
        previewEl.classList.toggle('is-placeholder', !this.buffer);
      }
    }

    getRows() {
      if (this.layout === 'upper') return ROWS_UPPER;
      if (this.layout === 'symbols') return ROWS_SYMBOLS;
      if (this.layout === 'quick') return ROWS_QUICK;
      return ROWS_LOWER;
    }

    getKeyLabel(token) {
      if (token === 'SHIFT') return this.layout === 'upper' ? '⇧ CAPS' : '⇧ Shift';
      if (token === 'SYM') return '#+= Sym';
      if (token === 'QUICK') return '⚡ Quick';
      if (token === 'ABC') return 'ABC';
      if (token === 'BKSP') return '⌫ Back';
      if (token === 'SPACE') return 'Space';
      if (token === 'SEND') return 'Send ↵';
      return token;
    }

    patchCaseInPlace() {
      const rows = this.getRows();
      const buttons = this.root.querySelectorAll('.cc-osk-key[data-cc-row][data-cc-col]');
      if (buttons.length === 0) return false;
      let matched = 0;
      buttons.forEach((btn) => {
        const r = Number(btn.getAttribute('data-cc-row'));
        const c = Number(btn.getAttribute('data-cc-col'));
        const token = rows[r]?.[c];
        if (typeof token !== 'string') return;
        matched += 1;
        btn.setAttribute('data-cc-osk-key', token);
        btn.textContent = this.getKeyLabel(token);
      });
      return matched > 0;
    }

    render() {
      const targetLabel = this.standalone
        ? 'Typing into Active App / Game'
        : this.customLabel ||
          this.targetTextbox?.getAttribute('aria-label') ||
          `Message #${this.bridge.snapshot.activeChannelName}`;

      const rowsHtml = this.getRows()
        .map((row, rIdx) => {
          const keysHtml = row
            .map((token, kIdx) => {
              const isWide = token === 'SPACE' || (this.layout === 'quick' && token.length > 3 && !['QUICK', 'BKSP', 'SEND'].includes(token));
              const isAction = ['SHIFT', 'SYM', 'QUICK', 'ABC', 'BKSP', 'SEND'].includes(token);
              const isSend = token === 'SEND';
              const label = this.getKeyLabel(token);

              const classes = [
                'cc-osk-key',
                isWide ? 'is-space' : '',
                isAction ? 'is-action' : '',
                isSend ? 'is-send' : ''
              ]
                .filter(Boolean)
                .join(' ');

              const focusKey = rIdx === 1 && kIdx === 0 ? 'osk-start' : `osk-r${rIdx}-c${kIdx}`;

              return `<button type="button" class="${classes}" data-cc-focusable="true" data-cc-focus-key="${focusKey}" data-cc-osk-key="${escapeAttr(token)}" data-cc-row="${rIdx}" data-cc-col="${kIdx}">${escapeHtml(label)}</button>`;
            })
            .join('');
          return `<div class="cc-osk-row">${keysHtml}</div>`;
        })
        .join('');

      this.root.innerHTML = `
        <div class="cc-osk-panel" role="dialog" aria-label="Controller On-Screen Keyboard">
          <div class="cc-osk-header">
            <div class="cc-osk-target">${escapeHtml(targetLabel)}</div>
            <div class="cc-osk-preview">
              <span class="cc-osk-preview-text ${this.buffer ? '' : 'is-placeholder'}">${escapeHtml(
                this.buffer || 'Type with Cross (✕) • Send with Options'
              )}</span>
            </div>
            ${
              this.standalone
                ? '<button type="button" class="cc-osk-close" data-cc-focusable="true" data-cc-focus-key="osk-type" data-cc-osk-type="true">Type Text</button>'
                : ''
            }
            <button type="button" class="cc-osk-close" data-cc-focusable="true" data-cc-focus-key="osk-close" data-cc-osk-close="true">Close (○)</button>
          </div>
          <div class="cc-osk-grid">${rowsHtml}</div>
          <div class="cc-osk-hints">
            <span><b class="cc-glyph cc-cross">✕</b> Type</span>
            <span><b class="cc-glyph cc-square">□</b> Backspace</span>
            <span><b class="cc-glyph cc-triangle">△</b> Space</span>
            <span><b class="cc-bumper">L2</b> Shift</span>
            <span><b class="cc-bumper">R2</b> Sym / Quick</span>
            <span><b class="cc-bumper">OPTIONS</b> Send</span>
            <span><b class="cc-glyph cc-circle">○</b> Close</span>
          </div>
        </div>
      `;

      this.root.querySelectorAll('[data-cc-osk-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const token = btn.getAttribute('data-cc-osk-key') || '';
          this.pressKey(token);
        });
      });

      this.root.querySelector('[data-cc-osk-type]')?.addEventListener('click', () => {
        this.submit(false);
      });

      this.root.querySelector('[data-cc-osk-close]')?.addEventListener('click', () => {
        this.close();
      });
    }
  }

  // =========================================================================
  // 6. Compact Voice PiP Pill
  // =========================================================================
  const MIC_OFF_SVG =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';

  const DEAF_SVG =
    '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>';

  class CompactVoicePip {
    root;
    listEl;
    perfEl;
    lastStructSig = '';
    rowEls = new Map();
    perfOverlayEnabled = false;
    lastPerf = null;

    constructor() {
      this.root = document.createElement('div');
      this.root.id = 'couchcord-pip';
      this.root.className = 'cc-pip hidden';
      this.listEl = document.createElement('div');
      this.listEl.className = 'cc-pip-list';
      this.perfEl = document.createElement('div');
      this.perfEl.className = 'cc-pip-perf hidden';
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
      if (!this.perfOverlayEnabled || !this.lastPerf || this.root.classList.contains('hidden')) {
        this.perfEl.classList.add('hidden');
        return;
      }
      const perf = this.lastPerf;
      const parts = [`CPU ${Math.round(perf.cpuPercent)}%`];
      if (typeof perf.gpuPercent === 'number') {
        const tempSuffix = typeof perf.gpuTempC === 'number' ? ` ${Math.round(perf.gpuTempC)}°C` : '';
        parts.push(`GPU ${Math.round(perf.gpuPercent)}%${tempSuffix}`);
      } else if (typeof perf.gpuTempC === 'number') {
        parts.push(`GPU ${Math.round(perf.gpuTempC)}°C`);
      }
      parts.push(`RAM ${Math.round(perf.ramPercent)}%`);
      if (typeof perf.batteryPercent === 'number') {
        parts.push(`🔋${Math.round(perf.batteryPercent)}%`);
      }
      this.perfEl.textContent = parts.join(' • ');
      this.perfEl.classList.remove('hidden');
    }

    render(visible, snap) {
      if (!visible || !snap.inVoice) {
        if (!this.root.classList.contains('hidden')) {
          this.root.classList.add('hidden');
        }
        this.perfEl.classList.add('hidden');
        if (this.lastStructSig !== '') {
          this.lastStructSig = '';
          this.rowEls.clear();
          this.listEl.innerHTML = '';
        }
        return;
      }

      if (this.root.classList.contains('hidden')) {
        this.root.classList.remove('hidden');
      }

      const stable = [...snap.participants]
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 5);

      const structSig = stable
        .map(
          (m) =>
            `${m.id}|${m.name}|${m.avatarUrl || ''}|${m.deafened ? 1 : 0}|${
              m.muted || m.localMuted ? 1 : 0
            }`
        )
        .join(';;');

      if (structSig !== this.lastStructSig) {
        this.lastStructSig = structSig;
        this.rowEls.clear();
        this.listEl.innerHTML = stable
          .map((member) => {
            const avatarHtml = member.avatarUrl
              ? `<img src="${escapeAttr(member.avatarUrl)}" alt="" class="cc-pip-avatar-img" />`
              : `<span>${escapeHtml(member.initials)}</span>`;

            return `
              <div class="cc-pip-row ${member.isSpeaking ? 'is-speaking' : 'is-silent'}" data-cc-pip-id="${escapeAttr(member.id)}">
                <div class="cc-pip-avatar-wrap">
                  <div class="cc-pip-avatar" style="background:${escapeAttr(member.color)}">
                    ${avatarHtml}
                  </div>
                </div>
                <span class="cc-pip-name">${escapeHtml(member.name)}</span>
                ${
                  member.deafened
                    ? `<span class="cc-pip-status-icon">${DEAF_SVG}</span>`
                    : member.muted || member.localMuted
                    ? `<span class="cc-pip-status-icon">${MIC_OFF_SVG}</span>`
                    : ''
                }
              </div>
            `;
          })
          .join('');

        this.listEl.querySelectorAll('[data-cc-pip-id]').forEach((el) => {
          const id = el.getAttribute('data-cc-pip-id');
          if (id) this.rowEls.set(id, el);
        });
      }

      // Update speaking classes and flex order in-place without tearing down <img> elements
      for (const member of stable) {
        const row = this.rowEls.get(member.id);
        if (!row) continue;
        const speaking = Boolean(member.isSpeaking);
        row.classList.toggle('is-speaking', speaking);
        row.classList.toggle('is-silent', !speaking);
        row.style.order = speaking ? '0' : '1';
      }
      this.syncPerfFooter();
    }
  }

  // =========================================================================
  // 7. Classic Mode Controller
  // =========================================================================
  class ClassicUiController {
    badgeRoot;
    bridge;
    osk;
    active = false;
    overlayMounted = false;
    columnIndex = 1;
    columns= ['servers', 'channels', 'messages', 'input'];
    onReturnConsole= null;
    onDismissOverlay= null;
    onConfirmQuit= null;

    constructor(bridge, osk) {
      this.bridge = bridge;
      this.osk = osk;
      this.badgeRoot = document.createElement('div');
      this.badgeRoot.id = 'couchcord-classic-overlay';
      this.badgeRoot.className = 'cc-classic-overlay hidden';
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
      document.documentElement.classList.toggle('cc-classic-mode', enabled);

      if (!enabled) {
        this.badgeRoot.classList.add('hidden');
        this.badgeRoot.innerHTML = '';
        this.overlayMounted = false;
        this.clearFocusableMarkers();
        return;
      }

      this.tagNativeFocusables();
      this.badgeRoot.classList.remove('hidden');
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
          return col === 'messages' ? candidates[candidates.length - 1] : candidates[0];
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
        if (el.closest('#couchcord-root, #couchcord-osk, #couchcord-classic-overlay')) return false;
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

        overlay
          .querySelectorAll(
            '[role="listitem"], [role="tab"], input[role="searchbox"], [role="searchbox"], nav a, nav button'
          )
          .forEach((el) => {
            const rect = el.getBoundingClientRect();
            if (rect.width <= 4 || rect.height <= 4) return;
            if (rect.left < splitX) {
              el.setAttribute('data-cc-focusable', 'true');
              el.setAttribute('data-cc-classic-col', 'channels');
            }
          });

        overlay
          .querySelectorAll(
            'button, [role="button"], [role="switch"], [role="radio"], [role="checkbox"], [role="slider"], [role="combobox"], select, a[href], input:not([role="searchbox"]), [role="textbox"]'
          )
          .forEach((el) => {
            if (el.hasAttribute('data-cc-focusable')) return;
            if ((el).disabled || el.getAttribute('aria-disabled') === 'true') return;
            const rect = el.getBoundingClientRect();
            if (rect.width <= 4 || rect.height <= 4) return;
            const isTextbox =
              el.getAttribute('role') === 'textbox' ||
              (el.tagName === 'INPUT' &&
                ['text', 'search', 'email', 'password', 'url'].includes(
                  ((el).type || 'text').toLowerCase()
                ));
            el.setAttribute('data-cc-focusable', 'true');
            el.setAttribute('data-cc-classic-col', isTextbox ? 'input' : 'messages');
          });
        return;
      }

      // 1. Server Rail
      document
        .querySelectorAll('[data-list-item-id^="guildsnav___"]')
        .forEach((el) => {
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', 'servers');
        });

      // 2. Channels & DMs + Voice Actions + User Settings
      document
        .querySelectorAll(
          '[data-list-item-id^="channels___"], [data-list-item-id^="private-channels-"], a[href^="/channels/@me/"], [aria-label="Mute"], [aria-label="Unmute"], [aria-label="Deafen"], [aria-label="Undeafen"], [aria-label="Disconnect"], [aria-label="Leave Call"], [aria-label="Start Voice Call"], [aria-label="Join Call"], [aria-label*="Join Call" i], [class*="voiceCallWrapper"] button, [aria-label="User Settings"]'
        )
        .forEach((el) => {
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', 'channels');
        });

      // 3. Message Stream / Friends Home
      document
        .querySelectorAll(
          '[id^="chat-messages-"], li[class*="messageListItem"], #app-mount [class*="peopleListItem"], #app-mount [role="tab"]'
        )
        .forEach((el) => {
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', 'messages');
        });

      // 4. Text Input Box
      document
        .querySelectorAll('[role="textbox"][contenteditable="true"], [role="textbox"]')
        .forEach((el) => {
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', 'input');
        });
    }

    clearFocusableMarkers(removeFocusedClass = true) {
      document.querySelectorAll('[data-cc-classic-col]').forEach((el) => {
        el.removeAttribute('data-cc-classic-col');
        el.removeAttribute('data-cc-focusable');
        if (removeFocusedClass) {
          el.classList.remove('cc-focused');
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
          <span><b class="cc-glyph cc-cross">✕</b> Select / Keyboard</span>
          <span><b class="cc-glyph cc-circle">○</b> Back</span>
          <span><b class="cc-glyph cc-square">□</b> <span data-cc-classic-mute-label></span></span>
          <span><b class="cc-glyph cc-triangle">△</b> <span data-cc-classic-deaf-label></span></span>
          <span><b class="cc-bumper">L3+R3 / SHARE</b> <span data-cc-classic-dismiss-label></span></span>
        </div>
      `;

      this.badgeRoot.querySelector('[data-cc-classic-win="close"]')?.addEventListener('click', () => {
        sfx.nav();
        if (this.onReturnConsole) {
          this.onReturnConsole();
        } else {
          void ipc.toggleClassicUi(false);
        }
        if (this.onConfirmQuit) {
          this.onConfirmQuit();
        } else {
          window.dispatchEvent(new CustomEvent('couchcord:request-quit'));
        }
      });
      this.badgeRoot.querySelector('[data-cc-classic-win="hide"]')?.addEventListener('click', () => {
        sfx.nav();
        if (this.onDismissOverlay) {
          this.onDismissOverlay();
        } else {
          void ipc.setHudMode(this.bridge.snapshot.inVoice ? 'PIP_VOICE' : 'HIDDEN');
        }
      });
      this.badgeRoot.querySelector('[data-cc-classic-win="maximize"]')?.addEventListener('click', () => {
        sfx.select();
        void ipc.toggleMaximize();
      });

      this.badgeRoot
        .querySelector('#cc-return-console-btn')
        ?.addEventListener('click', () => {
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
      const colLabel = inModal
        ? this.getActiveColumn() === 'channels'
          ? 'Settings Menu'
          : this.getActiveColumn() === 'input'
          ? 'Input Box'
          : 'Settings Controls'
        : this.getActiveColumn() === 'servers'
        ? 'Servers'
        : this.getActiveColumn() === 'channels'
        ? 'Channels & DMs'
        : this.getActiveColumn() === 'messages'
        ? 'Messages'
        : 'Message Box';

      const hideBtn = this.badgeRoot.querySelector('[data-cc-classic-win="hide"]');
      if (hideBtn) {
        hideBtn.title = snap.inVoice
          ? 'Minimize to Voice PiP (Share / L3+R3)'
          : 'Hide to Tray (Share / L3+R3)';
      }

      const colEl = this.badgeRoot.querySelector('[data-cc-classic-col-label]');
      if (colEl) colEl.textContent = colLabel;
      const muteEl = this.badgeRoot.querySelector('[data-cc-classic-mute-label]');
      if (muteEl) muteEl.textContent = snap.selfMuted ? 'Unmute' : 'Mute';
      const deafEl = this.badgeRoot.querySelector('[data-cc-classic-deaf-label]');
      if (deafEl) deafEl.textContent = snap.selfDeafened ? 'Undeafen' : 'Deafen';
      const dismissEl = this.badgeRoot.querySelector('[data-cc-classic-dismiss-label]');
      if (dismissEl) dismissEl.textContent = snap.inVoice ? 'Compact PiP' : 'Hide';

      // Clicking or focusing a textbox in Classic Mode while using controller can open OSK via Cross
      const textbox = this.bridge.findActiveTextbox();
      if (textbox && !textbox.dataset.ccOskBound) {
        textbox.dataset.ccOskBound = '1';
        textbox.addEventListener('cc-activate', () => {
          this.osk.open(textbox);
        });
      }
    }
  }

  // =========================================================================
  // 8. CouchCord Translucent Console HUD
  // =========================================================================
  const sysIpc = ipc;

  const QUICK_PRESETS = [
    'Hopping on in 5! 🎮',
    'Join voice? 🎧',
    'Invite me to lobby! 🚀',
    'GGs, great run! 🔥'
  ];

  const ICONS = {
    gamepad:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="11" x2="10" y2="11"/><line x1="8" y1="9" x2="8" y2="13"/><line x1="15" y1="12" x2="15.01" y2="12"/><line x1="18" y1="10" x2="18.01" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/></svg>',
    radio:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"/></svg>',
    users:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    grid:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>',
    monitor:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    volume:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    mic:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    micOff:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    headphones:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>',
    volumeX:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>',
    cpu:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>',
    music:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    sliders:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>'
  };


  class CouchCordHud {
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
    activeTab= 'hub';
    selectedGuildId= null;
    quickPingTarget= null;
    groupModalTargetId= null;
    dmActionTargetId= null;
    dmChatTargetId= null;
    friendsFilter= 'recent';
    groupPickerMode= null;
    groupPickerSelected = new Set();
    soundboardModalOpen = false;
    activeMessageTarget= null;
    lightboxImageUrl= null;
    confirmModal= null;
    guideModalOpen = false;
    onboardingCompleted = true;
    systemSnap= null;
    syncedControllers= null;
    gameLibrary = [];
    gameLibraryLoading = false;
    gameCovers = new Map();
    gameCoversLoading = false;
    spotifySnap= null;
    spotifyFilter= 'all';
    spotifyRecentSearches= [];
    systemRefreshTimer= null;
    systemRefreshIntervalMs = 0;
    bgOpacity = 0.58;
    ramSaver = true;
    ecoSuspendMinutes = 3;
    autoOsk = true;
    spotifyNowPlayingToast = true;
    spotifyAutoUnloadMinutes = 10;
    preferredAudioOutputId= null;
    preferredAudioInputId= null;
    audioHijackGuard = true;
    pipPerfOverlay = false;
    voiceDucking = false;
    toasts= [];
    lowBatteryNotifiedKeys = new Set();
    gamepadStatus= { connected: false, name: '' };
    lastFocusedKey= null;
    preModalFocusKey= null;
    preDmChatFocusKey= null;
    autoScannedGuildIds = new Set();
    lastRenderSig = '';
    lastHeaderSig = '';
    lastFooterSig = '';
    lastMainSig = '';
    lastTabStageKey = '';
    lastModalKey = 'none';
    lastTheaterKey = '';
    lastFeedKey = '';
    hadIncomingCall = false;
    hideAnimTimer= null;
    enterAnimTimer= null;
    displayCountdown = 0;
    displayCountdownTimer= null;
    sysVolDebounce = { output: null, input: null };
    sysVolHoldUntil = { output: 0, input: 0 };
    sysMuteHoldUntil = { output: 0, input: 0 };
    gameChatBalance = 0;
    gameChatDebounce= null;
    appVolDebounce = new Map();
    appVolHoldUntil = new Map();
    appMuteHoldUntil = new Map();
    spVolDebounce = null;
    spVolHoldUntil = 0;
    spSeekDebounce = null;
    spSeekHoldUntil = 0;
    onFocusRestore= null;
    onRequestClassicUi= null;
    onRequestDismiss= null;
    onPerfOverlayChange= null;
    onVoiceDuckingChange= null;
    lastSnapshot;

    constructor(bridge, osk) {
      this.bridge = bridge;
      this.osk = osk;
      this.lastSnapshot = bridge.snapshot;
      const savedOp = Number(safeStorageGet('couchcord.bg_opacity.v1') || '0.58');
      if (Number.isFinite(savedOp)) {
        this.bgOpacity = Math.max(0.15, Math.min(0.95, savedOp));
      }
      const savedRam = safeStorageGet('couchcord.ram_saver.v1');
      if (savedRam !== null) this.ramSaver = savedRam !== 'false';
      const savedEco = Number(safeStorageGet('couchcord.eco_minutes.v1') || '3');
      if (Number.isFinite(savedEco)) this.ecoSuspendMinutes = savedEco;
      try {
        const savedSearches = JSON.parse(safeStorageGet('couchcord.sp_searches.v1') || '[]');
        if (Array.isArray(savedSearches)) {
          this.spotifyRecentSearches = savedSearches.filter((s) => typeof s === 'string').slice(0, 6);
        }
      } catch {
        this.spotifyRecentSearches = [];
      }

      this.root = document.createElement('div');
      this.root.id = 'couchcord-root';
      this.root.className = 'cc-hud hidden';

      this.backdropEl = document.createElement('div');
      this.backdropEl.className = 'cc-backdrop';
      this.headerEl = document.createElement('header');
      this.headerEl.className = 'cc-header';
      this.mainEl = document.createElement('main');
      this.mainEl.className = 'cc-main';
      this.footerEl = document.createElement('footer');
      this.footerEl.className = 'cc-footer';
      this.toastsEl = document.createElement('div');
      this.toastsEl.id = 'couchcord-toasts';
      this.toastsEl.className = 'cc-toasts';
      this.modalSlotEl = document.createElement('div');
      this.modalSlotEl.id = 'couchcord-modal-slot';
      this.theaterBarEl = document.createElement('div');
      this.theaterBarEl.id = 'couchcord-theater-slot';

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

      this.root.addEventListener('click', (e) => {
        this.handleRootClick(e);
      });

      window.addEventListener('couchcord:request-quit', () => {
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
        new CustomEvent('couchcord:audio-prefs', {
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
      const confirmModal = this.modalSlotEl.querySelector('#couchcord-confirm-modal');
      if (confirmModal) return confirmModal;
      const lightboxModal = this.modalSlotEl.querySelector('#couchcord-lightbox-modal');
      if (lightboxModal) return lightboxModal;
      const msgModal = this.modalSlotEl.querySelector('#couchcord-msg-modal');
      if (msgModal) return msgModal;
      const sbModal = this.modalSlotEl.querySelector('#couchcord-soundboard-modal');
      if (sbModal) return sbModal;
      const gpModal = this.modalSlotEl.querySelector('#couchcord-group-picker-modal');
      if (gpModal) return gpModal;
      const guideModal = this.modalSlotEl.querySelector('#couchcord-guide-modal');
      if (guideModal) return guideModal;
      const dmModal = this.modalSlotEl.querySelector('#couchcord-dm-modal');
      if (dmModal) return dmModal;
      const groupModal = this.modalSlotEl.querySelector('#couchcord-group-modal');
      if (groupModal) return groupModal;
      const modal = this.modalSlotEl.querySelector('#couchcord-quick-modal');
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

    isConfirmModalOpen() {
      return this.confirmModal !== null;
    }

    isGuideModalOpen() {
      return this.guideModalOpen;
    }

    isDmChatOpen() {
      return this.activeTab === 'friends' && this.dmChatTargetId !== null;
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
      this.clearDisplayCountdown();
      this.confirmModal = null;
      this.lastFocusedKey = this.preModalFocusKey;
      this.preModalFocusKey = null;
      this.render(this.lastSnapshot);
    }

    openGuideModal() {
      sfx.select();
      this.clearDisplayCountdown();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = null;
      this.dmActionTargetId = null;
      this.confirmModal = null;
      this.guideModalOpen = true;
      this.lastFocusedKey = 'guide-close';
      this.refreshSystemSnapshot();
      this.render(this.lastSnapshot);
    }

    closeGuideModal() {
      if (!this.guideModalOpen) return;
      this.guideModalOpen = false;
      this.onboardingCompleted = true;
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
        title: 'Close CouchCord?',
        subtitle: 'Quit exits CouchCord completely, or choose Hide to Tray to keep background notifications.',
        confirmLabel: 'Quit CouchCord (✕)',
        altLabel: 'Hide to Tray',
        kind: 'quit-couchcord'
      };
      this.lastFocusedKey = 'confirm-primary';
      if (this.visible) {
        this.render(this.lastSnapshot);
      }
    }

    applyPersistedSettings(cfg) {
      this.ramSaver = Boolean(cfg.ramSaver);
      this.ecoSuspendMinutes =
        typeof cfg.ecoSuspendMinutes === 'number' && Number.isFinite(cfg.ecoSuspendMinutes)
          ? cfg.ecoSuspendMinutes
          : 3;
      if (typeof cfg.autoOsk === 'boolean') {
        this.autoOsk = cfg.autoOsk;
      }
      if (typeof cfg.spotifyNowPlayingToast === 'boolean') {
        this.spotifyNowPlayingToast = cfg.spotifyNowPlayingToast;
      }
      if (typeof cfg.spotifyAutoUnloadMinutes === 'number') {
        this.spotifyAutoUnloadMinutes = cfg.spotifyAutoUnloadMinutes;
      }
      if (cfg.preferredAudioOutputId !== undefined) {
        this.preferredAudioOutputId = cfg.preferredAudioOutputId ?? null;
      }
      if (cfg.preferredAudioInputId !== undefined) {
        this.preferredAudioInputId = cfg.preferredAudioInputId ?? null;
      }
      if (typeof cfg.audioHijackGuard === 'boolean') {
        this.audioHijackGuard = cfg.audioHijackGuard;
      }
      if (typeof cfg.pipPerfOverlay === 'boolean') {
        this.pipPerfOverlay = cfg.pipPerfOverlay;
      }
      if (typeof cfg.voiceDucking === 'boolean') {
        this.voiceDucking = cfg.voiceDucking;
      }
      this.emitAudioPrefsSync();
      if (typeof cfg.onboardingCompleted === 'boolean') {
        this.onboardingCompleted = cfg.onboardingCompleted;
        if (!cfg.onboardingCompleted && !this.guideModalOpen) {
          this.guideModalOpen = true;
          this.lastFocusedKey = 'guide-close';
        }
      }
      const op = Number(cfg.bgOpacity);
      if (Number.isFinite(op)) {
        this.bgOpacity = Math.round(Math.max(0.15, Math.min(0.95, op)) * 100) / 100;
        document.documentElement.style.setProperty('--cc-bg-opacity', this.bgOpacity.toFixed(2));
      }
      if (this.visible) {
        this.render(this.lastSnapshot);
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
      if (this.visible && (this.activeTab === 'music' || this.activeTab === 'settings' || sp?.isPlaying)) {
        this.render(this.lastSnapshot);
        this.patchSpotifyProgress();
      }
    }

    patchSpotifyProgress() {
      if (!this.visible || this.activeTab !== 'music' || !this.spotifySnap) return;
      const prog = Math.max(0, Math.min(100, this.spotifySnap.progressPct ?? 0));
      const fill = this.root.querySelector('.cc-sp-seek-bar .cc-telemetry-fill');
      if (fill) {
        fill.style.width = `${prog}%`;
      }
      const elapsedEl = this.root.querySelector('.cc-sp-elapsed');
      if (elapsedEl) {
        elapsedEl.textContent = this.spotifySnap.elapsedText || '0:00';
      }
      const durEl = this.root.querySelector('.cc-sp-duration');
      if (durEl) {
        durEl.textContent = this.spotifySnap.durationText || '0:00';
      }
      this.syncActiveLyricLine(true);
    }

    formatGpuTelemetryValue(hasGpu, gpuPct, gpuTempC) {
      const temp = typeof gpuTempC === 'number' ? `${Math.round(gpuTempC)}°C` : null;
      if (hasGpu) {
        return temp ? `${gpuPct}% • ${temp}` : `${gpuPct}%`;
      }
      return temp ?? 'N/A';
    }

    patchSystemTelemetry() {
      if (!this.visible || !this.systemSnap) return;
      const sys = this.systemSnap;
      if (this.activeTab === 'settings') {
        const ramPill = this.mainEl.querySelector('[data-cc-ram-pill]');
        if (ramPill) ramPill.textContent = `${sys.ramMb} MB`;
        const heroRam = this.mainEl.querySelector('[data-cc-hero-ram]');
        if (heroRam) {
          heroRam.textContent = `${sys.ramMb} MB • ${this.ramSaver ? 'Eco Guard' : 'Standard'}`;
        }
        return;
      }
      if (this.activeTab !== 'system') return;

      const cpuPct = Math.max(0, Math.min(100, sys.cpuPercent ?? 0));
      const ramPct = Math.max(0, Math.min(100, sys.ramPercent ?? 0));
      const ramUsedGb = ((sys.ramUsedMb ?? 0) / 1024).toFixed(1);
      const ramTotalGb = ((sys.ramTotalMb ?? 0) / 1024).toFixed(1);
      const hasGpu = typeof sys.gpuPercent === 'number';
      const gpuPct = hasGpu ? Math.max(0, Math.min(100, sys.gpuPercent ?? 0)) : 0;
      const gpuName = sys.gpuName || 'Graphics Adapter';
      const gpuVram =
        typeof sys.gpuVramUsedMb === 'number' && typeof sys.gpuVramTotalMb === 'number' && sys.gpuVramTotalMb > 0
          ? `${(sys.gpuVramUsedMb / 1024).toFixed(1)} / ${(sys.gpuVramTotalMb / 1024).toFixed(1)} GB VRAM`
          : gpuName;

      const applyTile = (key, valText, pct, subText) => {
        const tile = this.mainEl.querySelector(`[data-cc-telemetry-tile="${key}"]`);
        if (!tile) return;
        const valEl = tile.querySelector('.cc-telemetry-val');
        if (valEl) valEl.textContent = valText;
        const fillEl = tile.querySelector('.cc-telemetry-fill');
        if (fillEl) {
          fillEl.style.width = `${pct}%`;
          fillEl.classList.toggle('is-hot', pct >= 85);
          fillEl.classList.toggle('is-warn', pct >= 65 && pct < 85);
        }
        if (subText !== undefined) {
          const subEl = tile.querySelector('.cc-sys-sub');
          if (subEl) subEl.textContent = subText;
        }
      };

      applyTile('cpu', `${cpuPct}%`, cpuPct);
      applyTile(
        'ram',
        `${ramPct}%`,
        ramPct,
        sys.ramTotalMb ? `${ramUsedGb} / ${ramTotalGb} GB • CouchCord ${sys.ramMb} MB` : `CouchCord ${sys.ramMb} MB`
      );
      applyTile(
        'gpu',
        this.formatGpuTelemetryValue(hasGpu, gpuPct, sys.gpuTempC),
        gpuPct,
        gpuVram
      );
    }

    syncActiveLyricLine(smooth) {
      const box = this.root.querySelector('.cc-sp-lyrics');
      if (!box || !this.spotifySnap) return;
      const activeIdx = this.spotifySnap.activeLyricIndex ?? null;
      const rows = Array.from(box.querySelectorAll('.cc-sp-lyric-line'));
      rows.forEach((row, idx) => {
        const isActive = activeIdx !== null && idx === activeIdx;
        const isPassed = activeIdx !== null && idx < activeIdx;
        row.classList.toggle('is-active', isActive);
        row.classList.toggle('is-passed', isPassed);
      });
      if (activeIdx !== null && rows[activeIdx]) {
        const target = rows[activeIdx];
        const top = Math.max(0, target.offsetTop - box.clientHeight / 2 + target.offsetHeight / 2);
        if (Math.abs(box.scrollTop - top) > 4) {
          box.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
        }
      }
    }

    getActiveTab() {
      return this.activeTab;
    }

    isSpotifyActive() {
      return Boolean(this.spotifySnap?.active && !this.spotifySnap?.needsLogin);
    }

    switchMusicView(dir) {
      const order = ['home', 'playlists', 'liked', 'queue', 'search'];
      const curr = this.spotifySnap?.activeView || 'home';
      const idx = order.indexOf(curr);
      const nextIdx = idx === -1 ? 0 : (idx + dir + order.length) % order.length;
      const nextView = order[nextIdx];
      this.spotifyFilter = 'all';
      if (this.spotifySnap) {
        this.spotifySnap = { ...this.spotifySnap, activeView: nextView };
      }
      sfx.tab();
      this.lastFocusedKey = nextView === 'search' ? 'sp-search-osk' : `sp-view-${nextView}`;
      void ipc.spotifyControl('set-view', nextView);
      this.render(this.lastSnapshot);
    }

    quickSpotifyTrigger(dir) {
      if (!this.isSpotifyActive()) return;
      sfx.select();
      if (dir === -1) {
        void ipc.spotifyControl('toggle-play');
        this.pushToast(
          'Spotify Playback',
          this.spotifySnap?.isPlaying ? 'Paused' : 'Playing',
          'green'
        );
      } else {
        void ipc.spotifyControl('next');
        this.pushToast('Spotify Playback', 'Skipped to Next Track', 'green');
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
        void ipc.spotifyControl('seek', null, next);
      }, 110);
    }

    recordSpotifySearch(query) {
      const clean = query.trim();
      if (!clean) return;
      this.spotifyRecentSearches = [
        clean,
        ...this.spotifyRecentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase())
      ].slice(0, 6);
      safeStorageSet('couchcord.sp_searches.v1', JSON.stringify(this.spotifyRecentSearches));
    }

    setBgOpacity(next) {
      this.bgOpacity = Math.round(Math.max(0.15, Math.min(0.95, next)) * 100) / 100;
      safeStorageSet('couchcord.bg_opacity.v1', this.bgOpacity.toFixed(2));
      document.documentElement.style.setProperty('--cc-bg-opacity', this.bgOpacity.toFixed(2));
      void ipc.setBgOpacity(this.bgOpacity);
      this.render(this.lastSnapshot);
    }

    getControllers() {
      return this.syncedControllers ?? this.systemSnap?.controllers ?? [];
    }

    handleControllerBatteries(controllers) {
      for (const ctrl of controllers) {
        const key = ctrl.name || 'Controller';
        if (typeof ctrl.percent === 'number' && ctrl.percent <= 15 && !ctrl.charging) {
          if (!this.lowBatteryNotifiedKeys.has(key)) {
            this.lowBatteryNotifiedKeys.add(key);
            this.pushToast(
              'Controller Battery Low',
              `${key} is at ${Math.round(ctrl.percent)}% — plug in USB`,
              'rose'
            );
          }
        } else if (ctrl.charging || (typeof ctrl.percent === 'number' && ctrl.percent > 20)) {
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
        if (sys.preferredAudioOutputId !== undefined) {
          this.preferredAudioOutputId = sys.preferredAudioOutputId ?? null;
        }
        if (sys.preferredAudioInputId !== undefined) {
          this.preferredAudioInputId = sys.preferredAudioInputId ?? null;
        }
        if (typeof sys.audioHijackGuard === 'boolean') {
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
      const desiredMs = !this.visible
        ? 0
        : this.activeTab === 'system' || this.activeTab === 'settings'
        ? 4000
        : 10000;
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
      this.lastFocusedKey = 'dm-call-btn';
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
      this.lastFocusedKey = 'quick-preset-0';
      this.render(this.lastSnapshot);
    }

    openGroupModal(friend) {
      sfx.select();
      this.preModalFocusKey = this.lastFocusedKey;
      this.quickPingTarget = null;
      this.groupModalTargetId = friend.id;
      this.lastFocusedKey = 'group-sync-btn';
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
        this.bridge.syncFriendsDirectory('all');
      }
      this.lastFocusedKey = 'gp-pick-0';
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
      this.lastFocusedKey =
        (this.lastSnapshot.soundboardClips || []).length > 0 ? 'sb-clip-0' : 'sb-close';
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
      this.lastFocusedKey = 'msg-act-reply';
      this.render(this.lastSnapshot);
    }

    closeMessageModal() {
      if (this.lightboxImageUrl) {
        this.lightboxImageUrl = null;
        this.lastFocusedKey = this.activeMessageTarget ? 'msg-act-reply' : this.preModalFocusKey;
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

    onTabActivated() {
      if (this.activeTab === 'friends') {
        this.bridge.ensureDmsLoaded();
        if (this.friendsFilter !== 'recent') {
          this.bridge.syncFriendsDirectory(this.friendsFilter);
        }
      } else if (this.activeTab === 'servers') {
        const targetGuild =
          this.selectedGuildId ||
          this.lastSnapshot.servers.find((s) => s.active)?.id ||
          this.lastSnapshot.servers[0]?.id ||
          null;
        if (targetGuild && !this.autoScannedGuildIds.has(targetGuild)) {
          const hasVcs = this.lastSnapshot.voiceChannels.some((vc) => vc.guildId === targetGuild);
          const srv = this.lastSnapshot.servers.find((s) => s.id === targetGuild);
          if (!hasVcs && !srv?.active) {
            this.autoScannedGuildIds.add(targetGuild);
            this.bridge.selectServer(targetGuild);
          }
        }
      } else if (this.activeTab === 'music') {
        void ipc.spotifyGetState().then((sp) => {
          if (sp) this.setSpotifySnapshot(sp);
        });
      }
      if (this.activeTab === 'hub' || this.activeTab === 'system') {
        if (this.gameLibrary.length === 0) {
          this.loadGameLibrary(false);
        } else if (this.gameCovers.size === 0) {
          this.loadMissingGameCovers();
        }
      }
      this.syncSystemRefreshLoop();
      sfx.tab();
      this.lastFocusedKey = null;
      this.render(this.lastSnapshot);
    }

    switchTab(dir) {
      const order= ['hub', 'friends', 'servers', 'music', 'system', 'settings'];
      const idx = order.indexOf(this.activeTab);
      this.activeTab = order[(idx + dir + order.length) % order.length];
      this.onTabActivated();
    }

    setTab(tab) {
      if (this.activeTab === tab) return;
      this.activeTab = tab;
      this.onTabActivated();
    }

    setGamepadStatus(status) {
      const changed =
        this.gamepadStatus.connected !== status.connected ||
        this.gamepadStatus.name !== status.name;
      this.gamepadStatus = status;
      if (changed && this.visible) {
        this.render(this.lastSnapshot);
      }
    }

    pushToast(title, subtitle = '', tone = 'blurple') {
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
          el.classList.add('is-leaving');
        }
        window.setTimeout(() => {
          this.toasts = this.toasts.filter((t) => t.id !== id);
          if (this.visible) {
            this.renderToasts();
          }
        }, 170);
      }, 3000);
    }

    setVisible(visible, snap, immediate = false) {
      this.visible = visible;
      this.lastSnapshot = snap;
      if (!visible) {
        this.syncSystemRefreshLoop();
        this.lastRenderSig = '';
        this.hadIncomingCall = false;
        document.documentElement.classList.remove('cc-stream-theater');
        this.theaterBarEl.innerHTML = '';
        this.lastTheaterKey = '';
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
          this.root.classList.add('hidden');
          this.root.classList.remove('is-entering', 'is-leaving');
          this.mainEl.innerHTML = '';
          this.modalSlotEl.innerHTML = '';
          this.lastHeaderSig = '';
          this.lastFooterSig = '';
          this.lastMainSig = '';
          this.lastTabStageKey = '';
          this.lastModalKey = 'none';
          return;
        }
        if (!this.root.classList.contains('hidden') && !this.root.classList.contains('is-leaving')) {
          this.root.classList.remove('is-entering');
          this.root.classList.add('is-leaving');
          if (this.hideAnimTimer !== null) {
            window.clearTimeout(this.hideAnimTimer);
          }
          this.hideAnimTimer = window.setTimeout(() => {
            this.hideAnimTimer = null;
            if (this.visible) return;
            this.gameCovers.clear();
            this.root.classList.add('hidden');
            this.root.classList.remove('is-leaving');
            this.mainEl.innerHTML = '';
            this.modalSlotEl.innerHTML = '';
            this.lastHeaderSig = '';
            this.lastFooterSig = '';
            this.lastMainSig = '';
            this.lastTabStageKey = '';
            this.lastModalKey = 'none';
          }, 145);
        } else if (this.root.classList.contains('hidden')) {
          this.gameCovers.clear();
        }
        return;
      }

      if (this.hideAnimTimer !== null) {
        window.clearTimeout(this.hideAnimTimer);
        this.hideAnimTimer = null;
      }
      const wasHidden =
        this.root.classList.contains('hidden') || this.root.classList.contains('is-leaving');
      this.root.classList.remove('hidden', 'is-leaving');
      if (wasHidden) {
        this.root.classList.add('is-entering');
        if (this.enterAnimTimer !== null) {
          window.clearTimeout(this.enterAnimTimer);
        }
        this.enterAnimTimer = window.setTimeout(() => {
          this.enterAnimTimer = null;
          this.root.classList.remove('is-entering');
        }, 160);
      }
      this.syncSystemRefreshLoop();
      if (this.activeTab === 'hub' || this.activeTab === 'system') {
        if (this.gameLibrary.length === 0) {
          this.loadGameLibrary(false);
        } else if (this.gameCovers.size === 0) {
          this.loadMissingGameCovers();
        }
      }
      this.render(snap);
      this.renderToasts();
    }

    loadGameLibrary(forceRefresh = false) {
      if (forceRefresh) {
        this.gameCovers.clear();
      }
      if (this.gameLibraryLoading && !forceRefresh) return;
      this.gameLibraryLoading = true;
      void ipc.getGameLibrary(forceRefresh).then((games) => {
        this.gameLibraryLoading = false;
        if (Array.isArray(games)) {
          this.gameLibrary = games;
          this.loadMissingGameCovers();
          if (this.visible && (this.activeTab === 'hub' || this.activeTab === 'system')) {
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
      const missingIds = prioritized
        .slice(0, 24)
        .map((g) => g.id)
        .filter((id) => Boolean(id) && !this.gameCovers.has(id));
      if (missingIds.length === 0) return;
      this.gameCoversLoading = true;
      void ipc.getGameCovers(missingIds).then((covers) => {
        this.gameCoversLoading = false;
        if (!this.visible) {
          this.gameCovers.clear();
          return;
        }
        if (!covers || typeof covers !== 'object') return;
        let added = false;
        for (const [id, dataUrl] of Object.entries(covers)) {
          if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
            if (!this.gameCovers.has(id) && this.gameCovers.size >= 24) {
              const oldestKey = this.gameCovers.keys().next().value;
              if (oldestKey !== undefined) {
                this.gameCovers.delete(oldestKey);
              }
            }
            this.gameCovers.set(id, dataUrl);
            added = true;
          }
        }
        if (added && this.visible && (this.activeTab === 'hub' || this.activeTab === 'system')) {
          this.render(this.lastSnapshot);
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
      if (!prefId || !sys) return 'TV Audio';
      return sys.audioOutputs.find((d) => d.id === prefId)?.name || 'TV Audio';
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
        ff: this.activeTab === 'friends' ? this.friendsFilter : null,
        qp: this.quickPingTarget?.id ?? null,
        gm: this.groupModalTargetId,
        da: this.dmActionTargetId,
        gpm: this.groupPickerMode,
        gps: this.groupPickerMode ? Array.from(this.groupPickerSelected).sort().join(',') : '',
        sb: this.soundboardModalOpen,
        mm: this.activeMessageTarget?.id ?? null,
        lb: this.lightboxImageUrl,
        mix: this.gameChatBalance,
        cm: this.confirmModal,
        gd: this.guideModalOpen,
        sys:
          this.activeTab === 'system' || this.activeTab === 'settings'
            ? {
                sys: this.systemSnap
                  ? {
                      ...this.systemSnap,
                      cpuPercent: 0,
                      ramPercent: 0,
                      ramUsedMb: 0,
                      ramMb: 0,
                      gpuPercent: null,
                      gpuVramUsedMb: null,
                      gpuTempC: null
                    }
                  : null,
                ctrls: this.syncedControllers
              }
            : {
                ctrl: primaryCtrl,
                disp: audioDisplaced,
                prefOut: this.preferredAudioOutputId,
                game: activeGame?.hwnd ?? null,
                ds4: this.systemSnap?.ds4Synced,
                auto: this.systemSnap?.autostartEnabled
              },
        sp:
          this.activeTab === 'music'
            ? this.spotifySnap
              ? { ...this.spotifySnap, elapsedText: '', progressPct: 0, activeLyricIndex: null }
              : null
            : this.spotifySnap?.active
            ? { active: true, p: this.spotifySnap.isPlaying, t: this.spotifySnap.trackTitle }
            : null,
        spf: this.activeTab === 'music' ? this.spotifyFilter : null,
        spr: this.activeTab === 'music' ? this.spotifyRecentSearches : null,
        games: this.activeTab === 'hub' || this.activeTab === 'system' ? this.gameLibrary : null,
        covers:
          this.activeTab === 'hub' || this.activeTab === 'system'
            ? Array.from(this.gameCovers.keys())
            : null,
        op: this.bgOpacity,
        ram: this.ramSaver,
        eco: this.ecoSuspendMinutes,
        aosk: this.autoOsk,
        ahg: this.audioHijackGuard,
        ppo: this.pipPerfOverlay,
        vd: this.voiceDucking,
        spt: this.spotifyNowPlayingToast,
        spu: this.spotifyAutoUnloadMinutes,
        gp: this.gamepadStatus,
        sfx: sfx.enabled,
        snap
      });
      if (renderSig === this.lastRenderSig) {
        this.patchSpotifyProgress();
        this.patchSystemTelemetry();
        return;
      }
      this.lastRenderSig = renderSig;

      const hasIncoming = Boolean(snap.incomingCall);
      if (hasIncoming && !this.hadIncomingCall) {
        sfx.incomingCall();
        if (
          !this.confirmModal &&
          !this.guideModalOpen &&
          !this.quickPingTarget &&
          !this.groupModalTargetId &&
          !this.dmActionTargetId &&
          !this.groupPickerMode &&
          !this.soundboardModalOpen &&
          !this.activeMessageTarget &&
          !this.lightboxImageUrl &&
          !this.osk.isOpen()
        ) {
          this.lastFocusedKey = 'incoming-answer';
        }
      }
      this.hadIncomingCall = hasIncoming;

      const theaterKey = snap.isWatchingStream ? `watch:${snap.activeStreamOwner || ''}` : '';
      document.documentElement.classList.toggle('cc-stream-theater', Boolean(snap.isWatchingStream));
      if (theaterKey !== this.lastTheaterKey) {
        this.lastTheaterKey = theaterKey;
        this.theaterBarEl.innerHTML = snap.isWatchingStream
          ? `
            <div class="cc-theater-bar">
              <div class="cc-theater-info">
                <span class="cc-live-dot"></span>
                <span>Watching ${escapeHtml(snap.activeStreamOwner || 'Stream')} • ○ Exit Theater</span>
              </div>
              <button type="button"
                      class="cc-btn cc-btn-danger cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="theater-exit"
                      data-cc-action="exit-theater">
                Exit Theater (○)
              </button>
            </div>
          `
          : '';
      }

      // 1. Patch Header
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

      // 2. Patch Main Stage
      const incomingBannerHtml = snap.incomingCall
        ? this.renderIncomingCallBanner(snap.incomingCall)
        : '';
      const bodyHtml =
        this.activeTab === 'hub'
          ? this.renderHubTab(snap)
          : this.activeTab === 'friends'
          ? this.renderFriendsTab(snap)
          : this.activeTab === 'servers'
          ? this.renderServersTab(snap)
          : this.activeTab === 'music'
          ? this.renderMusicTab()
          : this.activeTab === 'system'
          ? this.renderSystemTab()
          : this.renderSettingsTab(snap);

      const musicSubKey =
        this.activeTab === 'music'
          ? this.spotifySnap?.active
            ? this.spotifySnap.needsLogin
              ? 'login'
              : this.spotifySnap.authenticated
              ? this.spotifySnap.activeView || 'home'
              : 'boot'
            : 'standby'
          : '';
      const tabStageKey = `${this.activeTab}:${this.dmChatTargetId ?? ''}:${
        this.activeTab === 'friends' ? this.friendsFilter : ''
      }:${musicSubKey}`;
      const mainSig = `${tabStageKey}::${incomingBannerHtml}::${bodyHtml}`;

      if (mainSig !== this.lastMainSig) {
        const stageChanged = tabStageKey !== this.lastTabStageKey;
        this.lastTabStageKey = tabStageKey;

        const prevMainScroll = this.mainEl.scrollTop;
        const scrollMap = new Map();
        this.mainEl.querySelectorAll('[data-cc-scroll-key]').forEach((el) => {
          const key = el.getAttribute('data-cc-scroll-key');
          if (key) scrollMap.set(key, el.scrollTop);
        });
        const prevFeed = this.mainEl.querySelector('.cc-chat-feed');
        const prevFeedScroll = prevFeed?.scrollTop ?? 0;
        const prevFeedAtBottom = prevFeed
          ? prevFeed.scrollHeight - prevFeed.scrollTop - prevFeed.clientHeight <= 24
          : true;
        const currentFeedKey = `${this.activeTab}:${this.dmChatTargetId ?? ''}:${snap.activeServerName}:${snap.activeChannelName}`;
        const feedChanged = currentFeedKey !== this.lastFeedKey;
        this.lastFeedKey = currentFeedKey;

        this.mainEl.innerHTML = `
          ${incomingBannerHtml}
          <div class="cc-tab-stage ${stageChanged ? 'is-entering' : ''}">
            ${bodyHtml}
          </div>
        `;

        if (!stageChanged && prevMainScroll > 0) {
          this.mainEl.scrollTop = prevMainScroll;
        }
        if (!stageChanged) {
          this.mainEl.querySelectorAll('[data-cc-scroll-key]').forEach((el) => {
            const key = el.getAttribute('data-cc-scroll-key');
            if (!key) return;
            const saved = scrollMap.get(key);
            if (typeof saved === 'number' && saved > 0) {
              el.scrollTop = saved;
            }
          });
        }
        const nextFeed = this.mainEl.querySelector('.cc-chat-feed');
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

      // 3. Patch Footer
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

      // 4. Patch Modal Slot (only when modal key changes so background scrapes never flicker open modals)
      const groupTarget = this.groupModalTargetId
        ? snap.friends.find((f) => f.id === this.groupModalTargetId) || null
        : null;
      const dmTarget = this.dmActionTargetId
        ? snap.friends.find((f) => f.id === this.dmActionTargetId) || null
        : null;

      let modalKey = 'none';
      let modalHtml = '';
      if (this.confirmModal) {
        const m = this.confirmModal;
        modalKey = `confirm:${m.kind}:${m.hwnd ?? ''}:${m.powerAction ?? ''}:${m.title}`;
        modalHtml = this.renderConfirmModal(m);
      } else if (this.lightboxImageUrl) {
        modalKey = `lightbox:${this.lightboxImageUrl}`;
        modalHtml = this.renderLightboxModal(this.lightboxImageUrl);
      } else if (this.activeMessageTarget) {
        const m = this.activeMessageTarget;
        modalKey = `msg:${m.id}:${m.reactions?.length ?? 0}`;
        modalHtml = this.renderMessageModal(m);
      } else if (this.soundboardModalOpen) {
        const clips = snap.soundboardClips || [];
        modalKey = `soundboard:${clips.map((c) => c.id).join(',')}`;
        modalHtml = this.renderSoundboardModal(snap);
      } else if (this.groupPickerMode) {
        modalKey = `gpick:${this.groupPickerMode}:${Array.from(this.groupPickerSelected).sort().join(',')}:${snap.friendsDirectory.length}:${snap.friends.length}`;
        modalHtml = this.renderGroupPickerModal(snap);
      } else if (this.guideModalOpen) {
        const ctrlReady = this.gamepadStatus.connected || this.getControllers().length > 0;
        const ds4Ready = Boolean(this.systemSnap?.ds4Synced);
        const tvReady = Boolean(this.systemSnap?.preferredAudioOutputId ?? this.preferredAudioOutputId);
        const bootReady = Boolean(this.systemSnap?.autostartEnabled);
        modalKey = `guide:${ctrlReady ? 1 : 0}:${ds4Ready ? 1 : 0}:${tvReady ? 1 : 0}:${bootReady ? 1 : 0}`;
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

      if (modalKey !== this.lastModalKey) {
        this.modalSlotEl.innerHTML = modalHtml;
        this.lastModalKey = modalKey;
      }

      this.onFocusRestore?.(this.lastFocusedKey);
    }

    renderHeader(snap, primaryCtrl) {
      const gpName = this.gamepadStatus.connected
        ? this.gamepadStatus.name || primaryCtrl?.name || 'Controller'
        : primaryCtrl
        ? primaryCtrl.name || 'Controller'
        : 'D-Pad Ready';
      const isConnected = this.gamepadStatus.connected || Boolean(primaryCtrl);
      const hasBat = Boolean(primaryCtrl && typeof primaryCtrl.percent === 'number');
      const batPct = hasBat ? (primaryCtrl.percent) : 0;
      const isLowBat = Boolean(primaryCtrl && hasBat && batPct <= 15 && !primaryCtrl.charging);
      const batHtml =
        primaryCtrl && hasBat
          ? `<span class="cc-gp-bat ${isLowBat ? 'is-low' : ''}">${primaryCtrl.charging ? '⚡' : '🔋'} ${Math.round(batPct)}%</span>`
          : '';

      return `
        <div class="cc-header-left">
          <div class="cc-mac-controls" role="group" aria-label="Window Controls">
            <button type="button" class="cc-mac-btn is-close" data-cc-focusable="true" data-cc-focus-key="hdr-close" data-cc-action="close-app" title="Close CouchCord" aria-label="Close CouchCord">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/><line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/></svg>
            </button>
            <button type="button" class="cc-mac-btn is-hide" data-cc-focusable="true" data-cc-focus-key="hdr-hide" data-cc-action="hide-overlay" title="${snap.inVoice ? 'Minimize to Voice PiP (Share / L3+R3)' : 'Hide to Tray (Share / L3+R3)'}" aria-label="Hide CouchCord">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2.5" y1="6" x2="9.5" y2="6"/></svg>
            </button>
            <button type="button" class="cc-mac-btn is-max" data-cc-focusable="true" data-cc-focus-key="hdr-max" data-cc-action="toggle-maximize" title="Maximize / Restore" aria-label="Maximize or Restore">
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 2 10 2 10 5"/><polyline points="5 10 2 10 2 7"/><line x1="10" y1="2" x2="6.5" y2="5.5"/><line x1="2" y1="10" x2="5.5" y2="6.5"/></svg>
            </button>
          </div>

          <div class="cc-brand">
            <div class="cc-brand-badge">${ICONS.gamepad}</div>
            <div>
              <div class="cc-brand-title">CouchCord</div>
              <div class="cc-brand-sub">Console Party OS</div>
            </div>
          </div>

          <nav class="cc-tabs" aria-label="Console Tabs">
            <button type="button" class="cc-bumper-btn" data-cc-action="tab-prev" title="Previous Tab (L1 / Q)">L1</button>
            <button type="button" class="cc-tab ${this.activeTab === 'hub' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-hub" data-cc-tab="hub">${ICONS.radio}<span>Voice Hub</span></button>
            <button type="button" class="cc-tab ${this.activeTab === 'friends' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-friends" data-cc-tab="friends">${ICONS.users}<span>Friends &amp; DMs</span></button>
            <button type="button" class="cc-tab ${this.activeTab === 'servers' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-servers" data-cc-tab="servers">${ICONS.grid}<span>Servers</span></button>
            <button type="button" class="cc-tab ${this.activeTab === 'music' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-music" data-cc-tab="music">${ICONS.music}<span>Music</span>${this.spotifySnap?.isPlaying ? '<span class="cc-sp-tab-dot" title="Playing"></span>' : ''}</button>
            <button type="button" class="cc-tab ${this.activeTab === 'system' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-system" data-cc-tab="system">${ICONS.cpu}<span>System</span></button>
            <button type="button" class="cc-tab ${this.activeTab === 'settings' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-settings" data-cc-tab="settings">${ICONS.sliders}<span>Settings</span></button>
            <button type="button" class="cc-bumper-btn" data-cc-action="tab-next" title="Next Tab (R1 / E)">R1</button>
          </nav>
        </div>

        <div class="cc-header-right">
          <button type="button" class="cc-icon-btn" data-cc-focusable="true" data-cc-focus-key="hdr-sfx" data-cc-action="toggle-sfx">
            ${ICONS.volume}
            <span>${sfx.enabled ? 'SFX On' : 'SFX Off'}</span>
          </button>
          <div class="cc-gp-pill ${isConnected ? 'is-connected' : ''} ${isLowBat ? 'is-low-bat' : ''}" title="${escapeAttr(gpName)}">
            <span class="cc-gp-dot"></span>
            ${ICONS.gamepad}
            <span class="cc-gp-pill-label">${escapeHtml(gpName)}</span>
            ${batHtml}
          </div>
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
          <span><b class="cc-glyph cc-cross">✕</b> ${snap.incomingCall ? 'Answer' : 'Select'}</span>
          <span><b class="cc-glyph cc-circle">○</b> Back</span>
          <span><b class="cc-glyph cc-square">□</b> ${snap.selfMuted ? 'Unmute' : 'Mute'}</span>
          <span><b class="cc-glyph cc-triangle">△</b> ${snap.selfDeafened ? 'Undeafen' : 'Deafen'}</span>
          <span><b class="cc-bumper">L1 / R1</b> Tabs</span>
          ${
            this.activeTab === 'music' && this.isSpotifyActive()
              ? '<span><b class="cc-bumper">L2 / R2</b> Views</span>'
              : this.isSpotifyActive()
              ? '<span><b class="cc-bumper">L2 / R2</b> ♪ Play/Next</span>'
              : ''
          }
        </div>
        <div class="cc-prompts-right">
          <span><b class="cc-bumper">SHARE</b> ${snap.inVoice ? 'PiP' : 'Hide'}</span>
          <span><b class="cc-bumper">OPTIONS</b> Classic</span>
        </div>
      `;
    }

    renderToasts() {
      const container = this.toastsEl;
      if (!container) return;
      const activeIds = new Set(this.toasts.map((t) => String(t.id)));
      Array.from(container.children).forEach((child) => {
        const tid = child.getAttribute('data-cc-toast-id');
        if (!tid || !activeIds.has(tid)) {
          child.remove();
        }
      });
      for (const t of this.toasts) {
        const tid = String(t.id);
        let node = container.querySelector(`[data-cc-toast-id="${tid}"]`);
        if (!node) {
          const wrapper = document.createElement('div');
          wrapper.innerHTML = `
            <div class="cc-toast tone-${t.tone} ${t.leaving ? 'is-leaving' : ''}" data-cc-toast-id="${tid}">
              <div class="cc-toast-bar"></div>
              <div>
                <div class="cc-toast-title">${escapeHtml(t.title)}</div>
                ${t.subtitle ? `<div class="cc-toast-sub">${escapeHtml(t.subtitle)}</div>` : ''}
              </div>
            </div>
          `;
          node = wrapper.firstElementChild;
          if (node) container.appendChild(node);
        } else if (t.leaving) {
          node.classList.add('is-leaving');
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
              <b class="cc-glyph cc-cross">✕</b> Answer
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
      return (
        fr.id === snap.connectedDmId ||
        fr.id === `private-channels-${snap.connectedDmId}` ||
        fr.href.endsWith(`/${snap.connectedDmId}`)
      );
    }

    renderHubTab(snap) {
      const activeGame = this.getActiveGame();
      const returnGameHtml = activeGame
        ? `
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary cc-return-game-pill"
                  data-cc-focusable="true"
                  data-cc-focus-key="dock-return-game"
                  data-cc-action="refocus-game">
            🎮 Return to Game • ${escapeHtml(activeGame.title.slice(0, 22))}
          </button>
        `
        : '';

      const isOutgoingRinging = Boolean(
        snap.inVoice && snap.outgoingCallName && !snap.participants.some((p) => !p.isSelf)
      );
      const dockHtml = snap.inVoice
        ? `
          <div class="cc-card cc-dock is-connected ${isOutgoingRinging ? 'is-ringing' : ''}">
            <div class="cc-dock-head">
              <div>
                <div class="cc-live-badge ${isOutgoingRinging ? 'is-ringing' : ''}"><span class="cc-live-dot"></span> ${
                  isOutgoingRinging ? 'Ringing...' : 'Voice Connected'
                }</div>
                <h2 class="cc-h2">${escapeHtml(
                  snap.voiceChannelName ||
                    (isOutgoingRinging ? snap.outgoingCallName || 'Outgoing Call' : 'Voice Channel')
                )}</h2>
                <div class="cc-muted-text">${escapeHtml(
                  isOutgoingRinging
                    ? `Calling ${snap.outgoingCallName}`
                    : snap.voiceServerName || 'Active Call'
                )}</div>
              </div>
              <button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="dock-leave" data-cc-action="${
                isOutgoingRinging ? 'cancel-call' : 'disconnect'
              }">
                ${isOutgoingRinging ? 'Cancel Call' : 'Leave'}
              </button>
            </div>

            <div class="cc-member-list">
              ${snap.participants
                .map(
                  (m) => `
                <div class="cc-member-row ${m.isSpeaking ? 'is-speaking' : ''}"
                     data-cc-focusable="true"
                     data-cc-focus-key="member-${escapeAttr(m.id)}"
                     data-cc-volume-user="${m.isSelf ? '' : escapeAttr(m.id)}"
                     data-cc-volume-val="${m.volume}"
                     data-cc-action="${m.isSelf ? 'toggle-mute' : 'noop'}">
                  <div class="cc-member-info">
                    <div class="cc-avatar ${m.isSpeaking ? 'is-speaking' : ''}" style="background:${escapeAttr(m.color)}">
                      ${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}
                    </div>
                    <div class="cc-member-text">
                      <div class="cc-member-name">${escapeHtml(m.name)} ${m.isSelf ? '<span class="cc-you">YOU</span>' : ''}${m.isStreaming ? '<span class="cc-live-stream-pill">🔴 LIVE</span>' : ''}</div>
                      <div class="cc-member-state">${
                        m.isSpeaking
                          ? 'Speaking'
                          : m.localMuted
                          ? 'Local Muted • ✕ Unmute'
                          : m.deafened
                          ? 'Deafened'
                          : m.muted
                          ? 'Muted'
                          : !m.isSelf
                          ? 'Connected • ◀▶ Vol • ✕ Mute'
                          : 'Connected'
                      }</div>
                    </div>
                  </div>
                  <div class="cc-member-controls">
                    ${
                      !m.isSelf
                        ? `
                      <div class="cc-vol-pill" title="Left / Right D-pad to adjust volume">
                        <button type="button" class="cc-vol-step" data-cc-vol-delta="-10" data-cc-vol-id="${escapeAttr(m.id)}" aria-label="Decrease volume">−</button>
                        <div class="cc-vol-track"><div class="cc-vol-track-fill" style="width:${Math.min(100, Math.round(m.volume / 2))}%"></div></div>
                        <span>${m.volume}%</span>
                        <button type="button" class="cc-vol-step" data-cc-vol-delta="10" data-cc-vol-id="${escapeAttr(m.id)}" aria-label="Increase volume">+</button>
                      </div>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-mute-pill-btn ${m.localMuted ? 'is-active-danger' : ''}"
                              data-cc-user-mute="${escapeAttr(m.id)}"
                              title="Mute / Unmute ${escapeAttr(m.name)} (✕)">
                        ${m.localMuted ? ICONS.micOff : ICONS.mic}
                        <span>${m.localMuted ? 'Muted' : 'Mute'}</span>
                      </button>
                      ${
                        m.isStreaming
                          ? `<button type="button"
                                     class="cc-btn cc-btn-sm cc-btn-answer"
                                     data-cc-focusable="true"
                                     data-cc-focus-key="member-watch-${escapeAttr(m.id)}"
                                     data-cc-watch-stream="${escapeAttr(m.name)}">
                               ${snap.isWatchingStream && snap.activeStreamOwner === m.name ? 'Watching' : 'Watch'}
                             </button>`
                          : ''
                      }
                    `
                        : ''
                    }
                    ${m.muted ? '<span class="cc-status-tag is-danger">Muted</span>' : ''}
                    ${m.deafened ? '<span class="cc-status-tag is-danger">Deaf</span>' : ''}
                  </div>
                </div>
              `
                )
                .join('')}
            </div>

            <div class="cc-dock-actions">
              <button type="button" class="cc-btn ${snap.selfMuted ? 'is-active-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="dock-mute" data-cc-action="toggle-mute">
                <b class="cc-glyph cc-square">□</b> ${snap.selfMuted ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" class="cc-btn ${snap.selfDeafened ? 'is-active-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="dock-deafen" data-cc-action="toggle-deafen">
                <b class="cc-glyph cc-triangle">△</b> ${snap.selfDeafened ? 'Undeafen' : 'Deafen'}
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dock-pip" data-cc-action="enter-pip">
                <b class="cc-bumper">L3+R3</b> PiP
              </button>
              <button type="button" class="cc-btn ${snap.isScreenSharing ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="dock-share-screen" data-cc-action="toggle-screen-share">
                🖥 ${snap.isScreenSharing ? 'Stop Share' : 'Screen'}
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dock-soundboard" data-cc-action="open-soundboard">
                🎵 Soundboard
              </button>
            </div>
            ${returnGameHtml}
            ${this.renderDiscordAudioBar(snap)}
            ${this.renderGameChatBalanceSlider('dock-game-chat-mix', true)}
          </div>
        `
        : (() => {
            const quickVc = snap.voiceChannels[0] || null;
            const quickRejoinHtml = quickVc
              ? `
                <button type="button"
                        class="cc-quick-rejoin"
                        data-cc-focusable="true"
                        data-cc-focus-key="dock-quick-rejoin"
                        data-cc-join-vc="${escapeAttr(quickVc.id)}"
                        data-cc-join-guild="${escapeAttr(quickVc.guildId)}">
                  <div class="cc-vc-left">
                    <div class="cc-srv-badge" style="background:${escapeAttr(quickVc.guildColor)}">${escapeHtml(quickVc.guildShort)}</div>
                    <div class="cc-vc-info">
                      <div class="cc-vc-meta">Quick Join • ${escapeHtml(quickVc.guildName)}</div>
                      <div class="cc-vc-title">${escapeHtml(quickVc.name)}</div>
                    </div>
                  </div>
                  <span class="cc-join-pill">✕ Join</span>
                </button>
              `
              : `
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
                    <div class="cc-avatar ${snap.selfSpeaking ? 'is-speaking' : ''}" style="background:#5865F2">
                      ${snap.selfAvatarUrl ? `<img src="${escapeAttr(snap.selfAvatarUrl)}" alt="" />` : escapeHtml(snap.selfInitials)}
                    </div>
                    <div class="cc-member-text">
                      <div class="cc-member-name">${escapeHtml(snap.selfName)}</div>
                      <div class="cc-member-state">${snap.selfDeafened ? 'Deafened' : snap.selfMuted ? 'Mic Muted' : 'Open Mic Ready'}</div>
                    </div>
                  </div>
                  <div class="cc-dock-actions-inline">
                    <button type="button" class="cc-btn ${snap.selfMuted ? 'is-active-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="dock-mute" data-cc-action="toggle-mute">
                      ${snap.selfMuted ? ICONS.micOff : ICONS.mic}
                      <span>${snap.selfMuted ? 'Muted' : 'Mute'}</span>
                    </button>
                    <button type="button" class="cc-btn ${snap.selfDeafened ? 'is-active-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="dock-deafen" data-cc-action="toggle-deafen">
                      ${snap.selfDeafened ? ICONS.volumeX : ICONS.headphones}
                      <span>${snap.selfDeafened ? 'Deaf' : 'Audio'}</span>
                    </button>
                  </div>
                </div>
                ${returnGameHtml}
                ${this.renderDiscordAudioBar(snap)}
              </div>
            `;
          })();

      const ongoingDmListHtml = snap.ongoingDmCalls
        .map(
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
                  <div class="cc-vc-meta">${dm.isGroup ? 'Group DM Call' : 'Direct Message Call'} • Ongoing</div>
                  <div class="cc-vc-title">${escapeHtml(dm.name)}</div>
                  ${
                    dm.participants.length > 0
                      ? `<div class="cc-vc-members">${escapeHtml(dm.participants.map((p) => p.name).join(', '))}</div>`
                      : ''
                  }
                </div>
              </div>
              <div class="cc-vc-right">
                ${
                  dm.participants.length > 0
                    ? `
                  <div class="cc-vc-avatars">
                    ${dm.participants
                      .slice(0, 3)
                      .map(
                        (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
                      )
                      .join('')}
                  </div>
                  <span class="cc-occ-pill is-live">${dm.participants.length} In Call</span>
                `
                    : '<span class="cc-occ-pill is-live">In Call</span>'
                }
                <span class="cc-join-pill is-join">Join Call</span>
              </div>
            </button>
          `
        )
        .join('');

      const voiceListHtml =
        snap.voiceChannels.length > 0 || snap.ongoingDmCalls.length > 0
          ? ongoingDmListHtml +
            snap.voiceChannels
              .slice(0, Math.max(2, 7 - snap.ongoingDmCalls.length))
              .map(
                (vc) => `
            <div class="cc-vc-row">
              <button type="button"
                      class="cc-vc-card ${vc.joined ? 'is-joined' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="vc-${escapeAttr(vc.id)}"
                      data-cc-join-vc="${escapeAttr(vc.id)}"
                      data-cc-join-guild="${escapeAttr(vc.guildId)}"
                      data-cc-vc-joined="${vc.joined ? 'true' : 'false'}">
                <div class="cc-vc-left">
                  <div class="cc-srv-badge" style="background:${escapeAttr(vc.guildColor)}">${escapeHtml(vc.guildShort)}</div>
                  <div class="cc-vc-info">
                    <div class="cc-vc-meta">${escapeHtml(vc.guildName)} ${vc.pinned ? '• ★ Pinned' : ''}</div>
                    <div class="cc-vc-title">${escapeHtml(vc.name)}</div>
                    ${
                      vc.members.length > 0
                        ? `<div class="cc-vc-members">${escapeHtml(vc.members.map((m) => m.name).join(', '))}</div>`
                        : ''
                    }
                  </div>
                </div>
                <div class="cc-vc-right">
                  ${
                    vc.members.length > 0
                      ? `
                    <div class="cc-vc-avatars">
                      ${vc.members
                        .slice(0, 3)
                        .map(
                          (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
                        )
                        .join('')}
                    </div>
                    <span class="cc-occ-pill is-live">${vc.members.length} Active</span>
                  `
                      : '<span class="cc-occ-pill">Empty</span>'
                  }
                  <span class="cc-join-pill ${vc.joined ? 'is-leave' : ''}">${vc.joined ? 'Connected • Leave' : 'Join'}</span>
                </div>
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-vc-pin-btn ${vc.pinned ? 'is-pinned' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="vc-pin-${escapeAttr(vc.id)}"
                      data-cc-pin-vc="${escapeAttr(vc.id)}"
                      title="${vc.pinned ? 'Unpin Room' : 'Pin Room to Top'}">
                ${vc.pinned ? '★' : '☆'}
              </button>
            </div>
          `
              )
              .join('')
          : `
            <div class="cc-empty-card">
              <div class="cc-h3">No cached voice rooms yet</div>
              <p class="cc-body-text">Select a server below or open the Servers tab to scan its voice rooms.</p>
              <div class="cc-server-chips">
                ${snap.servers
                  .slice(0, 4)
                  .map(
                    (s) => `
                  <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="quick-srv-${escapeAttr(s.id)}" data-cc-select-srv="${escapeAttr(s.id)}">
                    ${escapeHtml(s.name)}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `;

      const prioritizedFriends = [...snap.friends].sort((a, b) => {
        const aLive = a.activeCall && !this.isFriendConnected(snap, a) ? 1 : 0;
        const bLive = b.activeCall && !this.isFriendConnected(snap, b) ? 1 : 0;
        return bLive - aLive;
      });

      const friendsRailHtml =
        prioritizedFriends.length > 0
          ? prioritizedFriends
              .slice(0, 5)
              .map((fr) => {
                const isConnected = this.isFriendConnected(snap, fr);
                const isJoinableCall = Boolean(fr.activeCall && !isConnected);
                return `
            <div class="cc-friend-card ${isJoinableCall ? 'is-in-call' : ''}"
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
                  <div class="cc-friend-name ${fr.isGroup ? 'is-group' : ''}">
                    ${escapeHtml(fr.name)}
                    ${fr.isGroup ? `<span class="cc-group-badge">GROUP${fr.memberCount ? ` • ${fr.memberCount}` : ''}</span>` : ''}
                    ${isJoinableCall ? '<span class="cc-occ-pill is-live cc-mini-live-pill">In Call</span>' : ''}
                  </div>
                  <div class="cc-friend-sub ${fr.isGroup ? 'is-group' : ''}">
                    ${escapeHtml(
                      fr.isGroup && fr.groupMembers.length > 0 && !isJoinableCall
                        ? fr.groupMembers.join(', ')
                        : fr.statusText
                    )}
                  </div>
                  ${fr.activityGame ? `<span class="cc-game-pill">🎮 ${escapeHtml(fr.activityGame)}</span>` : ''}
                </div>
                ${fr.unread ? '<span class="cc-unread-dot" title="Unread"></span>' : ''}
              </div>
              <div class="cc-friend-actions">
                <span class="cc-call-tag ${isJoinableCall ? 'is-join' : isConnected ? 'is-joined' : ''}">${isConnected ? '✓ Connected' : isJoinableCall ? '✕ Join Call' : '✕ Call'}</span>
                ${
                  fr.isGroup
                    ? `<button type="button" class="cc-ping-tag cc-mini-btn" data-cc-members-btn="${escapeAttr(fr.id)}">Members</button>`
                    : '<span class="cc-ping-tag">□ Ping</span>'
                }
              </div>
            </div>
          `;
              })
              .join('')
          : `<div class="cc-empty-inline">Open Direct Messages in Discord to populate your online friends rail.</div>`;

      return `
        <div class="cc-hub-grid">
          <section class="cc-col-left">
            <div class="cc-section-title">${snap.inVoice ? 'Live Party Dock' : 'Audio & Quick Resume'}</div>
            ${dockHtml}
          </section>

          <section class="cc-col-right">
            <div class="cc-section-title">Active &amp; Pinned Voice Channels</div>
            <div class="cc-vc-list" data-cc-scroll-key="vc-list">
              ${voiceListHtml}
            </div>
          </section>
        </div>

        <section class="cc-friends-rail-section">
          <div class="cc-section-title">Online Friends — One-Press DM Call (✕) or Quick-Ping (□)</div>
          <div class="cc-friends-rail">
            ${friendsRailHtml}
          </div>
        </section>

        <section class="cc-games-shelf-section">
          <div class="cc-games-shelf-head">
            <div class="cc-section-title">Jump Back In — Games &amp; Quick Switcher</div>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="hub-air-mouse"
                    data-cc-action="toggle-air-mouse">
              🖱️ Air Mouse
            </button>
          </div>
          ${
            this.gameLibrary.length > 0
              ? `
            <div class="cc-games-shelf">
              ${[...this.gameLibrary]
                .sort((a, b) => Number(b.isRunning) - Number(a.isRunning))
                .slice(0, 6)
                .map((g) => this.renderGameCard(g, 'hub-game', true))
                .join('')}
            </div>
          `
              : `<div class="cc-empty-inline">Scanning Steam &amp; Epic libraries... Open System → Scan to refresh installed games.</div>`
          }
        </section>
      `;
    }

    getGamePosterPalette(title) {
      const palettes = [
        {
          gradient: 'linear-gradient(135deg, #1e1b4b 0%, #3730a3 52%, #0284c7 100%)',
          glow: 'radial-gradient(circle at 82% 20%, rgba(56, 189, 248, 0.42), transparent 55%)'
        },
        {
          gradient: 'linear-gradient(135deg, #3b0764 0%, #6d28d9 52%, #db2777 100%)',
          glow: 'radial-gradient(circle at 80% 22%, rgba(244, 114, 182, 0.4), transparent 55%)'
        },
        {
          gradient: 'linear-gradient(135deg, #064e3b 0%, #0f766e 52%, #0284c7 100%)',
          glow: 'radial-gradient(circle at 80% 22%, rgba(52, 211, 153, 0.4), transparent 55%)'
        },
        {
          gradient: 'linear-gradient(135deg, #450a0a 0%, #991b1b 48%, #d97706 100%)',
          glow: 'radial-gradient(circle at 80% 22%, rgba(251, 191, 36, 0.38), transparent 55%)'
        },
        {
          gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 54%, #6366f1 100%)',
          glow: 'radial-gradient(circle at 78% 20%, rgba(129, 140, 248, 0.44), transparent 55%)'
        },
        {
          gradient: 'linear-gradient(135deg, #1f2937 0%, #4338ca 50%, #06b6d4 100%)',
          glow: 'radial-gradient(circle at 82% 20%, rgba(34, 211, 238, 0.4), transparent 55%)'
        }
      ];
      let hash = 2166136261;
      for (let i = 0; i < title.length; i++) {
        hash ^= title.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const picked = palettes[Math.abs(hash) % palettes.length];
      const words = title
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const monogram =
        words.length >= 2
          ? `${words[0][0]}${words[1][0]}`.toUpperCase()
          : (words[0] || 'GM').slice(0, 2).toUpperCase();
      return { ...picked, monogram };
    }

    formatGameSubtitle(g, isRunning) {
      if (isRunning || g.isRunning) return 'Active Session';
      const raw = g.lastPlayed;
      if (typeof raw === 'number' && raw > 0) {
        const tsMs = raw > 1e12 ? raw : raw * 1000;
        const diffHours = (Date.now() - tsMs) / 3_600_000;
        if (diffHours >= 0 && diffHours < 24) return 'Played Today';
        if (diffHours >= 24 && diffHours < 48) return 'Played Yesterday';
        const diffDays = Math.floor(diffHours / 24);
        if (diffDays >= 2 && diffDays <= 30) return `Played ${diffDays}d ago`;
      }
      return 'Ready to Play';
    }

    renderGameCard(g, keyPrefix, compact = false) {
      const rawStore = (g.store || 'PC').trim().toUpperCase();
      const storeLabel = escapeHtml(
        rawStore.includes('STEAM')
          ? 'STEAM'
          : rawStore.includes('EPIC')
          ? 'EPIC'
          : rawStore || 'PC'
      );
      const storeTone = rawStore.includes('STEAM')
        ? 'is-steam'
        : rawStore.includes('EPIC')
        ? 'is-epic'
        : 'is-pc';
      const safeId = escapeAttr(g.id);
      const isRunning = Boolean(g.isRunning && g.hwnd);
      const coverUrl = this.gameCovers.get(g.id) || null;
      const poster = this.getGamePosterPalette(g.title || 'Game');
      const subtitle = escapeHtml(this.formatGameSubtitle(g, isRunning));
      const actionAttrs = isRunning
        ? `data-cc-focus-hwnd="${g.hwnd}" data-cc-square-close-hwnd="${g.hwnd}" data-cc-square-close-title="${escapeAttr(g.title)}"`
        : `data-cc-launch-game="${escapeAttr(g.launchUri)}" data-cc-game-title="${escapeAttr(g.title)}"`;

      return `
        <div class="cc-game-card ${compact ? 'is-compact' : ''} ${g.isRunning ? 'is-running' : ''} ${coverUrl ? 'has-cover' : 'is-poster'}"
             role="button"
             tabindex="-1"
             data-cc-focusable="true"
             data-cc-focus-key="${keyPrefix}-go-${safeId}"
             ${actionAttrs}
             title="${escapeAttr(g.title)}">
          <div class="cc-game-art" ${coverUrl ? '' : `style="background:${poster.glow}, ${poster.gradient};"`}>
            ${
              coverUrl
                ? `<img class="cc-game-cover-img" src="${escapeAttr(coverUrl)}" alt="" loading="lazy" decoding="async" />`
                : `<div class="cc-game-poster-crest" aria-hidden="true">
                     <span class="cc-game-poster-glyph">${ICONS.gamepad}</span>
                     <span class="cc-game-poster-mono">${escapeHtml(poster.monogram)}</span>
                   </div>`
            }
            <div class="cc-game-art-scrim"></div>
            <div class="cc-game-badges">
              ${
                g.isRunning
                  ? '<span class="cc-game-badge is-running"><span class="cc-game-live-dot"></span>● PLAYING</span>'
                  : '<span></span>'
              }
              <span class="cc-game-badge ${storeTone}">${storeLabel}</span>
            </div>
            <div class="cc-game-overlay-info">
              <div class="cc-game-title">${escapeHtml(g.title)}</div>
              <div class="cc-game-footer">
                <span class="cc-game-sub">${subtitle}</span>
                <div class="cc-game-prompts">
                  ${
                    isRunning
                      ? `<span class="cc-game-prompt is-resume"><b class="cc-game-key is-cross">✕</b> RESUME</span>
                         <button type="button"
                                 class="cc-game-close-chip"
                                 data-cc-close-hwnd="${g.hwnd}"
                                 data-cc-close-title="${escapeAttr(g.title)}"
                                 title="Close ${escapeAttr(g.title)} (□)">
                           <b class="cc-game-key is-square">□</b> CLOSE
                         </button>`
                      : `<span class="cc-game-prompt is-play"><b class="cc-game-key is-cross">✕</b> PLAY</span>`
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    renderChatFeed(messages, emptyText, tall = false) {
      return `
        <div class="cc-chat-feed ${tall ? 'is-tall' : ''}">
          ${
            messages.length > 0
              ? messages
                  .map(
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
                    ${
                      m.replyToAuthor || m.replyToText
                        ? `
                      <div class="cc-msg-reply-quote">
                        <span class="cc-msg-reply-author">↩ ${escapeHtml(m.replyToAuthor || 'Reply')}</span>
                        ${m.replyToText ? `<span class="cc-msg-reply-snippet">${escapeHtml(m.replyToText)}</span>` : ''}
                      </div>
                    `
                        : ''
                    }
                    <div class="cc-msg-meta">
                      <span class="cc-msg-author">${escapeHtml(m.author)}</span>
                      ${m.time ? `<span class="cc-msg-time">${escapeHtml(m.time)}</span>` : ''}
                    </div>
                    ${m.text ? `<div class="cc-msg-text">${escapeHtml(m.text)}</div>` : ''}
                    ${
                      m.imageUrls && m.imageUrls.length > 0
                        ? `
                      <div class="cc-msg-images">
                        ${m.imageUrls
                          .slice(0, 4)
                          .map((url) => `<img class="cc-msg-thumb" src="${escapeAttr(url)}" alt="Attachment" loading="lazy" />`)
                          .join('')}
                      </div>
                    `
                        : ''
                    }
                    ${
                      m.reactions && m.reactions.length > 0
                        ? `
                      <div class="cc-msg-reactions">
                        ${m.reactions
                          .map(
                            (r) => `<span class="cc-reaction-pill ${r.selfReacted ? 'is-self' : ''}">${escapeHtml(r.emoji)} <b>${r.count}</b></span>`
                          )
                          .join('')}
                      </div>
                    `
                        : ''
                    }
                  </div>
                </div>
              `
                  )
                  .join('')
              : `<div class="cc-empty-inline">${escapeHtml(emptyText)}</div>`
          }
        </div>
      `;
    }

    renderFriendsToolbar(snap) {
      const pendingCount = (snap.friendsDirectory || []).filter((d) =>
        d.relation.startsWith('pending')
      ).length;
      return `
        <div class="cc-friends-toolbar">
          <div class="cc-friends-toolbar-group">
            <button type="button"
                    class="cc-btn cc-friends-tab-btn ${this.friendsFilter === 'recent' ? 'cc-btn-primary is-active' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="fr-tab-recent"
                    data-cc-friends-tab="recent">
              Recent DMs
            </button>
            <button type="button"
                    class="cc-btn cc-friends-tab-btn ${this.friendsFilter === 'online' ? 'cc-btn-primary is-active' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="fr-tab-online"
                    data-cc-friends-tab="online">
              Online
            </button>
            <button type="button"
                    class="cc-btn cc-friends-tab-btn ${this.friendsFilter === 'all' ? 'cc-btn-primary is-active' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="fr-tab-all"
                    data-cc-friends-tab="all">
              All Friends
            </button>
            <button type="button"
                    class="cc-btn cc-friends-tab-btn ${this.friendsFilter === 'pending' ? 'cc-btn-primary is-active' : ''}"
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
              ➕ Add Friend
            </button>
            <button type="button"
                    class="cc-btn cc-friends-tab-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="fr-new-group"
                    data-cc-action="open-group-picker-create">
              ➕ New Group
            </button>
            <button type="button"
                    class="cc-btn cc-friends-tab-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="fr-sync-dir"
                    data-cc-action="friends-sync">
              ↻ Sync
            </button>
          </div>
        </div>
      `;
    }

    renderFriendsDirectory(snap, toolbarHtml) {
      const dirEntries = (snap.friendsDirectory || []).filter((entry) => {
        if (this.friendsFilter === 'online') {
          return entry.status !== 'offline' && !entry.relation.startsWith('pending');
        }
        if (this.friendsFilter === 'all') {
          return !entry.relation.startsWith('pending');
        }
        return entry.relation.startsWith('pending');
      });

      const heading =
        this.friendsFilter === 'online'
          ? 'Online Friends'
          : this.friendsFilter === 'all'
          ? 'All Friends'
          : 'Pending Friend Requests';

      const emptyMsg =
        this.friendsFilter === 'pending'
          ? 'No pending incoming or outgoing friend requests.'
          : this.friendsFilter === 'online'
          ? 'No friends currently online. Press ↻ Sync to refresh from Discord.'
          : 'No friends synced yet. Press ↻ Sync to load your Discord friends list.';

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
          ${dirEntries
            .map((entry, idx) => {
              const keyId = escapeAttr(entry.id || String(idx));
              const targetId = escapeAttr(entry.id || entry.name);
              const targetName = escapeAttr(entry.name);
              const badgeHtml =
                entry.relation === 'pending_in'
                  ? '<span class="cc-dir-badge is-incoming">Incoming</span>'
                  : entry.relation === 'pending_out'
                  ? '<span class="cc-dir-badge is-outgoing">Outgoing</span>'
                  : '<span class="cc-dir-badge">Friend</span>';
              const subText =
                entry.username && entry.username !== entry.name
                  ? `@${entry.username}${entry.statusText ? ` • ${entry.statusText}` : ''}`
                  : entry.statusText || (entry.relation === 'pending_in' ? 'Incoming Friend Request' : entry.relation === 'pending_out' ? 'Outgoing Friend Request' : '');
              const actionsHtml =
                entry.relation === 'pending_in'
                  ? `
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
                  `
                  : entry.relation === 'pending_out'
                  ? `
                    <button type="button"
                            class="cc-btn cc-btn-danger"
                            data-cc-focusable="true"
                            data-cc-focus-key="dir-decline-${keyId}"
                            data-cc-dir-decline="${targetId}"
                            data-cc-dir-name="${targetName}"
                            data-cc-dir-cancel="true">
                      Cancel Request
                    </button>
                  `
                  : `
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
                      ${entry.activityGame ? `<span class="cc-game-pill">🎮 ${escapeHtml(entry.activityGame)}</span>` : ''}
                    </div>
                  </div>
                  <div class="cc-friend-actions">
                    ${actionsHtml}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    renderFriendsTab(snap) {
      const activeChatFriend = this.dmChatTargetId
        ? snap.friends.find((f) => f.id === this.dmChatTargetId) || null
        : null;

      if (activeChatFriend) {
        const sidebarHtml = snap.friends
          .map(
            (fr) => `
            <button type="button"
                    class="cc-dm-tile ${fr.id === activeChatFriend.id ? 'is-selected' : ''}"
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
                <div class="cc-dm-tile-sub">${escapeHtml(fr.isGroup ? `Group${fr.memberCount ? ` • ${fr.memberCount}` : ''}` : fr.statusText)}</div>
              </div>
              ${fr.unread ? '<span class="cc-unread-dot"></span>' : ''}
            </button>
          `
          )
          .join('');

        const activeCallPeer = snap.inVoice
          ? snap.participants.find((p) => !p.isSelf && p.name.toLowerCase() === activeChatFriend.name.toLowerCase()) ||
            snap.participants.find((p) => !p.isSelf)
          : undefined;
        const isConnectedToThisDm = this.isFriendConnected(snap, activeChatFriend);
        const hasOngoingDmCall = Boolean(activeChatFriend.activeCall && !isConnectedToThisDm);

        return `
          <div class="cc-dm-split">
            <div class="cc-dm-sidebar">
              <div class="cc-dm-sidebar-head">
                <div class="cc-section-title">Conversations</div>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="dm-back-grid" data-cc-action="close-dm-chat">
                  ← All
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
                        activeChatFriend.isGroup && activeChatFriend.groupMembers.length > 0
                          ? `Members: ${activeChatFriend.groupMembers.join(', ')}`
                          : activeChatFriend.statusText
                      )}
                    </div>
                  </div>
                </div>
                <div class="cc-dock-actions-inline">
                  ${
                    activeCallPeer
                      ? `
                    <div class="cc-dm-call-vol"
                         data-cc-focusable="true"
                         data-cc-focus-key="dm-peer-vol"
                         data-cc-volume-user="${escapeAttr(activeCallPeer.id)}"
                         data-cc-volume-val="${activeCallPeer.volume}"
                         title="D-Pad Left / Right adjusts call volume • ✕ Mutes">
                      <button type="button" class="cc-mini-btn" data-cc-vol-delta="-10" data-cc-vol-id="${escapeAttr(activeCallPeer.id)}" aria-label="Decrease volume">−</button>
                      <span class="cc-vol-val">${activeCallPeer.volume}%</span>
                      <button type="button" class="cc-mini-btn" data-cc-vol-delta="10" data-cc-vol-id="${escapeAttr(activeCallPeer.id)}" aria-label="Increase volume">+</button>
                      <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${activeCallPeer.localMuted ? 'is-active-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="dm-peer-mute" data-cc-user-mute="${escapeAttr(activeCallPeer.id)}">
                        ${activeCallPeer.localMuted ? ICONS.micOff : ICONS.mic}
                        <span>${activeCallPeer.localMuted ? 'Muted' : 'Mute'}</span>
                      </button>
                    </div>
                  `
                      : ''
                  }
                  ${
                    isConnectedToThisDm
                      ? `<button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="dm-call-active" data-cc-action="disconnect">Leave Call</button>`
                      : `<button type="button" class="cc-btn ${hasOngoingDmCall ? 'cc-btn-answer' : 'cc-btn-primary'}" data-cc-focusable="true" data-cc-focus-key="dm-call-active" data-cc-call-btn="${escapeAttr(activeChatFriend.id)}">${hasOngoingDmCall ? 'Join Call' : 'Call'}</button>`
                  }
                  ${
                    activeChatFriend.isGroup
                      ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-members-active" data-cc-members-btn="${escapeAttr(activeChatFriend.id)}">Members</button>`
                      : `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-ping-active" data-cc-ping-btn="${escapeAttr(activeChatFriend.id)}">Ping</button>`
                  }
                  <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-invite-btn" data-cc-action="open-group-picker-invite">
                    ➕ Invite
                  </button>
                  <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-mark-read" data-cc-action="mark-read">
                    ✓ Mark Read
                  </button>
                </div>
              </div>

              ${
                hasOngoingDmCall
                  ? `
                <div class="cc-dm-ongoing-call">
                  <div class="cc-dm-ongoing-info">
                    <span class="cc-live-dot"></span>
                    <div>
                      <div class="cc-dm-ongoing-title">Ongoing Call</div>
                      <div class="cc-dm-ongoing-sub">${
                        activeChatFriend.callParticipants && activeChatFriend.callParticipants.length > 0
                          ? escapeHtml(`In call: ${activeChatFriend.callParticipants.map((p) => p.name).join(', ')}`)
                          : 'Someone is currently in this call'
                      }</div>
                    </div>
                  </div>
                  <button type="button" class="cc-btn cc-btn-answer" data-cc-focusable="true" data-cc-focus-key="dm-join-ongoing" data-cc-call-btn="${escapeAttr(activeChatFriend.id)}">
                    ✕ Join Call
                  </button>
                </div>
              `
                  : ''
              }

              ${this.renderChatFeed(
                snap.messages.slice(-14),
                'No visible messages yet — send one below with the Controller Keyboard.',
                true
              )}

              <button type="button" class="cc-chat-composer" data-cc-focusable="true" data-cc-focus-key="dm-reply-osk" data-cc-action="open-osk">
                <span class="cc-chat-composer-placeholder">Message ${escapeHtml(activeChatFriend.name)}...</span>
                <span class="cc-join-pill">✕ Keyboard</span>
              </button>
            </div>
          </div>
        `;
      }

      const toolbarHtml = this.renderFriendsToolbar(snap);

      if (this.friendsFilter !== 'recent') {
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
          ${sortedFriends
            .map((fr) => {
              const isConnected = this.isFriendConnected(snap, fr);
              const isJoinableCall = Boolean(fr.activeCall && !isConnected);
              return `
            <div class="cc-friend-card is-large ${isJoinableCall ? 'is-in-call' : ''}"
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
                  <div class="cc-friend-name ${fr.isGroup ? 'is-group' : ''}">
                    ${escapeHtml(fr.name)}
                    ${fr.isGroup ? `<span class="cc-group-badge">GROUP${fr.memberCount ? ` • ${fr.memberCount}` : ''}</span>` : ''}
                    ${isJoinableCall ? '<span class="cc-occ-pill is-live cc-mini-live-pill">In Call</span>' : ''}
                  </div>
                  <div class="cc-friend-sub ${fr.isGroup ? 'is-group' : ''}">
                    ${escapeHtml(
                      fr.isGroup && fr.groupMembers.length > 0 && !isJoinableCall
                        ? `Members: ${fr.groupMembers.join(', ')}`
                        : fr.statusText
                    )}
                  </div>
                  ${fr.activityGame ? `<span class="cc-game-pill">🎮 ${escapeHtml(fr.activityGame)}</span>` : ''}
                </div>
                ${fr.unread ? '<span class="cc-unread-dot"></span>' : ''}
              </div>
              <div class="cc-friend-actions">
                ${
                  isConnected
                    ? `<button type="button" class="cc-btn cc-btn-danger" data-cc-action="disconnect">Leave</button>`
                    : `<button type="button" class="cc-btn ${isJoinableCall ? 'cc-btn-answer' : 'cc-btn-primary'}" data-cc-call-btn="${escapeAttr(fr.id)}">${isJoinableCall ? 'Join Call' : 'Call'}</button>`
                }
                <button type="button" class="cc-btn" data-cc-open-dm="${escapeAttr(fr.id)}">Chat</button>
                ${
                  fr.isGroup
                    ? `<button type="button" class="cc-btn" data-cc-members-btn="${escapeAttr(fr.id)}">Members</button>`
                    : `<button type="button" class="cc-btn" data-cc-ping-btn="${escapeAttr(fr.id)}">Ping</button>`
                }
              </div>
            </div>
          `;
            })
            .join('')}
        </div>
      `;
    }

    renderServersTab(snap) {
      const selected =
        snap.servers.find((s) => s.id === this.selectedGuildId) || snap.servers[0];
      const guildVcs = selected
        ? snap.voiceChannels.filter((vc) => vc.guildId === selected.id)
        : [];

      return `
        <div class="cc-servers-grid">
          <div class="cc-servers-list" data-cc-scroll-key="srv-list">
            <div class="cc-section-title">Your Servers (${snap.servers.length})</div>
            ${
              snap.servers.length > 0
                ? snap.servers
                    .map(
                      (srv) => `
              <button type="button"
                      class="cc-server-tile ${selected?.id === srv.id ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="srv-${escapeAttr(srv.id)}"
                      data-cc-select-srv="${escapeAttr(srv.id)}">
                <div class="cc-srv-badge is-lg" style="background:${escapeAttr(srv.color)}">
                  ${srv.iconUrl ? `<img src="${escapeAttr(srv.iconUrl)}" alt="" />` : escapeHtml(srv.short)}
                </div>
                <div class="cc-server-info">
                  <div class="cc-server-name">${escapeHtml(srv.name)}</div>
                  <div class="cc-server-sub">${srv.active ? 'Loaded' : 'Select to inspect'}${srv.unread ? ' • Unread' : ''}</div>
                </div>
              </button>
            `
                    )
                    .join('')
                : `
              <div class="cc-empty-card">
                <div class="cc-h3">No servers detected yet</div>
                <p class="cc-body-text">Discord may still be loading your server sidebar. Open Classic UI or refresh the bridge.</p>
                <div class="cc-server-chips">
                  <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="srv-sync-classic" data-cc-action="classic-ui">Open Classic UI</button>
                </div>
              </div>
            `
            }
          </div>

          <div class="cc-server-inspector cc-card" data-cc-scroll-key="srv-inspector">
            <div class="cc-inspector-head">
              <div>
                <h2 class="cc-h2">${escapeHtml(selected?.name || snap.activeServerName)}</h2>
                <div class="cc-muted-text">#${escapeHtml(snap.activeChannelName)}</div>
              </div>
              <div class="cc-dock-actions-inline">
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="srv-mark-read" data-cc-action="mark-read">
                  ✓ Mark Read
                </button>
                <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="srv-reply-top" data-cc-action="open-osk">
                  Reply with Controller Keyboard
                </button>
              </div>
            </div>

            <div class="cc-section-title">Voice Channels</div>
            <div class="cc-vc-list is-compact" data-cc-scroll-key="srv-vc-list">
              ${
                guildVcs.length > 0
                  ? guildVcs
                      .map(
                        (vc) => `
                    <div class="cc-vc-row">
                      <button type="button"
                              class="cc-vc-card ${vc.joined ? 'is-joined' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="srv-vc-${escapeAttr(vc.id)}"
                              data-cc-join-vc="${escapeAttr(vc.id)}"
                              data-cc-join-guild="${escapeAttr(vc.guildId)}"
                              data-cc-vc-joined="${vc.joined ? 'true' : 'false'}">
                        <div class="cc-vc-left">
                          <div class="cc-vc-info">
                            <div class="cc-vc-title">${escapeHtml(vc.name)}${vc.pinned ? ' ★' : ''}</div>
                            ${
                              vc.members.length > 0
                                ? `<div class="cc-vc-members">${escapeHtml(vc.members.map((m) => m.name).join(', '))}</div>`
                                : ''
                            }
                          </div>
                        </div>
                        <div class="cc-vc-right">
                          ${
                            vc.members.length > 0
                              ? `
                            <div class="cc-vc-avatars">
                              ${vc.members
                                .slice(0, 3)
                                .map(
                                  (m) => `<span class="cc-vc-mini-avatar" style="background:${escapeAttr(m.color)}">${m.avatarUrl ? `<img src="${escapeAttr(m.avatarUrl)}" alt="" />` : escapeHtml(m.initials)}</span>`
                                )
                                .join('')}
                            </div>
                          `
                              : ''
                          }
                          <span class="cc-join-pill ${vc.joined ? 'is-leave' : ''}">${vc.joined ? 'Connected • Leave' : `Join (${vc.members.length})`}</span>
                        </div>
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-vc-pin-btn ${vc.pinned ? 'is-pinned' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="srv-vc-pin-${escapeAttr(vc.id)}"
                              data-cc-pin-vc="${escapeAttr(vc.id)}"
                              title="${vc.pinned ? 'Unpin Room' : 'Pin Room to Top'}">
                        ${vc.pinned ? '★' : '☆'}
                      </button>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="cc-empty-inline">Select this server tile to load its voice channels.</div>'
              }
            </div>

            <div class="cc-section-title">Text Channels</div>
            ${
              snap.textChannels.length > 0
                ? `
              <div class="cc-channel-pills">
                ${snap.textChannels
                  .map(
                    (ch) => `
                  <button type="button"
                          class="cc-channel-pill ${ch.active ? 'is-active' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="srv-ch-${escapeAttr(ch.id)}"
                          data-cc-select-channel="${escapeAttr(ch.id)}"
                          data-cc-channel-guild="${escapeAttr(ch.guildId)}">
                    <span># ${escapeHtml(ch.name)}</span>
                    ${ch.unread ? '<span class="cc-unread-dot"></span>' : ''}
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
                : '<div class="cc-empty-inline">Select this server tile to load its text channels.</div>'
            }

            <div class="cc-section-title">Recent Chat (#${escapeHtml(snap.activeChannelName)})</div>
            ${this.renderChatFeed(
              snap.messages,
              'No visible messages in the current text channel.',
              false
            )}
            <button type="button" class="cc-chat-composer" data-cc-focusable="true" data-cc-focus-key="srv-reply-osk" data-cc-action="open-osk">
              <span class="cc-chat-composer-placeholder">Message #${escapeHtml(snap.activeChannelName)}...</span>
              <span class="cc-join-pill">✕ Keyboard</span>
            </button>
          </div>
        </div>
      `;
    }

    renderMusicTab() {
      const sp = this.spotifySnap;
      const autoUnloadLabel =
        this.spotifyAutoUnloadMinutes === 0 ? 'Off' : `${this.spotifyAutoUnloadMinutes} min`;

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
                <span class="cc-badge-pill ${this.spotifyNowPlayingToast ? 'is-good' : ''}">
                  Top-Right Song Toast: ${this.spotifyNowPlayingToast ? 'On' : 'Off'}
                </span>
                <span class="cc-badge-pill">Auto-Unload Paused: ${autoUnloadLabel}</span>
              </div>
            </div>

            <div class="cc-sp-standby-hero">
              <div class="cc-sp-hero-emblem" aria-hidden="true">${ICONS.music}</div>
              <div class="cc-sp-hero-copy">
                <h2 class="cc-sp-hero-title">Listen While You Play</h2>
                <p class="cc-sp-hero-sub">
                  Spotify stays completely unloaded until you launch it here — keeping startup RAM at 0 MB while gaming. Launch on demand, browse your library with your controller, and unload anytime to reclaim every megabyte.
                </p>
                <div class="cc-sp-standby-actions">
                  <button type="button" class="cc-btn cc-sp-launch-btn" data-cc-focusable="true" data-cc-focus-key="sp-launch" data-cc-action="sp-launch">
                    ▶ Launch Spotify Player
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
                  Open the Spotify login window once to sign in. Cookies are remembered automatically, and Spotify runs hidden cleanly in the background afterward.
                </p>
                <div class="cc-sp-standby-actions">
                  <button type="button" class="cc-btn cc-sp-launch-btn" data-cc-focusable="true" data-cc-focus-key="sp-open-classic" data-cc-action="sp-open-classic">
                    Open Spotify Sign-In Window
                  </button>
                  <button type="button" class="cc-btn cc-btn-danger cc-sp-secondary-btn" data-cc-focusable="true" data-cc-focus-key="sp-unload" data-cc-action="sp-unload">
                    Unload Spotify (0 MB)
                  </button>
                </div>
              </div>
            </div>

            <div class="cc-sp-standby-features">
              <div class="cc-sp-feature-tile">
                <div class="cc-sp-feature-title">One-Time Login</div>
                <div class="cc-sp-feature-sub">Sign in via Classic Spotify once; future launches stay in the Console HUD.</div>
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
                <div class="cc-sp-feature-sub">No need to open Classic UI—everything loads right here.</div>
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
      const repeatLabel =
        sp.repeatMode === 'track' ? 'Repeat 1' : sp.repeatMode === 'context' ? 'Repeat All' : 'Repeat Off';
      const view = sp.activeView || 'home';
      const filteredCollections =
        this.spotifyFilter === 'all'
          ? sp.collections
          : sp.collections.filter((c) => c.kind === this.spotifyFilter);
      const hasCollectionFilters =
        (view === 'home' || view === 'playlists' || view === 'search') && sp.collections.length > 0;
      const lyricsLines = sp.lyricsLines || [];

      return `
        <div class="cc-music-grid cc-sp-tv-shell">
          <div class="cc-music-left">
            <section class="cc-card cc-sp-deck" data-cc-scroll-key="sp-deck">
              <div class="cc-sp-deck-top">
                <div class="cc-sp-status-pill">
                  <span class="cc-sp-brand-dot" aria-hidden="true">${ICONS.music}</span>
                  ${
                    sp.isPlaying
                      ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span><span>Playing</span>'
                      : '<span>Spotify TV</span>'
                  }
                </div>
                <div class="cc-sys-row-actions">
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'lyrics' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-lyrics" data-cc-sp-view="lyrics">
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
                <div class="cc-sp-cover ${sp.isPlaying ? 'is-playing' : ''}">
                  <span class="cc-sp-tile-fallback">♪</span>
                  ${sp.coverUrl ? `<img src="${escapeAttr(sp.coverUrl)}" alt="" />` : ''}
                </div>
                <div class="cc-sp-tv-meta-row">
                  <div class="cc-sp-track-meta">
                    <div class="cc-sp-track-title">${escapeHtml(sp.trackTitle || 'No track playing')}</div>
                    <div class="cc-sp-track-artist">${escapeHtml(sp.artistName || 'Choose music on the right')}</div>
                    ${
                      sp.albumName &&
                      sp.albumName.trim().toLowerCase() !== (sp.artistName || '').trim().toLowerCase() &&
                      sp.albumName.trim().toLowerCase() !== (sp.trackTitle || '').trim().toLowerCase()
                        ? `<div class="cc-sp-track-album">${escapeHtml(sp.albumName)}</div>`
                        : ''
                    }
                  </div>
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-sp-like-btn ${sp.isLiked ? 'is-liked' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sp-like"
                          data-cc-sp-cmd="toggle-like"
                          aria-label="${sp.isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}">
                    ${sp.isLiked ? '♥' : '♡'}
                  </button>
                </div>
              </div>

              <div class="cc-sp-progress-wrap" data-cc-focusable="true" data-cc-focus-key="sp-seek-row" data-cc-spotify-seek="true" title="D-Pad Left / Right to seek">
                <div class="cc-telemetry-bar cc-sp-seek-bar"><div class="cc-telemetry-fill cc-sp-fill" style="width:${prog}%"></div></div>
                <div class="cc-sp-time-row">
                  <span class="cc-sp-elapsed">${escapeHtml(sp.elapsedText || '0:00')}</span>
                  <span class="cc-sp-seek-hint">◀ / ▶ Seek</span>
                  <span class="cc-sp-duration">${escapeHtml(sp.durationText || '0:00')}</span>
                </div>
              </div>

              <div class="cc-sp-transport">
                <button type="button" class="cc-btn cc-sp-icon-btn ${sp.shuffle ? 'is-on' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-shuffle" data-cc-sp-cmd="shuffle" title="Shuffle">🔀</button>
                <button type="button" class="cc-btn cc-sp-icon-btn" data-cc-focusable="true" data-cc-focus-key="sp-prev" data-cc-sp-cmd="prev" title="Previous">⏮</button>
                <button type="button" class="cc-btn cc-sp-play-btn" data-cc-focusable="true" data-cc-focus-key="sp-play" data-cc-sp-cmd="toggle-play" title="${sp.isPlaying ? 'Pause' : 'Play'}">
                  ${sp.isPlaying ? '⏸' : '▶'}
                </button>
                <button type="button" class="cc-btn cc-sp-icon-btn" data-cc-focusable="true" data-cc-focus-key="sp-next" data-cc-sp-cmd="next" title="Next">⏭</button>
                <button type="button" class="cc-btn cc-sp-icon-btn ${sp.repeatMode !== 'off' ? 'is-on' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-repeat" data-cc-sp-cmd="repeat" title="${repeatLabel}">
                  ${sp.repeatMode === 'track' ? '🔂' : '🔁'}
                </button>
              </div>

              <div class="cc-setting-row cc-sp-vol-row" data-cc-focusable="true" data-cc-focus-key="sp-vol-row" data-cc-spotify-vol="true">
                <div class="cc-sp-vol-head">
                  <span class="cc-sp-vol-label">🔊 Volume</span>
                  <div class="cc-telemetry-bar cc-sp-vol-bar">
                    <div class="cc-telemetry-fill cc-sp-fill" style="width:${vol}%"></div>
                  </div>
                  <div class="cc-slider-controls">
                    <button type="button" class="cc-mini-btn" data-cc-action="sp-vol-down" aria-label="Spotify Volume Down">−</button>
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
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'home' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-home" data-cc-sp-view="home">Home</button>
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'playlists' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-playlists" data-cc-sp-view="playlists">Library</button>
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'liked' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-liked" data-cc-sp-view="liked">♥ Liked</button>
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'queue' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-queue" data-cc-sp-view="queue">Up Next</button>
                  <button type="button" class="cc-btn cc-btn-sm ${view === 'search' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-search-osk" data-cc-action="sp-search-osk">Search</button>
                </div>
                <button type="button" class="cc-bumper-btn" data-cc-action="sp-view-next" title="Next Music View (R2)">R2</button>
                <button type="button" class="cc-btn cc-btn-sm cc-sp-sync-btn" data-cc-focusable="true" data-cc-focus-key="sp-sync" data-cc-sp-cmd="sync" title="Refresh Spotify View">↻</button>
              </div>

              ${
                view === 'search'
                  ? `
                <div class="cc-sp-search-box">
                  <button type="button" class="cc-chat-composer cc-sp-search-trigger" data-cc-focusable="true" data-cc-focus-key="sp-search-bar" data-cc-action="sp-search-osk">
                    <span class="cc-chat-composer-placeholder">${sp.searchQuery ? escapeHtml(sp.searchQuery) : 'What do you want to listen to?'}</span>
                    <span class="cc-join-pill cc-sp-kbd-pill">✕ Keyboard</span>
                  </button>
                  ${
                    this.spotifyRecentSearches.length > 0
                      ? `
                    <div class="cc-sp-filter-row cc-sp-recent-row">
                      ${this.spotifyRecentSearches
                        .map(
                          (q, idx) => `
                        <button type="button" class="cc-channel-pill cc-sp-chip" data-cc-focusable="true" data-cc-focus-key="sp-rec-${idx}" data-cc-sp-recent="${escapeAttr(q)}">
                          🕒 ${escapeHtml(q)}
                        </button>
                      `
                        )
                        .join('')}
                    </div>
                  `
                      : ''
                  }
                </div>
              `
                  : ''
              }

              ${
                view === 'lyrics'
                  ? `
                <div class="cc-sp-section-heading cc-sp-mt-md">Lyrics ${sp.trackTitle ? `• ${escapeHtml(sp.trackTitle)}` : ''}</div>
                <div class="cc-sys-list cc-sp-lyrics" data-cc-scroll-key="sp-lyrics">
                  ${
                    lyricsLines.length > 0
                      ? lyricsLines
                          .map((line, idx) => {
                            const activeIdx = sp.activeLyricIndex ?? null;
                            const cls =
                              activeIdx !== null && idx === activeIdx
                                ? 'is-active'
                                : activeIdx !== null && idx < activeIdx
                                ? 'is-passed'
                                : '';
                            return `<div class="cc-sp-lyric-line ${cls}" data-cc-lyric-idx="${idx}">${escapeHtml(line)}</div>`;
                          })
                          .join('')
                      : '<div class="cc-empty-inline">No lyrics available for the current track, or start playing a song to load lyrics.</div>'
                  }
                </div>
              `
                  : `
                ${
                  sp.tracks.length > 0
                    ? `
                  <div class="cc-sp-subhead cc-sp-mt-sm">
                    <div class="cc-sp-section-heading">
                      ${
                        view === 'queue'
                          ? `Up Next (${sp.tracks.length})`
                          : sp.activeCollectionTitle
                          ? `${escapeHtml(sp.activeCollectionTitle)}`
                          : `Tracks (${sp.tracks.length})`
                      }
                    </div>
                    ${
                      view !== 'queue'
                        ? '<button type="button" class="cc-btn cc-btn-sm cc-sp-green-pill" data-cc-focusable="true" data-cc-focus-key="sp-play-context" data-cc-sp-cmd="play-context">▶ Play All</button>'
                        : ''
                    }
                  </div>
                  <div class="cc-sys-list cc-sp-track-table ${sp.collections.length === 0 ? 'is-expanded' : 'cc-sp-tracks'}" data-cc-scroll-key="sp-tracks">
                    ${sp.tracks
                      .map(
                        (tr, idx) => `
                      <button type="button"
                              class="cc-sp-track-row ${tr.isPlaying ? 'is-active' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sp-tr-${idx}"
                              data-cc-sp-track="${idx}">
                        <span class="cc-sp-tr-num">${tr.isPlaying ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : idx + 1}</span>
                        <div class="cc-sp-row-thumb"><span class="cc-sp-tile-fallback">♪</span>${tr.coverUrl ? `<img src="${escapeAttr(tr.coverUrl)}" alt="" />` : ''}</div>
                        <div class="cc-sys-meta cc-text-left">
                          <div class="cc-sys-title">${escapeHtml(tr.title)}</div>
                          <div class="cc-sys-sub">${escapeHtml(tr.artist || tr.album || 'Spotify')}</div>
                        </div>
                        <span class="cc-sp-tr-dur">${escapeHtml(tr.duration || (tr.isPlaying ? 'Now' : ''))}</span>
                      </button>
                    `
                      )
                      .join('')}
                  </div>
                `
                    : ''
                }

                ${
                  hasCollectionFilters
                    ? `
                  <div class="cc-sp-subhead cc-sp-mt-sm">
                    <div class="cc-sp-section-heading">
                      ${view === 'home' ? 'Jump Back In' : view === 'search' ? 'Browse Results' : 'Your Library'}
                    </div>
                    <div class="cc-sp-filter-row cc-sp-mb-0">
                      ${(
                        [
                          ['all', 'All'],
                          ['playlist', 'Playlists'],
                          ['album', 'Albums'],
                          ['station', 'Stations'],
                          ['artist', 'Artists']
                        ]
                      )
                        .map(
                          ([fKey, fLabel]) => `
                        <button type="button"
                                class="cc-channel-pill cc-sp-chip ${this.spotifyFilter === fKey ? 'is-active' : ''}"
                                data-cc-focusable="true"
                                data-cc-focus-key="sp-filt-${fKey}"
                                data-cc-sp-filter="${fKey}">
                          ${fLabel}
                        </button>
                      `
                        )
                        .join('')}
                    </div>
                  </div>
                  <div class="cc-sp-card-grid ${sp.tracks.length === 0 ? 'is-expanded' : 'cc-sp-collections'}" data-cc-scroll-key="sp-collections">
                    ${
                      filteredCollections.length > 0
                        ? filteredCollections
                            .map(
                              (col, idx) => `
                          <button type="button"
                                  class="cc-sp-card-tile ${col.isActive ? 'is-active' : ''}"
                                  data-cc-focusable="true"
                                  data-cc-focus-key="sp-col-${idx}"
                                  data-cc-sp-collection="${escapeAttr(col.href)}">
                            <div class="cc-sp-tile-art">
                              <span class="cc-sp-tile-fallback">♪</span>
                              ${col.coverUrl ? `<img src="${escapeAttr(col.coverUrl)}" alt="" />` : ''}
                              <span class="cc-sp-tile-play" aria-hidden="true">▶</span>
                            </div>
                            <div class="cc-sp-tile-title">${escapeHtml(col.title)}</div>
                            <div class="cc-sp-tile-sub">${escapeHtml(col.subtitle)}</div>
                          </button>
                        `
                            )
                            .join('')
                        : '<div class="cc-empty-inline">No items match this filter. Select All or switch views with L2 / R2.</div>'
                    }
                  </div>
                `
                    : sp.tracks.length === 0
                    ? '<div class="cc-empty-inline cc-sp-mt-lg">Use L2 / R2 to switch between Home, Library, Liked Songs, Up Next, and Search — or press ↻ Sync.</div>'
                    : ''
                }
              `
              }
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

      const netLabel = sys?.ethernetConnected
        ? 'Wired Ethernet Connected'
        : sys?.wifiConnectedSsid
        ? `Wi-Fi Connected (${sys.wifiConnectedSsid})`
        : sys?.wifiEnabled
        ? 'Wi-Fi Enabled (Disconnected)'
        : 'Offline (Wi-Fi Off)';

      const cpuPct = Math.max(0, Math.min(100, sys?.cpuPercent ?? 0));
      const ramPct = Math.max(0, Math.min(100, sys?.ramPercent ?? 0));
      const ramUsedGb = ((sys?.ramUsedMb ?? 0) / 1024).toFixed(1);
      const ramTotalGb = ((sys?.ramTotalMb ?? 0) / 1024).toFixed(1);
      const hasGpu = typeof sys?.gpuPercent === 'number';
      const gpuPct = hasGpu ? Math.max(0, Math.min(100, sys?.gpuPercent ?? 0)) : 0;
      const gpuName = sys?.gpuName || 'Graphics Adapter';
      const gpuVram =
        typeof sys?.gpuVramUsedMb === 'number' && typeof sys?.gpuVramTotalMb === 'number' && sys.gpuVramTotalMb > 0
          ? `${(sys.gpuVramUsedMb / 1024).toFixed(1)} / ${(sys.gpuVramTotalMb / 1024).toFixed(1)} GB VRAM`
          : sys
          ? gpuName
          : 'Sampling...';
      const toneClass = (pct) => (pct >= 85 ? 'is-hot' : pct >= 65 ? 'is-warn' : '');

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

      const detectedLaunchers = (sys?.launchers || []).filter((l) => l.installed !== false);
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
                  <span class="cc-telemetry-val">${sys ? `${cpuPct}%` : '--'}</span>
                </div>
                <div class="cc-telemetry-bar"><div class="cc-telemetry-fill ${toneClass(cpuPct)}" style="width:${cpuPct}%"></div></div>
                <div class="cc-sys-sub">System processor load</div>
              </div>
              <div class="cc-telemetry-tile" data-cc-telemetry-tile="ram">
                <div class="cc-telemetry-head">
                  <span class="cc-telemetry-label">RAM Usage</span>
                  <span class="cc-telemetry-val">${sys ? `${ramPct}%` : '--'}</span>
                </div>
                <div class="cc-telemetry-bar"><div class="cc-telemetry-fill ${toneClass(ramPct)}" style="width:${ramPct}%"></div></div>
                <div class="cc-sys-sub">${sys?.ramTotalMb ? `${ramUsedGb} / ${ramTotalGb} GB • CouchCord ${sys.ramMb} MB` : `CouchCord ${sys?.ramMb ?? 0} MB`}</div>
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

          <section class="cc-card cc-games-library-card">
            <div class="cc-dock-head">
              <div>
                <div class="cc-section-title">Installed Games &amp; Switcher (${this.gameLibrary.length})</div>
                <h2 class="cc-h2">Console Game Library</h2>
                <div class="cc-sys-sub">Press ✕ to Launch or Resume • Press □ on active games to Close</div>
              </div>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-games-refresh"
                      data-cc-action="refresh-games">
                ↻ Scan
              </button>
            </div>
            ${
              this.gameLibrary.length > 0
                ? `
              <div class="cc-games-grid" data-cc-scroll-key="sys-games">
                ${[...this.gameLibrary]
                  .sort((a, b) => Number(b.isRunning) - Number(a.isRunning))
                  .map((g) => this.renderGameCard(g, 'sys-game', false))
                  .join('')}
              </div>
            `
                : '<div class="cc-empty-inline" style="margin-top:12px;">No installed Steam or Epic games found yet. Press ↻ Scan to check again.</div>'
            }
          </section>

          <section class="cc-card">
            <div class="cc-dock-head">
              <div>
                <div class="cc-section-title">Launchers &amp; Running Apps</div>
                <h2 class="cc-h2">${fgApp ? escapeHtml(fgApp.title) : 'Desktop &amp; Games'}</h2>
              </div>
            </div>

            <div class="cc-action-grid" style="margin-top:14px;">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-return-game"
                      data-cc-action="refocus-game"
                      ${activeGame ? '' : 'disabled'}>
                ${activeGame ? `🎮 Return to ${escapeHtml(activeGame.title.slice(0, 18))}` : '🎮 Return to Game'}
              </button>
              <button type="button" class="cc-btn ${fgApp ? 'cc-btn-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="sys-close-fg" data-cc-action="sys-close-fg" ${fgApp ? `data-cc-close-hwnd="${fgApp.hwnd}" data-cc-close-title="${escapeAttr(fgApp.title)}"` : 'disabled'}>
                ${fgApp ? `Close ${escapeHtml(fgApp.title.slice(0, 18))}` : 'No App Detected'}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-air-mouse"
                      data-cc-action="toggle-air-mouse">
                🖱️ Air Mouse
              </button>
              <button type="button"
                      class="cc-btn cc-btn-danger"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-force-kill"
                      data-cc-action="force-kill-game">
                ⚡ Force Kill Frozen Game
              </button>
            </div>

            ${
              detectedLaunchers.length > 0
                ? `
              <div class="cc-section-title" style="margin-top:16px;">Game Launchers</div>
              <div class="cc-launcher-grid">
                ${detectedLaunchers
                  .map(
                    (launcher) => `
                  <button type="button"
                          class="cc-btn cc-btn-sm ${launcher.running ? 'cc-btn-active-green' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sys-launcher-${escapeAttr(launcher.id)}"
                          data-cc-launcher-id="${escapeAttr(launcher.id)}"
                          data-cc-launcher-name="${escapeAttr(launcher.name)}">
                    ${launcher.running ? `↩ ${escapeHtml(launcher.name)}` : `🚀 ${escapeHtml(launcher.name)}`}
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
                : `
              <div class="cc-action-grid" style="margin-top:10px;">
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sys-playnite" data-cc-action="sys-playnite">
                  ${sys?.playniteRunning ? 'Return to Playnite' : 'Launch Playnite Fullscreen'}
                </button>
              </div>
            `
            }

            <div class="cc-section-title" style="margin-top:18px;">Open Applications (${sys?.apps.length ?? 0})</div>
            <div class="cc-sys-list" data-cc-scroll-key="sys-apps">
              ${
                sys && sys.apps.length > 0
                  ? sys.apps
                      .map(
                        (app, idx) => `
                    <div class="cc-sys-row ${app.isGame ? 'is-active' : ''}">
                      <div class="cc-sys-meta">
                        <div class="cc-sys-title">${app.isGame ? '🎮 ' : ''}${escapeHtml(app.title)}</div>
                        <div class="cc-sys-sub">${escapeHtml(app.exeName)} • PID ${app.pid}</div>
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
                      )
                      .join('')
                  : '<div class="cc-empty-inline">Scanning open windows...</div>'
              }
            </div>
          </section>

          <section class="cc-card">
            <div class="cc-section-title">PC Power Controls</div>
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
            ${
              audioDisplaced
                ? `
              <button type="button"
                      class="cc-btn cc-btn-primary cc-restore-tv-banner"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-restore-tv"
                      data-cc-action="restore-tv-audio">
                🔊 Restore TV Audio (${escapeHtml(prefOutName)})
              </button>
            `
                : ''
            }
            ${this.renderSystemEndpointSlider('output', 'Master Volume', sys?.defaultOutputVolume ?? 100, Boolean(sys?.defaultOutputMuted))}
            <div class="cc-sys-list" data-cc-scroll-key="sys-out">
              ${
                sys && sys.audioOutputs.length > 0
                  ? sys.audioOutputs
                      .map((dev, idx) => {
                        const isPinned = Boolean(prefOutId && prefOutId === dev.id);
                        return `
                    <div class="cc-audio-row-wrap">
                      <button type="button"
                              class="cc-sys-row ${dev.isDefault ? 'is-active' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sys-out-${idx}"
                              data-cc-audio-id="${escapeAttr(dev.id)}"
                              data-cc-audio-name="${escapeAttr(dev.name)}">
                        <div class="cc-sys-meta cc-text-left">
                          <div class="cc-sys-title">🔊 ${escapeHtml(dev.name)}</div>
                          <div class="cc-sys-sub">${isPinned ? '★ Pinned TV Audio' : 'Output Speaker / TV'}</div>
                        </div>
                        <span class="cc-badge-pill ${dev.isDefault ? 'is-good' : ''}">${dev.isDefault ? 'Default' : 'Set Output'}</span>
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? 'cc-btn-active-green' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sys-out-pin-${idx}"
                              data-cc-pin-audio="output"
                              data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                              data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                              data-cc-pin-active="${isPinned ? 'true' : 'false'}"
                              title="${isPinned ? 'Unpin TV Audio' : 'Pin as Preferred TV Audio'}">
                        ${isPinned ? '★ Pinned' : '★ Pin TV'}
                      </button>
                    </div>
                  `;
                      })
                      .join('')
                  : '<div class="cc-empty-inline">No playback devices detected.</div>'
              }
            </div>

            <div class="cc-section-title" style="margin-top:16px;">Microphone Input</div>
            ${this.renderSystemEndpointSlider('input', 'Mic Gain', sys?.defaultInputVolume ?? 100, Boolean(sys?.defaultInputMuted))}
            <div class="cc-sys-list" data-cc-scroll-key="sys-in">
              ${
                sys && sys.audioInputs.length > 0
                  ? sys.audioInputs
                      .map((dev, idx) => {
                        const isPinned = Boolean(prefInId && prefInId === dev.id);
                        return `
                    <div class="cc-audio-row-wrap">
                      <button type="button"
                              class="cc-sys-row ${dev.isDefault ? 'is-active' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sys-in-${idx}"
                              data-cc-audio-id="${escapeAttr(dev.id)}"
                              data-cc-audio-name="${escapeAttr(dev.name)}">
                        <div class="cc-sys-meta cc-text-left">
                          <div class="cc-sys-title">🎙️ ${escapeHtml(dev.name)}</div>
                          <div class="cc-sys-sub">${isPinned ? '★ Pinned Microphone' : 'Recording Microphone'}</div>
                        </div>
                        <span class="cc-badge-pill ${dev.isDefault ? 'is-good' : ''}">${dev.isDefault ? 'Default' : 'Set Mic'}</span>
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? 'cc-btn-active-green' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sys-in-pin-${idx}"
                              data-cc-pin-audio="input"
                              data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                              data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                              data-cc-pin-active="${isPinned ? 'true' : 'false'}"
                              title="${isPinned ? 'Unpin Microphone' : 'Pin as Preferred Microphone'}">
                        ${isPinned ? '★ Pinned' : '★ Pin Mic'}
                      </button>
                    </div>
                  `;
                      })
                      .join('')
                  : '<div class="cc-empty-inline">No microphones detected.</div>'
              }
            </div>
          </section>

          <section class="cc-card">
            <div class="cc-section-title">Per-App Audio Mixer &amp; Game/Chat Balance</div>
            ${this.renderGameChatBalanceSlider('sys-game-chat-mix', false)}
            ${this.renderAppAudioMixer(sys?.appAudioSessions)}
          </section>

          <section class="cc-card">
            <div class="cc-dock-head">
              <div>
                <div class="cc-section-title">Bluetooth &amp; Controllers</div>
                <div class="cc-badge-pill ${sys?.bluetoothEnabled ? 'is-good' : 'is-warn'}">
                  ${sys?.bluetoothEnabled ? 'Bluetooth Radio On' : 'Bluetooth Radio Off'}
                </div>
              </div>
              <div class="cc-sys-row-actions">
                <button type="button" class="cc-btn cc-btn-sm ${sys?.bluetoothEnabled ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sys-bt-radio" data-cc-action="sys-bt-radio" data-cc-bt-next="${sys?.bluetoothEnabled ? 'false' : 'true'}">
                  ${sys?.bluetoothEnabled ? 'Turn Off' : 'Turn On'}
                </button>
                <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="sys-bt-disc-pad" data-cc-action="sys-bt-disc-pad">
                  Disconnect Pad
                </button>
              </div>
            </div>

            ${
              controllers.length > 0
                ? `
              <div class="cc-ctrl-battery-strip">
                ${controllers
                  .map((ctrl) => {
                    const hasPct = typeof ctrl.percent === 'number';
                    const isLow = hasPct && (ctrl.percent) <= 15 && !ctrl.charging;
                    const pctText = hasPct
                      ? `${Math.round(ctrl.percent)}%`
                      : escapeHtml(ctrl.levelLabel || (ctrl.wired ? 'Wired' : 'Connected'));
                    return `
                  <span class="cc-badge-pill ${isLow ? 'is-warn' : 'is-good'}">
                    🎮 ${escapeHtml(ctrl.name || 'Controller')} • ${ctrl.charging ? '⚡' : '🔋'} ${pctText}${ctrl.charging ? ' (Charging)' : ''}
                  </span>
                `;
                  })
                  .join('')}
              </div>
            `
                : ''
            }

            <div class="cc-sys-list" style="margin-top:14px;" data-cc-scroll-key="sys-bt">
              ${
                sys && sys.bluetoothDevices.length > 0
                  ? sys.bluetoothDevices
                      .map(
                        (bt, idx) => `
                    <div class="cc-sys-row ${bt.connected ? 'is-active' : ''}">
                      <div class="cc-sys-meta">
                        <div class="cc-sys-title">${escapeHtml(bt.name)}</div>
                        <div class="cc-sys-sub">${escapeHtml(bt.category)} • ${bt.connected ? 'Connected' : 'Paired'}</div>
                      </div>
                      <button type="button"
                              class="cc-btn cc-btn-sm ${bt.connected ? 'cc-btn-danger' : 'cc-btn-primary'}"
                              data-cc-focusable="true"
                              data-cc-focus-key="sys-bt-dev-${idx}"
                              data-cc-bt-id="${escapeAttr(bt.id)}"
                              data-cc-bt-connect="${bt.connected ? 'false' : 'true'}"
                              data-cc-bt-name="${escapeAttr(bt.name)}">
                        ${bt.connected ? 'Disconnect' : 'Connect'}
                      </button>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="cc-empty-inline">No paired Bluetooth devices found.</div>'
              }
            </div>
          </section>

          <section class="cc-card cc-display-card">
            <div class="cc-dock-head">
              <div>
                <div class="cc-section-title">TV &amp; Display</div>
                <h2 class="cc-h2">${disp ? `${disp.width}×${disp.height} @ ${disp.refreshHz} Hz` : 'Primary Display'}</h2>
              </div>
              ${
                disp
                  ? `
                <span class="cc-badge-pill ${hdrOn ? 'is-good' : ''}">
                  HDR ${hdrOn ? 'On' : 'Off'}
                </span>
              `
                  : ''
              }
            </div>
            ${
              disp
                ? `
              <div class="cc-display-summary">
                <span class="cc-badge-pill">${disp.width}×${disp.height} @ ${disp.refreshHz} Hz</span>
                <span class="cc-badge-pill">Scale ${disp.scalePercent}%</span>
                <span class="cc-badge-pill ${hdrOn ? 'is-good' : ''}">HDR ${hdrOn ? 'Enabled' : 'Disabled'}</span>
              </div>
              <div class="cc-action-grid" style="margin-top:14px;">
                <button type="button"
                        class="cc-btn ${hdrOn ? 'cc-btn-active-green' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="sys-disp-hdr"
                        data-cc-action="sys-disp-hdr"
                        data-cc-hdr-next="${hdrOn ? 'false' : 'true'}"
                        ${hdrSupported ? '' : 'disabled'}>
                  ${hdrSupported ? `HDR: ${hdrOn ? 'On' : 'Off'}` : 'HDR: Not Supported'}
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
                ${(
                  [
                    ['1080p', 1920, 1080],
                    ['1440p', 2560, 1440],
                    ['4K', 3840, 2160]
                  ]
                )
                  .map(([label, w, h]) => {
                    const isCurrent = disp.width === w && disp.height === h;
                    return `
                  <button type="button"
                          class="cc-btn cc-btn-sm ${isCurrent ? 'cc-btn-active-green' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sys-disp-${label}"
                          data-cc-disp-mode="${w}:${h}:${disp.refreshHz || 60}">
                    ${label}
                  </button>
                `;
                  })
                  .join('')}
              </div>
            `
                : '<div class="cc-empty-inline">Reading active TV / monitor display mode...</div>'
            }
          </section>

          <section class="cc-card">
            <div class="cc-dock-head">
              <div>
                <div class="cc-section-title">Internet &amp; Wi-Fi</div>
                <div class="cc-badge-pill ${sys?.ethernetConnected || sys?.wifiConnectedSsid ? 'is-good' : 'is-warn'}">
                  ${escapeHtml(netLabel)}
                </div>
              </div>
              <button type="button" class="cc-btn cc-btn-sm ${sys?.wifiEnabled ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sys-wifi-toggle" data-cc-action="sys-wifi-toggle" data-cc-wifi-next="${sys?.wifiEnabled ? 'false' : 'true'}">
                ${sys?.wifiEnabled ? 'Wi-Fi On' : 'Wi-Fi Off'}
              </button>
            </div>

            <div class="cc-sys-list" style="margin-top:14px; max-height:220px;" data-cc-scroll-key="sys-wifi">
              ${
                sys && sys.wifiNetworks.length > 0
                  ? sys.wifiNetworks
                      .map(
                        (net, idx) => `
                    <button type="button"
                            class="cc-sys-row ${net.connected ? 'is-active' : ''}"
                            data-cc-focusable="true"
                            data-cc-focus-key="sys-wifi-${idx}"
                            data-cc-wifi-ssid="${escapeAttr(net.ssid)}">
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">${escapeHtml(net.ssid)}</div>
                        <div class="cc-sys-sub">Signal: ${escapeHtml(net.signal)}</div>
                      </div>
                      <span class="cc-badge-pill ${net.connected ? 'is-good' : ''}">${net.connected ? 'Connected' : 'Connect'}</span>
                    </button>
                  `
                      )
                      .join('')
                  : '<div class="cc-empty-inline">No visible Wi-Fi networks.</div>'
              }
            </div>
          </section>
        </div>
      `;
    }

    renderConsoleToggle(opts) {
      return `
        <button type="button"
                class="cc-setting-toggle ${opts.isOn ? 'is-on' : ''}"
                role="switch"
                aria-checked="${opts.isOn ? 'true' : 'false'}"
                data-cc-focusable="true"
                data-cc-focus-key="${escapeAttr(opts.focusKey)}"
                data-cc-action="${escapeAttr(opts.action)}"
                ${opts.extraAttrs || ''}>
          <span class="cc-toggle-state">${opts.isOn ? 'ON' : 'OFF'}</span>
          <span class="cc-toggle-track"><span class="cc-toggle-thumb"></span></span>
        </button>
      `;
    }

    renderSettingsTab(snap) {
      const sys = this.systemSnap;
      const opacityPct = Math.round(this.bgOpacity * 100);
      const ecoLabel =
        this.ecoSuspendMinutes === 0 ? 'OFF' : `${this.ecoSuspendMinutes} MIN`;
      const spUnloadLabel =
        this.spotifyAutoUnloadMinutes === 0 ? 'OFF' : `${this.spotifyAutoUnloadMinutes} MIN`;

      const controllers = this.getControllers();
      const primaryCtrl = controllers[0] ?? null;
      const ctrlConnected = this.gamepadStatus.connected || Boolean(primaryCtrl);
      const ctrlName =
        primaryCtrl?.name || this.gamepadStatus.name || 'DualSense / XInput';
      const ctrlBatText =
        primaryCtrl && typeof primaryCtrl.percent === 'number'
          ? `${primaryCtrl.charging ? '⚡ ' : ''}${Math.round(primaryCtrl.percent)}%`
          : primaryCtrl?.wired
          ? 'USB Wired'
          : ctrlConnected
          ? 'Connected'
          : 'Standby';

      const disp = sys?.display ?? null;
      const resTier = disp
        ? disp.width >= 3840
          ? '4K UHD'
          : disp.height >= 1440
          ? '1440p QHD'
          : disp.height >= 1080
          ? '1080p FHD'
          : `${disp.width}×${disp.height}`
        : 'Auto Display';
      const hdrActive = Boolean(disp?.hdrEnabled ?? disp?.hdr);
      const displayText = disp
        ? `${resTier} • ${disp.refreshHz} Hz • ${hdrActive ? 'HDR' : 'SDR'}`
        : '4K / 1080p • Auto Hz • SDR';

      const memText = sys
        ? `${sys.ramMb} MB • ${this.ramSaver ? 'Eco Guard' : 'Standard'}`
        : `Measuring... • ${this.ramSaver ? 'Eco Guard' : 'Standard'}`;

      const statusLabels = {
        online: 'ONLINE',
        idle: 'IDLE',
        dnd: 'DO NOT DISTURB',
        invisible: 'INVISIBLE'
      };

      return `
        <div class="cc-settings-grid">
          <section class="cc-card cc-console-hero">
            <div class="cc-hero-profile">
              <div class="cc-hero-avatar-wrap">
                <div class="cc-hero-avatar">
                  ${
                    snap.selfAvatarUrl
                      ? `<img src="${escapeAttr(snap.selfAvatarUrl)}" alt="" />`
                      : escapeHtml(snap.selfInitials || 'CC')
                  }
                </div>
                <span class="cc-status-dot status-${snap.selfStatus}"></span>
              </div>
              <div class="cc-hero-profile-text">
                <span class="cc-hero-kicker">CONSOLE PLAYER • ${statusLabels[snap.selfStatus]}</span>
                <div class="cc-hero-name">${escapeHtml(snap.selfName || 'Discord Player')}</div>
              </div>
            </div>

            <div class="cc-hero-metrics">
              <div class="cc-hero-pill ${ctrlConnected ? 'is-active' : ''}">
                <span class="cc-hero-pill-icon">${ICONS.gamepad}</span>
                <div class="cc-hero-pill-body">
                  <span class="cc-hero-pill-label">CONTROLLER</span>
                  <span class="cc-hero-pill-val">${escapeHtml(ctrlName)} • ${escapeHtml(ctrlBatText)}</span>
                </div>
              </div>

              <div class="cc-hero-pill ${hdrActive ? 'is-cyan' : ''}">
                <span class="cc-hero-pill-icon">${ICONS.monitor}</span>
                <div class="cc-hero-pill-body">
                  <span class="cc-hero-pill-label">LIVE DISPLAY</span>
                  <span class="cc-hero-pill-val">${escapeHtml(displayText)}</span>
                </div>
              </div>

              <div class="cc-hero-pill is-active">
                <span class="cc-hero-pill-icon">${ICONS.cpu}</span>
                <div class="cc-hero-pill-body">
                  <span class="cc-hero-pill-label">COUCHCORD MEMORY</span>
                  <span class="cc-hero-pill-val" data-cc-hero-ram="true">${escapeHtml(memText)}</span>
                </div>
              </div>
            </div>
          </section>

          <section class="cc-card cc-settings-module">
            <div class="cc-module-head">
              <div class="cc-module-icon">${ICONS.monitor}</div>
              <div class="cc-module-titles">
                <div class="cc-module-kicker">DISPLAY &amp; SHELL</div>
                <h3 class="cc-module-title">Startup &amp; Overlay Appearance</h3>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Start on Windows Boot</div>
                <div class="cc-sys-sub">Registers silent logon task (\\CouchCordLogon)</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: Boolean(sys?.autostartEnabled),
                focusKey: 'set-autostart',
                action: 'set-toggle-autostart',
                extraAttrs: `data-cc-autostart-next="${sys?.autostartEnabled ? 'false' : 'true'}"`
              })}
            </div>

            <div class="cc-setting-row cc-setting-row-meter"
                 data-cc-focusable="true"
                 data-cc-focus-key="set-opacity-slider"
                 data-cc-setting-slider="bg-opacity"
                 title="D-Pad Left / Right adjusts transparency">
              <div class="cc-meter-header">
                <div>
                  <div class="cc-sys-title">Background Transparency</div>
                  <div class="cc-sys-sub">Lower % reveals more of your game behind CouchCord</div>
                </div>
                <span class="cc-dpad-hint">◄ D-Pad ►</span>
              </div>
              <div class="cc-meter-bar-row">
                <button type="button" class="cc-mini-btn" data-cc-action="opacity-down" aria-label="Decrease transparency">−</button>
                <div class="cc-console-meter" aria-hidden="true">
                  <div class="cc-console-meter-fill" style="width:${opacityPct}%"></div>
                  <div class="cc-console-meter-ticks"></div>
                </div>
                <span class="cc-slider-pill">${opacityPct}%</span>
                <button type="button" class="cc-mini-btn" data-cc-action="opacity-up" aria-label="Increase transparency">+</button>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Controller Navigation SFX</div>
                <div class="cc-sys-sub">Play subtle console UI sounds on D-pad and actions</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: sfx.enabled,
                focusKey: 'set-sfx',
                action: 'toggle-sfx'
              })}
            </div>
          </section>

          <section class="cc-card cc-settings-module">
            <div class="cc-module-head">
              <div class="cc-module-icon">${ICONS.cpu}</div>
              <div class="cc-module-titles">
                <div class="cc-module-kicker">MEMORY &amp; ECO ENGINE</div>
                <h3 class="cc-module-title">RAM &amp; Performance Optimization</h3>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Live Memory Footprint</div>
                <div class="cc-sys-sub">CouchCord + WebView2 total working set</div>
              </div>
              <div class="cc-sys-row-actions">
                <span class="cc-badge-pill is-good" data-cc-ram-pill="true">${sys ? `${sys.ramMb} MB` : 'Measuring...'}</span>
                <button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-trim-now" data-cc-action="set-trim-ram">
                  Trim Now
                </button>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Auto RAM Saver</div>
                <div class="cc-sys-sub">Trim working set automatically when hidden or in Voice PiP</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.ramSaver,
                focusKey: 'set-ram-saver',
                action: 'set-toggle-ramsaver'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Idle WebView2 Eco-Suspend</div>
                <div class="cc-sys-sub">Deep-sleep renderer after idle hide (when not in voice)</div>
              </div>
              <button type="button"
                      class="cc-btn cc-console-cycle-btn ${this.ecoSuspendMinutes > 0 ? 'is-active' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-eco-suspend"
                      data-cc-action="set-cycle-ecosuspend">
                <span class="cc-cycle-dot"></span>
                <span>${ecoLabel}</span>
              </button>
            </div>
          </section>

          <section class="cc-card cc-settings-module">
            <div class="cc-module-head">
              <div class="cc-module-icon">${ICONS.gamepad}</div>
              <div class="cc-module-titles">
                <div class="cc-module-kicker">DUALSENSE &amp; INPUT</div>
                <h3 class="cc-module-title">Controller &amp; DS4Windows Integration</h3>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">DS4Windows Game Isolation</div>
                <div class="cc-sys-sub">Cuts analog sticks/triggers from game when HUD opens</div>
              </div>
              <span class="cc-badge-pill ${sys?.ds4Synced ? 'is-good' : ''}">
                ${sys?.ds4Synced ? 'Active & Synced' : 'Standby'}
              </span>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Re-sync DS4Windows Profiles</div>
                <div class="cc-sys-sub">Rebuilds CouchCord.xml and Auto Profiles.xml bindings</div>
              </div>
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-resync-ds4" data-cc-action="set-resync-ds4">
                Re-sync
              </button>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Auto-Open Controller Keyboard</div>
                <div class="cc-sys-sub">Show transparent OSK on text inputs when using controller</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.autoOsk,
                focusKey: 'set-auto-osk',
                action: 'set-toggle-auto-osk'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Console Quick Guide</div>
                <div class="cc-sys-sub">Controller shortcuts (PS+△, L3+R3, PS+□) and setup readiness</div>
              </div>
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="set-open-guide"
                      data-cc-action="open-guide">
                Controller Guide (ⓘ)
              </button>
            </div>
          </section>

          <section class="cc-card cc-settings-module">
            <div class="cc-module-head">
              <div class="cc-module-icon">${ICONS.headphones}</div>
              <div class="cc-module-titles">
                <div class="cc-module-kicker">PARTY &amp; AUDIO SHIELD</div>
                <h3 class="cc-module-title">Discord Audio &amp; App Shortcuts</h3>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Prevent Controller Audio Hijack</div>
                <div class="cc-sys-sub">Restore pinned TV audio if a controller headphone jack steals output</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.audioHijackGuard,
                focusKey: 'set-audio-hijack-guard',
                action: 'set-audio-hijack-guard'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Voice PiP Perf Strip</div>
                <div class="cc-sys-sub">Show compact CPU, GPU, temp, RAM &amp; battery footer inside Voice PiP</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.pipPerfOverlay,
                focusKey: 'set-pip-perf',
                action: 'set-toggle-pip-perf'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Smart Voice Auto-Ducking (-28%)</div>
                <div class="cc-sys-sub">Gently lowers other apps when teammates speak in voice chat</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.voiceDucking,
                focusKey: 'set-voice-ducking',
                action: 'set-toggle-voice-ducking'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Voice Mic &amp; Output Quick State</div>
                <div class="cc-sys-sub">Signed in as ${escapeHtml(snap.selfName || 'Discord User')}</div>
              </div>
              <div class="cc-sys-row-actions">
                <button type="button" class="cc-btn cc-btn-sm ${snap.selfMuted ? 'cc-btn-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="set-mic-mute" data-cc-action="toggle-mute">
                  ${snap.selfMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
                <button type="button" class="cc-btn cc-btn-sm ${snap.selfDeafened ? 'cc-btn-danger' : ''}" data-cc-focusable="true" data-cc-focus-key="set-deafen" data-cc-action="toggle-deafen">
                  ${snap.selfDeafened ? 'Undeafen' : 'Deafen'}
                </button>
              </div>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Discord User Settings</div>
                <div class="cc-sys-sub">Opens full Discord settings (Audio, Keybinds, Appearance)</div>
              </div>
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-discord-settings" data-cc-action="open-discord-settings">
                Open Discord Settings
              </button>
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Top-Right Song Change Overlay</div>
                <div class="cc-sys-sub">Shows album cover &amp; title in top-right when Spotify changes songs</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: this.spotifyNowPlayingToast,
                focusKey: 'set-sp-toast',
                action: 'set-sp-toast'
              })}
            </div>

            <div class="cc-setting-row">
              <div>
                <div class="cc-sys-title">Auto-Unload Paused Spotify</div>
                <div class="cc-sys-sub">Automatically closes Spotify WebView after idle pause to free RAM</div>
              </div>
              <div class="cc-sys-row-actions">
                <button type="button"
                        class="cc-btn cc-console-cycle-btn ${this.spotifyAutoUnloadMinutes > 0 ? 'is-active' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="set-sp-autounload"
                        data-cc-action="set-sp-autounload">
                  <span class="cc-cycle-dot"></span>
                  <span>${spUnloadLabel}</span>
                </button>
                ${
                  this.spotifySnap?.active
                    ? '<button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="set-sp-unload" data-cc-action="sp-unload">Unload Now</button>'
                    : ''
                }
              </div>
            </div>
          </section>
        </div>
      `;
    }

    renderDiscordAudioBar(snap) {
      const statusLabels= {
        online: 'Online',
        idle: 'Idle',
        dnd: 'DND',
        invisible: 'Invisible'
      };
      const krispActive = snap.noiseSuppression === true;
      const audioDisplaced = this.isPreferredAudioDisplaced();
      const prefName = this.getPreferredAudioOutputName();
      return `
        <div class="cc-own-audio-bar">
          ${
            audioDisplaced
              ? `
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary cc-restore-tv-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="dock-restore-tv"
                    data-cc-action="restore-tv-audio">
              🔊 Restore TV Audio (${escapeHtml(prefName)})
            </button>
          `
              : ''
          }
          <div class="cc-own-audio-chip ${snap.selfMuted ? 'is-muted' : ''}"
               data-cc-focusable="true"
               data-cc-focus-key="dock-own-mic"
               data-cc-own-vol="input"
               data-cc-own-vol-val="${snap.selfInputVolume}"
               title="D-Pad Left/Right adjusts Discord mic volume • ✕ Mutes Mic">
            <div class="cc-own-audio-top">
              <span class="cc-own-audio-label">🎙️ Mic Vol</span>
              <div class="cc-slider-controls">
                <button type="button" class="cc-mini-btn" data-cc-own-vol-step="input:-10" aria-label="Decrease Discord mic volume">−</button>
                <span class="cc-vol-val">${snap.selfInputVolume}%</span>
                <button type="button" class="cc-mini-btn" data-cc-own-vol-step="input:10" aria-label="Increase Discord mic volume">+</button>
                <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${snap.selfMuted ? 'is-active-danger' : ''}" data-cc-action="toggle-mute" title="Mute / Unmute Mic (✕)">
                  ${snap.selfMuted ? 'Muted' : 'Mute'}
                </button>
              </div>
            </div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill ${snap.selfMuted ? 'is-muted' : ''}" style="width:${Math.max(0, Math.min(100, snap.selfInputVolume))}%"></div></div>
          </div>
          <div class="cc-own-audio-chip ${snap.selfDeafened ? 'is-muted' : ''}"
               data-cc-focusable="true"
               data-cc-focus-key="dock-own-out"
               data-cc-own-vol="output"
               data-cc-own-vol-val="${snap.selfOutputVolume}"
               title="D-Pad Left/Right adjusts Discord output volume • ✕ Deafens">
            <div class="cc-own-audio-top">
              <span class="cc-own-audio-label">🔊 Discord Out</span>
              <div class="cc-slider-controls">
                <button type="button" class="cc-mini-btn" data-cc-own-vol-step="output:-10" aria-label="Decrease Discord output volume">−</button>
                <span class="cc-vol-val">${snap.selfOutputVolume}%</span>
                <button type="button" class="cc-mini-btn" data-cc-own-vol-step="output:10" aria-label="Increase Discord output volume">+</button>
                <button type="button" class="cc-btn cc-btn-sm cc-mute-pill-btn ${snap.selfDeafened ? 'is-active-danger' : ''}" data-cc-action="toggle-deafen" title="Deafen / Undeafen Audio (✕)">
                  ${snap.selfDeafened ? 'Deaf' : 'Audio'}
                </button>
              </div>
            </div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill ${snap.selfDeafened ? 'is-muted' : ''}" style="width:${Math.max(0, Math.min(100, Math.round(snap.selfOutputVolume / 2)))}%"></div></div>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm ${krispActive ? 'cc-btn-active-green' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="dock-krisp"
                  data-cc-action="toggle-krisp">
            Krisp: ${snap.noiseSuppression === null ? 'Auto' : krispActive ? 'On' : 'Off'}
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

    renderSystemEndpointSlider(
      kind,
      label,
      volume,
      muted) {
      return `
        <div class="cc-sys-vol-row ${muted ? 'is-muted' : ''}"
             data-cc-focusable="true"
             data-cc-focus-key="sys-vol-${kind}"
             data-cc-sys-vol="${kind}"
             data-cc-sys-vol-val="${volume}"
             title="D-Pad Left/Right adjusts Windows ${escapeAttr(label)} • Press ✕ to Mute">
          <div class="cc-sys-vol-main">
            <div class="cc-sys-meta" style="text-align:left;">
              <div class="cc-sys-title">${kind === 'output' ? '🔊' : '🎙️'} ${escapeHtml(label)}: ${volume}%</div>
              <div class="cc-sys-sub">${muted ? '🔇 Muted in Windows • ◀ ▶ Vol • ✕ Unmute' : '◀ ▶ Adjust Level • ✕ Mute'}</div>
            </div>
            <div class="cc-slider-controls">
              <button type="button" class="cc-mini-btn" data-cc-sys-vol-step="${kind}:-5" aria-label="Decrease ${escapeAttr(label)}">−</button>
              <span class="cc-vol-val">${volume}%</span>
              <button type="button" class="cc-mini-btn" data-cc-sys-vol-step="${kind}:5" aria-label="Increase ${escapeAttr(label)}">+</button>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-mute-pill-btn ${muted ? 'is-active-danger' : ''}"
                      data-cc-sys-mute="${kind}"
                      data-cc-sys-muted="${muted ? 'true' : 'false'}">
                ${muted ? ICONS.micOff : ICONS.mic}
                <span>${muted ? 'Muted • ✕' : 'Mute • ✕'}</span>
              </button>
            </div>
          </div>
          <div class="cc-vol-track"><div class="cc-vol-track-fill ${muted ? 'is-muted' : ''}" style="width:${Math.max(0, Math.min(100, volume))}%"></div></div>
        </div>
      `;
    }

    openOskWithRestore(triggerKey) {
      this.osk.open(this.bridge.findActiveTextbox(), {
        onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
        onClose: () => this.onFocusRestore?.(triggerKey)
      });
    }

    renderConfirmModal(modal) {
      const primaryClass = modal.kind === 'confirm-display' ? 'cc-btn-primary' : 'cc-btn-danger';
      return `
        <div id="couchcord-confirm-modal" class="cc-modal-backdrop" role="dialog" aria-label="${escapeAttr(modal.title)}">
          <div class="cc-modal">
            <div class="cc-modal-title">${escapeHtml(modal.title)}</div>
            <div class="cc-modal-sub">${escapeHtml(modal.subtitle)}</div>
            ${
              modal.kind === 'confirm-display'
                ? `<div class="cc-display-countdown" id="cc-display-countdown">Reverting automatically in ${this.displayCountdown}s</div>`
                : ''
            }
            <div class="cc-modal-actions">
              <button type="button" class="cc-btn ${primaryClass}" data-cc-focusable="true" data-cc-focus-key="confirm-primary" data-cc-confirm-exec="primary">
                ${escapeHtml(modal.confirmLabel)}
              </button>
              ${
                modal.altLabel
                  ? `
                <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="confirm-alt" data-cc-confirm-exec="alt">
                  ${escapeHtml(modal.altLabel)}
                </button>
              `
                  : ''
              }
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="confirm-cancel" data-cc-confirm-cancel="true">
                Cancel (○)
              </button>
            </div>
          </div>
        </div>
      `;
    }

    renderGuideModal() {
      const ctrlReady = this.gamepadStatus.connected || this.getControllers().length > 0;
      const ds4Ready = Boolean(this.systemSnap?.ds4Synced);
      const tvAudioReady = Boolean(this.systemSnap?.preferredAudioOutputId ?? this.preferredAudioOutputId);
      const autoBootReady = Boolean(this.systemSnap?.autostartEnabled);

      return `
        <div id="couchcord-guide-modal" class="cc-modal-backdrop" role="dialog" aria-label="CouchCord Console Quick Guide">
          <div class="cc-modal cc-guide-modal">
            <div class="cc-modal-title">CouchCord Console Quick Guide</div>
            <div class="cc-modal-sub">Zero-keyboard living-room controls and setup readiness</div>

            <div class="cc-guide-grid">
              <div class="cc-guide-tile">
                <div class="cc-guide-tile-head"><span class="cc-bumper">PS + △</span> Toggle Console HUD</div>
                <div class="cc-guide-tile-sub">Summon or hide CouchCord anytime over fullscreen games and launchers.</div>
              </div>
              <div class="cc-guide-tile">
                <div class="cc-guide-tile-head"><span class="cc-bumper">L3 + R3</span> Compact Voice PiP</div>
                <div class="cc-guide-tile-sub">Collapse to the minimal top-left speaking roster while in voice, or hide to tray.</div>
              </div>
              <div class="cc-guide-tile">
                <div class="cc-guide-tile-head"><span class="cc-bumper">PS + □</span> System Keyboard (OSK)</div>
                <div class="cc-guide-tile-sub">Open the transparent controller keyboard in Discord or any Windows game/app.</div>
              </div>
              <div class="cc-guide-tile">
                <div class="cc-guide-tile-head"><span class="cc-bumper">L1 / R1</span> Tabs • <span class="cc-bumper">OPTIONS</span> Classic</div>
                <div class="cc-guide-tile-sub">Switch HUD tabs with bumpers or jump to full controller-navigable Discord UI.</div>
              </div>
            </div>

            <div class="cc-guide-readiness">
              <span class="cc-badge-pill ${ctrlReady ? 'is-good' : ''}">${ctrlReady ? '✓ Controller Ready' : '○ Controller Standby'}</span>
              <span class="cc-badge-pill ${ds4Ready ? 'is-good' : ''}">${ds4Ready ? '✓ DS4Windows Synced' : '○ DS4Windows Standby'}</span>
              <span class="cc-badge-pill ${tvAudioReady ? 'is-good' : ''}">${tvAudioReady ? '✓ TV Audio Pinned' : '○ Pin TV in System'}</span>
              <span class="cc-badge-pill ${autoBootReady ? 'is-good' : ''}">${autoBootReady ? '✓ Auto-Boot On' : '○ Auto-Boot Off'}</span>
            </div>

            <div class="cc-modal-actions">
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="guide-close" data-cc-guide-close="true">
                Got It (✕)
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="guide-go-system" data-cc-guide-system="true">
                Open System Setup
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
            <div class="cc-modal-sub">Select a preset with Cross (✕) or close with Circle (○)</div>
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
              ).join('')}
            </div>
          </div>
        </div>
      `;
    }

    renderDmActionModal(friend) {
      const membersHtml = friend.isGroup
        ? `
          <div class="cc-group-members-list">
            ${
              friend.groupMembers.length > 0
                ? friend.groupMembers
                    .map(
                      (m) => `<div class="cc-group-member-pill"><span class="cc-group-member-dot"></span><span>${escapeHtml(m)}</span></div>`
                    )
                    .join('')
                : '<div class="cc-empty-inline">Fetching member list from Discord...</div>'
            }
          </div>
        `
        : '';

      return `
        <div id="couchcord-dm-modal" class="cc-modal-backdrop" role="dialog" aria-label="DM Options">
          <div class="cc-modal">
            <div class="cc-modal-title">${escapeHtml(friend.name)}</div>
            <div class="cc-modal-sub">${escapeHtml(friend.statusText)}</div>
            ${membersHtml}
            <div class="cc-modal-actions">
              <button type="button" class="cc-btn ${friend.activeCall ? 'cc-btn-answer' : 'cc-btn-primary'}" data-cc-focusable="true" data-cc-focus-key="dm-call-btn" data-cc-dm-call="${escapeAttr(friend.id)}">
                ${friend.activeCall ? 'Join Call' : 'Call'}
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-chat-btn" data-cc-dm-chat="${escapeAttr(friend.id)}">
                Open Chat
              </button>
              ${
                friend.isGroup
                  ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-sync-btn" data-cc-group-sync="${escapeAttr(friend.id)}">Sync Members</button>`
                  : `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-ping-btn" data-cc-dm-ping="${escapeAttr(friend.id)}">Quick Ping</button>`
              }
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="dm-close-btn" data-cc-dm-close="true">
                Close (○)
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
            <div class="cc-modal-sub">${countLabel ? `${countLabel} Members in Group DM` : 'Group DM Members'}</div>
            <div class="cc-group-members-list">
              ${
                members.length > 0
                  ? members
                      .map(
                        (memberName) => `
                    <div class="cc-group-member-pill">
                      <span class="cc-group-member-dot"></span>
                      <span>${escapeHtml(memberName)}</span>
                    </div>
                  `
                      )
                      .join('')
                  : '<div class="cc-empty-inline">Fetching member list from Discord... Press Sync Members if this stays empty.</div>'
              }
            </div>
            <div class="cc-modal-actions">
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="group-sync-btn" data-cc-group-sync="${escapeAttr(group.id)}">
                Sync Members
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-invite-btn" data-cc-group-invite="${escapeAttr(group.id)}">
                ➕ Invite
              </button>
              <button type="button" class="cc-btn ${group.activeCall ? 'cc-btn-answer' : ''}" data-cc-focusable="true" data-cc-focus-key="group-call-btn" data-cc-group-call="${escapeAttr(group.id)}">
                ${group.activeCall ? 'Join Call' : 'Call Group'}
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-chat-btn" data-cc-group-chat="${escapeAttr(group.id)}">
                Open Chat
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="group-close-btn" data-cc-group-close="true">
                Close (○)
              </button>
            </div>
          </div>
        </div>
      `;
    }

    renderGameChatBalanceSlider(focusKey, compact = false) {
      const bal = this.gameChatBalance;
      const thumbPct = Math.max(0, Math.min(100, Math.round((bal + 100) / 2)));
      const mixLabel =
        bal === 0
          ? 'Balanced (50/50)'
          : bal < 0
          ? `Game +${Math.abs(bal)}%`
          : `Chat +${bal}%`;
      return `
        <div class="cc-sys-vol-row cc-mix-row ${compact ? 'is-compact' : ''}"
             data-cc-focusable="true"
             data-cc-focus-key="${escapeAttr(focusKey)}"
             data-cc-game-chat-mix="${bal}"
             title="D-Pad Left/Right shifts balance between Game audio and Voice Chat">
          <div class="cc-sys-vol-main">
            <div class="cc-sys-meta" style="text-align:left;">
              <div class="cc-sys-title">🎮 Game ◄──●──► Chat Balance</div>
              <div class="cc-sys-sub">${escapeHtml(mixLabel)} • ◀ Game / Chat ▶</div>
            </div>
            <div class="cc-slider-controls">
              <button type="button" class="cc-mini-btn" data-cc-mix-step="-10" aria-label="Favor Game audio">−</button>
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
          ${sessions
            .map(
              (s) => `
            <div class="cc-sys-vol-row cc-app-vol-row ${s.muted ? 'is-muted' : ''}"
                 data-cc-focusable="true"
                 data-cc-focus-key="sys-app-vol-${s.pid}"
                 data-cc-app-vol="${s.pid}"
                 data-cc-app-vol-val="${s.volume}"
                 data-cc-app-muted="${s.muted ? 'true' : 'false'}"
                 title="D-Pad Left/Right adjusts app volume • Press ✕ to Mute">
              <div class="cc-sys-vol-main">
                <div class="cc-sys-meta" style="text-align:left;">
                  <div class="cc-sys-title">${s.isGame ? '🎮' : s.isComms ? '🎙️' : '🔊'} ${escapeHtml(s.displayName || s.exeName)}</div>
                  <div class="cc-sys-sub">${escapeHtml(s.exeName)} • PID ${s.pid} • ${s.muted ? 'Muted • ✕ Unmute' : '◀ ▶ Vol • ✕ Mute'}</div>
                </div>
                <div class="cc-slider-controls">
                  <button type="button" class="cc-mini-btn" data-cc-app-vol-step="${s.pid}:-5" aria-label="Decrease ${escapeAttr(s.displayName || s.exeName)} volume">−</button>
                  <span class="cc-vol-val">${s.volume}%</span>
                  <button type="button" class="cc-mini-btn" data-cc-app-vol-step="${s.pid}:5" aria-label="Increase ${escapeAttr(s.displayName || s.exeName)} volume">+</button>
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-mute-pill-btn ${s.muted ? 'is-active-danger' : ''}"
                          data-cc-app-mute="${s.pid}"
                          data-cc-app-muted="${s.muted ? 'true' : 'false'}">
                    ${s.muted ? ICONS.volumeX : ICONS.headphones}
                    <span>${s.muted ? 'Muted • ✕' : 'Mute • ✕'}</span>
                  </button>
                </div>
              </div>
              <div class="cc-vol-track"><div class="cc-vol-track-fill ${s.muted ? 'is-muted' : ''}" style="width:${Math.max(0, Math.min(100, s.volume))}%"></div></div>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    getDedupedPickerFriends(snap) {
      const seen = new Set();
      const out = [];

      for (const d of snap.friendsDirectory || []) {
        if (d.relation.startsWith('pending')) continue;
        const pickKey = d.username || d.name;
        const dedupe = `${d.name.trim().toLowerCase()}|${(d.username || '').trim().toLowerCase()}`;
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
      const isCreate = this.groupPickerMode === 'create';
      const selectedCount = this.groupPickerSelected.size;
      return `
        <div id="couchcord-group-picker-modal" class="cc-modal-backdrop" role="dialog" aria-label="${isCreate ? 'Create Group DM' : 'Invite Friends'}">
          <div class="cc-modal cc-group-picker-modal">
            <div class="cc-modal-title">${isCreate ? 'Create Group DM' : 'Invite Friends to DM'}</div>
            <div class="cc-modal-sub">
              Press ✕ to toggle friends (${selectedCount} selected) • Confirm when ready
            </div>
            <div class="cc-gp-list" data-cc-scroll-key="gp-picker-list">
              ${
                friends.length > 0
                  ? friends
                      .map((fr, idx) => {
                        const checked = this.groupPickerSelected.has(fr.pickKey);
                        return `
                    <button type="button"
                            class="cc-gp-row ${checked ? 'is-checked' : ''}"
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
                      <span class="cc-gp-check ${checked ? 'is-checked' : ''}">${checked ? '☑' : '☐'}</span>
                    </button>
                  `;
                      })
                      .join('')
                  : '<div class="cc-empty-inline">No friends available yet. Open All Friends and press ↻ Sync first.</div>'
              }
            </div>
            <div class="cc-modal-actions">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="gp-confirm"
                      data-cc-action="gp-confirm">
                ${isCreate ? 'Create Group DM' : 'Send Invite'}${selectedCount > 0 ? ` (${selectedCount})` : ''}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="gp-cancel"
                      data-cc-action="gp-cancel">
                Cancel (○)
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
            <div class="cc-modal-title">🎵 Soundboard</div>
            <div class="cc-modal-sub">Press ✕ on a sound to play it in voice • ○ to close</div>
            ${
              clips.length > 0
                ? `
              <div class="cc-soundboard-grid" data-cc-scroll-key="sb-grid">
                ${clips
                  .map(
                    (clip, idx) => `
                  <button type="button"
                          class="cc-soundboard-tile"
                          data-cc-focusable="true"
                          data-cc-focus-key="sb-clip-${idx}"
                          data-cc-sb-clip="${escapeAttr(clip.id || clip.name)}"
                          data-cc-sb-name="${escapeAttr(clip.name)}">
                    <span class="cc-soundboard-emoji">${escapeHtml(clip.emoji || '🎵')}</span>
                    <span class="cc-soundboard-name">${escapeHtml(clip.name)}</span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
                : '<div class="cc-empty-inline" style="margin:16px 0;">No soundboard clips detected yet. Join a server voice channel or press Refresh.</div>'
            }
            <div class="cc-modal-actions">
              <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="sb-refresh" data-cc-action="sb-refresh">
                ↻ Refresh Clips
              </button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="sb-close" data-cc-action="sb-close">
                Close (○)
              </button>
            </div>
          </div>
        </div>
      `;
    }

    renderMessageModal(msg) {
      const quickEmojis = ['👍', '❤️', '😂', '🔥'];
      const images = msg.imageUrls || [];
      return `
        <div id="couchcord-msg-modal" class="cc-modal-backdrop" role="dialog" aria-label="Message Actions">
          <div class="cc-modal cc-msg-modal">
            <div class="cc-modal-title">${escapeHtml(msg.author)}</div>
            <div class="cc-modal-sub">${escapeHtml(msg.time || 'Message Actions')}</div>
            ${
              msg.replyToAuthor || msg.replyToText
                ? `
              <div class="cc-msg-reply-quote" style="margin-bottom:10px;">
                <span class="cc-msg-reply-author">↩ ${escapeHtml(msg.replyToAuthor || 'Reply')}</span>
                ${msg.replyToText ? `<span class="cc-msg-reply-snippet">${escapeHtml(msg.replyToText)}</span>` : ''}
              </div>
            `
                : ''
            }
            ${msg.text ? `<div class="cc-msg-modal-body">${escapeHtml(msg.text)}</div>` : ''}
            <div class="cc-msg-react-bar">
              ${quickEmojis
                .map(
                  (emoji, idx) => `
                <button type="button"
                        class="cc-btn cc-msg-react-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="msg-react-${idx}"
                        data-cc-msg-react="${escapeAttr(emoji)}">
                  ${emoji}
                </button>
              `
                )
                .join('')}
            </div>
            <div class="cc-modal-actions">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="msg-act-reply"
                      data-cc-action="msg-reply-osk">
                ↩ Reply (OSK)
              </button>
              ${images
                .slice(0, 3)
                .map(
                  (url, idx) => `
                <button type="button"
                        class="cc-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="${idx === 0 ? 'msg-act-image' : `msg-act-image-${idx}`}"
                        data-cc-msg-view-img="${escapeAttr(url)}">
                  🖼 ${images.length > 1 ? `View Image ${idx + 1}` : 'View Image'}
                </button>
              `
                )
                .join('')}
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="msg-act-close"
                      data-cc-action="msg-modal-close">
                Close (○)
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
                Close Image (○)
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
        title: `Keep ${width}×${height} @ ${refreshHz} Hz?`,
        subtitle: 'Confirm this display mode before the 10-second safety timer reverts it.',
        confirmLabel: 'Keep Display Mode (✕)',
        kind: 'confirm-display'
      };
      this.lastFocusedKey = 'confirm-primary';
      this.render(this.lastSnapshot);
      this.displayCountdownTimer = window.setInterval(() => {
        if (!this.confirmModal || this.confirmModal.kind !== 'confirm-display') {
          this.clearDisplayCountdown();
          return;
        }
        this.displayCountdown = Math.max(0, this.displayCountdown - 1);
        const el = this.modalSlotEl.querySelector('#cc-display-countdown');
        if (el) {
          el.textContent = `Reverting automatically in ${this.displayCountdown}s`;
        }
        if (this.displayCountdown <= 0) {
          this.closeConfirmModal();
          this.refreshSystemSnapshot();
        }
      }, 1000);
    }

    adjustSpotifyVolume(delta) {
      const curr = this.spotifySnap?.volume ?? 100;
      const next = Math.max(0, Math.min(100, curr + delta));
      this.spVolHoldUntil = Date.now() + 1800;
      if (this.spotifySnap) {
        this.spotifySnap = { ...this.spotifySnap, volume: next };
        const fill = this.mainEl.querySelector('.cc-sp-vol-bar .cc-telemetry-fill');
        if (fill) fill.style.width = `${next}%`;
        const pctEl = this.mainEl.querySelector('.cc-sp-vol-pct');
        if (pctEl) pctEl.textContent = `${next}%`;
      }
      if (this.spVolDebounce !== null) {
        window.clearTimeout(this.spVolDebounce);
      }
      this.spVolDebounce = window.setTimeout(() => {
        this.spVolDebounce = null;
        void ipc.spotifyControl('set-volume', null, next);
      }, 110);
    }

    handleRootClick(e) {
      const target = e.target;
      if (!target) return;
      const snap = this.lastSnapshot;

      // 1. Modal backdrop clicks
      if (target.id === 'couchcord-confirm-modal') {
        this.closeConfirmModal();
        return;
      }
      if (target.id === 'couchcord-guide-modal') {
        this.closeGuideModal();
        return;
      }
      if (target.id === 'couchcord-quick-modal') {
        this.closeQuickModal();
        return;
      }
      if (target.id === 'couchcord-group-modal') {
        this.closeGroupModal();
        return;
      }
      if (target.id === 'couchcord-dm-modal') {
        this.closeDmModal();
        return;
      }
      if (target.id === 'couchcord-group-picker-modal') {
        this.closeGroupPicker();
        return;
      }
      if (target.id === 'couchcord-soundboard-modal') {
        this.closeSoundboardModal();
        return;
      }
      if (target.id === 'couchcord-msg-modal' || target.id === 'couchcord-lightbox-modal') {
        this.closeMessageModal();
        return;
      }

      // 2. Guide modal buttons
      if (target.closest('[data-cc-guide-close]')) {
        sfx.select();
        this.closeGuideModal();
        return;
      }
      if (target.closest('[data-cc-guide-system]')) {
        sfx.tab();
        this.closeGuideModal();
        this.setTab('system');
        return;
      }

      // 3. Confirm modal buttons
      if (target.closest('[data-cc-confirm-cancel]')) {
        sfx.nav();
        this.closeConfirmModal();
        return;
      }
      const confirmExec = target.closest('[data-cc-confirm-exec]');
      if (confirmExec) {
        const modal = this.confirmModal;
        if (!modal) return;
        const mode = confirmExec.getAttribute('data-cc-confirm-exec');
        this.closeConfirmModal();
        sfx.select();
        if (modal.kind === 'close-app' && modal.hwnd) {
          const force = mode === 'alt';
          void ipc.closeAppWindow(modal.hwnd, force).then((msg) => {
            this.pushToast('Application', msg || 'Closed', 'rose');
            window.setTimeout(() => this.refreshSystemSnapshot(), 450);
          });
        } else if (modal.kind === 'power' && modal.powerAction) {
          void ipc.systemPowerAction(modal.powerAction).then((msg) => {
            if (msg) this.pushToast('Power Control', msg, 'rose');
          });
        } else if (modal.kind === 'quit-couchcord') {
          if (mode === 'alt') {
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode('HIDDEN');
            }
          } else {
            void ipc.quitApp();
          }
        } else if (modal.kind === 'confirm-display') {
          void sysIpc.confirmDisplayMode?.().then(() => {
            this.pushToast('Display Mode Confirmed', modal.title.replace('Keep ', '').replace('?', ''), 'green');
            this.refreshSystemSnapshot();
          });
        } else if (modal.kind === 'force-kill-game') {
          void ipc.forceKillActiveGame().then((msg) => {
            this.pushToast('Force Kill', msg || 'Terminated active game', 'rose');
            window.setTimeout(() => {
              this.refreshSystemSnapshot();
              this.loadGameLibrary(true);
            }, 450);
          });
        }
        return;
      }

      // 4. Quick / Group / DM modal buttons
      const presetBtn = target.closest('[data-cc-send-preset]');
      if (presetBtn) {
        const text = presetBtn.getAttribute('data-cc-send-preset') || '';
        const friend = this.quickPingTarget;
        if (!friend || !text) return;
        sfx.select();
        this.bridge.openDm(friend.href || friend.id);
        window.setTimeout(() => {
          this.bridge.sendMessageToTextbox(null, text, true);
        }, 320);
        this.pushToast(`Sent to ${friend.name}`, text, 'blurple');
        this.closeQuickModal();
        return;
      }
      const grpSync = target.closest('[data-cc-group-sync]');
      if (grpSync) {
        const id = grpSync.getAttribute('data-cc-group-sync') || '';
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          sfx.select();
          this.bridge.inspectGroupMembers(grp.href || grp.id);
          this.pushToast('Syncing Group Members', grp.name, 'blurple');
        }
        return;
      }
      const grpCall = target.closest('[data-cc-group-call]');
      if (grpCall) {
        const id = grpCall.getAttribute('data-cc-group-call') || '';
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          sfx.joinVoice();
          this.bridge.callFriend(grp.href || grp.id);
          this.closeGroupModal();
        }
        return;
      }
      const grpChat = target.closest('[data-cc-group-chat]');
      if (grpChat) {
        const id = grpChat.getAttribute('data-cc-group-chat') || '';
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
      if (target.closest('[data-cc-group-close]')) {
        sfx.nav();
        this.closeGroupModal();
        return;
      }
      const grpInvite = target.closest('[data-cc-group-invite]');
      if (grpInvite) {
        const id = grpInvite.getAttribute('data-cc-group-invite') || '';
        const grp = snap.friends.find((f) => f.id === id);
        if (grp) {
          this.bridge.openDm(grp.href || grp.id);
        }
        this.openGroupPicker('invite');
        return;
      }
      const gpToggle = target.closest('[data-cc-gp-toggle]');
      if (gpToggle) {
        const name = gpToggle.getAttribute('data-cc-gp-toggle') || '';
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
      const sbClip = target.closest('[data-cc-sb-clip]');
      if (sbClip) {
        const idOrName = sbClip.getAttribute('data-cc-sb-clip') || '';
        const label = sbClip.getAttribute('data-cc-sb-name') || idOrName;
        if (idOrName) {
          sfx.select();
          this.bridge.playSoundboardClip?.(idOrName);
          this.pushToast('Soundboard', `Playing ${label}`, 'blurple');
        }
        return;
      }
      const msgReact = target.closest('[data-cc-msg-react]');
      if (msgReact && this.activeMessageTarget) {
        const emoji = msgReact.getAttribute('data-cc-msg-react') || '';
        const msg = this.activeMessageTarget;
        if (emoji) {
          sfx.select();
          this.bridge.reactToMessage?.(msg.id, emoji);
          this.pushToast('Reaction Added', `${emoji} on ${msg.author}'s message`, 'blurple');
          this.closeMessageModal();
        }
        return;
      }
      const msgViewImg = target.closest('[data-cc-msg-view-img]');
      if (msgViewImg) {
        const url = msgViewImg.getAttribute('data-cc-msg-view-img') || '';
        if (url) {
          sfx.select();
          this.lightboxImageUrl = url;
          this.lastFocusedKey = 'lightbox-close';
          this.render(this.lastSnapshot);
        }
        return;
      }
      const dmCall = target.closest('[data-cc-dm-call]');
      if (dmCall) {
        const id = dmCall.getAttribute('data-cc-dm-call') || '';
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          sfx.joinVoice();
          this.bridge.callFriend(fr.href || fr.id);
          this.closeDmModal();
          this.pushToast(
            fr.activeCall ? `Joining ${fr.name}'s Call...` : `Calling ${fr.name}...`,
            'Direct Voice',
            'green'
          );
        }
        return;
      }
      const dmChat = target.closest('[data-cc-dm-chat]');
      if (dmChat) {
        const id = dmChat.getAttribute('data-cc-dm-chat') || '';
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          sfx.select();
          this.bridge.openDm(fr.href || fr.id);
          this.closeDmModal();
          this.preDmChatFocusKey = this.preModalFocusKey ?? this.lastFocusedKey;
          this.dmChatTargetId = fr.id;
          this.activeTab = 'friends';
          this.lastFocusedKey = 'dm-reply-osk';
          this.render(this.lastSnapshot);
        }
        return;
      }
      const dmPing = target.closest('[data-cc-dm-ping]');
      if (dmPing) {
        const id = dmPing.getAttribute('data-cc-dm-ping') || '';
        const fr = snap.friends.find((f) => f.id === id);
        if (fr) {
          this.closeDmModal();
          this.openQuickModal(fr);
        }
        return;
      }
      if (target.closest('[data-cc-dm-close]')) {
        sfx.nav();
        this.closeDmModal();
        return;
      }

      // 5. Innermost nested controls (must precede outer card/row handlers)
      const pinVc = target.closest('[data-cc-pin-vc]');
      if (pinVc) {
        const vcId = pinVc.getAttribute('data-cc-pin-vc') || '';
        if (vcId) {
          sfx.select();
          this.bridge.togglePinChannel(vcId);
        }
        return;
      }

      const pinAudio = target.closest('[data-cc-pin-audio]');
      if (pinAudio) {
        const kind = pinAudio.getAttribute('data-cc-pin-audio');
        const id = pinAudio.getAttribute('data-cc-pin-audio-id') || '';
        const name = pinAudio.getAttribute('data-cc-pin-audio-name') || 'Audio Device';
        const isActive = pinAudio.getAttribute('data-cc-pin-active') === 'true';
        const isInput = kind === 'input';
        const nextId = isActive ? null : id;
        sfx.select();
        if (isInput) {
          this.preferredAudioInputId = nextId;
        } else {
          this.preferredAudioOutputId = nextId;
        }
        if (this.systemSnap) {
          this.systemSnap = isInput
            ? { ...this.systemSnap, preferredAudioInputId: nextId }
            : { ...this.systemSnap, preferredAudioOutputId: nextId };
          this.render(this.lastSnapshot);
        }
        void sysIpc.setPreferredAudioDevice?.(isInput, nextId)?.then(() => {
          this.pushToast(
            isInput ? 'Preferred Microphone' : 'Preferred TV Audio',
            nextId ? `Pinned ${name}` : 'Unpinned',
            nextId ? 'green' : 'blurple'
          );
          this.refreshSystemSnapshot();
        });
        return;
      }

      const ownVolStep = target.closest('[data-cc-own-vol-step]');
      if (ownVolStep) {
        const [kind, deltaRaw] = (ownVolStep.getAttribute('data-cc-own-vol-step') || '').split(':');
        const delta = Number(deltaRaw || '0');
        if ((kind === 'input' || kind === 'output') && delta) {
          sfx.nav();
          const cur = kind === 'input' ? snap.selfInputVolume : snap.selfOutputVolume;
          this.bridge.setDiscordOwnVolume(kind, cur + delta);
        }
        return;
      }

      const volDelta = target.closest('[data-cc-vol-delta]');
      if (volDelta) {
        const userId = volDelta.getAttribute('data-cc-vol-id') || '';
        const delta = Number(volDelta.getAttribute('data-cc-vol-delta') || '0');
        const current = snap.participants.find((p) => p.id === userId)?.volume ?? 100;
        sfx.nav();
        this.bridge.setUserVolume(userId, current + delta);
        return;
      }

      const userMute = target.closest('[data-cc-user-mute]');
      if (userMute) {
        const userId = userMute.getAttribute('data-cc-user-mute') || '';
        const muted = this.bridge.toggleUserLocalMute(userId);
        sfx.mute(muted);
        return;
      }

      const sysVolStep = target.closest('[data-cc-sys-vol-step]');
      if (sysVolStep) {
        const [kind, deltaRaw] = (sysVolStep.getAttribute('data-cc-sys-vol-step') || '').split(':');
        const delta = Number(deltaRaw || '0');
        if ((kind === 'output' || kind === 'input') && delta) {
          sfx.nav();
          const cur =
            kind === 'output'
              ? this.systemSnap?.defaultOutputVolume ?? 100
              : this.systemSnap?.defaultInputVolume ?? 100;
          const next = Math.max(0, Math.min(100, cur + delta));
          this.sysVolHoldUntil[kind] = Date.now() + 1800;
          if (this.systemSnap) {
            this.systemSnap =
              kind === 'output'
                ? { ...this.systemSnap, defaultOutputVolume: next }
                : { ...this.systemSnap, defaultInputVolume: next };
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

      const sysMute = target.closest('[data-cc-sys-mute]');
      if (sysMute) {
        const kind = sysMute.getAttribute('data-cc-sys-mute');
        if (kind === 'output' || kind === 'input') {
          const nextMuted = sysMute.getAttribute('data-cc-sys-muted') !== 'true';
          this.sysMuteHoldUntil[kind] = Date.now() + 1800;
          sfx.mute(nextMuted);
          if (this.systemSnap) {
            this.systemSnap =
              kind === 'output'
                ? { ...this.systemSnap, defaultOutputMuted: nextMuted }
                : { ...this.systemSnap, defaultInputMuted: nextMuted };
            this.render(this.lastSnapshot);
          }
          void ipc.setEndpointMute(kind, nextMuted);
        }
        return;
      }

      const watchStream = target.closest('[data-cc-watch-stream]');
      if (watchStream) {
        const owner = watchStream.getAttribute('data-cc-watch-stream') || '';
        sfx.select();
        if (snap.isWatchingStream && owner && snap.activeStreamOwner === owner) {
          this.bridge.stopWatchingStream?.();
          this.pushToast('Stream Theater', 'Exited stream view', 'rose');
        } else {
          this.bridge.watchStream?.(owner || undefined);
          this.pushToast('Watching Stream', owner || 'Live Stream', 'green');
        }
        return;
      }

      const appVolStep = target.closest('[data-cc-app-vol-step]');
      if (appVolStep) {
        const [pidRaw, deltaRaw] = (appVolStep.getAttribute('data-cc-app-vol-step') || '').split(':');
        const pid = Number(pidRaw || '0');
        const delta = Number(deltaRaw || '0');
        if (pid && delta && this.systemSnap?.appAudioSessions) {
          const curr = this.systemSnap.appAudioSessions.find((s) => s.pid === pid)?.volume ?? 100;
          const next = Math.max(0, Math.min(100, curr + delta));
          sfx.nav();
          this.appVolHoldUntil.set(pid, Date.now() + 1800);
          this.systemSnap = {
            ...this.systemSnap,
            appAudioSessions: this.systemSnap.appAudioSessions.map((s) =>
              s.pid === pid ? { ...s, volume: next } : s
            )
          };
          this.render(this.lastSnapshot);
          const prev = this.appVolDebounce.get(pid);
          if (prev !== undefined) window.clearTimeout(prev);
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

      const appMute = target.closest('[data-cc-app-mute]');
      if (appMute) {
        const pid = Number(appMute.getAttribute('data-cc-app-mute') || '0');
        if (pid && this.systemSnap?.appAudioSessions) {
          const nextMuted = appMute.getAttribute('data-cc-app-muted') !== 'true';
          this.appMuteHoldUntil.set(pid, Date.now() + 1800);
          sfx.mute(nextMuted);
          this.systemSnap = {
            ...this.systemSnap,
            appAudioSessions: this.systemSnap.appAudioSessions.map((s) =>
              s.pid === pid ? { ...s, muted: nextMuted } : s
            )
          };
          this.render(this.lastSnapshot);
          void sysIpc.setAppSessionMute?.(pid, nextMuted);
        }
        return;
      }

      const mixStep = target.closest('[data-cc-mix-step]');
      if (mixStep) {
        const delta = Number(mixStep.getAttribute('data-cc-mix-step') || '0');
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

      const callBtn = target.closest('[data-cc-call-btn]');
      if (callBtn) {
        const frId = callBtn.getAttribute('data-cc-call-btn') || '';
        const fr = snap.friends.find((f) => f.id === frId);
        const ongoing = snap.ongoingDmCalls.find((c) => c.friendId === frId || c.dmId === frId);
        const dest = fr?.href || ongoing?.href || frId;
        const name = fr?.name || ongoing?.name || 'Friend';
        const isJoining = Boolean(fr?.activeCall || ongoing);
        sfx.joinVoice();
        this.bridge.callFriend(dest);
        this.pushToast(
          isJoining ? `Joining ${name}'s Call...` : `Calling ${name}...`,
          'Direct Voice',
          'green'
        );
        return;
      }

      const openDm = target.closest('[data-cc-open-dm]');
      if (openDm) {
        const frId = openDm.getAttribute('data-cc-open-dm') || '';
        const fr = snap.friends.find((f) => f.id === frId);
        sfx.select();
        this.bridge.openDm(fr?.href || frId);
        this.preDmChatFocusKey = this.lastFocusedKey;
        this.dmChatTargetId = frId;
        this.activeTab = 'friends';
        this.lastFocusedKey = 'dm-reply-osk';
        this.render(this.lastSnapshot);
        return;
      }

      const pingBtn = target.closest('[data-cc-ping-btn]');
      if (pingBtn) {
        const frId = pingBtn.getAttribute('data-cc-ping-btn') || '';
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openQuickModal(fr);
        return;
      }

      const frTabBtn = target.closest('[data-cc-friends-tab]');
      if (frTabBtn) {
        const next = frTabBtn.getAttribute('data-cc-friends-tab') || 'recent';
        this.friendsFilter = next;
        sfx.tab();
        if (next !== 'recent') {
          this.bridge.syncFriendsDirectory(next);
        }
        this.lastFocusedKey = `fr-tab-${next}`;
        this.render(this.lastSnapshot);
        return;
      }

      const dirCall = target.closest('[data-cc-dir-call]');
      if (dirCall) {
        const idOrName = dirCall.getAttribute('data-cc-dir-call') || '';
        const name = dirCall.getAttribute('data-cc-dir-name') || idOrName;
        sfx.joinVoice();
        const ok = this.bridge.callDirectoryFriend(idOrName);
        this.pushToast(
          ok ? `Calling ${name}...` : 'Direct Call',
          ok ? 'Direct Voice' : `Could not call ${name}`,
          ok ? 'green' : 'rose'
        );
        return;
      }

      const dirMsg = target.closest('[data-cc-dir-msg]');
      if (dirMsg) {
        const idOrName = dirMsg.getAttribute('data-cc-dir-msg') || '';
        const name = dirMsg.getAttribute('data-cc-dir-name') || idOrName;
        sfx.select();
        const ok = this.bridge.messageDirectoryFriend(idOrName);
        if (ok) {
          const matched = this.lastSnapshot.friends.find(
            (f) => f.id === idOrName || f.name.toLowerCase() === name.toLowerCase()
          );
          if (matched) {
            this.preDmChatFocusKey = this.lastFocusedKey;
            this.dmChatTargetId = matched.id;
            this.activeTab = 'friends';
            this.lastFocusedKey = 'dm-reply-osk';
            this.render(this.lastSnapshot);
          } else {
            this.pushToast(`Opening Chat with ${name}`, 'Direct Messages', 'blurple');
          }
        } else {
          this.pushToast('Open Chat', `Could not open chat with ${name}`, 'rose');
        }
        return;
      }

      const dirAccept = target.closest('[data-cc-dir-accept]');
      if (dirAccept) {
        const idOrName = dirAccept.getAttribute('data-cc-dir-accept') || '';
        const name = dirAccept.getAttribute('data-cc-dir-name') || idOrName;
        sfx.joinVoice();
        const ok = this.bridge.respondFriendRequest(idOrName, true);
        this.pushToast(
          ok ? 'Friend Request Accepted' : 'Friend Request',
          ok ? `${name} added to friends` : `Could not accept ${name}`,
          ok ? 'green' : 'rose'
        );
        if (ok) this.bridge.syncFriendsDirectory('pending');
        return;
      }

      const dirDecline = target.closest('[data-cc-dir-decline]');
      if (dirDecline) {
        const idOrName = dirDecline.getAttribute('data-cc-dir-decline') || '';
        const name = dirDecline.getAttribute('data-cc-dir-name') || idOrName;
        const isCancel = dirDecline.getAttribute('data-cc-dir-cancel') === 'true';
        sfx.leaveVoice();
        const ok = this.bridge.respondFriendRequest(idOrName, false);
        this.pushToast(
          isCancel ? 'Request Cancelled' : 'Request Declined',
          ok ? name : `Could not update ${name}`,
          'rose'
        );
        if (ok) this.bridge.syncFriendsDirectory('pending');
        return;
      }

      const membersBtn = target.closest('[data-cc-members-btn]');
      if (membersBtn) {
        const frId = membersBtn.getAttribute('data-cc-members-btn') || '';
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openGroupModal(fr);
        return;
      }

      // 6. Specific data attributes
      const tabBtn = target.closest('[data-cc-tab]');
      if (tabBtn) {
        const tab = tabBtn.getAttribute('data-cc-tab');
        if (tab) this.setTab(tab);
        return;
      }

      const chanBtn = target.closest('[data-cc-select-channel]');
      if (chanBtn) {
        const chId = chanBtn.getAttribute('data-cc-select-channel') || '';
        const guildId = chanBtn.getAttribute('data-cc-channel-guild') || undefined;
        sfx.select();
        this.bridge.selectTextChannel(chId, guildId);
        return;
      }

      const joinVc = target.closest('[data-cc-join-vc]');
      if (joinVc) {
        const vcId = joinVc.getAttribute('data-cc-join-vc') || '';
        const guildId = joinVc.getAttribute('data-cc-join-guild') || undefined;
        const alreadyJoined = joinVc.getAttribute('data-cc-vc-joined') === 'true';
        if (alreadyJoined) {
          this.bridge.disconnectVoice();
          this.pushToast('Left Voice Channel', 'Disconnected from voice', 'rose');
          return;
        }
        sfx.joinVoice();
        this.bridge.joinVoiceChannel(vcId, guildId);
        this.pushToast('Joining Voice Channel', '', 'green');
        return;
      }

      const srvBtn = target.closest('[data-cc-select-srv]');
      if (srvBtn) {
        const guildId = srvBtn.getAttribute('data-cc-select-srv') || '';
        this.selectedGuildId = guildId;
        sfx.select();
        this.bridge.selectServer(guildId);
        return;
      }

      const focusHwndBtn = target.closest('[data-cc-focus-hwnd]');
      if (focusHwndBtn) {
        const hwnd = Number(focusHwndBtn.getAttribute('data-cc-focus-hwnd') || '0');
        if (hwnd) {
          sfx.select();
          void ipc.focusAppWindow(hwnd).then(() => this.refreshSystemSnapshot());
        }
        return;
      }

      const closeHwndBtn = target.closest('[data-cc-close-hwnd]');
      if (closeHwndBtn) {
        const hwnd = Number(closeHwndBtn.getAttribute('data-cc-close-hwnd') || '0');
        const title = closeHwndBtn.getAttribute('data-cc-close-title') || 'Application';
        if (hwnd) {
          sfx.select();
          this.preModalFocusKey = this.lastFocusedKey;
          this.confirmModal = {
            title: `Close ${title}?`,
            subtitle: 'Choose Close Window to ask nicely, or Force Kill if a game is frozen.',
            confirmLabel: 'Close Window (✕)',
            altLabel: 'Force Kill',
            kind: 'close-app',
            hwnd
          };
          this.lastFocusedKey = 'confirm-primary';
          this.render(this.lastSnapshot);
        }
        return;
      }

      const audioBtn = target.closest('[data-cc-audio-id]');
      if (audioBtn) {
        const id = audioBtn.getAttribute('data-cc-audio-id') || '';
        const name = audioBtn.getAttribute('data-cc-audio-name') || 'Audio Device';
        if (id) {
          sfx.select();
          void ipc.setDefaultAudioDevice(id).then(() => {
            this.pushToast('Default Audio Switched', name, 'green');
            this.refreshSystemSnapshot();
          });
        }
        return;
      }

      const launcherBtn = target.closest('[data-cc-launcher-id]');
      if (launcherBtn) {
        const id = launcherBtn.getAttribute('data-cc-launcher-id') || '';
        const name = launcherBtn.getAttribute('data-cc-launcher-name') || 'Launcher';
        if (id) {
          sfx.select();
          void sysIpc.launchOrFocusLauncher?.(id)?.then((msg) => {
            this.pushToast(name, msg || 'Launched', msg ? 'green' : 'blurple');
            window.setTimeout(() => this.refreshSystemSnapshot(), 600);
          });
        }
        return;
      }

      const dispModeBtn = target.closest('[data-cc-disp-mode]');
      if (dispModeBtn) {
        const parts = (dispModeBtn.getAttribute('data-cc-disp-mode') || '').split(':');
        const width = Number(parts[0] || '0');
        const height = Number(parts[1] || '0');
        const refreshHz = Number(parts[2] || '60');
        if (width > 0 && height > 0 && refreshHz > 0) {
          const prevDisp = this.systemSnap?.display;
          if (
            prevDisp &&
            prevDisp.width === width &&
            prevDisp.height === height &&
            prevDisp.refreshHz === refreshHz
          ) {
            sfx.nav();
            this.pushToast('Display Mode Active', `${width}×${height} @ ${refreshHz} Hz`, 'green');
            return;
          }
          sfx.select();
          void sysIpc.setDisplayMode?.(width, height, refreshHz)?.then((res) => {
            if (res && typeof res === 'object' && !ipc.getLastError()) {
              const applied = res;
              const aw = applied.width || width;
              const ah = applied.height || height;
              const ahz = applied.refreshHz || refreshHz;
              if (this.systemSnap) {
                this.systemSnap = { ...this.systemSnap, display: applied };
              }
              if (prevDisp && prevDisp.width === aw && prevDisp.height === ah && prevDisp.refreshHz === ahz) {
                this.render(this.lastSnapshot);
                this.pushToast('Display Mode Active', `${aw}×${ah} @ ${ahz} Hz`, 'green');
              } else {
                this.openDisplayConfirmModal(aw, ah, ahz);
              }
            } else {
              this.pushToast(
                'Display Mode Unsupported',
                ipc.getLastError() || `${width}×${height} @ ${refreshHz} Hz failed`,
                'rose'
              );
            }
          });
        }
        return;
      }

      const btBtn = target.closest('[data-cc-bt-id]');
      if (btBtn) {
        const id = btBtn.getAttribute('data-cc-bt-id') || '';
        const connect = btBtn.getAttribute('data-cc-bt-connect') === 'true';
        const name = btBtn.getAttribute('data-cc-bt-name') || 'Bluetooth Device';
        if (id) {
          sfx.select();
          void ipc.toggleBluetoothDevice(id, connect).then((msg) => {
            this.pushToast(name, msg || (connect ? 'Connect requested' : 'Disconnected'), 'blurple');
            window.setTimeout(() => this.refreshSystemSnapshot(), 600);
          });
        }
        return;
      }

      const launchGameBtn = target.closest('[data-cc-launch-game]');
      if (launchGameBtn) {
        const launchUri = launchGameBtn.getAttribute('data-cc-launch-game') || '';
        const title = launchGameBtn.getAttribute('data-cc-game-title') || 'Game';
        if (launchUri) {
          sfx.select();
          void ipc.launchGame(launchUri).then((msg) => {
            if (msg !== null) {
              this.pushToast('Launching Game', msg || title, 'green');
            } else {
              this.pushToast('Launch Failed', ipc.getLastError() || `Could not launch ${title}`, 'rose');
            }
            window.setTimeout(() => {
              this.refreshSystemSnapshot();
              this.loadGameLibrary(false);
            }, 1200);
          });
        }
        return;
      }

      const wifiBtn = target.closest('[data-cc-wifi-ssid]');
      if (wifiBtn) {
        const ssid = wifiBtn.getAttribute('data-cc-wifi-ssid') || '';
        if (ssid) {
          sfx.select();
          void ipc.connectWifi(ssid).then((msg) => {
            if (msg === null && ipc.getLastError().includes('NEEDS_PASSWORD')) {
              this.osk.open(null, {
                targetLabel: `Wi-Fi Password for ${ssid}`,
                onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
                onClose: () => this.onFocusRestore?.(wifiBtn.getAttribute('data-cc-focus-key')),
                onSubmitText: (pw) => {
                  void ipc.connectWifi(ssid, pw).then((res) => {
                    if (res !== null) {
                      this.pushToast('Wi-Fi Connected', res || `Connected to ${ssid}`, 'green');
                    } else {
                      this.pushToast(
                        'Wi-Fi Error',
                        ipc.getLastError() || `Could not connect to ${ssid}`,
                        'rose'
                      );
                    }
                    window.setTimeout(() => this.refreshSystemSnapshot(), 1500);
                  });
                }
              });
              return;
            }
            if (msg !== null) {
              this.pushToast('Wi-Fi', msg || `Connecting to ${ssid}`, 'green');
            } else {
              this.pushToast('Wi-Fi Error', ipc.getLastError() || `Failed to connect to ${ssid}`, 'rose');
            }
            window.setTimeout(() => this.refreshSystemSnapshot(), 1500);
          });
        }
        return;
      }

      const powerBtn = target.closest('[data-cc-power]');
      if (powerBtn) {
        const action = (powerBtn.getAttribute('data-cc-power') || 'sleep');
        const label =
          action === 'sleep' ? 'Sleep PC' : action === 'restart' ? 'Restart PC' : 'Shut Down PC';
        sfx.select();
        this.preModalFocusKey = this.lastFocusedKey;
        this.confirmModal = {
          title: `Confirm ${label}?`,
          subtitle: 'Any unsaved game or app progress may be interrupted.',
          confirmLabel: `${label} (✕)`,
          kind: 'power',
          powerAction: action
        };
        this.lastFocusedKey = 'confirm-primary';
        this.render(this.lastSnapshot);
        return;
      }

      const spCmdBtn = target.closest('[data-cc-sp-cmd]');
      if (spCmdBtn) {
        const cmd = spCmdBtn.getAttribute('data-cc-sp-cmd') || '';
        if (cmd) {
          sfx.select();
          void ipc.spotifyControl(cmd);
        }
        return;
      }

      const spViewBtn = target.closest('[data-cc-sp-view]');
      if (spViewBtn) {
        const view = spViewBtn.getAttribute('data-cc-sp-view') || 'playlists';
        this.spotifyFilter = 'all';
        if (this.spotifySnap) {
          this.spotifySnap = { ...this.spotifySnap, activeView: view };
          this.render(this.lastSnapshot);
        }
        sfx.tab();
        void ipc.spotifyControl('set-view', view);
        return;
      }

      const spFilterBtn = target.closest('[data-cc-sp-filter]');
      if (spFilterBtn) {
        const f = (spFilterBtn.getAttribute('data-cc-sp-filter') || 'all');
        this.spotifyFilter = f;
        sfx.nav();
        this.render(this.lastSnapshot);
        return;
      }

      const spRecentBtn = target.closest('[data-cc-sp-recent]');
      if (spRecentBtn) {
        const query = spRecentBtn.getAttribute('data-cc-sp-recent') || '';
        if (query) {
          sfx.select();
          this.recordSpotifySearch(query);
          void ipc.spotifyControl('search', query);
          this.pushToast('Searching Spotify', query, 'green');
        }
        return;
      }

      const spSeekRow = target.closest('[data-cc-spotify-seek="true"]');
      if (spSeekRow) {
        const bar = spSeekRow.querySelector('.cc-sp-seek-bar');
        if (bar) {
          const r = bar.getBoundingClientRect();
          if (r.width > 8) {
            const pct = Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)));
            sfx.nav();
            if (this.spotifySnap) {
              this.spotifySnap = { ...this.spotifySnap, progressPct: pct };
              this.render(this.lastSnapshot);
            }
            void ipc.spotifyControl('seek', null, pct);
          }
        }
        return;
      }

      const spColBtn = target.closest('[data-cc-sp-collection]');
      if (spColBtn) {
        const href = spColBtn.getAttribute('data-cc-sp-collection') || '';
        if (href) {
          sfx.select();
          void ipc.spotifyControl('play-collection', href, 0);
        }
        return;
      }

      const spTrackBtn = target.closest('[data-cc-sp-track]');
      if (spTrackBtn) {
        const idx = Number(spTrackBtn.getAttribute('data-cc-sp-track'));
        if (Number.isFinite(idx)) {
          sfx.select();
          void ipc.spotifyControl('play-track', null, idx);
        }
        return;
      }

      // 7. Generic action dispatch
      const actionEl = target.closest('[data-cc-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-cc-action') || '';
        switch (action) {
          case 'tab-prev':
            this.switchTab(-1);
            return;
          case 'tab-next':
            this.switchTab(1);
            return;
          case 'toggle-sfx':
            sfx.enabled = !sfx.enabled;
            if (sfx.enabled) sfx.select();
            this.render(this.lastSnapshot);
            return;
          case 'classic-ui':
            sfx.tab();
            if (this.onRequestClassicUi) {
              this.onRequestClassicUi(true);
            } else {
              void ipc.toggleClassicUi(true);
            }
            return;
          case 'hide-overlay':
            sfx.select();
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode(snap.inVoice ? 'PIP_VOICE' : 'HIDDEN');
            }
            return;
          case 'close-app':
            this.openQuitModal();
            return;
          case 'toggle-maximize':
            sfx.nav();
            void ipc.toggleMaximize();
            return;
          case 'toggle-mute':
            sfx.mute(!snap.selfMuted);
            this.bridge.toggleSelfMute();
            return;
          case 'toggle-deafen':
            sfx.mute(!snap.selfDeafened);
            this.bridge.toggleSelfDeafen();
            return;
          case 'disconnect':
            sfx.leaveVoice();
            this.bridge.disconnectVoice();
            this.pushToast('Disconnected', 'Voice session ended', 'rose');
            return;
          case 'cancel-call':
            sfx.leaveVoice();
            if (!this.bridge.cancelOutgoingCall()) {
              this.bridge.disconnectVoice();
            }
            this.pushToast('Call Cancelled', snap.outgoingCallName || 'Outgoing call ended', 'rose');
            return;
          case 'open-group-picker-create':
            this.openGroupPicker('create');
            return;
          case 'open-group-picker-invite':
            this.openGroupPicker('invite');
            return;
          case 'gp-confirm': {
            const names = Array.from(this.groupPickerSelected);
            if (names.length === 0) {
              sfx.nav();
              this.pushToast('Select Friends', 'Choose at least one friend first', 'rose');
              return;
            }
            sfx.select();
            const mode = this.groupPickerMode;
            const b = this.bridge;
            const ok =
              mode === 'create'
                ? b.createGroupDm?.(names) !== false
                : b.inviteFriendsToActiveDm?.(names) !== false;
            this.pushToast(
              mode === 'create' ? 'Group DM' : 'Group Invite',
              ok
                ? `${mode === 'create' ? 'Created with' : 'Invited'} ${names.length} friend${names.length === 1 ? '' : 's'}`
                : 'Action could not complete in Discord',
              ok ? 'green' : 'rose'
            );
            this.closeGroupPicker();
            return;
          }
          case 'gp-cancel':
            sfx.nav();
            this.closeGroupPicker();
            return;
          case 'toggle-screen-share': {
            sfx.select();
            const ok = this.bridge.toggleScreenShare?.() !== false;
            this.pushToast(
              'Screen Share',
              snap.isScreenSharing ? 'Stopping screen share...' : ok ? 'Opening screen share...' : 'Join voice first',
              ok ? 'blurple' : 'rose'
            );
            return;
          }
          case 'open-soundboard':
            this.openSoundboardModal();
            return;
          case 'sb-refresh':
            sfx.select();
            this.bridge.openSoundboard?.();
            this.pushToast('Soundboard', 'Refreshing clips from Discord...', 'blurple');
            return;
          case 'sb-close':
            sfx.nav();
            this.closeSoundboardModal();
            return;
          case 'exit-theater':
            sfx.nav();
            this.bridge.stopWatchingStream?.();
            return;
          case 'msg-reply-osk': {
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
              onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
              onClose: () => this.onFocusRestore?.(restoreKey),
              onSubmitText: (text) => {
                const trimmed = text.trim();
                if (!trimmed) return;
                this.bridge.replyToMessage?.(msg.id, trimmed);
                this.pushToast(`Replied to ${msg.author}`, trimmed, 'green');
              }
            });
            return;
          }
          case 'msg-modal-close':
          case 'lightbox-close':
            sfx.nav();
            this.closeMessageModal();
            return;
          case 'mark-read':
            sfx.select();
            this.bridge.markChannelRead?.();
            this.pushToast('Marked as Read', 'Channel cleared', 'green');
            return;
          case 'friends-add':
            sfx.select();
            this.osk.open(null, {
              targetLabel: 'Enter Discord Username to Add Friend',
              onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
              onClose: () => this.onFocusRestore?.('fr-add-friend'),
              onSubmitText: (username) => {
                const u = username.trim();
                if (!u) return;
                const ok = this.bridge.sendFriendRequest(u);
                this.pushToast(
                  ok ? 'Friend Request Sent' : 'Friend Request',
                  ok ? `Sent friend request to ${u}` : `Could not send request to ${u}`,
                  ok ? 'green' : 'rose'
                );
                if (ok) {
                  this.bridge.syncFriendsDirectory('pending');
                }
              }
            });
            return;
          case 'friends-sync':
            sfx.select();
            if (this.friendsFilter === 'recent') {
              this.bridge.ensureDmsLoaded();
              this.bridge.syncFriendsDirectory('online');
            } else {
              this.bridge.syncFriendsDirectory(this.friendsFilter);
            }
            this.pushToast('Syncing Friends', 'Refreshing Discord friends directory...', 'blurple');
            return;
          case 'enter-pip':
            sfx.select();
            if (this.onRequestDismiss) {
              this.onRequestDismiss();
            } else {
              void ipc.setHudMode('PIP_VOICE');
            }
            return;
          case 'answer-call':
            sfx.joinVoice();
            this.bridge.answerIncomingCall();
            this.activeTab = 'hub';
            this.lastFocusedKey = null;
            this.pushToast('Answered Call', snap.incomingCall?.callerName || '', 'green');
            return;
          case 'decline-call':
            sfx.leaveVoice();
            this.bridge.declineIncomingCall();
            this.lastFocusedKey = null;
            this.pushToast('Call Declined', snap.incomingCall?.callerName || '', 'rose');
            return;
          case 'open-osk':
            sfx.select();
            this.openOskWithRestore(actionEl.getAttribute('data-cc-focus-key'));
            return;
          case 'toggle-krisp': {
            sfx.select();
            const ok = this.bridge.toggleNoiseSuppression();
            this.pushToast(
              'Krisp Noise Suppression',
              ok ? 'Toggled in Discord' : 'Open voice controls first',
              ok ? 'green' : 'rose'
            );
            return;
          }
          case 'cycle-status': {
            const order= ['online', 'idle', 'dnd', 'invisible'];
            const next = order[(order.indexOf(snap.selfStatus) + 1) % order.length];
            sfx.select();
            this.bridge.setSelfPresence(next);
            this.pushToast('Discord Status', next.toUpperCase(), 'blurple');
            return;
          }
          case 'close-dm-chat':
            sfx.nav();
            this.closeDmChat();
            return;
          case 'restore-tv-audio': {
            const prefName = this.getPreferredAudioOutputName();
            sfx.select();
            void sysIpc.restorePreferredAudio?.()?.then(() => {
              this.pushToast('Restored TV Audio', prefName, 'green');
              this.refreshSystemSnapshot();
            });
            return;
          }
          case 'refocus-game':
            sfx.select();
            void sysIpc.refocusActiveGame?.()?.then((msg) => {
              if (msg) {
                this.pushToast('Returning to Game', msg, 'green');
              }
              this.refreshSystemSnapshot();
            });
            return;
          case 'refresh-games':
            sfx.select();
            this.loadGameLibrary(true);
            this.pushToast('Scanning Game Library', 'Checking Steam & Epic games...', 'blurple');
            return;
          case 'toggle-air-mouse':
            sfx.select();
            void ipc.setAirMouseEnabled(true).then((enabled) => {
              if (enabled !== false) {
                this.pushToast(
                  'Air Mouse Active',
                  'R-Stick Move • ✕ Click • □ Right-Click • ○ Exit',
                  'blurple'
                );
              } else {
                this.pushToast('Air Mouse', ipc.getLastError() || 'Unavailable', 'rose');
              }
            });
            return;
          case 'force-kill-game': {
            const activeGame = this.getActiveGame();
            sfx.select();
            this.preModalFocusKey = this.lastFocusedKey;
            this.confirmModal = {
              title: 'Force Kill Frozen Game?',
              subtitle: activeGame
                ? `Immediately terminate ${activeGame.title}? Unsaved progress will be lost.`
                : 'Immediately terminate the active game process? Unsaved progress will be lost.',
              confirmLabel: '⚡ Force Kill (✕)',
              kind: 'force-kill-game'
            };
            this.lastFocusedKey = 'confirm-primary';
            this.render(this.lastSnapshot);
            return;
          }
          case 'sys-refresh':
            sfx.select();
            this.refreshSystemSnapshot();
            this.pushToast('Refreshed System', 'Apps, Audio, Bluetooth & Wi-Fi', 'blurple');
            return;
          case 'sys-playnite':
            sfx.select();
            void ipc.launchOrFocusPlaynite().then((msg) => {
              if (msg) {
                this.pushToast('Playnite', msg, 'green');
              } else {
                this.pushToast('Playnite', 'Check %LOCALAPPDATA%\\Playnite installation', 'rose');
              }
            });
            return;
          case 'sys-bt-radio': {
            const next = actionEl.getAttribute('data-cc-bt-next') === 'true';
            sfx.select();
            void ipc.setBluetoothEnabled(next).then(() => {
              this.pushToast('Bluetooth Radio', next ? 'Turned On' : 'Turned Off', 'blurple');
              window.setTimeout(() => this.refreshSystemSnapshot(), 600);
            });
            return;
          }
          case 'sys-bt-disc-pad':
            sfx.select();
            void ipc.disconnectController().then((count) => {
              this.pushToast(
                'Controller Bluetooth',
                count && count > 0 ? `Disconnected ${count} controller(s)` : 'No active BT controller found',
                count && count > 0 ? 'rose' : 'blurple'
              );
              window.setTimeout(() => this.refreshSystemSnapshot(), 500);
            });
            return;
          case 'sys-wifi-toggle': {
            const next = actionEl.getAttribute('data-cc-wifi-next') === 'true';
            sfx.select();
            void ipc.setWifiEnabled(next).then(() => {
              this.pushToast('Wi-Fi Adapter', next ? 'Turned On' : 'Turned Off', 'blurple');
              window.setTimeout(() => this.refreshSystemSnapshot(), 800);
            });
            return;
          }
          case 'sys-disp-hdr': {
            const next = actionEl.getAttribute('data-cc-hdr-next') === 'true';
            sfx.select();
            void sysIpc.setDisplayHdr?.(next)?.then(() => {
              this.pushToast('HDR Display', next ? 'Enabled' : 'Disabled', next ? 'green' : 'blurple');
              window.setTimeout(() => this.refreshSystemSnapshot(), 500);
            });
            return;
          }
          case 'set-toggle-autostart': {
            const next = actionEl.getAttribute('data-cc-autostart-next') === 'true';
            sfx.select();
            void ipc.setAutostartEnabled(next).then((enabled) => {
              if (this.systemSnap && typeof enabled === 'boolean') {
                this.systemSnap = { ...this.systemSnap, autostartEnabled: enabled };
                this.render(this.lastSnapshot);
              }
              this.pushToast(
                'Windows Boot Startup',
                enabled ? 'Enabled (Task Scheduler)' : 'Disabled',
                enabled ? 'green' : 'rose'
              );
              this.refreshSystemSnapshot();
            });
            return;
          }
          case 'opacity-down':
            sfx.nav();
            this.setBgOpacity(this.bgOpacity - 0.1);
            return;
          case 'opacity-up':
            sfx.nav();
            this.setBgOpacity(this.bgOpacity + 0.1);
            return;
          case 'set-trim-ram':
            sfx.select();
            void ipc.trimRamNow().then((mb) => {
              if (typeof mb === 'number') {
                this.pushToast('Memory Trimmed', `Current working set: ${mb} MB`, 'green');
              }
              this.refreshSystemSnapshot();
            });
            return;
          case 'set-toggle-ramsaver':
            this.ramSaver = !this.ramSaver;
            safeStorageSet('couchcord.ram_saver.v1', String(this.ramSaver));
            sfx.select();
            void ipc.setRamSettings(this.ramSaver, this.ecoSuspendMinutes);
            this.pushToast('Auto RAM Saver', this.ramSaver ? 'Enabled' : 'Disabled', 'blurple');
            this.render(this.lastSnapshot);
            return;
          case 'set-cycle-ecosuspend': {
            const cycle = [0, 2, 3, 5];
            const nextIdx = (cycle.indexOf(this.ecoSuspendMinutes) + 1) % cycle.length;
            this.ecoSuspendMinutes = cycle[nextIdx];
            safeStorageSet('couchcord.eco_minutes.v1', String(this.ecoSuspendMinutes));
            sfx.select();
            void ipc.setRamSettings(this.ramSaver, this.ecoSuspendMinutes);
            this.pushToast(
              'Idle Eco-Suspend',
              this.ecoSuspendMinutes === 0 ? 'Disabled' : `Sleep renderer after ${this.ecoSuspendMinutes} min`,
              'blurple'
            );
            this.render(this.lastSnapshot);
            return;
          }
          case 'set-resync-ds4':
            sfx.select();
            void ipc.resyncDs4windows().then((ok) => {
              this.pushToast(
                'DS4Windows Sync',
                ok ? 'CouchCord profile and Auto Profiles synced' : 'DS4Windows folder not found',
                ok ? 'green' : 'rose'
              );
              this.refreshSystemSnapshot();
            });
            return;
          case 'set-toggle-auto-osk':
            this.autoOsk = !this.autoOsk;
            sfx.select();
            void ipc.setAutoOskEnabled(this.autoOsk);
            this.pushToast('Auto Controller Keyboard', this.autoOsk ? 'Enabled' : 'Disabled', 'blurple');
            this.render(this.lastSnapshot);
            return;
          case 'set-audio-hijack-guard':
            this.audioHijackGuard = !this.audioHijackGuard;
            sfx.select();
            if (this.systemSnap) {
              this.systemSnap = { ...this.systemSnap, audioHijackGuard: this.audioHijackGuard };
            }
            void sysIpc.setAudioHijackGuard?.(this.audioHijackGuard);
            this.pushToast(
              'Controller Audio Hijack Guard',
              this.audioHijackGuard ? 'Enabled' : 'Disabled',
              this.audioHijackGuard ? 'green' : 'blurple'
            );
            this.render(this.lastSnapshot);
            return;
          case 'set-toggle-pip-perf':
            this.pipPerfOverlay = !this.pipPerfOverlay;
            sfx.select();
            void ipc.setPipPerfOverlay(this.pipPerfOverlay);
            this.emitAudioPrefsSync();
            this.pushToast(
              'Voice PiP Perf Strip',
              this.pipPerfOverlay ? 'Enabled' : 'Disabled',
              this.pipPerfOverlay ? 'green' : 'blurple'
            );
            this.render(this.lastSnapshot);
            return;
          case 'set-toggle-voice-ducking':
            this.voiceDucking = !this.voiceDucking;
            sfx.select();
            void ipc.setVoiceDuckingEnabled(this.voiceDucking);
            this.emitAudioPrefsSync();
            this.pushToast(
              'Smart Voice Auto-Ducking',
              this.voiceDucking ? 'Enabled (-28%)' : 'Disabled',
              this.voiceDucking ? 'green' : 'blurple'
            );
            this.render(this.lastSnapshot);
            return;
          case 'open-guide':
            this.openGuideModal();
            return;
          case 'open-discord-settings':
            sfx.tab();
            this.bridge.openDiscordSettings();
            if (this.onRequestClassicUi) {
              this.onRequestClassicUi(true);
            } else {
              void ipc.toggleClassicUi(true);
            }
            return;
          case 'sp-launch':
            sfx.select();
            this.pushToast('Spotify Player', 'Starting lazy Spotify player...', 'green');
            void ipc.spotifyLaunch().then((sp) => {
              if (sp) {
                this.setSpotifySnapshot(sp);
              } else {
                const err = ipc.getLastError();
                this.pushToast('Spotify Launch Failed', err || 'Could not start Spotify WebView', 'rose');
              }
              this.refreshSystemSnapshot();
            });
            return;
          case 'sp-unload':
            sfx.nav();
            void ipc.spotifyUnload().then(() => {
              this.setSpotifySnapshot({
                active: false,
                authenticated: false,
                needsLogin: false,
                classicUi: false,
                isPlaying: false,
                shuffle: false,
                repeatMode: 'off',
                volume: 100,
                trackTitle: '',
                artistName: '',
                albumName: '',
                coverUrl: null,
                elapsedText: '0:00',
                durationText: '0:00',
                progressPct: 0,
                collections: [],
                tracks: [],
                activeView: 'playlists',
                searchQuery: ''
              });
              this.pushToast('Spotify Unloaded', 'Reclaimed Spotify WebView RAM', 'blurple');
              this.refreshSystemSnapshot();
            });
            return;
          case 'sp-open-classic':
            sfx.tab();
            void ipc.spotifySetClassic(true).then((sp) => {
              if (sp) {
                this.setSpotifySnapshot(sp);
              } else {
                const err = ipc.getLastError();
                this.pushToast('Spotify Window Error', err || 'Could not open Spotify window', 'rose');
              }
            });
            return;
          case 'sp-vol-down':
            sfx.nav();
            this.adjustSpotifyVolume(-10);
            return;
          case 'sp-vol-up':
            sfx.nav();
            this.adjustSpotifyVolume(10);
            return;
          case 'sp-view-prev':
            this.switchMusicView(-1);
            return;
          case 'sp-view-next':
            this.switchMusicView(1);
            return;
          case 'sp-search-osk':
            sfx.select();
            this.osk.open(null, {
              targetLabel: 'Search Spotify Songs, Artists, Playlists',
              onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
              onClose: () => this.onFocusRestore?.('sp-search-osk'),
              onSubmitText: (query) => {
                this.recordSpotifySearch(query);
                void ipc.spotifyControl('search', query);
                this.pushToast('Searching Spotify', query, 'green');
              }
            });
            return;
          case 'set-sp-toast':
            this.spotifyNowPlayingToast = !this.spotifyNowPlayingToast;
            sfx.select();
            void ipc.setSpotifySettings(this.spotifyNowPlayingToast, this.spotifyAutoUnloadMinutes);
            this.pushToast(
              'Top-Right Song Toast',
              this.spotifyNowPlayingToast ? 'Enabled' : 'Disabled',
              'blurple'
            );
            this.render(this.lastSnapshot);
            return;
          case 'set-sp-autounload': {
            const cycle = [0, 5, 10, 20];
            const idx = cycle.indexOf(this.spotifyAutoUnloadMinutes);
            this.spotifyAutoUnloadMinutes = cycle[(idx + 1) % cycle.length];
            sfx.select();
            void ipc.setSpotifySettings(this.spotifyNowPlayingToast, this.spotifyAutoUnloadMinutes);
            this.render(this.lastSnapshot);
            return;
          }
          default:
            break;
        }
      }

      // 8. Outermost row/card fallbacks
      const msgRow = target.closest('[data-cc-msg-row]');
      if (msgRow) {
        const msgId = msgRow.getAttribute('data-cc-msg-id') || '';
        const msg = snap.messages.find((m) => m.id === msgId) || null;
        if (msg) {
          this.openMessageModal(msg);
        } else {
          sfx.select();
          this.openOskWithRestore(msgRow.getAttribute('data-cc-focus-key'));
        }
        return;
      }

      const friendCard = target.closest('[data-cc-call-friend]');
      if (friendCard) {
        const frId = friendCard.getAttribute('data-cc-call-friend') || '';
        const fr = snap.friends.find((f) => f.id === frId);
        if (fr) this.openDmModal(fr);
      }
    }
  }

  // =========================================================================
  // 9. Gamepad Spatial Navigation Engine (60Hz + 160ms D-pad Repeat)
  // =========================================================================
  const DPAD_REPEAT_MS = 160;
  const STICK_DEADZONE = 0.55;

  class GamepadEngine {
    bridge;
    hud;
    classic;
    osk;
    getState;
    onRequestClassicUi;
    onRequestDismiss;
    focusedEl= null;
    rafId= null;
    active = false;
    started = false;
    prevPressed= [];
    prevStickCombo = false;
    prevAirMouseChord = false;
    dirHoldStart= { up: 0, down: 0, left: 0, right: 0 };
    dirLastRepeat= { up: 0, down: 0, left: 0, right: 0 };
    connected = false;
    gamepadName = '';
    lastArrowRepeatAt = 0;
    heldKeys = new Set();
    kbStickComboTriggered = false;
    lastTriggerAt = 0;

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
      window.addEventListener('gamepadconnected', this.onGamepadConnected);
      window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
      window.addEventListener('keydown', this.onKeyDown, true);
      window.addEventListener('keyup', this.onKeyUp, true);
      window.addEventListener('blur', this.onWindowBlur);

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
      this.dirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
      this.dirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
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
      window.removeEventListener('gamepadconnected', this.onGamepadConnected);
      window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected);
      window.removeEventListener('keydown', this.onKeyDown, true);
      window.removeEventListener('keyup', this.onKeyUp, true);
      window.removeEventListener('blur', this.onWindowBlur);
    }

    onGamepadConnected = (e) => {
      this.connected = true;
      this.gamepadName = e.gamepad.id.split('(')[0].trim() || 'Controller';
      const status= { connected: true, name: this.gamepadName };
      this.hud.setGamepadStatus(status);
      this.hud.pushToast('Controller Connected', this.gamepadName, 'green');
    };

    onGamepadDisconnected = () => {
      this.connected = false;
      this.gamepadName = '';
      this.hud.setGamepadStatus({ connected: false, name: '' });
    };

    onWindowBlur = () => {
      this.heldKeys.clear();
      this.kbStickComboTriggered = false;
    };

    onKeyUp = (e) => {
      if (!this.active && this.heldKeys.size === 0) return;
      this.heldKeys.delete(e.key);
      if (
        !(
          (this.heldKeys.has('F1') && this.heldKeys.has('F2')) ||
          (this.heldKeys.has('F21') && this.heldKeys.has('F22'))
        )
      ) {
        this.kbStickComboTriggered = false;
      }
    };

    onKeyDown = (e) => {
      if (!this.active) return;
      const state = this.getState();
      if (state.mode !== 'HUD_ACTIVE' && state.mode !== 'OSK_ONLY') return;

      this.heldKeys.add(e.key);

      const consume = () => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };

      const kbStickCombo =
        (this.heldKeys.has('F1') && this.heldKeys.has('F2')) ||
        (this.heldKeys.has('F21') && this.heldKeys.has('F22'));
      if (kbStickCombo) {
        consume();
        if (!this.kbStickComboTriggered) {
          this.kbStickComboTriggered = true;
          sfx.select();
          this.onRequestDismiss();
        }
        return;
      }

      if (e.key === 'F1' || e.key === 'F2' || e.key === 'F21' || e.key === 'F22') {
        consume();
        return;
      }

      if (e.key === 'Tab') {
        consume();
        this.handleOptions();
        return;
      }

      if (e.key === 'F9' || e.key === 'F19') {
        consume();
        sfx.select();
        this.onRequestDismiss();
        return;
      }

      if (e.key === 'F10' || e.key === 'F20') {
        consume();
        this.handleOptions();
        return;
      }

      if (e.key === 'F3' || e.key === 'F13') {
        consume();
        this.handleBumper(-1);
        return;
      }

      if (e.key === 'F4' || e.key === 'F14') {
        consume();
        this.handleBumper(1);
        return;
      }

      if (e.key === 'F5' || e.key === 'F15') {
        consume();
        this.handleSquare();
        return;
      }

      if (e.key === 'F6' || e.key === 'F16') {
        consume();
        this.handleTriangle();
        return;
      }

      if (e.key === 'F7' || e.key === 'F17' || e.code === 'F7') {
        consume();
        this.handleTrigger(-1);
        return;
      }

      if (e.key === 'F8' || e.key === 'F18' || e.code === 'F8') {
        consume();
        this.handleTrigger(1);
        return;
      }

      const target = e.target;
      const isNativeInput =
        state.classicUi &&
        !this.osk.isOpen() &&
        target instanceof Element &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.getAttribute('role') === 'textbox');

      if (isNativeInput) return;

      if (e.key === 'PageUp') {
        consume();
        this.scrollActiveView(-120);
        return;
      }

      if (e.key === 'PageDown') {
        consume();
        this.scrollActiveView(120);
        return;
      }

      if (
        e.repeat &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const now = performance.now();
        if (now - this.lastArrowRepeatAt < 110) {
          consume();
          return;
        }
        this.lastArrowRepeatAt = now;
      }

      switch (e.key) {
        case 'ArrowUp':
          consume();
          this.moveFocus('up');
          break;
        case 'ArrowDown':
          consume();
          this.moveFocus('down');
          break;
        case 'ArrowLeft':
          consume();
          this.moveFocus('left');
          break;
        case 'ArrowRight':
          consume();
          this.moveFocus('right');
          break;
        case 'Enter':
        case ' ':
          consume();
          this.handleCross();
          break;
        case 'Escape':
          consume();
          this.handleCircle();
          break;
        case 'q':
        case 'Q':
          consume();
          this.handleBumper(-1);
          break;
        case 'e':
        case 'E':
          consume();
          this.handleBumper(1);
          break;
        case 'm':
        case 'M':
          if (!this.osk.isOpen()) {
            consume();
            this.handleSquare();
          }
          break;
        case 'y':
        case 'Y':
          if (!this.osk.isOpen()) {
            consume();
            this.handleTriangle();
          }
          break;
        default:
          // Block stray character presses in Console Mode so Discord cannot auto-focus its hidden chat box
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

      if (!this.connected) {
        this.connected = true;
        this.gamepadName = gp.id.split('(')[0].trim() || 'Controller';
        this.hud.setGamepadStatus({ connected: true, name: this.gamepadName });
      }

      const state = this.getState();
      const pressed = gp.buttons.map((b, idx) =>
        b.pressed || b.value > (idx === 6 || idx === 7 ? 0.35 : 0.5)
      );
      const justPressed = (idx) => Boolean(pressed[idx] && !this.prevPressed[idx]);

      // Only drive HUD/OSK navigation when overlay is active and capturing input
      if (state.mode === 'HUD_ACTIVE' || state.mode === 'OSK_ONLY') {
        if (!state.classicUi) {
          const appMount = document.getElementById('app-mount');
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
            'Air Mouse Active',
            'R-Stick Move • ✕ Click • □ Right-Click • ○ Exit',
            'blurple'
          );
        } else if (
          (stickCombo && !this.prevStickCombo) ||
          (justPressed(8) && !(pressed[4] && pressed[5]))
        ) {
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
        } else if (justPressed(4)) {
          this.handleBumper(-1);
        } else if (justPressed(5)) {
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
        this.processDirection('up', Boolean(pressed[12] || axY < -STICK_DEADZONE), now);
        this.processDirection('down', Boolean(pressed[13] || axY > STICK_DEADZONE), now);
        this.processDirection('left', Boolean(pressed[14] || axX < -STICK_DEADZONE), now);
        this.processDirection('right', Boolean(pressed[15] || axX > STICK_DEADZONE), now);

        // Right stick Y smooth scrolling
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
        this.focusedEl.classList.remove('cc-focused');
      }
      this.focusedEl = el;
      if (!el) {
        this.hud.setLastFocusedKey(null);
        return;
      }

      el.classList.add('cc-focused');
      this.hud.setLastFocusedKey(el.getAttribute('data-cc-focus-key'));
      if (shouldScroll) {
        el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });

        const pad = 14;
        const innerScroller = el.closest('[data-cc-scroll-key]');
        if (
          innerScroller &&
          !innerScroller.classList.contains('cc-main') &&
          innerScroller.scrollHeight > innerScroller.clientHeight + 2
        ) {
          const er = el.getBoundingClientRect();
          const sr = innerScroller.getBoundingClientRect();
          if (er.top < sr.top + pad) {
            innerScroller.scrollTop = Math.max(0, innerScroller.scrollTop - (sr.top + pad - er.top));
          } else if (er.bottom > sr.bottom - pad) {
            innerScroller.scrollTop += er.bottom - (sr.bottom - pad);
          }
        }

        const mainScroller = el.closest('.cc-main');
        if (mainScroller && mainScroller.scrollHeight > mainScroller.clientHeight + 2) {
          const er = el.getBoundingClientRect();
          const mr = mainScroller.getBoundingClientRect();
          if (er.top < mr.top + pad) {
            mainScroller.scrollTop = Math.max(0, mainScroller.scrollTop - (mr.top + pad - er.top));
          } else if (er.bottom > mr.bottom - pad) {
            mainScroller.scrollTop += er.bottom - (mr.bottom - pad);
          }
        }
      }
    }

    restoreFocusByKey(key) {
      const list = this.getFocusables();
      if (list.length === 0) return;

      if (key) {
        const matched = list.find((el) => el.getAttribute('data-cc-focus-key') === key);
        if (matched) {
          this.applyFocus(matched, false);
          return;
        }
      }

      if (!this.focusedEl || !document.body.contains(this.focusedEl) || !list.includes(this.focusedEl)) {
        const firstMain = list.find((el) => Boolean(el.closest('.cc-main'))) || list[0];
        this.applyFocus(firstMain, false);
      }
    }

    hasSameRowSiblingInDirection(
      pool,
      current,
      dir) {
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
        return onSameRow && (dir === 'left' ? dx < -4 : dx > 4);
      });
    }

    moveFocus(dir) {
      // Per-user D-pad volume slider shortcut when focused on a voice participant row
      if (
        (dir === 'left' || dir === 'right') &&
        this.focusedEl &&
        !this.osk.isOpen() &&
        !this.getState().classicUi
      ) {
        const volUser = this.focusedEl.getAttribute('data-cc-volume-user');
        if (volUser) {
          const current = Number(this.focusedEl.getAttribute('data-cc-volume-val') || '100');
          const delta = dir === 'right' ? 10 : -10;
          sfx.nav();
          this.bridge.setUserVolume(volUser, current + delta);
          return;
        }
        const ownVolKind = this.focusedEl.getAttribute('data-cc-own-vol');
        if (ownVolKind === 'input' || ownVolKind === 'output') {
          const current = Number(this.focusedEl.getAttribute('data-cc-own-vol-val') || '100');
          const delta = dir === 'right' ? 10 : -10;
          sfx.nav();
          this.bridge.setDiscordOwnVolume(ownVolKind, current + delta);
          return;
        }
        const sysVolKind = this.focusedEl.getAttribute('data-cc-sys-vol');
        if (sysVolKind === 'output' || sysVolKind === 'input') {
          const stepBtn = this.focusedEl.querySelector(
            dir === 'right'
              ? `[data-cc-sys-vol-step="${sysVolKind}:5"]`
              : `[data-cc-sys-vol-step="${sysVolKind}:-5"]`
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        const appVolPid = this.focusedEl.getAttribute('data-cc-app-vol');
        if (appVolPid) {
          const stepBtn = this.focusedEl.querySelector(
            dir === 'right'
              ? `[data-cc-app-vol-step="${appVolPid}:5"]`
              : `[data-cc-app-vol-step="${appVolPid}:-5"]`
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.hasAttribute('data-cc-game-chat-mix')) {
          const stepBtn = this.focusedEl.querySelector(
            dir === 'right' ? '[data-cc-mix-step="10"]' : '[data-cc-mix-step="-10"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute('data-cc-setting-slider') === 'bg-opacity') {
          const stepBtn = this.focusedEl.querySelector(
            dir === 'right' ? '[data-cc-action="opacity-up"]' : '[data-cc-action="opacity-down"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute('data-cc-spotify-vol') === 'true') {
          const stepBtn = this.focusedEl.querySelector(
            dir === 'right' ? '[data-cc-action="sp-vol-up"]' : '[data-cc-action="sp-vol-down"]'
          );
          if (stepBtn) {
            sfx.nav();
            stepBtn.click();
            return;
          }
        }
        if (this.focusedEl.getAttribute('data-cc-spotify-seek') === 'true') {
          sfx.nav();
          this.hud.seekSpotifyDelta(dir === 'right' ? 8 : -8);
          return;
        }
      }

      const candidates = this.getFocusables();
      if (candidates.length === 0) return;

      if (!this.focusedEl || !candidates.includes(this.focusedEl)) {
        sfx.nav();
        const firstMain = candidates.find((el) => Boolean(el.closest('.cc-main'))) || candidates[0];
        this.applyFocus(firstMain);
        return;
      }

      // Never get stuck in the top header: pressing Down from any header control jumps into .cc-main
      if (dir === 'down' && this.focusedEl.closest('.cc-header')) {
        const mainFirst = candidates.find((el) => Boolean(el.closest('.cc-main')));
        if (mainFirst) {
          sfx.nav();
          this.applyFocus(mainFirst);
          return;
        }
      }

      // Direct column transitions for Voice Hub, DM Chat & Servers so jumping panes is 1 press
      if (dir === 'right' && this.focusedEl.closest('.cc-col-left')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-col-left')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
          const target =
            candidates.find((el) => Boolean(el.closest('.cc-col-right'))) ||
            candidates.find((el) => Boolean(el.closest('.cc-friends-rail-section')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'left' && this.focusedEl.closest('.cc-col-right')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-col-right')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
          const target = candidates.find((el) => Boolean(el.closest('.cc-col-left')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'right' && this.focusedEl.closest('.cc-dm-sidebar')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-dm-sidebar')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
          const target =
            candidates.find((el) => el.getAttribute('data-cc-focus-key') === 'dm-reply-osk') ||
            candidates.find((el) => Boolean(el.closest('.cc-dm-chat-panel')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'left' && this.focusedEl.closest('.cc-dm-chat-panel')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-dm-chat-panel')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
          const target =
            candidates.find((el) => el.classList.contains('is-selected') && Boolean(el.closest('.cc-dm-sidebar'))) ||
            candidates.find((el) => Boolean(el.closest('.cc-dm-sidebar')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'right' && this.focusedEl.closest('.cc-music-left')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-music-left')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
          const target =
            candidates.find((el) => Boolean(el.closest('.cc-music-right')) && el.hasAttribute('data-cc-sp-track')) ||
            candidates.find((el) => Boolean(el.closest('.cc-music-right')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'left' && this.focusedEl.closest('.cc-music-right')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-music-right')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
          const target =
            candidates.find((el) => el.getAttribute('data-cc-focus-key') === 'sp-play') ||
            candidates.find((el) => Boolean(el.closest('.cc-music-left')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'right' && this.focusedEl.closest('.cc-servers-list')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-servers-list')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
          const target =
            candidates.find((el) => Boolean(el.closest('.cc-server-inspector')) && el.classList.contains('cc-vc-card')) ||
            candidates.find((el) => el.getAttribute('data-cc-focus-key') === 'srv-reply-osk') ||
            candidates.find((el) => Boolean(el.closest('.cc-server-inspector')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }
      if (dir === 'left' && this.focusedEl.closest('.cc-server-inspector')) {
        const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-server-inspector')));
        if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
          const target =
            candidates.find((el) => el.classList.contains('is-selected') && Boolean(el.closest('.cc-servers-list'))) ||
            candidates.find((el) => Boolean(el.closest('.cc-servers-list')));
          if (target) {
            sfx.nav();
            this.applyFocus(target);
            return;
          }
        }
      }

      // Keep Left/Right strictly within the same zone (.cc-header vs .cc-main),
      // and keep Up/Down (plus same-row Left/Right when a row has multiple items like channel pills)
      // inside the active split column.
      const inHeader = Boolean(this.focusedEl.closest('.cc-header'));
      const inMain = Boolean(this.focusedEl.closest('.cc-main'));
      const splitCol = this.focusedEl.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right');

      let pool = candidates;
      if (inHeader) {
        pool = candidates.filter((el) => Boolean(el.closest('.cc-header')));
      } else if ((dir === 'left' || dir === 'right') && splitCol) {
        const sameCol = candidates.filter(
          (el) => el.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right') === splitCol
        );
        if (this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, dir)) {
          pool = sameCol;
        } else if (
          (dir === 'right' && splitCol.matches('.cc-dm-chat-panel, .cc-server-inspector, .cc-music-right')) ||
          (dir === 'left' && splitCol.matches('.cc-dm-sidebar, .cc-servers-list, .cc-music-left'))
        ) {
          return;
        } else {
          pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
        }
      } else if ((dir === 'left' || dir === 'right') && inMain) {
        pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
      } else if ((dir === 'up' || dir === 'down') && splitCol) {
        const sameCol = candidates.filter(
          (el) => el.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right') === splitCol
        );
        if (sameCol.length > 0 && !(dir === 'up' && sameCol[0] === this.focusedEl)) {
          pool = sameCol;
        } else {
          pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
        }
      } else if (inMain) {
        pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
      }

      let best = null;
      const isConsoleHud = !this.getState().classicUi && !this.osk.isOpen();
      const rawInnerScroller = isConsoleHud
        ? this.focusedEl.closest('[data-cc-scroll-key]')
        : null;
      const innerScroller =
        rawInnerScroller && !rawInnerScroller.classList.contains('cc-main')
          ? rawInnerScroller
          : null;

      if ((dir === 'up' || dir === 'down') && innerScroller) {
        best = this.findBestDirectionalCandidate(
          pool.filter((el) => innerScroller.contains(el)),
          this.focusedEl,
          dir
        );
        if (!best) {
          const outerPool = pool.filter(
            (el) => !innerScroller.contains(el) && this.isVisibleInOwnScroller(el, null)
          );
          best =
            this.findBestDirectionalCandidate(outerPool, this.focusedEl, dir) ??
            this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
        }
      } else if (isConsoleHud) {
        const visiblePool = pool.filter((el) => this.isVisibleInOwnScroller(el, innerScroller));
        best =
          this.findBestDirectionalCandidate(visiblePool, this.focusedEl, dir) ??
          this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
      } else {
        best = this.findBestDirectionalCandidate(pool, this.focusedEl, dir);
      }

      if (best) {
        sfx.nav();
        this.applyFocus(best);
      } else if (dir === 'up') {
        const mainScroller = this.focusedEl.closest('.cc-main');
        if (mainScroller && mainScroller.scrollTop > 4) {
          mainScroller.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (inMain) {
          // Top of content: allow D-pad Up into header tabs (active tab preferred)
          const headerTarget =
            candidates.find((el) => Boolean(el.closest('.cc-header')) && el.classList.contains('is-active')) ||
            candidates.find((el) => Boolean(el.closest('.cc-header')) && el.classList.contains('cc-tab')) ||
            candidates.find((el) => Boolean(el.closest('.cc-header')));
          if (headerTarget) {
            sfx.nav();
            this.applyFocus(headerTarget);
          }
        }
      }
    }

    isVisibleInOwnScroller(el, activeScroller) {
      const scroller = el.closest('[data-cc-scroll-key]');
      if (!scroller || scroller === activeScroller || scroller.classList.contains('cc-main')) {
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
        if (dir === 'up') {
          if (dy >= -4) continue;
          const xGap = Math.max(0, currentRect.left - r.right, r.left - currentRect.right);
          primary = -dy;
          ortho = xGap * 0.65 + Math.abs(dx) * 0.05;
        } else if (dir === 'down') {
          if (dy <= 4) continue;
          const xGap = Math.max(0, currentRect.left - r.right, r.left - currentRect.right);
          primary = dy;
          ortho = xGap * 0.65 + Math.abs(dx) * 0.05;
        } else if (dir === 'left') {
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

      if (
        !this.osk.isOpen() &&
        this.focusedEl.getAttribute('role') === 'textbox'
      ) {
        sfx.select();
        this.osk.open(this.focusedEl, {
          onFocusReset: (key) => this.restoreFocusByKey(key ?? 'osk-start'),
          onClose: () => this.restoreFocusByKey(null)
        });
        return;
      }

      const volUser = this.focusedEl.getAttribute('data-cc-volume-user');
      if (volUser && !this.getState().classicUi) {
        const muted = this.bridge.toggleUserLocalMute(volUser);
        sfx.mute(muted);
        return;
      }

      const ownVolKind = this.focusedEl.getAttribute('data-cc-own-vol');
      if (ownVolKind === 'input' && !this.getState().classicUi) {
        sfx.mute(!this.bridge.snapshot.selfMuted);
        this.bridge.toggleSelfMute();
        return;
      }
      if (ownVolKind === 'output' && !this.getState().classicUi) {
        sfx.mute(!this.bridge.snapshot.selfDeafened);
        this.bridge.toggleSelfDeafen();
        return;
      }

      const sysVolKind = this.focusedEl.getAttribute('data-cc-sys-vol');
      if ((sysVolKind === 'output' || sysVolKind === 'input') && !this.getState().classicUi) {
        const muteBtn = this.focusedEl.querySelector('[data-cc-sys-mute]');
        if (muteBtn) {
          muteBtn.click();
          return;
        }
      }

      const appVolPid = this.focusedEl.getAttribute('data-cc-app-vol');
      if (appVolPid && !this.getState().classicUi) {
        const muteBtn = this.focusedEl.querySelector('[data-cc-app-mute]');
        if (muteBtn) {
          muteBtn.click();
          return;
        }
      }

      sfx.select();
      this.focusedEl.click();
      window.setTimeout(() => {
        if (this.osk.isOpen()) {
          this.restoreFocusByKey(this.focusedEl?.getAttribute('data-cc-focus-key') ?? null);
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
      if (this.hud.isConfirmModalOpen()) {
        sfx.nav();
        this.hud.closeConfirmModal();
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
      if (this.focusedEl?.closest('.cc-incoming-banner') && this.bridge.snapshot.incomingCall) {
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
          new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })
        );
        return;
      }

      // In Console Mode, Circle backs up to Voice Hub (or top element) rather than hiding Discord
      sfx.nav();
      this.hud.setTab('hub');
    }

    handleSquare() {
      if (this.osk.isOpen()) {
        this.osk.backspace();
        return;
      }

      if (!this.getState().classicUi && this.focusedEl) {
        const closeHwnd = this.focusedEl.getAttribute('data-cc-square-close-hwnd');
        if (closeHwnd) {
          const closeChip = this.focusedEl.querySelector('[data-cc-close-hwnd]');
          if (closeChip) {
            closeChip.click();
            return;
          }
        }
        const friendId = this.focusedEl.getAttribute('data-cc-call-friend');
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
      if (this.hud.getActiveTab() === 'music' && this.hud.isSpotifyActive()) {
        this.hud.switchMusicView(dir);
        return;
      }
      if (this.hud.isSpotifyActive()) {
        this.hud.quickSpotifyTrigger(dir);
      }
    }

    handleBumper(dir) {
      if (this.osk.isOpen()) {
        this.moveFocus(dir === -1 ? 'left' : 'right');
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
      const chatPanelFeed = this.focusedEl
        ?.closest('.cc-dm-chat-panel, .cc-server-inspector')
        ?.querySelector('.cc-chat-feed');
      const scroller =
        this.focusedEl?.closest('.cc-chat-feed, .cc-sp-collections, .cc-sp-tracks, .cc-sp-lyrics') ||
        chatPanelFeed ||
        this.focusedEl?.closest('.cc-main, [class*="scroller_"]') ||
        document.querySelector('.cc-chat-feed.is-tall') ||
        document.querySelector('.cc-main');
      if (scroller) {
        scroller.scrollBy({ top: deltaY });
      }
    }
  }

  // =========================================================================
  // 10. Bootstrap
  // =========================================================================
  function bootstrap() {
    if (document.getElementById('couchcord-root')) return;

    const savedOpacity = Number(safeStorageGet('couchcord.bg_opacity.v1') || '0.58');
    if (Number.isFinite(savedOpacity)) {
      const clampedOpacity = Math.max(0.15, Math.min(0.95, savedOpacity));
      document.documentElement.style.setProperty('--cc-bg-opacity', clampedOpacity.toFixed(2));
    }

    let currentState= {
      mode: 'HUD_ACTIVE',
      inVoice: false,
      classicUi: false,
      isMaximized: true
    };
    let wasHudShown = false;
    let wasClassicShown = false;
    let lastPaintGen = -1;
    let isDismissing = false;
    let isHiddenRendered = false;
    let enterTimer= null;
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

      const isHiddenMode = currentState.mode === 'HIDDEN';
      bridge.setOverlayMode(currentState.mode === 'OSK_ONLY' ? 'HIDDEN' : currentState.mode);
      gamepad.setActive(currentState.mode === 'HUD_ACTIVE' || currentState.mode === 'OSK_ONLY');
      document.documentElement.classList.toggle('cc-hidden-mode', isHiddenMode);

      if (isHiddenMode && isHiddenRendered) {
        return;
      }

      const snap = bridge.snapshot;
      const isAuthRoute =
        window.location.pathname.startsWith('/login') ||
        window.location.pathname.startsWith('/register');

      const isOskOnly = currentState.mode === 'OSK_ONLY';
      if (snap.authenticated || isAuthRoute || isOskOnly) {
        document.documentElement.classList.remove('cc-booting');
      }

      const effectiveInVoice = snap.inVoice || currentState.inVoice;
      const effectiveSnap = { ...snap, inVoice: effectiveInVoice };

      // If user hasn't signed into Discord yet, reveal native Discord login page (never during PiP/Hidden/Console)
      const hideNative =
        isOskOnly ||
        currentState.mode === 'PIP_VOICE' ||
        (isHiddenMode && !currentState.classicUi && !isAuthRoute) ||
        (!currentState.classicUi && !isAuthRoute && (snap.authenticated || wasHudShown));

      document.documentElement.classList.toggle('cc-hide-discord', hideNative);
      document.documentElement.classList.toggle('cc-pip-window', currentState.mode === 'PIP_VOICE');
      document.documentElement.classList.toggle('cc-osk-only', isOskOnly);
      document.documentElement.classList.toggle(
        'cc-maximized',
        currentState.mode === 'HUD_ACTIVE' && Boolean(currentState.isMaximized)
      );

      const appMount = document.getElementById('app-mount');
      if (appMount) {
        appMount.inert = hideNative;
        if (hideNative && document.activeElement instanceof HTMLElement && appMount.contains(document.activeElement)) {
          document.activeElement.blur();
        }
      }

      const showHud =
        currentState.mode === 'HUD_ACTIVE' && !currentState.classicUi && (snap.authenticated || (!isAuthRoute && wasHudShown));
      const showPip = currentState.mode === 'PIP_VOICE' && effectiveInVoice;
      const showClassic =
        currentState.mode === 'HUD_ACTIVE' && currentState.classicUi;

      if (!showHud) {
        if (enterTimer !== null) {
          window.clearTimeout(enterTimer);
          enterTimer = null;
        }
        const hudRoot = document.getElementById('couchcord-root');
        hudRoot?.classList.remove('is-entering', 'is-leaving');
      }

      hud.setVisible(showHud, effectiveSnap);
      pip.render(showPip, effectiveSnap);
      classic.setActive(showClassic, effectiveSnap);

      if (isOskOnly) {
        if (!osk.isOpen() || !osk.isStandalone()) {
          osk.openStandalone({
            onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? 'osk-start'),
            onClose: () => {
              if (currentState.mode === 'OSK_ONLY') {
                requestDismiss();
              }
            }
          });
        } else {
          const currentFocusKey =
            document.querySelector('.cc-osk .cc-focused')?.getAttribute('data-cc-focus-key') ??
            'osk-start';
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
      const targetMode = effectiveSnap.inVoice ? 'PIP_VOICE' : 'HIDDEN';
      const hudRoot = document.getElementById('couchcord-root');
      const shouldAnimateLeave =
        !currentState.classicUi &&
        currentState.mode === 'HUD_ACTIVE' &&
        Boolean(hudRoot) &&
        !hudRoot?.classList.contains('hidden');

      const finishDismiss = () => {
        currentState = { ...currentState, mode: targetMode };
        isHiddenRendered = false;
        hud.setVisible(false, effectiveSnap, true);
        pip.render(false, effectiveSnap);
        classic.setActive(false, effectiveSnap);
        if (targetMode === 'HIDDEN') {
          document.documentElement.classList.add('cc-hidden-mode');
          document.documentElement.classList.remove(
            'cc-pip-window',
            'cc-osk-only',
            'cc-maximized'
          );
          if (!currentState.classicUi) {
            document.documentElement.classList.add('cc-hide-discord');
          } else {
            document.documentElement.classList.remove('cc-hide-discord');
          }
          const appMount = document.getElementById('app-mount');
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
        hudRoot.classList.remove('is-entering');
        hudRoot.classList.add('is-leaving');
        window.setTimeout(() => {
          hudRoot.classList.remove('is-leaving');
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
      if (
        typeof next.paintGeneration === 'number' &&
        next.paintGeneration !== lastPaintGen &&
        next.mode !== 'HIDDEN'
      ) {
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

    window.__COUCHCORD_HUD_EVENT__ = (ev) => {
      if (ev?.kind === 'toast' && ev.title) {
        const tone = ev.tone === 'green' || ev.tone === 'rose' ? ev.tone : 'blurple';
        hud.pushToast(ev.title, ev.subtitle || '', tone);
      }
    };

    window.__COUCHCORD_OPEN_OSK__ = () => {
      if (osk.isOpen()) {
        osk.close();
        return;
      }
      const prevKey = document.querySelector('.cc-focused')?.getAttribute('data-cc-focus-key') ?? null;
      osk.open(bridge.findActiveTextbox(), {
        onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? 'osk-start'),
        onClose: () => gamepad.restoreFocusByKey(prevKey)
      });
    };

    window.__COUCHCORD_TOGGLE_MUTE__ = () => {
      const nextMuted = !bridge.snapshot.selfMuted;
      const toggled = bridge.toggleSelfMute();
      if (toggled) {
        sfx.mute(nextMuted);
        hud.pushToast(nextMuted ? 'Microphone Muted' : 'Microphone Unmuted', 'Shortcut Ctrl+Alt+Shift+M', nextMuted ? 'rose' : 'green');
      }
    };

    // Prevent Discord's hidden native UI/textbox from trapping focus while Console Mode or OSK_ONLY is active
    document.addEventListener(
      'focusin',
      (e) => {
        if (currentState.classicUi || (currentState.mode !== 'HUD_ACTIVE' && currentState.mode !== 'OSK_ONLY')) return;
        const appMount = document.getElementById('app-mount');
        if (appMount && e.target instanceof HTMLElement && appMount.contains(e.target)) {
          e.target.blur();
        }
      },
      true
    );

    // Open OSK only on explicit user click inside a textbox in Classic Mode (not programmatic focusin on server switch)
    document.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted || !currentState.classicUi || currentState.mode !== 'HUD_ACTIVE') return;
        const target = (e.target)?.closest?.('[role="textbox"]');
        if (!target) return;
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const hasPad = Boolean(pads[0] || pads[1] || pads[2] || pads[3]);
        if (hasPad && !osk.isOpen()) {
          osk.open(target, {
            onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? 'osk-start'),
            onClose: () => gamepad.restoreFocusByKey(null)
          });
        }
      },
      true
    );

    bridge.subscribe((snap) => {
      if (voiceDuckingEnabled) {
        const shouldDuck = Boolean(
          (snap.inVoice && snap.participants.some((p) => !p.isSelf && p.isSpeaking)) ||
            snap.incomingCall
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

    window.addEventListener('couchcord:audio-prefs', (e) => {
      const detail = e.detail;
      if (!detail) return;
      if (typeof detail.pipPerfOverlay === 'boolean') {
        pip.setPerfOverlayEnabled(detail.pipPerfOverlay);
      }
      if (typeof detail.voiceDucking === 'boolean') {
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

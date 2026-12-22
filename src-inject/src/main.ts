import { sfx } from './audio';
import { ClassicUiController } from './classic';
import { DiscordDomBridge } from './dom_bridge';
import { GamepadEngine } from './gamepad';
import { CouchCordHud } from './hud';
import { ipc } from './ipc';
import { ControllerOsk } from './osk';
import { CompactVoicePip } from './pip';
import type { CouchCordState } from './types';
import { initWebRuntime } from './web_runtime';

function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function bootstrap(): void {
  if (document.getElementById('couchcord-root')) return;
  initWebRuntime();

  const savedOpacity = Number(safeStorageGet('couchcord.bg_opacity.v1') || '0.58');
  if (Number.isFinite(savedOpacity)) {
    const clampedOpacity = Math.max(0.15, Math.min(0.95, savedOpacity));
    document.documentElement.style.setProperty('--cc-bg-opacity', clampedOpacity.toFixed(2));
  }
  const savedSafeZone = Number(safeStorageGet('couchcord.safe_zone.v1') || '0');
  if (Number.isFinite(savedSafeZone)) {
    const clampedSafe = Math.max(0, Math.min(6, savedSafeZone));
    document.documentElement.style.setProperty('--cc-safe-inset', `${clampedSafe.toFixed(1)}%`);
  }
  const savedUiScale = Number(safeStorageGet('couchcord.ui_scale.v1') || '100');
  if (Number.isFinite(savedUiScale)) {
    const clampedScale = Math.max(90, Math.min(135, savedUiScale));
    document.documentElement.style.setProperty('--cc-ui-scale', (clampedScale / 100).toFixed(2));
  }

  let currentState: CouchCordState = {
    mode: 'HUD_ACTIVE',
    inVoice: false,
    classicUi: false,
    isMaximized: true
  };
  let wasHudShown = false;
  let wasClassicShown = false;
  let authAutoClassicDone = false;
  let authAutoClassicActive = false;
  let lastSyncedSelfMuted: boolean | null = null;
  let lastPaintGen = -1;
  let isDismissing = false;
  let isHiddenRendered = false;
  let enterTimer: number | null = null;
  let voiceDuckingEnabled = false;
  let isDuckingActive = false;
  let unduckTimer: number | null = null;
  let spotifyNeedsLogin = false;

  const bridge = new DiscordDomBridge();
  const osk = new ControllerOsk(bridge);
  const hud = new CouchCordHud(bridge, osk);
  const pip = new CompactVoicePip();
  const classic = new ClassicUiController(bridge, osk);

  const renderAll = () => {
    if (isDismissing) return;

    const isHiddenMode = currentState.mode === 'HIDDEN';
    bridge.setOverlayMode(currentState.mode === 'OSK_ONLY' ? 'HIDDEN' : currentState.mode);
    gamepad.setActive(
      currentState.mode === 'HUD_ACTIVE' ||
        currentState.mode === 'OSK_ONLY' ||
        currentState.mode === 'OVERLAY_ONLY'
    );
    document.documentElement.classList.toggle('cc-hidden-mode', isHiddenMode);

    if (isHiddenMode && isHiddenRendered) {
      return;
    }

    const snap = bridge.snapshot;
    const isAuthRoute =
      window.location.pathname.startsWith('/login') ||
      window.location.pathname.startsWith('/register');

    const isOskOnly = currentState.mode === 'OSK_ONLY';
    const isOverlayOnly = currentState.mode === 'OVERLAY_ONLY';
    if (snap.authenticated || isAuthRoute || isOskOnly || isOverlayOnly) {
      document.documentElement.classList.remove('cc-booting', 'cc-boot-slow', 'cc-boot-offline');
    }

    const effectiveInVoice = snap.inVoice || currentState.inVoice;
    const effectiveSnap = { ...snap, inVoice: effectiveInVoice };

    if (
      isAuthRoute &&
      !snap.authenticated &&
      !currentState.classicUi &&
      currentState.mode === 'HUD_ACTIVE' &&
      !authAutoClassicDone
    ) {
      authAutoClassicDone = true;
      authAutoClassicActive = true;
      currentState = { ...currentState, classicUi: true };
      void ipc.toggleClassicUi(true);
    } else if (snap.authenticated && authAutoClassicActive) {
      authAutoClassicActive = false;
      authAutoClassicDone = false;
      if (currentState.classicUi) {
        currentState = { ...currentState, classicUi: false };
        void ipc.toggleClassicUi(false);
      }
    }

    // If user hasn't signed into Discord yet, reveal native Discord login page (never during PiP/Hidden/Console)
    const hideNative =
      isOskOnly ||
      isOverlayOnly ||
      currentState.mode === 'PIP_VOICE' ||
      (isHiddenMode && !currentState.classicUi && !isAuthRoute) ||
      (!currentState.classicUi && !isAuthRoute && (snap.authenticated || wasHudShown));

    document.documentElement.classList.toggle('cc-hide-discord', hideNative);
    document.documentElement.classList.toggle('cc-pip-window', currentState.mode === 'PIP_VOICE');
    document.documentElement.classList.toggle('cc-osk-only', isOskOnly);
    document.documentElement.classList.toggle('cc-overlay-only', isOverlayOnly);
    if (isOskOnly) {
      document.documentElement.classList.add('cc-osk-only', 'cc-hide-discord');
      document.documentElement.classList.remove('cc-classic-mode', 'cc-overlay-only');
    } else if (isOverlayOnly) {
      document.documentElement.classList.add('cc-overlay-only', 'cc-hide-discord');
      document.documentElement.classList.remove('cc-classic-mode', 'cc-osk-only');
    }
    document.documentElement.classList.toggle(
      'cc-maximized',
      currentState.mode === 'HUD_ACTIVE' && Boolean(currentState.isMaximized)
    );

    const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
    if (appMount) {
      appMount.inert = isOskOnly || isOverlayOnly || hideNative;
      if ((isOskOnly || isOverlayOnly || hideNative) && document.activeElement instanceof HTMLElement && appMount.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }

    const showHud =
      (currentState.mode === 'HUD_ACTIVE' || isOverlayOnly) &&
      !currentState.classicUi &&
      (snap.authenticated || isOverlayOnly || (!isAuthRoute && wasHudShown));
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
          document.querySelector<HTMLElement>('.cc-osk .cc-focused')?.getAttribute('data-cc-focus-key') ??
          'osk-start';
        gamepad.restoreFocusByKey(currentFocusKey);
      }
      if (!spotifyNeedsLogin) {
        window.focus();
      }
    } else if (osk.isOpen() && osk.isStandalone()) {
      osk.close();
    }

    if (showClassic && !wasClassicShown) {
      if (!spotifyNeedsLogin) {
        window.focus();
      }
      window.setTimeout(() => gamepad.restoreFocusByKey(null), 120);
      window.setTimeout(() => gamepad.restoreFocusByKey(null), 450);
    }
    wasClassicShown = showClassic;

    if (showHud && !wasHudShown && !spotifyNeedsLogin) {
      window.focus();
    }
    wasHudShown = showHud;
    isHiddenRendered = isHiddenMode;
    if (snap.authenticated && lastSyncedSelfMuted !== Boolean(snap.selfMuted)) {
      lastSyncedSelfMuted = Boolean(snap.selfMuted);
      void ipc.setDiscordMuteState(lastSyncedSelfMuted);
    }
  };

  const requestClassicUi = (enabled: boolean) => {
    const onAuthRoute =
      window.location.pathname.startsWith('/login') ||
      window.location.pathname.startsWith('/register');
    if (!enabled && !bridge.snapshot.authenticated && onAuthRoute) return;
    if (!enabled && !bridge.snapshot.authenticated) {
      authAutoClassicActive = false;
      authAutoClassicDone = false;
    }
    if (enabled && !bridge.snapshot.authenticated) {
      authAutoClassicActive = true;
      authAutoClassicDone = true;
    }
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
          'cc-overlay-only',
          'cc-maximized'
        );
        if (!currentState.classicUi) {
          document.documentElement.classList.add('cc-hide-discord');
        } else {
          document.documentElement.classList.remove('cc-hide-discord');
        }
        const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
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
    onDismiss: requestDismiss,
    onClassicHint: (text) => classic.setHint(text)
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

  window.__COUCHCORD_SYNC__ = (next: CouchCordState) => {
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
    spotifyNeedsLogin = Boolean(sp?.active && sp?.needsLogin);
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
    if (ev?.kind === 'toast' && ev.title) {
      const tone = ev.tone === 'green' || ev.tone === 'rose' ? ev.tone : 'blurple';
      hud.pushToast(ev.title, ev.subtitle || '', tone);
    }
  };

  window.__COUCHCORD_OPEN_OVERLAY__ = (kind: string, standalone = false) => {
    hud.openStandaloneOverlay(kind as 'radial' | 'drawer' | 'capture', Boolean(standalone));
  };

  window.__COUCHCORD_TOGGLE_STANDALONE_OVERLAY__ = (kind: string) => {
    hud.toggleStandaloneOverlay(kind as 'radial' | 'drawer' | 'capture');
  };

  window.__COUCHCORD_OPEN_OSK__ = () => {
    if (osk.isOpen()) {
      osk.close();
      return;
    }
    const prevKey = document.querySelector<HTMLElement>('.cc-focused')?.getAttribute('data-cc-focus-key') ?? null;
    osk.open(bridge.findActiveTextbox(), {
      onFocusReset: (key) => gamepad.restoreFocusByKey(key ?? 'osk-start'),
      onClose: () => gamepad.restoreFocusByKey(prevKey)
    });
  };

  window.__COUCHCORD_TOGGLE_CLASSIC__ = () => {
    const next = !currentState.classicUi;
    requestClassicUi(next);
    hud.pushToast(
      next ? 'Desktop View' : 'Console Mode',
      next ? 'Discord native layout' : 'CouchCord HUD restored',
      'blurple'
    );
  };

  window.__COUCHCORD_TOGGLE_MUTE__ = () => {
    const nextMuted = !bridge.snapshot.selfMuted;
    const toggled = bridge.toggleSelfMute();
    if (toggled) {
      sfx.mute(nextMuted);
      hud.pushToast(nextMuted ? 'Microphone Muted' : 'Microphone Unmuted', 'Shortcut Ctrl+Alt+Shift+M', nextMuted ? 'rose' : 'green');
    }
  };

  window.__COUCHCORD_TOGGLE_DEAFEN__ = () => {
    const nextDeafened = !bridge.snapshot.selfDeafened;
    const toggled = bridge.toggleSelfDeafen();
    if (toggled) {
      sfx.mute(nextDeafened);
      hud.pushToast(nextDeafened ? 'Audio Deafened' : 'Audio Undeafened', 'Controller Action', nextDeafened ? 'rose' : 'green');
    }
  };

  // Prevent Discord's hidden native UI/textbox from trapping focus while Console Mode or OSK_ONLY is active
  document.addEventListener(
    'focusin',
    (e) => {
      if (
        currentState.classicUi ||
        (currentState.mode !== 'HUD_ACTIVE' &&
          currentState.mode !== 'OSK_ONLY' &&
          currentState.mode !== 'OVERLAY_ONLY')
      ) return;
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
      const target = (e.target as HTMLElement | null)?.closest?.('[role="textbox"]') as HTMLElement | null;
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
    const detail = (e as CustomEvent<{ pipPerfOverlay?: boolean; voiceDucking?: boolean }>).detail;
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

  window.setTimeout(() => {
    if (document.documentElement.classList.contains('cc-booting')) {
      document.documentElement.classList.add('cc-boot-slow');
    }
  }, 8000);
  if (document.documentElement.classList.contains('cc-booting') && navigator.onLine === false) {
    document.documentElement.classList.add('cc-boot-offline');
  }
  window.addEventListener('offline', () => {
    if (document.documentElement.classList.contains('cc-booting')) {
      document.documentElement.classList.add('cc-boot-offline');
    }
  });
  window.addEventListener('online', () => {
    document.documentElement.classList.remove('cc-boot-offline');
  });

  void ipc.getAppSettings().then((appSettings) => {
    if (appSettings) {
      hud.applyPersistedSettings(appSettings);
      pip.setPerfOverlayEnabled(Boolean(appSettings.pipPerfOverlay));
      voiceDuckingEnabled = Boolean(appSettings.voiceDucking);
    }
  });

  void ipc.spotifyGetState().then((sp) => {
    if (sp) {
      spotifyNeedsLogin = Boolean(sp.active && sp.needsLogin);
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

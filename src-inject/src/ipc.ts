import type {
  AppSettings,
  ControllerBatteryInfo,
  ControllerStudioStore,
  CouchCordState,
  DirectoryListing,
  DisplaySummary,
  DriverStatus,
  Ds4ImportResult,
  Ds4XmlScanItem,
  GameLibraryEntry,
  GyroConfig,
  HudMode,
  NativeControllerState,
  PipTelemetryPayload,
  SpotifySnapshot,
  SystemSnapshot,
  UninstallPlanSummary
} from './types';

interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
    __TAURI__?: { core?: TauriInternals };
    __COUCHCORD_SYNC__?: (snapshot: CouchCordState) => void;
    __COUCHCORD_OPEN_OSK__?: () => void;
    __COUCHCORD_TOGGLE_MUTE__?: () => void;
    __COUCHCORD_SPOTIFY_SYNC__?: (snapshot: SpotifySnapshot) => void;
    __COUCHCORD_BATTERY_SYNC__?: (controllers: ControllerBatteryInfo[]) => void;
    __COUCHCORD_PIP_TELEMETRY__?: (perf: PipTelemetryPayload) => void;
    __COUCHCORD_NATIVE_PAD__?: (pad: NativeControllerState) => void;
    __COUCHCORD_HUD_EVENT__?: (event: {
      kind?: string;
      type?: string;
      title?: string;
      subtitle?: string;
      tone?: string;
      [key: string]: unknown;
    }) => void;
  }
}

let lastIpcError = '';

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  lastIpcError = '';
  const invoker =
    window.__TAURI_INTERNALS__?.invoke || window.__TAURI__?.core?.invoke;
  if (!invoker) {
    lastIpcError = 'Tauri IPC bridge is unavailable';
    return null;
  }
  try {
    return await invoker<T>(cmd, args);
  } catch (err) {
    lastIpcError = String(err instanceof Error ? err.message : err);
    console.warn(`[CouchCord] IPC "${cmd}" failed:`, err);
    return null;
  }
}

export const ipc = {
  getLastError(): string {
    return lastIpcError;
  },
  setVoiceState(inVoice: boolean): Promise<CouchCordState | null> {
    return invokeTauri<CouchCordState>('set_voice_state', { inVoice });
  },

  overlayPaintReady(generation: number): Promise<void> {
    return invokeTauri<void>('overlay_paint_ready', { generation }).then(() => undefined);
  },

  setHudMode(mode: HudMode): Promise<CouchCordState | null> {
    return invokeTauri<CouchCordState>('set_hud_mode', { mode });
  },

  toggleClassicUi(enabled: boolean): Promise<CouchCordState | null> {
    return invokeTauri<CouchCordState>('toggle_classic_ui', { enabled });
  },

  toggleMaximize(): Promise<CouchCordState | null> {
    return invokeTauri<CouchCordState>('toggle_hud_maximize');
  },

  quitApp(): Promise<void> {
    return invokeTauri<void>('quit_app').then(() => undefined);
  },

  getState(): Promise<CouchCordState | null> {
    return invokeTauri<CouchCordState>('get_couchcord_state');
  },

  getSystemSnapshot(): Promise<SystemSnapshot | null> {
    return invokeTauri<SystemSnapshot>('get_system_snapshot');
  },

  focusAppWindow(hwnd: number): Promise<string | null> {
    return invokeTauri<string>('focus_app_window', { hwnd });
  },

  closeAppWindow(hwnd: number, force = false): Promise<string | null> {
    return invokeTauri<string>('close_app_window', { hwnd, force });
  },

  launchOrFocusPlaynite(): Promise<string | null> {
    return invokeTauri<string>('launch_or_focus_playnite');
  },

  launchOrFocusLauncher(id: string): Promise<string | null> {
    return invokeTauri<string>('launch_or_focus_launcher', { id });
  },

  refocusActiveGame(): Promise<string | null> {
    return invokeTauri<string>('refocus_active_game');
  },

  setDefaultAudioDevice(id: string): Promise<void> {
    return invokeTauri<void>('set_default_audio_device', { id }).then(() => undefined);
  },
  setPreferredAudioDevice(isInput: boolean, id: string | null): Promise<void> {
    return invokeTauri<void>('set_preferred_audio_device', { isInput, id }).then(() => undefined);
  },
  restorePreferredAudio(): Promise<string | null> {
    return invokeTauri<string | null>('restore_preferred_audio');
  },
  setAudioHijackGuard(enabled: boolean): Promise<void> {
    return invokeTauri<void>('set_audio_hijack_guard', { enabled }).then(() => undefined);
  },
  setDisplayHdr(enabled: boolean): Promise<DisplaySummary | null> {
    return invokeTauri<DisplaySummary>('set_display_hdr', { enabled });
  },
  setDisplayMode(width: number, height: number, refreshHz: number): Promise<DisplaySummary | null> {
    return invokeTauri<DisplaySummary>('set_display_mode', { width, height, refreshHz });
  },
  confirmDisplayMode(): Promise<void> {
    return invokeTauri<void>('confirm_display_mode').then(() => undefined);
  },
  completeOnboarding(): Promise<void> {
    return invokeTauri<void>('complete_onboarding').then(() => undefined);
  },
  setEndpointVolume(kind: 'output' | 'input', volume: number): Promise<void> {
    return invokeTauri<void>('set_endpoint_volume', {
      isInput: kind === 'input',
      percent: volume
    }).then(() => undefined);
  },
  setEndpointMute(kind: 'output' | 'input', muted: boolean): Promise<void> {
    return invokeTauri<void>('set_endpoint_mute', {
      isInput: kind === 'input',
      muted
    }).then(() => undefined);
  },

  setBluetoothEnabled(enabled: boolean): Promise<void> {
    return invokeTauri<void>('set_bluetooth_enabled', { enabled }).then(() => undefined);
  },

  toggleBluetoothDevice(id: string, connect: boolean): Promise<string | null> {
    return invokeTauri<string>('toggle_bluetooth_device', { id, connect });
  },

  disconnectController(): Promise<number | null> {
    return invokeTauri<number>('disconnect_controller');
  },

  setWifiEnabled(enabled: boolean): Promise<void> {
    return invokeTauri<void>('set_wifi_enabled', { enabled }).then(() => undefined);
  },

  connectWifi(ssid: string, password?: string | null): Promise<string | null> {
    return invokeTauri<string>('connect_wifi', { ssid, password: password ?? null });
  },

  systemPowerAction(action: 'sleep' | 'restart' | 'shutdown'): Promise<string | null> {
    return invokeTauri<string>('system_power_action', { action });
  },

  setAutostartEnabled(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_autostart_enabled', { enabled });
  },

  resyncDs4windows(): Promise<boolean | null> {
    return invokeTauri<boolean>('resync_ds4windows');
  },

  setRamSettings(ramSaver: boolean, ecoSuspendMinutes: number): Promise<void> {
    return invokeTauri<void>('set_ram_settings', { ramSaver, ecoSuspendMinutes }).then(
      () => undefined
    );
  },

  trimRamNow(): Promise<number | null> {
    return invokeTauri<number>('trim_ram_now');
  },

  getAppSettings(): Promise<AppSettings | null> {
    return invokeTauri<AppSettings>('get_app_settings');
  },

  setDisableUpdatePrompts(disabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_disable_update_prompts', { disabled });
  },

  setBgOpacity(bgOpacity: number): Promise<void> {
    return invokeTauri<void>('set_bg_opacity', { bgOpacity }).then(() => undefined);
  },

  sendExternalText(text: string, pressEnter: boolean): Promise<void> {
    return invokeTauri<void>('send_external_text', { text, pressEnter }).then(() => undefined);
  },

  setAutoOskEnabled(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_auto_osk_enabled', { enabled });
  },

  spotifyLaunch(): Promise<SpotifySnapshot | null> {
    return invokeTauri<SpotifySnapshot>('spotify_launch');
  },

  spotifyUnload(): Promise<void> {
    return invokeTauri<void>('spotify_unload').then(() => undefined);
  },

  spotifyControl(action: string, value?: string | null, num?: number | null): Promise<void> {
    return invokeTauri<void>('spotify_control', {
      action,
      value: value ?? null,
      num: typeof num === 'number' ? num : null
    }).then(() => undefined);
  },

  spotifyGetState(): Promise<SpotifySnapshot | null> {
    return invokeTauri<SpotifySnapshot>('spotify_get_state');
  },

  spotifyOpenLogin(): Promise<SpotifySnapshot | null> {
    return invokeTauri<SpotifySnapshot>('spotify_open_login');
  },

  spotifySetClassic(enabled: boolean): Promise<SpotifySnapshot | null> {
    return invokeTauri<SpotifySnapshot>('spotify_set_classic', { enabled });
  },

  setSpotifySettings(nowPlayingToast: boolean, autoUnloadMinutes: number): Promise<void> {
    return invokeTauri<void>('set_spotify_settings', {
      nowPlayingToast,
      autoUnloadMinutes
    }).then(() => undefined);
  },

  setAppSessionVolume(pid: number, percent: number): Promise<number | null> {
    return invokeTauri<number>('set_app_session_volume', { pid, percent });
  },

  setAppSessionMute(pid: number, muted: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_app_session_mute', { pid, muted });
  },

  setGameChatBalance(balance: number): Promise<void> {
    return invokeTauri<void>('set_game_chat_balance', { balance }).then(() => undefined);
  },

  setPipPerfOverlay(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_pip_perf_overlay', { enabled });
  },

  setVoiceDuckingEnabled(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_voice_ducking_enabled', { enabled });
  },

  setVoiceDuckingActive(active: boolean): Promise<void> {
    return invokeTauri<void>('set_voice_ducking_active', { active }).then(() => undefined);
  },

  getGameLibrary(forceRefresh = false): Promise<GameLibraryEntry[] | null> {
    return invokeTauri<GameLibraryEntry[]>('get_game_library', { forceRefresh });
  },

  getGameCovers(ids: string[]): Promise<Record<string, string> | null> {
    return invokeTauri<Record<string, string>>('get_game_covers', { ids });
  },

  launchGame(launchUri: string): Promise<string | null> {
    return invokeTauri<string>('launch_game', { launchUri });
  },

  browseGameDirectory(path?: string | null): Promise<DirectoryListing | null> {
    return invokeTauri<DirectoryListing>('browse_game_directory', { path: path ?? null });
  },

  addCustomGame(title: string | null, exePath: string): Promise<GameLibraryEntry | null> {
    return invokeTauri<GameLibraryEntry>('add_custom_game', {
      title: title && title.trim() ? title.trim() : null,
      exePath
    });
  },

  removeCustomGame(id: string): Promise<void> {
    return invokeTauri<void>('remove_custom_game', { id }).then(() => undefined);
  },

  refreshGameCover(id: string): Promise<string | null> {
    return invokeTauri<string | null>('refresh_game_cover', { id });
  },

  getGameProfile(gameId: string): Promise<any | null> {
    return invokeTauri<any>('get_game_profile', { gameId });
  },

  saveGameProfile(profile: any): Promise<void> {
    return invokeTauri<void>('save_game_profile', { profile }).then(() => undefined);
  },

  setAirMouseEnabled(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_air_mouse_enabled', { enabled });
  },

  forceKillActiveGame(): Promise<string | null> {
    return invokeTauri<string>('force_kill_active_game');
  },

  getNativeControllerState(): Promise<NativeControllerState | null> {
    return invokeTauri<NativeControllerState>('get_native_controller_state');
  },

  setControllerStreamActive(active: boolean): Promise<void> {
    return invokeTauri<void>('set_controller_stream_active', { active }).then(() => undefined);
  },

  setGyroSettings(sensitivity: number, invertY: boolean): Promise<GyroConfig | null> {
    return invokeTauri<GyroConfig>('set_gyro_settings', { sensitivity, invertY });
  },

  calibrateGyroZero(): Promise<GyroConfig | null> {
    return invokeTauri<GyroConfig>('calibrate_gyro_zero');
  },

  setDisplayCalibration(tvSafeZonePct: number, uiScalePct: number): Promise<void> {
    return invokeTauri<void>('set_display_calibration', {
      tvSafeZonePct,
      uiScalePct
    }).then(() => undefined);
  },

  setCouchShellMode(enabled: boolean): Promise<boolean | null> {
    return invokeTauri<boolean>('set_couch_shell_mode', { enabled });
  },

  exitToDesktop(): Promise<void> {
    return invokeTauri<void>('exit_to_desktop').then(() => undefined);
  },

  enterCouchShell(): Promise<void> {
    return invokeTauri<void>('enter_couch_shell').then(() => undefined);
  },

  getControllerStudioStore(): Promise<ControllerStudioStore | null> {
    return invokeTauri<ControllerStudioStore>('get_controller_studio_store');
  },

  saveControllerStudioStore(store: ControllerStudioStore): Promise<ControllerStudioStore | null> {
    return invokeTauri<ControllerStudioStore>('save_controller_studio_store', { store });
  },

  getDriverStatus(): Promise<DriverStatus | null> {
    return invokeTauri<DriverStatus>('get_driver_status');
  },

  installVirtualDrivers(target: 'vigem' | 'hidhide' | 'both'): Promise<string | null> {
    return invokeTauri<string>('install_virtual_drivers', { target });
  },

  testControllerRumble(left: number, right: number): Promise<void> {
    return invokeTauri<void>('test_controller_rumble', { left, right }).then(() => undefined);
  },

  scanDs4WindowsProfiles(): Promise<Ds4XmlScanItem[] | null> {
    return invokeTauri<Ds4XmlScanItem[]>('scan_ds4windows_profiles');
  },

  importDs4WindowsProfiles(selectedPaths?: string[] | null): Promise<Ds4ImportResult | null> {
    return invokeTauri<Ds4ImportResult>('import_ds4windows_profiles', {
      selectedPaths: selectedPaths && selectedPaths.length > 0 ? selectedPaths : null
    });
  },

  inspectUninstallPlan(): Promise<UninstallPlanSummary | null> {
    return invokeTauri<UninstallPlanSummary>('inspect_uninstall_plan');
  },

  executeCompleteUninstall(removeDrivers: boolean): Promise<string | null> {
    return invokeTauri<string>('execute_complete_uninstall', { removeDrivers });
  }
};

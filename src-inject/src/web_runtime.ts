import type {
  AppSettings,
  AutoProfileRule,
  CaptureItem,
  CaptureSettings,
  ChatMessage,
  ControllerProfile,
  ControllerStudioStore,
  CouchAudioProfile,
  CouchAudioSettings,
  CouchCordState,
  DirectoryListing,
  DisplayDeviceInfo,
  DisplaySummary,
  DomBridgeSnapshot,
  DriverStatus,
  Ds4ImportResult,
  Ds4XmlScanItem,
  FriendDirectoryEntry,
  FriendItem,
  FriendsDirectoryTab,
  GameLibraryEntry,
  HudMode,
  IncomingCallInfo,
  MacroSequence,
  MappingRule,
  NativeControllerState,
  OngoingDmCallInfo,
  PowerPlan,
  ReplayStatus,
  ServerItem,
  SoundboardClip,
  SpotifyCollectionItem,
  SpotifyDeviceItem,
  SpotifySnapshot,
  SpotifyTrackItem,
  StickCurveKind,
  StickTuning,
  SystemSnapshot,
  TextChannelItem,
  UninstallPlanSummary,
  VoiceChannelItem,
  VoiceMember
} from './types';

export interface WebDiscordBackend {
  getSnapshot(): DomBridgeSnapshot;
  setActiveFriendsFilter(tab: FriendsDirectoryTab): void;
  joinVoiceChannel(channelId: string, guildId?: string): boolean;
  disconnectVoice(): boolean;
  selectServer(guildId: string): boolean;
  selectTextChannel(channelId: string, guildId?: string): boolean;
  openDm(friendIdOrHref: string): boolean;
  callFriend(friendIdOrHref: string): boolean;
  cancelOutgoingCall(): boolean;
  answerIncomingCall(): boolean;
  declineIncomingCall(): boolean;
  toggleSelfMute(): boolean;
  toggleSelfDeafen(): boolean;
  setUserVolume(userId: string, percent: number): number;
  toggleUserLocalMute(userId: string): boolean;
  setDiscordOwnVolume(kind: 'input' | 'output', percent: number): number;
  toggleNoiseSuppression(): boolean;
  setSelfPresence(status: 'online' | 'idle' | 'dnd' | 'invisible'): boolean;
  togglePinChannel(channelId: string): void;
  sendMessageToTextbox(textbox: HTMLElement | null, text: string, submit?: boolean): boolean;
  attachFile(fileName: string, mime: string, bytes: ArrayBuffer): boolean;
  replyToMessage(msgId: string, text: string): boolean;
  reactToMessage(msgId: string, emoji: string): boolean;
  markChannelRead(): boolean;
  messageDirectoryFriend(idOrName: string): boolean;
  callDirectoryFriend(idOrName: string): boolean;
  respondFriendRequest(idOrName: string, accept: boolean): boolean;
  sendFriendRequest(username: string): boolean;
  removeFriend(idOrName: string): boolean;
  blockFriend(idOrName: string): boolean;
  unblockFriend(idOrName: string): boolean;
  createGroupDm(friendNames: string[]): boolean;
  inviteFriendsToActiveDm(friendNames: string[]): boolean;
  watchStream(memberName?: string): boolean;
  stopWatchingStream(): boolean;
  toggleScreenShare(): boolean;
  pageMessages(dir: 'older' | 'latest'): boolean;
  playSoundboardClip(idOrName: string): boolean;
  findActiveTextbox(): HTMLElement | null;
  openDiscordSettings(): boolean;
}

declare global {
  interface Window {
    __COUCHCORD_WEB_MOCK__?: boolean;
    __COUCHCORD_WEB_DISCORD__?: WebDiscordBackend;
  }
}

const MOCK_SELF_AVATAR =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><circle cx="48" cy="37" r="17" fill="#fff" opacity=".92"/><path d="M18 86c4-18 17-27 30-27s26 9 30 27" fill="#fff" opacity=".92"/></svg>'
  );

const SETTINGS_KEY = 'couchcord.web.settings.v1';

function readPersistedSettings(): AppSettings {
  const defaults: AppSettings = {
    ramSaver: true,
    ecoSuspendMinutes: 3,
    bgOpacity: 0.58,
    autoOsk: true,
    spotifyNowPlayingToast: true,
    spotifyAutoUnloadMinutes: 10,
    preferredAudioOutputId: 'out-hdmi',
    preferredAudioInputId: 'in-headset',
    audioHijackGuard: true,
    onboardingCompleted: true,
    pipPerfOverlay: false,
    voiceDucking: false,
    disableUpdatePrompts: false,
    couchShellMode: false,
    tvSafeZonePct: 0,
    uiScalePct: 100,
    gyroSensitivity: 1.0,
    gyroInvertY: false,
    gyroBiasX: 0,
    gyroBiasY: 0,
    gyroBiasZ: 0
  };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return defaults;
  }
}

function savePersistedSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

function makeCoverDataUrl(title: string, c1: string, c2: string): string {
  const safe = title.replace(/[<>&"']/g, '');
  const initials = safe
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="300" height="400" rx="20" fill="url(#g)"/><circle cx="240" cy="64" r="70" fill="rgba(255,255,255,0.08)"/><text x="26" y="210" fill="rgba(255,255,255,0.92)" font-family="Segoe UI,system-ui,sans-serif" font-size="64" font-weight="900">${initials}</text><text x="26" y="346" fill="#ffffff" font-family="Segoe UI,system-ui,sans-serif" font-size="22" font-weight="800">${safe}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeAlbumCoverDataUrl(title: string, c1: string, c2: string): string {
  const safe = title.replace(/[<>&"']/g, '');
  const words = safe.split(/\s+/).filter(Boolean);
  const initials = words.slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || '♪';
  const label = words.slice(0, 2).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="55%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient><radialGradient id="glow" cx="78%" cy="16%" r="64%"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.26"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0"/></radialGradient><pattern id="lines" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><rect width="34" height="34" fill="none"/><rect width="9" height="34" fill="#ffffff" fill-opacity="0.045"/></pattern></defs><rect width="640" height="640" fill="url(#bg)"/><rect width="640" height="640" fill="url(#glow)"/><rect width="640" height="640" fill="url(#lines)"/><circle cx="92" cy="548" r="176" fill="#000000" fill-opacity="0.2"/><circle cx="556" cy="462" r="118" fill="#ffffff" fill-opacity="0.07"/><rect x="70" y="70" width="500" height="500" rx="56" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/><text x="78" y="248" fill="#ffffff" fill-opacity="0.94" font-family="Segoe UI,system-ui,sans-serif" font-size="188" font-weight="900" letter-spacing="-6">${initials}</text><text x="80" y="536" fill="#ffffff" fill-opacity="0.96" font-family="Segoe UI,system-ui,sans-serif" font-size="46" font-weight="800">${label}</text><text x="80" y="582" fill="#ffffff" fill-opacity="0.6" font-family="Segoe UI,system-ui,sans-serif" font-size="20" font-weight="700" letter-spacing="4">SPOTIFY</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function initWebRuntime(): void {
  if (window.__TAURI_INTERNALS__ || window.__TAURI__) return;

  window.__COUCHCORD_WEB_MOCK__ = true;

  let settings = readPersistedSettings();
  let hudState: CouchCordState = {
    mode: 'HUD_ACTIVE',
    inVoice: false,
    classicUi: false,
    isMaximized: true,
    paintGeneration: 1
  };
  let controllerStreamActive = false;
  let controllerStreamTimer: number | null = null;
  let simGyroBiasX = settings.gyroBiasX ?? 0;
  let simGyroBiasY = settings.gyroBiasY ?? 0;
  let simGyroBiasZ = settings.gyroBiasZ ?? 0;
  let simRumbleUntil = 0;
  let simRumbleLeft = 0;
  let simRumbleRight = 0;
  let simAirMouseActive = false;

  const evalCurve = (x: number, kind: StickCurveKind): number => {
    const t = Math.max(0, Math.min(1, x));
    if (kind === 'enhanced_precision') {
      return t < 0.35 ? t * 0.52 : 0.182 + ((t - 0.35) / 0.65) ** 1.35 * 0.818;
    }
    if (kind === 'quadratic') return t * t;
    if (kind === 'cubic') return t * t * t;
    if (kind === 'ease_out') return 1 - (1 - t) * (1 - t);
    return t;
  };

  const shapeStickPair = (lx: number, ly: number, st: StickTuning): [number, number] => {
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

  const makeSystemControllerMacros = (): { macros: MacroSequence[]; mappings: MappingRule[] } => {
    const definitions: Array<[string, string, string, string]> = [
      ['cc-sys-ps-mute', 'DualSense Mic -> Discord Mute', 'discord_mute_toggle', 'mute'],
      ['cc-sys-ps-north', 'PS + Triangle -> Toggle HUD', 'toggle_hud', 'ps_north'],
      ['cc-sys-ps-west', 'PS + Square -> On-Screen Keyboard', 'toggle_osk', 'ps_west'],
      ['cc-sys-ps-south', 'PS + Cross -> Radial Action Wheel', 'open_radial', 'ps_south'],
      ['cc-sys-ps-east', 'PS + Circle -> Toggle Air Mouse', 'toggle_air_mouse', 'ps_east'],
      ['cc-sys-ps-share', 'PS + Share -> Create Studio', 'open_capture_studio', 'ps_share'],
      ['cc-sys-share-clip', 'Share -> Save Quick Clip', 'quick_clip', 'share'],
      ['cc-sys-ps-options', 'PS + Options -> Quick HUD Drawer', 'open_quick_drawer', 'ps_options']
    ];
    return {
      macros: definitions.map(([id, name, action]) => ({
        id,
        name,
        mode: 'on_press',
        steps: [{ action: 'couch_action', value: action, delayMs: 0 }]
      })),
      mappings: definitions.map(([id, , , source]) => ({
        source,
        targetKind: 'macro',
        targetValue: id,
        macroId: id
      }))
    };
  };

  const makeDefaultProfiles = (): ControllerProfile[] => {
    const systemDefaults = makeSystemControllerMacros();
    const systemMacros = () => structuredClone(systemDefaults.macros);
    const systemMappings = () => structuredClone(systemDefaults.mappings);
    const touchpadDefault = { mode: 'passthrough' as const, sensitivity: 1.25, tapToClick: true, twoFingerScroll: true, invertScroll: false };
  return [
    {
      id: 'default-native',
      name: 'Native Passthrough (Default)',
      outputMode: 'passthrough',
      hidePhysicalPad: false,
      leftStick: { innerDeadzone: 0.08, outerCap: 1.0, antiDeadzone: 0, axialSnap: 0, curve: 'linear', sensitivity: 1.0, invertY: false },
      rightStick: { innerDeadzone: 0.08, outerCap: 1.0, antiDeadzone: 0, axialSnap: 0, curve: 'linear', sensitivity: 1.0, invertY: false },
      l2: { deadzone: 0.03, maxCap: 1.0, hairTrigger: false, sensitivity: 1.0 },
      r2: { deadzone: 0.03, maxCap: 1.0, hairTrigger: false, sensitivity: 1.0 },
      mappings: systemMappings(),
      macros: systemMacros(),
      touchpad: { ...touchpadDefault },
      gyro: { trigger: 'air_mouse_only', outputTarget: 'mouse', sensitivity: 1.0, invertY: false },
      lightbar: { r: 99, g: 102, b: 241, batteryIndicator: true, chargingPulse: true, playerLeds: true },
      rumbleLeftPct: 100,
      rumbleRightPct: 100
    },
    {
      id: 'preset-x360',
      name: 'Xbox 360 Compatibility',
      outputMode: 'virtual_x360',
      hidePhysicalPad: true,
      leftStick: { innerDeadzone: 0.08, outerCap: 0.98, antiDeadzone: 0, axialSnap: 0.04, curve: 'linear', sensitivity: 1.0, invertY: false },
      rightStick: { innerDeadzone: 0.07, outerCap: 1.0, antiDeadzone: 0.05, axialSnap: 0, curve: 'enhanced_precision', sensitivity: 1.1, invertY: false },
      l2: { deadzone: 0.04, maxCap: 0.95, hairTrigger: true, sensitivity: 1.15 },
      r2: { deadzone: 0.04, maxCap: 0.95, hairTrigger: true, sensitivity: 1.15 },
      mappings: systemMappings(),
      macros: systemMacros(),
      touchpad: { ...touchpadDefault, sensitivity: 1.35 },
      gyro: { trigger: 'hold_l2', outputTarget: 'mouse', sensitivity: 1.2, invertY: false },
      lightbar: { r: 34, g: 197, b: 94, batteryIndicator: true, chargingPulse: true, playerLeds: true },
      rumbleLeftPct: 100,
      rumbleRightPct: 100
    },
    {
      id: 'preset-ds4',
      name: 'DualShock 4 Compatibility',
      outputMode: 'virtual_ds4',
      hidePhysicalPad: true,
      leftStick: { innerDeadzone: 0.08, outerCap: 1.0, antiDeadzone: 0, axialSnap: 0, curve: 'linear', sensitivity: 1.0, invertY: false },
      rightStick: { innerDeadzone: 0.08, outerCap: 1.0, antiDeadzone: 0, axialSnap: 0, curve: 'linear', sensitivity: 1.0, invertY: false },
      l2: { deadzone: 0.03, maxCap: 1.0, hairTrigger: false, sensitivity: 1.0 },
      r2: { deadzone: 0.03, maxCap: 1.0, hairTrigger: false, sensitivity: 1.0 },
      mappings: systemMappings(),
      macros: systemMacros(),
      touchpad: { ...touchpadDefault },
      gyro: { trigger: 'air_mouse_only', outputTarget: 'mouse', sensitivity: 1.0, invertY: false },
      lightbar: { r: 56, g: 189, b: 248, batteryIndicator: true, chargingPulse: true, playerLeds: true },
      rumbleLeftPct: 100,
      rumbleRightPct: 100
    },
    {
      id: 'preset-ds4-fps',
      name: 'DualSense Precision FPS',
      outputMode: 'virtual_ds4',
      hidePhysicalPad: true,
      leftStick: { innerDeadzone: 0.06, outerCap: 0.95, antiDeadzone: 0.04, axialSnap: 0, curve: 'ease_out', sensitivity: 1.05, invertY: false },
      rightStick: { innerDeadzone: 0.05, outerCap: 1.0, antiDeadzone: 0.06, axialSnap: 0, curve: 'cubic', sensitivity: 1.25, invertY: false },
      l2: { deadzone: 0.02, maxCap: 0.75, hairTrigger: true, sensitivity: 1.3 },
      r2: { deadzone: 0.02, maxCap: 0.75, hairTrigger: true, sensitivity: 1.3 },
      mappings: systemMappings(),
      macros: systemMacros(),
      touchpad: { mode: 'zone_buttons', sensitivity: 1.2, tapToClick: false, twoFingerScroll: false, invertScroll: false },
      gyro: { trigger: 'hold_l2', outputTarget: 'mouse', sensitivity: 1.45, invertY: false },
      lightbar: { r: 56, g: 189, b: 248, batteryIndicator: false, chargingPulse: false, playerLeds: true },
      rumbleLeftPct: 70,
      rumbleRightPct: 85
    }
    ];
  };

  let controllerStore: ControllerStudioStore = {
    activeProfileId: 'default-native',
    desktopProfileId: 'default-native',
    profiles: makeDefaultProfiles(),
    autoRules: [
      { id: 'rule-cp77', matchExe: 'Cyberpunk2077.exe', title: 'Cyberpunk 2077', profileId: 'default-native', enabled: true },
      { id: 'rule-er', matchExe: 'eldenring.exe', title: 'Elden Ring', profileId: 'preset-x360', enabled: true }
    ],
    controllerBindings: [],
    touchpadPassthroughMigrated: true
  };

  let displayDevices: DisplayDeviceInfo[] = [
    {
      deviceName: '\\\\.\\DISPLAY1',
      friendlyName: 'LG OLED C3 4K TV (HDMI 2.1)',
      isPrimary: true,
      width: 3840,
      height: 2160,
      refreshHz: 120,
      availableRates: [60, 100, 120],
      hdrSupported: true,
      hdrEnabled: true
    },
    {
      deviceName: '\\\\.\\DISPLAY2',
      friendlyName: 'Dell S2721DGF 1440p Monitor',
      isPrimary: false,
      width: 2560,
      height: 1440,
      refreshHz: 144,
      availableRates: [60, 120, 144, 165],
      hdrSupported: false,
      hdrEnabled: false
    }
  ];

  let driverStatus: DriverStatus = {
    vigemInstalled: true,
    hidhideInstalled: true,
    hidhideActive: false,
    activeOutputMode: 'passthrough',
    virtualTargetConnected: false,
    cloakedDeviceCount: 0,
    vigemVersionNote: 'ViGEmBus v1.22 Ready',
    hidhideNote: 'HidHide v1.5 Ready'
  };

  const mockDs4Xmls: Ds4XmlScanItem[] = [
    {
      filePath: 'C:\\Users\\CouchGamer\\AppData\\Roaming\\DS4Windows\\Profiles\\Competitive FPS.xml',
      name: 'Competitive FPS',
      outputMode: 'virtual_x360',
      mappedRules: 3,
      warnings: []
    },
    {
      filePath: 'C:\\Users\\CouchGamer\\AppData\\Roaming\\DS4Windows\\Profiles\\PS4 Remote Classic.xml',
      name: 'PS4 Remote Classic',
      outputMode: 'virtual_ds4',
      mappedRules: 1,
      warnings: ['Lightbar rainbow effect converted to static RGB accent']
    }
  ];

  const syncDriverPreviewFromStore = () => {
    const active =
      controllerStore.profiles.find((p) => p.id === controllerStore.activeProfileId) ||
      controllerStore.profiles[0];
    const mode = active?.outputMode ?? 'passthrough';
    driverStatus = {
      ...driverStatus,
      activeOutputMode: mode,
      virtualTargetConnected: mode !== 'passthrough' && driverStatus.vigemInstalled,
      hidhideActive: mode !== 'passthrough' && Boolean(active?.hidePhysicalPad) && driverStatus.hidhideInstalled,
      cloakedDeviceCount: mode !== 'passthrough' && Boolean(active?.hidePhysicalPad) && driverStatus.hidhideInstalled ? 1 : 0
    };
  };

  const getSimulatedPad = (): NativeControllerState => {
    const t = Date.now() / 1000;
    const active =
      controllerStore.profiles.find((p) => p.id === controllerStore.activeProfileId) ||
      controllerStore.profiles[0];
    const lx = controllerStreamActive ? Number((Math.sin(t * 1.15) * 0.42).toFixed(3)) : 0;
    const ly = controllerStreamActive ? Number((Math.cos(t * 0.92) * 0.34).toFixed(3)) : 0;
    const rx = controllerStreamActive ? Number((Math.sin(t * 1.7 + 1.1) * 0.56).toFixed(3)) : 0;
    const ry = controllerStreamActive ? Number((Math.cos(t * 1.35 + 0.6) * 0.38).toFixed(3)) : 0;
    const [shapedLx, shapedLy] = shapeStickPair(lx, ly, active.leftStick);
    const [shapedRx, shapedRy] = shapeStickPair(rx, ry, active.rightStick);
    const rumbleLive = Date.now() < simRumbleUntil;
    return {
      connected: true,
      slot: 0,
      deviceKey: 'hid:preview-dualsense-0',
      name: 'Sony DualSense Wireless Controller (Preview)',
      kind: 'DualSense',
      transport: 'USB',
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
      airMouseActive: simAirMouseActive,
      activeProfileId: active.id,
      activeProfileName: active.name,
      activeOutputMode: active.outputMode,
      autoSwitchedExe: null,
      rumbleLeft: rumbleLive ? simRumbleLeft : 0,
      rumbleRight: rumbleLive ? simRumbleRight : 0
    };
  };

  let activeServerId = 'srv-weekend';
  let activeTextChannelId = 'tc-general';
  let activeDmId: string | null = null;
  let activeFriendsFilter: FriendsDirectoryTab = 'recent';
  let connectedVcId: string | null = null;
  let connectedDmCallId: string | null = null;
  let selfMuted = false;
  let selfDeafened = false;
  let selfSpeaking = false;
  let selfInputVol = 100;
  let selfOutputVol = 100;
  let selfStatus: 'online' | 'idle' | 'dnd' | 'invisible' = 'online';
  let noiseSuppression = true;
  let isScreenSharing = false;
  let isWatchingStream = false;
  let activeStreamOwner: string | null = null;
  let incomingCall: IncomingCallInfo | null = null;
  let outgoingCallName: string | null = null;
  const userVolumes = new Map<string, number>();
  const userLocalMuted = new Map<string, boolean>();
  const gameProfiles = new Map<string, Record<string, any>>();
  const pinnedVcIds = new Set<string>(['vc-lounge']);

  const servers: ServerItem[] = [
    { id: 'srv-weekend', name: 'Weekend Squad', short: 'WS', iconUrl: null, color: '#5865F2', unread: true, active: true, href: '/channels/srv-weekend/tc-general' },
    { id: 'srv-raiders', name: 'Co-Op Raiders', short: 'CR', iconUrl: null, color: '#23A55A', unread: false, active: false, href: '/channels/srv-raiders/tc-raid-chat' },
    { id: 'srv-lounge', name: 'Indie Lounge', short: 'IL', iconUrl: null, color: '#E11D48', unread: false, active: false, href: '/channels/srv-lounge/tc-indie' }
  ];

  const textChannelsByServer: Record<string, TextChannelItem[]> = {
    'srv-weekend': [
      { id: 'tc-general', guildId: 'srv-weekend', name: 'general', active: true, unread: false },
      { id: 'tc-clips', guildId: 'srv-weekend', name: 'game-clips', active: false, unread: true },
      { id: 'tc-looking', guildId: 'srv-weekend', name: 'looking-for-group', active: false, unread: false }
    ],
    'srv-raiders': [
      { id: 'tc-raid-chat', guildId: 'srv-raiders', name: 'raid-planning', active: true, unread: false },
      { id: 'tc-builds', guildId: 'srv-raiders', name: 'loadouts', active: false, unread: false }
    ],
    'srv-lounge': [
      { id: 'tc-indie', guildId: 'srv-lounge', name: 'recommendations', active: true, unread: false },
      { id: 'tc-soundtrack', guildId: 'srv-lounge', name: 'soundtracks', active: false, unread: false }
    ]
  };

  const voiceChannels: VoiceChannelItem[] = [
    {
      id: 'vc-lounge',
      guildId: 'srv-weekend',
      guildName: 'Weekend Squad',
      guildShort: 'WS',
      guildColor: '#5865F2',
      name: 'Living Room VC',
      limit: 8,
      pinned: true,
      joined: false,
      members: [
        { id: 'u-alex', name: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', muted: false, deafened: false, isSpeaking: true, isStreaming: true, isSelf: false, volume: 100 },
        { id: 'u-maya', name: 'Maya', initials: 'MA', avatarUrl: null, color: '#0284C7', muted: false, deafened: false, isSpeaking: false, isStreaming: false, isSelf: false, volume: 100 }
      ]
    },
    {
      id: 'vc-ranked',
      guildId: 'srv-weekend',
      guildName: 'Weekend Squad',
      guildShort: 'WS',
      guildColor: '#5865F2',
      name: 'Squad Comms',
      limit: 4,
      pinned: false,
      joined: false,
      members: []
    },
    {
      id: 'vc-raid',
      guildId: 'srv-raiders',
      guildName: 'Co-Op Raiders',
      guildShort: 'CR',
      guildColor: '#23A55A',
      name: 'Boss Attempts',
      limit: 6,
      pinned: false,
      joined: false,
      members: [
        { id: 'u-jordan', name: 'Jordan', initials: 'JO', avatarUrl: null, color: '#D97706', muted: true, deafened: false, isSpeaking: false, isStreaming: false, isSelf: false, volume: 100 }
      ]
    },
    {
      id: 'vc-chill',
      guildId: 'srv-lounge',
      guildName: 'Indie Lounge',
      guildShort: 'IL',
      guildColor: '#E11D48',
      name: 'Late Night Chill',
      limit: 0,
      pinned: false,
      joined: false,
      members: []
    }
  ];

  const friends: FriendItem[] = [
    {
      id: 'fr-alex',
      name: 'Alex',
      initials: 'AL',
      avatarUrl: null,
      color: '#23A55A',
      status: 'ingame',
      statusText: 'Playing Helldivers 2',
      activityGame: 'Helldivers 2',
      unread: true,
      href: '/channels/@me/fr-alex',
      isGroup: false,
      memberCount: null,
      groupMembers: [],
      activeCall: false
    },
    {
      id: 'fr-maya',
      name: 'Maya',
      initials: 'MA',
      avatarUrl: null,
      color: '#0284C7',
      status: 'online',
      statusText: 'Online',
      activityGame: null,
      unread: false,
      href: '/channels/@me/fr-maya',
      isGroup: false,
      memberCount: null,
      groupMembers: [],
      activeCall: true,
      callParticipants: [
        { id: 'u-maya', name: 'Maya', initials: 'MA', avatarUrl: null, color: '#0284C7', muted: false, deafened: false, isSpeaking: true, isSelf: false, volume: 100 }
      ]
    },
    {
      id: 'fr-jordan',
      name: 'Jordan',
      initials: 'JO',
      avatarUrl: null,
      color: '#D97706',
      status: 'ingame',
      statusText: 'Playing Elden Ring',
      activityGame: 'Elden Ring',
      unread: false,
      href: '/channels/@me/fr-jordan',
      isGroup: false,
      memberCount: null,
      groupMembers: []
    },
    {
      id: 'fr-couch-trio',
      name: 'Couch Trio',
      initials: 'CT',
      avatarUrl: null,
      color: '#7C3AED',
      status: 'online',
      statusText: '3 Members',
      activityGame: null,
      unread: false,
      href: '/channels/@me/fr-couch-trio',
      isGroup: true,
      memberCount: 3,
      groupMembers: ['Alex', 'Maya', 'CouchGamer']
    },
    {
      id: 'fr-sam',
      name: 'Sam',
      initials: 'SA',
      avatarUrl: null,
      color: '#059669',
      status: 'idle',
      statusText: 'Idle',
      activityGame: null,
      unread: false,
      href: '/channels/@me/fr-sam',
      isGroup: false,
      memberCount: null,
      groupMembers: []
    }
  ];

  let friendsDirectory: FriendDirectoryEntry[] = [
    { id: 'fr-alex', name: 'Alex', username: 'alex_plays', initials: 'AL', avatarUrl: null, color: '#23A55A', status: 'ingame', statusText: 'Playing Helldivers 2', activityGame: 'Helldivers 2', relation: 'online' },
    { id: 'fr-maya', name: 'Maya', username: 'maya_gg', initials: 'MA', avatarUrl: null, color: '#0284C7', status: 'online', statusText: 'Online', activityGame: null, relation: 'online' },
    { id: 'fr-jordan', name: 'Jordan', username: 'jordan_r', initials: 'JO', avatarUrl: null, color: '#D97706', status: 'ingame', statusText: 'Playing Elden Ring', activityGame: 'Elden Ring', relation: 'online' },
    { id: 'fr-sam', name: 'Sam', username: 'samurai_99', initials: 'SA', avatarUrl: null, color: '#059669', status: 'idle', statusText: 'Idle', activityGame: null, relation: 'all' },
    { id: 'fr-taylor', name: 'Taylor', username: 'taylor_tv', initials: 'TA', avatarUrl: null, color: '#E11D48', status: 'offline', statusText: 'Offline', activityGame: null, relation: 'all' },
    { id: 'req-riley', name: 'Riley', username: 'riley_coop', initials: 'RI', avatarUrl: null, color: '#5865F2', status: 'online', statusText: 'Incoming Friend Request', activityGame: null, relation: 'pending_in' }
  ];

  const messagesByBucket: Record<string, ChatMessage[]> = {
    'tc-general': [
      { id: 'm1', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: '8:12 PM', text: 'TV calibration looks crisp at 120Hz. Hop into Living Room VC when ready!', reactions: [{ emoji: '🔥', count: 2, selfReacted: true }] },
      { id: 'm2', author: 'Maya', initials: 'MA', avatarUrl: null, color: '#0284C7', time: '8:14 PM', text: 'Grabbing a snack, queuing up Helldivers in 2 mins 🎮', replyToAuthor: 'Alex', replyToText: 'TV calibration looks crisp at 120Hz.' }
    ],
    'tc-clips': [
      { id: 'm3', author: 'Jordan', initials: 'JO', avatarUrl: null, color: '#D97706', time: '7:48 PM', text: 'That extraction dive with 0.2s left on the clock was unreal!' }
    ],
    'tc-looking': [
      { id: 'm4', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: '7:10 PM', text: 'Need 1 more for difficulty 8 tonight.' }
    ],
    'tc-raid-chat': [
      { id: 'm5', author: 'Jordan', initials: 'JO', avatarUrl: null, color: '#D97706', time: '6:55 PM', text: 'Meet in Boss Attempts VC before 9 PM.' }
    ],
    'tc-builds': [
      { id: 'm6', author: 'Sam', initials: 'SA', avatarUrl: null, color: '#059669', time: '5:30 PM', text: 'Running heavy armor + arc thrower tonight.' }
    ],
    'tc-indie': [
      { id: 'm7', author: 'Maya', initials: 'MA', avatarUrl: null, color: '#0284C7', time: '4:20 PM', text: 'Hades II runs locked at 120fps on the couch rig!' }
    ],
    'tc-soundtrack': [
      { id: 'm8', author: 'CouchGamer', initials: 'CG', avatarUrl: null, color: '#5865F2', time: '3:15 PM', text: 'Synthwave playlist in Music tab hits different on the soundbar.' }
    ],
    'fr-alex': [
      { id: 'dm1', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: '8:11 PM', text: 'Yo, controller charged up? Ready for a few drops?' }
    ],
    'fr-maya': [
      { id: 'dm2', author: 'Maya', initials: 'MA', avatarUrl: null, color: '#0284C7', time: '8:05 PM', text: 'Started a quick DM call while waiting on the squad.' }
    ],
    'fr-jordan': [
      { id: 'dm3', author: 'Jordan', initials: 'JO', avatarUrl: null, color: '#D97706', time: 'Yesterday', text: 'GGs! Let me know when you launch Elden Ring.' }
    ],
    'fr-couch-trio': [
      { id: 'dm4', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: '7:55 PM', text: 'Squad group chat is live.' }
    ],
    'fr-sam': [
      { id: 'dm5', author: 'Sam', initials: 'SA', avatarUrl: null, color: '#059669', time: 'Yesterday', text: 'Catch you on tomorrow night!' }
    ]
  };

  const olderMessagesByBucket: Record<string, ChatMessage[]> = {
    'tc-general': [
      { id: 'm-old-1', author: 'Sam', initials: 'SA', avatarUrl: null, color: '#059669', time: 'Yesterday', text: 'Older history: who is hosting raid night?' },
      { id: 'm-old-2', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: 'Yesterday', text: 'Older history: I can host after 8.' }
    ],
    'fr-alex': [
      { id: 'dm-old-1', author: 'Alex', initials: 'AL', avatarUrl: null, color: '#23A55A', time: 'Yesterday', text: 'Older history: still on for tonight?' }
    ]
  };
  const messagePageByBucket: Record<string, number> = {};
  let pendingAttachment: { fileName: string; mime: string; sizeBytes: number } | null = null;

  const soundboardClips: SoundboardClip[] = [
    { id: 'sb-horn', name: 'Airhorn', emoji: '📣' },
    { id: 'sb-gg', name: 'GG Drumroll', emoji: '🥁' },
    { id: 'sb-quack', name: 'Quack', emoji: '🦆' },
    { id: 'sb-golf', name: 'Golf Clap', emoji: '👏' }
  ];

  const getActiveBucket = (): string => activeDmId || activeTextChannelId;

  const getVoiceParticipants = (): VoiceMember[] => {
    const selfMember: VoiceMember = {
      id: 'u-self',
      name: 'CouchGamer',
      initials: 'CG',
      avatarUrl: null,
      color: '#5865F2',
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
      const peer: VoiceMember = {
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

  const buildSnapshot = (): DomBridgeSnapshot => {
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

    const mappedVcs: VoiceChannelItem[] = voiceChannels.map((vc) => ({
      ...vc,
      pinned: pinnedVcIds.has(vc.id),
      joined: vc.id === connectedVcId,
      members:
        vc.id === connectedVcId
          ? participants
          : vc.members.map((m) => ({
              ...m,
              volume: userVolumes.get(m.id) ?? m.volume,
              localMuted: userLocalMuted.get(m.id) ?? false
            }))
    }));

    const ongoingDmCalls: OngoingDmCallInfo[] = friends
      .filter((f) => f.activeCall && f.id !== connectedDmCallId)
      .map((f) => ({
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

    const activeChannelName = activeDm
      ? activeDm.name
      : activeTextCh?.name || 'general';
    const activeServerName = activeDm ? 'Direct Messages' : activeServer.name;

    return {
      authenticated: true,
      inVoice,
      connectedDmId: connectedDmCallId ?? undefined,
      outgoingCallName,
      isScreenSharing,
      isWatchingStream,
      activeStreamOwner,
      soundboardClips,
      incomingCall,
      ongoingDmCalls,
      voiceChannelName: joinedVc ? joinedVc.name : joinedDm ? `${joinedDm.name} Call` : '',
      voiceServerName: joinedVc ? joinedVc.guildName : joinedDm ? 'Direct Voice' : '',
      selfName: 'CouchGamer',
      selfInitials: 'CG',
      selfAvatarUrl: MOCK_SELF_AVATAR,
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
      messages: [
        ...(messagePageByBucket[getActiveBucket()] === 1
          ? olderMessagesByBucket[getActiveBucket()] || []
          : messagesByBucket[getActiveBucket()] || [])
      ]
    };
  };

  let notifyClassicDom = () => {};

  const syncVoiceToState = (inVoice: boolean) => {
    if (hudState.inVoice !== inVoice) {
      hudState = { ...hudState, inVoice };
      if (!inVoice && hudState.mode === 'PIP_VOICE') {
        hudState = { ...hudState, mode: 'HIDDEN' };
      }
      window.__COUCHCORD_SYNC__?.({ ...hudState });
      renderWebRestoreDock();
    }
  };

  const discordBackend: WebDiscordBackend = {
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
      pendingAttachment = null;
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
      pendingAttachment = null;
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
      pendingAttachment = null;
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
      if (kind === 'input') selfInputVol = clamped;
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
    pageMessages(dir) {
      const bucket = getActiveBucket();
      const older = olderMessagesByBucket[bucket] || [];
      if (older.length === 0) return false;
      const current = messagePageByBucket[bucket] || 0;
      if (dir === 'older') {
        if (current === 1) return false;
        messagePageByBucket[bucket] = 1;
      } else {
        if (current === 0) return false;
        messagePageByBucket[bucket] = 0;
      }
      notifyClassicDom();
      return true;
    },
    attachFile(fileName, mime, bytes) {
      if (!fileName || !bytes || bytes.byteLength === 0) return false;
      pendingAttachment = {
        fileName,
        mime: mime || 'application/octet-stream',
        sizeBytes: bytes.byteLength
      };
      notifyClassicDom();
      return true;
    },
    sendMessageToTextbox(_textbox, text) {
      const clean = text.trim();
      if (!clean) return false;
      const bucket = getActiveBucket();
      const attachment = pendingAttachment;
      pendingAttachment = null;
      messagePageByBucket[bucket] = 0;
      if (!messagesByBucket[bucket]) messagesByBucket[bucket] = [];
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      messagesByBucket[bucket].push({
        id: `msg-${Date.now()}`,
        author: 'CouchGamer',
        initials: 'CG',
        avatarUrl: null,
        color: '#5865F2',
        time,
        text: attachment ? `${clean} 📎 ${attachment.fileName}` : clean
      });
      notifyClassicDom();
      return true;
    },
    replyToMessage(msgId, text) {
      const bucket = getActiveBucket();
      const attachment = pendingAttachment;
      pendingAttachment = null;
      messagePageByBucket[bucket] = 0;
      const list = messagesByBucket[bucket] || [];
      const orig = list.find((m) => m.id === msgId);
      const now = new Date();
      const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      list.push({
        id: `msg-${Date.now()}`,
        author: 'CouchGamer',
        initials: 'CG',
        avatarUrl: null,
        color: '#5865F2',
        time,
        text: attachment ? `${text.trim()} 📎 ${attachment.fileName}` : text.trim(),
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
      const reactions = [...(target.reactions || [])];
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
      const created: FriendItem = {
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
        target.relation = 'online';
        target.statusText = 'Online';
        if (!friends.some((f) => f.id === target.id)) {
          friends.push({
            id: target.id,
            name: target.name,
            initials: target.initials,
            avatarUrl: target.avatarUrl,
            color: target.color,
            status: target.status,
            statusText: 'Online',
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
        color: '#5865F2',
        status: 'offline',
        statusText: 'Outgoing Friend Request',
        relation: 'pending_out'
      });
      return true;
    },
    removeFriend(idOrName) {
      const q = idOrName.trim().toLowerCase();
      if (!q) return false;
      const matches = (id: string, name: string, username?: string) =>
        id.toLowerCase() === q || name.toLowerCase() === q || (!!username && username.toLowerCase() === q);
      const fr = friends.find((f) => matches(f.id, f.name));
      const dir = friendsDirectory.find((d) => matches(d.id, d.name, d.username));
      if (!fr && !dir) return false;
      for (let i = friends.length - 1; i >= 0; i -= 1) {
        if (matches(friends[i].id, friends[i].name)) friends.splice(i, 1);
      }
      friendsDirectory = friendsDirectory.filter((d) => !matches(d.id, d.name, d.username));
      if (activeDmId && (activeDmId === fr?.id || activeDmId === dir?.id)) activeDmId = null;
      if (connectedDmCallId && (connectedDmCallId === fr?.id || connectedDmCallId === dir?.id)) {
        connectedDmCallId = null;
        syncVoiceToState(false);
      }
      notifyClassicDom();
      return true;
    },
    blockFriend(idOrName) {
      const q = idOrName.trim().toLowerCase();
      if (!q) return false;
      const matches = (id: string, name: string, username?: string) =>
        id.toLowerCase() === q || name.toLowerCase() === q || (!!username && username.toLowerCase() === q);
      const fr = friends.find((f) => matches(f.id, f.name));
      const dir = friendsDirectory.find((d) => matches(d.id, d.name, d.username));
      if (!fr && !dir) return false;
      for (let i = friends.length - 1; i >= 0; i -= 1) {
        if (matches(friends[i].id, friends[i].name)) friends.splice(i, 1);
      }
      friendsDirectory = friendsDirectory.filter((d) => !matches(d.id, d.name, d.username));
      friendsDirectory.push({
        id: dir?.id || fr?.id || idOrName,
        name: dir?.name || fr?.name || idOrName,
        ...(dir?.username ? { username: dir.username } : {}),
        initials: dir?.initials || fr?.initials || '??',
        avatarUrl: dir?.avatarUrl || fr?.avatarUrl || null,
        color: dir?.color || fr?.color || '#5865F2',
        status: 'offline',
        statusText: 'Blocked',
        activityGame: null,
        relation: 'blocked'
      });
      if (activeDmId && (activeDmId === fr?.id || activeDmId === dir?.id)) activeDmId = null;
      if (connectedDmCallId && (connectedDmCallId === fr?.id || connectedDmCallId === dir?.id)) {
        connectedDmCallId = null;
        syncVoiceToState(false);
      }
      notifyClassicDom();
      return true;
    },
    unblockFriend(idOrName) {
      const q = idOrName.trim().toLowerCase();
      if (!q) return false;
      const idx = friendsDirectory.findIndex(
        (d) =>
          d.relation === 'blocked' &&
          (d.id.toLowerCase() === q ||
            d.name.toLowerCase() === q ||
            (!!d.username && d.username.toLowerCase() === q))
      );
      if (idx === -1) return false;
      friendsDirectory.splice(idx, 1);
      notifyClassicDom();
      return true;
    },
    createGroupDm(friendNames) {
      if (!friendNames.length) return false;
      const id = `grp-${Date.now()}`;
      const title = friendNames.slice(0, 3).join(', ');
      friends.unshift({
        id,
        name: title,
        initials: 'GR',
        avatarUrl: null,
        color: '#7C3AED',
        status: 'online',
        statusText: `${friendNames.length + 1} Members`,
        unread: false,
        href: `/channels/@me/${id}`,
        isGroup: true,
        memberCount: friendNames.length + 1,
        groupMembers: [...friendNames, 'CouchGamer']
      });
      activeDmId = id;
      messagesByBucket[id] = [];
      return true;
    },
    inviteFriendsToActiveDm(friendNames) {
      if (!activeDmId) return false;
      const grp = friends.find((f) => f.id === activeDmId);
      if (!grp) return false;
      const merged = Array.from(new Set([...grp.groupMembers, ...friendNames]));
      grp.groupMembers = merged;
      grp.isGroup = merged.length > 2;
      grp.memberCount = merged.length;
      return true;
    },
    watchStream(memberName) {
      if (!connectedVcId && !connectedDmCallId) return false;
      isWatchingStream = true;
      activeStreamOwner = memberName || 'Alex';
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
        kind: 'toast',
        title: clip ? `${clip.emoji} ${clip.name}` : 'Soundboard',
        subtitle: 'Played in voice channel',
        tone: 'blurple'
      });
      return true;
    },
    findActiveTextbox() {
      return document.querySelector<HTMLElement>('#app-mount [role="textbox"]');
    },
    openDiscordSettings() {
      return true;
    }
  };

  window.__COUCHCORD_WEB_DISCORD__ = discordBackend;

  // Simulated Classic Discord 3-column DOM inside #app-mount
  const renderClassicDiscordDom = () => {
    const mount = document.getElementById('app-mount');
    if (!mount || mount.getAttribute('data-cc-web-mock') !== '1') return;

    const snap = buildSnapshot();
    const listCh = textChannelsByServer[activeServerId] || [];
    const srvVcs = voiceChannels.filter((v) => v.guildId === activeServerId);

    mount.innerHTML = `
      <div style="display:grid;grid-template-columns:76px 260px 1fr;width:100vw;height:100vh;background:#313338;color:#f2f3f5;font-family:'Segoe UI',system-ui,sans-serif;">
        <nav aria-label="Servers" data-list-id="guildsnav" style="background:#1e1f22;display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px 0;overflow-y:auto;">
          ${servers
            .map(
              (s) => `
            <button type="button"
                    data-list-item-id="guildsnav___${s.id}"
                    data-cc-web-srv="${s.id}"
                    aria-label="${s.name}"
                    style="width:50px;height:50px;border-radius:${s.id === activeServerId && !activeDmId ? '16px' : '50%'};border:none;background:${s.color};color:#fff;font-weight:800;font-size:15px;cursor:pointer;">
              ${s.short}
            </button>`
            )
            .join('')}
        </nav>
        <aside style="background:#2b2d31;display:flex;flex-direction:column;border-right:1px solid rgba(255,255,255,0.06);">
          <div style="padding:14px 16px;font-weight:800;font-size:16px;border-bottom:1px solid rgba(255,255,255,0.06);">
            ${snap.activeServerName}
          </div>
          <div style="flex:1;overflow-y:auto;padding:10px 8px;display:flex;flex-direction:column;gap:4px;">
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:4px 8px;letter-spacing:0.06em;">TEXT CHANNELS</div>
            ${listCh
              .map(
                (c) => `
              <button type="button"
                      data-list-item-id="channels___${c.id}"
                      data-cc-web-tc="${c.id}"
                      style="text-align:left;border:none;border-radius:8px;padding:8px 10px;background:${!activeDmId && c.id === activeTextChannelId ? 'rgba(255,255,255,0.1)' : 'transparent'};color:#dbdee1;cursor:pointer;font-weight:600;">
                # ${c.name}
              </button>`
              )
              .join('')}
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:10px 8px 4px;letter-spacing:0.06em;">VOICE CHANNELS</div>
            ${srvVcs
              .map(
                (v) => `
              <button type="button"
                      data-list-item-id="channels___${v.id}"
                      data-cc-web-vc="${v.id}"
                      style="text-align:left;border:none;border-radius:8px;padding:8px 10px;background:${v.id === connectedVcId ? 'rgba(35,165,90,0.2)' : 'transparent'};color:#dbdee1;cursor:pointer;font-weight:600;">
                🔊 ${v.name} (${v.members.length + (v.id === connectedVcId ? 1 : 0)})
              </button>`
              )
              .join('')}
            <div style="font-size:11px;font-weight:800;color:#949ba4;padding:10px 8px 4px;letter-spacing:0.06em;">DIRECT MESSAGES</div>
            ${friends
              .map(
                (f) => `
              <a href="#dm-${f.id}"
                 data-list-item-id="private-channels-${f.id}"
                 data-cc-web-dm="${f.id}"
                 style="text-decoration:none;border-radius:8px;padding:8px 10px;background:${activeDmId === f.id ? 'rgba(255,255,255,0.1)' : 'transparent'};color:#dbdee1;font-weight:600;display:block;">
                ${f.name}
              </a>`
              )
              .join('')}
          </div>
          <div aria-label="User area" class="panels_web" style="background:#232428;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="min-width:0;">
              <div style="font-weight:800;font-size:14px;">CouchGamer</div>
              <div style="font-size:12px;color:#949ba4;">${snap.inVoice ? `In ${snap.voiceChannelName}` : 'Online'}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" aria-label="${selfMuted ? 'Unmute' : 'Mute'}" data-cc-web-mute style="background:#313338;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">${selfMuted ? '🔇' : '🎙️'}</button>
              <button type="button" aria-label="${selfDeafened ? 'Undeafen' : 'Deafen'}" data-cc-web-deaf style="background:#313338;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">🎧</button>
              ${snap.inVoice ? '<button type="button" aria-label="Disconnect" data-cc-web-leave style="background:#da373c;color:#fff;border:none;border-radius:6px;padding:6px 8px;cursor:pointer;">✕</button>' : ''}
            </div>
          </div>
        </aside>
        <main style="display:flex;flex-direction:column;height:100vh;padding-bottom:48px;box-sizing:border-box;">
          <header style="padding:14px 20px;border-bottom:1px solid rgba(255,255,255,0.06);font-weight:800;font-size:17px;">
            ${activeDmId ? `@ ${snap.activeChannelName}` : `# ${snap.activeChannelName}`}
          </header>
          <div style="flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:12px;">
            ${snap.messages
              .map(
                (m) => `
              <div id="chat-messages-${m.id}" class="messageListItem" style="padding:8px 12px;border-radius:10px;background:rgba(255,255,255,0.03);">
                <div style="display:flex;align-items:baseline;gap:8px;">
                  <strong style="color:#fff;">${m.author}</strong>
                  <span style="font-size:12px;color:#949ba4;">${m.time}</span>
                </div>
                <div id="message-content-${m.id}" style="margin-top:4px;color:#dbdee1;">${m.text}</div>
              </div>`
              )
              .join('')}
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

    mount.querySelectorAll<HTMLElement>('[data-cc-web-srv]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-cc-web-srv');
        if (id) discordBackend.selectServer(id);
      });
    });
    mount.querySelectorAll<HTMLElement>('[data-cc-web-tc]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-cc-web-tc');
        if (id) discordBackend.selectTextChannel(id);
      });
    });
    mount.querySelectorAll<HTMLElement>('[data-cc-web-vc]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-cc-web-vc');
        if (id) discordBackend.joinVoiceChannel(id);
      });
    });
    mount.querySelectorAll<HTMLElement>('[data-cc-web-dm]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const id = el.getAttribute('data-cc-web-dm');
        if (id) discordBackend.openDm(id);
      });
    });
    mount.querySelector('[data-cc-web-mute]')?.addEventListener('click', () => {
      discordBackend.toggleSelfMute();
    });
    mount.querySelector('[data-cc-web-deaf]')?.addEventListener('click', () => {
      discordBackend.toggleSelfDeafen();
    });
    mount.querySelector('[data-cc-web-leave]')?.addEventListener('click', () => {
      discordBackend.disconnectVoice();
    });
  };

  notifyClassicDom = () => {
    renderClassicDiscordDom();
  };
  renderClassicDiscordDom();

  // Simulated System Telemetry & Hardware State
  let btEnabled = true;
  let wifiEnabled = true;
  let autostartEnabled = false;
  let preferredOutputId: string | null = settings.preferredAudioOutputId ?? 'out-hdmi';
  let preferredInputId: string | null = settings.preferredAudioInputId ?? 'in-headset';
  let audioHijackGuard = settings.audioHijackGuard ?? true;
  let defaultOutputId = 'out-hdmi';
  let defaultInputId = 'in-headset';
  let defaultOutputVolume = 78;
  let defaultOutputMuted = false;
  let defaultInputVolume = 92;
  let defaultInputMuted = false;
  let ramMb = 164;

  const btDevices = [
    { id: 'bt-ds5', name: 'DualSense Wireless Controller', connected: true, category: 'Controller' },
    { id: 'bt-sony', name: 'WH-1000XM5 Living Room', connected: false, category: 'Audio' }
  ];

  const wifiNetworks = [
    { ssid: 'LivingRoom_5G', signal: '96%', connected: true },
    { ssid: 'LivingRoom_2.4G', signal: '88%', connected: false },
    { ssid: 'Guest_WiFi', signal: '72%', connected: false }
  ];

  const displayState: DisplaySummary = {
    name: 'LG OLED C3 4K TV',
    width: 3840,
    height: 2160,
    refreshHz: 120,
    availableRates: [60, 120],
    scalePercent: 150,
    hdrSupported: true,
    hdrEnabled: true
  };

  const appSessions = [
    { pid: 4120, exeName: 'Discord.exe', displayName: 'Discord Voice', volume: 100, muted: false, isComms: true, isGame: false },
    { pid: 8810, exeName: 'Cyberpunk2077.exe', displayName: 'Cyberpunk 2077', volume: 82, muted: false, isComms: false, isGame: true },
    { pid: 5230, exeName: 'Spotify.exe', displayName: 'Spotify Web Player', volume: 68, muted: false, isComms: false, isGame: false },
    { pid: 2940, exeName: 'Playnite.FullscreenApp.exe', displayName: 'Playnite Fullscreen', volume: 90, muted: false, isComms: false, isGame: false }
  ];

  const runningApps = [
    { hwnd: 101, pid: 8810, title: 'Cyberpunk 2077 (Phantom Liberty)', exeName: 'Cyberpunk2077.exe', isGame: true },
    { hwnd: 102, pid: 2940, title: 'Playnite Fullscreen', exeName: 'Playnite.FullscreenApp.exe', isGame: false }
  ];

  const launchers = [
    { id: 'playnite', name: 'Playnite', running: true, hwnd: 102 },
    { id: 'steam', name: 'Steam Big Picture', running: true, hwnd: 103 },
    { id: 'epic', name: 'Epic Games', running: false, hwnd: null },
    { id: 'xbox', name: 'Xbox App', running: false, hwnd: null }
  ];

  const gameLibrary: GameLibraryEntry[] = [
    { id: 'game-cp77', title: 'Cyberpunk 2077', store: 'Steam', launchUri: 'steam://run/1091500', lastPlayed: Date.now() - 3600_000, isRunning: true, hwnd: 101, hasCover: true },
    { id: 'game-hd2', title: 'Helldivers 2', store: 'Steam', launchUri: 'steam://run/553850', lastPlayed: Date.now() - 86_400_000, isRunning: false, hwnd: null, hasCover: true },
    { id: 'game-er', title: 'Elden Ring', store: 'Steam', launchUri: 'steam://run/1245620', lastPlayed: Date.now() - 172_800_000, isRunning: false, hwnd: null, hasCover: true },
    { id: 'game-bg3', title: "Baldur's Gate 3", store: 'GOG', launchUri: 'goggalaxy://runGame/1456460669', lastPlayed: Date.now() - 259_200_000, isRunning: false, hwnd: null, hasCover: true },
    { id: 'game-fh5', title: 'Forza Horizon 5', store: 'Xbox', launchUri: 'ms-xbox://fh5', lastPlayed: Date.now() - 400_000_000, isRunning: false, hwnd: null, hasCover: true },
    { id: 'game-hades2', title: 'Hades II', store: 'Steam', launchUri: 'steam://run/1145350', lastPlayed: Date.now() - 500_000_000, isRunning: false, hwnd: null, hasCover: true }
  ];

  const gameCoverMap: Record<string, string> = {
    'game-cp77': makeCoverDataUrl('Cyberpunk 2077', '#eab308', '#be123c'),
    'game-hd2': makeCoverDataUrl('Helldivers 2', '#f59e0b', '#1e293b'),
    'game-er': makeCoverDataUrl('Elden Ring', '#b45309', '#0f172a'),
    'game-bg3': makeCoverDataUrl("Baldur's Gate 3", '#7c3aed', '#1e1b4b'),
    'game-fh5': makeCoverDataUrl('Forza Horizon 5', '#ec4899', '#2563eb'),
    'game-hades2': makeCoverDataUrl('Hades II', '#10b981', '#0f172a')
  };

  const getSystemSnapshot = (): SystemSnapshot => {
    const cpu = 22 + Math.round(Math.sin(Date.now() / 3200) * 6 + 6);
    const gpu = 48 + Math.round(Math.cos(Date.now() / 4100) * 9 + 8);
    return {
      apps: [...runningApps],
      playniteRunning: launchers[0].running,
      playniteInstalled: true,
      audioOutputs: [
        { id: 'out-hdmi', name: 'LG OLED TV (HDMI Audio)', isDefault: defaultOutputId === 'out-hdmi', isInput: false },
        { id: 'out-headset', name: 'Arctis Nova Pro Wireless', isDefault: defaultOutputId === 'out-headset', isInput: false },
        { id: 'out-soundbar', name: 'Sonos Arc eARC', isDefault: defaultOutputId === 'out-soundbar', isInput: false }
      ],
      audioInputs: [
        { id: 'in-headset', name: 'Arctis Nova ClearCast Mic', isDefault: defaultInputId === 'in-headset', isInput: true },
        { id: 'in-ds5', name: 'DualSense Controller Mic', isDefault: defaultInputId === 'in-ds5', isInput: true }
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
      gpuName: 'NVIDIA GeForce RTX 4080',
      gpuVramUsedMb: 6420,
      gpuVramTotalMb: 16384,
      gpuTempC: 61,
      defaultOutputVolume,
      defaultOutputMuted,
      defaultInputVolume,
      defaultInputMuted,
      controllers: [
        { name: 'DualSense Wireless Controller', kind: 'DualSense', percent: 84, levelLabel: '84%', charging: false, wired: false }
      ],
      launchers: launchers.map((l) => ({ ...l })),
      display: { ...displayState },
      preferredAudioOutputId: preferredOutputId,
      preferredAudioInputId: preferredInputId,
      audioHijackGuard,
      appAudioSessions: appSessions.map((s) => ({ ...s }))
    };
  };

  // Simulated Spotify State
  const spotifyCollections: SpotifyCollectionItem[] = [
    { id: 'sp-col-1', title: 'Couch Gaming Mix', subtitle: 'Playlist • 24 songs', kind: 'playlist', coverUrl: makeAlbumCoverDataUrl('Couch Mix', '#1db954', '#0f172a'), href: '/playlist/1', isActive: true },
    { id: 'sp-col-2', title: 'Neon Night Drive', subtitle: 'Playlist • Synthwave', kind: 'playlist', coverUrl: makeAlbumCoverDataUrl('Neon Drive', '#ec4899', '#312e81'), href: '/playlist/2', isActive: false },
    { id: 'sp-col-3', title: 'Lo-Fi Chill Beats', subtitle: 'Album • Late Night', kind: 'album', coverUrl: makeAlbumCoverDataUrl('Lo-Fi Beats', '#0284c7', '#0f172a'), href: '/album/3', isActive: false },
    { id: 'sp-col-4', title: 'Boss Rush Radio', subtitle: 'Station • Electronic', kind: 'station', coverUrl: makeAlbumCoverDataUrl('Boss Rush', '#f59e0b', '#1e293b'), href: '/station/4', isActive: false }
  ];

  const spotifyTracks: SpotifyTrackItem[] = [
    { id: 'tr-1', title: 'Midnight Grid', artist: 'Kavinsky & Synth', album: 'Couch Gaming Mix', duration: '3:42', coverUrl: makeAlbumCoverDataUrl('Midnight Grid', '#1db954', '#111827'), href: '/track/1', isPlaying: true },
    { id: 'tr-2', title: 'Orbital Drop', artist: 'Power Glove', album: 'Neon Night Drive', duration: '4:15', coverUrl: makeAlbumCoverDataUrl('Orbital Drop', '#ec4899', '#1e1b4b'), href: '/track/2', isPlaying: false },
    { id: 'tr-3', title: 'Rain on Neon Glass', artist: 'Lorn', album: 'Lo-Fi Chill Beats', duration: '3:18', coverUrl: makeAlbumCoverDataUrl('Neon Glass', '#0284c7', '#0f172a'), href: '/track/3', isPlaying: false },
    { id: 'tr-4', title: 'Hyperdrive Echo', artist: 'Carpenter Brut', album: 'Boss Rush Radio', duration: '3:54', coverUrl: makeAlbumCoverDataUrl('Hyperdrive', '#f59e0b', '#1e293b'), href: '/track/4', isPlaying: false }
  ];

  let spotifyTrackIdx = 0;
  let spotifyElapsedSec = 42;
  const spotifyDurationSec = 222;
  let spotifyState: SpotifySnapshot = {
    active: false,
    authenticated: true,
    needsLogin: false,
    classicUi: false,
    isPlaying: false,
    isLiked: true,
    shuffle: false,
    repeatMode: 'off',
    volume: 76,
    trackTitle: spotifyTracks[0].title,
    artistName: spotifyTracks[0].artist,
    albumName: spotifyTracks[0].album,
    coverUrl: spotifyTracks[0].coverUrl,
    elapsedText: '0:42',
    durationText: '3:42',
    progressPct: 19,
    activeCollectionTitle: spotifyCollections[0].title,
    collections: spotifyCollections,
    tracks: spotifyTracks,
    lyricsLines: [
      'Signal locked on the living room screen',
      'Neon glow across the dark skyline',
      'Hold the line as the bass drops deep',
      'Cruising past midnight at 120 frames'
    ],
    activeLyricIndex: 1,
    activeView: 'playlists',
    searchQuery: '',
    devices: [
      { id: 'sp-dev-tv', name: 'LG OLED TV', active: true },
      { id: 'sp-dev-pc', name: 'This PC', active: false },
      { id: 'sp-dev-phone', name: 'Living Room Phone', active: false }
    ],
    activeDeviceName: 'LG OLED TV'
  };

  const formatTime = (sec: number): string => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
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
      progressPct: Math.min(100, Math.round((spotifyElapsedSec / spotifyDurationSec) * 100)),
      tracks: spotifyTracks.map((t, i) => ({ ...t, isPlaying: i === spotifyTrackIdx && spotifyState.isPlaying })),
      activeLyricIndex: Math.floor((spotifyElapsedSec / spotifyDurationSec) * 4) % 4
    };
    window.__COUCHCORD_SPOTIFY_SYNC__?.({ ...spotifyState });
  };

  const showNowPlayingToast = () => {
    if (!settings.spotifyNowPlayingToast || !spotifyState.active) return;
    window.__COUCHCORD_HUD_EVENT__?.({
      kind: 'toast',
      title: `♪ ${spotifyState.trackTitle}`,
      subtitle: `Spotify • ${spotifyState.artistName}`,
      tone: 'green'
    });
  };

  // Subtle web-only restore dock visible only when HUD is dismissed to PIP_VOICE / HIDDEN
  let restoreDockEl: HTMLDivElement | null = null;
  function renderWebRestoreDock(): void {
    const showDock = hudState.mode === 'PIP_VOICE' || hudState.mode === 'HIDDEN';
    if (!showDock) {
      if (restoreDockEl) {
        restoreDockEl.remove();
        restoreDockEl = null;
      }
      return;
    }
    if (!restoreDockEl) {
      restoreDockEl = document.createElement('div');
      restoreDockEl.id = 'couchcord-web-restore-dock';
      restoreDockEl.style.cssText =
        'position:fixed;bottom:20px;right:20px;z-index:99999;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(13,17,28,0.9);border:1px solid rgba(99,102,241,0.45);box-shadow:0 12px 32px rgba(0,0,0,0.55);backdrop-filter:blur(14px);font-family:Segoe UI,system-ui,sans-serif;font-size:13px;color:#f8fafc;';
      restoreDockEl.innerHTML = `
        <span style="font-weight:800;color:#c7d2fe;">CouchCord ${hudState.mode === 'PIP_VOICE' ? 'PiP' : 'Tray'}</span>
        <button type="button" data-cc-web-open-hud style="background:#5865F2;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">Open HUD (Ctrl+Alt+Shift+D)</button>
        <button type="button" data-cc-web-open-osk style="background:rgba(255,255,255,0.1);color:#fff;border:1px solid rgba(255,255,255,0.16);border-radius:8px;padding:6px 10px;font-weight:700;cursor:pointer;">OSK (Ctrl+Alt+Shift+K)</button>
      `;
      restoreDockEl.querySelector('[data-cc-web-open-hud]')?.addEventListener('click', () => {
        hudState = { ...hudState, mode: 'HUD_ACTIVE', paintGeneration: (hudState.paintGeneration || 0) + 1 };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
      });
      restoreDockEl.querySelector('[data-cc-web-open-osk]')?.addEventListener('click', () => {
        hudState = { ...hudState, mode: 'OSK_ONLY', paintGeneration: (hudState.paintGeneration || 0) + 1 };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
      });
      document.body.appendChild(restoreDockEl);
    } else {
      const label = restoreDockEl.querySelector('span');
      if (label) {
        label.textContent = `CouchCord ${hudState.mode === 'PIP_VOICE' ? 'PiP' : 'Tray'}`;
      }
    }
  }

  // Periodic background timers for live feel (speaking pulse, Spotify progress, PiP telemetry)
  window.setInterval(() => {
    if (connectedVcId || connectedDmCallId) {
      selfSpeaking = !selfMuted && Math.random() > 0.45;
      const vc = voiceChannels.find((c) => c.id === connectedVcId);
      if (vc) {
        vc.members.forEach((m) => {
          if (!m.muted) m.isSpeaking = Math.random() > 0.4;
        });
      }
      if (hudState.mode === 'PIP_VOICE' && settings.pipPerfOverlay) {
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
  }, 1000);

  const toggleHudMode = () => {
    const nextMode: HudMode =
      hudState.mode === 'HUD_ACTIVE' ? (hudState.inVoice ? 'PIP_VOICE' : 'HIDDEN') : 'HUD_ACTIVE';
    hudState = { ...hudState, mode: nextMode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
    window.__COUCHCORD_SYNC__?.({ ...hudState });
    renderWebRestoreDock();
  };

  // Global hotkeys matching desktop Tauri bindings
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.altKey && e.shiftKey) {
      const k = e.key.toUpperCase();
      if (k === 'D') {
        e.preventDefault();
        toggleHudMode();
      } else if (k === 'K') {
        e.preventDefault();
        const nextMode: HudMode =
          hudState.mode === 'OSK_ONLY' ? (hudState.inVoice ? 'PIP_VOICE' : 'HIDDEN') : 'OSK_ONLY';
        hudState = { ...hudState, mode: nextMode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
      } else if (k === 'M') {
        e.preventDefault();
        window.__COUCHCORD_TOGGLE_MUTE__?.();
      }
    }
  });

  // Poll PS/Home (button 16) + Triangle/Y (button 3) chord directly in browser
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

  // Tauri IPC Shim
  const invoke = async <T = unknown>(cmd: string, args: Record<string, unknown> = {}): Promise<T> => {
    switch (cmd) {
      case 'get_couchcord_state':
        return { ...hudState } as T;
      case 'set_hud_mode': {
        const mode = (args.mode as HudMode) || 'HUD_ACTIVE';
        hudState = { ...hudState, mode, paintGeneration: (hudState.paintGeneration || 0) + 1 };
        renderWebRestoreDock();
        return { ...hudState } as T;
      }
      case 'toggle_classic_ui': {
        hudState = {
          ...hudState,
          classicUi: Boolean(args.enabled),
          paintGeneration: (hudState.paintGeneration || 0) + 1
        };
        return { ...hudState } as T;
      }
      case 'toggle_hud_maximize': {
        hudState = { ...hudState, isMaximized: !hudState.isMaximized };
        return { ...hudState } as T;
      }
      case 'set_voice_state': {
        hudState = { ...hudState, inVoice: Boolean(args.inVoice) };
        return { ...hudState } as T;
      }
      case 'overlay_paint_ready':
        return undefined as T;
      case 'quit_app': {
        hudState = { ...hudState, mode: 'HIDDEN' };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
        return undefined as T;
      }
      case 'get_app_settings':
        return { ...settings } as T;
      case 'set_bg_opacity':
        settings.bgOpacity = Number(args.bgOpacity ?? settings.bgOpacity);
        savePersistedSettings(settings);
        return undefined as T;
      case 'set_ram_settings':
        settings.ramSaver = Boolean(args.ramSaver);
        settings.ecoSuspendMinutes = Number(args.ecoSuspendMinutes ?? settings.ecoSuspendMinutes);
        savePersistedSettings(settings);
        return undefined as T;
      case 'set_auto_osk_enabled':
        settings.autoOsk = Boolean(args.enabled);
        savePersistedSettings(settings);
        return settings.autoOsk as T;
      case 'set_spotify_settings':
        settings.spotifyNowPlayingToast = Boolean(args.nowPlayingToast);
        settings.spotifyAutoUnloadMinutes = Number(args.autoUnloadMinutes ?? 10);
        savePersistedSettings(settings);
        return undefined as T;
      case 'set_pip_perf_overlay':
        settings.pipPerfOverlay = Boolean(args.enabled);
        savePersistedSettings(settings);
        return settings.pipPerfOverlay as T;
      case 'set_voice_ducking_enabled':
        settings.voiceDucking = Boolean(args.enabled);
        savePersistedSettings(settings);
        return settings.voiceDucking as T;
      case 'set_voice_ducking_active':
        return undefined as T;
      case 'set_disable_update_prompts':
        settings.disableUpdatePrompts = Boolean(args.disabled);
        savePersistedSettings(settings);
        return settings.disableUpdatePrompts as T;
      case 'complete_onboarding':
        settings.onboardingCompleted = true;
        savePersistedSettings(settings);
        return undefined as T;
      case 'get_system_snapshot':
        return getSystemSnapshot() as T;
      case 'set_default_audio_device': {
        const id = String(args.id || '');
        if (id.startsWith('in-')) defaultInputId = id;
        else defaultOutputId = id;
        return undefined as T;
      }
      case 'set_preferred_audio_device': {
        const id = (args.id as string | null) ?? null;
        if (args.isInput) {
          preferredInputId = id;
          settings.preferredAudioInputId = id;
        } else {
          preferredOutputId = id;
          settings.preferredAudioOutputId = id;
        }
        savePersistedSettings(settings);
        return undefined as T;
      }
      case 'restore_preferred_audio':
        if (preferredOutputId) defaultOutputId = preferredOutputId;
        if (preferredInputId) defaultInputId = preferredInputId;
        return 'Restored preferred output & input routing' as T;
      case 'set_audio_hijack_guard':
        audioHijackGuard = Boolean(args.enabled);
        settings.audioHijackGuard = audioHijackGuard;
        savePersistedSettings(settings);
        return undefined as T;
      case 'set_endpoint_volume':
        if (args.isInput) defaultInputVolume = Number(args.percent ?? 100);
        else defaultOutputVolume = Number(args.percent ?? 100);
        return undefined as T;
      case 'set_endpoint_mute':
        if (args.isInput) defaultInputMuted = Boolean(args.muted);
        else defaultOutputMuted = Boolean(args.muted);
        return undefined as T;
      case 'set_app_session_volume': {
        const pid = Number(args.pid);
        const pct = Number(args.percent ?? 100);
        const s = appSessions.find((item) => item.pid === pid);
        if (s) s.volume = pct;
        return pct as T;
      }
      case 'set_app_session_mute': {
        const pid = Number(args.pid);
        const muted = Boolean(args.muted);
        const s = appSessions.find((item) => item.pid === pid);
        if (s) s.muted = muted;
        return muted as T;
      }
      case 'set_game_chat_balance':
        return undefined as T;
      case 'set_bluetooth_enabled':
        btEnabled = Boolean(args.enabled);
        return undefined as T;
      case 'toggle_bluetooth_device': {
        const id = String(args.id || '');
        const connect = Boolean(args.connect);
        const dev = btDevices.find((d) => d.id === id);
        if (dev) dev.connected = connect;
        return (dev ? `${dev.name} ${connect ? 'connected' : 'disconnected'}` : 'Updated Bluetooth device') as T;
      }
      case 'disconnect_controller':
        if (btDevices[0]) btDevices[0].connected = false;
        return 1 as T;
      case 'set_wifi_enabled':
        wifiEnabled = Boolean(args.enabled);
        return undefined as T;
      case 'connect_wifi': {
        const ssid = String(args.ssid || '');
        wifiNetworks.forEach((n) => {
          n.connected = n.ssid === ssid;
        });
        return `Connected to ${ssid}` as T;
      }
      case 'set_display_hdr':
        displayState.hdrEnabled = Boolean(args.enabled);
        return { ...displayState } as T;
      case 'set_display_mode':
        displayState.width = Number(args.width ?? displayState.width);
        displayState.height = Number(args.height ?? displayState.height);
        displayState.refreshHz = Number(args.refreshHz ?? displayState.refreshHz);
        return { ...displayState } as T;
      case 'get_display_devices':
        return displayDevices.map((d) => ({ ...d, availableRates: [...(d.availableRates ?? [])] })) as T;
      case 'set_primary_display': {
        const targetName = String(args.deviceName || '');
        const found = displayDevices.find((d) => d.deviceName === targetName);
        if (found) {
          displayDevices = displayDevices.map((d) => ({
            ...d,
            isPrimary: d.deviceName === targetName
          }));
          displayState.name = found.friendlyName;
          displayState.width = found.width;
          displayState.height = found.height;
          displayState.refreshHz = found.refreshHz;
          displayState.availableRates = [...(found.availableRates ?? [])];
          displayState.hdrSupported = Boolean(found.hdrSupported);
          displayState.hdrEnabled = Boolean(found.hdrEnabled);
        }
        return { ...displayState } as T;
      }
      case 'set_display_mode_for': {
        const targetName = String(args.deviceName || '');
        const w = Number(args.width ?? 0);
        const h = Number(args.height ?? 0);
        const hz = Number(args.refreshHz ?? 60);
        displayDevices = displayDevices.map((d) =>
          d.deviceName === targetName
            ? { ...d, width: w || d.width, height: h || d.height, refreshHz: hz || d.refreshHz }
            : d
        );
        const primary = displayDevices.find((d) => d.isPrimary);
        if (primary) {
          displayState.width = primary.width;
          displayState.height = primary.height;
          displayState.refreshHz = primary.refreshHz;
        }
        return { ...displayState } as T;
      }
      case 'confirm_display_mode':
        return undefined as T;
      case 'trim_ram_now': {
        const freed = Math.max(12, Math.round(ramMb * 0.24));
        ramMb = Math.max(96, ramMb - freed);
        return freed as T;
      }
      case 'set_autostart_enabled':
        autostartEnabled = Boolean(args.enabled);
        return autostartEnabled as T;
      case 'resync_ds4windows':
        return true as T;
      case 'set_air_mouse_enabled':
        simAirMouseActive = Boolean(args.enabled);
        return simAirMouseActive as T;
      case 'get_native_controller_state':
        return getSimulatedPad() as T;
      case 'get_native_controller_states':
        return [getSimulatedPad()] as T;
      case 'dispatch_couch_action':
        return undefined as T;
      case 'set_controller_stream_active': {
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
        return undefined as T;
      }
      case 'set_gyro_settings':
        settings.gyroSensitivity = Number(args.sensitivity ?? settings.gyroSensitivity ?? 1.0);
        settings.gyroInvertY = Boolean(args.invertY);
        savePersistedSettings(settings);
        return {
          sensitivity: settings.gyroSensitivity,
          deadzone: 38,
          invertY: settings.gyroInvertY,
          biasX: settings.gyroBiasX ?? 0,
          biasY: settings.gyroBiasY ?? 0,
          biasZ: settings.gyroBiasZ ?? 0
        } as T;
      case 'calibrate_gyro_zero':
        simGyroBiasX = 12;
        simGyroBiasY = -8;
        simGyroBiasZ = 5;
        settings.gyroBiasX = simGyroBiasX;
        settings.gyroBiasY = simGyroBiasY;
        settings.gyroBiasZ = simGyroBiasZ;
        savePersistedSettings(settings);
        return {
          sensitivity: settings.gyroSensitivity ?? 1.0,
          deadzone: 38,
          invertY: Boolean(settings.gyroInvertY),
          biasX: simGyroBiasX,
          biasY: simGyroBiasY,
          biasZ: simGyroBiasZ
        } as T;
      case 'set_display_calibration':
        settings.tvSafeZonePct = Number(args.tvSafeZonePct ?? 0);
        settings.uiScalePct = Number(args.uiScalePct ?? 100);
        savePersistedSettings(settings);
        return undefined as T;
      case 'set_couch_shell_mode':
        settings.couchShellMode = Boolean(args.enabled);
        savePersistedSettings(settings);
        return settings.couchShellMode as T;
      case 'exit_to_desktop':
        hudState = { ...hudState, mode: 'HIDDEN' };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
        return undefined as T;
      case 'enter_couch_shell':
        hudState = { ...hudState, mode: 'HUD_ACTIVE', isMaximized: true };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        return undefined as T;
      case 'focus_app_window': {
        const hwnd = Number(args.hwnd);
        const app = runningApps.find((a) => a.hwnd === hwnd);
        return `Focused ${app?.title || 'window'}` as T;
      }
      case 'close_app_window': {
        const hwnd = Number(args.hwnd);
        const idx = runningApps.findIndex((a) => a.hwnd === hwnd);
        const title = idx >= 0 ? runningApps[idx].title : 'App';
        if (idx >= 0) runningApps.splice(idx, 1);
        return `Closed ${title}` as T;
      }
      case 'launch_or_focus_playnite':
        launchers[0].running = true;
        return 'Playnite Fullscreen focused' as T;
      case 'launch_or_focus_launcher': {
        const id = String(args.id || '');
        const l = launchers.find((item) => item.id === id);
        if (l) {
          l.running = true;
          l.hwnd = l.hwnd || 105;
        }
        return `${l?.name || id} focused` as T;
      }
      case 'refocus_active_game':
        return `Returned to ${runningApps[0]?.title || 'Desktop'}` as T;
      case 'force_kill_active_game': {
        const game = runningApps.find((a) => a.isGame);
        if (game) {
          const idx = runningApps.indexOf(game);
          runningApps.splice(idx, 1);
          const libEntry = gameLibrary.find((g) => g.hwnd === game.hwnd);
          if (libEntry) {
            libEntry.isRunning = false;
            libEntry.hwnd = null;
          }
          return `Terminated ${game.title}` as T;
        }
        return 'No active game running' as T;
      }
      case 'system_power_action':
        return `Simulated ${String(args.action || 'sleep')} command (web preview)` as T;
      case 'send_external_text':
        window.__COUCHCORD_HUD_EVENT__?.({
          kind: 'toast',
          title: 'External Text Sent',
          subtitle: String(args.text || ''),
          tone: 'green'
        });
        return undefined as T;
      case 'get_game_library':
        return gameLibrary.map((g) => ({ ...g })) as T;
      case 'get_game_profile': {
        const gameId = String(args.gameId || args.game_id || '');
        const existing = gameProfiles.get(gameId);
        return (existing ? { ...existing } : null) as T;
      }
      case 'save_game_profile': {
        const profile = (args.profile || {}) as Record<string, any>;
        const gameId = String(profile.gameId || profile.game_id || '');
        if (gameId) {
          gameProfiles.set(gameId, { ...profile, gameId });
        }
        return undefined as T;
      }
      case 'get_game_covers': {
        const ids = Array.isArray(args.ids) ? (args.ids as string[]) : [];
        const out: Record<string, string> = {};
        ids.forEach((id) => {
          if (gameCoverMap[id]) out[id] = gameCoverMap[id];
        });
        return out as T;
      }
      case 'browse_game_directory': {
        const rawPath = String(args.path || 'C:\\Games');
        const normalized = rawPath.replace(/\//g, '\\').replace(/\\+$/, '') || 'C:\\Games';
        const quickRoots = [
          { label: 'Games (C:\\Games)', path: 'C:\\Games' },
          { label: 'Program Files (x86)', path: 'C:\\Program Files (x86)' },
          { label: 'Downloads', path: 'C:\\Users\\CouchGamer\\Downloads' }
        ];
        const tree: Record<string, DirectoryListing> = {
          'C:\\Games': {
            currentPath: 'C:\\Games',
            parentPath: 'C:\\',
            quickRoots,
            entries: [
              { name: 'Hollow Knight', path: 'C:\\Games\\Hollow Knight', isDir: true, isLaunchable: false },
              { name: 'RetroArch', path: 'C:\\Games\\RetroArch', isDir: true, isLaunchable: false },
              { name: 'Celeste', path: 'C:\\Games\\Celeste', isDir: true, isLaunchable: false },
              { name: 'Hades Launcher.lnk', path: 'C:\\Games\\Hades Launcher.lnk', isDir: false, isLaunchable: true }
            ]
          },
          'C:\\Games\\Hollow Knight': {
            currentPath: 'C:\\Games\\Hollow Knight',
            parentPath: 'C:\\Games',
            quickRoots,
            entries: [
              { name: 'hollow_knight_Data', path: 'C:\\Games\\Hollow Knight\\hollow_knight_Data', isDir: true, isLaunchable: false },
              { name: 'hollow_knight.exe', path: 'C:\\Games\\Hollow Knight\\hollow_knight.exe', isDir: false, isLaunchable: true }
            ]
          },
          'C:\\Games\\RetroArch': {
            currentPath: 'C:\\Games\\RetroArch',
            parentPath: 'C:\\Games',
            quickRoots,
            entries: [
              { name: 'retroarch.exe', path: 'C:\\Games\\RetroArch\\retroarch.exe', isDir: false, isLaunchable: true }
            ]
          },
          'C:\\Games\\Celeste': {
            currentPath: 'C:\\Games\\Celeste',
            parentPath: 'C:\\Games',
            quickRoots,
            entries: [
              { name: 'Celeste.exe', path: 'C:\\Games\\Celeste\\Celeste.exe', isDir: false, isLaunchable: true }
            ]
          },
          'C:\\Program Files (x86)': {
            currentPath: 'C:\\Program Files (x86)',
            parentPath: 'C:\\',
            quickRoots,
            entries: [
              { name: 'Steam', path: 'C:\\Program Files (x86)\\Steam', isDir: true, isLaunchable: false },
              { name: 'Minecraft Launcher', path: 'C:\\Program Files (x86)\\Minecraft Launcher', isDir: true, isLaunchable: false }
            ]
          },
          'C:\\Users\\CouchGamer\\Downloads': {
            currentPath: 'C:\\Users\\CouchGamer\\Downloads',
            parentPath: 'C:\\Users\\CouchGamer',
            quickRoots,
            entries: [
              { name: 'Palworld-Win64.exe', path: 'C:\\Users\\CouchGamer\\Downloads\\Palworld-Win64.exe', isDir: false, isLaunchable: true }
            ]
          }
        };
        const matched = tree[normalized] || {
          currentPath: normalized,
          parentPath: normalized.includes('\\') ? normalized.slice(0, normalized.lastIndexOf('\\')) || 'C:\\' : null,
          quickRoots,
          entries: [
            { name: 'Games', path: 'C:\\Games', isDir: true, isLaunchable: false },
            { name: 'Game.exe', path: `${normalized}\\Game.exe`, isDir: false, isLaunchable: true }
          ]
        };
        return matched as T;
      }
      case 'add_custom_game': {
        const exePath = String(args.exePath || '').trim();
        const fileName = exePath.split(/[/\\]/).pop() || 'Custom Game.exe';
        const stem = fileName.replace(/\.(exe|lnk|url|bat|cmd)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Custom Game';
        const title = (typeof args.title === 'string' && args.title.trim()) ? args.title.trim() : stem;
        const id = `custom-${Date.now()}`;
        const cover = makeCoverDataUrl(title, '#f59e0b', '#1e1b4b');
        gameCoverMap[id] = cover;
        const entry: GameLibraryEntry = {
          id,
          title,
          store: 'Custom',
          launchUri: exePath,
          lastPlayed: Date.now(),
          isRunning: false,
          hwnd: null,
          hasCover: true,
          removable: true
        };
        gameLibrary.unshift(entry);
        return { ...entry } as T;
      }
      case 'remove_custom_game': {
        const id = String(args.id || '');
        const idx = gameLibrary.findIndex((g) => g.id === id);
        if (idx >= 0) gameLibrary.splice(idx, 1);
        delete gameCoverMap[id];
        return undefined as T;
      }
      case 'refresh_game_cover': {
        const id = String(args.id || '');
        const g = gameLibrary.find((item) => item.id === id);
        if (!g) return null as T;
        const cover = gameCoverMap[id] || makeCoverDataUrl(g.title, '#6366f1', '#0f172a');
        gameCoverMap[id] = cover;
        g.hasCover = true;
        return cover as T;
      }
      case 'launch_game': {
        const uri = String(args.launchUri || '');
        const game = gameLibrary.find((g) => g.launchUri === uri);
        if (game) {
          game.isRunning = true;
          game.hwnd = game.hwnd || 200 + gameLibrary.indexOf(game);
          if (!runningApps.some((a) => a.hwnd === game.hwnd)) {
            runningApps.unshift({
              hwnd: game.hwnd,
              pid: 9000 + gameLibrary.indexOf(game),
              title: game.title,
              exeName: `${game.title.replace(/\s+/g, '')}.exe`,
              isGame: true
            });
          }
        }
        return `Launched ${game?.title || uri}` as T;
      }
      case 'spotify_launch': {
        spotifyState.active = true;
        spotifyState.authenticated = true;
        spotifyState.needsLogin = false;
        spotifyState.isPlaying = true;
        syncSpotifyUi();
        showNowPlayingToast();
        return { ...spotifyState } as T;
      }
      case 'spotify_open_login': {
        spotifyState.active = true;
        spotifyState.authenticated = true;
        spotifyState.needsLogin = false;
        spotifyState.classicUi = false;
        syncSpotifyUi();
        return { ...spotifyState } as T;
      }
      case 'spotify_unload':
        spotifyState.active = false;
        spotifyState.isPlaying = false;
        return undefined as T;
      case 'spotify_get_state':
        return { ...spotifyState } as T;
      case 'spotify_set_classic':
        spotifyState.classicUi = Boolean(args.enabled);
        return { ...spotifyState } as T;
      case 'spotify_control': {
        const action = String(args.action || '');
        const cmd = action.replace(/_/g, '-');
        const val = typeof args.value === 'string' ? args.value : '';
        const num = typeof args.num === 'number' ? args.num : null;
        spotifyState.active = true;
        if (action === 'fetch-devices') {
          syncSpotifyUi();
          return undefined as T;
        }
        if (action === 'select-device' && val) {
          const want = val.trim().toLowerCase();
          const devices = spotifyState.devices || [];
          const found =
            devices.find((d) => d.name.toLowerCase() === want) ||
            devices.find((d) => d.name.toLowerCase().includes(want));
          if (!found) return undefined as T;
          spotifyState.devices = devices.map((d) => ({
            ...d,
            active: d.name === found.name
          }));
          spotifyState.activeDeviceName = found.name;
          syncSpotifyUi();
          return undefined as T;
        }
        if (cmd === 'toggle-play' || cmd === 'play-pause') {
          spotifyState.isPlaying = !spotifyState.isPlaying;
          if (spotifyState.isPlaying) showNowPlayingToast();
        } else if (cmd === 'play-context') {
          spotifyState.isPlaying = true;
          showNowPlayingToast();
        } else if (action === 'next') {
          spotifyTrackIdx = (spotifyTrackIdx + 1) % spotifyTracks.length;
          spotifyElapsedSec = 0;
          spotifyState.isPlaying = true;
          syncSpotifyUi();
          showNowPlayingToast();
          return undefined as T;
        } else if (action === 'prev') {
          spotifyTrackIdx = (spotifyTrackIdx - 1 + spotifyTracks.length) % spotifyTracks.length;
          spotifyElapsedSec = 0;
          spotifyState.isPlaying = true;
          syncSpotifyUi();
          showNowPlayingToast();
          return undefined as T;
        } else if (action === 'shuffle') {
          spotifyState.shuffle = !spotifyState.shuffle;
        } else if (action === 'repeat') {
          const order = ['off', 'context', 'track'];
          spotifyState.repeatMode = order[(order.indexOf(spotifyState.repeatMode) + 1) % order.length];
        } else if (cmd === 'toggle-like' || cmd === 'like') {
          spotifyState.isLiked = !spotifyState.isLiked;
        } else if ((cmd === 'set-volume' || cmd === 'volume') && num !== null) {
          spotifyState.volume = Math.max(0, Math.min(100, num));
        } else if (action === 'seek' && num !== null) {
          spotifyElapsedSec = Math.round((Math.max(0, Math.min(100, num)) / 100) * spotifyDurationSec);
        } else if ((cmd === 'set-view' || cmd === 'view') && val) {
          spotifyState.activeView = val;
        } else if (action === 'search') {
          spotifyState.searchQuery = val;
          spotifyState.activeView = 'search';
        } else if (cmd === 'play-track' && (val || num !== null)) {
          const idx = val
            ? spotifyTracks.findIndex((t) => t.id === val || t.href === val || t.title === val)
            : Number(num);
          if (Number.isInteger(idx) && idx >= 0 && idx < spotifyTracks.length) {
            spotifyTrackIdx = idx;
            spotifyElapsedSec = 0;
            spotifyState.isPlaying = true;
            syncSpotifyUi();
            showNowPlayingToast();
            return undefined as T;
          }
        } else if ((cmd === 'play-collection' || cmd === 'open-collection') && val) {
          spotifyCollections.forEach((c) => {
            c.isActive = c.id === val || c.href === val;
            if (c.isActive) spotifyState.activeCollectionTitle = c.title;
          });
          spotifyState.activeView = 'playlists';
        }
        syncSpotifyUi();
        return undefined as T;
      }
      case 'get_controller_studio_store':
        return structuredClone(controllerStore) as T;
      case 'save_controller_studio_store': {
        if (args.store && typeof args.store === 'object') {
          controllerStore = structuredClone(args.store as ControllerStudioStore);
          syncDriverPreviewFromStore();
        }
        return structuredClone(controllerStore) as T;
      }
      case 'get_driver_status':
        syncDriverPreviewFromStore();
        return { ...driverStatus } as T;
      case 'install_virtual_drivers': {
        const target = String(args.target || 'both');
        if (target === 'vigem' || target === 'both') {
          driverStatus.vigemInstalled = true;
          driverStatus.vigemVersionNote = 'ViGEmBus v1.22 Ready';
        }
        if (target === 'hidhide' || target === 'both') {
          driverStatus.hidhideInstalled = true;
          driverStatus.hidhideNote = 'HidHide v1.5 Ready';
        }
        syncDriverPreviewFromStore();
        return `Installed ${target} virtual controller driver stack (preview)` as T;
      }
      case 'test_virtual_driver': {
        const mode = String(args.mode || 'virtual_x360');
        return `Virtual ${mode === 'virtual_ds4' ? 'DualShock 4' : 'Xbox 360'} pad test passed (preview)` as T;
      }
      case 'test_controller_rumble': {
        simRumbleLeft = Number(args.left ?? 180);
        simRumbleRight = Number(args.right ?? 180);
        simRumbleUntil = Date.now() + 360;
        return undefined as T;
      }
      case 'scan_ds4windows_profiles':
        return mockDs4Xmls.map((item) => ({ ...item })) as T;
      case 'import_ds4windows_profiles': {
        const selected = Array.isArray(args.selectedPaths) ? (args.selectedPaths as string[]) : null;
        const targets = selected ? mockDs4Xmls.filter((x) => selected.includes(x.filePath)) : mockDs4Xmls;
        const importedProfiles: ControllerProfile[] = [];
        targets.forEach((item, idx) => {
          const id = `ds4-${Date.now()}-${idx}`;
          const prof: ControllerProfile = {
            ...makeDefaultProfiles()[1],
            id,
            name: `${item.name} (DS4W)`,
            outputMode: item.outputMode
          };
          controllerStore.profiles.push(prof);
          importedProfiles.push(prof);
        });
        const importedAutoRules: AutoProfileRule[] = [];
        const res: Ds4ImportResult = {
          importedProfiles,
          importedAutoRules,
          skippedNotes: []
        };
        return res as T;
      }
      case 'inspect_uninstall_plan': {
        const plan: UninstallPlanSummary = {
          hasInstaller: true,
          installerKind: 'NSIS Uninstaller',
          vigemInstalled: driverStatus.vigemInstalled,
          hidhideInstalled: driverStatus.hidhideInstalled,
          dataDirs: [
            '%LOCALAPPDATA%\\CouchCord',
            '%LOCALAPPDATA%\\com.couchcord.app',
            '%APPDATA%\\CouchCord'
          ],
          autostartTaskPresent: autostartEnabled,
          ds4ProfileSynced: true
        };
        return plan as T;
      }
      case 'execute_complete_uninstall': {
        const removeDrivers = Boolean(args.removeDrivers);
        if (removeDrivers) {
          driverStatus.vigemInstalled = false;
          driverStatus.hidhideInstalled = false;
        }
        driverStatus.hidhideActive = false;
        driverStatus.virtualTargetConnected = false;
        hudState = { ...hudState, mode: 'HIDDEN' };
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        renderWebRestoreDock();
        return `Clean uninstall triggered${removeDrivers ? ' (including virtual drivers)' : ''}` as T;
      }
      case 'take_screenshot': {
        const ts = Date.now();
        const fileName = `shot_${ts}.png`;
        const item: CaptureItem = {
          id: `shot-${ts}`,
          path: `C:\\Videos\\CouchCord\\${fileName}`,
          fileName,
          kind: 'screenshot',
          sizeBytes: 2150400,
          durationSec: null,
          createdAtMs: ts
        };
        mockCaptures = [item, ...mockCaptures];
        return item as T;
      }
      case 'list_captures':
        return mockCaptures.map((c) => ({ ...c })) as T;
      case 'read_capture_bytes':
        return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer as T;
      case 'delete_capture': {
        const path = String(args.path || '');
        mockCaptures = mockCaptures.filter((c) => c.path !== path);
        return null as T;
      }
      case 'trim_capture': {
        const path = String(args.path || '');
        const startSec = Math.max(0, Number(args.startSec ?? 0));
        const endSec = Math.max(startSec + 1, Number(args.endSec ?? 15));
        const dur = Math.round(endSec - startSec);
        const ts = Date.now();
        const base = path.split(/[/\\]/).pop() || 'clip.mp4';
        const fileName = `trim_${dur}s_${base}`;
        const trimmed: CaptureItem = {
          id: `trim-${ts}`,
          path: `C:\\Videos\\CouchCord\\trim_${ts}_${base}`,
          fileName,
          kind: 'clip',
          sizeBytes: Math.max(512000, dur * 650000),
          durationSec: dur,
          createdAtMs: ts
        };
        mockCaptures = [trimmed, ...mockCaptures];
        return trimmed as T;
      }
      case 'get_replay_status':
        return { ...mockReplayStatus } as T;
      case 'start_replay_buffer': {
        const seconds = Math.max(30, Math.min(600, Number(args.seconds ?? 300)));
        mockReplayStatus = {
          ...mockReplayStatus,
          running: true,
          bufferSeconds: seconds,
          bufferedSeconds: seconds,
          nativeAvailable: true,
          encoder: 'native-hardware-h264'
        };
        return { ...mockReplayStatus } as T;
      }
      case 'stop_replay_buffer':
        mockReplayStatus = { ...mockReplayStatus, running: false };
        return { ...mockReplayStatus } as T;
      case 'save_replay_now': {
        const seconds = Math.max(1, Number(args.seconds ?? mockReplayStatus.bufferSeconds));
        const ts = Date.now();
        const fileName = `replay_${seconds}s_${String(ts).slice(-4)}.mp4`;
        const item: CaptureItem = {
          id: `replay-${ts}`,
          path: `C:\\Videos\\CouchCord\\replay_${ts}_${seconds}s.mp4`,
          fileName,
          kind: 'clip',
          sizeBytes: seconds * 820000,
          durationSec: seconds,
          createdAtMs: ts
        };
        mockReplayStatus = { ...mockReplayStatus, lastSavedPath: item.path };
        mockCaptures = [item, ...mockCaptures];
        return item as T;
      }
      case 'get_capture_settings':
        return { ...mockCaptureSettings } as T;
      case 'save_capture_settings': {
        const next = args.settings as Partial<CaptureSettings> | undefined;
        if (next) {
          mockCaptureSettings = { ...mockCaptureSettings, ...next };
          mockReplayStatus = {
            ...mockReplayStatus,
            engine: mockCaptureSettings.engine,
            bufferSeconds: mockCaptureSettings.bufferSeconds
          };
        }
        return { ...mockCaptureSettings } as T;
      }
      case 'get_capture_stream_url': {
        return null as T;
      }
      case 'open_external_url':
        return { ok: true, message: `Opened ${String(args.url || '')} (preview)` } as T;
      case 'get_power_plan':
        return mockPowerPlan as T;
      case 'set_power_plan': {
        const plan = String(args.plan || 'balanced');
        if (plan === 'silent' || plan === 'balanced' || plan === 'turbo') {
          mockPowerPlan = plan;
        }
        return mockPowerPlan as T;
      }
      case 'suspend_game_process': {
        const pid = Number(args.pid ?? 0);
        if (pid > 0) mockSuspendedPids.add(pid);
        return (pid > 0) as T;
      }
      case 'resume_game_process': {
        const pid = Number(args.pid ?? 0);
        if (pid > 0) mockSuspendedPids.delete(pid);
        return (pid > 0) as T;
      }
      case 'get_suspended_pids':
        return Array.from(mockSuspendedPids) as T;
      case 'get_couch_audio_settings':
        return { ...mockCouchAudio } as T;
      case 'save_couch_audio_settings': {
        const next = args.settings as Partial<CouchAudioSettings> | undefined;
        if (next) {
          mockCouchAudio = { ...mockCouchAudio, ...next };
        }
        return { ...mockCouchAudio } as T;
      }
      case 'apply_couch_audio_profile': {
        const profile = String(args.profile || 'avr_surround') as CouchAudioProfile;
        if (profile === 'late_night_headset') {
          mockCouchAudio = { ...mockCouchAudio, activeProfile: profile, eqPreset: 'cinema_night', sidetoneEnabled: true, noiseGatePct: 35 };
        } else if (profile === 'coop_split') {
          mockCouchAudio = { ...mockCouchAudio, activeProfile: profile, eqPreset: 'voice_clarity', sidetoneEnabled: false };
        } else {
          mockCouchAudio = { ...mockCouchAudio, activeProfile: 'avr_surround', eqPreset: 'flat', sidetoneEnabled: false };
        }
        return { ...mockCouchAudio } as T;
      }
      case 'wake_tv_cec':
        return { ok: true, message: 'HDMI-CEC wake signal dispatched (preview)' } as T;
      case 'export_bug_report':
        return { path: 'C:\\Users\\CouchGamer\\Documents\\CouchCord-bugreport-preview.zip', sizeBytes: 42180 } as T;
      case 'export_backup_bundle':
        return { ok: true, message: 'Backup exported (preview)', path: 'C:\\Users\\CouchGamer\\Documents\\CouchCord-backup-preview.ccbak', sizeBytes: 18420 } as T;
      case 'import_backup_bundle':
        return { ok: true, message: 'Backup bundle restored (preview)' } as T;
      default:
        return null as T;
    }
  };

  let mockCouchAudio: CouchAudioSettings = {
    activeProfile: 'avr_surround',
    sidetoneEnabled: false,
    noiseGatePct: 30,
    eqPreset: 'flat',
    cecEnabled: true
  };
  let mockCaptureSettings: CaptureSettings = {
    engine: 'native_rust',
    bufferSeconds: 300,
    autoDeleteHours: 168,
    maxStorageMb: 2048,
    fps: 30,
    quality: 'balanced',
    gameAudio: true,
    microphone: false,
    autoStart: false
  };
  let mockPowerPlan: PowerPlan = 'balanced';
  let mockReplayStatus: ReplayStatus = {
    running: false,
    bufferSeconds: 300,
    bufferedSeconds: 0,
    engine: 'native_rust',
    nativeAvailable: true,
    hardwareEncoderVerified: true,
    encoder: 'native-hardware-h264',
    lastSavedPath: null,
    message: null
  };
  const mockSuspendedPids = new Set<number>();
  let mockCaptures: CaptureItem[] = [
    {
      id: 'shot-demo-01',
      path: 'C:\\Videos\\CouchCord\\shot_demo_01.png',
      fileName: 'shot_demo_01.png',
      kind: 'screenshot',
      sizeBytes: 1843200,
      durationSec: null,
      createdAtMs: Date.now() - 1000 * 60 * 18
    },
    {
      id: 'replay-demo-60s',
      path: 'C:\\Videos\\CouchCord\\replay_demo_60s.mp4',
      fileName: 'replay_demo_60s.mp4',
      kind: 'clip',
      sizeBytes: 48234496,
      durationSec: 60,
      createdAtMs: Date.now() - 1000 * 60 * 5
    }
  ];

  window.__TAURI_INTERNALS__ = { invoke };

  // Virtual DualSense controller helper for automated & interactive playtesting
  const PAD_BITS: Record<string, number> = {
    cross: 1 << 0,
    circle: 1 << 1,
    square: 1 << 2,
    triangle: 1 << 3,
    l1: 1 << 4,
    r1: 1 << 5,
    l2: 1 << 6,
    r2: 1 << 7,
    share: 1 << 8,
    options: 1 << 9,
    l3: 1 << 10,
    r3: 1 << 11,
    up: 1 << 12,
    down: 1 << 13,
    left: 1 << 14,
    right: 1 << 15,
    ps: 1 << 16,
    guide: 1 << 16
  };
  const emitVirtualPad = (buttons: number) => {
    window.__COUCHCORD_NATIVE_PAD__?.({
      ...getSimulatedPad(),
      buttons
    });
  };
  (window as unknown as Record<string, unknown>).__CC_VIRTUAL_PAD__ = {
    bits: PAD_BITS,
    press: (combo: string | number) => {
      let mask = 0;
      if (typeof combo === 'number') {
        mask = combo;
      } else {
        for (const part of combo.toLowerCase().split('+')) {
          const bit = PAD_BITS[part.trim()];
          if (bit) mask |= bit;
        }
      }
      if ((mask & PAD_BITS.ps) && (mask & PAD_BITS.circle)) {
        simAirMouseActive = !simAirMouseActive;
        void invoke('set_air_mouse_enabled', { enabled: simAirMouseActive });
        window.__COUCHCORD_NATIVE_PAD__?.({
          ...getSimulatedPad(),
          buttons: mask,
          airMouseActive: simAirMouseActive
        });
        window.__COUCHCORD_HUD_EVENT__?.({
          kind: 'toast',
          title: simAirMouseActive ? 'Air Mouse Active' : 'Air Mouse Off',
          subtitle: 'Virtual PS + Circle',
          tone: simAirMouseActive ? 'green' : 'blurple'
        });
        window.setTimeout(() => emitVirtualPad(0), 40);
        return;
      }
      if ((mask & PAD_BITS.ps) && (mask & PAD_BITS.cross)) {
        hudState.mode = 'OVERLAY_ONLY';
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        window.__COUCHCORD_OPEN_OVERLAY__?.('radial', true);
        return;
      }
      if ((mask & PAD_BITS.ps) && (mask & PAD_BITS.options)) {
        hudState.mode = 'OVERLAY_ONLY';
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        window.__COUCHCORD_OPEN_OVERLAY__?.('drawer', true);
        return;
      }
      if ((mask & PAD_BITS.ps) && (mask & PAD_BITS.share)) {
        hudState.mode = 'OVERLAY_ONLY';
        window.__COUCHCORD_SYNC__?.({ ...hudState });
        window.__COUCHCORD_OPEN_OVERLAY__?.('capture', true);
        return;
      }
      if (mask === PAD_BITS.share) {
        window.__COUCHCORD_HUD_EVENT__?.({
          kind: 'toast',
          title: 'Quick Clip Saved (Virtual Share)',
          subtitle: 'replay_quick_60s.mp4',
          tone: 'green'
        });
        return;
      }
      emitVirtualPad(mask);
      window.setTimeout(() => emitVirtualPad(0), 40);
    }
  };
}

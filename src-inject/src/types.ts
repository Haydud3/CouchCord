export type HudMode = 'HUD_ACTIVE' | 'PIP_VOICE' | 'OSK_ONLY' | 'OVERLAY_ONLY' | 'HIDDEN';

export type ConsoleTab =
  | 'hub'
  | 'friends'
  | 'servers'
  | 'games'
  | 'music'
  | 'studio'
  | 'settings';

export type SettingsCategoryId =
  | 'system'
  | 'controller'
  | 'display'
  | 'audio'
  | 'memory'
  | 'wireless'
  | 'profile'
  | 'control';

export interface CouchCordState {
  mode: HudMode;
  inVoice: boolean;
  classicUi: boolean;
  isMaximized?: boolean;
  paintGeneration?: number;
}

export interface TextChannelItem {
  id: string;
  guildId: string;
  name: string;
  active: boolean;
  unread: boolean;
}

export interface RunningAppInfo {
  hwnd: number;
  pid: number;
  title: string;
  exeName: string;
  isGame: boolean;
}

export interface AudioDeviceInfo {
  id: string;
  name: string;
  isDefault: boolean;
  isInput: boolean;
}

export interface BluetoothDeviceInfo {
  id: string;
  name: string;
  connected: boolean;
  category: string;
}

export interface ControllerBatteryInfo {
  name: string;
  kind: string;
  percent: number | null;
  levelLabel: string;
  charging: boolean;
  wired: boolean;
}

export interface LauncherInfo {
  id: string;
  name: string;
  running: boolean;
  hwnd: number | null;
}

export interface DisplaySummary {
  name: string;
  width: number;
  height: number;
  refreshHz: number;
  availableRates: number[];
  scalePercent: number;
  hdrSupported: boolean;
  hdrEnabled: boolean;
}

export interface DisplayDeviceInfo {
  deviceName: string;
  friendlyName: string;
  isPrimary: boolean;
  width: number;
  height: number;
  refreshHz: number;
  availableModes?: Array<[number, number, number]>;
  availableRates?: number[];
  hdrSupported?: boolean;
  hdrEnabled?: boolean;
}

export interface AppSettings {
  ramSaver: boolean;
  ecoSuspendMinutes: number;
  bgOpacity: number;
  autoOsk?: boolean;
  spotifyNowPlayingToast?: boolean;
  spotifyAutoUnloadMinutes?: number;
  preferredAudioOutputId?: string | null;
  preferredAudioInputId?: string | null;
  audioHijackGuard?: boolean;
  onboardingCompleted?: boolean;
  pipPerfOverlay?: boolean;
  voiceDucking?: boolean;
  disableUpdatePrompts?: boolean;
  couchShellMode?: boolean;
  tvSafeZonePct?: number;
  uiScalePct?: number;
  gyroSensitivity?: number;
  gyroInvertY?: boolean;
  gyroBiasX?: number;
  gyroBiasY?: number;
  gyroBiasZ?: number;
}

export interface WifiNetworkInfo {
  ssid: string;
  signal: string;
  connected: boolean;
}

export interface AppAudioSessionInfo {
  pid: number;
  exeName: string;
  displayName: string;
  volume: number;
  muted: boolean;
  isComms: boolean;
  isGame: boolean;
}

export interface GameLibraryEntry {
  id: string;
  title: string;
  store: string;
  launchUri: string;
  lastPlayed?: number | null;
  isRunning: boolean;
  hwnd?: number | null;
  hasCover?: boolean;
  removable?: boolean;
}

export interface DirectoryQuickRoot {
  label: string;
  path: string;
}

export interface DirectoryEntryItem {
  name: string;
  path: string;
  isDir: boolean;
  isLaunchable: boolean;
}

export interface DirectoryListing {
  currentPath: string;
  parentPath: string | null;
  quickRoots: DirectoryQuickRoot[];
  entries: DirectoryEntryItem[];
}

export interface SystemSnapshot {
  apps: RunningAppInfo[];
  playniteRunning: boolean;
  playniteInstalled: boolean;
  audioOutputs: AudioDeviceInfo[];
  audioInputs: AudioDeviceInfo[];
  bluetoothSupported: boolean;
  bluetoothEnabled: boolean;
  bluetoothDevices: BluetoothDeviceInfo[];
  wifiEnabled: boolean;
  wifiConnectedSsid: string | null;
  wifiNetworks: WifiNetworkInfo[];
  ethernetConnected: boolean;
  autostartEnabled: boolean;
  ds4Synced: boolean;
  ramMb: number;
  cpuPercent?: number;
  ramUsedMb?: number;
  ramTotalMb?: number;
  ramPercent?: number;
  gpuPercent?: number | null;
  gpuName?: string | null;
  gpuVramUsedMb?: number | null;
  gpuVramTotalMb?: number | null;
  gpuTempC?: number | null;
  defaultOutputVolume: number;
  defaultOutputMuted: boolean;
  defaultInputVolume: number;
  defaultInputMuted: boolean;
  controllers?: ControllerBatteryInfo[];
  launchers?: LauncherInfo[];
  display?: DisplaySummary | null;
  preferredAudioOutputId?: string | null;
  preferredAudioInputId?: string | null;
  audioHijackGuard?: boolean;
  appAudioSessions?: AppAudioSessionInfo[];
}

export interface SpotifyCollectionItem {
  id: string;
  title: string;
  subtitle: string;
  kind: string;
  coverUrl: string | null;
  href: string;
  isActive: boolean;
}

export interface SpotifyTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: string;
  coverUrl: string | null;
  href: string;
  isPlaying: boolean;
}

export interface SpotifyDeviceItem {
  id: string;
  name: string;
  active: boolean;
}

export interface SpotifySnapshot {
  active: boolean;
  authenticated: boolean;
  needsLogin: boolean;
  classicUi: boolean;
  isPlaying: boolean;
  isLiked?: boolean;
  shuffle: boolean;
  repeatMode: string;
  volume: number;
  trackTitle: string;
  artistName: string;
  albumName: string;
  coverUrl: string | null;
  elapsedText: string;
  durationText: string;
  progressPct: number;
  activeCollectionTitle?: string;
  collections: SpotifyCollectionItem[];
  tracks: SpotifyTrackItem[];
  lyricsLines?: string[];
  activeLyricIndex?: number | null;
  activeView: string;
  searchQuery: string;
  devices: SpotifyDeviceItem[];
  activeDeviceName: string;
}

export interface VoiceMember {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  color: string;
  muted: boolean;
  localMuted?: boolean;
  deafened: boolean;
  isSpeaking: boolean;
  isStreaming?: boolean;
  isSelf: boolean;
  volume: number;
}

export interface VoiceChannelItem {
  id: string;
  guildId: string;
  guildName: string;
  guildShort: string;
  guildColor: string;
  name: string;
  limit: number;
  pinned: boolean;
  joined: boolean;
  members: VoiceMember[];
}

export type FriendsDirectoryTab = 'recent' | 'online' | 'all' | 'pending' | 'blocked';

export interface FriendItem {
  id: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  color: string;
  status: 'ingame' | 'online' | 'idle' | 'dnd' | 'offline';
  statusText: string;
  activityGame?: string | null;
  unread: boolean;
  href: string;
  isGroup: boolean;
  memberCount: number | null;
  groupMembers: string[];
  activeCall?: boolean;
  callParticipants?: VoiceMember[];
}

export interface FriendDirectoryEntry {
  id: string;
  name: string;
  username?: string;
  initials: string;
  avatarUrl: string | null;
  color: string;
  status: 'ingame' | 'online' | 'idle' | 'dnd' | 'offline';
  statusText: string;
  activityGame?: string | null;
  relation: 'online' | 'all' | 'pending_in' | 'pending_out' | 'blocked';
}

export interface OngoingDmCallInfo {
  friendId: string;
  dmId: string;
  name: string;
  initials: string;
  avatarUrl: string | null;
  color: string;
  href: string;
  isGroup: boolean;
  participants: VoiceMember[];
}

export interface ServerItem {
  id: string;
  name: string;
  short: string;
  iconUrl: string | null;
  color: string;
  unread: boolean;
  active: boolean;
  href: string;
}

export interface ChatReaction {
  emoji: string;
  count: number;
  selfReacted: boolean;
}

export interface SoundboardClip {
  id: string;
  name: string;
  emoji: string;
}

export interface ChatMessage {
  id: string;
  author: string;
  initials: string;
  avatarUrl: string | null;
  color: string;
  time: string;
  text: string;
  replyToAuthor?: string | null;
  replyToText?: string | null;
  imageUrls?: string[];
  reactions?: ChatReaction[];
}

export interface IncomingCallInfo {
  callerName: string;
  callerInitials: string;
  callerAvatarUrl: string | null;
  callerColor: string;
  subtitle: string;
}

export interface DomBridgeSnapshot {
  authenticated: boolean;
  inVoice: boolean;
  connectedDmId?: string;
  outgoingCallName?: string | null;
  isScreenSharing?: boolean;
  isWatchingStream?: boolean;
  activeStreamOwner?: string | null;
  soundboardClips?: SoundboardClip[];
  incomingCall: IncomingCallInfo | null;
  ongoingDmCalls: OngoingDmCallInfo[];
  voiceChannelName: string;
  voiceServerName: string;
  selfName: string;
  selfInitials: string;
  selfAvatarUrl: string | null;
  selfMuted: boolean;
  selfDeafened: boolean;
  selfSpeaking: boolean;
  selfInputVolume: number;
  selfOutputVolume: number;
  selfStatus: 'online' | 'idle' | 'dnd' | 'invisible';
  noiseSuppression: boolean | null;
  participants: VoiceMember[];
  voiceChannels: VoiceChannelItem[];
  textChannels: TextChannelItem[];
  friends: FriendItem[];
  friendsDirectory: FriendDirectoryEntry[];
  activeFriendsFilter?: FriendsDirectoryTab;
  servers: ServerItem[];
  activeChannelName: string;
  activeServerName: string;
  messages: ChatMessage[];
}

export interface PipTelemetryPayload {
  cpuPercent: number;
  gpuPercent: number | null;
  gpuTempC: number | null;
  ramPercent: number;
  batteryPercent: number | null;
}

export interface GamepadStatus {
  connected: boolean;
  name: string;
}

export interface GyroConfig {
  sensitivity: number;
  deadzone: number;
  invertY: boolean;
  biasX: number;
  biasY: number;
  biasZ: number;
}

export type OutputMode = 'passthrough' | 'virtual_x360' | 'virtual_ds4';

export type StickCurveKind =
  | 'linear'
  | 'enhanced_precision'
  | 'quadratic'
  | 'cubic'
  | 'ease_out';

export interface StickTuning {
  innerDeadzone: number;
  outerCap: number;
  antiDeadzone: number;
  axialSnap: number;
  curve: StickCurveKind;
  sensitivity: number;
  invertY: boolean;
}

export interface TriggerTuning {
  deadzone: number;
  maxCap: number;
  hairTrigger: boolean;
  sensitivity: number;
}

export type MappingTargetKind =
  | 'gamepad_button'
  | 'keyboard_key'
  | 'mouse_button'
  | 'macro'
  | 'unbound';

export type MacroTriggerMode = 'on_press' | 'while_held' | 'toggle';

export interface MacroStep {
  action:
    | 'key_down'
    | 'key_up'
    | 'key_tap'
    | 'mouse_click'
    | 'pad_tap'
    | 'wait_ms'
    | 'couch_action'
    | 'launch_application';
  value: string;
  delayMs: number;
}

export interface MacroSequence {
  id: string;
  name: string;
  mode: MacroTriggerMode;
  steps: MacroStep[];
}

export interface MappingRule {
  source: string;
  targetKind: MappingTargetKind;
  targetValue: string;
  macroId?: string | null;
}

export type TouchpadMode = 'touch_mouse' | 'zone_buttons' | 'passthrough';

export interface TouchpadConfig {
  mode: TouchpadMode;
  sensitivity: number;
  tapToClick: boolean;
  twoFingerScroll: boolean;
  invertScroll: boolean;
}

export type GyroAimTrigger = 'air_mouse_only' | 'always_on' | 'hold_l2' | 'hold_r1';

export interface GyroMappingConfig {
  trigger: GyroAimTrigger;
  outputTarget: 'mouse' | 'right_stick';
  sensitivity: number;
  invertY: boolean;
}

export interface LightbarConfig {
  r: number;
  g: number;
  b: number;
  batteryIndicator: boolean;
  chargingPulse: boolean;
  playerLeds: boolean;
}

export interface ControllerProfile {
  id: string;
  name: string;
  outputMode: OutputMode;
  hidePhysicalPad: boolean;
  leftStick: StickTuning;
  rightStick: StickTuning;
  l2: TriggerTuning;
  r2: TriggerTuning;
  mappings: MappingRule[];
  macros: MacroSequence[];
  touchpad: TouchpadConfig;
  gyro: GyroMappingConfig;
  lightbar: LightbarConfig;
  rumbleLeftPct: number;
  rumbleRightPct: number;
  muteButtonDiscord?: boolean;
  radialMenus?: RadialMenuConfig[];
}

export interface RadialSlice {
  id: string;
  label: string;
  icon: string;
  action: string;
  value: string;
}

export interface RadialMenuConfig {
  id: string;
  name: string;
  trigger: string;
  slices: RadialSlice[];
}

export type CouchAudioProfile = 'avr_surround' | 'late_night_headset' | 'coop_split';

export type CouchEqPreset = 'flat' | 'fps_footsteps' | 'cinema_night' | 'voice_clarity';

export interface CouchAudioSettings {
  activeProfile: CouchAudioProfile;
  sidetoneEnabled: boolean;
  noiseGatePct: number;
  eqPreset: CouchEqPreset;
  cecEnabled: boolean;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  path?: string | null;
  sizeBytes?: number | null;
}

export interface BridgeHealth {
  ok: boolean;
  webpackStoresFound: number;
  ariaSelectorsFound: number;
  domReady: boolean;
  detail: string;
}

export interface AutoProfileRule {
  id: string;
  matchExe: string;
  title: string;
  profileId: string;
  enabled: boolean;
}

export interface ControllerProfileBinding {
  controllerId: string;
  profileId: string;
}

export interface ControllerStudioStore {
  activeProfileId: string;
  desktopProfileId: string;
  profiles: ControllerProfile[];
  autoRules: AutoProfileRule[];
  controllerBindings?: ControllerProfileBinding[];
  touchpadPassthroughMigrated?: boolean;
}

export interface DriverStatus {
  vigemInstalled: boolean;
  hidhideInstalled: boolean;
  hidhideActive: boolean;
  activeOutputMode: OutputMode;
  virtualTargetConnected: boolean;
  cloakedDeviceCount: number;
  vigemVersionNote: string;
  hidhideNote: string;
}

export interface Ds4XmlScanItem {
  filePath: string;
  name: string;
  outputMode: OutputMode;
  mappedRules: number;
  warnings: string[];
}

export interface Ds4ImportResult {
  importedProfiles: ControllerProfile[];
  importedAutoRules: AutoProfileRule[];
  skippedNotes: string[];
}

export interface UninstallPlanSummary {
  hasInstaller: boolean;
  installerKind: string;
  vigemInstalled: boolean;
  hidhideInstalled: boolean;
  dataDirs: string[];
  autostartTaskPresent: boolean;
  ds4ProfileSynced: boolean;
}

export interface NativeControllerState {
  connected: boolean;
  slot: number;
  deviceKey?: string;
  name: string;
  kind: string;
  transport: string;
  buttons: number;
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  shapedLx: number;
  shapedLy: number;
  shapedRx: number;
  shapedRy: number;
  l2: number;
  r2: number;
  gyroX: number;
  gyroY: number;
  gyroZ: number;
  hasGyro: boolean;
  touchActive: boolean;
  touchCount: number;
  touchX: number;
  touchY: number;
  batteryPercent: number | null;
  charging: boolean;
  airMouseActive: boolean;
  activeProfileId: string;
  activeProfileName: string;
  activeOutputMode: OutputMode;
  autoSwitchedExe?: string | null;
  rumbleLeft: number;
  rumbleRight: number;
}

export type PowerPlan = 'silent' | 'balanced' | 'turbo';

export type PipTelemetryPreset = 'minimal' | 'full';

export interface CaptureItem {
  id: string;
  kind: 'screenshot' | 'clip';
  fileName: string;
  path: string;
  sizeBytes: number;
  createdAtMs: number;
  durationSec?: number | null;
}

export interface CaptureSettings {
  engine: 'native_rust';
  bufferSeconds: number;
  autoDeleteHours: number;
  maxStorageMb: number;
  fps: number;
  quality: 'low_ram' | 'balanced' | 'high';
  enabled?: boolean;
  codec?: 'h264' | 'hevc' | 'av1';
  gameAudio?: boolean;
  microphone?: boolean;
  gameOnly?: boolean;
  softwareFallback?: boolean;
  secondaryAdapter?: boolean;
  outputFolder?: string | null;
  tempFolder?: string | null;
  autoStart?: boolean;
}

export interface ReplayStatus {
  running: boolean;
  bufferSeconds: number;
  bufferedSeconds: number;
  engine: string;
  encoder?: string | null;
  lastSavedPath?: string | null;
  message?: string | null;
  nativeAvailable?: boolean;
  hardwareEncoderVerified?: boolean;
  pausedReason?: string | null;
  diskRingSlots?: number;
}

export interface NotificationEntry {
  id: number;
  title: string;
  subtitle: string;
  tone: 'blurple' | 'green' | 'rose';
  timestamp: number;
}

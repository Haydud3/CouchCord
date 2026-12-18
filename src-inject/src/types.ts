export type HudMode = 'HUD_ACTIVE' | 'PIP_VOICE' | 'OSK_ONLY' | 'HIDDEN';

export type ConsoleTab = 'hub' | 'friends' | 'servers' | 'music' | 'system' | 'settings';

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

export type FriendsDirectoryTab = 'recent' | 'online' | 'all' | 'pending';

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
  relation: 'online' | 'all' | 'pending_in' | 'pending_out';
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

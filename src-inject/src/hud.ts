import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { sfx } from './audio';
import {
  patchControllerStudioLiveDom,
  renderControllerStudioTab,
  renderDs4ImportModalHtml,
  renderUninstallModalHtml,
  type StudioSubTab
} from './controller_studio';
import type { DiscordDomBridge } from './dom_bridge';
import { ipc } from './ipc';
import type { ControllerOsk } from './osk';
import type {
  AppAudioSessionInfo,
  ChatMessage,
  ConsoleTab,
  ControllerBatteryInfo,
  ControllerProfile,
  ControllerStudioStore,
  DirectoryListing,
  DisplaySummary,
  DomBridgeSnapshot,
  DriverStatus,
  Ds4XmlScanItem,
  FriendDirectoryEntry,
  FriendItem,
  FriendsDirectoryTab,
  GameLibraryEntry,
  GamepadStatus,
  GyroAimTrigger,
  IncomingCallInfo,
  MacroTriggerMode,
  MappingTargetKind,
  NativeControllerState,
  OutputMode,
  SettingsCategoryId,
  SpotifySnapshot,
  StickCurveKind,
  SystemSnapshot,
  TouchpadMode,
  UninstallPlanSummary
} from './types';

interface ConfirmActionState {
  title: string;
  subtitle: string;
  confirmLabel: string;
  releaseNotes?: string;
  altLabel?: string;
  kind:
    | 'close-app'
    | 'power'
    | 'quit-couchcord'
    | 'confirm-display'
    | 'force-kill-game'
    | 'update-available'
    | 'update-voice-confirm';
  hwnd?: number;
  powerAction?: 'sleep' | 'restart' | 'shutdown';
}

type HudDisplaySummary = DisplaySummary & {
  hdr?: boolean;
  maxRefreshHz?: number;
  availableRefreshRates?: number[];
};

type HudSystemSnapshot = SystemSnapshot & {
  controllers?: ControllerBatteryInfo[];
  runningApps?: SystemSnapshot['apps'];
  display?: HudDisplaySummary | null;
  preferredAudioOutputId?: string | null;
  preferredAudioInputId?: string | null;
  audioHijackGuard?: boolean;
};

type HudIpc = typeof ipc & {
  setPreferredAudioDevice?: (isInput: boolean, id: string | null) => Promise<unknown>;
  restorePreferredAudio?: () => Promise<unknown>;
  setAudioHijackGuard?: (enabled: boolean) => Promise<unknown>;
  launchOrFocusLauncher?: (id: string) => Promise<string | null>;
  refocusActiveGame?: () => Promise<string | null>;
  setDisplayHdr?: (enabled: boolean) => Promise<unknown>;
  setDisplayMode?: (width: number, height: number, refreshHz: number) => Promise<unknown>;
  confirmDisplayMode?: () => Promise<unknown>;
  completeOnboarding?: () => Promise<unknown>;
  setAppSessionVolume?: (pid: number, percent: number) => Promise<number | null>;
  setAppSessionMute?: (pid: number, muted: boolean) => Promise<boolean | null>;
  setGameChatBalance?: (balance: number) => Promise<void>;
};

type Wave2Bridge = DiscordDomBridge & {
  createGroupDm?: (names: string[]) => boolean | void;
  inviteFriendsToActiveDm?: (names: string[]) => boolean | void;
  watchStream?: (name?: string) => boolean | void;
  stopWatchingStream?: () => boolean | void;
  toggleScreenShare?: () => boolean | void;
  openSoundboard?: () => boolean | void;
  playSoundboardClip?: (idOrName: string) => boolean | void;
  replyToMessage?: (msgId: string, text: string) => boolean | void;
  reactToMessage?: (msgId: string, emoji: string) => boolean | void;
  markChannelRead?: () => boolean | void;
};

const sysIpc = ipc as HudIpc;

function safeStorageGet(key: string): string | null {
  try {
    return window.localStorage ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, val: string): void {
  try {
    if (window.localStorage) {
      window.localStorage.setItem(key, val);
    }
  } catch {
    // Discord removes window.localStorage; backend settings.json persists settings instead
  }
}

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
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  settings:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>',
  user:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  spotify:
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg>'
};

const SVG_SQUARE =
  '<svg viewBox="0 0 14 14" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.2" width="9.6" height="9.6" rx="1.6"/></svg>';

interface ToastItem {
  id: number;
  title: string;
  subtitle: string;
  tone: 'blurple' | 'green' | 'rose';
  leaving?: boolean;
}

export class CouchCordHud {
  private root: HTMLDivElement;
  private backdropEl: HTMLDivElement;
  private headerEl: HTMLElement;
  private mainEl: HTMLElement;
  private footerEl: HTMLElement;
  private toastsEl: HTMLDivElement;
  private modalSlotEl: HTMLDivElement;
  private theaterBarEl: HTMLDivElement;
  private bridge: DiscordDomBridge;
  private osk: ControllerOsk;
  private visible = false;
  private activeTab: ConsoleTab = 'hub';
  private selectedGuildId: string | null = null;
  private quickPingTarget: FriendItem | null = null;
  private groupModalTargetId: string | null = null;
  private dmActionTargetId: string | null = null;
  private dmChatTargetId: string | null = null;
  private friendsFilter: FriendsDirectoryTab = 'recent';
  private groupPickerMode: 'create' | 'invite' | null = null;
  private groupPickerSelected = new Set<string>();
  private soundboardModalOpen = false;
  private activeMessageTarget: ChatMessage | null = null;
  private lightboxImageUrl: string | null = null;
  private confirmModal: ConfirmActionState | null = null;
  private guideModalOpen = false;
  private onboardingCompleted = true;
  private systemSnap: HudSystemSnapshot | null = null;
  private syncedControllers: ControllerBatteryInfo[] | null = null;
  private gameLibrary: GameLibraryEntry[] = [];
  private gameLibraryLoading = false;
  private gameCovers = new Map<string, string>();
  private gameCoversLoading = false;
  private attemptedWebCovers = new Set<string>();
  private gameCoverRefreshingId: string | null = null;
  private customGameModalOpen = false;
  private customGameTitle = '';
  private customGameExePath = '';
  private customGameListing: DirectoryListing | null = null;
  private customGameBrowseLoading = false;
  private customGameSubmitting = false;
  private customGameError = '';
  private gameManageTargetId: string | null = null;
  private gamesStoreFilter = 'all';
  private currentGameProfile: any = null;
  private spotifySnap: SpotifySnapshot | null = null;
  private spotifyFilter: 'all' | 'playlist' | 'album' | 'station' | 'artist' = 'all';
  private spotifyRecentSearches: string[] = [];
  private systemRefreshTimer: number | null = null;
  private systemRefreshIntervalMs = 0;
  private bgOpacity = 0.58;
  private ramSaver = true;
  private ecoSuspendMinutes = 3;
  private autoOsk = true;
  private spotifyNowPlayingToast = true;
  private spotifyAutoUnloadMinutes = 10;
  private preferredAudioOutputId: string | null = null;
  private preferredAudioInputId: string | null = null;
  private audioHijackGuard = true;
  private disableUpdatePrompts = false;
  private persistedSettingsLoaded = false;
  private updateCheckStarted = false;
  private updateCheckManual = false;
  private updatePromptRequested = false;
  private updatePromptDismissed = false;
  private updateState: 'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'installing' | 'error' =
    'idle';
  private updateError = '';
  private updateDownloadPercent: number | null = null;
  private updateLastProgressRender = 0;
  private availableUpdate: Update | null = null;
  private pipPerfOverlay = false;
  private voiceDucking = false;
  private oobeStep: 0 | 1 | 2 | 3 | 4 = 0;
  private couchShellMode = false;
  private tvSafeZonePct = 0;
  private uiScalePct = 100;
  private gyroSensitivity = 1.0;
  private gyroInvertY = false;
  private gyroBias = { x: 0, y: 0, z: 0 };
  private gyroCalibrating = false;
  private gyroStatusMsg = '';
  private nativePad: NativeControllerState | null = null;
  private controllerStore: ControllerStudioStore | null = null;
  private driverStatus: DriverStatus | null = null;
  private driverInstallBusy = false;
  private studioSubTab: StudioSubTab = 'curves';
  private studioStickSide: 'left' | 'right' = 'left';
  private studioCaptureSource: string | null = null;
  private studioMacroEditId: string | null = null;
  private studioSaving = false;
  private settingsCategory: SettingsCategoryId = 'system';
  private hasOpenedSettingsBefore = false;
  private ds4ImportModalOpen = false;
  private ds4ScanLoading = false;
  private ds4ScanItems: Ds4XmlScanItem[] = [];
  private ds4SelectedPaths = new Set<string>();
  private ds4Importing = false;
  private uninstallModalOpen = false;
  private uninstallLoading = false;
  private uninstallPlan: UninstallPlanSummary | null = null;
  private uninstallRemoveDrivers = false;
  private uninstallBusy = false;
  private rumbleTestActive = false;
  private toasts: ToastItem[] = [];
  private lowBatteryNotifiedKeys = new Set<string>();
  private gamepadStatus: GamepadStatus = { connected: false, name: '' };
  private lastFocusedKey: string | null = null;
  private preModalFocusKey: string | null = null;
  private preDmChatFocusKey: string | null = null;
  private autoScannedGuildIds = new Set<string>();
  private lastRenderSig = '';
  private lastHeaderSig = '';
  private lastFooterSig = '';
  private lastMainSig = '';
  private lastTabStageKey = '';
  private lastModalKey = 'none';
  private lastTheaterKey = '';
  private lastFeedKey = '';
  private hadIncomingCall = false;
  private hideAnimTimer: number | null = null;
  private enterAnimTimer: number | null = null;
  private displayCountdown = 0;
  private displayCountdownTimer: number | null = null;
  private sysVolDebounce: Record<'output' | 'input', number | null> = { output: null, input: null };
  private sysVolHoldUntil: Record<'output' | 'input', number> = { output: 0, input: 0 };
  private sysMuteHoldUntil: Record<'output' | 'input', number> = { output: 0, input: 0 };
  private gameChatBalance = 0;
  private gameChatDebounce: number | null = null;
  private appVolDebounce = new Map<number, number>();
  private appVolHoldUntil = new Map<number, number>();
  private appMuteHoldUntil = new Map<number, number>();
  private spVolDebounce: number | null = null;
  private spVolHoldUntil = 0;
  private spSeekDebounce: number | null = null;
  private spSeekHoldUntil = 0;
  private onFocusRestore: ((key: string | null) => void) | null = null;
  private onRequestClassicUi: ((enabled: boolean) => void) | null = null;
  private onRequestDismiss: (() => void) | null = null;
  private onPerfOverlayChange: ((enabled: boolean) => void) | null = null;
  private onVoiceDuckingChange: ((enabled: boolean) => void) | null = null;
  private lastSnapshot: DomBridgeSnapshot;

  constructor(bridge: DiscordDomBridge, osk: ControllerOsk) {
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
    const savedSafe = Number(safeStorageGet('couchcord.safe_zone.v1') || '0');
    if (Number.isFinite(savedSafe)) {
      this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, savedSafe)) * 10) / 10;
    }
    const savedScale = Number(safeStorageGet('couchcord.ui_scale.v1') || '100');
    if (Number.isFinite(savedScale)) {
      this.uiScalePct = Math.round(Math.max(90, Math.min(135, savedScale)));
    }
    this.applyDisplayCalibrationVars();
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

  setFocusRestoreHandler(fn: (key: string | null) => void): void {
    this.onFocusRestore = fn;
  }

  setModeHandlers(opts: {
    onClassicUi: (enabled: boolean) => void;
    onDismiss: () => void;
    onPerfOverlayChange?: (enabled: boolean) => void;
    onVoiceDuckingChange?: (enabled: boolean) => void;
  }): void {
    this.onRequestClassicUi = opts.onClassicUi;
    this.onRequestDismiss = opts.onDismiss;
    if (opts.onPerfOverlayChange) {
      this.onPerfOverlayChange = opts.onPerfOverlayChange;
    }
    if (opts.onVoiceDuckingChange) {
      this.onVoiceDuckingChange = opts.onVoiceDuckingChange;
    }
  }

  private emitAudioPrefsSync(): void {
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

  setLastFocusedKey(key: string | null): void {
    this.lastFocusedKey = key;
  }

  getScopeElement(): HTMLElement {
    const confirmModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-confirm-modal');
    if (confirmModal) return confirmModal;
    const customGameModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-custom-game-modal');
    if (customGameModal) return customGameModal;
    const lightboxModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-lightbox-modal');
    if (lightboxModal) return lightboxModal;
    const msgModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-msg-modal');
    if (msgModal) return msgModal;
    const sbModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-soundboard-modal');
    if (sbModal) return sbModal;
    const gpModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-group-picker-modal');
    if (gpModal) return gpModal;
    const guideModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-guide-modal');
    if (guideModal) return guideModal;
    const dmModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-dm-modal');
    if (dmModal) return dmModal;
    const groupModal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-group-modal');
    if (groupModal) return groupModal;
    const modal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-quick-modal');
    return modal || this.root;
  }

  isGroupPickerOpen(): boolean {
    return this.groupPickerMode !== null;
  }

  isSoundboardModalOpen(): boolean {
    return this.soundboardModalOpen;
  }

  isMessageModalOpen(): boolean {
    return this.activeMessageTarget !== null || this.lightboxImageUrl !== null;
  }

  isQuickModalOpen(): boolean {
    return this.quickPingTarget !== null;
  }

  isGroupModalOpen(): boolean {
    return this.groupModalTargetId !== null;
  }

  isDmModalOpen(): boolean {
    return this.dmActionTargetId !== null;
  }

  isCustomGameModalOpen(): boolean {
    return this.customGameModalOpen;
  }

  isGameManageModalOpen(): boolean {
    return this.gameManageTargetId !== null;
  }

  isConfirmModalOpen(): boolean {
    return this.confirmModal !== null;
  }

  isGuideModalOpen(): boolean {
    return this.guideModalOpen;
  }

  isDs4ImportModalOpen(): boolean {
    return this.ds4ImportModalOpen;
  }

  isUninstallModalOpen(): boolean {
    return this.uninstallModalOpen;
  }

  isStudioCapturing(): boolean {
    return this.isControllerStudioActive() && this.studioCaptureSource !== null;
  }

  cancelStudioCapture(): void {
    if (!this.studioCaptureSource) return;
    this.studioCaptureSource = null;
    this.render(this.lastSnapshot);
  }

  handleStudioKeyCapture(e: KeyboardEvent): boolean {
    if (!this.isStudioCapturing()) return false;
    const raw = e.key;
    if (!raw || ['Control', 'Shift', 'Alt', 'Meta', 'Dead'].includes(raw)) {
      return true;
    }
    const label = raw === ' ' ? 'Space' : raw.length === 1 ? raw.toUpperCase() : raw;
    this.applyStudioBinding('keyboard_key', label);
    return true;
  }

  switchStudioSubTab(dir: -1 | 1): void {
    if (!this.isControllerStudioActive()) return;
    const order: StudioSubTab[] = ['curves', 'mapping', 'lightbar', 'autoprofiles'];
    const idx = order.indexOf(this.studioSubTab);
    this.studioSubTab = order[(idx + dir + order.length) % order.length];
    this.studioCaptureSource = null;
    sfx.tab();
    this.lastFocusedKey = `studio-sub-${this.studioSubTab}`;
    this.render(this.lastSnapshot);
  }

  closeDs4ImportModal(): void {
    if (!this.ds4ImportModalOpen) return;
    this.ds4ImportModalOpen = false;
    this.ds4Importing = false;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  closeUninstallModal(): void {
    if (!this.uninstallModalOpen || this.uninstallBusy) return;
    this.uninstallModalOpen = false;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  isDmChatOpen(): boolean {
    return this.activeTab === 'friends' && this.dmChatTargetId !== null;
  }

  private clearDisplayCountdown(): void {
    if (this.displayCountdownTimer !== null) {
      window.clearInterval(this.displayCountdownTimer);
      this.displayCountdownTimer = null;
    }
    this.displayCountdown = 0;
  }

  closeConfirmModal(): void {
    if (!this.confirmModal) return;
    if (
      this.confirmModal.kind === 'update-available' ||
      this.confirmModal.kind === 'update-voice-confirm'
    ) {
      this.updatePromptDismissed = true;
      this.updatePromptRequested = false;
    }
    this.clearDisplayCountdown();
    this.confirmModal = null;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  private syncControllerStream(): void {
    const want = this.visible && (this.guideModalOpen || this.isControllerStudioActive());
    void ipc.setControllerStreamActive(want);
    if (want) {
      void ipc.getNativeControllerState().then((pad) => {
        if (pad) this.setNativeControllerState(pad);
      });
    }
  }

  openGuideModal(startStep: 0 | 1 | 2 | 3 | 4 = 0): void {
    sfx.select();
    this.clearDisplayCountdown();
    this.preModalFocusKey = this.lastFocusedKey;
    this.quickPingTarget = null;
    this.groupModalTargetId = null;
    this.dmActionTargetId = null;
    this.confirmModal = null;
    this.oobeStep = startStep;
    this.guideModalOpen = true;
    this.lastFocusedKey = startStep === 3 ? 'oobe-gyro-calibrate' : 'guide-next';
    this.syncControllerStream();
    this.refreshSystemSnapshot();
    this.render(this.lastSnapshot);
  }

  closeGuideModal(): void {
    if (!this.guideModalOpen) return;
    this.guideModalOpen = false;
    this.onboardingCompleted = true;
    document.documentElement.classList.remove('cc-overscan-guide');
    this.syncControllerStream();
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    void sysIpc.completeOnboarding?.();
    this.render(this.lastSnapshot);
  }

  private openQuitModal(): void {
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

  applyPersistedSettings(cfg: {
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
  }): void {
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
    if (typeof cfg.disableUpdatePrompts === 'boolean') {
      this.disableUpdatePrompts = cfg.disableUpdatePrompts;
    }
    if (typeof cfg.couchShellMode === 'boolean') {
      this.couchShellMode = cfg.couchShellMode;
    }
    if (typeof cfg.tvSafeZonePct === 'number' && Number.isFinite(cfg.tvSafeZonePct)) {
      this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, cfg.tvSafeZonePct)) * 10) / 10;
    }
    if (typeof cfg.uiScalePct === 'number' && Number.isFinite(cfg.uiScalePct)) {
      this.uiScalePct = Math.round(Math.max(90, Math.min(135, cfg.uiScalePct)));
    }
    this.applyDisplayCalibrationVars();
    if (typeof cfg.gyroSensitivity === 'number' && Number.isFinite(cfg.gyroSensitivity)) {
      this.gyroSensitivity = Math.round(Math.max(0.4, Math.min(2.5, cfg.gyroSensitivity)) * 10) / 10;
    }
    if (typeof cfg.gyroInvertY === 'boolean') {
      this.gyroInvertY = cfg.gyroInvertY;
    }
    if (
      typeof cfg.gyroBiasX === 'number' &&
      typeof cfg.gyroBiasY === 'number' &&
      typeof cfg.gyroBiasZ === 'number'
    ) {
      this.gyroBias = { x: cfg.gyroBiasX, y: cfg.gyroBiasY, z: cfg.gyroBiasZ };
    }
    this.persistedSettingsLoaded = true;
    this.emitAudioPrefsSync();
    if (typeof cfg.onboardingCompleted === 'boolean') {
      this.onboardingCompleted = cfg.onboardingCompleted;
      if (!cfg.onboardingCompleted && !this.guideModalOpen) {
        this.oobeStep = 0;
        this.guideModalOpen = true;
        this.lastFocusedKey = 'guide-next';
        void ipc.setControllerStreamActive(true);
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
    if (
      this.activeTab === 'settings' &&
      !this.disableUpdatePrompts &&
      this.updateState === 'idle'
    ) {
      void this.checkForUpdates();
    }
  }

  setSpotifySnapshot(sp: SpotifySnapshot | null): void {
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

  private patchSpotifyProgress(): void {
    if (!this.visible || this.activeTab !== 'music' || !this.spotifySnap) return;
    const prog = Math.max(0, Math.min(100, this.spotifySnap.progressPct ?? 0));
    const fill = this.root.querySelector<HTMLElement>('.cc-sp-seek-bar .cc-telemetry-fill');
    if (fill) {
      fill.style.width = `${prog}%`;
    }
    const elapsedEl = this.root.querySelector<HTMLElement>('.cc-sp-elapsed');
    if (elapsedEl) {
      elapsedEl.textContent = this.spotifySnap.elapsedText || '0:00';
    }
    const durEl = this.root.querySelector<HTMLElement>('.cc-sp-duration');
    if (durEl) {
      durEl.textContent = this.spotifySnap.durationText || '0:00';
    }
    this.syncActiveLyricLine(true);
  }

  private formatGpuTelemetryValue(
    hasGpu: boolean,
    gpuPct: number,
    gpuTempC?: number | null
  ): string {
    const temp = typeof gpuTempC === 'number' ? `${Math.round(gpuTempC)}°C` : null;
    if (hasGpu) {
      return temp ? `${gpuPct}% • ${temp}` : `${gpuPct}%`;
    }
    return temp ?? 'N/A';
  }

  private patchSystemTelemetry(): void {
    if (!this.visible || !this.systemSnap) return;
    const sys = this.systemSnap;
    if (this.activeTab === 'settings') {
      const ramPill = this.mainEl.querySelector<HTMLElement>('[data-cc-ram-pill]');
      if (ramPill) ramPill.textContent = `${sys.ramMb} MB`;
      const heroRam = this.mainEl.querySelector<HTMLElement>('[data-cc-hero-ram]');
      if (heroRam) {
        heroRam.textContent = `${sys.ramMb} MB • ${this.ramSaver ? 'Eco Guard' : 'Standard'}`;
      }
      return;
    }
    if (this.settingsCategory !== 'system') return;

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

    const applyTile = (key: string, valText: string, pct: number, subText?: string) => {
      const tile = this.mainEl.querySelector<HTMLElement>(`[data-cc-telemetry-tile="${key}"]`);
      if (!tile) return;
      const valEl = tile.querySelector<HTMLElement>('.cc-telemetry-val');
      if (valEl) valEl.textContent = valText;
      const fillEl = tile.querySelector<HTMLElement>('.cc-telemetry-fill');
      if (fillEl) {
        fillEl.style.width = `${pct}%`;
        fillEl.classList.toggle('is-hot', pct >= 85);
        fillEl.classList.toggle('is-warn', pct >= 65 && pct < 85);
      }
      if (subText !== undefined) {
        const subEl = tile.querySelector<HTMLElement>('.cc-sys-sub');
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

  private syncActiveLyricLine(smooth: boolean): void {
    const box = this.root.querySelector<HTMLElement>('.cc-sp-lyrics');
    if (!box || !this.spotifySnap) return;
    const activeIdx = this.spotifySnap.activeLyricIndex ?? null;
    const rows = Array.from(box.querySelectorAll<HTMLElement>('.cc-sp-lyric-line'));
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

  getActiveTab(): ConsoleTab {
    return this.activeTab;
  }

  isControllerStudioActive(): boolean {
    return this.activeTab === 'settings' && this.settingsCategory === 'controller';
  }

  isSpotifyActive(): boolean {
    return Boolean(this.spotifySnap?.active && !this.spotifySnap?.needsLogin);
  }

  switchMusicView(dir: -1 | 1): void {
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

  quickSpotifyTrigger(dir: -1 | 1): void {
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

  seekSpotifyDelta(deltaPct: number): void {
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

  private recordSpotifySearch(query: string): void {
    const clean = query.trim();
    if (!clean) return;
    this.spotifyRecentSearches = [
      clean,
      ...this.spotifyRecentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase())
    ].slice(0, 6);
    safeStorageSet('couchcord.sp_searches.v1', JSON.stringify(this.spotifyRecentSearches));
  }

  private applyDisplayCalibrationVars(): void {
    document.documentElement.style.setProperty('--cc-safe-inset', `${this.tvSafeZonePct.toFixed(1)}%`);
    document.documentElement.style.setProperty('--cc-ui-scale', (this.uiScalePct / 100).toFixed(2));
    safeStorageSet('couchcord.safe_zone.v1', this.tvSafeZonePct.toFixed(1));
    safeStorageSet('couchcord.ui_scale.v1', String(this.uiScalePct));
  }

  private setDisplayCalibration(safePct: number, scalePct: number): void {
    this.tvSafeZonePct = Math.round(Math.max(0, Math.min(6, safePct)) * 10) / 10;
    this.uiScalePct = Math.round(Math.max(90, Math.min(135, scalePct)));
    this.applyDisplayCalibrationVars();
    void ipc.setDisplayCalibration(this.tvSafeZonePct, this.uiScalePct);
    this.render(this.lastSnapshot);
  }

  private adjustGyroSettings(nextSens: number, nextInvertY: boolean): void {
    this.gyroSensitivity = Math.round(Math.max(0.4, Math.min(2.5, nextSens)) * 10) / 10;
    this.gyroInvertY = nextInvertY;
    void ipc.setGyroSettings(this.gyroSensitivity, this.gyroInvertY);
    this.render(this.lastSnapshot);
  }

  setNativeControllerState(pad: NativeControllerState): void {
    this.nativePad = pad;
    if (pad.connected && (!this.gamepadStatus.connected || !this.gamepadStatus.name)) {
      this.gamepadStatus = { connected: true, name: pad.name || pad.kind || 'Controller' };
    }
    this.patchLiveGuideTelemetry();
    if (this.visible && this.isControllerStudioActive()) {
      patchControllerStudioLiveDom(this.mainEl, this.nativePad);
    }
  }

  private loadControllerStudioData(): void {
    void ipc.getControllerStudioStore().then((store) => {
      if (store) {
        this.controllerStore = store;
        if (this.visible && this.activeTab === 'settings') {
          this.render(this.lastSnapshot);
        }
      }
    });
    void ipc.getDriverStatus().then((drv) => {
      if (drv) {
        this.driverStatus = drv;
        if (this.visible && this.activeTab === 'settings') {
          this.render(this.lastSnapshot);
        }
      }
    });
  }

  private commitControllerStore(nextStore: ControllerStudioStore, toastMsg?: string): void {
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
          this.pushToast('Controller Studio', toastMsg, 'green');
        }
      } else {
        this.pushToast('Save Failed', ipc.getLastError() || 'Could not save controller profile', 'rose');
      }
      window.setTimeout(() => {
        void ipc.getDriverStatus().then((drv) => {
          if (drv) {
            this.driverStatus = drv;
            if (this.visible && this.activeTab === 'settings') {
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

  private getActiveStudioProfile(): ControllerProfile | null {
    if (!this.controllerStore || this.controllerStore.profiles.length === 0) return null;
    return (
      this.controllerStore.profiles.find((p) => p.id === this.controllerStore!.activeProfileId) ||
      this.controllerStore.profiles[0]
    );
  }

  private mutateActiveProfile(mutator: (p: ControllerProfile) => void, toastMsg?: string): void {
    if (!this.controllerStore) return;
    const nextStore = structuredClone(this.controllerStore);
    const target =
      nextStore.profiles.find((p) => p.id === nextStore.activeProfileId) || nextStore.profiles[0];
    if (!target) return;
    mutator(target);
    this.commitControllerStore(nextStore, toastMsg);
  }

  private applyStudioPreset(preset: string): void {
    const pName =
      preset === 'fps'
        ? 'Competitive FPS'
        : preset === 'racing'
        ? 'Racing & Sim'
        : preset === 'fighting'
        ? 'Fighting Pad'
        : preset === 'couch'
        ? 'Couch & Media'
        : 'Balanced Default';

    this.mutateActiveProfile((p) => {
      if (preset === 'fps') {
        p.leftStick.innerDeadzone = 0.05;
        p.leftStick.outerCap = 0.96;
        p.leftStick.antiDeadzone = 0.04;
        p.leftStick.curve = 'linear';
        p.leftStick.sensitivity = 1.05;

        p.rightStick.innerDeadzone = 0.04;
        p.rightStick.outerCap = 0.94;
        p.rightStick.antiDeadzone = 0.08;
        p.rightStick.curve = 'enhanced_precision';
        p.rightStick.sensitivity = 1.25;

        p.l2.hairTrigger = true;
        p.l2.deadzone = 0.0;
        p.l2.maxCap = 0.5;

        p.r2.hairTrigger = true;
        p.r2.deadzone = 0.0;
        p.r2.maxCap = 0.5;

        p.gyro.trigger = 'hold_l2';
        p.gyro.outputTarget = 'mouse';
        p.gyro.sensitivity = 1.2;

        p.rumbleLeftPct = 75;
        p.rumbleRightPct = 70;
      } else if (preset === 'racing') {
        p.leftStick.innerDeadzone = 0.06;
        p.leftStick.outerCap = 1.0;
        p.leftStick.curve = 'quadratic';
        p.leftStick.sensitivity = 0.95;

        p.rightStick.innerDeadzone = 0.08;
        p.rightStick.curve = 'linear';
        p.rightStick.sensitivity = 1.0;

        p.l2.hairTrigger = false;
        p.l2.deadzone = 0.02;
        p.l2.maxCap = 1.0;
        p.l2.sensitivity = 1.0;

        p.r2.hairTrigger = false;
        p.r2.deadzone = 0.02;
        p.r2.maxCap = 1.0;
        p.r2.sensitivity = 1.0;

        p.rumbleLeftPct = 120;
        p.rumbleRightPct = 110;
      } else if (preset === 'fighting') {
        p.leftStick.innerDeadzone = 0.02;
        p.leftStick.outerCap = 0.92;
        p.leftStick.axialSnap = 0.15;
        p.leftStick.curve = 'linear';

        p.l2.hairTrigger = true;
        p.r2.hairTrigger = true;
        p.rumbleLeftPct = 90;
        p.rumbleRightPct = 90;
      } else if (preset === 'couch') {
        p.touchpad.mode = 'touch_mouse';
        p.touchpad.tapToClick = true;
        p.touchpad.twoFingerScroll = true;
        p.touchpad.sensitivity = 1.4;
        p.gyro.trigger = 'air_mouse_only';
      } else {
        // Balanced
        p.leftStick.innerDeadzone = 0.08;
        p.leftStick.outerCap = 1.0;
        p.leftStick.antiDeadzone = 0.0;
        p.leftStick.axialSnap = 0.0;
        p.leftStick.curve = 'linear';
        p.leftStick.sensitivity = 1.0;
        p.leftStick.invertY = false;

        p.rightStick.innerDeadzone = 0.08;
        p.rightStick.outerCap = 1.0;
        p.rightStick.antiDeadzone = 0.0;
        p.rightStick.axialSnap = 0.0;
        p.rightStick.curve = 'linear';
        p.rightStick.sensitivity = 1.0;
        p.rightStick.invertY = false;

        p.l2.hairTrigger = false;
        p.l2.deadzone = 0.05;
        p.l2.maxCap = 1.0;
        p.l2.sensitivity = 1.0;

        p.r2.hairTrigger = false;
        p.r2.deadzone = 0.05;
        p.r2.maxCap = 1.0;
        p.r2.sensitivity = 1.0;

        p.rumbleLeftPct = 100;
        p.rumbleRightPct = 100;
      }
    }, `Applied Preset: ${pName}`);
  }

  private adjustStudioField(field: string, delta: number): void {
    const clamp = (v: number, lo: number, hi: number, prec = 2) => {
      const m = Math.pow(10, prec);
      return Math.round(Math.max(lo, Math.min(hi, v)) * m) / m;
    };
    this.mutateActiveProfile((p) => {
      if (field.startsWith('stick.')) {
        const [, side, key] = field.split('.');
        const st = side === 'left' ? p.leftStick : p.rightStick;
        if (key === 'innerDeadzone') st.innerDeadzone = clamp(st.innerDeadzone + delta, 0, 0.35);
        else if (key === 'outerCap') st.outerCap = clamp(st.outerCap + delta, 0.6, 1.0);
        else if (key === 'antiDeadzone') st.antiDeadzone = clamp(st.antiDeadzone + delta, 0, 0.3);
        else if (key === 'axialSnap') st.axialSnap = clamp(st.axialSnap + delta, 0, 0.25);
        else if (key === 'sensitivity') st.sensitivity = clamp(st.sensitivity + delta, 0.5, 2.0);
      } else if (field.startsWith('l2.') || field.startsWith('r2.')) {
        const [side, key] = field.split('.');
        const tr = side === 'l2' ? p.l2 : p.r2;
        if (key === 'deadzone') tr.deadzone = clamp(tr.deadzone + delta, 0, 0.35);
        else if (key === 'maxCap') tr.maxCap = clamp(tr.maxCap + delta, 0.35, 1.0);
        else if (key === 'sensitivity') tr.sensitivity = clamp(tr.sensitivity + delta, 0.5, 2.0);
      } else if (field === 'touchpad.sensitivity') {
        p.touchpad.sensitivity = clamp(p.touchpad.sensitivity + delta, 0.4, 3.0);
      } else if (field === 'gyro.sensitivity') {
        p.gyro.sensitivity = clamp(p.gyro.sensitivity + delta, 0.3, 3.0);
      } else if (field === 'lightbar.r') {
        p.lightbar.r = Math.round(clamp(p.lightbar.r + delta, 0, 255, 0));
      } else if (field === 'lightbar.g') {
        p.lightbar.g = Math.round(clamp(p.lightbar.g + delta, 0, 255, 0));
      } else if (field === 'lightbar.b') {
        p.lightbar.b = Math.round(clamp(p.lightbar.b + delta, 0, 255, 0));
      } else if (field === 'rumbleLeftPct') {
        p.rumbleLeftPct = Math.round(clamp(p.rumbleLeftPct + delta, 0, 150, 0));
      } else if (field === 'rumbleRightPct') {
        p.rumbleRightPct = Math.round(clamp(p.rumbleRightPct + delta, 0, 150, 0));
      }
    });
  }

  private toggleStudioField(field: string): void {
    this.mutateActiveProfile((p) => {
      if (field === 'hidePhysicalPad') p.hidePhysicalPad = !p.hidePhysicalPad;
      else if (field === 'stick.left.invertY') p.leftStick.invertY = !p.leftStick.invertY;
      else if (field === 'stick.right.invertY') p.rightStick.invertY = !p.rightStick.invertY;
      else if (field === 'l2.hairTrigger') p.l2.hairTrigger = !p.l2.hairTrigger;
      else if (field === 'r2.hairTrigger') p.r2.hairTrigger = !p.r2.hairTrigger;
      else if (field === 'touchpad.tapToClick') p.touchpad.tapToClick = !p.touchpad.tapToClick;
      else if (field === 'touchpad.twoFingerScroll') p.touchpad.twoFingerScroll = !p.touchpad.twoFingerScroll;
      else if (field === 'gyro.invertY') p.gyro.invertY = !p.gyro.invertY;
      else if (field === 'lightbar.batteryIndicator') p.lightbar.batteryIndicator = !p.lightbar.batteryIndicator;
      else if (field === 'lightbar.chargingPulse') p.lightbar.chargingPulse = !p.lightbar.chargingPulse;
      else if (field === 'lightbar.playerLeds') p.lightbar.playerLeds = !p.lightbar.playerLeds;
    });
  }

  private applyStudioBinding(kind: MappingTargetKind, value: string): void {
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
        macroId: kind === 'macro' ? value : null
      });
    }, `Bound ${src}`);
  }

  private openDs4ImportModal(): void {
    sfx.select();
    this.preModalFocusKey = this.lastFocusedKey;
    this.ds4ImportModalOpen = true;
    this.ds4ScanLoading = true;
    this.ds4ScanItems = [];
    this.ds4SelectedPaths.clear();
    this.lastFocusedKey = 'ds4-imp-cancel';
    this.render(this.lastSnapshot);
    void ipc.scanDs4WindowsProfiles().then((items) => {
      this.ds4ScanLoading = false;
      this.ds4ScanItems = items || [];
      this.ds4SelectedPaths = new Set(this.ds4ScanItems.map((x) => x.filePath));
      if (this.ds4ScanItems.length > 0) {
        this.lastFocusedKey = 'ds4-imp-0';
      }
      if (this.ds4ImportModalOpen) {
        this.render(this.lastSnapshot);
      }
    });
  }

  private openUninstallModal(): void {
    sfx.select();
    this.preModalFocusKey = this.lastFocusedKey;
    this.uninstallModalOpen = true;
    this.uninstallLoading = true;
    this.uninstallPlan = null;
    this.uninstallRemoveDrivers = false;
    this.uninstallBusy = false;
    this.lastFocusedKey = 'uninstall-cancel';
    this.render(this.lastSnapshot);
    void ipc.inspectUninstallPlan().then((plan) => {
      this.uninstallLoading = false;
      this.uninstallPlan = plan;
      if (this.uninstallModalOpen) {
        this.render(this.lastSnapshot);
      }
    });
  }

  private patchLiveGuideTelemetry(): void {
    if (!this.visible || !this.guideModalOpen || !this.nativePad) return;
    const modal = this.modalSlotEl.querySelector<HTMLElement>('#couchcord-guide-modal');
    if (!modal) return;
    const pad = this.nativePad;
    const metaEl = modal.querySelector<HTMLElement>('[data-cc-pad-meta]');
    if (metaEl) {
      const bat =
        typeof pad.batteryPercent === 'number'
          ? `${pad.charging ? '⚡ ' : '🔋 '}${pad.batteryPercent}%`
          : pad.transport || 'Ready';
      metaEl.textContent = pad.connected
        ? `${pad.name || pad.kind} • ${pad.transport} • ${bat}`
        : 'Press any button on your DualSense, DualShock 4, or Xbox controller';
    }
    const btns = pad.buttons >>> 0;
    modal.querySelectorAll<HTMLElement>('[data-cc-pad-btn]').forEach((el) => {
      const bit = Number(el.getAttribute('data-cc-pad-btn') || '-1');
      const active = bit >= 0 && Boolean(btns & (1 << bit));
      el.classList.toggle('is-lit', active);
    });
    const lsEl = modal.querySelector<HTMLElement>('[data-cc-pad-stick="left"]');
    if (lsEl) {
      lsEl.textContent = `L (${pad.lx.toFixed(2)}, ${pad.ly.toFixed(2)})`;
      lsEl.classList.toggle('is-lit', Math.hypot(pad.lx, pad.ly) > 0.25);
    }
    const rsEl = modal.querySelector<HTMLElement>('[data-cc-pad-stick="right"]');
    if (rsEl) {
      rsEl.textContent = `R (${pad.rx.toFixed(2)}, ${pad.ry.toFixed(2)})`;
      rsEl.classList.toggle('is-lit', Math.hypot(pad.rx, pad.ry) > 0.25);
    }
    const trigEl = modal.querySelector<HTMLElement>('[data-cc-pad-triggers]');
    if (trigEl) {
      trigEl.textContent = `L2 ${Math.round(pad.l2 * 100)}% • R2 ${Math.round(pad.r2 * 100)}%`;
      trigEl.classList.toggle('is-lit', pad.l2 > 0.1 || pad.r2 > 0.1);
    }
    const gyroEl = modal.querySelector<HTMLElement>('[data-cc-pad-gyro]');
    if (gyroEl) {
      gyroEl.textContent = pad.hasGyro
        ? `Gyro IMU: X ${pad.gyroX} • Y ${pad.gyroY} • Z ${pad.gyroZ}`
        : 'XInput Pad: Right-Stick Precision Fallback Ready';
    }
  }

  private setBgOpacity(next: number): void {
    this.bgOpacity = Math.round(Math.max(0.15, Math.min(0.95, next)) * 100) / 100;
    safeStorageSet('couchcord.bg_opacity.v1', this.bgOpacity.toFixed(2));
    document.documentElement.style.setProperty('--cc-bg-opacity', this.bgOpacity.toFixed(2));
    void ipc.setBgOpacity(this.bgOpacity);
    this.render(this.lastSnapshot);
  }

  private getControllers(): ControllerBatteryInfo[] {
    return this.syncedControllers ?? this.systemSnap?.controllers ?? [];
  }

  private handleControllerBatteries(controllers: ControllerBatteryInfo[]): void {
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

  setControllers(controllers: ControllerBatteryInfo[]): void {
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

  private refreshSystemSnapshot(): void {
    void ipc.getSystemSnapshot().then((rawSys) => {
      if (!rawSys) return;
      const sys = { ...(rawSys as HudSystemSnapshot) };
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

  private syncSystemRefreshLoop(): void {
    const desiredMs = !this.visible
      ? 0
      : this.activeTab === 'settings' || this.activeTab === 'games'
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

  closeDmChat(): void {
    if (!this.dmChatTargetId) return;
    this.dmChatTargetId = null;
    this.lastFocusedKey = this.preDmChatFocusKey;
    this.preDmChatFocusKey = null;
    this.render(this.lastSnapshot);
  }

  closeQuickModal(): void {
    if (!this.quickPingTarget) return;
    this.quickPingTarget = null;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  closeGroupModal(): void {
    if (!this.groupModalTargetId) return;
    this.groupModalTargetId = null;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  closeDmModal(): void {
    if (!this.dmActionTargetId) return;
    this.dmActionTargetId = null;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  openDmModal(friend: FriendItem): void {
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

  openQuickModal(friend: FriendItem): void {
    sfx.select();
    this.preModalFocusKey = this.lastFocusedKey;
    this.groupModalTargetId = null;
    this.quickPingTarget = friend;
    this.lastFocusedKey = 'quick-preset-0';
    this.render(this.lastSnapshot);
  }

  openGroupModal(friend: FriendItem): void {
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

  openGroupPicker(mode: 'create' | 'invite'): void {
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

  closeGroupPicker(): void {
    if (!this.groupPickerMode) return;
    this.groupPickerMode = null;
    this.groupPickerSelected.clear();
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  openSoundboardModal(): void {
    sfx.select();
    this.preModalFocusKey = this.lastFocusedKey;
    this.quickPingTarget = null;
    this.groupModalTargetId = null;
    this.dmActionTargetId = null;
    this.groupPickerMode = null;
    this.activeMessageTarget = null;
    this.lightboxImageUrl = null;
    this.soundboardModalOpen = true;
    (this.bridge as Wave2Bridge).openSoundboard?.();
    this.lastFocusedKey =
      (this.lastSnapshot.soundboardClips || []).length > 0 ? 'sb-clip-0' : 'sb-close';
    this.render(this.lastSnapshot);
  }

  closeSoundboardModal(): void {
    if (!this.soundboardModalOpen) return;
    this.soundboardModalOpen = false;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  openMessageModal(msg: ChatMessage): void {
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

  closeMessageModal(): void {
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

  openGameManageModal(gameId: string): void {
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
    this.lastFocusedKey = 'gm-play';
    this.currentGameProfile = null;
    this.render(this.lastSnapshot);
    void ipc.getGameProfile(game.id).then((profile) => {
      this.currentGameProfile = profile || {
        gameId: game.id,
        args: '',
        hdrEnabled: false,
        refreshHz: 120,
        borderless: true,
        preScript: '',
        postScript: ''
      };
      if (this.gameManageTargetId === game.id) {
        this.render(this.lastSnapshot);
      }
    });
  }

  closeGameManageModal(): void {
    if (!this.gameManageTargetId) return;
    this.gameManageTargetId = null;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  openCustomGameModal(): void {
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
    this.customGameTitle = '';
    this.customGameExePath = '';
    this.customGameError = '';
    this.customGameSubmitting = false;
    this.lastFocusedKey = 'cg-entry-0';
    this.render(this.lastSnapshot);
    this.loadDirectoryForModal(this.customGameListing?.currentPath || null);
  }

  closeCustomGameModal(): void {
    if (!this.customGameModalOpen) return;
    this.customGameModalOpen = false;
    this.customGameError = '';
    this.customGameSubmitting = false;
    this.lastFocusedKey = this.preModalFocusKey;
    this.preModalFocusKey = null;
    this.render(this.lastSnapshot);
  }

  private deriveTitleFromPath(path: string): string {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
    const file = parts[parts.length - 1] || '';
    return file
      .replace(/\.(exe|lnk|url|bat|cmd)$/i, '')
      .replace(/[._-]+/g, ' ')
      .replace(/\b(win64|win32|x64|x86|shipping|launcher)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private loadDirectoryForModal(path?: string | null): void {
    this.customGameBrowseLoading = true;
    this.customGameError = '';
    this.render(this.lastSnapshot);
    void ipc.browseGameDirectory(path ?? null).then((listing) => {
      this.customGameBrowseLoading = false;
      if (listing) {
        this.customGameListing = listing;
        this.lastFocusedKey =
          listing.entries.length > 0
            ? 'cg-entry-0'
            : listing.parentPath
            ? 'cg-parent'
            : 'cg-osk-path';
      } else {
        this.customGameError = ipc.getLastError() || 'Unable to read folder';
      }
      if (this.customGameModalOpen) {
        this.render(this.lastSnapshot);
      }
    });
  }

  private submitCustomGameModal(): void {
    const exePath = this.customGameExePath.trim();
    if (!exePath) {
      this.customGameError = 'Browse for a game executable or enter its path first.';
      sfx.nav();
      this.render(this.lastSnapshot);
      return;
    }
    if (this.customGameSubmitting) return;
    this.customGameSubmitting = true;
    this.customGameError = '';
    sfx.select();
    this.render(this.lastSnapshot);
    const titleVal = this.customGameTitle.trim() || null;
    void ipc.addCustomGame(titleVal, exePath).then((added) => {
      this.customGameSubmitting = false;
      if (!added) {
        this.customGameError = ipc.getLastError() || 'Could not add game executable';
        if (this.customGameModalOpen) {
          this.render(this.lastSnapshot);
        }
        return;
      }
      this.customGameModalOpen = false;
      this.lastFocusedKey = `games-tab-go-${added.id}`;
      this.preModalFocusKey = null;
      this.pushToast(
        'Custom Game Added',
        added.hasCover ? `${added.title} • Cover Art Cached` : added.title,
        'green'
      );
      this.attemptedWebCovers.delete(added.id);
      this.gameCovers.delete(added.id);
      this.loadGameLibrary(false);
      this.render(this.lastSnapshot);
    });
  }

  private onTabActivated(): void {
    if (
      this.activeTab !== 'settings' &&
      (this.confirmModal?.kind === 'update-available' ||
        this.confirmModal?.kind === 'update-voice-confirm')
    ) {
      this.closeConfirmModal();
    }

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
    } else if (this.activeTab === 'settings') {
      this.loadControllerStudioData();
      if (
        this.availableUpdate &&
        this.updatePromptRequested &&
        !this.updatePromptDismissed &&
        !this.confirmModal
      ) {
        this.openUpdatePrompt();
      } else {
        void this.checkForUpdates();
      }
    }
    if (this.activeTab === 'games' || this.activeTab === 'hub' || this.isControllerStudioActive()) {
      if (this.gameLibrary.length === 0) {
        this.loadGameLibrary(false);
      } else if (this.activeTab === 'games') {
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

  private async checkForUpdates(manual = false): Promise<void> {
    if (this.activeTab !== 'settings' || this.updateState === 'checking') return;
    if (manual) {
      this.updatePromptRequested = true;
      this.updatePromptDismissed = false;
      this.updateCheckStarted = true;
    } else {
      if (
        !this.persistedSettingsLoaded ||
        this.disableUpdatePrompts ||
        this.updateCheckStarted
      ) {
        return;
      }
      this.updateCheckStarted = true;
      this.updatePromptRequested = true;
    }

    this.updateCheckManual = manual;
    this.updateState = 'checking';
    this.updateError = '';
    this.render(this.lastSnapshot);

    try {
      if (window.__COUCHCORD_WEB_MOCK__) {
        this.availableUpdate = null;
        this.updateState = 'up-to-date';
        this.updatePromptRequested = false;
        this.updatePromptDismissed = false;
        this.updateCheckManual = false;
        this.render(this.lastSnapshot);
        return;
      }
      const update = await check({ timeout: 15000 });
      if (this.availableUpdate && this.availableUpdate !== update) {
        await this.availableUpdate.close();
      }
      this.availableUpdate = update;
      if (update) {
        this.updateState = 'available';
        if (this.activeTab === 'settings' && this.updatePromptRequested) {
          this.openUpdatePrompt();
        }
      } else {
        this.updateState = 'up-to-date';
        this.updatePromptRequested = false;
        this.updatePromptDismissed = false;
      }
    } catch (error) {
      this.updateState = 'error';
      this.updateError = String(error instanceof Error ? error.message : error);
      this.updatePromptRequested = false;
      if (manual) {
        this.pushToast('Update Check Failed', this.updateError, 'rose');
      }
    }

    this.updateCheckManual = false;
    this.render(this.lastSnapshot);
  }

  private openUpdatePrompt(): void {
    const update = this.availableUpdate;
    if (!update || this.confirmModal) return;

    this.preModalFocusKey = this.lastFocusedKey;
    this.confirmModal = {
      title: `CouchCord ${update.version} is available`,
      subtitle: `${update.currentVersion} → ${update.version}. CouchCord will restart after the update is installed.`,
      releaseNotes: update.body || '',
      confirmLabel: 'Update now',
      altLabel: 'Not now',
      kind: 'update-available'
    };
    this.lastFocusedKey = 'confirm-primary';
    this.render(this.lastSnapshot);
  }

  private toggleUpdatePrompts(): void {
    const previous = this.disableUpdatePrompts;
    this.disableUpdatePrompts = !previous;
    if (
      this.disableUpdatePrompts &&
      this.updateState === 'checking' &&
      !this.updateCheckManual
    ) {
      this.updatePromptRequested = false;
    }
    this.render(this.lastSnapshot);

    void ipc.setDisableUpdatePrompts(this.disableUpdatePrompts).then((saved) => {
      if (saved !== this.disableUpdatePrompts) {
        this.disableUpdatePrompts = previous;
        this.pushToast(
          'Update Preference Not Saved',
          ipc.getLastError() || 'Could not save update preferences',
          'rose'
        );
        this.render(this.lastSnapshot);
        return;
      }
      if (!this.disableUpdatePrompts && this.activeTab === 'settings' && this.updateState === 'idle') {
        void this.checkForUpdates();
      }
    });
  }

  private async installAvailableUpdate(): Promise<void> {
    const update = this.availableUpdate;
    if (!update) {
      this.updateState = 'error';
      this.updateError = 'The update is no longer available. Check for updates again.';
      this.render(this.lastSnapshot);
      return;
    }

    this.updatePromptRequested = false;
    this.updatePromptDismissed = true;
    this.updateDownloadPercent = 0;
    this.updateState = 'downloading';
    this.render(this.lastSnapshot);

    let downloaded = 0;
    let contentLength = 0;
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          contentLength = event.data.contentLength ?? 0;
          downloaded = 0;
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          this.updateDownloadPercent =
            contentLength > 0
              ? Math.min(100, Math.floor((downloaded / contentLength) * 100))
              : null;
        } else if (event.event === 'Finished') {
          this.updateState = 'installing';
          this.updateDownloadPercent = 100;
        }

        if (Date.now() - this.updateLastProgressRender > 250) {
          this.updateLastProgressRender = Date.now();
          this.render(this.lastSnapshot);
        }
      });

      this.updateState = 'installing';
      this.render(this.lastSnapshot);
      await relaunch();
    } catch (error) {
      this.updateState = 'error';
      this.updateError = String(error instanceof Error ? error.message : error);
      this.pushToast('Update Failed', this.updateError, 'rose');
      this.render(this.lastSnapshot);
      try {
        await update.close();
      } catch (closeError) {
        console.error('[CouchCord] Failed to release updater resource:', closeError);
      }
      this.availableUpdate = null;
    }
  }

  switchTab(dir: -1 | 1): void {
    const order: ConsoleTab[] = [
      'hub',
      'friends',
      'servers',
      'games',
      'music',
      'settings'
    ];
    const idx = order.indexOf(this.activeTab);
    this.activeTab = order[(idx + dir + order.length) % order.length];
    this.onTabActivated();
  }

  setTab(tab: ConsoleTab | 'system' | 'controller'): void {
    const normalized: ConsoleTab =
      tab === 'controller'
        ? 'settings'
        : tab === 'system'
        ? 'settings'
        : tab;
    if (tab === 'controller') {
      this.settingsCategory = 'controller';
      this.hasOpenedSettingsBefore = true;
    } else if (tab === 'system') {
      this.settingsCategory = 'system';
      this.hasOpenedSettingsBefore = true;
    } else if (tab === 'settings') {
      if (!this.hasOpenedSettingsBefore) {
        this.settingsCategory = 'system';
        this.hasOpenedSettingsBefore = true;
      }
    }
    if (this.activeTab === normalized && tab !== 'controller' && tab !== 'system') return;
    this.activeTab = normalized;
    this.onTabActivated();
  }

  setGamepadStatus(status: GamepadStatus): void {
    const changed =
      this.gamepadStatus.connected !== status.connected ||
      this.gamepadStatus.name !== status.name;
    this.gamepadStatus = status;
    if (changed && this.visible) {
      this.render(this.lastSnapshot);
    }
  }

  pushToast(title: string, subtitle = '', tone: ToastItem['tone'] = 'blurple'): void {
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
      const el = this.toastsEl.querySelector<HTMLElement>(`[data-cc-toast-id="${id}"]`);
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

  setVisible(visible: boolean, snap: DomBridgeSnapshot, immediate = false): void {
    this.visible = visible;
    this.lastSnapshot = snap;
    if (!visible) {
      this.syncSystemRefreshLoop();
      this.syncControllerStream();
      this.lastRenderSig = '';
      this.hadIncomingCall = false;
      document.documentElement.classList.remove('cc-stream-theater', 'cc-overscan-guide');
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
    this.syncControllerStream();
    if (this.activeTab === 'settings') {
      this.loadControllerStudioData();
    }
    if (this.activeTab === 'games' || this.activeTab === 'hub' || this.isControllerStudioActive()) {
      if (this.gameLibrary.length === 0) {
        this.loadGameLibrary(false);
      } else if (this.activeTab === 'games') {
        this.loadMissingGameCovers();
      }
    }
    this.render(snap);
    this.renderToasts();
  }

  private loadGameLibrary(forceRefresh = false): void {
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
        if (this.visible && (this.activeTab === 'games' || this.activeTab === 'hub')) {
          this.render(this.lastSnapshot);
        }
      }
    });
  }

  private loadMissingGameCovers(): void {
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
      let added = false;
      if (covers && typeof covers === 'object') {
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
      }
      if (added && this.visible && this.activeTab === 'games') {
        this.render(this.lastSnapshot);
      }

      if (this.activeTab === 'games') {
        const webCandidates = prioritized
          .filter(
            (g) =>
              g.id &&
              g.store !== 'Running' &&
              !this.gameCovers.has(g.id) &&
              !this.attemptedWebCovers.has(g.id)
          )
          .slice(0, 4);
        for (const candidate of webCandidates) {
          this.attemptedWebCovers.add(candidate.id);
          void ipc.refreshGameCover(candidate.id).then((url) => {
            if (url && url.startsWith('data:image/') && this.visible) {
              this.gameCovers.set(candidate.id, url);
              if (this.activeTab === 'games') {
                this.render(this.lastSnapshot);
              }
            }
          });
        }
      }
    });
  }

  private getActiveGame(): HudSystemSnapshot['apps'][number] | null {
    const apps = this.systemSnap?.runningApps || this.systemSnap?.apps || [];
    return apps.find((a) => a.isGame) || null;
  }

  private isPreferredAudioDisplaced(): boolean {
    const sys = this.systemSnap;
    const prefId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
    if (!prefId || !sys || sys.audioOutputs.length === 0) return false;
    const prefDev = sys.audioOutputs.find((d) => d.id === prefId);
    const currentDef = sys.audioOutputs.find((d) => d.isDefault);
    return Boolean(prefDev && !prefDev.isDefault) || Boolean(currentDef && currentDef.id !== prefId);
  }

  private getPreferredAudioOutputName(): string {
    const sys = this.systemSnap;
    const prefId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;
    if (!prefId || !sys) return 'TV Audio';
    return sys.audioOutputs.find((d) => d.id === prefId)?.name || 'TV Audio';
  }

  render(snap: DomBridgeSnapshot): void {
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
        this.activeTab === 'settings' || this.activeTab === 'games'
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
          ? {
              active: true,
              nl: this.spotifySnap.needsLogin,
              p: this.spotifySnap.isPlaying,
              t: this.spotifySnap.trackTitle,
              a: this.spotifySnap.artistName,
              c: this.spotifySnap.coverUrl
            }
          : null,
      spf: this.activeTab === 'music' ? this.spotifyFilter : null,
      spr: this.activeTab === 'music' ? this.spotifyRecentSearches : null,
      games: this.activeTab === 'games' ? this.gameLibrary : null,
      gcr: this.activeTab === 'games' ? this.gameCoverRefreshingId : null,
      covers:
        this.activeTab === 'games'
          ? Array.from(this.gameCovers.keys())
          : null,
      cgm: this.customGameModalOpen
        ? {
            open: true,
            title: this.customGameTitle,
            exe: this.customGameExePath,
            cur: this.customGameListing?.currentPath ?? '',
            len: this.customGameListing?.entries.length ?? 0,
            ld: this.customGameBrowseLoading,
            sub: this.customGameSubmitting,
            err: this.customGameError
          }
        : null,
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
      scCat: this.activeTab === 'settings' ? this.settingsCategory : null,
      st:
        this.isControllerStudioActive()
          ? {
              sub: this.studioSubTab,
              side: this.studioStickSide,
              cap: this.studioCaptureSource,
              mac: this.studioMacroEditId,
              sav: this.studioSaving,
              bus: this.driverInstallBusy,
              rmb: this.rumbleTestActive,
              drv: this.driverStatus,
              store: this.controllerStore
            }
          : this.activeTab === 'settings'
          ? {
              mode: this.getActiveStudioProfile()?.outputMode ?? null,
              upd: this.updateState,
              updPct: this.updateDownloadPercent,
              updErr: this.updateError,
              updOptOut: this.disableUpdatePrompts,
              availVer: this.availableUpdate?.version ?? null
            }
          : null,
      d4: this.ds4ImportModalOpen
        ? {
            ld: this.ds4ScanLoading,
            imp: this.ds4Importing,
            items: this.ds4ScanItems.length,
            sel: Array.from(this.ds4SelectedPaths).sort().join(',')
          }
        : null,
      un: this.uninstallModalOpen
        ? {
            ld: this.uninstallLoading,
            busy: this.uninstallBusy,
            drv: this.uninstallRemoveDrivers,
            has: this.uninstallPlan?.hasInstaller ?? false
          }
        : null,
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
        : this.activeTab === 'games'
        ? this.renderGamesTab()
        : this.activeTab === 'music'
        ? this.renderMusicTab()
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
        : this.activeTab === 'settings'
        ? `${this.settingsCategory}`
        : '';
    const tabStageKey = `${this.activeTab}:${this.dmChatTargetId ?? ''}:${
      this.activeTab === 'friends' ? this.friendsFilter : ''
    }:${musicSubKey}`;
    const mainSig = `${tabStageKey}::${incomingBannerHtml}::${bodyHtml}`;

    this.mainEl.classList.toggle('is-settings-fullbleed', this.activeTab === 'settings');

    if (mainSig !== this.lastMainSig) {
      const stageChanged = tabStageKey !== this.lastTabStageKey;
      this.lastTabStageKey = tabStageKey;

      const prevMainScroll = this.mainEl.scrollTop;
      const scrollMap = new Map<string, number>();
      this.mainEl.querySelectorAll<HTMLElement>('[data-cc-scroll-key]').forEach((el) => {
        const key = el.getAttribute('data-cc-scroll-key');
        if (key) scrollMap.set(key, el.scrollTop);
      });
      const prevFeed = this.mainEl.querySelector<HTMLElement>('.cc-chat-feed');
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
        this.mainEl.querySelectorAll<HTMLElement>('[data-cc-scroll-key]').forEach((el) => {
          const key = el.getAttribute('data-cc-scroll-key');
          if (!key) return;
          const saved = scrollMap.get(key);
          if (typeof saved === 'number' && saved > 0) {
            el.scrollTop = saved;
          }
        });
      }
      const nextFeed = this.mainEl.querySelector<HTMLElement>('.cc-chat-feed');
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
      const updateState =
        m.kind === 'update-available'
          ? `${this.disableUpdatePrompts ? 1 : 0}:${m.releaseNotes ?? ''}`
          : '';
      modalKey = `confirm:${m.kind}:${m.hwnd ?? ''}:${m.powerAction ?? ''}:${m.title}:${updateState}`;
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
      modalKey = `ds4imp:${this.ds4ScanLoading ? 1 : 0}:${this.ds4Importing ? 1 : 0}:${this.ds4ScanItems.length}:${Array.from(this.ds4SelectedPaths).sort().join(',')}`;
      modalHtml = renderDs4ImportModalHtml({
        loading: this.ds4ScanLoading,
        importing: this.ds4Importing,
        items: this.ds4ScanItems,
        selectedPaths: this.ds4SelectedPaths
      });
    } else if (this.customGameModalOpen) {
      modalKey = `cgm:${this.customGameTitle}:${this.customGameExePath}:${this.customGameListing?.currentPath ?? ''}:${this.customGameListing?.entries.length ?? 0}:${this.customGameBrowseLoading ? 1 : 0}:${this.customGameSubmitting ? 1 : 0}:${this.customGameError}`;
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
      modalKey = `soundboard:${clips.map((c) => c.id).join(',')}`;
      modalHtml = this.renderSoundboardModal(snap);
    } else if (this.groupPickerMode) {
      modalKey = `gpick:${this.groupPickerMode}:${Array.from(this.groupPickerSelected).sort().join(',')}:${snap.friendsDirectory.length}:${snap.friends.length}`;
      modalHtml = this.renderGroupPickerModal(snap);
    } else if (this.guideModalOpen) {
      const ctrlReady = this.gamepadStatus.connected || this.getControllers().length > 0 || Boolean(this.nativePad?.connected);
      const ds4Ready = Boolean(this.systemSnap?.ds4Synced);
      const tvReady = Boolean(this.systemSnap?.preferredAudioOutputId ?? this.preferredAudioOutputId);
      const bootReady = Boolean(this.systemSnap?.autostartEnabled);
      const spReady = Boolean(this.spotifySnap?.authenticated);
      document.documentElement.classList.toggle('cc-overscan-guide', this.oobeStep === 1);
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
      document.documentElement.classList.remove('cc-overscan-guide');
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

  private renderHeader(snap: DomBridgeSnapshot, primaryCtrl: ControllerBatteryInfo | null): string {
    const gpName = this.gamepadStatus.connected
      ? this.gamepadStatus.name || primaryCtrl?.name || 'Controller'
      : primaryCtrl
      ? primaryCtrl.name || 'Controller'
      : 'D-Pad Ready';
    const isConnected = this.gamepadStatus.connected || Boolean(primaryCtrl);
    const hasBat = Boolean(primaryCtrl && typeof primaryCtrl.percent === 'number');
    const batPct = hasBat ? (primaryCtrl!.percent as number) : 0;
    const isLowBat = Boolean(primaryCtrl && hasBat && batPct <= 15 && !primaryCtrl.charging);
    const compactGpLabel = hasBat
      ? `${primaryCtrl!.charging ? '⚡' : ''}${Math.round(batPct)}%`
      : isConnected
      ? 'Pad'
      : 'Ready';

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
          <span class="cc-brand-title">CouchCord</span>
        </div>
      </div>

      <nav class="cc-tabs" aria-label="Console Tabs">
        <button type="button" class="cc-bumper-btn" data-cc-action="tab-prev" title="Previous Tab (L1 / Q)">L1</button>
        <button type="button" class="cc-tab ${this.activeTab === 'hub' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-hub" data-cc-tab="hub">${ICONS.radio}<span>Voice Hub</span></button>
        <button type="button" class="cc-tab ${this.activeTab === 'friends' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-friends" data-cc-tab="friends">${ICONS.users}<span>Friends</span></button>
        <button type="button" class="cc-tab ${this.activeTab === 'servers' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-servers" data-cc-tab="servers">${ICONS.grid}<span>Servers</span></button>
        <button type="button" class="cc-tab ${this.activeTab === 'games' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-games" data-cc-tab="games">${ICONS.gamepad}<span>Games</span></button>
        <button type="button" class="cc-tab ${this.activeTab === 'music' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-music" data-cc-tab="music">${ICONS.music}<span>Music</span>${this.spotifySnap?.isPlaying ? '<span class="cc-sp-tab-dot" title="Playing"></span>' : ''}</button>
        <button type="button" class="cc-tab ${this.activeTab === 'settings' ? 'is-active' : ''}" data-cc-focusable="true" data-cc-focus-key="tab-settings" data-cc-tab="settings">${ICONS.settings}<span>Settings</span></button>
        <button type="button" class="cc-bumper-btn" data-cc-action="tab-next" title="Next Tab (R1 / E)">R1</button>
      </nav>

      <div class="cc-header-right">
        <button type="button"
                class="cc-gp-badge ${isConnected ? 'is-connected' : ''} ${isLowBat ? 'is-low-bat' : ''}"
                data-cc-focusable="true"
                data-cc-focus-key="hdr-pad"
                data-cc-settings-jump="controller"
                title="${escapeAttr(gpName)}${hasBat ? ` (${Math.round(batPct)}%)` : ''} — Open Controller Settings">
          ${ICONS.gamepad}
          <span class="cc-gp-badge-val">${escapeHtml(compactGpLabel)}</span>
        </button>
        <button type="button"
                class="cc-classic-btn cc-desktop-view-btn"
                data-cc-focusable="true"
                data-cc-focus-key="hdr-classic"
                data-cc-action="classic-ui"
                title="Switch to Discord Desktop View (or press OPTIONS on gamepad)">
          ${ICONS.monitor}
          <span class="cc-desktop-view-label">Desktop View</span>
          <span class="cc-bumper cc-desktop-bumper">OPTIONS</span>
        </button>
      </div>
    `;
  }

  private renderFooter(snap: DomBridgeSnapshot): string {
    return `
      <div class="cc-prompts">
        <span><b class="cc-glyph cc-cross">✕</b> ${snap.incomingCall ? 'Answer' : 'Select'}</span>
        <span><b class="cc-glyph cc-circle">○</b> Back</span>
        <span><b class="cc-glyph cc-square">${SVG_SQUARE}</b> ${snap.selfMuted ? 'Unmute' : 'Mute'}</span>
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

  private renderToasts(): void {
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
      let node = container.querySelector<HTMLElement>(`[data-cc-toast-id="${tid}"]`);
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
        node = wrapper.firstElementChild as HTMLElement | null;
        if (node) container.appendChild(node);
      } else if (t.leaving) {
        node.classList.add('is-leaving');
      }
    }
  }

  private renderIncomingCallBanner(call: IncomingCallInfo): string {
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

  private isFriendConnected(snap: DomBridgeSnapshot, fr: FriendItem): boolean {
    if (!snap.inVoice || !snap.connectedDmId) return false;
    return (
      fr.id === snap.connectedDmId ||
      fr.id === `private-channels-${snap.connectedDmId}` ||
      fr.href.endsWith(`/${snap.connectedDmId}`)
    );
  }

  private renderHubTab(snap: DomBridgeSnapshot): string {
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
              <b class="cc-glyph cc-square">${SVG_SQUARE}</b> ${snap.selfMuted ? 'Unmute' : 'Mute'}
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

    const hubMusicHtml = this.renderHubMusicMiniPlayer();

    return `
      <div class="cc-hub-grid">
        <section class="cc-col-left">
          <div class="cc-section-title">${snap.inVoice ? 'Live Party Dock' : 'Audio & Quick Resume'}</div>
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
        <div class="cc-section-title">Online Friends — One-Press DM Call (✕) or Quick-Ping (□)</div>
        <div class="cc-friends-rail">
          ${friendsRailHtml}
        </div>
      </section>
    `;
  }

  private renderHubMusicMiniPlayer(): string {
    const sp = this.spotifySnap;
    if (!sp || !this.isSpotifyActive()) return '';
    return `
      <div class="cc-card cc-hub-music-card">
        <div class="cc-hub-music-top">
          <div class="cc-hub-music-left">
            <div class="cc-hub-music-art">
              <span class="cc-sp-tile-fallback">♪</span>
              ${sp.coverUrl ? `<img src="${escapeAttr(sp.coverUrl)}" alt="" />` : ''}
            </div>
            <div class="cc-hub-music-meta">
              <div class="cc-hub-music-kicker">
                ${sp.isPlaying ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}
                <span>Spotify • ${sp.isPlaying ? 'Playing' : 'Paused'}</span>
              </div>
              <div class="cc-hub-music-title">${escapeHtml(sp.trackTitle || 'Spotify Ready')}</div>
              <div class="cc-hub-music-sub">${escapeHtml(sp.artistName || 'Tap Music to browse')}</div>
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
            ⏮ Prev
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-sp-green-pill"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-play"
                  data-cc-sp-cmd="toggle-play"
                  title="${sp.isPlaying ? 'Pause' : 'Play'}">
            ${sp.isPlaying ? '⏸ Pause' : '▶ Play'}
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="hub-sp-next"
                  data-cc-sp-cmd="next"
                  title="Next Track">
            Next ⏭
          </button>
        </div>
      </div>
    `;
  }

  private getGamePosterPalette(title: string): { gradient: string; glow: string; monogram: string } {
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

  private formatGameSubtitle(g: GameLibraryEntry, isRunning: boolean): string {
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

  private renderGameCard(g: GameLibraryEntry, keyPrefix: string, compact = false): string {
    const rawStore = (g.store || 'PC').trim().toUpperCase();
    const storeLabel = escapeHtml(
      rawStore.includes('STEAM')
        ? 'STEAM'
        : rawStore.includes('EPIC')
        ? 'EPIC'
        : rawStore.includes('CUSTOM')
        ? 'CUSTOM'
        : rawStore || 'PC'
    );
    const storeTone = rawStore.includes('STEAM')
      ? 'is-steam'
      : rawStore.includes('EPIC')
      ? 'is-epic'
      : rawStore.includes('CUSTOM')
      ? 'is-custom'
      : 'is-pc';
    const safeId = escapeAttr(g.id);
    const isRunning = Boolean(g.isRunning && g.hwnd);
    const coverUrl = this.gameCovers.get(g.id) || null;
    const poster = this.getGamePosterPalette(g.title || 'Game');
    const subtitle = escapeHtml(this.formatGameSubtitle(g, isRunning));
    const canManage = !compact && !isRunning && g.store !== 'Running';
    const actionAttrs = isRunning
      ? `data-cc-focus-hwnd="${g.hwnd}" data-cc-square-close-hwnd="${g.hwnd}" data-cc-square-close-title="${escapeAttr(g.title)}"`
      : `data-cc-launch-game="${escapeAttr(g.launchUri)}" data-cc-game-title="${escapeAttr(g.title)}"${canManage ? ` data-cc-square-manage-id="${safeId}"` : ''}`;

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
              ? `<img class="cc-game-cover-img" src="${escapeAttr(coverUrl)}" alt="${escapeAttr(g.title)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" />`
              : `<div class="cc-game-poster-crest" aria-hidden="true">
                   <span class="cc-game-poster-glyph">${ICONS.gamepad}</span>
                   <span class="cc-game-poster-mono">${escapeHtml(poster.monogram)}</span>
                 </div>`
          }
          <div class="cc-game-art-scrim"></div>
          <div class="cc-game-badges">
            ${
              g.isRunning
                ? '<span class="cc-game-badge is-running"><span class="cc-game-live-dot"></span>PLAYING</span>'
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
                               title="Close ${escapeAttr(g.title)}">
                         <b class="cc-game-key is-square">${SVG_SQUARE}</b> CLOSE
                       </button>`
                    : `<span class="cc-game-prompt is-play"><b class="cc-game-key is-cross">✕</b> PLAY</span>${
                        canManage
                          ? `<button type="button"
                                     class="cc-game-manage-chip"
                                     data-cc-manage-game="${safeId}"
                                     title="Cover Art &amp; Options">
                               <b class="cc-game-key is-square">${SVG_SQUARE}</b> Options
                             </button>`
                          : ''
                      }`
                }
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderGamesTab(): string {
    const sys = this.systemSnap;
    const activeGame = this.getActiveGame();
    const detectedLaunchers = sys?.launchers || [];
    const sortedGames = [...this.gameLibrary].sort(
      (a, b) => Number(b.isRunning) - Number(a.isRunning)
    );
    const filter = this.gamesStoreFilter;
    const filteredGames = sortedGames.filter((g) => {
      if (filter === 'all') return true;
      if (filter === 'steam') return g.store.toLowerCase().includes('steam');
      if (filter === 'epic') return g.store.toLowerCase().includes('epic');
      if (filter === 'gog') return g.store.toLowerCase().includes('gog');
      if (filter === 'xbox') return g.store.toLowerCase().includes('xbox') || g.store.toLowerCase().includes('microsoft');
      if (filter === 'emulators') return g.store.toLowerCase().includes('emulator') || g.store.toLowerCase().includes('retroarch');
      if (filter === 'custom') return g.removable || g.store.toLowerCase().includes('custom');
      return true;
    });

    const storeCounts: Record<string, number> = {
      all: sortedGames.length,
      steam: sortedGames.filter((g) => g.store.toLowerCase().includes('steam')).length,
      epic: sortedGames.filter((g) => g.store.toLowerCase().includes('epic')).length,
      gog: sortedGames.filter((g) => g.store.toLowerCase().includes('gog')).length,
      xbox: sortedGames.filter((g) => g.store.toLowerCase().includes('xbox') || g.store.toLowerCase().includes('microsoft')).length,
      emulators: sortedGames.filter((g) => g.store.toLowerCase().includes('emulator') || g.store.toLowerCase().includes('retroarch')).length,
      custom: sortedGames.filter((g) => g.removable || g.store.toLowerCase().includes('custom')).length,
    };

    return `
      <div class="cc-games-page is-game-first">
        <header class="cc-games-bar">
          <div class="cc-games-filter-strip" role="tablist" aria-label="Game Store Filter">
            <span class="cc-games-filter-label" aria-hidden="true">Catalog:</span>
            ${[
              { id: 'all', label: 'All Games', count: storeCounts.all },
              { id: 'steam', label: 'Steam', count: storeCounts.steam },
              { id: 'epic', label: 'Epic', count: storeCounts.epic },
              { id: 'gog', label: 'GOG', count: storeCounts.gog },
              { id: 'xbox', label: 'Xbox', count: storeCounts.xbox },
              { id: 'emulators', label: 'Emulators', count: storeCounts.emulators },
              { id: 'custom', label: 'Custom', count: storeCounts.custom }
            ]
              .filter(item => item.id === 'all' || item.count > 0 || item.id === 'custom')
              .map(
                tab => `
              <button type="button"
                      class="cc-games-filter-pill ${filter === tab.id ? 'is-active' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-filter-${tab.id}"
                      data-cc-games-filter="${tab.id}">
                <span>${tab.label}</span>
                <span class="cc-filter-count">${tab.count}</span>
              </button>
            `
              ).join('')}
          </div>

          <div class="cc-games-actions-strip">
            ${
              activeGame
                ? `
              <div class="cc-active-game-pill" title="Active Game Running: ${escapeAttr(activeGame.title)}">
                <span class="cc-live-pulse-dot" aria-hidden="true"></span>
                <div class="cc-active-game-meta">
                  <span class="cc-active-game-kicker">NOW PLAYING</span>
                  <span class="cc-active-game-title">${escapeHtml(activeGame.title)}</span>
                </div>
                <button type="button"
                        class="cc-resume-game-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="games-return-active"
                        data-cc-action="refocus-game"
                        title="Resume ${escapeAttr(activeGame.title)}">
                  <span class="cc-resume-play-icon" aria-hidden="true">▶</span>
                  <span class="cc-resume-label">Resume Game</span>
                </button>
              </div>
            `
                : ''
            }
            ${
              detectedLaunchers.length > 0
                ? `
              <div class="cc-launchers-dock" title="Launch desktop client software">
                <span class="cc-launchers-dock-title">Launch App:</span>
                ${detectedLaunchers.slice(0, 3).map(
                  (launcher) => `
                  <button type="button"
                          class="cc-launcher-client-btn ${launcher.running ? 'is-running' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="games-launcher-${escapeAttr(launcher.id)}"
                          data-cc-launcher-id="${escapeAttr(launcher.id)}"
                          data-cc-launcher-name="${escapeAttr(launcher.name)}"
                          title="${launcher.running ? `Running in background — Click to switch to ${escapeAttr(launcher.name)}` : `Launch external desktop application: ${escapeAttr(launcher.name)}`}">
                    <span class="cc-launcher-status-icon">${launcher.running ? '🟢' : '🚀'}</span>
                    <span class="cc-launcher-client-name">${escapeHtml(launcher.name)}</span>
                    <span class="cc-launcher-client-tag">${launcher.running ? 'Active' : 'App'}</span>
                  </button>
                `
                ).join('')}
              </div>
            `
                : ''
            }
            <div class="cc-games-tools-dock">
              <button type="button"
                      class="cc-btn cc-btn-xs cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-add-custom"
                      data-cc-action="open-add-custom-game"
                      title="Add Custom Game Executable">
                + Add Game
              </button>
              <button type="button"
                      class="cc-btn cc-btn-xs"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-refresh"
                      data-cc-action="refresh-games"
                      title="Rescan Installed Manifests">
                ${this.gameLibraryLoading ? '...' : '⟳ Scan'}
              </button>
              <button type="button"
                      class="cc-btn cc-btn-xs"
                      data-cc-focusable="true"
                      data-cc-focus-key="games-air-mouse"
                      data-cc-action="toggle-air-mouse"
                      title="Toggle Right-Stick Air Mouse">
                Air Mouse
              </button>
            </div>
          </div>
        </header>

        <section class="cc-games-grid-wrap">
          ${
            filteredGames.length > 0
              ? `
            <div class="cc-games-grid is-dedicated">
              ${filteredGames.map((g) => this.renderGameCard(g, 'games-tab', false)).join('')}
            </div>
            ${
              filteredGames.length > 6
                ? `
              <div class="cc-games-bottom-bar">
                <button type="button"
                        class="cc-btn cc-btn-sm"
                        data-cc-focusable="true"
                        data-cc-focus-key="games-scroll-top"
                        data-cc-action="games-scroll-top">
                  ↑ Back to Top
                </button>
              </div>
            `
                : ''
            }
          `
              : `
            <div class="cc-empty-card" style="margin-top:20px;">
              <h3 class="cc-h3">No games found in this store filter</h3>
              <p class="cc-body-text">
                Select another store filter above or press "+ Add Game" to browse folders for any executable.
              </p>
            </div>
          `
          }
        </section>
      </div>
    `;
  }

  private renderGameManageModal(game: GameLibraryEntry): string {
    const safeId = escapeAttr(game.id);
    const hasCover = this.gameCovers.has(game.id);
    const isRefreshing = this.gameCoverRefreshingId === game.id;
    const prof = this.currentGameProfile || {
      gameId: game.id,
      args: '',
      hdrEnabled: false,
      refreshHz: 120,
      borderless: true,
      preScript: '',
      postScript: ''
    };
    return `
      <div id="couchcord-game-manage-modal" class="cc-modal-backdrop" role="dialog" aria-label="Game Options & Launch Profile">
        <div class="cc-modal cc-game-manage-modal cc-game-profile-modal" style="max-width:560px;">
          <div class="cc-modal-title">${escapeHtml(game.title)}</div>
          <div class="cc-modal-sub">${escapeHtml(game.store)} · ${escapeHtml(game.launchUri || 'Direct Launch')}</div>
          
          <div class="cc-profile-form" style="margin-top:16px;">
            <div class="cc-section-title">Per-Game Launch Profile</div>
            
            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Custom CLI Arguments</div>
                <div class="cc-ps-row-sub">Flags passed at launch (e.g., -dx12 --skip-launcher)</div>
              </div>
              <input type="text"
                     class="cc-input"
                     data-cc-focusable="true"
                     data-cc-focus-key="prof-args"
                     data-cc-profile-field="args"
                     value="${escapeAttr(prof.args)}"
                     placeholder="-dx12" />
            </div>

            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Auto-HDR Override</div>
                <div class="cc-ps-row-sub">Force Windows Auto-HDR on game process start</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: Boolean(prof.hdrEnabled),
                focusKey: 'prof-hdr',
                action: 'prof-toggle-hdr'
              })}
            </div>

            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Target TV Refresh Rate</div>
                <div class="cc-ps-row-sub">Switch display mode to target Hz on launch</div>
              </div>
              <div class="cc-sys-row-actions">
                ${[60, 120, 144].map(hz => `
                  <button type="button"
                          class="cc-btn cc-btn-sm ${prof.refreshHz === hz ? 'cc-btn-primary' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="prof-hz-${hz}"
                          data-cc-profile-hz="${hz}">
                    ${hz} Hz
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Force Borderless Windowed</div>
                <div class="cc-ps-row-sub">Ensure game runs in seamless borderless fullscreen</div>
              </div>
              ${this.renderConsoleToggle({
                isOn: Boolean(prof.borderless),
                focusKey: 'prof-borderless',
                action: 'prof-toggle-borderless'
              })}
            </div>

            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Pre-Launch Script / Tool</div>
                <div class="cc-ps-row-sub">Auto-start trainer, mod loader, or Lossless Scaling</div>
              </div>
              <input type="text"
                     class="cc-input"
                     data-cc-focusable="true"
                     data-cc-focus-key="prof-prescript"
                     data-cc-profile-field="preScript"
                     value="${escapeAttr(prof.preScript)}"
                     placeholder="C:\\Path\\To\\Tool.exe" />
            </div>
          </div>

          <div class="cc-modal-actions cc-game-manage-actions" style="margin-top:20px;">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-play"
                    data-cc-action="gm-play">
              ${game.isRunning ? 'Return to Game' : 'Play with Profile'}
            </button>
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-save-profile"
                    data-cc-action="gm-save-profile">
              Save Profile
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-cover"
                    data-cc-refresh-cover="${safeId}"
                    data-cc-game-title="${escapeAttr(game.title)}"
                    ${isRefreshing ? 'disabled' : ''}>
              ${isRefreshing ? 'Searching Online...' : hasCover ? 'Refresh Cover Art' : 'Fetch Cover Art'}
            </button>
            ${
              game.removable
                ? `<button type="button"
                           class="cc-btn cc-btn-danger"
                           data-cc-focusable="true"
                           data-cc-focus-key="gm-remove"
                           data-cc-remove-game="${safeId}"
                           data-cc-game-title="${escapeAttr(game.title)}">
                     Remove Custom Game
                   </button>`
                : ''
            }
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="gm-close"
                    data-cc-action="gm-close">
              Close (○)
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderCustomGameModal(): string {
    const listing = this.customGameListing;
    const roots = listing?.quickRoots || [];
    const entries = listing?.entries || [];
    return `
      <div id="couchcord-custom-game-modal" class="cc-modal-backdrop" role="dialog" aria-label="Add Custom Game">
        <div class="cc-modal cc-custom-game-modal">
          <div class="cc-custom-game-head">
            <div>
              <div class="cc-modal-title">Add Custom Game</div>
              <div class="cc-modal-sub">Browse folders with D-Pad / ✕ or enter an executable path with the Controller Keyboard</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-close"
                    data-cc-action="cg-close">
              Close (○)
            </button>
          </div>

          <div class="cc-cg-roots-row">
            ${
              listing?.parentPath
                ? `<button type="button"
                           class="cc-btn cc-btn-sm"
                           data-cc-focusable="true"
                           data-cc-focus-key="cg-parent"
                           data-cc-action="cg-parent">
                     ⬆ Up Folder
                   </button>`
                : ''
            }
            ${roots
              .slice(0, 7)
              .map(
                (r, idx) => `
              <button type="button"
                      class="cc-channel-pill cc-cg-root-pill ${listing?.currentPath === r.path ? 'is-active' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cg-root-${idx}"
                      data-cc-cg-root="${escapeAttr(r.path)}">
                📁 ${escapeHtml(r.label)}
              </button>
            `
              )
              .join('')}
          </div>

          <div class="cc-cg-path-bar">
            <span class="cc-cg-path-label">Current Folder:</span>
            <span class="cc-cg-path-val">${escapeHtml(listing?.currentPath || 'Loading drives & folders...')}</span>
          </div>

          <div class="cc-file-browser-list" data-cc-scroll-key="cg-browser-list">
            ${
              this.customGameBrowseLoading
                ? '<div class="cc-empty-inline">Reading folder contents...</div>'
                : entries.length > 0
                ? entries
                    .map((entry, idx) =>
                      entry.isDir
                        ? `
                    <button type="button"
                            class="cc-file-row is-dir"
                            data-cc-focusable="true"
                            data-cc-focus-key="cg-entry-${idx}"
                            data-cc-cg-dir="${escapeAttr(entry.path)}">
                      <span class="cc-file-icon">📁</span>
                      <span class="cc-file-name">${escapeHtml(entry.name)}</span>
                      <span class="cc-file-tag">Open Folder →</span>
                    </button>
                  `
                        : `
                    <button type="button"
                            class="cc-file-row is-exe ${this.customGameExePath === entry.path ? 'is-selected' : ''}"
                            data-cc-focusable="true"
                            data-cc-focus-key="cg-entry-${idx}"
                            data-cc-cg-file="${escapeAttr(entry.path)}">
                      <span class="cc-file-icon">🎮</span>
                      <span class="cc-file-name">${escapeHtml(entry.name)}</span>
                      <span class="cc-file-tag is-exe">${this.customGameExePath === entry.path ? 'Selected ✓' : 'Pick .exe'}</span>
                    </button>
                  `
                    )
                    .join('')
                : '<div class="cc-empty-inline">No subfolders or launchable executables found here. Choose another drive/folder above or type the path with OSK below.</div>'
            }
          </div>

          <div class="cc-cg-inputs-grid">
            <button type="button"
                    class="cc-chat-composer cc-cg-input-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-osk-path"
                    data-cc-action="cg-osk-path">
              <span class="cc-chat-composer-placeholder">${
                this.customGameExePath
                  ? escapeHtml(this.customGameExePath)
                  : 'Game executable path (.exe / .lnk / .url)...'
              }</span>
              <span class="cc-join-pill">✕ Type Path</span>
            </button>

            <button type="button"
                    class="cc-chat-composer cc-cg-input-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-osk-title"
                    data-cc-action="cg-osk-title">
              <span class="cc-chat-composer-placeholder">${
                this.customGameTitle
                  ? escapeHtml(this.customGameTitle)
                  : 'Game Title (optional — auto-detected for cover lookup)'
              }</span>
              <span class="cc-join-pill">✕ Edit Title</span>
            </button>
          </div>

          ${
            this.customGameError
              ? `<div class="cc-cg-error">${escapeHtml(this.customGameError)}</div>`
              : ''
          }

          <div class="cc-modal-actions">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-submit"
                    data-cc-action="cg-submit"
                    ${!this.customGameExePath || this.customGameSubmitting ? 'disabled' : ''}>
              ${this.customGameSubmitting ? 'Adding & Fetching Cover Art...' : '✓ Add Game & Fetch Cover'}
            </button>
            <button type="button"
                    class="cc-btn"
                    data-cc-focusable="true"
                    data-cc-focus-key="cg-cancel"
                    data-cc-action="cg-close">
              Cancel (○)
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderChatFeed(messages: DomBridgeSnapshot['messages'], emptyText: string, tall = false): string {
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

  private renderFriendsToolbar(snap: DomBridgeSnapshot): string {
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

  private renderFriendsDirectory(snap: DomBridgeSnapshot, toolbarHtml: string): string {
    const dirEntries: FriendDirectoryEntry[] = (snap.friendsDirectory || []).filter((entry) => {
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

  private renderFriendsTab(snap: DomBridgeSnapshot): string {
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
          <p class="cc-body-text">No DM conversations detected yet. Switch to Desktop View once to sync your DM sidebar, or browse Online / All Friends above.</p>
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

  private renderServersTab(snap: DomBridgeSnapshot): string {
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
              <p class="cc-body-text">Discord may still be loading your server sidebar. Open Desktop View or refresh the bridge.</p>
              <div class="cc-server-chips">
                <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="srv-sync-classic" data-cc-action="classic-ui">Open Desktop View</button>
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

  private renderMusicTab(): string {
    const sp = this.spotifySnap;
    const autoUnloadLabel =
      this.spotifyAutoUnloadMinutes === 0 ? 'Off' : `${this.spotifyAutoUnloadMinutes} min`;

    if (!sp || !sp.active) {
      return `
        <div class="cc-spotify-stage">
          <div class="cc-spotify-topbar">
            <div class="cc-spotify-brand">
              <span class="cc-spotify-brand-icon" aria-hidden="true">${ICONS.spotify}</span>
              <span class="cc-spotify-brand-title">Spotify</span>
              <span class="cc-spotify-brand-sep">/</span>
              <span class="cc-spotify-brand-edition">Living Room Console</span>
            </div>
            <div class="cc-spotify-badges">
              <span class="cc-spotify-tag">🎮 Game OSTs</span>
              <span class="cc-spotify-tag">🎧 Background Audio</span>
              <span class="cc-spotify-tag">⚡ D-Pad &amp; Bumper Controls</span>
            </div>
          </div>

          <div class="cc-spotify-hero">
            <div class="cc-spotify-hero-visual" aria-hidden="true">
              <div class="cc-spotify-disc-glow"></div>
              <div class="cc-spotify-disc-artwork">
                ${ICONS.spotify}
              </div>
            </div>

            <div class="cc-spotify-hero-body">
              <span class="cc-spotify-kicker">MUSIC FOR GAMING</span>
              <h1 class="cc-spotify-headline">Soundtrack Your Play</h1>
              <p class="cc-spotify-lead">
                Stream millions of songs, legendary game soundtracks, and your personal playlists in the background while you play. Control volume and tracks directly from your controller.
              </p>

              <div class="cc-spotify-actions-dock">
                <button type="button"
                        class="cc-spotify-primary-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-launch"
                        data-cc-action="sp-launch"
                        title="Open Spotify Living Room Player (✕)">
                  <span class="cc-spotify-play-disc" aria-hidden="true">▶</span>
                  <span class="cc-spotify-primary-label">Open Spotify Player</span>
                </button>
                <button type="button"
                        class="cc-spotify-ghost-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-open-settings"
                        data-cc-tab="settings"
                        title="Configure In-Game Song Toast and Audio Balance">
                  ${ICONS.sliders}
                  <span>Audio &amp; Overlay Settings</span>
                </button>
              </div>
            </div>
          </div>

          <div class="cc-spotify-curated-shelf">
            <div class="cc-spotify-vibe-tile cc-vibe-boss">
              <div class="cc-vibe-cover" aria-hidden="true"><span class="cc-vibe-emoji">⚔️</span></div>
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">CURATED</span>
                <div class="cc-vibe-name">Boss Battles &amp; OSTs</div>
                <div class="cc-vibe-caption">Epic orchestral battle anthems</div>
              </div>
            </div>

            <div class="cc-spotify-vibe-tile cc-vibe-synth">
              <div class="cc-vibe-cover" aria-hidden="true"><span class="cc-vibe-emoji">⚡</span></div>
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">ADRENALINE</span>
                <div class="cc-vibe-name">Synthwave &amp; Cyber</div>
                <div class="cc-vibe-caption">High-tempo neon electronic beats</div>
              </div>
            </div>

            <div class="cc-spotify-vibe-tile cc-vibe-lofi">
              <div class="cc-vibe-cover" aria-hidden="true"><span class="cc-vibe-emoji">☕</span></div>
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">FOCUS</span>
                <div class="cc-vibe-name">Lo-Fi Gaming Chill</div>
                <div class="cc-vibe-caption">Warm beats keeping comms clear</div>
              </div>
            </div>

            <div class="cc-spotify-vibe-tile cc-vibe-saved">
              <div class="cc-vibe-cover" aria-hidden="true"><span class="cc-vibe-emoji">💚</span></div>
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">YOUR SPOTIFY</span>
                <div class="cc-vibe-name">Your Liked &amp; Playlists</div>
                <div class="cc-vibe-caption">Seamless cloud sync from any device</div>
              </div>
            </div>
          </div>

          <div class="cc-spotify-footer-legend">
            <span><b class="cc-bumper">L2 / R2</b> Previous / Next Track</span>
            <span><b class="cc-glyph cc-cross">✕</b> Select / Open</span>
            <span><b class="cc-glyph cc-square">${SVG_SQUARE}</b> Volume &amp; Voice Mix</span>
            <span><b>Overlay:</b> In-game Now Playing Toast</span>
          </div>
        </div>
      `;
    }

    if (sp.needsLogin) {
      return `
        <div class="cc-spotify-stage">
          <div class="cc-spotify-topbar">
            <div class="cc-spotify-brand">
              <span class="cc-spotify-brand-icon" aria-hidden="true">${ICONS.spotify}</span>
              <span class="cc-spotify-brand-title">Spotify</span>
              <span class="cc-spotify-brand-sep">/</span>
              <span class="cc-spotify-brand-edition">Account Setup</span>
            </div>
            <div class="cc-spotify-badges">
              <span class="cc-spotify-tag">Free or Premium</span>
              <span class="cc-spotify-tag">Session Persisted</span>
            </div>
          </div>

          <div class="cc-spotify-hero">
            <div class="cc-spotify-hero-visual" aria-hidden="true">
              <div class="cc-spotify-disc-glow"></div>
              <div class="cc-spotify-disc-artwork">
                ${ICONS.spotify}
              </div>
            </div>

            <div class="cc-spotify-hero-body">
              <span class="cc-spotify-kicker">WELCOME TO SPOTIFY</span>
              <h1 class="cc-spotify-headline">Sign In to Spotify</h1>
              <p class="cc-spotify-lead">
                Connect your Spotify Free or Premium account. Once signed in, CouchCord automatically remembers your session and gives you full controller playback while in games.
              </p>

              <div class="cc-spotify-actions-dock">
                <button type="button"
                        class="cc-spotify-primary-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-open-login"
                        data-cc-action="sp-open-login"
                        title="Open Spotify Login Screen">
                  <span class="cc-spotify-play-disc" aria-hidden="true">▶</span>
                  <span class="cc-spotify-primary-label">Sign In with Spotify</span>
                </button>
                <button type="button"
                        class="cc-spotify-ghost-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-unload"
                        data-cc-action="sp-unload"
                        title="Dismiss and close Spotify">
                  <span>Close</span>
                </button>
              </div>
            </div>
          </div>

          <div class="cc-spotify-curated-shelf">
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">FAST SETUP</span>
                <div class="cc-vibe-name">Controller Keyboard</div>
                <div class="cc-vibe-caption">Quick sign-in with full D-pad on-screen keyboard</div>
              </div>
            </div>
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">HANDOFF</span>
                <div class="cc-vibe-name">Instant Return</div>
                <div class="cc-vibe-caption">Hands off seamlessly back to your CouchCord music deck</div>
              </div>
            </div>
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">IN-GAME</span>
                <div class="cc-vibe-name">Now Playing Toast</div>
                <div class="cc-vibe-caption">Album art and track popups over full-screen PC games</div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (!sp.authenticated) {
      return `
        <div class="cc-spotify-stage">
          <div class="cc-spotify-topbar">
            <div class="cc-spotify-brand">
              <span class="cc-spotify-brand-icon" aria-hidden="true">${ICONS.spotify}</span>
              <span class="cc-spotify-brand-title">Spotify</span>
              <span class="cc-spotify-brand-sep">/</span>
              <span class="cc-spotify-brand-edition">Loading</span>
            </div>
            <div class="cc-spotify-badges">
              <span class="cc-spotify-tag is-good">Syncing Library...</span>
            </div>
          </div>

          <div class="cc-spotify-hero">
            <div class="cc-spotify-hero-visual" aria-hidden="true">
              <div class="cc-spotify-disc-glow cc-sp-pulse"></div>
              <div class="cc-spotify-disc-artwork cc-sp-pulse">
                ${ICONS.spotify}
              </div>
            </div>

            <div class="cc-spotify-hero-body">
              <span class="cc-spotify-kicker">STARTING SESSION</span>
              <h1 class="cc-spotify-headline">Connecting to Spotify...</h1>
              <p class="cc-spotify-lead">
                Syncing your shelves, saved playlists, and playback state. Your Console Music deck will appear automatically in a moment.
              </p>

              <div class="cc-spotify-actions-dock">
                <button type="button"
                        class="cc-spotify-primary-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-open-classic"
                        data-cc-action="sp-open-classic"
                        title="Open Desktop Player View">
                  <span class="cc-spotify-play-disc" aria-hidden="true">▶</span>
                  <span class="cc-spotify-primary-label">Open Desktop Player</span>
                </button>
                <button type="button"
                        class="cc-spotify-ghost-btn"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-unload"
                        data-cc-action="sp-unload"
                        title="Cancel Spotify connection">
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>

          <div class="cc-spotify-curated-shelf">
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">CONTROLLER DECK</span>
                <div class="cc-vibe-name">L2 / R2 Sub-Views</div>
                <div class="cc-vibe-caption">Cycle Home, Library, Liked Songs, Queue, and Search</div>
              </div>
            </div>
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">INTEGRATION</span>
                <div class="cc-vibe-name">Auto-Syncing Library</div>
                <div class="cc-vibe-caption">Everything loads right into your 10-foot gamepad HUD</div>
              </div>
            </div>
            <div class="cc-spotify-vibe-tile">
              <div class="cc-vibe-meta">
                <span class="cc-vibe-label">OVERLAY</span>
                <div class="cc-vibe-name">In-Game Now Playing</div>
                <div class="cc-vibe-caption">Track changes pop up cleanly over fullscreen games</div>
              </div>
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
                      ] as const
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

  private renderSystemTab(): string {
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
    const toneClass = (pct: number) => (pct >= 85 ? 'is-hot' : pct >= 65 ? 'is-warn' : '');

    const disp = sys?.display ?? null;
    const hdrOn = Boolean(disp?.hdrEnabled ?? disp?.hdr);
    const hdrSupported = disp?.hdrSupported !== false;
    const rates = disp?.availableRates ?? disp?.availableRefreshRates;
    let nextHz = (disp?.refreshHz ?? 60) >= 120 ? 60 : 120;
    if (rates && rates.length > 1) {
      const sorted = [...rates].sort((a, b) => a - b);
      const idx = sorted.indexOf(disp!.refreshHz);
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
          <div class="cc-section-title">Couch Shell &amp; PC Power</div>
          <div class="cc-action-grid is-two" style="margin-bottom:12px;">
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-exit-desktop"
                    data-cc-action="exit-to-desktop">
              🖥 Exit to Windows Desktop
            </button>
            <button type="button"
                    class="cc-btn ${this.couchShellMode ? 'cc-btn-active-green' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="sys-shell-toggle"
                    data-cc-action="set-toggle-shell-mode">
              🛋 Couch Shell Boot: ${this.couchShellMode ? 'On' : 'Off'}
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
                  const isLow = hasPct && (ctrl.percent as number) <= 15 && !ctrl.charging;
                  const pctText = hasPct
                    ? `${Math.round(ctrl.percent as number)}%`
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
                ] as const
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

  private renderConsoleToggle(opts: {
    isOn: boolean;
    focusKey: string;
    action: string;
    extraAttrs?: string;
  }): string {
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

  private renderSettingsTab(snap: DomBridgeSnapshot): string {
    const sys = this.systemSnap;
    const opacityPct = Math.round(this.bgOpacity * 100);
    const ecoLabel =
      this.ecoSuspendMinutes === 0 ? 'OFF' : `${this.ecoSuspendMinutes} MIN`;
    const spUnloadLabel =
      this.spotifyAutoUnloadMinutes === 0 ? 'OFF' : `${this.spotifyAutoUnloadMinutes} MIN`;
    const updateStatusText =
      this.updateState === 'checking'
        ? 'Checking GitHub for updates...'
        : this.updateState === 'up-to-date'
          ? "You're up to date."
          : this.updateState === 'available'
            ? `Version ${this.availableUpdate?.version || ''} is ready.`
            : this.updateState === 'downloading'
              ? this.updateDownloadPercent === null
                ? 'Downloading update...'
                : `Downloading update... ${this.updateDownloadPercent}%`
              : this.updateState === 'installing'
                ? 'Installing update and restarting CouchCord...'
                : this.updateState === 'error'
                  ? `Update check failed: ${this.updateError}`
                  : 'Check for a newer stable release on GitHub.';
    const updateActionLabel =
      this.updateState === 'checking'
        ? 'Checking...'
        : this.updateState === 'downloading' || this.updateState === 'installing'
          ? 'Updating...'
          : this.updateState === 'available'
            ? 'Review update'
            : this.updateState === 'error'
              ? 'Try again'
              : 'Check for updates';
    const updateActionDisabled =
      this.updateState === 'checking' ||
      this.updateState === 'downloading' ||
      this.updateState === 'installing';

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
      ? `${resTier} · ${disp.refreshHz} Hz · ${hdrActive ? 'HDR' : 'SDR'}`
      : '4K / 1080p · Auto Hz';

    const memText = sys
      ? `${sys.ramMb} MB · ${this.ramSaver ? 'Eco Guard' : 'Standard'}`
      : `Measuring...`;

    const activeProf = this.getActiveStudioProfile();
    const studioModeShort =
      activeProf?.outputMode === 'virtual_x360'
        ? 'Xbox 360'
        : activeProf?.outputMode === 'virtual_ds4'
        ? 'DS4'
        : 'Passthrough';

    const categories: Array<{
      id: SettingsCategoryId;
      icon: string;
      label: string;
      meta: string;
      title: string;
      subtitle: string;
    }> = [
      {
        id: 'system',
        icon: ICONS.shield,
        label: 'System & Updates',
        meta: this.availableUpdate ? `v${this.availableUpdate.version} ready` : 'v0.3.2 · Uninstall',
        title: 'System, Updates & Clean Uninstall',
        subtitle:
          'Manage CouchCord software updates, DS4Windows profile synchronization, or completely uninstall CouchCord.'
      },
      {
        id: 'controller',
        icon: ICONS.gamepad,
        label: 'Controller & Input',
        meta: `${studioModeShort} · ${ctrlBatText}`,
        title: 'Controller & Input',
        subtitle:
          'Virtual Xbox 360 / DS4 emulation, HidHide device hiding, stick curves, remapping, macros, and per-game auto-profiles.'
      },
      {
        id: 'display',
        icon: ICONS.monitor,
        label: 'Display & Shell',
        meta: `${this.uiScalePct}% Scale · ${this.couchShellMode ? 'Shell On' : 'Windowed'}`,
        title: 'Display & Shell',
        subtitle:
          'Windows startup shell behavior, TV overscan safe-zone, 10-foot scaling, and overlay translucency.'
      },
      {
        id: 'audio',
        icon: ICONS.headphones,
        label: 'Sound & Party Audio',
        meta: `${sfx.enabled ? 'SFX On' : 'SFX Off'} · ${this.audioHijackGuard ? 'Audio Shield' : 'Standard'}`,
        title: 'Sound & Party Audio',
        subtitle:
          'Console navigation SFX, controller headphone hijack guard, smart voice ducking, and Spotify overlay preferences.'
      },
      {
        id: 'memory',
        icon: ICONS.cpu,
        label: 'Memory & Eco',
        meta: memText,
        title: 'Memory & Performance',
        subtitle:
          'Keep background memory lean while gaming by trimming WebView2 working set and suspending idle tabs.'
      },
      {
        id: 'wireless',
        icon: ICONS.radio,
        label: 'Wireless & Connections',
        meta: sys?.wifiConnectedSsid ? `Wi-Fi (${sys.wifiConnectedSsid})` : sys?.bluetoothEnabled ? 'BT On' : 'Wireless Off',
        title: 'Wireless, Wi-Fi & Bluetooth',
        subtitle: 'Manage Wi-Fi networks, Bluetooth adapters, controllers, and wireless accessories.'
      },
      {
        id: 'profile',
        icon: ICONS.user,
        label: 'Profile & Device',
        meta: snap.selfName || 'Discord Player',
        title: 'Profile & Connected Hardware',
        subtitle:
          'Signed-in Discord account, connected controller hardware status, and live output display summary.'
      }
    ];

    const currentCat =
      categories.find((c) => c.id === this.settingsCategory) || categories[0];

    const statusLabels: Record<DomBridgeSnapshot['selfStatus'], string> = {
      online: 'Online',
      idle: 'Idle',
      dnd: 'Do Not Disturb',
      invisible: 'Invisible'
    };

    let detailBodyHtml = '';
    if (this.settingsCategory === 'controller') {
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
    } else if (this.settingsCategory === 'display') {
      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Start on Windows Boot</div>
              <div class="cc-ps-row-sub">Launch CouchCord silently at Windows sign-in</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: Boolean(sys?.autostartEnabled),
              focusKey: 'set-autostart',
              action: 'set-toggle-autostart',
              extraAttrs: `data-cc-autostart-next="${sys?.autostartEnabled ? 'false' : 'true'}"`
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Couch Shell Mode (Fullscreen Boot)</div>
              <div class="cc-ps-row-sub">Boot straight into the TV console overlay while keeping Desktop 1-click away</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.couchShellMode,
              focusKey: 'set-couch-shell',
              action: 'set-toggle-shell-mode'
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
              <span class="cc-ps-hint">◄ D-Pad ►</span>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-action="safe-zone-down" aria-label="Decrease safe zone">−</button>
              <div class="cc-console-meter" aria-hidden="true">
                <div class="cc-console-meter-fill" style="width:${Math.round((this.tvSafeZonePct / 6) * 100)}%"></div>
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
              ${([90, 100, 115, 130] as const)
                .map(
                  (pct) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${this.uiScalePct === pct ? 'cc-btn-active-green' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="set-scale-${pct}"
                        data-cc-oobe-scale="${pct}">
                  ${pct}%
                </button>
              `
                )
                .join('')}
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
              <span class="cc-ps-hint">◄ D-Pad ►</span>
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

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Auto-Open Controller Keyboard</div>
              <div class="cc-ps-row-sub">Show transparent on-screen keyboard on text inputs when navigating by controller</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.autoOsk,
              focusKey: 'set-auto-osk',
              action: 'set-toggle-auto-osk'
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
    } else if (this.settingsCategory === 'audio') {
      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Controller Navigation SFX</div>
              <div class="cc-ps-row-sub">Play subtle console UI tones on D-pad movement, selections, and tab changes</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: sfx.enabled,
              focusKey: 'set-sfx',
              action: 'toggle-sfx'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Prevent Controller Audio Hijack</div>
              <div class="cc-ps-row-sub">Restore your pinned TV or headset audio if a DualSense jack steals Windows default output</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.audioHijackGuard,
              focusKey: 'set-audio-hijack-guard',
              action: 'set-audio-hijack-guard'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Voice PiP Perf Strip</div>
              <div class="cc-ps-row-sub">Show compact CPU, GPU, temperature, RAM &amp; battery footer inside Voice PiP</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.pipPerfOverlay,
              focusKey: 'set-pip-perf',
              action: 'set-toggle-pip-perf'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Smart Voice Auto-Ducking (-28%)</div>
              <div class="cc-ps-row-sub">Gently lowers other desktop audio when party members speak in voice chat</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.voiceDucking,
              focusKey: 'set-voice-ducking',
              action: 'set-toggle-voice-ducking'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Voice Mic &amp; Output Quick State</div>
              <div class="cc-ps-row-sub">Signed in as ${escapeHtml(snap.selfName || 'Discord User')}</div>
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

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Top-Right Song Change Overlay</div>
              <div class="cc-ps-row-sub">Show album art and track title briefly when Spotify switches songs</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.spotifyNowPlayingToast,
              focusKey: 'set-sp-toast',
              action: 'set-sp-toast'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Auto-Unload Paused Spotify</div>
              <div class="cc-ps-row-sub">Automatically closes the Spotify WebView after idle pause to reclaim memory</div>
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
    } else if (this.settingsCategory === 'memory') {
      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Live Memory Footprint</div>
              <div class="cc-ps-row-sub">Combined CouchCord native + WebView2 working set</div>
            </div>
            <div class="cc-sys-row-actions">
              <span class="cc-ps-value-mono" data-cc-ram-pill="true">${sys ? `${sys.ramMb} MB` : 'Measuring...'}</span>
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
              focusKey: 'set-ram-saver',
              action: 'set-toggle-ramsaver'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Idle WebView2 Eco-Suspend</div>
              <div class="cc-ps-row-sub">Deep-sleep renderer after idle hide while not in voice chat</div>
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
        </div>
      `;
        } else if (this.settingsCategory === 'wireless') {
      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Wi-Fi Radio</div>
              <div class="cc-ps-row-sub">Toggle wireless network adapter state</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm ${sys?.wifiEnabled ? 'cc-btn-active-green' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-wifi-toggle"
                    data-cc-action="sys-wifi-toggle"
                    data-cc-wifi-next="${sys?.wifiEnabled ? 'false' : 'true'}">
              ${sys?.wifiEnabled ? 'Wi-Fi On' : 'Wi-Fi Off'}
            </button>
          </div>
          <div class="cc-section-title" style="margin-top:16px;">Nearby Wi-Fi Networks</div>
          <div class="cc-sys-list" data-cc-scroll-key="settings-wifi">
            ${
              sys && sys.wifiNetworks.length > 0
                ? sys.wifiNetworks
                    .map(
                      (net, idx) => `
                  <button type="button"
                          class="cc-sys-row ${net.connected ? 'is-active' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="set-wifi-${idx}"
                          data-cc-wifi-ssid="${escapeAttr(net.ssid)}">
                    <div class="cc-sys-meta cc-text-left">
                      <div class="cc-sys-title">📶 ${escapeHtml(net.ssid)}</div>
                      <div class="cc-sys-sub">Signal: ${escapeHtml(net.signal)}</div>
                    </div>
                    <span class="cc-badge-pill ${net.connected ? 'is-good' : ''}">${net.connected ? 'Connected' : 'Connect'}</span>
                  </button>
                `
                    )
                    .join('')
                : '<div class="cc-empty-inline">No wireless networks detected.</div>'
            }
          </div>

          <div class="cc-ps-row" style="margin-top:24px;">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Bluetooth Radio</div>
              <div class="cc-ps-row-sub">Manage wireless controllers and audio gear</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm ${sys?.bluetoothEnabled ? 'cc-btn-active-green' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="set-bt-toggle"
                    data-cc-action="sys-bt-radio"
                    data-cc-bt-next="${sys?.bluetoothEnabled ? 'false' : 'true'}">
              ${sys?.bluetoothEnabled ? 'Turn Off' : 'Turn On'}
            </button>
          </div>
          <div class="cc-section-title" style="margin-top:16px;">Paired Bluetooth Devices</div>
          <div class="cc-sys-list" data-cc-scroll-key="settings-bt">
            ${
              sys && sys.bluetoothDevices.length > 0
                ? sys.bluetoothDevices
                    .map(
                      (dev, idx) => `
                  <div class="cc-sys-row ${dev.connected ? 'is-active' : ''}">
                    <div class="cc-sys-meta">
                      <div class="cc-sys-title">🎧 ${escapeHtml(dev.name)}</div>
                      <div class="cc-sys-sub">${dev.connected ? 'Connected' : 'Paired'} • ${escapeHtml(dev.category)}</div>
                    </div>
                    <div class="cc-sys-row-actions">
                      <button type="button"
                              class="cc-btn cc-btn-sm ${dev.connected ? 'cc-btn-danger' : 'cc-btn-primary'}"
                              data-cc-focusable="true"
                              data-cc-focus-key="set-bt-dev-${idx}"
                              data-cc-bt-id="${escapeAttr(dev.id)}"
                              data-cc-bt-connect="${dev.connected ? 'false' : 'true'}">
                        ${dev.connected ? 'Disconnect' : 'Connect'}
                      </button>
                    </div>
                  </div>
                `
                    )
                    .join('')
                : '<div class="cc-empty-inline">No Bluetooth devices paired.</div>'
            }
          </div>
        </div>
      `;
    } else if (this.settingsCategory === 'system') {
      const activeGame = this.getActiveGame();
      const fgApp = activeGame || sys?.apps[0] || null;
      const detectedLaunchers = sys?.launchers || [];

      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-section-title">Quick Launchers &amp; Active Game</div>
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">${fgApp ? escapeHtml(fgApp.title) : 'No Active Game Detected'}</div>
              <div class="cc-ps-row-sub">${fgApp ? `${fgApp.exeName} • PID ${fgApp.pid}` : 'Launch a game or return to desktop'}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-return-game"
                      data-cc-action="refocus-game"
                      ${activeGame ? '' : 'disabled'}>
                Return to Game
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-danger"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-force-kill"
                      data-cc-action="force-kill-game">
                Force Kill
              </button>
            </div>
          </div>

          ${
            detectedLaunchers.length > 0
              ? `
            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Game Launchers</div>
                <div class="cc-ps-row-sub">Quickly open or focus Steam, Epic, Xbox, or Playnite</div>
              </div>
              <div class="cc-sys-row-actions">
                ${detectedLaunchers
                  .map(
                    (launcher, idx) => `
                  <button type="button"
                          class="cc-btn cc-btn-sm ${launcher.running ? 'cc-btn-active-green' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sys-launcher-${idx}"
                          data-cc-launcher-id="${escapeAttr(launcher.id)}"
                          data-cc-launcher-name="${escapeAttr(launcher.name)}">
                    ${launcher.running ? `↩ ${escapeHtml(launcher.name)}` : `🚀 ${escapeHtml(launcher.name)}`}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }

          <div class="cc-section-title" style="margin-top:20px;">CouchCord Updates &amp; System</div>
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
                    ${updateActionDisabled ? 'disabled' : ''}>
              ${escapeHtml(updateActionLabel)}
            </button>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Don't Check Automatically on Open</div>
              <div class="cc-ps-row-sub">Suppress automatic update prompts when opening Settings</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.disableUpdatePrompts,
              focusKey: 'set-update-opt-out',
              action: 'toggle-update-prompts'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Re-sync DS4Windows Profiles</div>
              <div class="cc-ps-row-sub">Regenerate CouchCord.xml bindings (${sys?.ds4Synced ? 'Synced' : 'Native Only'})</div>
            </div>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-resync-ds4" data-cc-action="set-resync-ds4">
              Re-sync
            </button>
          </div>

          <div class="cc-section-title" style="margin-top:20px;">Power &amp; Couch Shell</div>
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Couch Shell Mode</div>
              <div class="cc-ps-row-sub">Boot straight into console overlay while keeping desktop 1-click away</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.couchShellMode,
              focusKey: 'set-pwr-shell',
              action: 'set-toggle-shell-mode'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Exit to Windows Desktop</div>
              <div class="cc-ps-row-sub">Minimize overlay and reveal standard Windows desktop</div>
            </div>
            <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-pwr-desktop" data-cc-action="exit-to-desktop">
              Exit to Desktop
            </button>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">PC Power Actions</div>
              <div class="cc-ps-row-sub">Put PC to sleep, restart, or shut down</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-pwr-sleep" data-cc-power="sleep">Sleep</button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-pwr-restart" data-cc-power="restart">Restart</button>
              <button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="set-pwr-shutdown" data-cc-power="shutdown">Shut Down</button>
            </div>
          </div>

          <div class="cc-ps-row is-danger" style="margin-top:20px;">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Uninstall CouchCord Completely</div>
              <div class="cc-ps-row-sub">Remove app, profiles, cache, startup tasks, and drivers</div>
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
    } else if (this.settingsCategory === 'profile') {
      detailBodyHtml = `
        <div class="cc-ps-profile-summary">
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
          <div class="cc-ps-profile-meta">
            <div class="cc-ps-profile-name">${escapeHtml(snap.selfName || 'Discord Player')}</div>
            <div class="cc-ps-profile-sub">
              <span>${statusLabels[snap.selfStatus]}</span>
              <span aria-hidden="true">·</span>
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
              <div class="cc-ps-row-sub">${this.gyroSensitivity.toFixed(1)}x Sensitivity · ${this.gyroInvertY ? 'Y Inverted' : 'Standard Y'}</div>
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
      const activeGame = this.getActiveGame();
      const fgApp = activeGame || sys?.apps[0] || null;
      const detectedLaunchers = sys?.launchers || [];

      detailBodyHtml = `
        <div class="cc-ps-list">
          <div class="cc-section-title">Quick Launchers &amp; Active Game</div>
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">${fgApp ? escapeHtml(fgApp.title) : 'No Active Game Detected'}</div>
              <div class="cc-ps-row-sub">${fgApp ? `${fgApp.exeName} • PID ${fgApp.pid}` : 'Launch a game or return to desktop'}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-return-game"
                      data-cc-action="refocus-game"
                      ${activeGame ? '' : 'disabled'}>
                Return to Game
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-danger"
                      data-cc-focusable="true"
                      data-cc-focus-key="sys-force-kill"
                      data-cc-action="force-kill-game">
                Force Kill
              </button>
            </div>
          </div>

          ${
            detectedLaunchers.length > 0
              ? `
            <div class="cc-ps-row">
              <div class="cc-ps-row-copy">
                <div class="cc-ps-row-title">Game Launchers</div>
                <div class="cc-ps-row-sub">Quickly open or focus Steam, Epic, Xbox, or Playnite</div>
              </div>
              <div class="cc-sys-row-actions">
                ${detectedLaunchers
                  .map(
                    (launcher, idx) => `
                  <button type="button"
                          class="cc-btn cc-btn-sm ${launcher.running ? 'cc-btn-active-green' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="sys-launcher-${idx}"
                          data-cc-launcher-id="${escapeAttr(launcher.id)}"
                          data-cc-launcher-name="${escapeAttr(launcher.name)}">
                    ${launcher.running ? `↩ ${escapeHtml(launcher.name)}` : `🚀 ${escapeHtml(launcher.name)}`}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }

          <div class="cc-section-title" style="margin-top:20px;">CouchCord Updates &amp; System</div>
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
                    ${updateActionDisabled ? 'disabled' : ''}>
              ${escapeHtml(updateActionLabel)}
            </button>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Don't Check Automatically on Open</div>
              <div class="cc-ps-row-sub">Suppress automatic update prompts when opening Settings</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.disableUpdatePrompts,
              focusKey: 'set-update-opt-out',
              action: 'toggle-update-prompts'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Re-sync DS4Windows Profiles</div>
              <div class="cc-ps-row-sub">Regenerate CouchCord.xml bindings (${sys?.ds4Synced ? 'Synced' : 'Native Only'})</div>
            </div>
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-resync-ds4" data-cc-action="set-resync-ds4">
              Re-sync
            </button>
          </div>

          <div class="cc-section-title" style="margin-top:20px;">Power &amp; Couch Shell</div>
          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Couch Shell Mode</div>
              <div class="cc-ps-row-sub">Boot straight into console overlay while keeping desktop 1-click away</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.couchShellMode,
              focusKey: 'set-pwr-shell',
              action: 'set-toggle-shell-mode'
            })}
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Exit to Windows Desktop</div>
              <div class="cc-ps-row-sub">Minimize overlay and reveal standard Windows desktop</div>
            </div>
            <button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="set-pwr-desktop" data-cc-action="exit-to-desktop">
              Exit to Desktop
            </button>
          </div>

          <div class="cc-ps-row">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">PC Power Actions</div>
              <div class="cc-ps-row-sub">Put PC to sleep, restart, or shut down</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-pwr-sleep" data-cc-power="sleep">Sleep</button>
              <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="set-pwr-restart" data-cc-power="restart">Restart</button>
              <button type="button" class="cc-btn cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="set-pwr-shutdown" data-cc-power="shutdown">Shut Down</button>
            </div>
          </div>

          <div class="cc-ps-row is-danger" style="margin-top:20px;">
            <div class="cc-ps-row-copy">
              <div class="cc-ps-row-title">Uninstall CouchCord Completely</div>
              <div class="cc-ps-row-sub">Remove app, profiles, cache, startup tasks, and drivers</div>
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
      <div class="cc-settings-shell" data-cc-scroll-key="settings-shell">
        <aside class="cc-settings-sidebar" data-cc-scroll-key="settings-sidebar" aria-label="Settings Categories">
          <div class="cc-settings-sidebar-title">Settings</div>
          <nav class="cc-settings-cat-list">
            ${categories
              .map(
                (cat) => `
              <button type="button"
                      class="cc-settings-cat-btn ${this.settingsCategory === cat.id ? 'is-active' : ''}"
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
              )
              .join('')}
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

  private renderDiscordAudioBar(snap: DomBridgeSnapshot): string {
    const statusLabels: Record<DomBridgeSnapshot['selfStatus'], string> = {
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

  private renderSystemEndpointSlider(
    kind: 'output' | 'input',
    label: string,
    volume: number,
    muted: boolean
  ): string {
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

  private renderGameChatBalanceSlider(focusKey: string, compact = false): string {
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

  private renderAppAudioMixer(sessions: AppAudioSessionInfo[] | undefined): string {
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

  private openOskWithRestore(triggerKey: string | null): void {
    this.osk.open(this.bridge.findActiveTextbox(), {
      onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
      onClose: () => this.onFocusRestore?.(triggerKey)
    });
  }

  private renderConfirmModal(modal: ConfirmActionState): string {
    const primaryClass =
      modal.kind === 'confirm-display' ||
      modal.kind === 'update-available' ||
      modal.kind === 'update-voice-confirm'
        ? 'cc-btn-primary'
        : 'cc-btn-danger';
    return `
      <div id="couchcord-confirm-modal" class="cc-modal-backdrop" role="dialog" aria-label="${escapeAttr(modal.title)}">
        <div class="cc-modal">
          <div class="cc-modal-title">${escapeHtml(modal.title)}</div>
          <div class="cc-modal-sub">${escapeHtml(modal.subtitle)}</div>
          ${
            modal.kind === 'update-available' && modal.releaseNotes
              ? `<div class="cc-update-notes">${escapeHtml(modal.releaseNotes)}</div>`
              : ''
          }
          ${
            modal.kind === 'update-available'
              ? `
            <button type="button"
                    class="cc-update-opt-out"
                    role="checkbox"
                    aria-checked="${this.disableUpdatePrompts ? 'true' : 'false'}"
                    data-cc-focusable="true"
                    data-cc-focus-key="update-opt-out"
                    data-cc-action="toggle-update-prompts">
              <span class="cc-update-checkbox" aria-hidden="true">${this.disableUpdatePrompts ? '✓' : ''}</span>
              <span>Don't ask me about updates again</span>
            </button>
          `
              : ''
          }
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

  private renderGuideModal(): string {
    const sys = this.systemSnap;
    const ctrlReady =
      this.gamepadStatus.connected ||
      this.getControllers().length > 0 ||
      Boolean(this.nativePad?.connected);
    const ds4Ready = Boolean(sys?.ds4Synced);
    const tvAudioReady = Boolean(sys?.preferredAudioOutputId ?? this.preferredAudioOutputId);
    const autoBootReady = Boolean(sys?.autostartEnabled);
    const disp = sys?.display ?? null;
    const outputs = (sys?.audioOutputs || []).slice(0, 4);
    const prefOutId = sys?.preferredAudioOutputId ?? this.preferredAudioOutputId;

    const steps = ['1 Controller', '2 TV & Scale', '3 Audio', '4 Gyro', '5 Accounts'] as const;
    const stepTitles = [
      'Controller & Global Chords',
      'TV Safe-Zone & 10-Foot Scale',
      'HDMI / Headset Audio Pinning',
      'Gyro Air Mouse Calibration',
      'Accounts & Couch Shell'
    ] as const;

    const padButtons: Array<[number, string]> = [
      [0, '✕ / A'],
      [1, '○ / B'],
      [2, '□ / X'],
      [3, '△ / Y'],
      [4, 'L1 / LB'],
      [5, 'R1 / RB'],
      [6, 'L2 / LT'],
      [7, 'R2 / RT'],
      [12, '▲'],
      [13, '▼'],
      [14, '◀'],
      [15, '▶'],
      [10, 'L3'],
      [11, 'R3'],
      [16, 'PS / Guide']
    ];

    let stepBody = '';
    if (this.oobeStep === 0) {
      const pad = this.nativePad;
      const metaText = pad?.connected
        ? `${pad.name || pad.kind} • ${pad.transport}${typeof pad.batteryPercent === 'number' ? ` • ${pad.charging ? '⚡ ' : '🔋 '}${pad.batteryPercent}%` : ''}`
        : ctrlReady
        ? `${this.gamepadStatus.name || this.getControllers()[0]?.name || 'Controller Connected'}`
        : 'Press any button on DualSense, DualShock 4, or Xbox pad';
      stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill ${ctrlReady ? 'is-good' : 'is-warn'}" data-cc-pad-meta="true">${escapeHtml(metaText)}</span>
            <span class="cc-badge-pill ${ds4Ready ? 'is-good' : ''}">${ds4Ready ? '✓ DS4Windows Synced' : '✓ Native HID/XInput Active'}</span>
          </div>
          <div class="cc-oobe-pad-grid">
            ${padButtons
              .map(
                ([bit, label]) => `
              <span class="cc-oobe-btn-chip" data-cc-pad-btn="${bit}">${label}</span>
            `
              )
              .join('')}
          </div>
          <div class="cc-oobe-sticks-row">
            <span class="cc-oobe-btn-chip" data-cc-pad-stick="left">L (0.00, 0.00)</span>
            <span class="cc-oobe-btn-chip" data-cc-pad-stick="right">R (0.00, 0.00)</span>
            <span class="cc-oobe-btn-chip" data-cc-pad-triggers="true">L2 0% • R2 0%</span>
          </div>
        </div>
        <div class="cc-guide-grid" style="margin-top:12px;">
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + △</span> or Hold PS</div>
            <div class="cc-guide-tile-sub">Toggle Console HUD anytime over fullscreen games and launchers.</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + □</span> System OSK</div>
            <div class="cc-guide-tile-sub">Open the controller keyboard inside Discord or any Windows app.</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">PS + L1 + R1</span> Air Mouse</div>
            <div class="cc-guide-tile-sub">Control Windows cursor with DualSense Gyro or Right Stick (○ exits).</div>
          </div>
          <div class="cc-guide-tile">
            <div class="cc-guide-tile-head"><span class="cc-bumper">L3 + R3</span> Voice PiP • <span class="cc-bumper">L1 / R1</span> Tabs</div>
            <div class="cc-guide-tile-sub">Collapse into compact Voice PiP during games or switch HUD tabs.</div>
          </div>
        </div>
      `;
    } else if (this.oobeStep === 1) {
      stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill is-good">${disp ? `${disp.width}×${disp.height} @ ${disp.refreshHz} Hz` : '1080p / 4K Auto Display'}</span>
            <span class="cc-badge-pill">Safe Zone: ${this.tvSafeZonePct.toFixed(1)}% • Scale: ${this.uiScalePct}%</span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">TV Overscan Safe-Zone Margin</div>
              <div class="cc-sys-sub">Match the glowing corner brackets cleanly inside your TV borders</div>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-safe-down" data-cc-action="safe-zone-down">−</button>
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
              ${([90, 100, 115, 130] as const)
                .map(
                  (pct) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${this.uiScalePct === pct ? 'cc-btn-active-green' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="oobe-scale-${pct}"
                        data-cc-oobe-scale="${pct}">
                  ${pct}%
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    } else if (this.oobeStep === 2) {
      stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill ${tvAudioReady ? 'is-good' : 'is-warn'}">${tvAudioReady ? '✓ Preferred TV Audio Pinned' : 'Select your TV / Headset Speaker'}</span>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="oobe-audio-chime"
                    data-cc-action="oobe-audio-chime">
              🔊 Test Chime
            </button>
          </div>
          <div class="cc-oobe-audio-list">
            ${
              outputs.length > 0
                ? outputs
                    .map((dev, idx) => {
                      const isPinned = Boolean(prefOutId && prefOutId === dev.id);
                      return `
                  <div class="cc-audio-row-wrap">
                    <button type="button"
                            class="cc-sys-row ${dev.isDefault ? 'is-active' : ''}"
                            data-cc-focusable="true"
                            data-cc-focus-key="oobe-out-${idx}"
                            data-cc-audio-id="${escapeAttr(dev.id)}"
                            data-cc-audio-name="${escapeAttr(dev.name)}">
                      <div class="cc-sys-meta cc-text-left">
                        <div class="cc-sys-title">🔊 ${escapeHtml(dev.name)}</div>
                        <div class="cc-sys-sub">${dev.isDefault ? 'Active Windows Default' : 'Click to set active output'}</div>
                      </div>
                      <span class="cc-badge-pill ${dev.isDefault ? 'is-good' : ''}">${dev.isDefault ? 'Active' : 'Use'}</span>
                    </button>
                    <button type="button"
                            class="cc-btn cc-btn-sm cc-pin-audio-btn ${isPinned ? 'cc-btn-active-green' : ''}"
                            data-cc-focusable="true"
                            data-cc-focus-key="oobe-out-pin-${idx}"
                            data-cc-pin-audio="output"
                            data-cc-pin-audio-id="${escapeAttr(dev.id)}"
                            data-cc-pin-audio-name="${escapeAttr(dev.name)}"
                            data-cc-pin-active="${isPinned ? 'true' : 'false'}">
                      ${isPinned ? '★ Pinned' : '★ Pin TV'}
                    </button>
                  </div>
                `;
                    })
                    .join('')
                : '<div class="cc-empty-inline">Scanning audio playback outputs...</div>'
            }
          </div>
          <div class="cc-setting-row" style="margin-top:10px;">
            <div>
              <div class="cc-sys-title">Controller Audio Hijack Guard</div>
              <div class="cc-sys-sub">Automatically restores TV audio if DualSense speaker/jack steals default output</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.audioHijackGuard,
              focusKey: 'oobe-hijack-guard',
              action: 'set-audio-hijack-guard'
            })}
          </div>
        </div>
      `;
    } else if (this.oobeStep === 3) {
      const pad = this.nativePad;
      const gyroLine = pad?.hasGyro
        ? `Gyro IMU: X ${pad.gyroX} • Y ${pad.gyroY} • Z ${pad.gyroZ}`
        : pad?.connected
        ? 'XInput Pad: Right-Stick Precision Air Mouse Active'
        : 'Waiting for controller IMU telemetry...';
      stepBody = `
        <div class="cc-oobe-panel">
          <div class="cc-oobe-pad-head">
            <span class="cc-badge-pill is-good" data-cc-pad-gyro="true">${escapeHtml(gyroLine)}</span>
            <span class="cc-badge-pill">Zero Bias: (${this.gyroBias.x}, ${this.gyroBias.y}, ${this.gyroBias.z})</span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Rest-State Drift Calibration</div>
              <div class="cc-sys-sub">${escapeHtml(this.gyroStatusMsg || 'Set controller flat on a table or lap and hold still before calibrating.')}</div>
            </div>
            <div class="cc-sys-row-actions">
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="oobe-gyro-calibrate"
                      data-cc-action="oobe-gyro-calibrate"
                      ${this.gyroCalibrating ? 'disabled' : ''}>
                ${this.gyroCalibrating ? 'Calibrating...' : 'Calibrate Zero'}
              </button>
              <button type="button"
                      class="cc-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="oobe-gyro-test"
                      data-cc-action="toggle-air-mouse">
                🖱️ Test Air Mouse
              </button>
            </div>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Gyro Sensitivity</div>
              <div class="cc-sys-sub">Controls pointer travel speed during Air Mouse</div>
            </div>
            <div class="cc-meter-bar-row">
              <button type="button" class="cc-mini-btn" data-cc-focusable="true" data-cc-focus-key="oobe-gyro-sens-down" data-cc-action="oobe-gyro-sens-down">−</button>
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
              focusKey: 'oobe-gyro-invert',
              action: 'oobe-gyro-invert'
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
              <div class="cc-sys-sub">${this.lastSnapshot.authenticated ? `Signed in as ${escapeHtml(this.lastSnapshot.selfName || 'Discord Player')}` : 'Discord sign-in opens automatically behind the console HUD'}</div>
            </div>
            <span class="cc-badge-pill ${this.lastSnapshot.authenticated ? 'is-good' : 'is-warn'}">
              ${this.lastSnapshot.authenticated ? '✓ Signed In' : 'Sign-In Ready'}
            </span>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Spotify Web Player</div>
              <div class="cc-sys-sub">${spAuthed ? 'Authenticated & synced for Voice Hub playback' : 'Optional sign-in directly to accounts.spotify.com'}</div>
            </div>
            <button type="button"
                    class="cc-btn cc-btn-sm ${spAuthed ? 'cc-btn-active-green' : 'cc-btn-primary'}"
                    data-cc-focusable="true"
                    data-cc-focus-key="oobe-sp-login"
                    data-cc-action="sp-open-login">
              ${spAuthed ? '✓ Re-Open Spotify' : 'Sign In to Spotify'}
            </button>
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Start on Windows Boot</div>
              <div class="cc-sys-sub">Launch CouchCord silently or in Console Shell when signing into Windows</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: autoBootReady,
              focusKey: 'oobe-autostart',
              action: 'set-toggle-autostart',
              extraAttrs: `data-cc-autostart-next="${autoBootReady ? 'false' : 'true'}"`
            })}
          </div>
          <div class="cc-setting-row">
            <div>
              <div class="cc-sys-title">Couch Shell Mode (Fullscreen Console Boot)</div>
              <div class="cc-sys-sub">Boot straight into TV fullscreen HUD with 1-click Exit to Desktop anytime</div>
            </div>
            ${this.renderConsoleToggle({
              isOn: this.couchShellMode,
              focusKey: 'oobe-shell-mode',
              action: 'set-toggle-shell-mode'
            })}
          </div>
        </div>
      `;
    }

    const overscanBrackets =
      this.oobeStep === 1
        ? `
      <div class="cc-overscan-frame" aria-hidden="true">
        <span class="cc-corner tl"></span>
        <span class="cc-corner tr"></span>
        <span class="cc-corner bl"></span>
        <span class="cc-corner br"></span>
      </div>
    `
        : '';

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
            ${steps
              .map(
                (label, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm cc-oobe-step-btn ${this.oobeStep === idx ? 'cc-btn-primary' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="guide-step-${idx}"
                      data-cc-oobe-step="${idx}">
                ${label}
              </button>
            `
              )
              .join('')}
          </div>

          ${stepBody}

          <div class="cc-modal-actions cc-oobe-actions">
            ${
              this.oobeStep > 0
                ? `<button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="guide-prev" data-cc-oobe-prev="true">← Back</button>`
                : ''
            }
            ${
              this.oobeStep < 4
                ? `<button type="button" class="cc-btn cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="guide-next" data-cc-oobe-next="true">Next Step →</button>`
                : `<button type="button" class="cc-btn cc-btn-active-green" data-cc-focusable="true" data-cc-focus-key="guide-close" data-cc-guide-close="true">Finish Setup (✕)</button>`
            }
            <button type="button" class="cc-btn" data-cc-focusable="true" data-cc-focus-key="guide-skip" data-cc-guide-close="true">
              Close (○)
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private renderQuickModal(friend: FriendItem): string {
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

  private renderDmActionModal(friend: FriendItem): string {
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

  private renderGroupModal(group: FriendItem): string {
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

  private getDedupedPickerFriends(snap: DomBridgeSnapshot): Array<{
    pickKey: string;
    name: string;
    subtitle: string;
    initials: string;
    avatarUrl: string | null;
    color: string;
    status: 'ingame' | 'online' | 'idle' | 'dnd' | 'offline';
  }> {
    const seen = new Set<string>();
    const out: Array<{
      pickKey: string;
      name: string;
      subtitle: string;
      initials: string;
      avatarUrl: string | null;
      color: string;
      status: 'ingame' | 'online' | 'idle' | 'dnd' | 'offline';
    }> = [];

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

  private renderGroupPickerModal(snap: DomBridgeSnapshot): string {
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

  private renderSoundboardModal(snap: DomBridgeSnapshot): string {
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

  private renderMessageModal(msg: ChatMessage): string {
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

  private renderLightboxModal(url: string): string {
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

  private openDisplayConfirmModal(width: number, height: number, refreshHz: number): void {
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
      const el = this.modalSlotEl.querySelector<HTMLElement>('#cc-display-countdown');
      if (el) {
        el.textContent = `Reverting automatically in ${this.displayCountdown}s`;
      }
      if (this.displayCountdown <= 0) {
        this.closeConfirmModal();
        this.refreshSystemSnapshot();
      }
    }, 1000);
  }

  private adjustSpotifyVolume(delta: number): void {
    const curr = this.spotifySnap?.volume ?? 100;
    const next = Math.max(0, Math.min(100, curr + delta));
    this.spVolHoldUntil = Date.now() + 1800;
    if (this.spotifySnap) {
      this.spotifySnap = { ...this.spotifySnap, volume: next };
      const fill = this.mainEl.querySelector<HTMLElement>('.cc-sp-vol-bar .cc-telemetry-fill');
      if (fill) fill.style.width = `${next}%`;
      const pctEl = this.mainEl.querySelector<HTMLElement>('.cc-sp-vol-pct');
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

  private handleRootClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const snap = this.lastSnapshot;

    // 1. Modal backdrop clicks
    if (target.id === 'couchcord-confirm-modal') {
      this.closeConfirmModal();
      return;
    }
    if (target.id === 'couchcord-custom-game-modal') {
      this.closeCustomGameModal();
      return;
    }
    if (target.id === 'couchcord-game-manage-modal') {
      this.closeGameManageModal();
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
    if (target.id === 'couchcord-ds4-import-modal') {
      this.closeDs4ImportModal();
      return;
    }
    if (target.id === 'couchcord-uninstall-modal') {
      this.closeUninstallModal();
      return;
    }

    // 1a. Settings category sidebar & header pad shortcut
    const settingsJump = target.closest<HTMLElement>('[data-cc-settings-jump]');
    if (settingsJump) {
      const cat = (settingsJump.getAttribute('data-cc-settings-jump') || 'controller') as SettingsCategoryId;
      this.settingsCategory = cat;
      this.activeTab = 'settings';
      this.onTabActivated();
      return;
    }

    const settingsCatBtn = target.closest<HTMLElement>('[data-cc-settings-cat]');
    if (settingsCatBtn) {
      const cat = (settingsCatBtn.getAttribute('data-cc-settings-cat') || 'controller') as SettingsCategoryId;
      if (this.settingsCategory !== cat) {
        this.settingsCategory = cat;
        this.studioCaptureSource = null;
        sfx.tab();
        this.lastFocusedKey = `set-cat-${cat}`;
        if (cat === 'controller') {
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

    // 1b. Controller Studio direct selectors
    const stSubBtn = target.closest<HTMLElement>('[data-cc-studio-subtab]');
    if (stSubBtn) {
      const sub = (stSubBtn.getAttribute('data-cc-studio-subtab') || 'curves') as StudioSubTab;
      if (this.studioSubTab !== sub) {
        this.studioSubTab = sub;
        this.studioCaptureSource = null;
        sfx.tab();
        this.render(this.lastSnapshot);
      }
      return;
    }
    const stSideBtn = target.closest<HTMLElement>('[data-cc-studio-stick]');
    if (stSideBtn) {
      const side = stSideBtn.getAttribute('data-cc-studio-stick') === 'right' ? 'right' : 'left';
      if (this.studioStickSide !== side) {
        this.studioStickSide = side;
        sfx.nav();
        this.render(this.lastSnapshot);
      }
      return;
    }
    const stPresetBtn = target.closest<HTMLElement>('[data-cc-studio-preset]');
    if (stPresetBtn) {
      const preset = stPresetBtn.getAttribute('data-cc-studio-preset') || 'balanced';
      sfx.select();
      this.applyStudioPreset(preset);
      return;
    }
    const stFixDriftBtn = target.closest<HTMLElement>('[data-cc-studio-fix-drift]');
    if (stFixDriftBtn) {
      sfx.select();
      this.mutateActiveProfile((p) => {
        p.leftStick.innerDeadzone = Math.min(0.28, Math.round((p.leftStick.innerDeadzone + 0.03) * 100) / 100);
        p.rightStick.innerDeadzone = Math.min(0.28, Math.round((p.rightStick.innerDeadzone + 0.03) * 100) / 100);
      }, 'Stick Drift Guard Increased (+3%)');
      return;
    }
    const stCurveBtn = target.closest<HTMLElement>('[data-cc-studio-curve]');
    if (stCurveBtn) {
      const curve = (stCurveBtn.getAttribute('data-cc-studio-curve') || 'linear') as StickCurveKind;
      sfx.select();
      this.mutateActiveProfile((p) => {
        if (this.studioStickSide === 'left') p.leftStick.curve = curve;
        else p.rightStick.curve = curve;
      });
      return;
    }
    const stFieldBtn = target.closest<HTMLElement>('[data-cc-studio-field]');
    if (stFieldBtn) {
      const field = stFieldBtn.getAttribute('data-cc-studio-field') || '';
      const delta = Number(stFieldBtn.getAttribute('data-cc-studio-delta') || '0');
      if (field && Number.isFinite(delta)) {
        sfx.nav();
        this.adjustStudioField(field, delta);
      }
      return;
    }
    const stToggleBtn = target.closest<HTMLElement>('[data-cc-studio-toggle]');
    if (stToggleBtn) {
      const field = stToggleBtn.getAttribute('data-cc-studio-toggle') || '';
      if (field) {
        sfx.select();
        this.toggleStudioField(field);
      }
      return;
    }
    const stModeBtn = target.closest<HTMLElement>('[data-cc-studio-output-mode]');
    if (stModeBtn) {
      const mode = (stModeBtn.getAttribute('data-cc-studio-output-mode') || 'passthrough') as OutputMode;
      sfx.select();
      this.mutateActiveProfile((p) => {
        p.outputMode = mode;
        p.hidePhysicalPad = mode !== 'passthrough';
      }, `Output mode: ${mode === 'passthrough' ? 'Native Passthrough' : mode === 'virtual_x360' ? 'Virtual Xbox 360' : 'Virtual DS4'}`);
      return;
    }
    const stProfBtn = target.closest<HTMLElement>('[data-cc-studio-select-profile]');
    if (stProfBtn && this.controllerStore) {
      const id = stProfBtn.getAttribute('data-cc-studio-select-profile') || '';
      if (id && id !== this.controllerStore.activeProfileId) {
        sfx.select();
        this.studioCaptureSource = null;
        this.commitControllerStore({ ...this.controllerStore, activeProfileId: id });
      }
      return;
    }
    const stCapBtn = target.closest<HTMLElement>('[data-cc-studio-capture]');
    if (stCapBtn) {
      const src = stCapBtn.getAttribute('data-cc-studio-capture') || '';
      if (src) {
        sfx.select();
        this.studioCaptureSource = this.studioCaptureSource === src ? null : src;
        this.render(this.lastSnapshot);
      }
      return;
    }
    const stBindChip = target.closest<HTMLElement>('[data-cc-studio-bind-kind]');
    if (stBindChip) {
      const kind = (stBindChip.getAttribute('data-cc-studio-bind-kind') || 'unbound') as MappingTargetKind;
      const val = stBindChip.getAttribute('data-cc-studio-bind-val') || '';
      this.applyStudioBinding(kind, val);
      return;
    }
    const stClearRule = target.closest<HTMLElement>('[data-cc-studio-clear-rule]');
    if (stClearRule) {
      const src = stClearRule.getAttribute('data-cc-studio-clear-rule') || '';
      if (src) {
        sfx.nav();
        this.studioCaptureSource = null;
        this.mutateActiveProfile((p) => {
          p.mappings = p.mappings.filter((m) => m.source !== src);
        }, 'Reset to Native Default');
      }
      return;
    }
    const stMacroSel = target.closest<HTMLElement>('[data-cc-studio-macro-sel]');
    if (stMacroSel) {
      const id = stMacroSel.getAttribute('data-cc-studio-macro-sel') || '';
      if (id) {
        sfx.nav();
        this.studioMacroEditId = id;
        this.render(this.lastSnapshot);
      }
      return;
    }
    const stMacroDel = target.closest<HTMLElement>('[data-cc-studio-macro-del]');
    if (stMacroDel) {
      const id = stMacroDel.getAttribute('data-cc-studio-macro-del') || '';
      if (id) {
        sfx.select();
        this.mutateActiveProfile((p) => {
          p.macros = p.macros.filter((m) => m.id !== id);
          p.mappings = p.mappings.filter((m) => m.macroId !== id);
        }, 'Macro deleted');
      }
      return;
    }
    const stMacroMode = target.closest<HTMLElement>('[data-cc-studio-macro-mode]');
    if (stMacroMode) {
      const id = stMacroMode.getAttribute('data-cc-studio-macro-mode') || '';
      const order: MacroTriggerMode[] = ['on_press', 'while_held', 'toggle'];
      sfx.select();
      this.mutateActiveProfile((p) => {
        const m = p.macros.find((item) => item.id === id);
        if (m) m.mode = order[(order.indexOf(m.mode) + 1) % order.length];
      });
      return;
    }
    const stStepDel = target.closest<HTMLElement>('[data-cc-studio-step-del]');
    if (stStepDel) {
      const [id, idxRaw] = (stStepDel.getAttribute('data-cc-studio-step-del') || '').split(':');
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
    const stStepAdd = target.closest<HTMLElement>('[data-cc-studio-mstep]');
    if (stStepAdd) {
      const [id, kind] = (stStepAdd.getAttribute('data-cc-studio-mstep') || '').split(':');
      if (!id || !kind) return;
      if (kind === 'key_tap') {
        sfx.select();
        this.osk.open(null, {
          targetLabel: 'Macro Key Name (e.g. F10, Space, Enter, E)',
          onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
          onClose: () => this.onFocusRestore?.('studio-mstep-key'),
          onSubmitText: (txt) => {
            const clean = txt.trim();
            if (!clean) return;
            this.mutateActiveProfile((p) => {
              const m = p.macros.find((item) => item.id === id);
              if (m) m.steps.push({ action: 'key_tap', value: clean, delayMs: 40 });
            });
          }
        });
      } else if (kind === 'mouse_click') {
        sfx.select();
        this.mutateActiveProfile((p) => {
          const m = p.macros.find((item) => item.id === id);
          if (m) m.steps.push({ action: 'mouse_click', value: 'LEFT', delayMs: 40 });
        });
      } else if (kind === 'wait_ms') {
        sfx.select();
        this.mutateActiveProfile((p) => {
          const m = p.macros.find((item) => item.id === id);
          if (m) m.steps.push({ action: 'wait_ms', value: '50', delayMs: 50 });
        });
      }
      return;
    }
    const stRgbBtn = target.closest<HTMLElement>('[data-cc-studio-rgb]');
    if (stRgbBtn) {
      const [r, g, b] = (stRgbBtn.getAttribute('data-cc-studio-rgb') || '').split(',').map(Number);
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
    const stRuleCycle = target.closest<HTMLElement>('[data-cc-studio-rule-cycle]');
    if (stRuleCycle && this.controllerStore) {
      const id = stRuleCycle.getAttribute('data-cc-studio-rule-cycle') || '';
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
    const stRuleToggle = target.closest<HTMLElement>('[data-cc-studio-rule-toggle]');
    if (stRuleToggle && this.controllerStore) {
      const id = stRuleToggle.getAttribute('data-cc-studio-rule-toggle') || '';
      const nextStore = structuredClone(this.controllerStore);
      const rule = nextStore.autoRules.find((r) => r.id === id);
      if (rule) {
        rule.enabled = !rule.enabled;
        sfx.select();
        this.commitControllerStore(nextStore);
      }
      return;
    }
    const stRuleDel = target.closest<HTMLElement>('[data-cc-studio-rule-del]');
    if (stRuleDel && this.controllerStore) {
      const id = stRuleDel.getAttribute('data-cc-studio-rule-del') || '';
      const nextStore = structuredClone(this.controllerStore);
      nextStore.autoRules = nextStore.autoRules.filter((r) => r.id !== id);
      sfx.select();
      this.commitControllerStore(nextStore, 'Auto-profile rule removed');
      return;
    }
    const stQuickRule = target.closest<HTMLElement>('[data-cc-studio-quick-rule]');
    if (stQuickRule && this.controllerStore) {
      const [exe, title] = (stQuickRule.getAttribute('data-cc-studio-quick-rule') || '').split('::');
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
    const ds4TogglePath = target.closest<HTMLElement>('[data-cc-ds4-toggle-path]');
    if (ds4TogglePath) {
      const path = ds4TogglePath.getAttribute('data-cc-ds4-toggle-path') || '';
      if (path) {
        sfx.nav();
        if (this.ds4SelectedPaths.has(path)) this.ds4SelectedPaths.delete(path);
        else this.ds4SelectedPaths.add(path);
        this.render(this.lastSnapshot);
      }
      return;
    }

    // 2. Guide / OOBE modal buttons
    const oobeStepBtn = target.closest<HTMLElement>('[data-cc-oobe-step]');
    if (oobeStepBtn) {
      const nextStep = Math.max(0, Math.min(4, Number(oobeStepBtn.getAttribute('data-cc-oobe-step') || '0'))) as 0 | 1 | 2 | 3 | 4;
      sfx.tab();
      this.oobeStep = nextStep;
      this.lastFocusedKey = `guide-step-${nextStep}`;
      this.render(this.lastSnapshot);
      return;
    }
    if (target.closest('[data-cc-oobe-prev]')) {
      sfx.nav();
      this.oobeStep = Math.max(0, this.oobeStep - 1) as 0 | 1 | 2 | 3 | 4;
      this.lastFocusedKey = this.oobeStep === 0 ? 'guide-next' : 'guide-prev';
      this.render(this.lastSnapshot);
      return;
    }
    if (target.closest('[data-cc-oobe-next]')) {
      sfx.select();
      this.oobeStep = Math.min(4, this.oobeStep + 1) as 0 | 1 | 2 | 3 | 4;
      this.lastFocusedKey = this.oobeStep === 4 ? 'guide-close' : 'guide-next';
      this.render(this.lastSnapshot);
      return;
    }
    const oobeScaleBtn = target.closest<HTMLElement>('[data-cc-oobe-scale]');
    if (oobeScaleBtn) {
      const scalePct = Number(oobeScaleBtn.getAttribute('data-cc-oobe-scale') || '100');
      sfx.select();
      this.setDisplayCalibration(this.tvSafeZonePct, scalePct);
      this.pushToast('10-Foot UI Scale', `${scalePct}% applied`, 'green');
      return;
    }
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
    const confirmExec = target.closest<HTMLElement>('[data-cc-confirm-exec]');
    if (confirmExec) {
      const modal = this.confirmModal;
      if (!modal) return;
      const mode = confirmExec.getAttribute('data-cc-confirm-exec');
      if (modal.kind === 'update-available') {
        if (mode === 'primary' && this.lastSnapshot.inVoice) {
          this.confirmModal = {
            title: 'Update during voice chat?',
            subtitle: 'Restarting CouchCord may disconnect your active call. Update now or choose Not now to defer.',
            confirmLabel: 'Restart and update',
            altLabel: 'Not now',
            kind: 'update-voice-confirm'
          };
          this.lastFocusedKey = 'confirm-primary';
          this.render(this.lastSnapshot);
          sfx.select();
          return;
        }
        this.closeConfirmModal();
        sfx.select();
        if (mode === 'primary') {
          void this.installAvailableUpdate();
        }
        return;
      }
      if (modal.kind === 'update-voice-confirm') {
        this.closeConfirmModal();
        sfx.select();
        if (mode === 'primary') {
          void this.installAvailableUpdate();
        }
        return;
      }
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
    const presetBtn = target.closest<HTMLElement>('[data-cc-send-preset]');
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
    const grpSync = target.closest<HTMLElement>('[data-cc-group-sync]');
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
    const grpCall = target.closest<HTMLElement>('[data-cc-group-call]');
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
    const grpChat = target.closest<HTMLElement>('[data-cc-group-chat]');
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
    const grpInvite = target.closest<HTMLElement>('[data-cc-group-invite]');
    if (grpInvite) {
      const id = grpInvite.getAttribute('data-cc-group-invite') || '';
      const grp = snap.friends.find((f) => f.id === id);
      if (grp) {
        this.bridge.openDm(grp.href || grp.id);
      }
      this.openGroupPicker('invite');
      return;
    }
    const gpToggle = target.closest<HTMLElement>('[data-cc-gp-toggle]');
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
    const sbClip = target.closest<HTMLElement>('[data-cc-sb-clip]');
    if (sbClip) {
      const idOrName = sbClip.getAttribute('data-cc-sb-clip') || '';
      const label = sbClip.getAttribute('data-cc-sb-name') || idOrName;
      if (idOrName) {
        sfx.select();
        (this.bridge as Wave2Bridge).playSoundboardClip?.(idOrName);
        this.pushToast('Soundboard', `Playing ${label}`, 'blurple');
      }
      return;
    }
    const msgReact = target.closest<HTMLElement>('[data-cc-msg-react]');
    if (msgReact && this.activeMessageTarget) {
      const emoji = msgReact.getAttribute('data-cc-msg-react') || '';
      const msg = this.activeMessageTarget;
      if (emoji) {
        sfx.select();
        (this.bridge as Wave2Bridge).reactToMessage?.(msg.id, emoji);
        this.pushToast('Reaction Added', `${emoji} on ${msg.author}'s message`, 'blurple');
        this.closeMessageModal();
      }
      return;
    }
    const msgViewImg = target.closest<HTMLElement>('[data-cc-msg-view-img]');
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
    const dmCall = target.closest<HTMLElement>('[data-cc-dm-call]');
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
    const dmChat = target.closest<HTMLElement>('[data-cc-dm-chat]');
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
    const dmPing = target.closest<HTMLElement>('[data-cc-dm-ping]');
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
    const pinVc = target.closest<HTMLElement>('[data-cc-pin-vc]');
    if (pinVc) {
      const vcId = pinVc.getAttribute('data-cc-pin-vc') || '';
      if (vcId) {
        sfx.select();
        this.bridge.togglePinChannel(vcId);
      }
      return;
    }

    const pinAudio = target.closest<HTMLElement>('[data-cc-pin-audio]');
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

    const ownVolStep = target.closest<HTMLElement>('[data-cc-own-vol-step]');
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

    const volDelta = target.closest<HTMLElement>('[data-cc-vol-delta]');
    if (volDelta) {
      const userId = volDelta.getAttribute('data-cc-vol-id') || '';
      const delta = Number(volDelta.getAttribute('data-cc-vol-delta') || '0');
      const current = snap.participants.find((p) => p.id === userId)?.volume ?? 100;
      sfx.nav();
      this.bridge.setUserVolume(userId, current + delta);
      return;
    }

    const userMute = target.closest<HTMLElement>('[data-cc-user-mute]');
    if (userMute) {
      const userId = userMute.getAttribute('data-cc-user-mute') || '';
      const muted = this.bridge.toggleUserLocalMute(userId);
      sfx.mute(muted);
      return;
    }

    const sysVolStep = target.closest<HTMLElement>('[data-cc-sys-vol-step]');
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

    const sysMute = target.closest<HTMLElement>('[data-cc-sys-mute]');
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

    const watchStream = target.closest<HTMLElement>('[data-cc-watch-stream]');
    if (watchStream) {
      const owner = watchStream.getAttribute('data-cc-watch-stream') || '';
      sfx.select();
      if (snap.isWatchingStream && owner && snap.activeStreamOwner === owner) {
        (this.bridge as Wave2Bridge).stopWatchingStream?.();
        this.pushToast('Stream Theater', 'Exited stream view', 'rose');
      } else {
        (this.bridge as Wave2Bridge).watchStream?.(owner || undefined);
        this.pushToast('Watching Stream', owner || 'Live Stream', 'green');
      }
      return;
    }

    const appVolStep = target.closest<HTMLElement>('[data-cc-app-vol-step]');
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

    const appMute = target.closest<HTMLElement>('[data-cc-app-mute]');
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

    const mixStep = target.closest<HTMLElement>('[data-cc-mix-step]');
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

    const callBtn = target.closest<HTMLElement>('[data-cc-call-btn]');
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

    const openDm = target.closest<HTMLElement>('[data-cc-open-dm]');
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

    const pingBtn = target.closest<HTMLElement>('[data-cc-ping-btn]');
    if (pingBtn) {
      const frId = pingBtn.getAttribute('data-cc-ping-btn') || '';
      const fr = snap.friends.find((f) => f.id === frId);
      if (fr) this.openQuickModal(fr);
      return;
    }

    const frTabBtn = target.closest<HTMLElement>('[data-cc-friends-tab]');
    if (frTabBtn) {
      const next = (frTabBtn.getAttribute('data-cc-friends-tab') || 'recent') as FriendsDirectoryTab;
      this.friendsFilter = next;
      sfx.tab();
      if (next !== 'recent') {
        this.bridge.syncFriendsDirectory(next);
      }
      this.lastFocusedKey = `fr-tab-${next}`;
      this.render(this.lastSnapshot);
      return;
    }

    const dirCall = target.closest<HTMLElement>('[data-cc-dir-call]');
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

    const dirMsg = target.closest<HTMLElement>('[data-cc-dir-msg]');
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

    const dirAccept = target.closest<HTMLElement>('[data-cc-dir-accept]');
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

    const dirDecline = target.closest<HTMLElement>('[data-cc-dir-decline]');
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

    const membersBtn = target.closest<HTMLElement>('[data-cc-members-btn]');
    if (membersBtn) {
      const frId = membersBtn.getAttribute('data-cc-members-btn') || '';
      const fr = snap.friends.find((f) => f.id === frId);
      if (fr) this.openGroupModal(fr);
      return;
    }

    // 6. Specific data attributes
    const tabBtn = target.closest<HTMLElement>('[data-cc-tab]');
    if (tabBtn) {
      const tab = tabBtn.getAttribute('data-cc-tab') as ConsoleTab;
      if (tab) this.setTab(tab);
      return;
    }

    const chanBtn = target.closest<HTMLElement>('[data-cc-select-channel]');
    if (chanBtn) {
      const chId = chanBtn.getAttribute('data-cc-select-channel') || '';
      const guildId = chanBtn.getAttribute('data-cc-channel-guild') || undefined;
      sfx.select();
      this.bridge.selectTextChannel(chId, guildId);
      return;
    }

    const joinVc = target.closest<HTMLElement>('[data-cc-join-vc]');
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

    const gamesFilterBtn = target.closest<HTMLElement>('[data-cc-games-filter]');
    if (gamesFilterBtn) {
      const filter = gamesFilterBtn.getAttribute('data-cc-games-filter') || 'all';
      sfx.nav();
      this.gamesStoreFilter = filter;
      this.render(this.lastSnapshot);
      return;
    }

    const profHzBtn = target.closest<HTMLElement>('[data-cc-profile-hz]');
    if (profHzBtn) {
      const hz = Number(profHzBtn.getAttribute('data-cc-profile-hz') || '120');
      if (this.currentGameProfile) {
        sfx.select();
        this.currentGameProfile.refreshHz = hz;
        this.render(this.lastSnapshot);
      }
      return;
    }

    const profileInput = target.closest<HTMLInputElement>('[data-cc-profile-field]');
    if (profileInput) {
      const field = profileInput.getAttribute('data-cc-profile-field');
      if (this.currentGameProfile && field) {
        this.currentGameProfile[field] = profileInput.value;
      }
      return;
    }

    const srvBtn = target.closest<HTMLElement>('[data-cc-select-srv]');
    if (srvBtn) {
      const guildId = srvBtn.getAttribute('data-cc-select-srv') || '';
      this.selectedGuildId = guildId;
      sfx.select();
      this.bridge.selectServer(guildId);
      return;
    }

    const closeHwndBtn = target.closest<HTMLElement>('[data-cc-close-hwnd]');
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

    const focusHwndBtn = target.closest<HTMLElement>('[data-cc-focus-hwnd]');
    if (focusHwndBtn) {
      const hwnd = Number(focusHwndBtn.getAttribute('data-cc-focus-hwnd') || '0');
      if (hwnd) {
        sfx.select();
        void ipc.focusAppWindow(hwnd).then(() => this.refreshSystemSnapshot());
      }
      return;
    }

    const audioBtn = target.closest<HTMLElement>('[data-cc-audio-id]');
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

    const launcherBtn = target.closest<HTMLElement>('[data-cc-launcher-id]');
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

    const dispModeBtn = target.closest<HTMLElement>('[data-cc-disp-mode]');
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
            const applied = res as DisplaySummary;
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

    const btBtn = target.closest<HTMLElement>('[data-cc-bt-id]');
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

    const manageGameBtn = target.closest<HTMLElement>('[data-cc-manage-game]');
    if (manageGameBtn) {
      const id = manageGameBtn.getAttribute('data-cc-manage-game') || '';
      if (id) {
        this.openGameManageModal(id);
      }
      return;
    }

    const launchGameBtn = target.closest<HTMLElement>('[data-cc-launch-game]');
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

    const refreshCoverBtn = target.closest<HTMLElement>('[data-cc-refresh-cover]');
    if (refreshCoverBtn) {
      const id = refreshCoverBtn.getAttribute('data-cc-refresh-cover') || '';
      const title = refreshCoverBtn.getAttribute('data-cc-game-title') || 'Game';
      if (id && !this.gameCoverRefreshingId) {
        sfx.select();
        this.gameCoverRefreshingId = id;
        this.render(this.lastSnapshot);
        void ipc.refreshGameCover(id).then((url) => {
          this.gameCoverRefreshingId = null;
          if (url && url.startsWith('data:image/')) {
            this.gameCovers.set(id, url);
            this.pushToast('Cover Art Updated', title, 'green');
          } else {
            this.pushToast('Cover Art Not Found', `No cover image matched "${title}" online`, 'rose');
          }
          this.render(this.lastSnapshot);
        });
      }
      return;
    }

    const removeGameBtn = target.closest<HTMLElement>('[data-cc-remove-game]');
    if (removeGameBtn) {
      const id = removeGameBtn.getAttribute('data-cc-remove-game') || '';
      const title = removeGameBtn.getAttribute('data-cc-game-title') || 'Game';
      if (id) {
        sfx.nav();
        if (this.gameManageTargetId === id) {
          this.gameManageTargetId = null;
          this.lastFocusedKey = this.preModalFocusKey ?? 'games-add-custom';
          this.preModalFocusKey = null;
        }
        void ipc.removeCustomGame(id).then(() => {
          this.gameLibrary = this.gameLibrary.filter((g) => g.id !== id);
          this.gameCovers.delete(id);
          this.pushToast('Removed Custom Game', title, 'rose');
          this.render(this.lastSnapshot);
        });
      }
      return;
    }

    const cgRootBtn = target.closest<HTMLElement>('[data-cc-cg-root]');
    if (cgRootBtn) {
      const dirPath = cgRootBtn.getAttribute('data-cc-cg-root') || '';
      if (dirPath) {
        sfx.select();
        this.loadDirectoryForModal(dirPath);
      }
      return;
    }

    const cgDirBtn = target.closest<HTMLElement>('[data-cc-cg-dir]');
    if (cgDirBtn) {
      const dirPath = cgDirBtn.getAttribute('data-cc-cg-dir') || '';
      if (dirPath) {
        sfx.select();
        this.loadDirectoryForModal(dirPath);
      }
      return;
    }

    const cgFileBtn = target.closest<HTMLElement>('[data-cc-cg-file]');
    if (cgFileBtn) {
      const exePath = cgFileBtn.getAttribute('data-cc-cg-file') || '';
      if (exePath) {
        sfx.select();
        this.customGameExePath = exePath;
        if (!this.customGameTitle.trim()) {
          this.customGameTitle = this.deriveTitleFromPath(exePath);
        }
        this.customGameError = '';
        this.lastFocusedKey = 'cg-submit';
        this.render(this.lastSnapshot);
      }
      return;
    }

    const wifiBtn = target.closest<HTMLElement>('[data-cc-wifi-ssid]');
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

    const powerBtn = target.closest<HTMLElement>('[data-cc-power]');
    if (powerBtn) {
      const action = (powerBtn.getAttribute('data-cc-power') || 'sleep') as
        | 'sleep'
        | 'restart'
        | 'shutdown';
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

    const spCmdBtn = target.closest<HTMLElement>('[data-cc-sp-cmd]');
    if (spCmdBtn) {
      const cmd = spCmdBtn.getAttribute('data-cc-sp-cmd') || '';
      if (cmd) {
        sfx.select();
        void ipc.spotifyControl(cmd);
      }
      return;
    }

    const spViewBtn = target.closest<HTMLElement>('[data-cc-sp-view]');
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

    const spFilterBtn = target.closest<HTMLElement>('[data-cc-sp-filter]');
    if (spFilterBtn) {
      const f = (spFilterBtn.getAttribute('data-cc-sp-filter') || 'all') as
        | 'all'
        | 'playlist'
        | 'album'
        | 'station'
        | 'artist';
      this.spotifyFilter = f;
      sfx.nav();
      this.render(this.lastSnapshot);
      return;
    }

    const spRecentBtn = target.closest<HTMLElement>('[data-cc-sp-recent]');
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

    const spSeekRow = target.closest<HTMLElement>('[data-cc-spotify-seek="true"]');
    if (spSeekRow) {
      const bar = spSeekRow.querySelector<HTMLElement>('.cc-sp-seek-bar');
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

    const spColBtn = target.closest<HTMLElement>('[data-cc-sp-collection]');
    if (spColBtn) {
      const href = spColBtn.getAttribute('data-cc-sp-collection') || '';
      if (href) {
        sfx.select();
        void ipc.spotifyControl('play-collection', href, 0);
      }
      return;
    }

    const spTrackBtn = target.closest<HTMLElement>('[data-cc-sp-track]');
    if (spTrackBtn) {
      const idx = Number(spTrackBtn.getAttribute('data-cc-sp-track'));
      if (Number.isFinite(idx)) {
        sfx.select();
        void ipc.spotifyControl('play-track', null, idx);
      }
      return;
    }

    // 7. Generic action dispatch
    const actionEl = target.closest<HTMLElement>('[data-cc-action]');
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
          const b = this.bridge as Wave2Bridge;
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
          const ok = (this.bridge as Wave2Bridge).toggleScreenShare?.() !== false;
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
          (this.bridge as Wave2Bridge).openSoundboard?.();
          this.pushToast('Soundboard', 'Refreshing clips from Discord...', 'blurple');
          return;
        case 'sb-close':
          sfx.nav();
          this.closeSoundboardModal();
          return;
        case 'exit-theater':
          sfx.nav();
          (this.bridge as Wave2Bridge).stopWatchingStream?.();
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
              (this.bridge as Wave2Bridge).replyToMessage?.(msg.id, trimmed);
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
          (this.bridge as Wave2Bridge).markChannelRead?.();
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
          const order: Array<'online' | 'idle' | 'dnd' | 'invisible'> = ['online', 'idle', 'dnd', 'invisible'];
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
        case 'open-add-custom-game':
          this.openCustomGameModal();
          return;
        case 'cg-close':
          sfx.nav();
          this.closeCustomGameModal();
          return;
        case 'cg-parent':
          if (this.customGameListing?.parentPath) {
            sfx.select();
            this.loadDirectoryForModal(this.customGameListing.parentPath);
          }
          return;
        case 'cg-osk-path':
          sfx.select();
          this.osk.open(null, {
            targetLabel: 'Enter Game Executable Path (e.g. C:\\Games\\Game.exe)',
            initialText: this.customGameExePath,
            onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
            onClose: () => this.onFocusRestore?.('cg-osk-path'),
            onSubmitText: (text) => {
              const cleaned = text.trim().replace(/^"|"$/g, '');
              if (!cleaned) return;
              this.customGameExePath = cleaned;
              if (!this.customGameTitle.trim()) {
                this.customGameTitle = this.deriveTitleFromPath(cleaned);
              }
              this.customGameError = '';
              this.render(this.lastSnapshot);
            }
          });
          return;
        case 'cg-osk-title':
          sfx.select();
          this.osk.open(null, {
            targetLabel: 'Enter Game Title (Used for Cover Art Lookup)',
            initialText: this.customGameTitle,
            onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
            onClose: () => this.onFocusRestore?.('cg-osk-title'),
            onSubmitText: (text) => {
              this.customGameTitle = text.trim();
              this.render(this.lastSnapshot);
            }
          });
          return;
        case 'cg-submit':
          this.submitCustomGameModal();
          return;
        case 'prof-toggle-hdr':
          if (this.currentGameProfile) {
            sfx.select();
            this.currentGameProfile.hdrEnabled = !this.currentGameProfile.hdrEnabled;
            this.render(this.lastSnapshot);
          }
          return;
        case 'prof-toggle-borderless':
          if (this.currentGameProfile) {
            sfx.select();
            this.currentGameProfile.borderless = !this.currentGameProfile.borderless;
            this.render(this.lastSnapshot);
          }
          return;
        case 'gm-save-profile':
          if (this.currentGameProfile) {
            sfx.select();
            void ipc.saveGameProfile(this.currentGameProfile).then(() => {
              this.pushToast('Launch Profile Saved', 'Custom flags, HDR & scripts updated for game', 'green');
            });
          }
          return;
        case 'gm-close':
          sfx.nav();
          this.closeGameManageModal();
          return;
        case 'gm-play': {
          const game = this.gameManageTargetId
            ? this.gameLibrary.find((g) => g.id === this.gameManageTargetId) || null
            : null;
          this.closeGameManageModal();
          if (game) {
            sfx.select();
            if (game.isRunning && game.hwnd) {
              void ipc.focusAppWindow(game.hwnd).then((msg) => {
                if (msg) this.pushToast('Returning to Game', msg, 'green');
              });
            } else if (game.launchUri) {
              void ipc.launchGame(game.launchUri).then((msg) => {
                if (msg !== null) {
                  this.pushToast('Launching Game', msg || game.title, 'green');
                } else {
                  this.pushToast('Launch Failed', ipc.getLastError() || `Could not launch ${game.title}`, 'rose');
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
        case 'games-scroll-top':
          sfx.nav();
          if (this.mainEl) {
            this.mainEl.scrollTo({ top: 0, behavior: 'auto' });
          }
          this.lastFocusedKey = 'games-add-custom';
          this.onFocusRestore?.('games-add-custom');
          return;
        case 'refresh-games':
          sfx.select();
          this.loadGameLibrary(true);
          this.pushToast('Scanning Game Library', 'Checking Steam, Epic & Custom games...', 'blurple');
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
        case 'check-for-updates':
          sfx.select();
          if (this.availableUpdate) {
            this.updatePromptRequested = true;
            this.updatePromptDismissed = false;
            this.openUpdatePrompt();
          } else {
            void this.checkForUpdates(true);
          }
          return;
        case 'toggle-update-prompts':
          sfx.select();
          this.toggleUpdatePrompts();
          return;
        case 'open-guide':
          this.openGuideModal(0);
          return;
        case 'open-gyro-calibration':
          this.openGuideModal(3);
          return;
        case 'set-toggle-shell-mode': {
          const nextShell = !this.couchShellMode;
          this.couchShellMode = nextShell;
          sfx.select();
          void ipc.setCouchShellMode(nextShell).then((saved) => {
            if (typeof saved === 'boolean') {
              this.couchShellMode = saved;
            }
            this.pushToast(
              'Couch Shell Mode',
              this.couchShellMode ? 'Fullscreen console boot enabled' : 'Standard tray startup enabled',
              this.couchShellMode ? 'green' : 'blurple'
            );
            this.render(this.lastSnapshot);
          });
          this.render(this.lastSnapshot);
          return;
        }
        case 'exit-to-desktop':
          sfx.select();
          this.pushToast('Windows Desktop', 'CouchCord minimized to tray in background', 'blurple');
          if (this.onRequestDismiss) {
            this.onRequestDismiss();
          } else {
            void ipc.exitToDesktop();
          }
          return;
        case 'safe-zone-down':
          sfx.nav();
          this.setDisplayCalibration(this.tvSafeZonePct - 0.5, this.uiScalePct);
          return;
        case 'safe-zone-up':
          sfx.nav();
          this.setDisplayCalibration(this.tvSafeZonePct + 0.5, this.uiScalePct);
          return;
        case 'oobe-audio-chime':
          sfx.joinVoice();
          this.pushToast('Audio Chime', `Testing ${this.getPreferredAudioOutputName()}`, 'green');
          return;
        case 'oobe-gyro-calibrate':
          if (this.gyroCalibrating) return;
          sfx.select();
          this.gyroCalibrating = true;
          this.gyroStatusMsg = 'Sampling stationary IMU for 300ms... Keep controller still.';
          this.render(this.lastSnapshot);
          void ipc.calibrateGyroZero().then((cfg) => {
            this.gyroCalibrating = false;
            if (cfg) {
              this.gyroBias = { x: cfg.biasX, y: cfg.biasY, z: cfg.biasZ };
              this.gyroStatusMsg = `Calibrated! Bias locked at (${cfg.biasX}, ${cfg.biasY}, ${cfg.biasZ}).`;
              this.pushToast('Gyro Calibrated', 'Zero-drift baseline saved', 'green');
            } else {
              this.gyroStatusMsg = ipc.getLastError() || 'No gyroscope active; Right-Stick Air Mouse ready.';
              this.pushToast('Gyro Calibration', this.gyroStatusMsg, 'rose');
            }
            this.render(this.lastSnapshot);
          });
          return;
        case 'oobe-gyro-sens-down':
          sfx.nav();
          this.adjustGyroSettings(this.gyroSensitivity - 0.2, this.gyroInvertY);
          return;
        case 'oobe-gyro-sens-up':
          sfx.nav();
          this.adjustGyroSettings(this.gyroSensitivity + 0.2, this.gyroInvertY);
          return;
        case 'oobe-gyro-invert':
          sfx.select();
          this.adjustGyroSettings(this.gyroSensitivity, !this.gyroInvertY);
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
        case 'sp-open-login':
          sfx.tab();
          void ipc.spotifyOpenLogin().then((sp) => {
            if (sp) {
              this.setSpotifySnapshot(sp);
            } else {
              const err = ipc.getLastError();
              this.pushToast('Spotify Sign-In Error', err || 'Could not open Spotify sign-in', 'rose');
            }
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
        case 'studio-install-drivers': {
          if (this.driverInstallBusy) return;
          this.driverInstallBusy = true;
          sfx.select();
          this.render(this.lastSnapshot);
          void ipc.installVirtualDrivers('both').then((msg) => {
            this.driverInstallBusy = false;
            if (msg) {
              this.pushToast('Virtual Drivers Installed', msg, 'green');
            } else {
              this.pushToast('Driver Install Failed', ipc.getLastError() || 'winget install failed', 'rose');
            }
            this.loadControllerStudioData();
          });
          return;
        }
        case 'studio-reset-stick':
          sfx.select();
          this.mutateActiveProfile((p) => {
            const d = {
              innerDeadzone: 0.08,
              outerCap: 1.0,
              antiDeadzone: 0,
              axialSnap: 0,
              curve: 'linear' as StickCurveKind,
              sensitivity: 1.0,
              invertY: false
            };
            if (this.studioStickSide === 'left') p.leftStick = d;
            else p.rightStick = d;
          }, `Reset ${this.studioStickSide} stick curve`);
          return;
        case 'studio-prof-new':
          sfx.select();
          this.osk.open(null, {
            targetLabel: 'New Controller Profile Name',
            onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
            onClose: () => this.onFocusRestore?.('studio-prof-new'),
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
        case 'studio-prof-dup': {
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
        case 'studio-prof-set-desktop': {
          if (!this.controllerStore) return;
          const nextStore = structuredClone(this.controllerStore);
          nextStore.desktopProfileId = nextStore.activeProfileId;
          sfx.select();
          this.commitControllerStore(nextStore, 'Updated Desktop Default profile');
          return;
        }
        case 'studio-prof-del': {
          if (!this.controllerStore || this.controllerStore.profiles.length <= 1) return;
          const nextStore = structuredClone(this.controllerStore);
          const delId = nextStore.activeProfileId;
          nextStore.profiles = nextStore.profiles.filter((p) => p.id !== delId);
          nextStore.activeProfileId = nextStore.profiles[0].id;
          if (nextStore.desktopProfileId === delId) {
            nextStore.desktopProfileId = nextStore.profiles[0].id;
          }
          sfx.select();
          this.commitControllerStore(nextStore, 'Profile deleted');
          return;
        }
        case 'studio-macro-add':
          sfx.select();
          this.osk.open(null, {
            targetLabel: 'New Macro Name (e.g. Quick Loot)',
            onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
            onClose: () => this.onFocusRestore?.('studio-macro-add'),
            onSubmitText: (name) => {
              const clean = name.trim();
              if (!clean) return;
              const id = `macro-${Date.now()}`;
              this.studioMacroEditId = id;
              this.mutateActiveProfile((p) => {
                p.macros.push({
                  id,
                  name: clean,
                  mode: 'on_press',
                  steps: [{ action: 'key_tap', value: 'Space', delayMs: 40 }]
                });
              }, `Added macro "${clean}"`);
            }
          });
          return;
        case 'studio-cycle-tp-mode': {
          const order: TouchpadMode[] = ['touch_mouse', 'zone_buttons', 'passthrough'];
          sfx.select();
          this.mutateActiveProfile((p) => {
            p.touchpad.mode = order[(order.indexOf(p.touchpad.mode) + 1) % order.length];
          });
          return;
        }
        case 'studio-cycle-gyro-trigger': {
          const order: GyroAimTrigger[] = ['air_mouse_only', 'always_on', 'hold_l2', 'hold_r1'];
          sfx.select();
          this.mutateActiveProfile((p) => {
            p.gyro.trigger = order[(order.indexOf(p.gyro.trigger) + 1) % order.length];
          });
          return;
        }
        case 'studio-toggle-gyro-target':
          sfx.select();
          this.mutateActiveProfile((p) => {
            p.gyro.outputTarget = p.gyro.outputTarget === 'mouse' ? 'right_stick' : 'mouse';
          });
          return;
        case 'studio-test-rumble': {
          const prof = this.getActiveStudioProfile();
          const left = Math.min(255, Math.round((200 * (prof?.rumbleLeftPct ?? 100)) / 100));
          const right = Math.min(255, Math.round((200 * (prof?.rumbleRightPct ?? 100)) / 100));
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
        case 'studio-auto-add-osk':
          sfx.select();
          this.osk.open(null, {
            targetLabel: 'Process Executable Name (e.g. Helldivers2.exe)',
            onFocusReset: (key) => this.onFocusRestore?.(key ?? 'osk-start'),
            onClose: () => this.onFocusRestore?.('studio-auto-add-osk'),
            onSubmitText: (exeRaw) => {
              const exe = exeRaw.trim();
              if (!exe || !this.controllerStore) return;
              const nextStore = structuredClone(this.controllerStore);
              nextStore.autoRules.push({
                id: `rule-${Date.now()}`,
                matchExe: exe.toLowerCase().endsWith('.exe') ? exe : `${exe}.exe`,
                title: exe.replace(/\.exe$/i, ''),
                profileId: nextStore.activeProfileId,
                enabled: true
              });
              this.commitControllerStore(nextStore, `Added auto-profile rule for ${exe}`);
            }
          });
          return;
        case 'open-ds4-import':
          this.openDs4ImportModal();
          return;
        case 'close-ds4-import':
          sfx.nav();
          this.closeDs4ImportModal();
          return;
        case 'confirm-ds4-import': {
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
                'DS4Windows Import Complete',
                `Imported ${res.importedProfiles.length} profile(s) & ${res.importedAutoRules.length} auto rule(s)`,
                'green'
              );
              this.loadControllerStudioData();
            } else {
              this.pushToast('Import Failed', ipc.getLastError() || 'Could not import XML profiles', 'rose');
            }
          });
          return;
        }
        case 'studio-subtab-prev':
          this.switchStudioSubTab(-1);
          return;
        case 'studio-subtab-next':
          this.switchStudioSubTab(1);
          return;
        case 'open-uninstall-modal':
          this.openUninstallModal();
          return;
        case 'close-uninstall-modal':
          sfx.nav();
          this.closeUninstallModal();
          return;
        case 'toggle-uninstall-drivers':
          sfx.select();
          this.uninstallRemoveDrivers = !this.uninstallRemoveDrivers;
          this.render(this.lastSnapshot);
          return;
        case 'execute-complete-uninstall': {
          if (this.uninstallBusy) return;
          this.uninstallBusy = true;
          sfx.select();
          this.render(this.lastSnapshot);
          void ipc.executeCompleteUninstall(this.uninstallRemoveDrivers).then((msg) => {
            this.uninstallBusy = false;
            this.uninstallModalOpen = false;
            if (msg) {
              this.pushToast('Uninstalling CouchCord', msg, 'rose');
            } else {
              this.pushToast('Uninstall Error', ipc.getLastError() || 'Could not launch clean uninstall', 'rose');
            }
            this.render(this.lastSnapshot);
          });
          return;
        }
        default:
          break;
      }
    }

    // 8. Outermost row/card fallbacks
    const msgRow = target.closest<HTMLElement>('[data-cc-msg-row]');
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

    const friendCard = target.closest<HTMLElement>('[data-cc-call-friend]');
    if (friendCard) {
      const frId = friendCard.getAttribute('data-cc-call-friend') || '';
      const fr = snap.friends.find((f) => f.id === frId);
      if (fr) this.openDmModal(fr);
    }
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;');
}

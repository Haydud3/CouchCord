import { ipc } from './ipc';
import type {
  BridgeHealth,
  ChatMessage,
  ChatReaction,
  DomBridgeSnapshot,
  FriendDirectoryEntry,
  FriendItem,
  FriendsDirectoryTab,
  HudMode,
  IncomingCallInfo,
  OngoingDmCallInfo,
  ServerItem,
  SoundboardClip,
  TextChannelItem,
  VoiceChannelItem,
  VoiceMember
} from './types';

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
function deduplicateText(raw: string): string {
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
function extractActivityGame(raw: string): string | null {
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

function colorForKey(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function initialsOf(name: string): string {
  const clean = name.trim();
  if (!clean) return '??';
  const parts = clean.split(/[\s_.-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

const lastStorageJson = new Map<string, string>();

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    lastStorageJson.set(key, raw);
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, data: unknown): void {
  try {
    const serialized = JSON.stringify(data);
    if (lastStorageJson.get(key) === serialized) return;
    lastStorageJson.set(key, serialized);
    localStorage.setItem(key, serialized);
  } catch {
    // Ignore storage quota errors
  }
}

function readJsonMap<T>(key: string): Record<string, T> {
  return readJsonStorage<Record<string, T>>(key, {});
}

function writeJsonMap<T>(key: string, data: Record<string, T>): void {
  writeJsonStorage(key, data);
}

function sameIncomingCall(a: IncomingCallInfo | null, b: IncomingCallInfo | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.callerName === b.callerName &&
    a.callerAvatarUrl === b.callerAvatarUrl &&
    a.subtitle === b.subtitle
  );
}

export class DiscordDomBridge {
  private observer: MutationObserver | null = null;
  private listeners = new Set<(snap: DomBridgeSnapshot) => void>();
  private debounceTimer: number | null = null;
  private pollTimer: number | null = null;
  private muteTimer: number | null = null;
  private lastReportedMuted: boolean | null = null;
  private speakingTimer: number | null = null;
  private lastEmittedVoice: boolean | null = null;
  private cachedVcs: Record<string, VoiceChannelItem[]> = readJsonMap<VoiceChannelItem[]>(STORAGE_VC_CACHE);
  private pinnedIds: Record<string, boolean> = readJsonMap<boolean>(STORAGE_PINNED_VC);
  private volumeCache: Record<string, number> = readJsonMap<number>(STORAGE_VOLUME_CACHE);
  private mutedUsersCache: Record<string, boolean> = readJsonMap<boolean>(STORAGE_MUTED_CACHE);
  private groupMembersCache: Record<string, string[]> = readJsonMap<string[]>(STORAGE_GROUP_MEMBERS_CACHE);
  private serversCache: ServerItem[] = readJsonStorage<ServerItem[]>(STORAGE_SERVERS_CACHE, []);
  private friendsCache: FriendItem[] = readJsonStorage<FriendItem[]>(STORAGE_FRIENDS_CACHE, []);
  private friendsDirectoryCache: FriendDirectoryEntry[] = readJsonStorage<FriendDirectoryEntry[]>(
    STORAGE_FRIENDS_DIR_CACHE,
    []
  );
  private activeFriendsFilter: FriendsDirectoryTab = 'recent';
  private lastVcEntrySig = new Map<string, string>();
  private lastGroupMembersSig = new Map<string, string>();
  private discordStores: {
    GuildStore?: { getGuilds?: () => Record<string, any>; getGuild?: (id: string) => any };
    GuildChannelStore?: {
      getChannels?: (guildId: string) => { VOCAL?: Array<{ channel?: any } | any> } | null;
      getMutableGuildChannelsForGuild?: (guildId: string) => Record<string, any> | null;
    };
    ChannelStore?: {
      getMutableGuildChannelsForGuild?: (guildId: string) => Record<string, any> | null;
      getChannel?: (id: string) => any;
    };
    VoiceStateStore?: {
      getVoiceStatesForChannel?: (channelId: string) => Record<string, any> | null;
      getVoiceStates?: (guildId: string) => Record<string, any> | null;
    };
    UserStore?: {
      getUser?: (id: string) => any;
      getCurrentUser?: () => any;
    };
  } | null = null;
  private discordStoresLastAttempt = 0;
  private dmSyncAttempted = false;
  private started = false;
  private everAuthenticated = false;
  private overlayMode: HudMode = 'HIDDEN';
  private lastObservedDmPeers: { dmId: string; peers: Array<{ name: string; avatarUrl: string | null }> } | null = null;
  private dmVerifiedSoloId: string | null = null;
  private dmHadRemotePeerForId: string | null = null;
  private callPollTimer: number | null = null;
  private friendsSyncTimer: number | null = null;
  private directoryCallTimer: number | null = null;
  private friendRequestTimer: number | null = null;
  private friendPickerTimer: number | null = null;
  private soundboardTimer: number | null = null;
  private chatActionTimer: number | null = null;
  private ownVolTimer: number | null = null;
  private userVolTimers = new Map<string, number>();
  private watchingStream = false;
  private activeStreamOwner: string | null = null;
  private soundboardClipsCache: SoundboardClip[] = [];
  private selfAudioCache: {
    inputVol: number;
    outputVol: number;
    status: 'online' | 'idle' | 'dnd' | 'invisible';
    noiseSuppression: boolean | null;
  } = (() => {
    const raw = readJsonMap<unknown>(STORAGE_SELF_AUDIO_CACHE);
    const st = raw.status;
    return {
      inputVol: typeof raw.inputVol === 'number' ? raw.inputVol : 100,
      outputVol: typeof raw.outputVol === 'number' ? raw.outputVol : 100,
      status: st === 'online' || st === 'idle' || st === 'dnd' || st === 'invisible' ? st : 'online',
      noiseSuppression: typeof raw.noiseSuppression === 'boolean' ? raw.noiseSuppression : null
    };
  })();
  public snapshot: DomBridgeSnapshot;

  constructor() {
    this.snapshot = this.scrape();
  }

  start(): void {
    if (this.started) return;
    this.started = true;

    this.syncObserver();

    // Periodic fallback scrape (lightweight poll while hidden to save CPU/RAM)
    this.schedulePollTimer();
    this.scheduleSpeakingTimer();
    this.scheduleMuteTimer();

    this.refreshNow();
  }

  private scheduleMuteTimer(): void {
    if (this.muteTimer !== null) return;
    this.muteTimer = window.setInterval(() => {
      this.refreshMuteState();
    }, 1000);
  }

  private refreshMuteState(): void {
    if (!this.started || window.__COUCHCORD_WEB_DISCORD__) return;
    const hasMuteControl = Boolean(
      document.querySelector('[aria-label="Mute"], [aria-label="Unmute"], [aria-label="User area"] button[aria-checked][aria-label*="Mute" i]')
    );
    if (!hasMuteControl) return;
    const muted = this.scrapeSelfArea().muted;
    if (muted === this.lastReportedMuted) return;
    this.lastReportedMuted = muted;
    void ipc.setDiscordMuteState(muted);
    if (this.snapshot.selfMuted !== muted) {
      this.snapshot = { ...this.snapshot, selfMuted: muted };
      for (const listener of this.listeners) {
        listener(this.snapshot);
      }
    }
  }

  private syncObserver(): void {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
      return;
    }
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

  setOverlayMode(mode: HudMode): void {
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

  private schedulePollTimer(): void {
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

  private scheduleSpeakingTimer(): void {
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

  stop(): void {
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
    if (this.muteTimer !== null) {
      window.clearInterval(this.muteTimer);
      this.muteTimer = null;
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

  subscribe(fn: (snap: DomBridgeSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private scheduleRescrape(): void {
    if (this.debounceTimer !== null) return;
    const delayMs = this.overlayMode === 'PIP_VOICE' ? 45 : 90;
    this.debounceTimer = window.setTimeout(() => {
      this.debounceTimer = null;
      this.refreshNow();
    }, delayMs);
  }

  private extractVoiceParticipantLabel(node: HTMLElement): string {
    const focusAria =
      node
        .querySelector<HTMLElement>('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')
        ?.getAttribute('aria-label')
        ?.trim() || '';
    const nodeAria = (node.getAttribute('aria-label') || '').trim();
    if (
      nodeAria.toLowerCase().includes('invite to voice') ||
      focusAria.toLowerCase().includes('invite to voice')
    ) {
      return '';
    }
    const tile = node.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]');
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
      node.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() ||
      '';
    const cleaned = deduplicateText(raw);
    if (cleaned.toLowerCase().includes('invite to voice')) {
      return '';
    }
    return cleaned;
  }

  private isVoiceParticipantSpeaking(node: HTMLElement): boolean {
    const tile = node.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]');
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

    const borderEl = node.querySelector<HTMLElement>('[class*="border_"]');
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

  private isVoiceParticipantStreaming(node: HTMLElement, tile?: HTMLElement | null): boolean {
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

  private refreshSpeakingFast(): void {
    if (!this.snapshot.inVoice || this.snapshot.participants.length === 0) return;
    const nodes = document.querySelectorAll<HTMLElement>(
      '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callAvatarWrapper"], [class*="modeConnected"] ~ * [class*="voiceUser"], [class*="voiceUser"]'
    );
    if (nodes.length === 0) return;

    const speakingMap = new Map<string, boolean>();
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

  private detectAuthenticated(): boolean {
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

  private refreshHiddenLight(): void {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      this.refreshNow();
      return;
    }
    const authenticated = this.detectAuthenticated();
    const disconnectBtn = document.querySelector<HTMLElement>(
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

  refreshNow(): void {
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

  getBridgeHealth(): BridgeHealth {
    const stores = this.discordStores;
    const webpackStoresFound = stores
      ? [
          stores.GuildStore,
          stores.GuildChannelStore,
          stores.ChannelStore,
          stores.VoiceStateStore,
          stores.UserStore
        ].filter(Boolean).length
      : 0;
    const ariaChecks = [
      '[data-list-item-id^="guildsnav___"]',
      '[aria-label="User area"]',
      '[aria-label="Mute"], [aria-label="Unmute"]',
      '[aria-label="Deafen"], [aria-label="Undeafen"]'
    ];
    const ariaSelectorsFound = ariaChecks.filter((sel) => Boolean(document.querySelector(sel))).length;
    const domReady = Boolean(document.getElementById('app-mount') || document.body);
    const isMock = Boolean(window.__COUCHCORD_WEB_DISCORD__);
    const ok = isMock || (domReady && (webpackStoresFound > 0 || ariaSelectorsFound >= 2));
    const detail = isMock
      ? 'Web mock bridge active'
      : `Webpack ${webpackStoresFound}/5 · ARIA ${ariaSelectorsFound}/${ariaChecks.length}`;
    return { ok, webpackStoresFound, ariaSelectorsFound, domReady, detail };
  }

  private scrape(): DomBridgeSnapshot {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      return window.__COUCHCORD_WEB_DISCORD__.getSnapshot();
    }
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

  private suppressQuestPromos(): void {
    const panels = document.querySelector<HTMLElement>('[class*="panels_"], [class*="panels-"]');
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

  private scrapeSelfArea(): {
    name: string;
    avatarUrl: string | null;
    muted: boolean;
    deafened: boolean;
    status: 'online' | 'idle' | 'dnd' | 'invisible' | null;
  } {
    const muteBtn =
      document.querySelector<HTMLElement>('[aria-label="Mute"], [aria-label="Unmute"]') ||
      document.querySelector<HTMLElement>('[aria-label="User area"] button[aria-checked][aria-label*="Mute" i]');
    const userPanel =
      document.querySelector('[aria-label="User area"]') ||
      muteBtn?.closest('[class*="container_"], [class*="container-"]') ||
      document.querySelector('[class*="panels_"], [class*="panels-"]');
    const deafenBtn =
      document.querySelector<HTMLElement>('[aria-label="Deafen"], [aria-label="Undeafen"]') ||
      userPanel?.querySelector<HTMLElement>('button[aria-checked][aria-label*="Deafen" i]');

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
    const avatarImg = userPanel?.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"]');
    const statusLabel = (
      userPanel?.querySelector<HTMLElement>('[aria-label*="Manage profile and status" i], [role="img"][aria-label]')?.getAttribute('aria-label') ||
      ''
    ).toLowerCase();
    let status: 'online' | 'idle' | 'dnd' | 'invisible' | null = null;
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

  private findCancelCallButton(root: ParentNode | null): HTMLElement | null {
    if (!root) return null;
    const btns = Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"]'));
    for (const btn of btns) {
      if (btn.getAttribute('aria-disabled') === 'true' || (btn as HTMLButtonElement).disabled) {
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

  private extractOutgoingCallTarget(
    callStage: HTMLElement | null,
    selfName: string,
    dmId: string,
    channelName: string,
    ringingNodes: HTMLElement[] = []
  ): string {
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

    const cleanCandidate = (raw: string): string => {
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
      const textNodes = callStage.querySelectorAll<HTMLElement>(
        '[data-dnd-name], [class*="overlayTitle"], [class*="username_"], [class*="name_"], [class*="title_"]'
      );
      for (const el of Array.from(textNodes)) {
        if (el.closest('button, [role="button"]')) continue;
        const candidate = cleanCandidate(el.getAttribute('data-dnd-name') || el.textContent || '');
        if (candidate) return candidate;
      }
      const imgs = callStage.querySelectorAll<HTMLImageElement>('img[alt]');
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

  private scrapeVoiceConnection(selfInfo: {
    name: string;
    avatarUrl: string | null;
    muted: boolean;
    deafened: boolean;
  }): {
    connected: boolean;
    channelId: string;
    guildId: string;
    dmId: string;
    channelName: string;
    serverName: string;
    outgoingCallName: string | null;
    participants: VoiceMember[];
  } {
    const disconnectBtn = document.querySelector<HTMLElement>(
      '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
    );
    const rtcPanel =
      document.querySelector('[class*="rtcConnectionStatus"]') ||
      disconnectBtn?.closest('[class*="container_"], [class*="container-"]') ||
      null;
    const callStage =
      this.overlayMode === 'HIDDEN'
        ? null
        : document.querySelector<HTMLElement>('[class*="voiceCallWrapper"], [class*="callContainer"]');

    const connected = Boolean(disconnectBtn || rtcPanel);
    if (!connected) {
      this.lastObservedDmPeers = null;
      this.dmVerifiedSoloId = null;

      let outgoingCallName: string | null = null;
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
      rtcPanel?.querySelector<HTMLElement>(
        'a[href*="/channels/"], [class*="channel_"], [class*="subtext"]'
      ) ||
      rtcPanel
        ?.closest('[class*="container_"], [class*="container-"]')
        ?.querySelector<HTMLElement>('a[href*="/channels/"]') ||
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

    const participants: VoiceMember[] = [];
    const byName = new Map<string, VoiceMember>();

    const vcHrefMatch = subtextHref.match(/\/channels\/(\d+|@me)\/(\d+)/);
    let connectedGuildId = vcHrefMatch && vcHrefMatch[1] !== '@me' ? vcHrefMatch[1] : '';
    let connectedVcId = vcHrefMatch?.[2] || '';
    const connectedRow = document
      .querySelector<HTMLElement>('[class*="modeConnected"]')
      ?.closest<HTMLElement>('li, [class*="containerDefault"]');
    if (!connectedVcId && connectedRow) {
      const rowItem = connectedRow.querySelector<HTMLElement>('[data-list-item-id^="channels___"]');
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
      ? document.querySelector<HTMLElement>(
          `[data-list-item-id="channels___${CSS.escape(connectedVcId)}"]`
        )
      : null;
    const connectedChannelContainer =
      (
        connectedVcAnchor ||
        document.querySelector<HTMLElement>('[class*="modeConnected"]') ||
        document.querySelector<HTMLElement>(
          '[data-list-item-id^="channels___"][aria-selected="true"]'
        )
      )?.closest<HTMLElement>('li, [class*="containerDefault"]') || null;

    const rawCallStageNodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="callContainer"] [class*="callAvatarWrapper"], [class*="callAvatarWrapper"]'
      )
    );
    const ringingStageNodes: HTMLElement[] = [];
    const callStageNodes = rawCallStageNodes.filter((node) => {
      const tile =
        node.closest<HTMLElement>(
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
      const avatarOpacityWrap = Array.from(node.querySelectorAll<HTMLElement>('div[style*="opacity"]')).find(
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
      ? Array.from(connectedChannelContainer.querySelectorAll<HTMLElement>('[class*="voiceUser"]'))
      : [];
    const fallbackVoiceNodes =
      !connectedVcId && !connectedChannelContainer
        ? Array.from(document.querySelectorAll<HTMLElement>('[class*="voiceUser"]'))
        : [];
    const isDmCall =
      subtextHref.includes('/channels/@me/') ||
      (!connectedVcId && window.location.pathname.startsWith('/channels/@me/'));
    const userNodes =
      callStageNodes.length > 0 || connectedChannelContainer || isDmCall
        ? Array.from(new Set<HTMLElement>([...callStageNodes, ...channelVoiceNodes]))
        : fallbackVoiceNodes;

    userNodes.forEach((node) => {
      const label = this.extractVoiceParticipantLabel(node);
      const normKey = label.toLowerCase();
      if (!label) return;

      const tile = node.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]');
      const avatarImg =
        node.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"], img') ||
        tile?.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"], img') ||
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
      const resolvedAvatarUrl = avatarImg?.src || (isSelf ? selfInfo.avatarUrl : null) || null;

      const existing = byName.get(normKey);
      if (existing) {
        existing.isSpeaking = existing.isSpeaking || isSpeaking;
        existing.isStreaming = Boolean(existing.isStreaming || isStreaming);
        existing.muted = existing.muted || muted;
        existing.deafened = existing.deafened || deafened;
        if (!existing.avatarUrl && resolvedAvatarUrl) existing.avatarUrl = resolvedAvatarUrl;
        return;
      }

      const member: VoiceMember = {
        id,
        name: label,
        initials: initialsOf(label),
        avatarUrl: resolvedAvatarUrl,
        color: isSelf ? '#5865F2' : colorForKey(label),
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

    // Self's call tile can omit the avatar image (for example in compact DM stages),
    // so keep the user-panel avatar as the fallback for the PiP/HUD self row.
    const selfParticipant = participants.find((participant) => participant.isSelf);
    if (selfParticipant) {
      if (!selfParticipant.avatarUrl && selfInfo.avatarUrl) {
        selfParticipant.avatarUrl = selfInfo.avatarUrl;
      }
      selfParticipant.color = '#5865F2';
    }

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

    const addPeer = (rawPeerName: string, avatarUrl: string | null = null) => {
      const clean = deduplicateText(rawPeerName.replace(/^@/, ''));
      const norm = clean.toLowerCase();
      if (!clean || norm === selfInfo.name.toLowerCase() || byName.has(norm)) return;
      const id = `user:${norm}`;
      const member: VoiceMember = {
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

    let outgoingCallName: string | null = null;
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

  private findJoinDmCallButton(): HTMLElement | null {
    const isInDmRoute = window.location.pathname.startsWith('/channels/@me/');
    const wrappers = Array.from(
      document.querySelectorAll<HTMLElement>('[class*="voiceCallWrapper"], [class*="callContainer"]')
    );

    const isJoinLabel = (raw: string): boolean => {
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
      const btns = Array.from(wrap.querySelectorAll<HTMLElement>('button, [role="button"]'));
      for (const btn of btns) {
        if (btn.getAttribute('aria-disabled') === 'true' || (btn as HTMLButtonElement).disabled) {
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
        document.querySelectorAll<HTMLElement>(
          'button[aria-label*="Join Call" i], [role="button"][aria-label*="Join Call" i], button[aria-label*="Join Voice Call" i], [role="button"][aria-label*="Join Voice Call" i]'
        )
      );
      for (const btn of toolbarBtns) {
        if (btn.getAttribute('aria-disabled') === 'true' || (btn as HTMLButtonElement).disabled) {
          continue;
        }
        if (isJoinLabel(btn.getAttribute('aria-label') || '')) {
          return btn;
        }
      }
    }

    return null;
  }

  private findStartDmCallButton(): HTMLElement | null {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[aria-label="Start Voice Call"], [aria-label*="Start Voice Call" i], button[aria-label*="Voice Call" i], [role="button"][aria-label*="Voice Call" i]'
      )
    );
    for (const btn of candidates) {
      if (btn.getAttribute('aria-disabled') === 'true' || (btn as HTMLButtonElement).disabled) {
        continue;
      }
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (aria.includes('video')) continue;
      return btn;
    }
    return null;
  }

  private scrapeActiveDmOngoingCall(
    selfName: string,
    connectedDmId: string
  ): { dmId: string; participants: VoiceMember[] } | null {
    const dmMatch = window.location.pathname.match(/^\/channels\/@me\/(\d+)/);
    if (!dmMatch) return null;
    const dmId = dmMatch[1];
    if (connectedDmId && connectedDmId === dmId) return null;

    const joinBtn = this.findJoinDmCallButton();
    if (!joinBtn) return null;

    const stage =
      joinBtn.closest<HTMLElement>('[class*="voiceCallWrapper"], [class*="callContainer"]') ||
      document.querySelector<HTMLElement>('[class*="voiceCallWrapper"], [class*="callContainer"]');
    if (!stage) {
      return { dmId, participants: [] };
    }

    const participants: VoiceMember[] = [];
    const seen = new Set<string>();
    const selfLower = selfName.toLowerCase();
    const nodes = stage.querySelectorAll<HTMLElement>(
      '[class*="tile_"], [data-selenium-video-tile], [role="listitem"], [class*="participant_"], [class*="callAvatarWrapper"]'
    );

    nodes.forEach((node) => {
      const tile =
        node.closest<HTMLElement>(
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
      const avatarOpacityWrap = Array.from(node.querySelectorAll<HTMLElement>('div[style*="opacity"]')).find(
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
        node.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"], img') ||
        tile.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"], img') ||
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

  private buildOngoingDmCalls(
    friends: FriendItem[],
    activeDmCall: { dmId: string; participants: VoiceMember[] } | null,
    connectedDmId: string
  ): OngoingDmCallInfo[] {
    const calls: OngoingDmCallInfo[] = [];
    const seenDmIds = new Set<string>();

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

  private findIncomingCallControls(): {
    container: HTMLElement;
    acceptBtn: HTMLElement;
    declineBtn: HTMLElement;
  } | null {
    const containers = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[class*="incomingCall"], [role="dialog"], [role="alertdialog"], [class*="callContainer"]'
      )
    );

    const matchButton = (root: HTMLElement, labels: string[]): HTMLElement | null => {
      const buttons = Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"]'));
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

  private scrapeIncomingCall(friends: FriendItem[]): IncomingCallInfo | null {
    const controls = this.findIncomingCallControls();
    if (!controls) return null;

    const { container } = controls;
    const extractFirstLeafName = (el: HTMLElement | null): string => {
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

    const nameEl = container.querySelector<HTMLElement>(
      '[class*="displayName"], [class*="globalName"], [class*="nickname"], [class*="title_"], [class*="header_"], [class*="name_"], [class*="username_"], h2, h3'
    );
    const rawName =
      container.getAttribute('data-dnd-name') ||
      container.querySelector<HTMLElement>('[data-dnd-name]')?.getAttribute('data-dnd-name') ||
      extractFirstLeafName(nameEl) ||
      container.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() ||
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

    let callerAvatarUrl: string | null =
      container.querySelector<HTMLImageElement>(
        'img[src*="avatars"], img[src*="channel-icons"], img[class*="avatar"], img'
      )?.src || null;

    if (!callerName) {
      const linkHref = container.querySelector<HTMLAnchorElement>('a[href*="/channels/@me/"]')?.getAttribute('href') || '';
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
      container.querySelector<HTMLElement>('[class*="subtitle"], [class*="subtext"]')?.textContent?.trim() ||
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

  answerIncomingCall(): boolean {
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

  declineIncomingCall(): boolean {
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

  private scrapeServers(): ServerItem[] {
    const items: ServerItem[] = [];
    const seenIds = new Set<string>();
    const navRoot =
      document.querySelector('[data-list-id="guildsnav"]') ||
      document.querySelector('[aria-label*="Servers" i]') ||
      document;

    const candidates = navRoot.querySelectorAll<HTMLElement>(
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
          ? (node as HTMLAnchorElement)
          : node.querySelector<HTMLAnchorElement>('a[href*="/channels/"]');
      const href = anchor?.getAttribute('href') || '';
      const img = node.querySelector<HTMLImageElement>('img');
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
        node.closest<HTMLElement>('[data-dnd-name]')?.getAttribute('data-dnd-name') ||
        node.getAttribute('aria-label') ||
        node.querySelector<HTMLElement>('[aria-label]')?.getAttribute('aria-label') ||
        img?.getAttribute('alt') ||
        node.querySelector<HTMLElement>('[class*="acronym_"]')?.textContent ||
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

  private scrapeActiveDmGroupMembers(): void {
    const match = window.location.pathname.match(/^\/channels\/@me\/(\d+)/);
    if (!match) return;
    const dmKey = `/channels/@me/${match[1]}`;

    const memberPane =
      document.querySelector('[aria-label="Members"]') ||
      document.querySelector('[class*="members_"], [class*="membersWrap_"]');
    if (!memberPane) return;

    const names: string[] = [];
    const seen = new Set<string>();
    memberPane
      .querySelectorAll<HTMLElement>(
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

  private hasOngoingDmCallSignal(node: HTMLElement, subtext: string): boolean {
    if (/^(in a call|active call|ongoing call|ringing|in voice)$/i.test(subtext.trim())) {
      return true;
    }

    const rowAria = node.getAttribute('aria-label') || '';
    if (/\b(active call|ongoing call|in a call|join call|incoming call|ringing)\b/i.test(rowAria)) {
      return true;
    }

    const labelledEls = node.querySelectorAll<HTMLElement>('[aria-label]');
    for (const el of Array.from(labelledEls)) {
      if (el.closest('[class*="subText"], [class*="closeButton"]')) continue;
      const aria = el.getAttribute('aria-label') || '';
      if (/close/i.test(aria)) continue;
      if (/\b(active call|ongoing call|in a call|join call|incoming call|ringing|voice call)\b/i.test(aria)) {
        return true;
      }
    }

    const callBadge = node.querySelector<HTMLElement>(
      '[class*="callIcon" i], [class*="activeCall" i], [class*="ongoingCall" i], [class*="callBadge" i], [class*="voiceCall" i]'
    );
    if (callBadge && !callBadge.closest('[class*="subText"], [class*="avatar"], [class*="closeButton"]')) {
      return true;
    }

    const svgs = node.querySelectorAll<SVGSVGElement>('svg');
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

  private scrapeFriends(
    activeDmCall: { dmId: string; participants: VoiceMember[] } | null = null
  ): FriendItem[] {
    const friends: FriendItem[] = [];
    const seen = new Set<string>();
    const dmNodes = document.querySelectorAll<HTMLElement>(
      '[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]'
    );

    dmNodes.forEach((node) => {
      const anchor =
        node.tagName === 'A'
          ? (node as HTMLAnchorElement)
          : node.querySelector<HTMLAnchorElement>('a[href^="/channels/@me/"]');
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

      const img = node.querySelector<HTMLImageElement>(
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

      let status: FriendItem['status'] = 'online';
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

  private scrapeActiveServerTextChannels(activeServer?: ServerItem): TextChannelItem[] {
    if (!activeServer) return [];
    const results: TextChannelItem[] = [];
    const channelNodes = document.querySelectorAll<HTMLElement>(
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

  private scrapeActiveServerVoiceChannels(
    activeServer?: ServerItem,
    connectedChannelId = ''
  ): VoiceChannelItem[] {
    if (!activeServer) return [];
    const results: VoiceChannelItem[] = [];
    const channelNodes = document.querySelectorAll<HTMLElement>(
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
      const members: VoiceMember[] = [];
      const seenVcNames = new Set<string>();
      container?.querySelectorAll<HTMLElement>('[class*="voiceUser"]').forEach((u) => {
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
        const avatarImg = u.querySelector<HTMLImageElement>('img');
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

  private discoverDiscordStores() {
    const existing = this.discordStores;
    if (
      existing?.GuildStore &&
      (existing.GuildChannelStore || existing.ChannelStore) &&
      existing.VoiceStateStore &&
      existing.UserStore
    ) {
      return existing;
    }

    const now = Date.now();
    if (this.discordStoresLastAttempt > 0 && now - this.discordStoresLastAttempt < 5000) {
      return existing;
    }
    this.discordStoresLastAttempt = now;

    try {
      const chunk = (window as unknown as { webpackChunkdiscord_app?: any[] }).webpackChunkdiscord_app;
      if (!Array.isArray(chunk)) return existing;

      let wpRequire: any = null;
      chunk.push([
        [Symbol('couchcord_store_probe')],
        {},
        (req: any) => {
          wpRequire = req;
        }
      ]);
      if (!wpRequire?.c) return existing;

      const found: NonNullable<DiscordDomBridge['discordStores']> = { ...(existing || {}) };
      const inspect = (candidate: any) => {
        if (!candidate || (typeof candidate !== 'object' && typeof candidate !== 'function')) return;
        if (
          !found.GuildStore &&
          typeof candidate.getGuilds === 'function' &&
          typeof candidate.getGuild === 'function'
        ) {
          found.GuildStore = candidate;
        }
        if (
          !found.GuildChannelStore &&
          typeof candidate.getChannels === 'function' &&
          typeof candidate.getVocalChannelIds === 'function'
        ) {
          found.GuildChannelStore = candidate;
        }
        if (
          !found.ChannelStore &&
          typeof candidate.getMutableGuildChannelsForGuild === 'function' &&
          typeof candidate.getChannel === 'function'
        ) {
          found.ChannelStore = candidate;
        }
        if (
          !found.VoiceStateStore &&
          (typeof candidate.getVoiceStatesForChannel === 'function' ||
            typeof candidate.getVoiceStates === 'function') &&
          typeof candidate.isInChannel === 'function'
        ) {
          found.VoiceStateStore = candidate;
        }
        if (
          !found.UserStore &&
          typeof candidate.getUser === 'function' &&
          typeof candidate.getCurrentUser === 'function'
        ) {
          found.UserStore = candidate;
        }
      };

      for (const mod of Object.values(wpRequire.c) as any[]) {
        const exp = mod?.exports;
        if (!exp) continue;
        inspect(exp);
        if (exp.default) inspect(exp.default);
        if (exp.Z) inspect(exp.Z);
        if (exp.ZP) inspect(exp.ZP);
        if (typeof exp === 'object') {
          for (const key of Object.keys(exp)) {
            if (
              found.GuildStore &&
              found.GuildChannelStore &&
              found.ChannelStore &&
              found.VoiceStateStore &&
              found.UserStore
            ) {
              break;
            }
            const val = exp[key];
            if (val && typeof val === 'object') {
              inspect(val);
            }
          }
        }
      }

      if (
        found.GuildStore ||
        found.GuildChannelStore ||
        found.ChannelStore ||
        found.VoiceStateStore ||
        found.UserStore
      ) {
        this.discordStores = found;
      }
      return this.discordStores;
    } catch {
      return existing;
    }
  }

  private scrapeAllServersVoiceChannels(voiceState: {
    connected: boolean;
    channelId: string;
    guildId: string;
    participants: VoiceMember[];
  }): VoiceChannelItem[] {
    const stores = this.discoverDiscordStores();
    const guildStore = stores?.GuildStore;
    const guildChannelStore = stores?.GuildChannelStore;
    const channelStore = stores?.ChannelStore;
    const voiceStateStore = stores?.VoiceStateStore;
    const userStore = stores?.UserStore;
    if (!guildStore?.getGuilds || (!guildChannelStore?.getChannels && !channelStore?.getMutableGuildChannelsForGuild)) {
      return [];
    }

    try {
      const guildsMap = guildStore.getGuilds() || {};
      const currentUserId = userStore?.getCurrentUser?.()?.id || '';
      const activeConnId = voiceState.connected ? voiceState.channelId : '';
      const results: VoiceChannelItem[] = [];

      for (const [guildId, guild] of Object.entries(guildsMap)) {
        if (!guildId || !guild) continue;
        const guildName = String(guild.name || guildId);
        const guildShort = initialsOf(guildName);
        const guildColor = colorForKey(guildId);

        let vocalChannels: any[] = [];
        const rawGroup = guildChannelStore?.getChannels?.(guildId);
        if (rawGroup && Array.isArray(rawGroup.VOCAL)) {
          vocalChannels = rawGroup.VOCAL.map((entry: any) => entry?.channel ?? entry).filter(Boolean);
        } else if (channelStore?.getMutableGuildChannelsForGuild) {
          const mutable = channelStore.getMutableGuildChannelsForGuild(guildId) || {};
          vocalChannels = Object.values(mutable).filter(
            (ch: any) => ch && (ch.type === 2 || ch.type === 13)
          );
        }

        const guildVoiceStates = voiceStateStore?.getVoiceStates?.(guildId) || null;

        for (const ch of vocalChannels) {
          const channelId = String(ch?.id || '');
          if (!channelId) continue;
          const channelName = String(ch?.name || 'Voice Room');
          const limit = Number(ch?.userLimit || 0);

          let rawStates: any[] = [];
          const byChannel = voiceStateStore?.getVoiceStatesForChannel?.(channelId);
          if (byChannel && typeof byChannel === 'object') {
            rawStates = Object.values(byChannel);
          } else if (guildVoiceStates && typeof guildVoiceStates === 'object') {
            rawStates = Object.values(guildVoiceStates).filter(
              (vs: any) => vs && String(vs.channelId || '') === channelId
            );
          }

          const members: VoiceMember[] = [];
          const seenUserIds = new Set<string>();
          for (const vs of rawStates) {
            const uid = String(vs?.userId || '');
            if (!uid || seenUserIds.has(uid)) continue;
            seenUserIds.add(uid);
            const user = userStore?.getUser?.(uid);
            const displayName = deduplicateText(
              String(user?.globalName || user?.username || `User ${uid.slice(-4)}`)
            );
            const avatarHash = user?.avatar ? String(user.avatar) : '';
            const avatarUrl = avatarHash
              ? `https://cdn.discordapp.com/avatars/${uid}/${avatarHash}.png?size=64`
              : null;
            const normId = `user:${displayName.toLowerCase()}`;
            members.push({
              id: normId,
              name: displayName,
              initials: initialsOf(displayName),
              avatarUrl,
              color: colorForKey(displayName),
              muted: Boolean(vs?.selfMute || vs?.mute || vs?.suppress),
              localMuted: Boolean(this.mutedUsersCache[normId]),
              deafened: Boolean(vs?.selfDeaf || vs?.deaf),
              isSpeaking: false,
              isStreaming: Boolean(vs?.selfStream),
              isSelf: Boolean(currentUserId && uid === currentUserId),
              volume: this.volumeCache[normId] ?? 100
            });
          }

          const joined = Boolean(activeConnId && channelId === activeConnId);
          results.push({
            id: channelId,
            guildId,
            guildName,
            guildShort,
            guildColor,
            name: channelName,
            limit: Number.isFinite(limit) ? limit : 0,
            pinned: Boolean(this.pinnedIds[channelId]),
            joined,
            members
          });
        }
      }

      return results;
    } catch {
      return [];
    }
  }

  private aggregateVoiceChannels(
    activeGuildId: string | null,
    activeChannels: VoiceChannelItem[],
    voiceState: {
      connected: boolean;
      channelId: string;
      guildId: string;
      channelName: string;
      serverName: string;
      participants: VoiceMember[];
    }
  ): VoiceChannelItem[] {
    const merged = new Map<string, VoiceChannelItem>();
    const activeConnId = voiceState.connected ? voiceState.channelId : '';

    const normalizeVc = (vc: VoiceChannelItem): VoiceChannelItem => {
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

    // Zero-click populate all servers' voice channels & live members via Flux stores
    const storeVcs = this.scrapeAllServersVoiceChannels(voiceState);
    for (const vc of storeVcs) {
      merged.set(vc.id, normalizeVc(vc));
    }

    for (const vc of activeChannels) {
      const existing = merged.get(vc.id);
      if (existing && vc.members.length === 0 && existing.members.length > 0) {
        merged.set(
          vc.id,
          normalizeVc({
            ...vc,
            members: existing.members
          })
        );
      } else {
        merged.set(vc.id, normalizeVc(vc));
      }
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

  private scrapeMessages(): { channelName: string; messages: ChatMessage[] } {
    const headerTitle =
      document.querySelector('h1[class*="title_"], [class*="titleWrapper"] h1')?.textContent?.trim() ||
      'general';

    const messages: ChatMessage[] = [];
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[id^="chat-messages-"], li[class*="messageListItem"]')
    ).slice(-24);

    let lastAuthor = 'Member';
    let lastAvatar: string | null = null;

    rows.forEach((row, idx) => {
      const foundAuthor =
        Array.from(row.querySelectorAll<HTMLElement>('[class*="username_"]')).find(
          (el) => !el.closest('[class*="repliedMessage"]')
        )?.textContent?.trim() || '';
      const foundAvatar =
        Array.from(
          row.querySelectorAll<HTMLImageElement>('img[class*="avatar"], img[src*="avatars"]')
        ).find((el) => !el.closest('[class*="repliedMessage"]'))?.src || null;

      if (foundAuthor) {
        lastAuthor = foundAuthor;
        lastAvatar = foundAvatar;
      }

      const replyEl = row.querySelector<HTMLElement>('[class*="repliedMessage"]');
      const replyToAuthor = replyEl
        ? replyEl
            .querySelector<HTMLElement>('[class*="username_"], [class*="name_"]')
            ?.textContent?.replace(/^@/, '')
            .trim() || null
        : null;
      const replyToText = replyEl
        ? replyEl
            .querySelector<HTMLElement>(
              '[class*="repliedTextContent_"], [class*="repliedTextPreview_"], [class*="markup_"]'
            )
            ?.textContent?.trim() || null
        : null;

      const time = row.querySelector('time')?.textContent?.trim() || '';
      const contentEl =
        row.querySelector<HTMLElement>('[id^="message-content-"]') ||
        Array.from(row.querySelectorAll<HTMLElement>('[class*="markup_"]')).find(
          (el) => !el.closest('[class*="repliedMessage"]')
        );
      const text = contentEl?.textContent?.trim() || '';

      const imageUrls: string[] = [];
      const seenImages = new Set<string>();
      const imgNodes = row.querySelectorAll<HTMLImageElement>(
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

      const reactions: ChatReaction[] = [];
      const reactionNodes = row.querySelectorAll<HTMLElement>('[class*="reaction_"]');
      for (const r of Array.from(reactionNodes)) {
        const cls = typeof r.className === 'string' ? r.className.toLowerCase() : '';
        const aria = r.getAttribute('aria-label') || '';
        if (cls.includes('reactionbtn') || /add reaction/i.test(aria)) continue;
        const emoji =
          r.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() ||
          r.querySelector<HTMLElement>('[class*="emoji"]')?.textContent?.trim() ||
          '';
        const countRaw =
          r.querySelector<HTMLElement>('[class*="reactionCount_"]')?.textContent?.trim() ||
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
  joinVoiceChannel(channelId: string, guildId?: string): boolean {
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
    const direct = document.querySelector<HTMLElement>(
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
          const retry = document.querySelector<HTMLElement>(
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

  private findGuildElement(guildId: string): HTMLElement | null {
    return (
      document.querySelector<HTMLElement>(
        `[data-list-item-id="guildsnav___${CSS.escape(guildId)}"]`
      ) ||
      document.querySelector<HTMLElement>(`a[href*="/channels/${CSS.escape(guildId)}"]`) ||
      document
        .querySelector<HTMLElement>(`img[src*="/icons/${CSS.escape(guildId)}/"]`)
        ?.closest<HTMLElement>('[role="treeitem"], [data-dnd-name], [class*="blobContainer"], a') ||
      null
    );
  }

  selectServer(guildId: string): boolean {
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

  selectTextChannel(channelId: string, guildId?: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.selectTextChannel(channelId, guildId);
      this.refreshNow();
      return ok;
    }
    const direct = document.querySelector<HTMLElement>(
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
          .querySelector<HTMLElement>(`[data-list-item-id="channels___${CSS.escape(channelId)}"]`)
          ?.click();
        window.setTimeout(() => this.refreshNow(), 300);
      }, 350);
      return true;
    }
    return false;
  }

  openDiscordSettings(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      return window.__COUCHCORD_WEB_DISCORD__.openDiscordSettings();
    }
    const btn = document.querySelector<HTMLElement>('[aria-label="User Settings"]');
    if (!btn) return false;
    btn.click();
    return true;
  }

  ensureDmsLoaded(force = false): void {
    if (window.__COUCHCORD_WEB_DISCORD__) return;
    const hasLiveDms = Boolean(
      document.querySelector('[data-list-item-id^="private-channels-"], a[href^="/channels/@me/"]')
    );
    if (hasLiveDms) return;
    if (!force && this.dmSyncAttempted) return;
    this.dmSyncAttempted = true;

    const homeBtn =
      document.querySelector<HTMLElement>('[data-list-item-id="guildsnav___home"]') ||
      document.querySelector<HTMLElement>('a[href="/channels/@me"]');
    if (homeBtn) {
      homeBtn.click();
      window.setTimeout(() => this.refreshNow(), 320);
    }
  }

  private extractDmIdFromTarget(friendIdOrHref: string): string {
    const hrefMatch = friendIdOrHref.match(/\/channels\/@me\/(\d+)/);
    if (hrefMatch) return hrefMatch[1];
    const privateMatch = friendIdOrHref.match(/^private-channels-(\d+)$/);
    if (privateMatch) return privateMatch[1];
    return /^\d{15,22}$/.test(friendIdOrHref) ? friendIdOrHref : '';
  }

  private isOnDmRoute(dmId: string): boolean {
    if (!dmId) return window.location.pathname.startsWith('/channels/@me/');
    return window.location.pathname.endsWith(`/${dmId}`);
  }

  openDm(friendIdOrHref: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.openDm(friendIdOrHref);
      this.refreshNow();
      return ok;
    }
    const findTarget = () =>
      document.querySelector<HTMLElement>(`[data-list-item-id="${CSS.escape(friendIdOrHref)}"]`) ||
      document.querySelector<HTMLElement>(`a[href="${CSS.escape(friendIdOrHref)}"]`);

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

  callFriend(friendIdOrHref: string): boolean {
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

  inspectGroupMembers(friendIdOrHref: string): boolean {
    const opened = this.openDm(friendIdOrHref);
    if (!opened) return false;
    window.setTimeout(() => {
      const showBtn = document.querySelector<HTMLElement>('[aria-label="Show Member List"]');
      showBtn?.click();
      window.setTimeout(() => {
        this.scrapeActiveDmGroupMembers();
        this.refreshNow();
      }, 280);
    }, 300);
    return true;
  }

  toggleSelfMute(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.toggleSelfMute();
      this.refreshNow();
      return ok;
    }
    const btn = document.querySelector<HTMLElement>('[aria-label="Mute"], [aria-label="Unmute"]');
    if (!btn) return false;
    btn.click();
    window.setTimeout(() => this.refreshNow(), 120);
    return true;
  }

  toggleSelfDeafen(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.toggleSelfDeafen();
      this.refreshNow();
      return ok;
    }
    const btn = document.querySelector<HTMLElement>('[aria-label="Deafen"], [aria-label="Undeafen"]');
    if (!btn) return false;
    btn.click();
    window.setTimeout(() => this.refreshNow(), 120);
    return true;
  }

  private findCallEndButton(preferCancel: boolean): HTMLElement | null {
    const stage = document.querySelector<HTMLElement>('[class*="callContainer"], [class*="voiceCallWrapper"]');
    if (stage) {
      const cancelInStage =
        this.findCancelCallButton(stage) ||
        stage.querySelector<HTMLElement>(
          '[aria-label*="Cancel" i], button[aria-label*="Leave Call" i], [role="button"][aria-label*="Leave Call" i]'
        );
      if (preferCancel && cancelInStage) return cancelInStage;
      const leaveInStage = stage.querySelector<HTMLElement>(
        '[aria-label="Leave Call"], [aria-label="Disconnect"], button[aria-label*="Leave Call" i], button[aria-label*="Disconnect" i]'
      );
      if (!preferCancel && (cancelInStage || leaveInStage)) {
        return leaveInStage || cancelInStage;
      }
      if (cancelInStage) return cancelInStage;
    }

    return document.querySelector<HTMLElement>(
      '[aria-label="Disconnect"], [aria-label="Leave Call"], button[aria-label*="Disconnect" i], button[aria-label*="Leave Call" i]'
    );
  }

  cancelOutgoingCall(): boolean {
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

  disconnectVoice(): boolean {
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

  private findFriendsTab(tab: 'online' | 'all' | 'pending' | 'add'): HTMLElement | null {
    const tabs = Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'));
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

  private getActiveFriendsTabFromDom(): 'online' | 'all' | 'pending' | null {
    const selected = Array.from(
      document.querySelectorAll<HTMLElement>('[role="tab"][aria-selected="true"]')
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

  private navigateToFriendsView(): boolean {
    if (this.findFriendsTab('online') || this.findFriendsTab('all') || this.findFriendsTab('pending')) {
      return true;
    }
    const friendsNav =
      document.querySelector<HTMLElement>('[data-list-item-id="guildsnav___online-friends"]') ||
      document.querySelector<HTMLElement>('a[href="/channels/@me"]') ||
      document.querySelector<HTMLElement>('[data-list-item-id="guildsnav___home"]');
    if (friendsNav) {
      friendsNav.click();
      return true;
    }
    return false;
  }

  private extractDirectoryRowIdentity(row: HTMLElement): {
    id: string;
    rawListId: string;
    name: string;
    username: string;
  } {
    const rawListId = row.getAttribute('data-list-item-id') || '';
    const strippedId = rawListId.replace(/^people-list-/i, '').trim();

    const discEl = row.querySelector<HTMLElement>(
      '[class*="discriminator_"], [class*="usernameTag_"], [class*="handle_"]'
    );
    const username = discEl?.textContent?.replace(/^@/, '').trim() || '';

    const nameEl = row.querySelector<HTMLElement>(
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
        row.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() ||
        row.getAttribute('aria-label')?.split(',')[0]?.trim() ||
        '';
    }
    const name = deduplicateText(rawName) || username;
    const id = strippedId || (username ? `user:${username.toLowerCase()}` : `user:${name.toLowerCase()}`);
    return { id, rawListId, name, username };
  }

  private scrapeFriendsDirectoryRows(tab: 'online' | 'all' | 'pending'): FriendDirectoryEntry[] {
    const rawRows = Array.from(
      document.querySelectorAll<HTMLElement>('[class*="peopleListItem_"], [data-list-item-id^="people-list-"]')
    );
    const rows = rawRows.filter((el, idx) => {
      if (rawRows.indexOf(el) !== idx) return false;
      const parentRow = el.parentElement?.closest<HTMLElement>(
        '[class*="peopleListItem_"], [data-list-item-id^="people-list-"]'
      );
      return !parentRow;
    });

    const entries: FriendDirectoryEntry[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      const { id, name, username } = this.extractDirectoryRowIdentity(row);
      if (!name) continue;
      const dedupeKey = `${id}:${name.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const img = row.querySelector<HTMLImageElement>('img[src*="avatars"], img[class*="avatar"], img');
      const subtextRaw =
        row.querySelector<HTMLElement>('[class*="subtext_"], [class*="subText_"], [class*="text_"]')
          ?.textContent?.trim() || '';
      const subtext = deduplicateText(subtextRaw);
      const ariaParts = [
        row.getAttribute('aria-label') || '',
        ...Array.from(row.querySelectorAll<HTMLElement>('[aria-label]')).map(
          (el) => el.getAttribute('aria-label') || ''
        )
      ].join(' ');
      const activityGame = extractActivityGame(subtext) || extractActivityGame(ariaParts);
      const lower = `${subtext} ${ariaParts}`.toLowerCase();

      let status: FriendDirectoryEntry['status'] = tab === 'online' ? 'online' : 'offline';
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

      let relation: FriendDirectoryEntry['relation'];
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

  private mergeFriendsDirectoryCache(
    tab: 'online' | 'all' | 'pending',
    scraped: FriendDirectoryEntry[]
  ): FriendDirectoryEntry[] {
    const keyOf = (e: FriendDirectoryEntry) => `${e.id.toLowerCase()}|${e.name.toLowerCase()}`;
    const existing = this.friendsDirectoryCache;
    let next: FriendDirectoryEntry[];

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
      const keepOnly = existing.filter(
        (e) =>
          e.relation === 'pending_in' ||
          e.relation === 'pending_out' ||
          e.relation === 'blocked'
      );
      next = [...scraped, ...keepOnly];
    }

    this.friendsDirectoryCache = next;
    writeJsonStorage(STORAGE_FRIENDS_DIR_CACHE, next);
    return next;
  }

  private scrapeFriendsDirectoryPassive(): FriendDirectoryEntry[] {
    const activeTab = this.getActiveFriendsTabFromDom();
    if (!activeTab) return this.friendsDirectoryCache;
    const rows = this.scrapeFriendsDirectoryRows(activeTab);
    return this.mergeFriendsDirectoryCache(activeTab, rows);
  }

  syncFriendsDirectory(tab: FriendsDirectoryTab): void {
    this.activeFriendsFilter = tab;
    if (window.__COUCHCORD_WEB_DISCORD__) {
      window.__COUCHCORD_WEB_DISCORD__.setActiveFriendsFilter(tab);
      this.refreshNow();
      return;
    }
    if (tab === 'blocked' || tab === 'recent') {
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
          document.querySelector<HTMLElement>('a[href="/channels/@me"]')?.click();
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

  private resolveDirectoryCandidates(idOrName: string): Set<string> {
    const needle = idOrName.trim().toLowerCase();
    const candidates = new Set<string>([needle, needle.replace(/^people-list-/, '')]);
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

  private findDirectoryRow(idOrName: string): HTMLElement | null {
    const candidates = this.resolveDirectoryCandidates(idOrName);
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[class*="peopleListItem_"], [data-list-item-id^="people-list-"]')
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

  private findMatchingRecentFriend(idOrName: string): FriendItem | undefined {
    const candidates = this.resolveDirectoryCandidates(idOrName);
    return this.friendsCache.find(
      (f) =>
        !f.isGroup &&
        (candidates.has(f.id.toLowerCase()) ||
          candidates.has(this.extractDmIdFromTarget(f.href || f.id).toLowerCase()) ||
          candidates.has(f.name.toLowerCase()))
    );
  }

  messageDirectoryFriend(idOrName: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.messageDirectoryFriend(idOrName);
      this.refreshNow();
      return ok;
    }
    const clickRowMessage = (row: HTMLElement): boolean => {
      const msgBtn =
        row.querySelector<HTMLElement>(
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

  callDirectoryFriend(idOrName: string): boolean {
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

  respondFriendRequest(idOrName: string, accept: boolean): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.respondFriendRequest(idOrName, accept);
      this.refreshNow();
      return ok;
    }
    const clickAction = (row: HTMLElement): boolean => {
      const btns = Array.from(row.querySelectorAll<HTMLElement>('button, [role="button"]'));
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

  private removeFriendFromCaches(idOrName: string): void {
    const candidates = this.resolveDirectoryCandidates(idOrName);
    candidates.add(idOrName.trim().toLowerCase());
    const has = (v?: string | null) => Boolean(v && candidates.has(v.toLowerCase()));
    this.friendsCache = this.friendsCache.filter(
      (f) => !(has(f.id) || has(f.name) || has(this.extractDmIdFromTarget(f.href || f.id)))
    );
    writeJsonStorage(STORAGE_FRIENDS_CACHE, this.friendsCache);
    this.friendsDirectoryCache = this.friendsDirectoryCache.filter(
      (e) => !(has(e.id) || has(e.name) || has(e.username))
    );
    writeJsonStorage(STORAGE_FRIENDS_DIR_CACHE, this.friendsDirectoryCache);
  }

  private runFriendContextAction(
    idOrName: string,
    itemPattern: RegExp,
    afterClick?: () => void
  ): boolean {
    const act = (row: HTMLElement): boolean => {
      const rect = row.getBoundingClientRect();
      row.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: Math.round(rect.left + rect.width / 2),
          clientY: Math.round(rect.top + rect.height / 2)
        })
      );
      let attempts = 0;
      const clickItem = () => {
        attempts += 1;
        const items = Array.from(
          document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')
        );
        const item = items.find((el) =>
          itemPattern.test(
            `${el.textContent || ''} ${el.getAttribute('aria-label') || ''}`
              .replace(/\s+/g, ' ')
              .trim()
          )
        );
        if (item) {
          item.click();
          afterClick?.();
          window.setTimeout(() => this.refreshNow(), 220);
          window.setTimeout(() => this.refreshNow(), 600);
          window.setTimeout(() => this.refreshNow(), 1000);
          return;
        }
        if (attempts < 12) {
          window.setTimeout(clickItem, 80);
        } else {
          this.refreshNow();
        }
      };
      window.setTimeout(clickItem, 80);
      return true;
    };

    const liveRow = this.findDirectoryRow(idOrName);
    if (liveRow) return act(liveRow);

    const candidates = this.resolveDirectoryCandidates(idOrName);
    const dirEntry = this.friendsDirectoryCache.find(
      (e) =>
        e.relation !== 'pending_in' &&
        e.relation !== 'pending_out' &&
        e.relation !== 'blocked' &&
        (candidates.has(e.id.toLowerCase()) ||
          candidates.has(e.name.toLowerCase()) ||
          (!!e.username && candidates.has(e.username.toLowerCase())))
    );
    if (!dirEntry) return false;
    this.syncFriendsDirectory(dirEntry.relation === 'online' ? 'online' : 'all');
    let attempts = 0;
    const pollRow = () => {
      attempts += 1;
      const row = this.findDirectoryRow(idOrName);
      if (row) {
        act(row);
        return;
      }
      if (attempts < 16) window.setTimeout(pollRow, 140);
    };
    window.setTimeout(pollRow, 180);
    return true;
  }

  removeFriend(idOrName: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.removeFriend(idOrName);
      this.refreshNow();
      return ok;
    }
    return this.runFriendContextAction(idOrName, /remove friend/i, () => {
      this.removeFriendFromCaches(idOrName);
    });
  }

  blockFriend(idOrName: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.blockFriend(idOrName);
      this.refreshNow();
      return ok;
    }
    return this.runFriendContextAction(idOrName, /\bblock\b/i, () => {
      this.removeFriendFromCaches(idOrName);
    });
  }

  unblockFriend(idOrName: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.unblockFriend(idOrName);
      this.refreshNow();
      return ok;
    }
    return false;
  }

  sendFriendRequest(username: string): boolean {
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
      const addTab = this.findFriendsTab('add');
      if (!addTab) {
        if (attempts === 2) {
          document.querySelector<HTMLElement>('a[href="/channels/@me"]')?.click();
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

      const input = document.querySelector<HTMLInputElement>(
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
        const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button, [role="button"]'));
        const submitBtn =
          buttons.find((b) =>
            /send friend request/i.test(`${b.textContent || ''} ${b.getAttribute('aria-label') || ''}`)
          ) || container.querySelector<HTMLButtonElement>('button[type="submit"]');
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

  togglePinChannel(channelId: string): void {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      window.__COUCHCORD_WEB_DISCORD__.togglePinChannel(channelId);
      this.refreshNow();
      return;
    }
    this.pinnedIds[channelId] = !this.pinnedIds[channelId];
    writeJsonMap(STORAGE_PINNED_VC, this.pinnedIds);
    this.refreshNow();
  }

  private findParticipantNode(userId: string): HTMLElement | null {
    const targetName = userId.replace(/^user:/, '').toLowerCase();
    const targetBase = targetName.replace(/_+$/, '');
    const selfLower = this.snapshot.selfName.toLowerCase();
    const nodes = document.querySelectorAll<HTMLElement>(
      '[class*="voiceCallWrapper"] [role="listitem"], [class*="callContainer"] [class*="participant_"], [class*="voiceUser"], [class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callAvatarWrapper"]'
    );
    const extractRaw = (node: HTMLElement): string => {
      const tile = node.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]') || node;
      const focusAria =
        node
          .querySelector<HTMLElement>('[class*="focusTarget_"][aria-label], [role="button"][aria-label]')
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
        node.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() ||
        '';
      return deduplicateText(raw).toLowerCase();
    };
    const remoteDmNodes: HTMLElement[] = [];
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
  private applyDiscordSliderPercent(
    menu: HTMLElement,
    groupSelectors: string[],
    rangeSelectors: string[],
    targetPct: number
  ): boolean {
    const prevVis = menu.style.visibility;
    const prevPtr = menu.style.pointerEvents;
    const prevOp = menu.style.opacity;
    menu.style.visibility = 'visible';
    menu.style.pointerEvents = 'auto';
    menu.style.opacity = '0';

    const queryFirst = <T extends Element>(selectors: string[]): T | null => {
      for (const sel of selectors) {
        const match = menu.querySelector<T>(sel);
        if (match) return match;
      }
      return null;
    };
    const track =
      queryFirst<HTMLElement>(groupSelectors) ||
      menu.querySelector<HTMLElement>('[class*="bar_"]') ||
      menu.querySelector<HTMLElement>('[role="slider"]');
    const rangeEl = queryFirst<HTMLInputElement>(rangeSelectors);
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
      ] as const) {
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

  private saveSelfAudioCache(): void {
    writeJsonMap(STORAGE_SELF_AUDIO_CACHE, this.selfAudioCache as unknown as Record<string, unknown>);
  }

  /** Sets Discord's own microphone input [0..100] or output [0..200] volume via #audio-device-context. */
  setDiscordOwnVolume(kind: 'input' | 'output', percent: number): number {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const val = window.__COUCHCORD_WEB_DISCORD__.setDiscordOwnVolume(kind, percent);
      this.refreshNow();
      return val;
    }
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
        document.querySelector<HTMLElement>(
          `[aria-label="User area"] [aria-label="${ariaBtn}"], [aria-label="User area"] [aria-label*="${ariaBtn}" i], [aria-label="User area"] [aria-label*="${altBtn}" i]`
        ) ||
        document.querySelector<HTMLElement>(
          `[aria-label="${ariaBtn}"], [aria-label*="${ariaBtn}" i], [aria-label*="${altBtn}" i]`
        );
      if (!trigger) return;

      const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
      const wasInert = Boolean(appMount?.inert);
      if (appMount && wasInert) appMount.inert = false;

      trigger.click();

      window.setTimeout(() => {
        const menu =
          document.querySelector<HTMLElement>('#audio-device-context[role="menu"]') ||
          document.querySelector<HTMLElement>('[role="menu"]');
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
          menu?.dispatchEvent(esc);
          document.dispatchEvent(esc);
          if (appMount && wasInert) appMount.inert = true;
        }, 120);
      }, 220);
    }, 160);

    return clamped;
  }

  /** Toggles Krisp / Noise Suppression via Discord's Input Options menu. */
  toggleNoiseSuppression(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.toggleNoiseSuppression();
      this.refreshNow();
      return ok;
    }
    const trigger =
      document.querySelector<HTMLElement>(
        '[aria-label="User area"] [aria-label="Input Options"], [aria-label="User area"] [aria-label*="Input Options" i], [aria-label="User area"] [aria-label*="Microphone Options" i]'
      ) ||
      document.querySelector<HTMLElement>('[aria-label="Input Options"], [aria-label*="Input Options" i]');
    if (!trigger) return false;
    const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
    const wasInert = Boolean(appMount?.inert);
    if (appMount && wasInert) appMount.inert = false;
    trigger.click();
    window.setTimeout(() => {
      const menu =
        document.querySelector<HTMLElement>('#audio-device-context[role="menu"]') ||
        document.querySelector<HTMLElement>('[role="menu"]');
      if (menu) {
        const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"], [role="menuitem"]'));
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
        menu?.dispatchEvent(esc);
        document.dispatchEvent(esc);
        if (appMount && wasInert) appMount.inert = true;
      }, 110);
    }, 220);
    return true;
  }

  /** Switches Discord online status via User area status picker. */
  setSelfPresence(status: 'online' | 'idle' | 'dnd' | 'invisible'): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.setSelfPresence(status);
      this.refreshNow();
      return ok;
    }
    this.selfAudioCache.status = status;
    this.saveSelfAudioCache();
    this.refreshNow();

    const profileBtn =
      document.querySelector<HTMLElement>('[aria-label="User area"] [aria-label*="Manage profile and status" i]') ||
      document.querySelector<HTMLElement>('[aria-label="User area"] [class*="avatarWrapper"]');
    if (!profileBtn) return false;
    profileBtn.click();

    const keywords: Record<'online' | 'idle' | 'dnd' | 'invisible', string[]> = {
      online: ['status-picker-online', 'online'],
      idle: ['status-picker-idle', 'idle'],
      dnd: ['status-picker-dnd', 'do not disturb'],
      invisible: ['status-picker-invisible', 'invisible']
    };

    window.setTimeout(() => {
      const items = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"], [role="menuitemradio"], [id^="status-picker-"]')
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

  private openUserContextAndAct(
    target: HTMLElement,
    _userId: string,
    opts: { volume?: number; mute?: boolean }
  ): void {
    const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
    const wasInert = Boolean(appMount?.inert);
    if (appMount && wasInert) appMount.inert = false;

    const clickEl =
      target.querySelector<HTMLElement>('img[class*="voiceAvatar"], [class*="wrapper_"], img') ||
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
      const menu = document.querySelector<HTMLElement>('[role="menu"]');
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
          const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]'));
          const muteItem =
            menu.querySelector<HTMLElement>('#user-context-mute[role="menuitemcheckbox"]') ||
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
        menu?.dispatchEvent(esc);
        document.dispatchEvent(esc);
        if (appMount && wasInert) appMount.inert = true;
      }, 110);
    }, 220);
  }

  private dispatchDiscordUserAction(userId: string, opts: { volume?: number; mute?: boolean }): void {
    const target = this.findParticipantNode(userId);
    if (target) {
      this.openUserContextAndAct(target, userId, opts);
      return;
    }
    const dmRtcLink = document.querySelector<HTMLAnchorElement>(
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

  setUserVolume(userId: string, percent: number): number {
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

  toggleUserLocalMute(userId: string): boolean {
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

  findActiveTextbox(): HTMLElement | null {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      return window.__COUCHCORD_WEB_DISCORD__.findActiveTextbox();
    }
    return document.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"], [role="textbox"]');
  }

  attachFile(fileName: string, mime: string, bytes: ArrayBuffer): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.attachFile(fileName, mime, bytes);
      this.refreshNow();
      return ok;
    }
    const input = this.findComposerFileInput();
    if (!input || !fileName || !bytes || bytes.byteLength === 0) return false;
    try {
      const file = new File([bytes], fileName, { type: mime || 'application/octet-stream' });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      this.findActiveTextbox()?.focus();
      window.setTimeout(() => this.refreshNow(), 400);
      return true;
    } catch {
      return false;
    }
  }

  private findComposerFileInput(): HTMLInputElement | null {
    const textbox = this.findActiveTextbox();
    let node: HTMLElement | null = textbox;
    while (node && node !== document.body) {
      const input =
        node.querySelector<HTMLInputElement>('input[type="file"]') ||
        node.parentElement?.querySelector<HTMLInputElement>('input[type="file"]') ||
        null;
      if (input) return input;
      node = node.parentElement;
    }
    return document.querySelector<HTMLInputElement>(
      'input[type="file"][multiple], input[type="file"]'
    );
  }

  sendMessageToTextbox(textbox: HTMLElement | null, text: string, submit = true): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.sendMessageToTextbox(textbox, text, submit);
      this.refreshNow();
      return ok;
    }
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

  private setNativeInputValue(input: HTMLInputElement, value: string): void {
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

  private makeAppMountInteractive(): () => void {
    const appMount = document.getElementById('app-mount') as (HTMLElement & { inert?: boolean }) | null;
    const wasInert = Boolean(appMount?.inert);
    if (appMount && wasInert) appMount.inert = false;
    return () => {
      if (appMount && wasInert) appMount.inert = true;
    };
  }

  private closePopoutCleanly(restoreInert?: () => void): void {
    const esc = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      keyCode: 27,
      which: 27,
      bubbles: true
    });
    const popout = document.querySelector<HTMLElement>('[role="dialog"], [class*="popout"]');
    popout?.dispatchEvent(esc);
    document.dispatchEvent(esc);
    restoreInert?.();
  }

  private runFriendPickerPopout(opts: {
    findTrigger: () => HTMLElement | null;
    ensureHomeFirst: boolean;
    friendNames: string[];
    submitPattern: RegExp;
  }): boolean {
    const names = opts.friendNames.map((n) => n.trim()).filter(Boolean);
    if (names.length === 0) return false;

    if (this.friendPickerTimer !== null) {
      window.clearTimeout(this.friendPickerTimer);
      this.friendPickerTimer = null;
    }

    let restoreInert: (() => void) | null = null;
    const finish = (delayMs = 220) => {
      this.friendPickerTimer = null;
      restoreInert?.();
      restoreInert = null;
      window.setTimeout(() => this.refreshNow(), delayMs);
      window.setTimeout(() => this.refreshNow(), delayMs + 450);
    };

    const selectNextFriend = (popoutRoot: ParentNode, input: HTMLInputElement, idx: number) => {
      if (idx >= names.length) {
        this.friendPickerTimer = window.setTimeout(() => {
          const btns = Array.from(
            popoutRoot.querySelectorAll<HTMLElement>('button, [role="button"]')
          );
          const submitBtn = btns.find((btn) => {
            if (btn.getAttribute('aria-disabled') === 'true' || (btn as HTMLButtonElement).disabled) {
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
          popoutRoot.querySelectorAll<HTMLElement>(
            '[class*="friend_"], [role="checkbox"], [role="option"], [class*="row_"]'
          )
        );
        const textOf = (el: HTMLElement) =>
          `${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
        const match =
          rows.find((r) => {
            const labelEl = r.querySelector<HTMLElement>(
              '[class*="username_"], [class*="displayName_"], [class*="name_"]'
            );
            const clean = deduplicateText(labelEl?.textContent || '').toLowerCase();
            return clean === needle;
          }) || rows.find((r) => textOf(r).includes(needle));

        if (match) {
          const checkTarget =
            match.querySelector<HTMLElement>('[role="checkbox"], input[type="checkbox"]') || match;
          const alreadyChecked =
            checkTarget.getAttribute('aria-checked') === 'true' ||
            (checkTarget as HTMLInputElement).checked === true ||
            match.getAttribute('aria-checked') === 'true';
          if (!alreadyChecked) {
            checkTarget.click();
          }
        }
        selectNextFriend(popoutRoot, input, idx + 1);
      }, 100);
    };

    const waitForPopoutInput = (attempts = 0) => {
      const input = document.querySelector<HTMLInputElement>(
        'input[placeholder*="Type the username" i], [role="dialog"] input[placeholder*="username" i], [class*="popout"] input[type="text"]'
      );
      if (input) {
        const popoutRoot =
          input.closest<HTMLElement>('[role="dialog"], [class*="popout"], [class*="modal"]') ||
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

    const openTrigger = (trigger: HTMLElement) => {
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
      document.querySelector<HTMLElement>('[data-list-item-id="guildsnav___home"]') ||
      document.querySelector<HTMLElement>('a[href="/channels/@me"]');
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

  createGroupDm(friendNames: string[]): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.createGroupDm(friendNames);
      this.refreshNow();
      return ok;
    }
    return this.runFriendPickerPopout({
      findTrigger: () =>
        document.querySelector<HTMLElement>(
          '[aria-label*="Create DM" i], [class*="privateChannelsHeaderContainer"] button'
        ),
      ensureHomeFirst: true,
      friendNames,
      submitPattern: /create\s*(group\s*)?dm/i
    });
  }

  inviteFriendsToActiveDm(friendNames: string[]): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.inviteFriendsToActiveDm(friendNames);
      this.refreshNow();
      return ok;
    }
    return this.runFriendPickerPopout({
      findTrigger: () =>
        document.querySelector<HTMLElement>('[aria-label*="Add Friends to DM" i]') ||
        document.querySelector<HTMLElement>('[aria-label*="Create DM" i]'),
      ensureHomeFirst: false,
      friendNames,
      submitPattern: /^(add|create\s*(group\s*)?dm)$/i
    });
  }

  watchStream(memberName?: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.watchStream(memberName);
      this.refreshNow();
      return ok;
    }
    const needle = (memberName || '').trim().toLowerCase();
    const tiles = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[class*="callContainer"] [class*="tile_"], [data-selenium-video-tile], [class*="callContainer"] [role="listitem"], [class*="voiceUser"]'
      )
    );
    const streamingTiles = tiles.filter((el) => {
      const tile = el.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]') || el;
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

    const findWatchBtn = (root: ParentNode): HTMLElement | null => {
      const byAria = root.querySelector<HTMLElement>('[aria-label*="Watch Stream" i]');
      if (byAria) return byAria;
      const btns = Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"]'));
      return (
        btns.find((b) =>
          /watch\s*stream/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
        ) || null
      );
    };

    const tileContainer =
      matchedTile?.closest<HTMLElement>('[class*="tile_"], [data-selenium-video-tile]') ||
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
        tileContainer.querySelector<HTMLElement>('[class*="focusTarget_"], [role="button"]') ||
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

  stopWatchingStream(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      document.documentElement.classList.remove('cc-stream-theater');
      const ok = window.__COUCHCORD_WEB_DISCORD__.stopWatchingStream();
      this.refreshNow();
      return ok;
    }
    document.documentElement.classList.remove('cc-stream-theater');
    this.watchingStream = false;
    this.activeStreamOwner = null;

    const stopBtn =
      document.querySelector<HTMLElement>('[aria-label*="Stop Watching" i]') ||
      Array.from(document.querySelectorAll<HTMLElement>('button, [role="button"]')).find((b) =>
        /stop\s*watching/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
      );
    stopBtn?.click();

    this.refreshNow();
    return true;
  }

  pageMessages(dir: 'older' | 'latest' = 'older'): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.pageMessages(dir);
      if (ok) this.refreshNow();
      return ok;
    }
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[id^="chat-messages-"], li[class*="messageListItem"]')
    );
    const anchor = rows[0] || null;
    if (!anchor) return false;
    let scroller: HTMLElement | null = null;
    let node: HTMLElement | null = anchor.parentElement;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      if (
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 4
      ) {
        scroller = node;
        break;
      }
      node = node.parentElement;
    }
    if (!scroller) {
      const root = document.scrollingElement as HTMLElement | null;
      if (root && root.scrollHeight > root.clientHeight + 4) scroller = root;
    }
    if (!scroller) return false;
    if (dir === 'latest') {
      scroller.scrollTop = scroller.scrollHeight;
    } else {
      scroller.scrollTop = Math.max(
        0,
        scroller.scrollTop - Math.max(320, Math.round(scroller.clientHeight * 0.8))
      );
    }
    window.setTimeout(() => this.refreshNow(), 260);
    window.setTimeout(() => this.refreshNow(), 650);
    return true;
  }

  toggleScreenShare(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.toggleScreenShare();
      this.refreshNow();
      return ok;
    }
    const btn = document.querySelector<HTMLElement>(
      '[aria-label*="Share Your Screen" i], [aria-label*="Stop Streaming" i]'
    );
    if (!btn) return false;
    btn.click();
    window.setTimeout(() => this.refreshNow(), 200);
    window.setTimeout(() => this.refreshNow(), 600);
    return true;
  }

  private scrapeSoundboardNodes(): Array<{ el: HTMLElement; clip: SoundboardClip }> {
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[class*="soundButton" i], [data-list-item-id*="soundboard"]'
      )
    );
    const results: Array<{ el: HTMLElement; clip: SoundboardClip }> = [];
    const seen = new Set<string>();

    nodes.forEach((el, idx) => {
      const emojiEl = el.querySelector<HTMLElement>('img, [class*="emoji" i]');
      const emoji =
        (emojiEl instanceof HTMLImageElement ? emojiEl.getAttribute('alt') : emojiEl?.textContent)
          ?.trim() || '🔊';
      const nameEl = el.querySelector<HTMLElement>(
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

  private runWithSoundboard(onReady: (items: Array<{ el: HTMLElement; clip: SoundboardClip }>, restoreInert: () => void) => void): boolean {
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

    const trigger = document.querySelector<HTMLElement>(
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

  openSoundboard(): void {
    this.runWithSoundboard((_items, restoreInert) => {
      this.refreshNow();
      window.setTimeout(() => this.closePopoutCleanly(restoreInert), 80);
    });
  }

  playSoundboardClip(idOrName: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.playSoundboardClip(idOrName);
      this.refreshNow();
      return ok;
    }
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

  private findMessageRow(msgId: string): HTMLElement | null {
    const cleanId = msgId.trim();
    if (!cleanId) return null;
    return (
      document.getElementById(cleanId) ||
      document.querySelector<HTMLElement>(`[id="${CSS.escape(cleanId)}"]`) ||
      document.querySelector<HTMLElement>(`[id="chat-messages-${CSS.escape(cleanId)}"]`)
    );
  }

  private revealMessageActions(row: HTMLElement): void {
    row.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, cancelable: true }));
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
  }

  replyToMessage(msgId: string, text: string): boolean {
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

    const triggerReply = (): boolean => {
      const replyBtn =
        row.querySelector<HTMLElement>('[aria-label="Reply"], [aria-label*="Reply" i]') ||
        document.querySelector<HTMLElement>(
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

  reactToMessage(msgId: string, emoji: string): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.reactToMessage(msgId, emoji);
      this.refreshNow();
      return ok;
    }
    const cleanEmoji = emoji.trim();
    const row = this.findMessageRow(msgId);
    if (!row || !cleanEmoji) return false;

    const existingReaction = Array.from(
      row.querySelectorAll<HTMLElement>('[class*="reaction_"]')
    ).find((r) => {
      const cls = typeof r.className === 'string' ? r.className.toLowerCase() : '';
      if (cls.includes('reactionbtn')) return false;
      const alt = r.querySelector<HTMLImageElement>('img')?.getAttribute('alt')?.trim() || '';
      const txt = r.querySelector<HTMLElement>('[class*="emoji"]')?.textContent?.trim() || '';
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
        row.querySelector<HTMLElement>(
          '[aria-label="Add Reaction"], [aria-label*="Add Reaction" i]'
        ) ||
        document.querySelector<HTMLElement>(
          '[class*="buttons_"] [aria-label="Add Reaction"], [class*="buttons_"] [aria-label*="Add Reaction" i]'
        );
      if (!addBtn) {
        restoreInert();
        return;
      }
      addBtn.click();

      this.chatActionTimer = window.setTimeout(() => {
        const picker = document.querySelector<HTMLElement>(
          '[class*="emojiPicker" i], [role="dialog"]'
        );
        const searchInput = picker?.querySelector<HTMLInputElement>(
          'input[placeholder*="Search" i], input[aria-label*="Search" i], input'
        );
        if (searchInput) {
          this.setNativeInputValue(searchInput, cleanEmoji.replace(/^:|:$/g, ''));
        }
        this.chatActionTimer = window.setTimeout(() => {
          this.chatActionTimer = null;
          const items = Array.from(
            (picker || document).querySelectorAll<HTMLElement>(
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

  markChannelRead(): boolean {
    if (window.__COUCHCORD_WEB_DISCORD__) {
      const ok = window.__COUCHCORD_WEB_DISCORD__.markChannelRead();
      this.refreshNow();
      return ok;
    }
    const markBtn =
      document.querySelector<HTMLElement>('[aria-label*="Mark As Read" i]') ||
      Array.from(
        document.querySelectorAll<HTMLElement>('button, [role="button"], [role="menuitem"]')
      ).find((b) =>
        /mark\s+as\s+read/i.test(`${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)
      );

    if (markBtn) {
      markBtn.click();
    } else {
      const target =
        document.querySelector<HTMLElement>('[class*="chatContent_"], main, [role="main"]') ||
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

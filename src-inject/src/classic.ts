import { sfx } from './audio';
import type { DiscordDomBridge } from './dom_bridge';
import { ipc } from './ipc';
import type { ControllerOsk } from './osk';
import type { DomBridgeSnapshot } from './types';

export type ClassicColumn = 'servers' | 'channels' | 'messages' | 'input';

export class ClassicUiController {
  private badgeRoot: HTMLDivElement;
  private bridge: DiscordDomBridge;
  private osk: ControllerOsk;
  private active = false;
  private overlayMounted = false;
  private columnIndex = 1;
  private readonly columns: ClassicColumn[] = ['servers', 'channels', 'messages', 'input'];
  private onReturnConsole: (() => void) | null = null;
  private onDismissOverlay: (() => void) | null = null;
  private onConfirmQuit: (() => void) | null = null;
  private hintText = '';

  constructor(bridge: DiscordDomBridge, osk: ControllerOsk) {
    this.bridge = bridge;
    this.osk = osk;
    this.badgeRoot = document.createElement('div');
    this.badgeRoot.id = 'couchcord-classic-overlay';
    this.badgeRoot.className = 'cc-classic-overlay hidden';
    document.body.appendChild(this.badgeRoot);
  }

  setReturnHandler(fn: () => void, onDismiss?: () => void, onConfirmQuit?: () => void): void {
    this.onReturnConsole = fn;
    if (onDismiss) {
      this.onDismissOverlay = onDismiss;
    }
    if (onConfirmQuit) {
      this.onConfirmQuit = onConfirmQuit;
    }
  }

  isActive(): boolean {
    return this.active;
  }

  setHint(text: string): void {
    if (!this.active) return;
    this.hintText = text;
    this.renderOverlay(this.bridge.snapshot);
  }

  setActive(enabled: boolean, snap: DomBridgeSnapshot): void {
    this.active = enabled;
    document.documentElement.classList.toggle('cc-classic-mode', enabled);

    if (!enabled) {
      this.hintText = '';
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

  getActiveColumn(): ClassicColumn {
    return this.columns[this.columnIndex];
  }

  cycleColumn(dir: -1 | 1): HTMLElement | null {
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

  getColumnElements(col: ClassicColumn): HTMLElement[] {
    this.tagNativeFocusables();
    return Array.from(
      document.querySelectorAll<HTMLElement>(`[data-cc-classic-col="${col}"][data-cc-focusable="true"]`)
    ).filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 4 && rect.height > 4;
    });
  }

  private isAuthPage(): boolean {
    const path = window.location.pathname || '';
    return (
      !this.bridge.snapshot.authenticated ||
      path.startsWith('/login') ||
      path.startsWith('/register')
    );
  }

  getActiveOverlayLayer(): HTMLElement | null {
    if (this.isAuthPage()) return null;
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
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

  hasActiveOverlayLayer(): boolean {
    return this.getActiveOverlayLayer() !== null;
  }

  tagNativeFocusables(): void {
    this.clearFocusableMarkers(false);

    if (this.isAuthPage()) {
      document
        .querySelectorAll<HTMLElement>(
          '#app-mount button, #app-mount [role="button"], #app-mount a[href], #app-mount input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), #app-mount textarea, #app-mount [role="searchbox"], #app-mount [role="textbox"], #app-mount [contenteditable="true"]'
        )
        .forEach((el) => {
          if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 4 || rect.height <= 4) return;
          const tag = el.tagName;
          const role = el.getAttribute('role');
          const inputType =
            tag === 'INPUT' ? ((el as HTMLInputElement).type || 'text').toLowerCase() : '';
          const isTextbox =
            role === 'textbox' ||
            role === 'searchbox' ||
            tag === 'TEXTAREA' ||
            el.isContentEditable ||
            (tag === 'INPUT' &&
              ['text', 'search', 'email', 'password', 'url', 'tel', 'number'].includes(inputType));
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', isTextbox ? 'input' : 'messages');
        });
      return;
    }

    const overlay = this.getActiveOverlayLayer();
    if (overlay) {
      const splitX = Math.max(260, window.innerWidth * 0.34);

      overlay
        .querySelectorAll<HTMLElement>(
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
        .querySelectorAll<HTMLElement>(
          'button, [role="button"], [role="option"], [role="menuitem"], [role="switch"], [role="radio"], [role="checkbox"], [role="slider"], [role="combobox"], select, a[href], input:not([type="hidden"]), textarea, [role="searchbox"], [contenteditable="true"], [role="textbox"]'
        )
        .forEach((el) => {
          if (el.hasAttribute('data-cc-focusable')) return;
          if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 4 || rect.height <= 4) return;
          const tag = el.tagName;
          const role = el.getAttribute('role');
          const inputType =
            tag === 'INPUT' ? ((el as HTMLInputElement).type || 'text').toLowerCase() : '';
          const isTextbox =
            role === 'textbox' ||
            role === 'searchbox' ||
            tag === 'TEXTAREA' ||
            el.isContentEditable ||
            (tag === 'INPUT' &&
              ['text', 'search', 'email', 'password', 'url', 'tel', 'number'].includes(inputType));
          el.setAttribute('data-cc-focusable', 'true');
          el.setAttribute('data-cc-classic-col', isTextbox ? 'input' : 'messages');
        });
      return;
    }

    // 1. Server Rail
    document
      .querySelectorAll<HTMLElement>('[data-list-item-id^="guildsnav___"]')
      .forEach((el) => {
        el.setAttribute('data-cc-focusable', 'true');
        el.setAttribute('data-cc-classic-col', 'servers');
      });

    // 2. Channels & DMs + Voice Actions + User Settings
    document
      .querySelectorAll<HTMLElement>(
        '[data-list-item-id^="channels___"], [data-list-item-id^="private-channels-"], a[href^="/channels/@me/"], [aria-label="Mute"], [aria-label="Unmute"], [aria-label="Deafen"], [aria-label="Undeafen"], [aria-label="Disconnect"], [aria-label="Leave Call"], [aria-label="Start Voice Call"], [aria-label="Join Call"], [aria-label*="Join Call" i], [class*="voiceCallWrapper"] button, [aria-label="User Settings"]'
      )
      .forEach((el) => {
        el.setAttribute('data-cc-focusable', 'true');
        el.setAttribute('data-cc-classic-col', 'channels');
      });

    // 3. Message Stream / Friends Home
    document
      .querySelectorAll<HTMLElement>(
        '[id^="chat-messages-"], li[class*="messageListItem"], #app-mount [class*="peopleListItem"], #app-mount [role="tab"]'
      )
      .forEach((el) => {
        el.setAttribute('data-cc-focusable', 'true');
        el.setAttribute('data-cc-classic-col', 'messages');
      });

    // 4. Text Input Boxes (composers, search boxes, native form fields)
    document
      .querySelectorAll<HTMLElement>(
        '[role="textbox"][contenteditable="true"], [role="textbox"], [role="searchbox"], textarea, [contenteditable="true"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'
      )
      .forEach((el) => {
        if (el.hasAttribute('data-cc-focusable')) return;
        if ((el as HTMLButtonElement).disabled) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 4 || rect.height <= 4) return;
        el.setAttribute('data-cc-focusable', 'true');
        el.setAttribute('data-cc-classic-col', 'input');
      });
  }

  private clearFocusableMarkers(removeFocusedClass = true): void {
    document.querySelectorAll<HTMLElement>('[data-cc-classic-col]').forEach((el) => {
      el.removeAttribute('data-cc-classic-col');
      el.removeAttribute('data-cc-focusable');
      if (removeFocusedClass) {
        el.classList.remove('cc-focused');
      }
    });
  }

  private ensureOverlayMounted(): void {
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
        <span class="cc-classic-hint" data-cc-classic-hint></span>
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

    this.badgeRoot.querySelector('.cc-classic-mac-dock')?.addEventListener('mousedown', (e) => {
      const me = e as MouseEvent;
      if (me.button !== 0) return;
      if (document.documentElement.classList.contains('cc-maximized')) return;
      const target = me.target as HTMLElement | null;
      if (target?.closest('button, a, input, [data-cc-focusable]')) return;
      me.preventDefault();
      void ipc.startWindowDrag();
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

  private renderOverlay(snap: DomBridgeSnapshot): void {
    this.ensureOverlayMounted();

    const authPage = this.isAuthPage();
    const inModal = this.hasActiveOverlayLayer();
    const colLabel = authPage
      ? 'Sign In'
      : inModal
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

    const returnBtn = this.badgeRoot.querySelector<HTMLElement>('#cc-return-console-btn');
    const onAuthRoute =
      window.location.pathname.startsWith('/login') ||
      window.location.pathname.startsWith('/register');
    if (returnBtn) returnBtn.style.display = authPage && onAuthRoute ? 'none' : '';

    const hideBtn = this.badgeRoot.querySelector<HTMLButtonElement>('[data-cc-classic-win="hide"]');
    if (hideBtn) {
      hideBtn.title = snap.inVoice
        ? 'Minimize to Voice PiP (Share / L3+R3)'
        : 'Hide to Tray (Share / L3+R3)';
    }

    const colEl = this.badgeRoot.querySelector<HTMLElement>('[data-cc-classic-col-label]');
    if (colEl) colEl.textContent = colLabel;
    const hintEl = this.badgeRoot.querySelector<HTMLElement>('[data-cc-classic-hint]');
    if (hintEl) {
      hintEl.textContent = this.hintText;
      hintEl.style.display = this.hintText ? '' : 'none';
    }
    const muteEl = this.badgeRoot.querySelector<HTMLElement>('[data-cc-classic-mute-label]');
    if (muteEl) muteEl.textContent = snap.selfMuted ? 'Unmute' : 'Mute';
    const deafEl = this.badgeRoot.querySelector<HTMLElement>('[data-cc-classic-deaf-label]');
    if (deafEl) deafEl.textContent = snap.selfDeafened ? 'Undeafen' : 'Deafen';
    const dismissEl = this.badgeRoot.querySelector<HTMLElement>('[data-cc-classic-dismiss-label]');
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

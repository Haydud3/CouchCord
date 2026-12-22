import { sfx } from './audio';
import type { DiscordDomBridge } from './dom_bridge';
import { ipc } from './ipc';

type LayoutMode = 'lower' | 'upper' | 'symbols' | 'quick';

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

export class ControllerOsk {
  private root: HTMLDivElement;
  private bridge: DiscordDomBridge;
  private targetTextbox: HTMLElement | null = null;
  private buffer = '';
  private layout: LayoutMode = 'lower';
  private openState = false;
  private standalone = false;
  private onCloseCb: (() => void) | null = null;
  private onFocusReset: ((key?: string | null) => void) | null = null;
  private onSubmitTextCb: ((text: string) => void) | null = null;
  private customLabel: string | null = null;
  private required = false;
  private closeTimer: number | null = null;

  constructor(bridge: DiscordDomBridge) {
    this.bridge = bridge;
    this.root = document.createElement('div');
    this.root.id = 'couchcord-osk';
    this.root.className = 'cc-osk hidden';
    document.body.appendChild(this.root);
  }

  isOpen(): boolean {
    return this.openState;
  }

  getScopeElement(): HTMLElement {
    return this.root;
  }

  private revealRoot(): void {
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
    textbox: HTMLElement | null,
    opts?: {
      onClose?: () => void;
      onFocusReset?: (key?: string | null) => void;
      onSubmitText?: (text: string) => void;
      targetLabel?: string;
      initialText?: string;
      required?: boolean;
    }
  ): void {
    this.standalone = false;
    this.targetTextbox = opts?.onSubmitText ? null : textbox || this.bridge.findActiveTextbox();
    this.buffer = opts?.initialText ?? '';
    this.layout = 'lower';
    this.openState = true;
    this.onCloseCb = opts?.onClose ?? null;
    this.onFocusReset = opts?.onFocusReset ?? null;
    this.onSubmitTextCb = opts?.onSubmitText ?? null;
    this.customLabel = opts?.targetLabel ?? null;
    this.required = Boolean(opts?.required);
    this.revealRoot();
  }

  openStandalone(opts?: { onClose?: () => void; onFocusReset?: (key?: string | null) => void }): void {
    this.standalone = true;
    this.targetTextbox = null;
    this.buffer = '';
    this.layout = 'lower';
    this.openState = true;
    this.onCloseCb = opts?.onClose ?? null;
    this.onFocusReset = opts?.onFocusReset ?? null;
    this.onSubmitTextCb = null;
    this.customLabel = null;
    this.required = false;
    this.revealRoot();
  }

  isStandalone(): boolean {
    return this.standalone;
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.standalone = false;
    this.required = false;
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

  private rerenderPreservingFocus(): void {
    const prevKey =
      this.root.querySelector<HTMLElement>('.cc-focused')?.getAttribute('data-cc-focus-key') ??
      'osk-start';
    this.render();
    this.onFocusReset?.(prevKey);
  }

  toggleShift(): void {
    sfx.nav();
    const wasCaseLayout = this.layout === 'lower' || this.layout === 'upper';
    this.layout = this.layout === 'upper' ? 'lower' : 'upper';
    if (wasCaseLayout && this.patchCaseInPlace()) {
      return;
    }
    this.rerenderPreservingFocus();
  }

  toggleSymbols(): void {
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

  toggleQuick(): void {
    sfx.nav();
    this.layout = this.layout === 'quick' ? 'lower' : 'quick';
    this.rerenderPreservingFocus();
  }

  backspace(): void {
    if (!this.buffer.length) return;
    sfx.nav();
    // Handle multi-char emojis cleanly
    const chars = Array.from(this.buffer);
    chars.pop();
    this.buffer = chars.join('');
    this.updatePreview();
  }

  insertSpace(): void {
    sfx.nav();
    this.buffer += ' ';
    this.updatePreview();
  }

  submit(pressEnter = true): void {
    const text = this.buffer;
    if (!text.trim()) {
      if (this.required) {
        sfx.nav();
        const previewEl = this.root.querySelector<HTMLElement>('.cc-osk-preview-text');
        if (previewEl) {
          previewEl.textContent = 'Required — type something with Cross (✕)';
          previewEl.classList.remove('is-placeholder');
        }
        return;
      }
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

  private pressKey(token: string): void {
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

  private updatePreview(): void {
    const previewEl = this.root.querySelector<HTMLElement>('.cc-osk-preview-text');
    if (previewEl) {
      previewEl.textContent = this.buffer || 'Type with Cross (✕) • Send with Options';
      previewEl.classList.toggle('is-placeholder', !this.buffer);
    }
  }

  private getRows(): string[][] {
    if (this.layout === 'upper') return ROWS_UPPER;
    if (this.layout === 'symbols') return ROWS_SYMBOLS;
    if (this.layout === 'quick') return ROWS_QUICK;
    return ROWS_LOWER;
  }

  private getKeyLabel(token: string): string {
    if (token === 'SHIFT') return this.layout === 'upper' ? '⇧ CAPS' : '⇧ Shift';
    if (token === 'SYM') return '#+= Sym';
    if (token === 'QUICK') return '⚡ Quick';
    if (token === 'ABC') return 'ABC';
    if (token === 'BKSP') return '⌫ Back';
    if (token === 'SPACE') return 'Space';
    if (token === 'SEND') return 'Send ↵';
    return token;
  }

  private patchCaseInPlace(): boolean {
    const rows = this.getRows();
    const buttons = this.root.querySelectorAll<HTMLButtonElement>('.cc-osk-key[data-cc-row][data-cc-col]');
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

  private render(): void {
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-cc-osk-key]').forEach((btn) => {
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

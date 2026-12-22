import { sfx } from './audio';
import type { ClassicUiController } from './classic';
import type { DiscordDomBridge } from './dom_bridge';
import type { CouchCordHud } from './hud';
import { ipc } from './ipc';
import type { ControllerOsk } from './osk';
import type { CouchCordState, GamepadStatus, NativeControllerState } from './types';

type Direction = 'up' | 'down' | 'left' | 'right';

const DPAD_REPEAT_MS = 160;
const STICK_DEADZONE = 0.55;

export class GamepadEngine {
  private bridge: DiscordDomBridge;
  private hud: CouchCordHud;
  private classic: ClassicUiController;
  private osk: ControllerOsk;
  private getState: () => CouchCordState;
  private onRequestClassicUi: (enabled: boolean) => void;
  private onRequestDismiss: () => void;
  private focusedEl: HTMLElement | null = null;
  private rafId: number | null = null;
  private active = false;
  private started = false;
  private prevPressed: boolean[] = [];
  private prevStickCombo = false;
  private prevAirMouseChord = false;
  private dirHoldStart: Record<Direction, number> = { up: 0, down: 0, left: 0, right: 0 };
  private dirLastRepeat: Record<Direction, number> = { up: 0, down: 0, left: 0, right: 0 };
  private connected = false;
  private nativePadConnected = false;
  private lastDisconnectToastAt = 0;
  private gamepadName = '';
  private lastArrowRepeatAt = 0;
  private heldKeys = new Set<string>();
  private kbStickComboTriggered = false;
  private lastTriggerAt = 0;
  private lastHtml5PadAt = 0;
  private prevNativeButtons = 0;
  private prevNativeStickCombo = false;
  private prevNativeAirMouseChord = false;
  private lastNativePadAt = 0;
  private shareUsedAsChord = false;
  private nativeOutputMode = 'passthrough';
  private psChordSuppressionUntil = 0;
  private nativeDirHoldStart: Record<Direction, number> = { up: 0, down: 0, left: 0, right: 0 };
  private nativeDirLastRepeat: Record<Direction, number> = { up: 0, down: 0, left: 0, right: 0 };

  constructor(opts: {
    bridge: DiscordDomBridge;
    hud: CouchCordHud;
    classic: ClassicUiController;
    osk: ControllerOsk;
    getState: () => CouchCordState;
    onRequestClassicUi: (enabled: boolean) => void;
    onRequestDismiss: () => void;
  }) {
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

  start(): void {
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

  public setActive(next: boolean): void {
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
    this.prevNativeButtons = 0;
    this.prevNativeStickCombo = false;
    this.prevNativeAirMouseChord = false;
    this.dirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
    this.dirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
    this.nativeDirHoldStart = { up: 0, down: 0, left: 0, right: 0 };
    this.nativeDirLastRepeat = { up: 0, down: 0, left: 0, right: 0 };
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const loop = (now: number) => {
      if (!this.active || !this.started) {
        this.rafId = null;
        return;
      }
      this.poll(now);
      this.rafId = window.requestAnimationFrame(loop);
    };
    this.rafId = window.requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  stop(): void {
    this.started = false;
    this.active = false;
    this.stopLoop();
    window.removeEventListener('gamepadconnected', this.onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private onGamepadConnected = (e: GamepadEvent): void => {
    this.connected = true;
    this.gamepadName = e.gamepad.id.split('(')[0].trim() || 'Controller';
    const status: GamepadStatus = { connected: true, name: this.gamepadName };
    this.hud.setGamepadStatus(status);
    this.hud.pushToast('Controller Connected', this.gamepadName, 'green');
  };

  private onGamepadDisconnected = (): void => {
    this.connected = false;
    this.gamepadName = '';
    if (this.nativePadConnected) return;
    this.hud.setGamepadStatus({ connected: false, name: '' });
    this.notifyControllerDisconnected();
  };

  private notifyControllerDisconnected(): void {
    const now = performance.now();
    if (this.lastDisconnectToastAt !== 0 && now - this.lastDisconnectToastAt < 1500) return;
    this.lastDisconnectToastAt = now;
    this.hud.pushToast('Controller Disconnected', 'Reconnect your controller, then press Cross', 'rose');
  }

  private onWindowBlur = (): void => {
    this.heldKeys.clear();
    this.kbStickComboTriggered = false;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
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

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    const state = this.getState();
    if (state.mode !== 'HUD_ACTIVE' && state.mode !== 'OSK_ONLY') return;

    if (this.hud.isStudioCapturing()) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') {
        this.hud.cancelStudioCapture();
      } else {
        this.hud.handleStudioKeyCapture(e);
      }
      return;
    }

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

    if (e.key === 'F8') {
      consume();
      sfx.select();
      this.hud.triggerQuickClip();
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

    if (e.key === 'F11') {
      consume();
      sfx.select();
      this.hud.openCaptureStudio();
      return;
    }

    if (e.key === 'F12') {
      consume();
      sfx.select();
      this.hud.openRadial();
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

    const target = e.target as HTMLElement | null;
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

  private poll(now: number): void {
    if (this.nativeOutputMode !== 'passthrough') return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[0] || pads[1] || pads[2] || pads[3];
    if (!gp) return;

    this.lastHtml5PadAt = now;
    if (!this.connected) {
      this.connected = true;
      this.gamepadName = gp.id.split('(')[0].trim() || 'Controller';
      this.hud.setGamepadStatus({ connected: true, name: this.gamepadName });
    }

    const state = this.getState();
    const pressed = gp.buttons.map((b, idx) =>
      b.pressed || b.value > (idx === 6 || idx === 7 ? 0.35 : 0.5)
    );
    const justPressed = (idx: number) => Boolean(pressed[idx] && !this.prevPressed[idx]);

    // Only drive HUD/OSK navigation when overlay is active and capturing input
    if (state.mode === 'HUD_ACTIVE' || state.mode === 'OSK_ONLY' || state.mode === 'OVERLAY_ONLY') {
      if (!state.classicUi) {
        const appMount = document.getElementById('app-mount');
        if (appMount && document.activeElement instanceof HTMLElement && appMount.contains(document.activeElement)) {
          document.activeElement.blur();
        }
      }
      if (!document.hasFocus() || this.hud.isSpotifyLoginShieldOpen()) {
        this.prevPressed = pressed;
        return;
      }
      if (pressed[16]) {
        this.psChordSuppressionUntil = now + 350;
      }
      const noPsChord = !pressed[16] && now >= this.psChordSuppressionUntil;
      const airMouseChord = Boolean(pressed[4] && pressed[5] && pressed[8]);
      const guideButton = Boolean(pressed[16]);
      const stickCombo = Boolean(pressed[10] && pressed[11]);
      const nativeActive = now - this.lastNativePadAt < 1000;
      if (pressed[8] && (guideButton || pressed[4] || pressed[5])) {
        this.shareUsedAsChord = true;
      }
      const shareJustReleased = Boolean(!pressed[8] && this.prevPressed[8]);
      if (!nativeActive && guideButton && justPressed(1)) {
        sfx.select();
        void ipc.setAirMouseEnabled(true);
      } else if (!nativeActive && guideButton && justPressed(0)) {
        sfx.select();
        this.hud.openRadial();
      } else if (!nativeActive && guideButton && justPressed(9)) {
        sfx.select();
        this.hud.toggleDrawer();
      } else if (!nativeActive && guideButton && justPressed(8)) {
        sfx.select();
        this.shareUsedAsChord = true;
        this.hud.openCaptureStudio();
      } else if (!nativeActive && airMouseChord && !this.prevAirMouseChord) {
        sfx.select();
        void ipc.setAirMouseEnabled(true);
        this.hud.pushToast(
          'Air Mouse Active',
          'Gyro / R-Stick Move • ✕ Click • □ Right-Click • ○ Exit',
          'blurple'
        );
      } else if (
        noPsChord &&
        ((stickCombo && !this.prevStickCombo) || (!nativeActive && shareJustReleased && !this.shareUsedAsChord))
      ) {
        if (stickCombo && !this.prevStickCombo) {
          sfx.select();
          this.onRequestDismiss();
        } else {
          sfx.select();
          this.hud.triggerQuickClip();
        }
      } else if (noPsChord && justPressed(9)) {
        this.handleOptions();
      } else if (noPsChord && justPressed(0)) {
        this.handleCross();
      } else if (noPsChord && justPressed(1)) {
        this.handleCircle();
      } else if (noPsChord && justPressed(2)) {
        this.handleSquare();
      } else if (noPsChord && justPressed(3)) {
        this.handleTriangle();
      } else if (justPressed(4) && !pressed[5] && !pressed[8]) {
        this.handleBumper(-1);
      } else if (justPressed(5) && !pressed[4] && !pressed[8]) {
        this.handleBumper(1);
      } else if (justPressed(6)) {
        this.handleTrigger(-1);
      } else if (justPressed(7)) {
        this.handleTrigger(1);
      }
      if (!pressed[8]) {
        this.shareUsedAsChord = false;
      }
      this.prevAirMouseChord = airMouseChord;
      this.prevStickCombo = stickCombo;

      const axX = gp.axes[0] ?? 0;
      const axY = gp.axes[1] ?? 0;
      const rxX = gp.axes[2] ?? 0;
      const rxY = gp.axes[3] ?? 0;
      const radialOpen = this.hud.isRadialOpen();
      const radialDirHandled = radialOpen && this.handleRadialDirectionalInput(justPressed);
      const radialHandled =
        radialOpen &&
        (radialDirHandled || this.selectRadialByStick(axX, axY) || this.selectRadialByStick(rxX, rxY));
      this.processDirection('up', Boolean((!radialOpen && pressed[12]) || (!radialHandled && axY < -STICK_DEADZONE)), now);
      this.processDirection('down', Boolean((!radialOpen && pressed[13]) || (!radialHandled && axY > STICK_DEADZONE)), now);
      this.processDirection('left', Boolean((!radialOpen && pressed[14]) || (!radialHandled && axX < -STICK_DEADZONE)), now);
      this.processDirection('right', Boolean((!radialOpen && pressed[15]) || (!radialHandled && axX > STICK_DEADZONE)), now);

      // Right stick Y smooth scrolling
      if (!radialOpen && Math.abs(rxY) > 0.3) {
        this.scrollActiveView(rxY * 14);
      }
    } else {
      this.prevStickCombo = false;
      this.prevAirMouseChord = false;
    }

    this.prevPressed = pressed;
  }

  public onNativePadUpdate(pad: NativeControllerState): void {
    const now = performance.now();
    if (pad.connected) {
      this.lastNativePadAt = now;
      this.nativePadConnected = true;
    } else if (this.nativePadConnected) {
      this.nativePadConnected = false;
      this.connected = false;
      this.hud.setGamepadStatus({ connected: false, name: '' });
      this.notifyControllerDisconnected();
    }
    this.nativeOutputMode = pad.activeOutputMode || 'passthrough';
    // In Passthrough mode, if HTML5 Gamepad API is already driving UI nav, avoid double-fires.
    // In Virtual DS4 / Xbox 360 mode, the virtual pad is zeroed under the HUD, so always use native pad.
    if (
      !pad.connected ||
      pad.airMouseActive ||
      (this.nativeOutputMode === 'passthrough' && now - this.lastHtml5PadAt < 250)
    ) {
      this.prevNativeButtons = pad.buttons;
      this.prevNativeStickCombo = false;
      this.prevNativeAirMouseChord = false;
      return;
    }

    if (!this.connected) {
      this.connected = true;
      this.gamepadName = pad.name || 'Controller';
      this.hud.setGamepadStatus({ connected: true, name: this.gamepadName });
    }

    const state = this.getState();
    if (
      !this.active ||
      (state.mode !== 'HUD_ACTIVE' && state.mode !== 'OSK_ONLY' && state.mode !== 'OVERLAY_ONLY')
    ) {
      this.prevNativeButtons = pad.buttons;
      return;
    }

    if (!document.hasFocus() || this.hud.isSpotifyLoginShieldOpen()) {
      this.prevNativeButtons = pad.buttons;
      return;
    }

    const btns = pad.buttons >>> 0;
    const held = (bit: number) => Boolean(btns & (1 << bit));
    const just = (bit: number) => Boolean((btns & (1 << bit)) && !(this.prevNativeButtons & (1 << bit)));
    if (held(16)) {
      this.psChordSuppressionUntil = now + 350;
    }
    const noPsChord = !held(16) && now >= this.psChordSuppressionUntil;

    const airMouseChord = held(4) && held(5) && (held(8) || held(16));
    const stickCombo = held(10) && held(11);
    if (noPsChord && stickCombo && !this.prevNativeStickCombo) {
      sfx.select();
      this.onRequestDismiss();
    } else if (noPsChord && just(9)) {
      this.handleOptions();
    } else if (noPsChord && just(0)) {
      this.handleCross();
    } else if (noPsChord && just(1)) {
      this.handleCircle();
    } else if (noPsChord && just(2)) {
      this.handleSquare();
    } else if (noPsChord && just(3)) {
      this.handleTriangle();
    } else if (just(4) && !held(5) && !held(8) && !held(16)) {
      this.handleBumper(-1);
    } else if (just(5) && !held(4) && !held(8) && !held(16)) {
      this.handleBumper(1);
    } else if (just(6)) {
      this.handleTrigger(-1);
    } else if (just(7)) {
      this.handleTrigger(1);
    }

    this.prevNativeAirMouseChord = airMouseChord;
    this.prevNativeStickCombo = stickCombo;
    this.prevNativeButtons = btns;

    const procDir = (dir: Direction, isHeld: boolean) => {
      if (!isHeld) {
        this.nativeDirHoldStart[dir] = 0;
        this.nativeDirLastRepeat[dir] = 0;
        return;
      }
      if (this.nativeDirHoldStart[dir] === 0) {
        this.nativeDirHoldStart[dir] = now;
        this.nativeDirLastRepeat[dir] = now;
        this.moveFocus(dir);
        return;
      }
      if (now - this.nativeDirLastRepeat[dir] >= DPAD_REPEAT_MS) {
        this.nativeDirLastRepeat[dir] = now;
        this.moveFocus(dir);
      }
    };

    const radialOpen = this.hud.isRadialOpen();
    const radialDirHandled = radialOpen && this.handleRadialDirectionalInput(just);
    const radialHandled =
      radialOpen &&
      (radialDirHandled || this.selectRadialByStick(pad.lx, pad.ly) || this.selectRadialByStick(pad.rx, pad.ry));
    procDir('up', (!radialOpen && held(12)) || (!radialHandled && pad.ly < -STICK_DEADZONE));
    procDir('down', (!radialOpen && held(13)) || (!radialHandled && pad.ly > STICK_DEADZONE));
    procDir('left', (!radialOpen && held(14)) || (!radialHandled && pad.lx < -STICK_DEADZONE));
    procDir('right', (!radialOpen && held(15)) || (!radialHandled && pad.lx > STICK_DEADZONE));
    if (!this.hud.isRadialOpen() && Math.abs(pad.ry) > 0.3) {
      this.scrollActiveView(pad.ry * 14);
    }
  }

  private handleRadialDirectionalInput(isPressed: (idx: number) => boolean): boolean {
    if (!this.hud.isRadialOpen()) return false;
    if (isPressed(12)) {
      this.selectRadialByStick(0, -1);
      return true;
    }
    if (isPressed(13)) {
      this.selectRadialByStick(0, 1);
      return true;
    }
    if (isPressed(14)) {
      this.selectRadialByStick(-1, 0);
      return true;
    }
    if (isPressed(15)) {
      this.selectRadialByStick(1, 0);
      return true;
    }
    return false;
  }

  private selectRadialByStick(x: number, y: number): boolean {
    if (Math.hypot(x, y) < 0.38) return false;
    const scope = this.getActiveScope();
    if (!scope) return false;
    const radialBtns = Array.from(
      scope.querySelectorAll<HTMLElement>('.cc-radial-wedge-btn[data-cc-radial-index]')
    );
    if (radialBtns.length === 0) return false;
    let angle = Math.atan2(y, x) + Math.PI / 2;
    if (angle < 0) angle += Math.PI * 2;
    const idx = Math.round((angle / (Math.PI * 2)) * radialBtns.length) % radialBtns.length;
    const target = radialBtns.find(
      (btn) => Number(btn.getAttribute('data-cc-radial-index')) === idx
    );
    if (target && target !== this.focusedEl) {
      sfx.nav();
      this.applyFocus(target, false);
    }
    return true;
  }

  private processDirection(dir: Direction, held: boolean, now: number): void {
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

  private getActiveScope(): HTMLElement | null {
    if (this.osk.isOpen()) {
      return this.osk.getScopeElement();
    }
    const state = this.getState();
    if (!state.classicUi) {
      return this.hud.getScopeElement();
    }
    return this.classic.getActiveOverlayLayer() || document.body;
  }

  private getFocusables(): HTMLElement[] {
    const scope = this.getActiveScope();
    if (!scope) return [];

    const state = this.getState();
    if (state.classicUi && !this.osk.isOpen()) {
      this.classic.tagNativeFocusables();
    }

    return Array.from(scope.querySelectorAll<HTMLElement>('[data-cc-focusable="true"]')).filter(
      (el) => {
        const rect = el.getBoundingClientRect();
        if (!state.classicUi) {
          return rect.width > 4 && rect.height > 4;
        }
        return rect.width > 4 && rect.height > 4 && rect.bottom >= 0 && rect.top <= window.innerHeight + 600;
      }
    );
  }

  private applyFocus(el: HTMLElement | null, shouldScroll = true): void {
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
    const radialIndexAttr = el.getAttribute('data-cc-radial-index');
    if (radialIndexAttr !== null) {
      const radialIndex = Number(radialIndexAttr);
      if (Number.isInteger(radialIndex)) {
        this.hud.setRadialActiveIndex(radialIndex);
      }
    }
    if (shouldScroll) {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });

      const pad = 14;
      const innerScroller = el.closest<HTMLElement>('[data-cc-scroll-key]');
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

      const mainScroller = el.closest<HTMLElement>('.cc-main');
      if (mainScroller && mainScroller.scrollHeight > mainScroller.clientHeight + 2) {
        const er = el.getBoundingClientRect();
        const mr = mainScroller.getBoundingClientRect();
        const contentTopOffset = er.top - mr.top + mainScroller.scrollTop;
        if (contentTopOffset <= 150) {
          mainScroller.scrollTop = 0;
        } else if (er.top < mr.top + 52) {
          mainScroller.scrollTop = Math.max(0, mainScroller.scrollTop - (mr.top + 52 - er.top));
        } else if (er.bottom > mr.bottom - 28) {
          mainScroller.scrollTop += er.bottom - (mr.bottom - 28);
        }
      }
    }
  }

  public restoreFocusByKey(key: string | null): void {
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

  private hasSameRowSiblingInDirection(
    pool: HTMLElement[],
    current: HTMLElement,
    dir: 'left' | 'right'
  ): boolean {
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

  private moveFocus(dir: Direction): void {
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
      const ownVolKind = this.focusedEl.getAttribute('data-cc-own-vol') as 'input' | 'output' | null;
      if (ownVolKind === 'input' || ownVolKind === 'output') {
        const current = Number(this.focusedEl.getAttribute('data-cc-own-vol-val') || '100');
        const delta = dir === 'right' ? 10 : -10;
        sfx.nav();
        this.bridge.setDiscordOwnVolume(ownVolKind, current + delta);
        return;
      }
      const sysVolKind = this.focusedEl.getAttribute('data-cc-sys-vol');
      if (sysVolKind === 'output' || sysVolKind === 'input') {
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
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
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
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
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
          dir === 'right' ? '[data-cc-mix-step="10"]' : '[data-cc-mix-step="-10"]'
        );
        if (stepBtn) {
          sfx.nav();
          stepBtn.click();
          return;
        }
      }
      if (this.focusedEl.getAttribute('data-cc-setting-slider') === 'bg-opacity') {
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
          dir === 'right' ? '[data-cc-action="opacity-up"]' : '[data-cc-action="opacity-down"]'
        );
        if (stepBtn) {
          sfx.nav();
          stepBtn.click();
          return;
        }
      }
      if (this.focusedEl.getAttribute('data-cc-setting-slider') === 'safe-zone') {
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
          dir === 'right' ? '[data-cc-action="safe-zone-up"]' : '[data-cc-action="safe-zone-down"]'
        );
        if (stepBtn) {
          sfx.nav();
          stepBtn.click();
          return;
        }
      }
      if (this.focusedEl.getAttribute('data-cc-spotify-vol') === 'true') {
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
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
      if (this.focusedEl.hasAttribute('data-cc-studio-step')) {
        const stepBtn = this.focusedEl.querySelector<HTMLElement>(
          dir === 'right' ? '[data-cc-studio-dir="1"]' : '[data-cc-studio-dir="-1"]'
        );
        if (stepBtn) {
          sfx.nav();
          stepBtn.click();
          return;
        }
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

    if (dir === 'right' && this.focusedEl.closest('.cc-settings-sidebar')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-settings-sidebar')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
        const target = candidates.find((el) => Boolean(el.closest('.cc-settings-detail')));
        if (target) {
          sfx.nav();
          this.applyFocus(target);
          return;
        }
      }
    }
    if (dir === 'left' && this.focusedEl.closest('.cc-settings-detail')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-settings-detail')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
        const target =
          candidates.find((el) => el.classList.contains('is-active') && Boolean(el.closest('.cc-settings-sidebar'))) ||
          candidates.find((el) => Boolean(el.closest('.cc-settings-sidebar')));
        if (target) {
          sfx.nav();
          this.applyFocus(target);
          return;
        }
      }
    }

    if (dir === 'right' && this.focusedEl.closest('.cc-studio-left')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-studio-left')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
        const target = candidates.find((el) => Boolean(el.closest('.cc-studio-right')));
        if (target) {
          sfx.nav();
          this.applyFocus(target);
          return;
        }
      }
    }
    if (dir === 'left' && this.focusedEl.closest('.cc-studio-right')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-studio-right')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
        const target = candidates.find((el) => Boolean(el.closest('.cc-studio-left')));
        if (target) {
          sfx.nav();
          this.applyFocus(target);
          return;
        }
      }
    }

    if (dir === 'right' && this.focusedEl.closest('.cc-home-col-main')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-home-col-main')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'right')) {
        const target = candidates.find((el) => Boolean(el.closest('.cc-home-col-side')));
        if (target) {
          sfx.nav();
          this.applyFocus(target);
          return;
        }
      }
    }
    if (dir === 'left' && this.focusedEl.closest('.cc-home-col-side')) {
      const sameCol = candidates.filter((el) => Boolean(el.closest('.cc-home-col-side')));
      if (!this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, 'left')) {
        const target = candidates.find((el) => Boolean(el.closest('.cc-home-col-main')));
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
    const splitCol = this.focusedEl.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right, .cc-home-col-main, .cc-home-col-side');

    let pool = candidates;
    if (inHeader) {
      pool = candidates.filter((el) => Boolean(el.closest('.cc-header')));
    } else if ((dir === 'left' || dir === 'right') && splitCol) {
      const sameCol = candidates.filter(
        (el) => el.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right, .cc-home-col-main, .cc-home-col-side') === splitCol
      );
      if (this.hasSameRowSiblingInDirection(sameCol, this.focusedEl, dir)) {
        pool = sameCol;
      } else if (
        (dir === 'right' && splitCol.matches('.cc-dm-chat-panel, .cc-server-inspector, .cc-music-right, .cc-settings-detail, .cc-studio-right')) ||
        (dir === 'left' && splitCol.matches('.cc-dm-sidebar, .cc-servers-list, .cc-music-left, .cc-settings-sidebar, .cc-studio-left'))
      ) {
        return;
      } else {
        pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
      }
    } else if ((dir === 'left' || dir === 'right') && inMain) {
      pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
    } else if ((dir === 'up' || dir === 'down') && splitCol) {
      const sameCol = candidates.filter(
        (el) => el.closest('.cc-dm-sidebar, .cc-dm-chat-panel, .cc-servers-list, .cc-server-inspector, .cc-music-left, .cc-music-right, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right, .cc-home-col-main, .cc-home-col-side') === splitCol
      );
      if (sameCol.length > 0) {
        pool = sameCol;
      } else {
        pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
      }
    } else if (inMain) {
      pool = candidates.filter((el) => Boolean(el.closest('.cc-main')));
    }

    let best: HTMLElement | null = null;
    const isConsoleHud = !this.getState().classicUi && !this.osk.isOpen();
    const rawInnerScroller = isConsoleHud
      ? this.focusedEl.closest<HTMLElement>('[data-cc-scroll-key]')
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
      const mainScroller = this.focusedEl.closest<HTMLElement>('.cc-main');
      if (mainScroller && mainScroller.scrollTop > 4) {
        mainScroller.scrollTop = 0;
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

  private isVisibleInOwnScroller(
    el: HTMLElement,
    activeScroller: HTMLElement | null
  ): boolean {
    const scroller = el.closest<HTMLElement>('[data-cc-scroll-key]');
    if (!scroller || scroller === activeScroller || scroller.classList.contains('cc-main')) {
      return true;
    }
    const sr = scroller.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    return er.bottom > sr.top + 8 && er.top < sr.bottom - 8;
  }

  private findBestDirectionalCandidate(
    pool: HTMLElement[],
    current: HTMLElement,
    dir: Direction
  ): HTMLElement | null {
    const currentRect = current.getBoundingClientRect();
    const cx = currentRect.left + currentRect.width / 2;
    const cy = currentRect.top + currentRect.height / 2;

    let best: HTMLElement | null = null;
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
        ortho = xGap * 1.8 + Math.abs(dx) * 0.25;
      } else if (dir === 'down') {
        if (dy <= 4) continue;
        const xGap = Math.max(0, currentRect.left - r.right, r.left - currentRect.right);
        primary = dy;
        ortho = xGap * 1.8 + Math.abs(dx) * 0.25;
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

  private isTextEntryControl(el: HTMLElement): boolean {
    if (el instanceof HTMLTextAreaElement) {
      return !el.disabled && !el.readOnly;
    }
    if (el instanceof HTMLInputElement) {
      if (el.disabled || el.readOnly) return false;
      const type = (el.type || 'text').toLowerCase();
      return ['text', 'password', 'number', 'search', 'email', 'url', 'tel'].includes(type);
    }
    const role = el.getAttribute('role');
    if (role === 'textbox' || role === 'searchbox') return true;
    return el.isContentEditable;
  }

  private typeIntoTextControl(el: HTMLElement, text: string, submitEnter: boolean): void {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const proto =
        el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (submitEnter) {
        window.setTimeout(() => {
          if (!el.isConnected) return;
          el.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              which: 13,
              bubbles: true,
              cancelable: true
            })
          );
        }, 60);
      }
      return;
    }
    this.bridge.sendMessageToTextbox(el, text, submitEnter);
  }

  private restoreFocusToElement(el: HTMLElement, key: string | null): void {
    if (el.isConnected) {
      this.applyFocus(el, false);
    } else {
      this.restoreFocusByKey(key);
    }
  }

  private openOskForTextControl(el: HTMLElement): void {
    const isField = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    const inputType = isField ? ((el as HTMLInputElement).type || 'text').toLowerCase() : '';
    const role = el.getAttribute('role');
    const label =
      el.getAttribute('data-cc-osk-label') ||
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      (inputType === 'password' ? 'Enter passphrase' : 'Type here');
    const initialText = isField
      ? inputType === 'password'
        ? ''
        : (el as HTMLInputElement).value
      : el.textContent || '';
    const submitEnter = role === 'searchbox' || inputType === 'search';
    const sourceKey = el.getAttribute('data-cc-focus-key');
    const restore = () => this.restoreFocusToElement(el, sourceKey);
    sfx.select();
    this.osk.open(el, {
      targetLabel: label,
      initialText,
      required: inputType === 'password',
      onFocusReset: (key) => this.restoreFocusByKey(key ?? 'osk-start'),
      onClose: restore,
      onSubmitText: (text) => {
        this.typeIntoTextControl(el, text, submitEnter);
        restore();
      }
    });
  }

  private handleCross(): void {
    const candidates = this.getFocusables();
    if (!this.focusedEl || !candidates.includes(this.focusedEl)) {
      if (candidates[0]) {
        this.applyFocus(candidates[0]);
      }
      return;
    }

    const focusedRole = this.focusedEl.getAttribute('role');
    const focusedIsNativeField =
      this.focusedEl instanceof HTMLInputElement || this.focusedEl instanceof HTMLTextAreaElement;
    if (!this.osk.isOpen() && focusedRole === 'textbox' && !focusedIsNativeField) {
      const source = this.focusedEl;
      const sourceKey = source.getAttribute('data-cc-focus-key');
      sfx.select();
      this.osk.open(source, {
        onFocusReset: (key) => this.restoreFocusByKey(key ?? 'osk-start'),
        onClose: () => this.restoreFocusToElement(source, sourceKey)
      });
      return;
    }
    if (!this.osk.isOpen() && this.isTextEntryControl(this.focusedEl)) {
      this.openOskForTextControl(this.focusedEl);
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
      const muteBtn = this.focusedEl.querySelector<HTMLElement>('[data-cc-sys-mute]');
      if (muteBtn) {
        muteBtn.click();
        return;
      }
    }

    const appVolPid = this.focusedEl.getAttribute('data-cc-app-vol');
    if (appVolPid && !this.getState().classicUi) {
      const muteBtn = this.focusedEl.querySelector<HTMLElement>('[data-cc-app-mute]');
      if (muteBtn) {
        muteBtn.click();
        return;
      }
    }

    sfx.select();
    (this.focusedEl as HTMLElement).click?.();
    window.setTimeout(() => {
      if (this.osk.isOpen()) {
        this.restoreFocusByKey(this.focusedEl?.getAttribute('data-cc-focus-key') ?? null);
      }
    }, 10);
  }

  private handleCircle(): void {
    if (this.osk.isOpen()) {
      sfx.nav();
      this.osk.close();
      return;
    }
    if (this.hud.isRadialOpen()) {
      sfx.nav();
      this.hud.closeRadial();
      return;
    }
    if (this.hud.isMediaPlayerOpen()) {
      sfx.nav();
      this.hud.closeMediaPlayer();
      return;
    }
    if (this.hud.isCaptureStudioOpen()) {
      sfx.nav();
      this.hud.closeCaptureStudio();
      return;
    }
    if (this.hud.isDrawerOpen()) {
      sfx.nav();
      this.hud.closeDrawer();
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
    if (this.hud.isGameManageModalOpen()) {
      sfx.nav();
      this.hud.closeGameManageModal();
      return;
    }
    if (this.hud.isCustomGameModalOpen()) {
      sfx.nav();
      this.hud.closeCustomGameModal();
      return;
    }
    if (this.hud.isConfirmModalOpen()) {
      sfx.nav();
      this.hud.closeConfirmModal();
      return;
    }
    if (this.hud.isUninstallModalOpen()) {
      sfx.nav();
      this.hud.closeUninstallModal();
      return;
    }
    if (this.hud.isDs4ImportModalOpen()) {
      sfx.nav();
      this.hud.closeDs4ImportModal();
      return;
    }
    if (this.hud.isStudioCapturing()) {
      sfx.nav();
      this.hud.cancelStudioCapture();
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
      (this.bridge as DiscordDomBridge & { stopWatchingStream?: () => boolean | void }).stopWatchingStream?.();
      return;
    }
    if (this.hud.isDmChatOpen()) {
      sfx.nav();
      this.hud.closeDmChat();
      return;
    }
    if (this.focusedEl?.closest('.cc-incoming-banner') && this.bridge.snapshot.incomingCall) {
      const declineBtn = document.querySelector<HTMLElement>('[data-cc-action="decline-call"]');
      if (declineBtn) {
        declineBtn.click();
        return;
      }
    }

    const state = this.getState();
    if (state.classicUi) {
      sfx.nav();
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) {
        active.blur();
      }
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })
      );
      return;
    }

    // From Studio / Game Library sub-pages, Circle returns to Settings
    if (this.hud.getActiveTab() === 'studio' || this.hud.getActiveTab() === 'games') {
      const backBtn = document.querySelector<HTMLElement>('[data-cc-action="back-to-settings"]');
      if (backBtn) {
        sfx.nav();
        backBtn.click();
        return;
      }
    }

    // In Console Mode Settings detail pane, Circle backs out to the Settings category sidebar first
    if (this.hud.getActiveTab() === 'settings' && this.focusedEl?.closest('.cc-settings-detail')) {
      const sidebarTarget = document.querySelector<HTMLElement>(
        '.cc-settings-sidebar [data-cc-focusable].is-active, .cc-settings-sidebar [data-cc-focusable]'
      );
      if (sidebarTarget) {
        sfx.nav();
        this.applyFocus(sidebarTarget);
        return;
      }
    }

    // In Console Mode, Circle backs up to Voice Hub (or top element) rather than hiding Discord
    sfx.nav();
    this.hud.setTab('hub');
  }

  private handleSquare(): void {
    if (this.hud.isMediaPlayerOpen()) {
      sfx.select();
      this.hud.mediaPlayerCommand('mute-toggle');
      return;
    }
    if (this.osk.isOpen()) {
      this.osk.backspace();
      return;
    }

    if (!this.getState().classicUi && this.focusedEl) {
      const closeHwnd = this.focusedEl.getAttribute('data-cc-square-close-hwnd');
      if (closeHwnd) {
        const closeChip = this.focusedEl.querySelector<HTMLElement>('[data-cc-close-hwnd]');
        if (closeChip) {
          closeChip.click();
          return;
        }
      }
      const manageGameId = this.focusedEl.getAttribute('data-cc-square-manage-id');
      if (manageGameId) {
        this.hud.openGameManageModal(manageGameId);
        return;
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

  private handleTriangle(): void {
    if (this.osk.isOpen()) {
      this.osk.insertSpace();
      return;
    }
    sfx.mute(!this.bridge.snapshot.selfDeafened);
    this.bridge.toggleSelfDeafen();
  }

  private handleTrigger(dir: -1 | 1): void {
    const now = performance.now();
    if (now - this.lastTriggerAt < 180) {
      return;
    }
    this.lastTriggerAt = now;
    if (this.hud.isMediaPlayerOpen()) {
      sfx.select();
      this.hud.mediaPlayerCommand(dir === -1 ? 'set-in' : 'set-out');
      return;
    }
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
    if (this.hud.isControllerStudioActive()) {
      this.hud.switchStudioSubTab(dir);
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

  private handleBumper(dir: -1 | 1): void {
    if (this.hud.isMediaPlayerOpen()) {
      sfx.nav();
      this.hud.mediaPlayerCommand(dir === -1 ? 'seek-back' : 'seek-fwd');
      return;
    }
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

  private handleOptions(): void {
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

  private scrollActiveView(deltaY: number): void {
    const chatPanelFeed = this.focusedEl
      ?.closest<HTMLElement>('.cc-dm-chat-panel, .cc-server-inspector')
      ?.querySelector<HTMLElement>('.cc-chat-feed');
    const innerList = this.focusedEl?.closest<HTMLElement>(
      '.cc-chat-feed, .cc-sp-collections, .cc-sp-tracks, .cc-sp-lyrics, [data-cc-scroll-key], .cc-games-grid, .cc-file-browser-list, .cc-sys-list, .cc-settings-sidebar, .cc-settings-detail, .cc-studio-left, .cc-studio-right, .cc-studio-import-list'
    );
    const canScrollInner =
      innerList &&
      innerList.scrollHeight > innerList.clientHeight + 2 &&
      ((deltaY < 0 && innerList.scrollTop > 0) ||
        (deltaY > 0 && innerList.scrollTop + innerList.clientHeight < innerList.scrollHeight - 1));
    const scroller =
      (canScrollInner ? innerList : null) ||
      chatPanelFeed ||
      this.focusedEl?.closest<HTMLElement>('.cc-main, [class*="scroller_"]') ||
      document.querySelector<HTMLElement>('.cc-chat-feed.is-tall') ||
      document.querySelector<HTMLElement>('.cc-main');
    if (scroller) {
      scroller.scrollBy({ top: deltaY });
    }
  }
}

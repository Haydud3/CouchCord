import type {
  ControllerProfile,
  ControllerStudioStore,
  DriverStatus,
  Ds4XmlScanItem,
  GameLibraryEntry,
  GyroAimTrigger,
  MacroTriggerMode,
  NativeControllerState,
  OutputMode,
  RunningAppInfo,
  StickCurveKind,
  StickTuning,
  TouchpadMode,
  TriggerTuning,
  UninstallPlanSummary
} from './types';

export type StudioSubTab = 'curves' | 'mapping' | 'lightbar' | 'autoprofiles';

export interface StudioRenderContext {
  store: ControllerStudioStore | null;
  driverStatus: DriverStatus | null;
  driverInstallBusy: boolean;
  subTab: StudioSubTab;
  stickSide: 'left' | 'right';
  captureSource: string | null;
  macroEditId: string | null;
  studioSaving: boolean;
  nativePad: NativeControllerState | null;
  gameLibrary: GameLibraryEntry[];
  runningApps: RunningAppInfo[];
  rumbleTestActive: boolean;
}

const CURVE_LABELS: Record<StickCurveKind, string> = {
  linear: 'Linear (1:1)',
  enhanced_precision: 'Precision Aim',
  quadratic: 'Quadratic',
  cubic: 'Cubic Ramp',
  ease_out: 'Fast Snap'
};

const REMAP_SOURCES: Array<{ id: string; label: string }> = [
  { id: 'south', label: 'Cross / A' },
  { id: 'east', label: 'Circle / B' },
  { id: 'west', label: 'Square / X' },
  { id: 'north', label: 'Triangle / Y' },
  { id: 'l1', label: 'L1 / LB' },
  { id: 'r1', label: 'R1 / RB' },
  { id: 'l2', label: 'L2 / LT' },
  { id: 'r2', label: 'R2 / RT' },
  { id: 'l3', label: 'L3 Click' },
  { id: 'r3', label: 'R3 Click' },
  { id: 'share', label: 'Create / Back' },
  { id: 'options', label: 'Options / Start' },
  { id: 'touch_left', label: 'Touchpad Left' },
  { id: 'touch_right', label: 'Touchpad Right' },
  { id: 'mute', label: 'DualSense Mic' }
];

const QUICK_KEY_CHIPS: Array<{ kind: 'keyboard_key' | 'mouse_button' | 'gamepad_button'; value: string; label: string }> = [
  { kind: 'keyboard_key', value: 'F12', label: 'F12' },
  { kind: 'keyboard_key', value: 'Enter', label: 'Enter' },
  { kind: 'keyboard_key', value: 'Space', label: 'Space' },
  { kind: 'keyboard_key', value: 'Escape', label: 'Esc' },
  { kind: 'keyboard_key', value: 'Tab', label: 'Tab' },
  { kind: 'keyboard_key', value: 'Shift', label: 'Shift' },
  { kind: 'mouse_button', value: 'LEFT', label: 'Left Click' },
  { kind: 'mouse_button', value: 'RIGHT', label: 'Right Click' },
  { kind: 'gamepad_button', value: 'south', label: 'Pad A' },
  { kind: 'gamepad_button', value: 'east', label: 'Pad B' },
  { kind: 'gamepad_button', value: 'west', label: 'Pad X' },
  { kind: 'gamepad_button', value: 'north', label: 'Pad Y' }
];

const LIGHTBAR_SWATCHES: Array<{ name: string; r: number; g: number; b: number }> = [
  { name: 'CouchCord Indigo', r: 99, g: 102, b: 241 },
  { name: 'DualSense Cyan', r: 56, g: 189, b: 248 },
  { name: 'Xbox Emerald', r: 34, g: 197, b: 94 },
  { name: 'Crimson', r: 244, g: 63, b: 94 },
  { name: 'Solar Amber', r: 245, g: 158, b: 11 },
  { name: 'Pure White', r: 241, g: 245, b: 249 }
];

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escAttr(value: string): string {
  return esc(value).replace(/'/g, '&#39;');
}

export function evalStickCurve(x: number, kind: StickCurveKind): number {
  const t = Math.max(0, Math.min(1, x));
  if (kind === 'enhanced_precision') {
    return t < 0.35 ? t * 0.52 : 0.182 + Math.pow((t - 0.35) / 0.65, 1.35) * 0.818;
  }
  if (kind === 'quadratic') return t * t;
  if (kind === 'cubic') return t * t * t;
  if (kind === 'ease_out') return 1 - (1 - t) * (1 - t);
  return t;
}

export function evalStickMagnitude(rawMag: number, st: StickTuning): number {
  if (rawMag <= st.innerDeadzone) return 0;
  const outer = Math.max(st.innerDeadzone + 0.05, st.outerCap);
  const norm = Math.min(1, (rawMag - st.innerDeadzone) / (outer - st.innerDeadzone));
  let curved = evalStickCurve(norm, st.curve);
  if (st.antiDeadzone > 0) {
    curved = st.antiDeadzone + curved * (1 - st.antiDeadzone);
  }
  return Math.max(0, Math.min(1, curved * st.sensitivity));
}

function buildCurveSvg(st: StickTuning): string {
  const w = 220;
  const h = 150;
  const pad = 16;
  const plotW = w - pad * 2;
  const plotH = h - pad * 2;
  const pts: string[] = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const xVal = i / steps;
    const yVal = evalStickMagnitude(xVal, st);
    const px = pad + xVal * plotW;
    const py = pad + (1 - yVal) * plotH;
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  const dzX = (pad + st.innerDeadzone * plotW).toFixed(1);
  const capX = (pad + Math.min(1, st.outerCap) * plotW).toFixed(1);
  return `
    <svg viewBox="0 0 ${w} ${h}" class="cc-studio-curve-svg" aria-label="Stick Response Curve">
      <rect x="${pad}" y="${pad}" width="${plotW}" height="${plotH}" rx="4" fill="rgba(15,23,42,0.72)" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>
      <line x1="${pad}" y1="${pad + plotH}" x2="${pad + plotW}" y2="${pad}" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3 3" stroke-width="1"/>
      <line x1="${dzX}" y1="${pad}" x2="${dzX}" y2="${pad + plotH}" stroke="rgba(245,158,11,0.55)" stroke-dasharray="2 2" stroke-width="1"/>
      <line x1="${capX}" y1="${pad}" x2="${capX}" y2="${pad + plotH}" stroke="rgba(56,189,248,0.45)" stroke-dasharray="2 2" stroke-width="1"/>
      <polyline fill="none" stroke="#6366f1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}"/>
    </svg>
  `;
}

function buildStickScopeSvg(
  side: 'left' | 'right',
  st: StickTuning,
  rawX: number,
  rawY: number,
  shapedX: number,
  shapedY: number
): string {
  const cx = 64;
  const cy = 64;
  const radius = 50;
  const dzR = Math.max(2, st.innerDeadzone * radius);
  const capR = Math.max(dzR + 3, Math.min(1, st.outerCap) * radius);
  const rawPx = cx + rawX * radius;
  const rawPy = cy + rawY * radius;
  const shpPx = cx + shapedX * radius;
  const shpPy = cy + shapedY * radius;
  return `
    <div class="cc-studio-scope-card">
      <div class="cc-studio-scope-head">
        <span>${side === 'left' ? 'Left Stick' : 'Right Stick'}</span>
        <span class="cc-studio-mono" data-cc-studio-coords="${side}">
          (${shapedX.toFixed(2)}, ${shapedY.toFixed(2)})
        </span>
      </div>
      <svg viewBox="0 0 128 128" class="cc-studio-scope-svg" aria-label="${side} stick live scope">
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="rgba(15,23,42,0.75)" stroke="rgba(148,163,184,0.24)" stroke-width="1.2"/>
        <circle cx="${cx}" cy="${cy}" r="${capR.toFixed(1)}" fill="none" stroke="rgba(56,189,248,0.28)" stroke-dasharray="3 3" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="${dzR.toFixed(1)}" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.48)" stroke-width="1"/>
        <line x1="${cx - radius}" y1="${cy}" x2="${cx + radius}" y2="${cy}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
        <line x1="${cx}" y1="${cy - radius}" x2="${cx}" y2="${cy + radius}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
        <circle data-cc-studio-raw-dot="${side}" cx="${rawPx.toFixed(1)}" cy="${rawPy.toFixed(1)}" r="3.5" fill="rgba(148,163,184,0.65)"/>
        <circle data-cc-studio-shaped-dot="${side}" cx="${shpPx.toFixed(1)}" cy="${shpPy.toFixed(1)}" r="5" fill="${side === 'left' ? '#6366f1' : '#38bdf8'}" stroke="#ffffff" stroke-width="1.4"/>
      </svg>
    </div>
  `;
}

function renderStepperRow(opts: {
  focusKey: string;
  label: string;
  valueLabel: string;
  sub?: string;
  field: string;
  stepDown: number;
  stepUp: number;
}): string {
  return `
    <div class="cc-studio-tune-row"
         data-cc-focusable="true"
         data-cc-focus-key="${escAttr(opts.focusKey)}"
         data-cc-studio-step="${escAttr(opts.field)}"
         title="D-Pad Left/Right or −/+ adjusts value">
      <div class="cc-studio-tune-meta">
        <div class="cc-studio-tune-title">${esc(opts.label)}</div>
        ${opts.sub ? `<div class="cc-studio-tune-sub">${esc(opts.sub)}</div>` : ''}
      </div>
      <div class="cc-slider-controls">
        <button type="button" class="cc-mini-btn" data-cc-studio-field="${escAttr(opts.field)}" data-cc-studio-dir="-1" data-cc-studio-delta="${opts.stepDown}" aria-label="Decrease ${escAttr(opts.label)}">−</button>
        <span class="cc-vol-val cc-studio-mono">${esc(opts.valueLabel)}</span>
        <button type="button" class="cc-mini-btn" data-cc-studio-field="${escAttr(opts.field)}" data-cc-studio-dir="1" data-cc-studio-delta="${opts.stepUp}" aria-label="Increase ${escAttr(opts.label)}">+</button>
      </div>
    </div>
  `;
}

function renderToggleChip(focusKey: string, label: string, sub: string, active: boolean, toggleField: string): string {
  return `
    <button type="button"
            class="cc-studio-toggle-row ${active ? 'is-on' : ''}"
            data-cc-focusable="true"
            data-cc-focus-key="${escAttr(focusKey)}"
            data-cc-studio-toggle="${escAttr(toggleField)}"
            aria-pressed="${active ? 'true' : 'false'}">
      <div class="cc-studio-tune-meta">
        <div class="cc-studio-tune-title">${esc(label)}</div>
        <div class="cc-studio-tune-sub">${esc(sub)}</div>
      </div>
      <span class="cc-console-switch ${active ? 'is-on' : ''}">
        <span class="cc-console-switch-knob"></span>
      </span>
    </button>
  `;
}

function renderTriggerBlock(side: 'l2' | 'r2', trig: TriggerTuning, liveVal: number): string {
  const pct = Math.round(Math.max(0, Math.min(1, liveVal)) * 100);
  const label = side === 'l2' ? 'L2 (Left Trigger)' : 'R2 (Right Trigger)';
  return `
    <div class="cc-studio-subcard">
      <div class="cc-studio-trig-head">
        <strong>${label}</strong>
        <span class="cc-studio-mono" data-cc-studio-trig-val="${side}">${pct}%</span>
      </div>
      <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-trig="${side}" style="width:${pct}%"></div></div>
      ${renderToggleChip(
        `studio-${side}-hair`,
        'Instant Hair Trigger',
        'Fires weapon immediately on touch (zero pull delay)',
        trig.hairTrigger,
        `${side}.hairTrigger`
      )}
      ${renderStepperRow({
        focusKey: `studio-${side}-dz`,
        label: 'Rest Deadzone',
        sub: 'Prevents resting fingers from accidentally firing',
        valueLabel: `${Math.round(trig.deadzone * 100)}%`,
        field: `${side}.deadzone`,
        stepDown: -0.02,
        stepUp: 0.02
      })}
      ${renderStepperRow({
        focusKey: `studio-${side}-cap`,
        label: 'Full Pull Reach',
        sub: 'Depth needed to trigger 100% full throttle or fire',
        valueLabel: `${Math.round(trig.maxCap * 100)}%`,
        field: `${side}.maxCap`,
        stepDown: -0.05,
        stepUp: 0.05
      })}
      ${renderStepperRow({
        focusKey: `studio-${side}-sens`,
        label: 'Trigger Sensitivity',
        sub: 'Analog travel acceleration multiplier',
        valueLabel: `${trig.sensitivity.toFixed(2)}x`,
        field: `${side}.sensitivity`,
        stepDown: -0.1,
        stepUp: 0.1
      })}
    </div>
  `;
}

function renderPresetsCard(): string {
  return `
    <div class="cc-studio-presets-card">
      <div class="cc-studio-row-between">
        <div>
          <div class="cc-studio-block-label">⚡ 1-Click Game Tuning Presets</div>
          <div class="cc-studio-tune-sub">Quickly calibrate response curves, hair triggers, and vibration for your game:</div>
        </div>
      </div>
      <div class="cc-studio-presets-row">
        <button type="button"
                class="cc-studio-preset-chip"
                data-cc-focusable="true"
                data-cc-focus-key="studio-preset-balanced"
                data-cc-studio-preset="balanced">
          <span class="cc-preset-icon">🎯</span>
          <div class="cc-preset-text">
            <strong>Balanced</strong>
            <span>Default sticks &amp; smooth triggers</span>
          </div>
        </button>
        <button type="button"
                class="cc-studio-preset-chip"
                data-cc-focusable="true"
                data-cc-focus-key="studio-preset-fps"
                data-cc-studio-preset="fps">
          <span class="cc-preset-icon">⚡</span>
          <div class="cc-preset-text">
            <strong>Competitive FPS</strong>
            <span>Instant hair triggers &amp; tight aim</span>
          </div>
        </button>
        <button type="button"
                class="cc-studio-preset-chip"
                data-cc-focusable="true"
                data-cc-focus-key="studio-preset-racing"
                data-cc-studio-preset="racing">
          <span class="cc-preset-icon">🏎️</span>
          <div class="cc-preset-text">
            <strong>Racing &amp; Sim</strong>
            <span>Progressive throttle &amp; linear steer</span>
          </div>
        </button>
        <button type="button"
                class="cc-studio-preset-chip"
                data-cc-focusable="true"
                data-cc-focus-key="studio-preset-fighting"
                data-cc-studio-preset="fighting">
          <span class="cc-preset-icon">🥊</span>
          <div class="cc-preset-text">
            <strong>Fighting Pad</strong>
            <span>Snap cardinal D-pad &amp; tap triggers</span>
          </div>
        </button>
        <button type="button"
                class="cc-studio-preset-chip"
                data-cc-focusable="true"
                data-cc-focus-key="studio-preset-couch"
                data-cc-studio-preset="couch">
          <span class="cc-preset-icon">🛋️</span>
          <div class="cc-preset-text">
            <strong>Couch Mouse</strong>
            <span>Touchpad cursor &amp; air mouse gyro</span>
          </div>
        </button>
      </div>
    </div>
  `;
}

function renderCurvesSubTab(ctx: StudioRenderContext, profile: ControllerProfile): string {
  const side = ctx.stickSide;
  const st = side === 'left' ? profile.leftStick : profile.rightStick;
  const pad = ctx.nativePad;
  const rawLx = pad?.lx ?? 0;
  const rawLy = pad?.ly ?? 0;
  const rawRx = pad?.rx ?? 0;
  const rawRy = pad?.ry ?? 0;
  const shpLx = pad?.shapedLx ?? rawLx;
  const shpLy = pad?.shapedLy ?? rawLy;
  const shpRx = pad?.shapedRx ?? rawRx;
  const shpRy = pad?.shapedRy ?? rawRy;

  return `
    <div class="cc-studio-section">
      ${renderPresetsCard()}
      <div class="cc-studio-row-between">
        <div class="cc-studio-seg-group" role="group" aria-label="Target Stick">
          <button type="button"
                  class="cc-btn cc-btn-sm ${side === 'left' ? 'cc-btn-primary' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-stick-left"
                  data-cc-studio-stick="left">
            Left Stick (Movement)
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm ${side === 'right' ? 'cc-btn-primary' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-stick-right"
                  data-cc-studio-stick="right">
            Right Stick (Aim &amp; Look)
          </button>
        </div>
        <div class="cc-sys-row-actions">
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary cc-fix-drift-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-fix-drift"
                  data-cc-studio-fix-drift="true"
                  title="Increases deadzone by 3% to eliminate stick drift">
            ✨ Auto-Fix Stick Drift (+3%)
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-reset-sticks"
                  data-cc-action="studio-reset-stick"
                  title="Reset stick parameters to clean factory defaults">
            Reset Defaults
          </button>
        </div>
      </div>

      <div class="cc-studio-visual-grid">
        <div class="cc-studio-scopes-pair">
          ${buildStickScopeSvg('left', profile.leftStick, rawLx, rawLy, shpLx, shpLy)}
          ${buildStickScopeSvg('right', profile.rightStick, rawRx, rawRy, shpRx, shpRy)}
        </div>
        <div class="cc-studio-curve-card">
          <div class="cc-studio-scope-head">
            <span>Aim Response Feel (${side === 'left' ? 'Left Stick' : 'Right Stick'})</span>
            <span class="cc-studio-mono">${esc(CURVE_LABELS[st.curve])}</span>
          </div>
          ${buildCurveSvg(st)}
        </div>
      </div>

      <div class="cc-studio-curve-presets">
        ${(Object.keys(CURVE_LABELS) as StickCurveKind[])
          .map(
            (k) => `
          <button type="button"
                  class="cc-btn cc-btn-sm ${st.curve === k ? 'cc-btn-primary' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-curve-${k}"
                  data-cc-studio-curve="${k}">
            ${esc(CURVE_LABELS[k])}
          </button>
        `
          )
          .join('')}
      </div>

      <div class="cc-studio-two-col">
        ${renderStepperRow({
          focusKey: 'studio-st-inner',
          label: 'Drift Guard (Deadzone)',
          sub: 'Stops unwanted camera or character movement when hands are off stick',
          valueLabel: `${Math.round(st.innerDeadzone * 100)}%`,
          field: `stick.${side}.innerDeadzone`,
          stepDown: -0.01,
          stepUp: 0.01
        })}
        ${renderStepperRow({
          focusKey: 'studio-st-sens',
          label: 'Aim Sensitivity',
          sub: 'Overall rotation and steering speed multiplier',
          valueLabel: `${st.sensitivity.toFixed(2)}x`,
          field: `stick.${side}.sensitivity`,
          stepDown: -0.05,
          stepUp: 0.05
        })}
        ${renderStepperRow({
          focusKey: 'studio-st-outer',
          label: 'Full Tilt Reach (Outer Threshold)',
          sub: 'How far you need to push to reach 100% full run or aim speed',
          valueLabel: `${Math.round(st.outerCap * 100)}%`,
          field: `stick.${side}.outerCap`,
          stepDown: -0.02,
          stepUp: 0.02
        })}
        ${renderStepperRow({
          focusKey: 'studio-st-anti',
          label: 'Game Deadzone Bypass',
          sub: 'Makes stiff console ports respond to small stick adjustments',
          valueLabel: `${Math.round(st.antiDeadzone * 100)}%`,
          field: `stick.${side}.antiDeadzone`,
          stepDown: -0.02,
          stepUp: 0.02
        })}
        ${renderStepperRow({
          focusKey: 'studio-st-axial',
          label: 'Straight-Line Assist',
          sub: 'Keeps crosshair locked straight horizontally or vertically without wobbling',
          valueLabel: `${Math.round(st.axialSnap * 100)}%`,
          field: `stick.${side}.axialSnap`,
          stepDown: -0.02,
          stepUp: 0.02
        })}
        ${renderToggleChip(
          'studio-st-inverty',
          'Invert Look (Y-Axis)',
          'Flips vertical aim up/down for flight or classic inverted camera',
          st.invertY,
          `stick.${side}.invertY`
        )}
      </div>

      <div class="cc-studio-triggers-pair">
        ${renderTriggerBlock('l2', profile.l2, pad?.l2 ?? 0)}
        ${renderTriggerBlock('r2', profile.r2, pad?.r2 ?? 0)}
      </div>
    </div>
  `;
}

function formatRuleSummary(profile: ControllerProfile, source: string): string {
  const rule = profile.mappings.find((m) => m.source === source);
  if (!rule) return 'Native Default';
  if (rule.targetKind === 'unbound') return 'Unbound (Muted)';
  if (rule.targetKind === 'macro') {
    const mac = profile.macros.find((m) => m.id === rule.macroId || m.id === rule.targetValue);
    return mac ? `Macro: ${mac.name}` : 'Macro';
  }
  if (rule.targetKind === 'keyboard_key') return `Key: ${rule.targetValue}`;
  if (rule.targetKind === 'mouse_button') return `Mouse: ${rule.targetValue}`;
  return `Pad: ${rule.targetValue}`;
}

function renderOutputEmulationStrip(profile: ControllerProfile): string {
  const isVirtual = profile.outputMode !== 'passthrough';
  const modeCards: Array<{
    id: OutputMode;
    title: string;
    badge: string;
    badgeClass: string;
    sub: string;
  }> = [
    {
      id: 'virtual_x360',
      title: 'Xbox 360 Controller',
      badge: 'RECOMMENDED FOR PC',
      badgeClass: 'is-recommended',
      sub: '100% compatible with Xbox Game Pass, EA, Epic, Steam & older PC games.'
    },
    {
      id: 'virtual_ds4',
      title: 'DualShock 4 Controller',
      badge: 'SONY PS ICONS & MOTION',
      badgeClass: 'is-sony',
      sub: 'Shows PlayStation prompts (□ △ ◯ ✕) in games + keeps motion/gyro aim.'
    },
    {
      id: 'passthrough',
      title: 'Native Passthrough',
      badge: 'DIRECT HARDWARE',
      badgeClass: 'is-neutral',
      sub: 'Direct hardware connection with zero virtual lag. Ideal for native DualSense games.'
    }
  ];

  return `
    <div class="cc-studio-output-strip">
      <div class="cc-studio-row-between">
        <div>
          <div class="cc-studio-block-label">Output Gamepad Emulation</div>
          <div class="cc-studio-tune-sub">How PC games and storefronts recognize your controller:</div>
        </div>
      </div>
      <div class="cc-studio-output-modes">
        ${modeCards
          .map(
            (m) => `
          <button type="button"
                  class="cc-studio-mode-card ${profile.outputMode === m.id ? 'is-active' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-mode-${m.id}"
                  data-cc-studio-output-mode="${m.id}">
            <div class="cc-studio-mode-head">
              <strong>${esc(m.title)}</strong>
              <span class="cc-studio-mode-badge ${m.badgeClass}">${esc(m.badge)}</span>
            </div>
            <p class="cc-studio-mode-desc">${esc(m.sub)}</p>
          </button>
        `
          )
          .join('')}
      </div>
      ${
        isVirtual
          ? renderToggleChip(
              'studio-hide-phys',
              '🛡️ Double-Input Shield (HidHide)',
              'Hides physical controller so games don\'t detect two players moving at once',
              profile.hidePhysicalPad,
              'hidePhysicalPad'
            )
          : '<div class="cc-studio-tune-sub">Passthrough leaves physical hardware uncloaked and uses zero virtual controllers.</div>'
      }
    </div>
  `;
}

function renderMappingSubTab(ctx: StudioRenderContext, profile: ControllerProfile): string {
  const captureSource = ctx.captureSource;
  const macroList = profile.macros;
  const editMacro = macroList.find((m) => m.id === ctx.macroEditId) || macroList[0] || null;
  const pad = ctx.nativePad;
  const tpX = Math.round((pad?.touchX ?? 0.5) * 100);
  const tpY = Math.round((pad?.touchY ?? 0.5) * 100);

  const tpModeLabels: Record<TouchpadMode, string> = {
    touch_mouse: 'Touch Mouse + Scroll',
    zone_buttons: 'Left/Right Zone Buttons',
    passthrough: 'Native Passthrough'
  };
  const gyroTriggers: Record<GyroAimTrigger, string> = {
    air_mouse_only: 'Air Mouse Chord Only',
    always_on: 'Always Active',
    hold_l2: 'While Holding L2',
    hold_r1: 'While Holding R1'
  };
  const macroModes: Record<MacroTriggerMode, string> = {
    on_press: 'Run Once on Press',
    while_held: 'Repeat While Held',
    toggle: 'Toggle On/Off'
  };

  return `
    <div class="cc-studio-section">
      ${renderOutputEmulationStrip(profile)}
      ${
        captureSource
          ? `
        <div class="cc-studio-capture-banner">
          <div>
            <strong>Capturing Binding for ${esc(REMAP_SOURCES.find((s) => s.id === captureSource)?.label || captureSource)}</strong>
            <div class="cc-studio-tune-sub">Press any physical keyboard key now, click a chip below, or press Circle / Esc to cancel.</div>
          </div>
          <div class="cc-studio-capture-chips">
            ${QUICK_KEY_CHIPS.map(
              (chip, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-chip-${idx}"
                      data-cc-studio-bind-kind="${chip.kind}"
                      data-cc-studio-bind-val="${escAttr(chip.value)}">
                ${esc(chip.label)}
              </button>
            `
            ).join('')}
            ${macroList.map(
              (mac, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-chip-mac-${idx}"
                      data-cc-studio-bind-kind="macro"
                      data-cc-studio-bind-val="${escAttr(mac.id)}">
                Macro: ${esc(mac.name)}
              </button>
            `
            ).join('')}
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-danger"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-chip-unbind"
                    data-cc-studio-bind-kind="unbound"
                    data-cc-studio-bind-val="">
              Unbind
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-chip-clear"
                    data-cc-studio-clear-rule="${escAttr(captureSource)}">
              Reset Native
            </button>
          </div>
        </div>
      `
          : ''
      }

      <div class="cc-studio-subcard">
        <div class="cc-studio-row-between">
          <div>
            <strong>Button &amp; Input Remapper</strong>
            <div class="cc-studio-tune-sub">Map any button to keyboard keys, mouse clicks, gamepad inputs, or macros.</div>
          </div>
        </div>
        <div class="cc-studio-remap-grid">
          ${REMAP_SOURCES.map((src) => {
            const summary = formatRuleSummary(profile, src.id);
            const isCustom = summary !== 'Native Default';
            const isCapturing = captureSource === src.id;
            return `
              <button type="button"
                      class="cc-studio-remap-row ${isCustom ? 'is-custom' : ''} ${isCapturing ? 'is-capturing' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-map-${escAttr(src.id)}"
                      data-cc-studio-capture="${escAttr(src.id)}">
                <span class="cc-studio-remap-src">${esc(src.label)}</span>
                <span class="cc-studio-remap-dst">${isCapturing ? 'Press Key...' : esc(summary)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="cc-studio-two-col">
        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Macros (${macroList.length})</strong>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-macro-add"
                    data-cc-action="studio-macro-add">
              + New Macro
            </button>
          </div>
          ${
            macroList.length === 0
              ? '<div class="cc-empty-inline">No macros in this profile yet. Create one to automate multi-key or timed combos.</div>'
              : `
            <div class="cc-studio-macro-list">
              ${macroList
                .map(
                  (m) => `
                <div class="cc-studio-macro-item ${editMacro?.id === m.id ? 'is-active' : ''}">
                  <button type="button"
                          class="cc-studio-macro-select"
                          data-cc-focusable="true"
                          data-cc-focus-key="studio-mac-sel-${escAttr(m.id)}"
                          data-cc-studio-macro-sel="${escAttr(m.id)}">
                    <strong>${esc(m.name)}</strong>
                    <span>${esc(macroModes[m.mode])} • ${m.steps.length} steps</span>
                  </button>
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-btn-danger"
                          data-cc-focusable="true"
                          data-cc-focus-key="studio-mac-del-${escAttr(m.id)}"
                          data-cc-studio-macro-del="${escAttr(m.id)}">
                    Del
                  </button>
                </div>
              `
                )
                .join('')}
            </div>
          `
          }
          ${
            editMacro
              ? `
            <div class="cc-studio-macro-editor">
              <div class="cc-studio-row-between">
                <span class="cc-studio-tune-sub">Editing: <strong>${esc(editMacro.name)}</strong></span>
                <button type="button"
                        class="cc-btn cc-btn-sm"
                        data-cc-focusable="true"
                        data-cc-focus-key="studio-mac-mode"
                        data-cc-studio-macro-mode="${escAttr(editMacro.id)}">
                  Mode: ${esc(macroModes[editMacro.mode])}
                </button>
              </div>
              <div class="cc-studio-step-list">
                ${editMacro.steps
                  .map(
                    (st, i) => `
                  <div class="cc-studio-step-pill">
                    <span>${i + 1}. ${esc(st.action)}: <strong>${esc(st.value)}</strong> (${st.delayMs}ms)</span>
                    <button type="button"
                            class="cc-mini-btn"
                            data-cc-focusable="true"
                            data-cc-focus-key="studio-step-del-${i}"
                            data-cc-studio-step-del="${editMacro.id}:${i}">×</button>
                  </div>
                `
                  )
                  .join('')}
              </div>
              <div class="cc-studio-capture-chips">
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-key" data-cc-studio-mstep="${escAttr(editMacro.id)}:key_tap">+ Key Step (OSK)</button>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-click" data-cc-studio-mstep="${escAttr(editMacro.id)}:mouse_click">+ Left Click</button>
                <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-mstep-wait" data-cc-studio-mstep="${escAttr(editMacro.id)}:wait_ms">+ Wait 50ms</button>
              </div>
            </div>
          `
              : ''
          }
        </div>

        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Touchpad &amp; Gyro Aim</strong>
            <span class="cc-studio-mono" data-cc-studio-touch-label>${pad?.touchActive ? `${pad.touchCount} Finger (${tpX}%, ${tpY}%)` : 'Touchpad Idle'}</span>
          </div>
          <div class="cc-studio-touchpad-box">
            <svg viewBox="0 0 200 90" class="cc-studio-touchpad-svg" aria-label="Touchpad live surface">
              <rect x="2" y="2" width="196" height="86" rx="10" fill="rgba(15,23,42,0.78)" stroke="rgba(148,163,184,0.24)" stroke-width="1.2"/>
              <line x1="100" y1="6" x2="100" y2="84" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3 3" stroke-width="1"/>
              <circle data-cc-studio-touch-dot cx="${Math.round(tpX * 2)}" cy="${Math.round(tpY * 0.9)}" r="8" fill="#38bdf8" opacity="${pad?.touchActive ? '0.95' : '0.18'}"/>
            </svg>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-tp-mode"
                  data-cc-action="studio-cycle-tp-mode">
            Touchpad Mode: ${esc(tpModeLabels[profile.touchpad.mode])}
          </button>
          ${renderStepperRow({
            focusKey: 'studio-tp-sens',
            label: 'Touchpad Pointer Speed',
            valueLabel: `${profile.touchpad.sensitivity.toFixed(2)}x`,
            field: 'touchpad.sensitivity',
            stepDown: -0.1,
            stepUp: 0.1
          })}
          ${renderToggleChip('studio-tp-tap', 'Tap to Left-Click', 'Single finger tap clicks cursor', profile.touchpad.tapToClick, 'touchpad.tapToClick')}
          ${renderToggleChip('studio-tp-scroll', 'Two-Finger Scroll', 'Vertical scroll wheel on touchpad', profile.touchpad.twoFingerScroll, 'touchpad.twoFingerScroll')}
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-gyro-trig"
                  data-cc-action="studio-cycle-gyro-trigger">
            Gyro Aim Trigger: ${esc(gyroTriggers[profile.gyro.trigger])}
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-gyro-target"
                  data-cc-action="studio-toggle-gyro-target">
            Gyro Output: ${profile.gyro.outputTarget === 'mouse' ? 'Mouse Aim' : 'Right Stick Aim'}
          </button>
          ${renderStepperRow({
            focusKey: 'studio-gyro-sens',
            label: 'Gyro Aim Sensitivity',
            valueLabel: `${profile.gyro.sensitivity.toFixed(2)}x`,
            field: 'gyro.sensitivity',
            stepDown: -0.1,
            stepUp: 0.1
          })}
          ${renderToggleChip('studio-gyro-inv', 'Invert Gyro Pitch (Y)', 'Flips up/down tilt response', profile.gyro.invertY, 'gyro.invertY')}
        </div>
      </div>
    </div>
  `;
}

function renderLightbarSubTab(ctx: StudioRenderContext, profile: ControllerProfile): string {
  const lb = profile.lightbar;
  const pad = ctx.nativePad;
  const lPct = Math.round(((pad?.rumbleLeft ?? 0) / 255) * 100);
  const rPct = Math.round(((pad?.rumbleRight ?? 0) / 255) * 100);
  const previewCss = `rgb(${lb.r}, ${lb.g}, ${lb.b})`;

  return `
    <div class="cc-studio-section">
      <div class="cc-studio-two-col">
        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>RGB Lightbar &amp; Color</strong>
            <span class="cc-studio-mono">RGB(${lb.r}, ${lb.g}, ${lb.b})</span>
          </div>
          <div class="cc-studio-led-strip" style="background:${previewCss};box-shadow:0 0 18px rgba(${lb.r},${lb.g},${lb.b},0.45);"></div>
          <div class="cc-studio-swatches">
            ${LIGHTBAR_SWATCHES.map(
              (sw, idx) => `
              <button type="button"
                      class="cc-studio-swatch ${lb.r === sw.r && lb.g === sw.g && lb.b === sw.b ? 'is-active' : ''}"
                      style="background:rgb(${sw.r},${sw.g},${sw.b})"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-swatch-${idx}"
                      data-cc-studio-rgb="${sw.r},${sw.g},${sw.b}"
                      title="${escAttr(sw.name)}"
                      aria-label="${escAttr(sw.name)}"></button>
            `
            ).join('')}
          </div>
          ${renderStepperRow({ focusKey: 'studio-rgb-r', label: 'Red Channel', valueLabel: String(lb.r), field: 'lightbar.r', stepDown: -15, stepUp: 15 })}
          ${renderStepperRow({ focusKey: 'studio-rgb-g', label: 'Green Channel', valueLabel: String(lb.g), field: 'lightbar.g', stepDown: -15, stepUp: 15 })}
          ${renderStepperRow({ focusKey: 'studio-rgb-b', label: 'Blue Channel', valueLabel: String(lb.b), field: 'lightbar.b', stepDown: -15, stepUp: 15 })}
          ${renderToggleChip('studio-lb-bat', 'Low Battery Warning', 'Shifts lightbar color to amber or red when battery is below 25%', lb.batteryIndicator, 'lightbar.batteryIndicator')}
          ${renderToggleChip('studio-lb-pulse', 'Charging Pulse Glow', 'Soft breathing glow effect while charging over USB', lb.chargingPulse, 'lightbar.chargingPulse')}
          ${renderToggleChip('studio-lb-leds', 'Player Slot Indicator LEDs', 'Shows white player number lights under DualSense touchpad', lb.playerLeds, 'lightbar.playerLeds')}
        </div>

        <div class="cc-studio-subcard">
          <div class="cc-studio-row-between">
            <strong>Vibration &amp; Motor Feedback</strong>
            <button type="button"
                    class="cc-btn cc-btn-sm cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-test-rumble"
                    data-cc-action="studio-test-rumble">
              ${ctx.rumbleTestActive ? 'Pulsing Motors...' : '⚡ Feel Test Vibration (Pulse)'}
            </button>
          </div>
          <div class="cc-studio-tune-sub">
            Adjust the strength of rumble effects and in-game vibration motors.
          </div>
          ${renderStepperRow({
            focusKey: 'studio-rumble-l',
            label: 'Heavy Motor (Impacts & Explosions)',
            valueLabel: `${profile.rumbleLeftPct}%`,
            field: 'rumbleLeftPct',
            stepDown: -10,
            stepUp: 10
          })}
          ${renderStepperRow({
            focusKey: 'studio-rumble-r',
            label: 'Light Motor (Road Texture & Haptics)',
            valueLabel: `${profile.rumbleRightPct}%`,
            field: 'rumbleRightPct',
            stepDown: -10,
            stepUp: 10
          })}
          <div class="cc-studio-motor-meter">
            <div class="cc-studio-trig-head"><span>Live Heavy Motor</span><span class="cc-studio-mono" data-cc-studio-rumble-lbl="left">${lPct}%</span></div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-rumble="left" style="width:${lPct}%"></div></div>
          </div>
          <div class="cc-studio-motor-meter">
            <div class="cc-studio-trig-head"><span>Live Light Motor</span><span class="cc-studio-mono" data-cc-studio-rumble-lbl="right">${rPct}%</span></div>
            <div class="cc-vol-track"><div class="cc-vol-track-fill" data-cc-studio-rumble="right" style="width:${rPct}%"></div></div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderAutoProfilesSubTab(ctx: StudioRenderContext, store: ControllerStudioStore): string {
  const activeExe = ctx.nativePad?.autoSwitchedExe;
  const quickCandidates: Array<{ exe: string; title: string }> = [];
  const seen = new Set(store.autoRules.map((r) => r.matchExe.toLowerCase()));

  ctx.runningApps.forEach((app) => {
    if (app.exeName && !seen.has(app.exeName.toLowerCase())) {
      seen.add(app.exeName.toLowerCase());
      quickCandidates.push({ exe: app.exeName, title: app.title || app.exeName });
    }
  });
  ctx.gameLibrary.slice(0, 8).forEach((g) => {
    const uriPart = g.launchUri.split(/[/\\]/).pop() || '';
    const candidateExe = uriPart.toLowerCase().endsWith('.exe')
      ? uriPart
      : `${g.title.replace(/[^a-zA-Z0-9]+/g, '')}.exe`;
    if (candidateExe && !seen.has(candidateExe.toLowerCase())) {
      seen.add(candidateExe.toLowerCase());
      quickCandidates.push({ exe: candidateExe, title: g.title });
    }
  });

  return `
    <div class="cc-studio-section">
      <div class="cc-studio-subcard">
        <div class="cc-studio-row-between">
          <div>
            <strong>Foreground App &amp; Game Auto-Switching</strong>
            <div class="cc-studio-tune-sub">
              CouchCord monitors the active Windows foreground .exe and automatically switches output mode, HidHide cloaking, stick curves, and Lightbar. Returning to Desktop falls back to your Desktop Default profile.
            </div>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary"
                  data-cc-focusable="true"
                  data-cc-focus-key="studio-auto-add-osk"
                  data-cc-action="studio-auto-add-osk">
            + Custom .exe Rule
          </button>
        </div>
        <div class="cc-studio-active-exe" data-cc-studio-active-exe>
          ${activeExe ? `Auto-Switched Active: ${esc(activeExe)}` : 'Foreground Monitor Ready (Desktop Fallback Active)'}
        </div>
      </div>

      <div class="cc-studio-subcard">
        <strong>Configured Rules (${store.autoRules.length})</strong>
        ${
          store.autoRules.length === 0
            ? '<div class="cc-empty-inline">No game auto-switch rules yet. Bind a game below or add a custom .exe.</div>'
            : `
          <div class="cc-studio-rules-list">
            ${store.autoRules
              .map((rule) => {
                const prof = store.profiles.find((p) => p.id === rule.profileId);
                return `
                  <div class="cc-studio-rule-row">
                    <div>
                      <div class="cc-studio-tune-title">${esc(rule.title || rule.matchExe)}</div>
                      <div class="cc-studio-tune-sub cc-studio-mono">${esc(rule.matchExe)}</div>
                    </div>
                    <div class="cc-sys-row-actions">
                      <button type="button"
                              class="cc-btn cc-btn-sm"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-prof-${escAttr(rule.id)}"
                              data-cc-studio-rule-cycle="${escAttr(rule.id)}">
                        Profile: ${esc(prof?.name || 'Missing')}
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm ${rule.enabled ? 'cc-btn-active-green' : ''}"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-tog-${escAttr(rule.id)}"
                              data-cc-studio-rule-toggle="${escAttr(rule.id)}">
                        ${rule.enabled ? 'Enabled' : 'Paused'}
                      </button>
                      <button type="button"
                              class="cc-btn cc-btn-sm cc-btn-danger"
                              data-cc-focusable="true"
                              data-cc-focus-key="studio-rule-del-${escAttr(rule.id)}"
                              data-cc-studio-rule-del="${escAttr(rule.id)}">
                        Remove
                      </button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        }
      </div>

      ${
        quickCandidates.length > 0
          ? `
        <div class="cc-studio-subcard">
          <strong>Quick-Bind Detected Apps &amp; Games</strong>
          <div class="cc-studio-quick-apps">
            ${quickCandidates
              .slice(0, 8)
              .map(
                (item, idx) => `
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-qbind-${idx}"
                      data-cc-studio-quick-rule="${escAttr(item.exe)}::${escAttr(item.title)}">
                + ${esc(item.title)} (${esc(item.exe)})
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;
}

export function renderControllerStudioTab(ctx: StudioRenderContext): string {
  const store = ctx.store;
  if (!store) {
    return `
      <div class="cc-studio-loading">
        <div class="cc-panel">
          <div class="cc-panel-title">Controller Studio</div>
          <div class="cc-empty-inline">Loading controller engine, virtual driver status, and profiles...</div>
        </div>
      </div>
    `;
  }

  const profile =
    store.profiles.find((p) => p.id === store.activeProfileId) || store.profiles[0];
  const drv = ctx.driverStatus;
  const pad = ctx.nativePad;
  const isVirtual = profile.outputMode !== 'passthrough';
  const needDrivers = isVirtual && drv && (!drv.vigemInstalled || (profile.hidePhysicalPad && !drv.hidhideInstalled));

  const batLabel =
    pad && typeof pad.batteryPercent === 'number'
      ? `${pad.charging ? '⚡ ' : '🔋 '}${pad.batteryPercent}%`
      : pad?.transport || 'Waiting';

  const rightBody =
    ctx.subTab === 'curves'
      ? renderCurvesSubTab(ctx, profile)
      : ctx.subTab === 'mapping'
      ? renderMappingSubTab(ctx, profile)
      : ctx.subTab === 'lightbar'
      ? renderLightbarSubTab(ctx, profile)
      : renderAutoProfilesSubTab(ctx, store);

  return `
    <div class="cc-studio-embedded">
      <div class="cc-studio-summary-bar">
        <div class="cc-studio-summary-pad">
          <div class="cc-studio-row-between">
            <div class="cc-studio-summary-title">Active Hardware &amp; Drivers</div>
            <span class="cc-studio-status-tag ${pad?.connected ? 'is-ok' : ''}" data-cc-studio-pad-pill>
              ${pad?.connected ? `${esc(pad.kind || 'Controller')} • ${esc(batLabel)}` : 'No Native Pad'}
            </span>
          </div>
          <div class="cc-studio-tune-sub">
            ${esc(pad?.name || 'Connect DualSense, DualShock 4, or Xbox controller')}
          </div>
          <div class="cc-studio-driver-inline">
            <span>ViGEmBus (Virtual Controller): <strong class="${drv?.vigemInstalled ? 'cc-drv-ok' : 'cc-drv-warn'}">${drv?.vigemInstalled ? esc(drv.vigemVersionNote || 'Ready') : 'Not Installed'}</strong></span>
            <span aria-hidden="true">·</span>
            <span>HidHide (Double-Input Shield): <strong class="${drv?.hidhideInstalled ? 'cc-drv-ok' : 'cc-drv-warn'}">${drv?.hidhideInstalled ? (drv.hidhideActive ? `Shielding ${drv.cloakedDeviceCount} pad` : 'Ready') : 'Not Installed'}</strong></span>
          </div>
          ${
            !drv?.vigemInstalled || !drv?.hidhideInstalled
              ? `
            <button type="button"
                    class="cc-btn cc-btn-primary cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="studio-install-drivers"
                    data-cc-action="studio-install-drivers"
                    ${ctx.driverInstallBusy ? 'disabled' : ''}>
              ${ctx.driverInstallBusy ? 'Installing Virtual Drivers...' : '⚡ Install Virtual Drivers (ViGEmBus + HidHide)'}
            </button>
          `
              : ''
          }
          ${
            needDrivers
              ? '<div class="cc-studio-warn-note">Selected output mode requires ViGEmBus and HidHide to prevent double-input in games.</div>'
              : ''
          }
        </div>

        <div class="cc-studio-summary-profiles">
          <div class="cc-studio-row-between">
            <div class="cc-studio-block-label">Profiles (${store.profiles.length})</div>
            ${ctx.studioSaving ? '<span class="cc-studio-tune-sub">Saving...</span>' : ''}
          </div>
          <div class="cc-studio-profile-chips">
            ${store.profiles
              .map(
                (p) => `
              <button type="button"
                      class="cc-studio-profile-chip ${p.id === profile.id ? 'is-active' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="studio-prof-${escAttr(p.id)}"
                      data-cc-studio-select-profile="${escAttr(p.id)}">
                <strong>${esc(p.name)}</strong>
                <span>${p.outputMode === 'passthrough' ? 'Passthrough' : p.outputMode === 'virtual_x360' ? 'Xbox 360' : 'DualShock 4'}${store.desktopProfileId === p.id ? ' · Default' : ''}</span>
              </button>
            `
              )
              .join('')}
          </div>
          <div class="cc-studio-profile-actions-inline">
            <button type="button" class="cc-btn cc-btn-sm cc-btn-primary" data-cc-focusable="true" data-cc-focus-key="studio-prof-new" data-cc-action="studio-prof-new">+ New Profile</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-prof-dup" data-cc-action="studio-prof-dup">Duplicate</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-prof-desktop" data-cc-action="studio-prof-set-desktop" ${store.desktopProfileId === profile.id ? 'disabled' : ''}>Set Default</button>
            <button type="button" class="cc-btn cc-btn-sm cc-btn-danger" data-cc-focusable="true" data-cc-focus-key="studio-prof-del" data-cc-action="studio-prof-del" ${store.profiles.length <= 1 ? 'disabled' : ''}>Delete</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-open-ds4-import" data-cc-action="open-ds4-import">📁 Import DS4Windows .xml</button>
            <button type="button" class="cc-btn cc-btn-sm" data-cc-focusable="true" data-cc-focus-key="studio-open-uninstall" data-cc-action="open-uninstall-modal" title="Cleanly remove legacy DS4Windows files and virtual drivers">🧹 DS4 Cleanup</button>
          </div>
        </div>
      </div>

      <div class="cc-studio-subtabs">
        <button type="button"
                class="cc-studio-bumper-btn cc-bumper-left"
                data-cc-focusable="true"
                data-cc-focus-key="studio-bumper-l2"
                data-cc-action="studio-subtab-prev"
                title="Previous Sub-Tab (L2)">
          <span class="cc-bumper">L2</span>
        </button>
        <div class="cc-studio-subtabs-list">
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === 'curves' ? 'cc-btn-primary' : ''}" data-cc-focusable="true" data-cc-focus-key="studio-sub-curves" data-cc-studio-subtab="curves">🎯 Sticks &amp; Triggers</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === 'mapping' ? 'cc-btn-primary' : ''}" data-cc-focusable="true" data-cc-focus-key="studio-sub-mapping" data-cc-studio-subtab="mapping">🎮 Buttons, Remap &amp; Output</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === 'lightbar' ? 'cc-btn-primary' : ''}" data-cc-focusable="true" data-cc-focus-key="studio-sub-lightbar" data-cc-studio-subtab="lightbar">✨ Lightbar &amp; Vibration</button>
          <button type="button" class="cc-btn cc-btn-sm ${ctx.subTab === 'autoprofiles' ? 'cc-btn-primary' : ''}" data-cc-focusable="true" data-cc-focus-key="studio-sub-autoprofiles" data-cc-studio-subtab="autoprofiles">⚡ Auto-Profiles &amp; Rules</button>
        </div>
        <button type="button"
                class="cc-studio-bumper-btn cc-bumper-right"
                data-cc-focusable="true"
                data-cc-focus-key="studio-bumper-r2"
                data-cc-action="studio-subtab-next"
                title="Next Sub-Tab (R2)">
          <span class="cc-bumper">R2</span>
        </button>
      </div>

      <div class="cc-studio-pane">
        ${rightBody}
      </div>
    </div>
  `;
}

export function patchControllerStudioLiveDom(
  root: HTMLElement,
  pad: NativeControllerState | null
): void {
  if (!pad) return;
  const cx = 64;
  const cy = 64;
  const r = 50;

  const patchStick = (
    side: 'left' | 'right',
    rawX: number,
    rawY: number,
    shpX: number,
    shpY: number
  ) => {
    const rawDot = root.querySelector<SVGCircleElement>(`[data-cc-studio-raw-dot="${side}"]`);
    if (rawDot) {
      rawDot.setAttribute('cx', (cx + rawX * r).toFixed(1));
      rawDot.setAttribute('cy', (cy + rawY * r).toFixed(1));
    }
    const shpDot = root.querySelector<SVGCircleElement>(`[data-cc-studio-shaped-dot="${side}"]`);
    if (shpDot) {
      shpDot.setAttribute('cx', (cx + shpX * r).toFixed(1));
      shpDot.setAttribute('cy', (cy + shpY * r).toFixed(1));
    }
    const coords = root.querySelector<HTMLElement>(`[data-cc-studio-coords="${side}"]`);
    if (coords) {
      coords.textContent = `(${shpX.toFixed(2)}, ${shpY.toFixed(2)})`;
    }
  };

  patchStick('left', pad.lx, pad.ly, pad.shapedLx ?? pad.lx, pad.shapedLy ?? pad.ly);
  patchStick('right', pad.rx, pad.ry, pad.shapedRx ?? pad.rx, pad.shapedRy ?? pad.ry);

  const patchTrig = (side: 'l2' | 'r2', val: number) => {
    const pct = Math.round(Math.max(0, Math.min(1, val)) * 100);
    const bar = root.querySelector<HTMLElement>(`[data-cc-studio-trig="${side}"]`);
    if (bar) bar.style.width = `${pct}%`;
    const lbl = root.querySelector<HTMLElement>(`[data-cc-studio-trig-val="${side}"]`);
    if (lbl) lbl.textContent = `${pct}%`;
  };
  patchTrig('l2', pad.l2);
  patchTrig('r2', pad.r2);

  const touchDot = root.querySelector<SVGCircleElement>('[data-cc-studio-touch-dot]');
  const tpX = Math.round((pad.touchX ?? 0.5) * 100);
  const tpY = Math.round((pad.touchY ?? 0.5) * 100);
  if (touchDot) {
    touchDot.setAttribute('cx', String(Math.round(tpX * 2)));
    touchDot.setAttribute('cy', String(Math.round(tpY * 0.9)));
    touchDot.setAttribute('opacity', pad.touchActive ? '0.95' : '0.18');
  }
  const touchLbl = root.querySelector<HTMLElement>('[data-cc-studio-touch-label]');
  if (touchLbl) {
    touchLbl.textContent = pad.touchActive
      ? `${pad.touchCount} Finger (${tpX}%, ${tpY}%)`
      : 'Touchpad Idle';
  }

  const patchRumble = (side: 'left' | 'right', rawByte: number) => {
    const pct = Math.round((Math.max(0, Math.min(255, rawByte)) / 255) * 100);
    const bar = root.querySelector<HTMLElement>(`[data-cc-studio-rumble="${side}"]`);
    if (bar) bar.style.width = `${pct}%`;
    const lbl = root.querySelector<HTMLElement>(`[data-cc-studio-rumble-lbl="${side}"]`);
    if (lbl) lbl.textContent = `${pct}%`;
  };
  patchRumble('left', pad.rumbleLeft ?? 0);
  patchRumble('right', pad.rumbleRight ?? 0);

  const exeEl = root.querySelector<HTMLElement>('[data-cc-studio-active-exe]');
  if (exeEl) {
    exeEl.textContent = pad.autoSwitchedExe
      ? `Auto-Switched Active: ${pad.autoSwitchedExe}`
      : 'Foreground Monitor Ready (Desktop Fallback Active)';
  }

  const pillEl = root.querySelector<HTMLElement>('[data-cc-studio-pad-pill]');
  if (pillEl) {
    const batLabel =
      typeof pad.batteryPercent === 'number'
        ? `${pad.charging ? '⚡ ' : '🔋 '}${pad.batteryPercent}%`
        : pad.transport || 'Waiting';
    pillEl.textContent = pad.connected
      ? `${pad.kind || 'Controller'} • ${batLabel}`
      : 'No Native Pad';
    pillEl.classList.toggle('is-ok', pad.connected);
  }
}

export function renderDs4ImportModalHtml(args: {
  loading: boolean;
  importing: boolean;
  items: Ds4XmlScanItem[];
  selectedPaths: Set<string>;
}): string {
  return `
    <div id="couchcord-ds4-import-modal" class="cc-modal-backdrop" role="dialog" aria-label="Import DS4Windows Profiles">
      <div class="cc-modal cc-studio-modal">
        <div class="cc-modal-title">Import DS4Windows .xml Profiles</div>
        <div class="cc-modal-sub">
          Scans %APPDATA%\\DS4Windows\\Profiles &amp; Auto Profiles.xml so you can migrate deadzones, curves, lightbar colors, keybinds, and per-game rules directly into CouchCord.
        </div>
        ${
          args.loading
            ? '<div class="cc-empty-inline">Scanning DS4Windows profile folders...</div>'
            : args.items.length === 0
            ? '<div class="cc-empty-inline">No DS4Windows .xml profiles found in standard AppData or Documents folders.</div>'
            : `
          <div class="cc-studio-import-list" data-cc-scroll-key="ds4-import-list">
            ${args.items
              .map((item, idx) => {
                const checked = args.selectedPaths.has(item.filePath);
                const modeLabel =
                  item.outputMode === 'passthrough'
                    ? 'Passthrough'
                    : item.outputMode === 'virtual_x360'
                    ? 'Virtual X360'
                    : 'Virtual DS4';
                return `
                  <button type="button"
                          class="cc-studio-import-row ${checked ? 'is-selected' : ''}"
                          role="checkbox"
                          aria-checked="${checked ? 'true' : 'false'}"
                          data-cc-focusable="true"
                          data-cc-focus-key="ds4-imp-${idx}"
                          data-cc-ds4-toggle-path="${escAttr(item.filePath)}">
                    <span class="cc-update-checkbox">${checked ? '✓' : ''}</span>
                    <div class="cc-studio-import-meta">
                      <strong>${esc(item.name)}</strong>
                      <span>${esc(modeLabel)} • ${item.mappedRules} custom bindings${item.warnings.length > 0 ? ` • ${esc(item.warnings[0])}` : ''}</span>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        }
        <div class="cc-modal-actions">
          <button type="button"
                  class="cc-btn cc-btn-primary"
                  data-cc-focusable="true"
                  data-cc-focus-key="ds4-imp-confirm"
                  data-cc-action="confirm-ds4-import"
                  ${args.loading || args.importing || args.selectedPaths.size === 0 ? 'disabled' : ''}>
            ${args.importing ? 'Importing...' : `Import Selected (${args.selectedPaths.size})`}
          </button>
          <button type="button"
                  class="cc-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="ds4-imp-cancel"
                  data-cc-action="close-ds4-import">
            Cancel (○)
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderUninstallModalHtml(args: {
  loading: boolean;
  busy: boolean;
  plan: UninstallPlanSummary | null;
  removeDrivers: boolean;
}): string {
  const p = args.plan;
  return `
    <div id="couchcord-uninstall-modal" class="cc-modal-backdrop" role="dialog" aria-label="Uninstall CouchCord Completely">
      <div class="cc-modal cc-studio-modal">
        <div class="cc-modal-title">Completely Uninstall CouchCord</div>
        <div class="cc-modal-sub">
          Removes CouchCord application files, WebView caches, startup tasks, controller profiles, and releases all HidHide cloaks.
        </div>
        ${
          args.loading || !p
            ? '<div class="cc-empty-inline">Inspecting CouchCord folders, scheduled tasks, and installed drivers...</div>'
            : `
          <div class="cc-studio-uninstall-list">
            <div class="cc-studio-drv-row">
              <span>Application Removal</span>
              <span class="cc-drv-ok">${p.hasInstaller ? esc(p.installerKind) : 'Portable Binary Self-Cleanup'}</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>HidHide Controller Cloak Release</span>
              <span class="cc-drv-ok">Always Released Safely</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>Windows Startup Scheduled Task</span>
              <span>${p.autostartTaskPresent ? 'Will be removed' : 'Not configured'}</span>
            </div>
            <div class="cc-studio-drv-row">
              <span>Legacy DS4Windows Profile Sync</span>
              <span>${p.ds4ProfileSynced ? 'CouchCord.xml will be removed' : 'None'}</span>
            </div>
            <div class="cc-studio-uninstall-dirs">
              <div class="cc-studio-tune-sub">Data &amp; Cache Folders to Delete:</div>
              ${p.dataDirs.map((d) => `<div class="cc-studio-mono cc-studio-dir-item">${esc(d)}</div>`).join('')}
            </div>
          </div>

          <button type="button"
                  class="cc-update-opt-out"
                  role="checkbox"
                  aria-checked="${args.removeDrivers ? 'true' : 'false'}"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-drivers-toggle"
                  data-cc-action="toggle-uninstall-drivers">
            <span class="cc-update-checkbox">${args.removeDrivers ? '✓' : ''}</span>
            <span>Also uninstall ViGEmBus &amp; HidHide kernel drivers${!p.vigemInstalled && !p.hidhideInstalled ? ' (currently not installed)' : ''}</span>
          </button>
        `
        }
        <div class="cc-modal-actions">
          <button type="button"
                  class="cc-btn cc-btn-danger"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-confirm-exec"
                  data-cc-action="execute-complete-uninstall"
                  ${args.loading || args.busy ? 'disabled' : ''}>
            ${args.busy ? 'Uninstalling...' : 'Uninstall Everything Now (✕)'}
          </button>
          <button type="button"
                  class="cc-btn"
                  data-cc-focusable="true"
                  data-cc-focus-key="uninstall-cancel"
                  data-cc-action="close-uninstall-modal"
                  ${args.busy ? 'disabled' : ''}>
            Cancel (○)
          </button>
        </div>
      </div>
    </div>
  `;
}

import type { RadialMenuConfig, RadialSlice } from './types';

export const DEFAULT_RADIAL_SLICES: RadialSlice[] = [
  { id: 'replay', label: 'Save Clip', icon: '🎬', action: 'cap-save-replay', value: '' },
  { id: 'screenshot', label: 'Screenshot', icon: '📸', action: 'cap-screenshot', value: '' },
  { id: 'mute', label: 'Mute Mic', icon: '🎤', action: 'toggle-mute', value: '' },
  { id: 'deafen', label: 'Deafen', icon: '🎧', action: 'toggle-deafen', value: '' },
  { id: 'drawer', label: 'Quick HUD', icon: '⚡', action: 'drawer-toggle', value: '' },
  { id: 'capture', label: 'Studio', icon: '🎞️', action: 'open-capture-studio', value: '' },
  { id: 'audio-night', label: 'Night Mode', icon: '🌙', action: 'audio-profile-night', value: '' },
  { id: 'wake-tv', label: 'Wake TV', icon: '📺', action: 'wake-tv-cec', value: '' }
];

export const DEFAULT_RADIAL_MENU: RadialMenuConfig = {
  id: 'default-couch-radial',
  name: 'Couch Quick Wheel',
  trigger: 'hold_select',
  slices: DEFAULT_RADIAL_SLICES
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(raw: string): string {
  return escapeHtml(raw);
}

const RADIAL_ACTION_ALIASES: Record<string, string> = {
  discord_mute_toggle: 'toggle-mute',
  'discord-mute-toggle': 'toggle-mute',
  discord_deafen_toggle: 'toggle-deafen',
  'discord-deafen-toggle': 'toggle-deafen',
  take_screenshot: 'cap-screenshot',
  'take-screenshot': 'cap-screenshot',
  quick_clip: 'cap-save-replay',
  'quick-clip': 'cap-save-replay',
  open_quick_drawer: 'drawer-toggle',
  'open-quick-drawer': 'drawer-toggle',
  open_capture_studio: 'open-capture-studio',
  open_radial: 'radial-close',
  'open-radial': 'radial-close',
  toggle_air_mouse: 'toggle-air-mouse',
  'toggle-air-mouse': 'toggle-air-mouse',
  refocus_game: 'refocus-game',
  'refocus-game': 'refocus-game',
  cycle_audio_output: 'cycle-audio-output',
  'cycle-audio-output': 'cycle-audio-output',
  wake_tv_cec: 'wake-tv-cec',
  'wake-tv-cec': 'wake-tv-cec',
  audio_profile_night: 'audio-profile-night',
  'audio-profile-night': 'audio-profile-night',
  alt_enter: 'alt-enter',
  'alt-enter': 'alt-enter',
  toggle_hud: 'toggle-hud',
  'toggle-hud': 'toggle-hud'
};

export function normalizeRadialAction(raw: string): string {
  const key = (raw || '').trim();
  if (RADIAL_ACTION_ALIASES[key]) return RADIAL_ACTION_ALIASES[key];
  const hyphened = key.replace(/_/g, '-');
  return RADIAL_ACTION_ALIASES[hyphened] || hyphened;
}

function buildWedgePath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
): string {
  const x0 = cx + Math.cos(startAngle) * rOuter;
  const y0 = cy + Math.sin(startAngle) * rOuter;
  const x1 = cx + Math.cos(endAngle) * rOuter;
  const y1 = cy + Math.sin(endAngle) * rOuter;
  const x2 = cx + Math.cos(endAngle) * rInner;
  const y2 = cy + Math.sin(endAngle) * rInner;
  const x3 = cx + Math.cos(startAngle) * rInner;
  const y3 = cy + Math.sin(startAngle) * rInner;
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${x0.toFixed(2)} ${y0.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `L ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    'Z'
  ].join(' ');
}

export function renderRadialOverlayHtml(
  slices: RadialSlice[] = DEFAULT_RADIAL_SLICES,
  activeIndex = 0
): string {
  const safeSlices = slices.length > 0 ? slices : DEFAULT_RADIAL_SLICES;
  const count = Math.max(1, safeSlices.length);
  const cx = 240;
  const cy = 240;
  const rOrbit = 190;
  const rInner = 126;
  const rOuter = 224;
  const step = (Math.PI * 2) / count;
  const gap = Math.min(0.07, step * 0.16);
  const activeSlice = safeSlices[activeIndex] || safeSlices[0];

  const wedges = safeSlices
    .map((slice, i) => {
      const start = -Math.PI / 2 + i * step + gap / 2;
      const end = -Math.PI / 2 + (i + 1) * step - gap / 2;
      const isActive = i === activeIndex;
      return `<path class="cc-radial-wedge ${isActive ? 'is-active' : ''}"
                    d="${buildWedgePath(cx, cy, rInner, rOuter, start, end)}"
                    data-cc-radial-index="${i}"></path>`;
    })
    .join('');

  const buttons = safeSlices
    .map((slice, i) => {
      const aMid = -Math.PI / 2 + i * step;
      const lx = cx + Math.cos(aMid) * rOrbit;
      const ly = cy + Math.sin(aMid) * rOrbit;
      const isActive = i === activeIndex;
      return `
        <button type="button"
                class="cc-radial-wedge-btn ${isActive ? 'is-active' : ''}"
                style="left: ${((lx / 480) * 100).toFixed(2)}%; top: ${((ly / 480) * 100).toFixed(2)}%;"
                data-cc-focusable="true"
                data-cc-focus-key="radial-${i}"
                data-cc-radial-action="${escapeAttr(slice.action)}"
                data-cc-radial-value="${escapeAttr(slice.value || '')}"
                data-cc-radial-index="${i}"
                title="${escapeAttr(slice.label)} (${escapeAttr(slice.action)})">
          <span class="cc-radial-btn-icon">${escapeHtml(slice.icon || '⚡')}</span>
          <span class="cc-radial-btn-label">${escapeHtml(slice.label)}</span>
        </button>
      `;
    })
    .join('');

  return `
    <div id="couchcord-radial-backdrop" class="cc-modal-backdrop cc-radial-backdrop" data-cc-action="radial-close">
      <div class="cc-radial-shell" data-cc-stop-prop="true" role="dialog" aria-label="Radial Action Wheel">
        <div class="cc-radial-head">
          <div class="cc-radial-title">Quick Action Wheel</div>
          <div class="cc-radial-sub">Left Stick / D-pad rotates • ✕ runs highlighted action • ○ closes • PS + ✕ toggles wheel</div>
        </div>
        <div class="cc-radial-ring">
          <svg class="cc-radial-ring-svg" viewBox="0 0 480 480" aria-hidden="true">
            <circle class="cc-radial-ring-outer" cx="${cx}" cy="${cy}" r="${rOuter + 4}"></circle>
            <circle class="cc-radial-ring-inner" cx="${cx}" cy="${cy}" r="${rInner - 4}"></circle>
            ${wedges}
          </svg>
          <div class="cc-radial-hub" aria-live="polite">
            <div class="cc-radial-hub-icon">${escapeHtml(activeSlice?.icon || '⚡')}</div>
            <div class="cc-radial-hub-title">${escapeHtml(activeSlice?.label || 'Ready')}</div>
            <div class="cc-radial-hub-sub" data-cc-radial-index-label>${activeIndex + 1} / ${count} • Press ✕ to run</div>
          </div>
          ${buttons}
        </div>
        <div class="cc-radial-actions">
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-primary"
                  data-cc-focusable="true"
                  data-cc-focus-key="radial-run-btn"
                  data-cc-radial-action="${escapeAttr(activeSlice?.action || '')}"
                  data-cc-radial-value="${escapeAttr(activeSlice?.value || '')}">
            ✕ Run: ${escapeHtml(activeSlice?.label || 'Ready')}
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="radial-close-btn"
                  data-cc-action="radial-close">
            Close (○)
          </button>
        </div>
      </div>
    </div>
  `;
}

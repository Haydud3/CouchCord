import { renderPowerPlanPills } from './capture_ui';
import type {
  NotificationEntry,
  PowerPlan,
  ReplayStatus,
  RunningAppInfo
} from './types';

export interface MediaHubTile {
  id: string;
  label: string;
  url: string;
  accent: string;
}

export const MEDIA_HUB_TILES: MediaHubTile[] = [
  { id: 'youtube-tv', label: 'YouTube TV', url: 'https://tv.youtube.com', accent: '#ef4444' },
  { id: 'twitch', label: 'Twitch', url: 'https://www.twitch.tv', accent: '#9146ff' },
  { id: 'plex', label: 'Plex', url: 'https://app.plex.tv', accent: '#e5a00d' },
  { id: 'moonlight', label: 'Moonlight', url: 'moonlight://', accent: '#38bdf8' },
  { id: 'parsec', label: 'Parsec', url: 'parsec://', accent: '#f97316' }
];

export interface QuickDrawerRenderState {
  open: boolean;
  selfMuted: boolean;
  selfDeafened: boolean;
  powerPlan: PowerPlan;
  replay: ReplayStatus;
  runningApps: RunningAppInfo[];
  suspendedPids: number[];
  notifications: NotificationEntry[];
  busyPid: number | null;
  controllerLabel?: string;
  advancedOpen?: boolean;
  controlCenterEnabled?: boolean;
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

function formatNotifTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function renderQuickDrawerHtml(state: QuickDrawerRenderState): string {
  if (!state.open) return '';

  const replay = state.replay;
  const advancedOpen = Boolean(state.advancedOpen);
  const controlCenterEnabled = Boolean(state.controlCenterEnabled);
  const showMoreTools = !controlCenterEnabled;
  const suspendedSet = new Set(state.suspendedPids);
  const apps = state.runningApps.slice(0, 6);

  const clipDurations = [15, 30, 60, 120].filter(
    (sec) => sec <= Math.max(replay.bufferSeconds || 120, 30)
  );
  const clipButtons = (clipDurations.length > 0 ? clipDurations : [30, 60])
    .map((sec) => {
      const ready = replay.running && replay.bufferedSeconds >= sec;
      const label = sec >= 60 ? `${sec / 60} min` : `${sec}s`;
      return `
        <button type="button"
                class="cc-btn cc-btn-sm ${ready ? 'cc-btn-primary' : ''}"
                data-cc-focusable="true"
                data-cc-focus-key="drawer-clip-${sec}"
                data-cc-action="cap-save-replay"
                data-cc-seconds="${sec}"
                title="${ready ? `Save the last ${sec} seconds` : replay.running ? `Buffering ${replay.bufferedSeconds}/${sec}s` : 'Turn the replay buffer on first'}"
                ${!ready ? 'disabled' : ''}>
          Save ${label}
        </button>`;
    })
    .join('');

  const resumeHtml =
    apps.length === 0
      ? `<div class="cc-drawer-empty">No running games or apps detected.</div>`
      : apps
          .map((app) => {
            const isSuspended = suspendedSet.has(app.pid);
            const isBusy = state.busyPid === app.pid;
            return `
              <div class="cc-drawer-app-row ${isSuspended ? 'is-suspended' : ''}">
                <div class="cc-drawer-app-info">
                  <div class="cc-drawer-app-title" title="${escapeAttr(app.title || app.exeName)}">
                    ${escapeHtml(app.title || app.exeName)}
                  </div>
                  <div class="cc-drawer-app-sub">
                    ${escapeHtml(app.exeName)} • PID ${app.pid}${isSuspended ? ' • Frozen' : ''}
                  </div>
                </div>
                <button type="button"
                        class="cc-btn cc-btn-sm ${isSuspended ? 'cc-btn-primary' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="drawer-app-${app.pid}"
                        data-cc-action="${isSuspended ? 'drawer-resume-pid' : 'drawer-freeze-pid'}"
                        data-cc-pid="${app.pid}"
                        ${isBusy ? 'disabled' : ''}>
                  ${isBusy ? '…' : isSuspended ? 'Resume' : 'Freeze'}
                </button>
              </div>
            `;
          })
          .join('');

  const notifHtml =
    state.notifications.length === 0
      ? `<div class="cc-drawer-empty">No recent notifications.</div>`
      : state.notifications
          .slice(0, 8)
          .map(
            (n) => `
            <div class="cc-drawer-notif is-${n.tone}">
              <div class="cc-drawer-notif-head">
                <span class="cc-drawer-notif-title">${escapeHtml(n.title)}</span>
                <span class="cc-drawer-notif-time">${escapeHtml(formatNotifTime(n.timestamp))}</span>
              </div>
              ${n.subtitle ? `<div class="cc-drawer-notif-sub">${escapeHtml(n.subtitle)}</div>` : ''}
            </div>`
          )
          .join('');

  const mediaHtml = MEDIA_HUB_TILES.map(
    (tile) => `
      <button type="button"
              class="cc-drawer-media-tile"
              style="--tile-accent: ${escapeAttr(tile.accent)}"
              data-cc-focusable="true"
              data-cc-focus-key="drawer-media-${escapeAttr(tile.id)}"
              data-cc-action="drawer-launch-media"
              data-cc-media-url="${escapeAttr(tile.url)}"
              data-cc-media-label="${escapeAttr(tile.label)}">
        <span class="cc-drawer-media-dot"></span>
        <span>${escapeHtml(tile.label)}</span>
      </button>`
  ).join('');

  return `
    <div id="couchcord-drawer-backdrop" class="cc-drawer-backdrop">
      <aside class="cc-drawer" role="dialog" aria-label="Quick Actions">
        <div class="cc-drawer-header">
          <div class="cc-drawer-title-group">
            <div class="cc-drawer-title">Quick Actions</div>
            <div class="cc-drawer-sub">${
              replay.running
                ? `Replay ready · last ${replay.bufferedSeconds}s`
                : 'Replay buffer is off'
            }${state.controllerLabel ? ` · ${escapeHtml(state.controllerLabel)}` : ''}</div>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="drawer-close"
                  data-cc-action="drawer-close">
            Close (○)
          </button>
        </div>

        <div class="cc-drawer-body">
          <section class="cc-drawer-section cc-drawer-card">
            <div class="cc-drawer-section-head">
              <span class="cc-drawer-section-label">Clips &amp; screenshots</span>
              <button type="button"
                      class="cc-btn cc-btn-sm ${replay.running ? 'cc-btn-danger' : 'cc-btn-primary'}"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-buffer-toggle"
                      data-cc-action="cap-buffer-toggle">
                ${replay.running ? 'Turn Off' : 'Turn On Buffer'}
              </button>
            </div>
            <div class="cc-drawer-quick-grid">
              ${clipButtons}
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-screenshot"
                      data-cc-action="cap-screenshot">
                Take Screenshot
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-open-studio"
                      data-cc-action="open-capture-studio">
                Open Clips &amp; Screenshots
              </button>
            </div>
            ${
              replay.running
                ? ''
                : `<div class="cc-drawer-empty" style="margin-top:8px;">Turn on the replay buffer to save the last few minutes of gameplay.</div>`
            }
          </section>

          <section class="cc-drawer-section cc-drawer-card">
            <div class="cc-drawer-section-label">Voice</div>
            <div class="cc-drawer-quick-grid">
              <button type="button"
                      class="cc-btn cc-btn-sm ${state.selfMuted ? 'cc-btn-danger' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-mute"
                      data-cc-action="toggle-mute">
                ${state.selfMuted ? 'Unmute Mic' : 'Mute Mic'}
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm ${state.selfDeafened ? 'cc-btn-danger' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-deafen"
                      data-cc-action="toggle-deafen">
                ${state.selfDeafened ? 'Undeafen' : 'Deafen'}
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="drawer-night-audio"
                      data-cc-action="drawer-night-audio">
                Quiet Headset
              </button>
            </div>
          </section>

          ${controlCenterEnabled
            ? `
          <section class="cc-drawer-section cc-drawer-card">
            <div class="cc-drawer-section-label">Power-user controls</div>
            <button type="button"
                    class="cc-btn cc-btn-primary"
                    data-cc-focusable="true"
                    data-cc-focus-key="drawer-open-control"
                    data-cc-action="open-control-center">
              ⚙ Open Control Center
            </button>
            <div class="cc-drawer-empty" style="margin-top:8px;">Wi-Fi, Bluetooth, TV, sound mix, power and recovery.</div>
          </section>
          `
            : ''}

          ${showMoreTools
            ? `<button type="button"
                  class="cc-advanced-toggle cc-drawer-more-toggle"
                  data-cc-focusable="true"
                  data-cc-focus-key="drawer-toggle-advanced"
                  data-cc-action="drawer-toggle-advanced">
            <span class="cc-advanced-toggle-copy">
              <strong>${advancedOpen ? 'Hide more tools' : 'More tools'}</strong>
              <span>${advancedOpen ? 'Showing power, quick resume, media and notifications.' : 'Power plan, quick resume, media hub and notifications.'}</span>
            </span>
            <span class="cc-advanced-toggle-chevron">${advancedOpen ? '▲' : '▼'}</span>
          </button>`
            : ''}

          ${
            advancedOpen && showMoreTools
              ? `
          <section class="cc-drawer-section">
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="drawer-open-radial"
                    data-cc-action="drawer-open-radial">
              Radial Wheel
            </button>
          </section>

          <section class="cc-drawer-section cc-drawer-card">
            <div class="cc-drawer-section-label">Power Plan</div>
            ${renderPowerPlanPills(state.powerPlan, 'drawer-power')}
          </section>

          <section class="cc-drawer-section">
            <div class="cc-drawer-section-label">Quick Resume</div>
            <div class="cc-drawer-app-list">
              ${resumeHtml}
            </div>
          </section>

          <section class="cc-drawer-section">
            <div class="cc-drawer-section-label">Media &amp; Streaming Hub</div>
            <div class="cc-drawer-media-grid">
              ${mediaHtml}
            </div>
          </section>

          <section class="cc-drawer-section">
            <div class="cc-drawer-section-head">
              <span class="cc-drawer-section-label">Notifications (${state.notifications.length})</span>
              ${
                state.notifications.length > 0
                  ? `<button type="button"
                             class="cc-btn cc-btn-sm"
                             data-cc-focusable="true"
                             data-cc-focus-key="drawer-clear-notifs"
                             data-cc-action="drawer-clear-notifs">
                       Clear
                     </button>`
                  : ''
              }
            </div>
            <div class="cc-drawer-notif-list">
              ${notifHtml}
            </div>
          </section>
          `
              : ''
          }
        </div>
      </aside>
    </div>
  `;
}

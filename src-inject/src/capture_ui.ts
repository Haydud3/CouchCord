import type { CaptureItem, CaptureSettings, PowerPlan, ReplayStatus } from './types';

export interface CaptureStudioRenderState {
  captures: CaptureItem[];
  loading: boolean;
  replay: ReplayStatus;
  captureSettings: CaptureSettings;
  powerPlan: PowerPlan;
  busyAction: string | null;
  trimTargetPath: string | null;
  previewTargetPath: string | null;
  previewUrl: string | null;
  trimStartSec: number;
  trimEndSec: number;
  statusMessage: string;
  showAdvancedSettings: boolean;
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

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatTime(createdAtMs: number): string {
  try {
    const d = new Date(createdAtMs);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function renderPowerPlanPills(
  activePlan: PowerPlan,
  focusPrefix: string
): string {
  const plans: Array<{ id: PowerPlan; label: string; title: string }> = [
    { id: 'silent', label: 'Silent', title: 'Low-noise, power-saving plan' },
    { id: 'balanced', label: 'Balanced', title: 'Adaptive gaming and desktop balance' },
    { id: 'turbo', label: 'Turbo', title: 'Maximum performance and clock speeds' }
  ];
  return `
    <div class="cc-power-pills" role="group" aria-label="Power Plan">
      ${plans
        .map(
          (p) => `
        <button type="button"
                class="cc-power-pill ${activePlan === p.id ? 'is-active' : ''} is-${p.id}"
                data-cc-focusable="true"
                data-cc-focus-key="${escapeAttr(`${focusPrefix}-${p.id}`)}"
                data-cc-action="set-power-plan"
                data-cc-plan="${p.id}"
                title="${escapeAttr(p.title)}">
          ${escapeHtml(p.label)}
        </button>`
        )
        .join('')}
    </div>
  `;
}

export function renderCreateStudioModalHtml(state: CaptureStudioRenderState): string {
  const {
    captures,
    loading,
    replay,
    captureSettings,
    busyAction,
    trimTargetPath,
    previewTargetPath,
    previewUrl,
    trimStartSec,
    trimEndSec,
    statusMessage,
    showAdvancedSettings
  } = state;

  const bufferBadge = replay.running
    ? `<span class="cc-cap-badge is-live"><span class="cc-cap-live-dot"></span>REC • ${replay.bufferedSeconds}/${replay.bufferSeconds}s</span>`
    : `<span class="cc-cap-badge">Replay off</span>`;

  const audioSummary = captureSettings.softwareFallback
    ? 'Video Only (CPU)'
    : captureSettings.gameAudio && captureSettings.microphone
    ? 'Game Audio + Mic'
    : captureSettings.gameAudio
    ? 'Game Audio'
    : captureSettings.microphone
    ? 'Mic Only'
    : 'Muted';

  const bufferedPercent =
    replay.bufferSeconds > 0
      ? Math.min(100, Math.round((replay.bufferedSeconds / replay.bufferSeconds) * 100))
      : 0;

  const galleryHtml = loading
    ? `<div class="cc-cap-empty">Loading captures…</div>`
    : captures.length === 0
    ? `<div class="cc-cap-empty">No captures yet. Start the replay buffer or take a screenshot above.</div>`
    : captures
        .map((item) => {
          const isClip = item.kind === 'clip';
          const isTrimming = trimTargetPath === item.path;
          const isPreviewing = previewTargetPath === item.path && Boolean(previewUrl);
          const metaParts: string[] = [formatBytes(item.sizeBytes)];
          if (typeof item.durationSec === 'number' && item.durationSec > 0) {
            metaParts.push(`${Math.round(item.durationSec)}s`);
          }
          metaParts.push(formatTime(item.createdAtMs));

          return `
            <div class="cc-cap-item" data-cc-cap-path="${escapeAttr(item.path)}">
              <div class="cc-cap-item-main">
                <div class="cc-cap-kind-badge ${isClip ? 'is-clip' : 'is-shot'}">
                  ${isClip ? 'CLIP' : 'SHOT'}
                </div>
                <div class="cc-cap-item-info">
                  <div class="cc-cap-item-name" title="${escapeAttr(item.path)}">${escapeHtml(item.fileName)}</div>
                  <div class="cc-cap-item-meta">${escapeHtml(metaParts.join(' • '))}</div>
                </div>
                <div class="cc-cap-item-actions">
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-btn-primary"
                          data-cc-focusable="true"
                          data-cc-focus-key="cap-preview-${escapeAttr(item.fileName)}"
                          data-cc-action="cap-open-player"
                          data-cc-path="${escapeAttr(item.path)}">
                    ${isClip ? '▶ Play / Edit' : '🔍 View'}
                  </button>
                  ${
                    isClip
                      ? `<button type="button"
                          class="cc-btn cc-btn-sm ${isTrimming ? 'cc-btn-primary' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="cap-trim-${escapeAttr(item.fileName)}"
                          data-cc-action="cap-trim-toggle"
                          data-cc-path="${escapeAttr(item.path)}">
                    ✂ ${isTrimming ? 'Editing Trim' : 'Trim'}
                  </button>`
                      : ''
                  }
                  <button type="button"
                          class="cc-btn cc-btn-sm"
                          data-cc-focusable="true"
                          data-cc-focus-key="cap-attach-${escapeAttr(item.fileName)}"
                          data-cc-action="cap-attach"
                          data-cc-path="${escapeAttr(item.path)}"
                          ${busyAction === 'attach' ? 'disabled' : ''}>
                    📎 Attach
                  </button>
                  <button type="button"
                          class="cc-btn cc-btn-sm cc-btn-danger"
                          data-cc-focusable="true"
                          data-cc-focus-key="cap-del-${escapeAttr(item.fileName)}"
                          data-cc-action="cap-delete"
                          data-cc-path="${escapeAttr(item.path)}"
                          ${busyAction === 'delete' ? 'disabled' : ''}>
                    Delete
                  </button>
                </div>
              </div>
              ${
                isPreviewing && previewUrl
                  ? `<div class="cc-cap-preview">
                       <video class="cc-cap-preview-video"
                              controls
                              autoplay
                              preload="metadata"
                              playsinline
                              src="${escapeAttr(previewUrl)}">
                         Your browser could not load this video.
                       </video>
                     </div>`
                  : ''
              }
              ${
                isClip && isTrimming
                  ? `<div class="cc-cap-trim-row">
                       <div class="cc-cap-trim-field">
                         <span>Start (s)</span>
                         <div class="cc-cap-trim-stepper">
                           <button type="button"
                                   class="cc-mini-btn"
                                   data-cc-focusable="true"
                                   data-cc-focus-key="cap-trim-start-minus"
                                   data-cc-action="cap-trim-adjust"
                                   data-cc-trim-field="start"
                                   data-cc-delta="-1"
                                   aria-label="Start earlier by 1 second">−</button>
                           <input type="number"
                                  class="cc-cap-input"
                                  min="0"
                                  step="1"
                                  value="${Math.max(0, Math.round(trimStartSec))}"
                                  data-cc-cap-trim-start="true" />
                           <button type="button"
                                   class="cc-mini-btn"
                                   data-cc-focusable="true"
                                   data-cc-focus-key="cap-trim-start-plus"
                                   data-cc-action="cap-trim-adjust"
                                   data-cc-trim-field="start"
                                   data-cc-delta="1"
                                   aria-label="Start later by 1 second">+</button>
                         </div>
                       </div>
                       <div class="cc-cap-trim-field">
                         <span>End (s)</span>
                         <div class="cc-cap-trim-stepper">
                           <button type="button"
                                   class="cc-mini-btn"
                                   data-cc-focusable="true"
                                   data-cc-focus-key="cap-trim-end-minus"
                                   data-cc-action="cap-trim-adjust"
                                   data-cc-trim-field="end"
                                   data-cc-delta="-1"
                                   aria-label="End earlier by 1 second">−</button>
                           <input type="number"
                                  class="cc-cap-input"
                                  min="1"
                                  step="1"
                                  value="${Math.max(1, Math.round(trimEndSec))}"
                                  data-cc-cap-trim-end="true" />
                           <button type="button"
                                   class="cc-mini-btn"
                                   data-cc-focusable="true"
                                   data-cc-focus-key="cap-trim-end-plus"
                                   data-cc-action="cap-trim-adjust"
                                   data-cc-trim-field="end"
                                   data-cc-delta="1"
                                   aria-label="End later by 1 second">+</button>
                         </div>
                       </div>
                       <button type="button"
                               class="cc-btn cc-btn-sm cc-btn-primary"
                               data-cc-focusable="true"
                               data-cc-focus-key="cap-trim-apply"
                               data-cc-action="cap-trim-apply"
                               data-cc-path="${escapeAttr(item.path)}"
                               ${busyAction === 'trim' ? 'disabled' : ''}>
                         ${busyAction === 'trim' ? 'Trimming…' : 'Save Trim'}
                       </button>
                       <button type="button"
                               class="cc-btn cc-btn-sm"
                               data-cc-focusable="true"
                               data-cc-focus-key="cap-trim-cancel"
                               data-cc-action="cap-trim-cancel">
                         Cancel
                       </button>
                     </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

  return `
    <div id="couchcord-capture-modal" class="cc-modal-backdrop">
      <div class="cc-modal cc-cap-modal" role="dialog" aria-label="Create Studio">
        <div class="cc-cap-header">
          <div class="cc-cap-title-wrap">
            <h2 class="cc-modal-title">Clips &amp; Screenshots</h2>
            ${bufferBadge}
            <span class="cc-cap-badge">${escapeHtml(audioSummary)}</span>
          </div>
          <div class="cc-cap-head-actions">
            <span class="cc-cap-shortcut-hint">Share = quick clip</span>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-toggle-advanced"
                    data-cc-action="cap-toggle-advanced">
              ${showAdvancedSettings ? 'Hide advanced' : 'Advanced settings'}
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-close"
                    data-cc-action="close-capture-studio">
              Close (○)
            </button>
          </div>
        </div>

        <section class="cc-cap-command-center" aria-label="Replay controls">
          <div class="cc-cap-command-card cc-cap-live-panel">
            <div class="cc-cap-card-heading">
              <div>
                <span class="cc-cap-kicker">REPLAY BUFFER</span>
                <h3>${replay.bufferSeconds < 60 ? `${replay.bufferSeconds}s` : `${Math.floor(replay.bufferSeconds / 60)} min`} of recent gameplay</h3>
              </div>
              <span class="cc-cap-status-dot ${replay.running ? 'is-on' : ''}" aria-hidden="true"></span>
            </div>

            <div class="cc-cap-progress" role="progressbar"
                 aria-label="Replay buffer ready"
                 aria-valuemin="0"
                 aria-valuemax="${replay.bufferSeconds}"
                 aria-valuenow="${replay.bufferedSeconds}">
              <span style="width:${bufferedPercent}%"></span>
            </div>
            <div class="cc-cap-progress-labels">
              <span>${replay.running ? `${replay.bufferedSeconds}s ready` : 'Replay buffer is off'}</span>
              <span>${captureSettings.fps} FPS</span>
            </div>

            <div class="cc-cap-primary-row">
              <button type="button"
                      class="cc-btn cc-cap-main-action ${replay.running ? 'is-stop' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-buffer-toggle"
                      data-cc-action="cap-buffer-toggle"
                      ${busyAction === 'buffer' ? 'disabled' : ''}>
                <span class="cc-cap-action-symbol" aria-hidden="true">${busyAction === 'buffer' ? '…' : replay.running ? '■' : '●'}</span>
                <span>${busyAction === 'buffer' ? 'Working…' : replay.running ? 'Turn Off Buffer' : 'Turn On Buffer'}</span>
              </button>
              <button type="button"
                      class="cc-btn cc-cap-secondary-action"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-screenshot"
                      data-cc-action="cap-screenshot"
                      ${busyAction === 'screenshot' ? 'disabled' : ''}>
                ${busyAction === 'screenshot' ? 'Capturing…' : '📸 Screenshot'}
              </button>
              <button type="button"
                      class="cc-btn cc-cap-secondary-action"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-quick-clip"
                      data-cc-action="cap-save-replay"
                      data-cc-seconds="30"
                      ${busyAction === 'replay' || !replay.nativeAvailable || !(replay.running && replay.bufferedSeconds >= 30) ? 'disabled' : ''}>
                🎬 30s Clip
              </button>
            </div>
            <div class="cc-cap-live-note">${escapeHtml(replay.message || 'Turn the buffer on to keep the last few minutes ready to save.')}</div>
          </div>

          <div class="cc-cap-command-card cc-cap-save-panel">
            <span class="cc-cap-kicker">SAVE A CLIP</span>
            <h3>Save the last…</h3>
            <p>Clips include video${captureSettings.gameAudio || captureSettings.microphone ? ' and audio' : ''}.</p>
            <div class="cc-cap-duration-grid">
              ${[30, 60, 120, 300, 600]
                .map((sec) => {
                  const ready = replay.running && replay.bufferedSeconds >= sec;
                  return `
                  <button type="button"
                          class="cc-btn cc-cap-duration ${ready ? 'is-ready' : ''}"
                          data-cc-focusable="true"
                          data-cc-focus-key="cap-save-${sec}"
                          data-cc-action="cap-save-replay"
                          data-cc-seconds="${sec}"
                          title="${ready ? `Save last ${sec} seconds` : `Waiting for ${sec}s of footage (${replay.bufferedSeconds}s ready)`}"
                          ${busyAction === 'replay' || !replay.nativeAvailable || !ready ? 'disabled' : ''}>
                    <strong>${sec >= 60 ? `${sec / 60}m` : `${sec}s`}</strong>
                    <span>${ready ? 'Save Clip' : replay.running ? `${replay.bufferedSeconds}/${sec}s` : 'Off'}</span>
                  </button>`;
                })
                .join('')}
            </div>
          </div>
        </section>

        ${
          showAdvancedSettings
            ? `
        <section class="cc-cap-settings-wrap" aria-label="Advanced capture settings">
          <div class="cc-cap-bar-group">
            <span class="cc-cap-group-label">Record audio</span>
            <button type="button"
                    class="cc-btn cc-btn-sm ${captureSettings.gameAudio ? 'is-selected' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-toggle-game-audio"
                    data-cc-action="cap-toggle-game-audio"
                    aria-pressed="${captureSettings.gameAudio ? 'true' : 'false'}">
              🔊 Game Audio: ${captureSettings.gameAudio ? 'ON' : 'OFF'}
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm ${captureSettings.microphone ? 'is-selected' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-toggle-mic"
                    data-cc-action="cap-toggle-mic"
                    aria-pressed="${captureSettings.microphone ? 'true' : 'false'}">
              🎤 Mic: ${captureSettings.microphone ? 'ON' : 'OFF'}
            </button>
            <button type="button"
                    class="cc-btn cc-btn-sm ${captureSettings.autoStart ? 'is-selected' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-toggle-autostart"
                    data-cc-action="cap-toggle-autostart"
                    aria-pressed="${captureSettings.autoStart ? 'true' : 'false'}"
                    title="Automatically start the replay buffer when CouchCord launches (including on Windows boot)">
              ⚡ Auto-Start: ${captureSettings.autoStart ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="cc-cap-bar-group">
            <span class="cc-cap-group-label">Replay length</span>
            ${[30, 60, 120, 300, 600]
              .map(
                (sec) => `
              <button type="button"
                      class="cc-btn cc-btn-sm ${captureSettings.bufferSeconds === sec ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-buf-${sec}"
                      data-cc-action="cap-set-buffer"
                      data-cc-value="${sec}">
                ${sec >= 60 ? `${sec / 60}m` : `${sec}s`}
              </button>`
              )
              .join('')}
          </div>

          <div class="cc-cap-bar-group">
            <span class="cc-cap-group-label">Smoothness &amp; size</span>
            ${[30, 60]
              .map(
                (fps) => `
              <button type="button"
                      class="cc-btn cc-btn-sm ${captureSettings.fps === fps ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-fps-${fps}"
                      data-cc-action="cap-set-fps"
                      data-cc-value="${fps}">
                ${fps} FPS
              </button>`
              )
              .join('')}
            ${(['low_ram', 'balanced', 'high'] as const)
              .map(
                (q) => `
              <button type="button"
                      class="cc-btn cc-btn-sm ${captureSettings.quality === q ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-qual-${q}"
                      data-cc-action="cap-set-quality"
                      data-cc-value="${q}">
                ${q === 'low_ram' ? 'Low RAM' : q === 'balanced' ? 'Balanced' : 'High'}
              </button>`
              )
              .join('')}
          </div>

          <div class="cc-cap-bar-group">
            <span class="cc-cap-group-label">Storage &amp; encoding</span>
            <button type="button"
                    class="cc-btn cc-btn-sm ${captureSettings.softwareFallback ? 'is-selected' : ''}"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-software-fallback"
                    data-cc-action="cap-toggle-software-fallback"
                    aria-pressed="${captureSettings.softwareFallback ? 'true' : 'false'}">
              ${captureSettings.softwareFallback ? 'OpenH264 (CPU)' : 'Hardware H.264'}
            </button>
            ${[
              { h: 24, label: 'Keep 24h' },
              { h: 168, label: 'Keep 7d' },
              { h: 0, label: 'Keep ∞' }
            ]
              .map(
                (opt) => `
              <button type="button"
                      class="cc-btn cc-btn-sm ${captureSettings.autoDeleteHours === opt.h ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-del-hrs-${opt.h}"
                      data-cc-action="cap-set-autodelete"
                      data-cc-value="${opt.h}">
                ${opt.label}
              </button>`
              )
              .join('')}
            ${[
              { mb: 2048, label: '2GB Cap' },
              { mb: 5120, label: '5GB Cap' },
              { mb: 0, label: 'No Cap' }
            ]
              .map(
                (opt) => `
              <button type="button"
                      class="cc-btn cc-btn-sm ${captureSettings.maxStorageMb === opt.mb ? 'is-selected' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="cap-max-mb-${opt.mb}"
                      data-cc-action="cap-set-maxstorage"
                      data-cc-value="${opt.mb}">
                ${opt.label}
              </button>`
              )
              .join('')}
          </div>
        </section>
        `
            : ''
        }

        ${statusMessage ? `<div class="cc-cap-status">${escapeHtml(statusMessage)}</div>` : ''}

        <section class="cc-cap-gallery-wrap" aria-label="Saved clips and screenshots">
          <div class="cc-cap-gallery-head">
            <span class="cc-cap-section-title">Saved clips &amp; screenshots (${captures.length})</span>
            <button type="button"
                    class="cc-btn cc-btn-sm"
                    data-cc-focusable="true"
                    data-cc-focus-key="cap-refresh"
                    data-cc-action="cap-refresh">
              Refresh
            </button>
          </div>
          <div class="cc-cap-gallery">
            ${galleryHtml}
          </div>
        </section>
      </div>
    </div>
  `;
}

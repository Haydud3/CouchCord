import type { CaptureItem } from './types';

export interface MediaPlayerRenderState {
  item: CaptureItem;
  streamUrl: string | null;
  loading: boolean;
  error: string;
  playing: boolean;
  muted: boolean;
  currentSec: number;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  busyAction: string | null;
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

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function renderMediaPlayerModalHtml(state: MediaPlayerRenderState): string {
  const {
    item,
    streamUrl,
    loading,
    error,
    playing,
    muted,
    currentSec,
    durationSec,
    trimStartSec,
    trimEndSec,
    busyAction
  } = state;

  const isClip = item.kind === 'clip';
  const totalDur = Math.max(1, durationSec || item.durationSec || 60);
  const playheadPct = Math.min(100, Math.max(0, (currentSec / totalDur) * 100));
  const trimStartPct = Math.min(100, Math.max(0, (trimStartSec / totalDur) * 100));
  const trimEndPct = Math.min(100, Math.max(trimStartPct, (trimEndSec / totalDur) * 100));

  const stageHtml = loading
    ? `<div class="cc-mp-placeholder">Loading media stream…</div>`
    : error
    ? `<div class="cc-mp-placeholder is-error">${escapeHtml(error)}</div>`
    : !streamUrl
    ? `<div class="cc-mp-placeholder">Preview stream unavailable for this file.</div>`
    : isClip
    ? `<video id="cc-player-video"
              class="cc-mp-video"
              autoplay
              playsinline
              ${muted ? 'muted' : ''}
              src="${escapeAttr(streamUrl)}">
         Your WebView could not play this MP4 clip.
       </video>`
    : `<img class="cc-mp-image" src="${escapeAttr(streamUrl)}" alt="${escapeAttr(item.fileName)}" />`;

  return `
    <div id="couchcord-media-player-modal" class="cc-modal-backdrop">
      <div class="cc-modal cc-mp-modal" role="dialog" aria-label="Media Player and Clip Editor">
        <div class="cc-mp-header">
          <div class="cc-mp-title-wrap">
            <span class="cc-cap-kind-badge ${isClip ? 'is-clip' : 'is-shot'}">${isClip ? 'CLIP' : 'SHOT'}</span>
            <h2 class="cc-modal-title cc-mp-filename" title="${escapeAttr(item.path)}">${escapeHtml(item.fileName)}</h2>
            <span class="cc-cap-badge">${formatBytes(item.sizeBytes)}</span>
          </div>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="mp-close"
                  data-cc-action="mp-close">
            Close (○)
          </button>
        </div>

        <div class="cc-mp-stage">
          ${stageHtml}
        </div>

        ${
          isClip
            ? `
          <div class="cc-mp-timeline-wrap">
            <div class="cc-mp-time-row">
              <span class="cc-mp-time-cur">${formatSec(currentSec)}</span>
              <span class="cc-mp-trim-readout">Trim Selection: ${formatSec(trimStartSec)} → ${formatSec(trimEndSec)} (${Math.max(1, Math.round(trimEndSec - trimStartSec))}s)</span>
              <span class="cc-mp-time-dur">${formatSec(totalDur)}</span>
            </div>
            <div class="cc-mp-timeline">
              <div class="cc-mp-trim-range" style="left:${trimStartPct.toFixed(2)}%; width:${Math.max(1, trimEndPct - trimStartPct).toFixed(2)}%;"></div>
              <div class="cc-mp-playhead" style="left:${playheadPct.toFixed(2)}%;"></div>
            </div>
          </div>

          <div class="cc-mp-controls">
            <div class="cc-mp-transport">
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-seek-back"
                      data-cc-action="mp-seek-back">
                ◀ -5s (L1)
              </button>
              <button type="button"
                      class="cc-btn cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-play-toggle"
                      data-cc-action="mp-play-toggle">
                ${playing ? '⏸ Pause' : '▶ Play'}
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-seek-fwd"
                      data-cc-action="mp-seek-fwd">
                +5s ▶ (R1)
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm ${muted ? 'cc-btn-danger' : ''}"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-mute-toggle"
                      data-cc-action="mp-mute-toggle">
                ${muted ? '🔇 Muted' : '🔊 Audio'}
              </button>
            </div>

            <div class="cc-mp-trim-bar">
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-set-in"
                      data-cc-action="mp-set-in">
                Set In (L2)
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-in-minus"
                      data-cc-action="mp-in-delta"
                      data-cc-delta="-1">
                In -1s
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-in-plus"
                      data-cc-action="mp-in-delta"
                      data-cc-delta="1">
                In +1s
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-out-minus"
                      data-cc-action="mp-out-delta"
                      data-cc-delta="-1">
                Out -1s
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-out-plus"
                      data-cc-action="mp-out-delta"
                      data-cc-delta="1">
                Out +1s
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-set-out"
                      data-cc-action="mp-set-out">
                Set Out (R2)
              </button>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-btn-primary"
                      data-cc-focusable="true"
                      data-cc-focus-key="mp-save-trim"
                      data-cc-action="mp-save-trim"
                      ${busyAction === 'trim' ? 'disabled' : ''}>
                ${busyAction === 'trim' ? 'Saving Trim…' : '✂ Save Trim'}
              </button>
            </div>
          </div>
          `
            : ''
        }

        <div class="cc-mp-footer">
          <span>${isClip ? 'L1/R1 Seek ±5s • L2/R2 Set In/Out • ○ Back to Studio' : '○ Back to Studio'}</span>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-danger"
                  data-cc-focusable="true"
                  data-cc-focus-key="mp-delete"
                  data-cc-action="mp-delete"
                  ${busyAction === 'delete' ? 'disabled' : ''}>
            🗑 Delete ${isClip ? 'Clip' : 'Screenshot'}
          </button>
        </div>
      </div>
    </div>
  `;
}

import type { SpotifyCollectionItem, SpotifyDeviceItem, SpotifySnapshot, SpotifyTrackItem } from './types';

export type SpotifyFilter = 'all' | 'playlist' | 'album' | 'station' | 'artist';

export interface MusicConsoleState {
  spotify: SpotifySnapshot;
  view: string;
  filter: SpotifyFilter;
  recentSearches: string[];
  activeDeviceName: string;
  collectionOpen?: boolean;
  collectionTitle?: string;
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

function artImage(url: string | null, alt: string, eager = false): string {
  if (!url) return '';
  return `<img src="${escapeAttr(url)}" alt="${escapeAttr(alt)}" decoding="async" draggable="false"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} />`;
}

function renderCollectionCard(col: SpotifyCollectionItem, idx: number): string {
  return `
    <button type="button"
            class="cc-sp-card-tile ${col.isActive ? 'is-active' : ''}"
            data-cc-focusable="true"
            data-cc-focus-key="sp-col-${idx}"
            data-cc-sp-collection="${escapeAttr(col.href)}">
      <div class="cc-sp-tile-art">
        <span class="cc-sp-tile-fallback">♪</span>
        ${artImage(col.coverUrl, col.title)}
        <span class="cc-sp-tile-play" aria-hidden="true">▶</span>
      </div>
      <div class="cc-sp-tile-title">${escapeHtml(col.title)}</div>
      <div class="cc-sp-tile-sub">${escapeHtml(col.subtitle)}</div>
    </button>
  `;
}

function renderTrackRow(tr: SpotifyTrackItem, idx: number): string {
  return `
    <button type="button"
            class="cc-sp-track-row ${tr.isPlaying ? 'is-active' : ''}"
            data-cc-focusable="true"
            data-cc-focus-key="sp-tr-${idx}"
            data-cc-sp-track="${idx}">
      <span class="cc-sp-tr-num">${
        tr.isPlaying
          ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span>'
          : idx + 1
      }</span>
      <div class="cc-sp-row-thumb">
        <span class="cc-sp-tile-fallback">♪</span>
        ${artImage(tr.coverUrl, tr.album || tr.title)}
      </div>
      <div class="cc-sys-meta cc-text-left">
        <div class="cc-sys-title">${escapeHtml(tr.title)}</div>
        <div class="cc-sys-sub">${escapeHtml(tr.artist || tr.album || 'Spotify')}</div>
      </div>
      <span class="cc-sp-tr-dur">${escapeHtml(tr.duration || (tr.isPlaying ? 'Now' : ''))}</span>
    </button>
  `;
}

function renderSearchBox(state: MusicConsoleState): string {
  const sp = state.spotify;
  return `
    <div class="cc-sp-search-box">
      <button type="button"
              class="cc-chat-composer cc-sp-search-trigger"
              data-cc-focusable="true"
              data-cc-focus-key="sp-search-bar"
              data-cc-action="sp-search-osk">
        <span class="cc-sp-search-icon" aria-hidden="true">⌕</span>
        <span class="cc-chat-composer-placeholder">${sp.searchQuery ? escapeHtml(sp.searchQuery) : 'Search songs, albums, artists or playlists'}</span>
        <span class="cc-join-pill cc-sp-kbd-pill">✕ Type</span>
      </button>
      ${
        state.recentSearches.length > 0
          ? `<div class="cc-sp-filter-row cc-sp-recent-row">
              ${state.recentSearches
                .map(
                  (q, idx) => `
                <button type="button"
                        class="cc-channel-pill cc-sp-chip"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-rec-${idx}"
                        data-cc-sp-recent="${escapeAttr(q)}">
                  🕒 ${escapeHtml(q)}
                </button>
              `
                )
                .join('')}
            </div>`
          : ''
      }
    </div>
  `;
}

function renderNowPlaying(sp: SpotifySnapshot, devices: SpotifyDeviceItem[], activeDeviceName: string): string {
  const vol = Math.max(0, Math.min(100, sp.volume ?? 100));
  const prog = Math.max(0, Math.min(100, sp.progressPct ?? 0));
  const repeatLabel =
    sp.repeatMode === 'track' ? 'Repeat 1' : sp.repeatMode === 'context' ? 'Repeat All' : 'Repeat Off';
  const albumLine =
    sp.albumName &&
    sp.albumName.trim().toLowerCase() !== (sp.artistName || '').trim().toLowerCase() &&
    sp.albumName.trim().toLowerCase() !== (sp.trackTitle || '').trim().toLowerCase()
      ? `<div class="cc-sp-track-album">${escapeHtml(sp.albumName)}</div>`
      : '';
  return `
    <section class="cc-card cc-sp-deck cc-sp-now-card" data-cc-scroll-key="sp-deck">
      <div class="cc-sp-now-head">
        <div class="cc-sp-status-pill">
          <span class="cc-sp-brand-dot" aria-hidden="true">●</span>
          ${
            sp.isPlaying
              ? '<span class="cc-sp-eq" aria-hidden="true"><i></i><i></i><i></i></span><span>Now Playing</span>'
              : '<span>Spotify Console</span>'
          }
        </div>
        <div class="cc-sp-now-head-actions">
          <button type="button"
                  class="cc-btn cc-btn-sm ${sp.activeView === 'lyrics' ? 'cc-btn-active-green' : ''}"
                  data-cc-focusable="true"
                  data-cc-focus-key="sp-view-lyrics"
                  data-cc-sp-view="lyrics">
            Lyrics
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="sp-open-classic"
                  data-cc-action="sp-open-classic">
            Classic
          </button>
          <button type="button"
                  class="cc-btn cc-btn-sm cc-btn-danger"
                  data-cc-focusable="true"
                  data-cc-focus-key="sp-unload"
                  data-cc-action="sp-unload">
            Unload
          </button>
        </div>
      </div>

      <div class="cc-sp-tv-stage cc-sp-now-stage">
        <div class="cc-sp-cover cc-sp-now-art ${sp.isPlaying ? 'is-playing' : ''}">
          <span class="cc-sp-tile-fallback">♪</span>
          ${artImage(sp.coverUrl, sp.albumName || sp.trackTitle || 'Album art', true)}
        </div>
        <div class="cc-sp-tv-meta-row cc-sp-now-meta-row">
          <div class="cc-sp-track-meta">
            <div class="cc-sp-track-title">${escapeHtml(sp.trackTitle || 'Nothing playing')}</div>
            <div class="cc-sp-track-artist">${escapeHtml(sp.artistName || 'Choose something from the right')}</div>
            ${albumLine}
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

      <div class="cc-sp-progress-wrap"
           data-cc-focusable="true"
           data-cc-focus-key="sp-seek-row"
           data-cc-spotify-seek="true"
           title="D-Pad Left / Right to seek">
        <div class="cc-telemetry-bar cc-sp-seek-bar"><div class="cc-telemetry-fill cc-sp-fill" style="width:${prog}%"></div></div>
        <div class="cc-sp-time-row">
          <span class="cc-sp-elapsed">${escapeHtml(sp.elapsedText || '0:00')}</span>
          <span class="cc-sp-seek-hint">◀ / ▶ Seek</span>
          <span class="cc-sp-duration">${escapeHtml(sp.durationText || '0:00')}</span>
        </div>
      </div>

      <div class="cc-sp-transport">
        <button type="button"
                class="cc-btn cc-sp-icon-btn ${sp.shuffle ? 'is-on' : ''}"
                data-cc-focusable="true"
                data-cc-focus-key="sp-shuffle"
                data-cc-sp-cmd="shuffle"
                title="Shuffle">
          🔀
        </button>
        <button type="button"
                class="cc-btn cc-sp-icon-btn"
                data-cc-focusable="true"
                data-cc-focus-key="sp-prev"
                data-cc-sp-cmd="prev"
                title="Previous Track">
          ⏮
        </button>
        <button type="button"
                class="cc-btn cc-sp-play-btn"
                data-cc-focusable="true"
                data-cc-focus-key="sp-play"
                data-cc-sp-cmd="toggle-play"
                title="${sp.isPlaying ? 'Pause' : 'Play'}">
          ${sp.isPlaying ? '⏸' : '▶'}
        </button>
        <button type="button"
                class="cc-btn cc-sp-icon-btn"
                data-cc-focusable="true"
                data-cc-focus-key="sp-next"
                data-cc-sp-cmd="next"
                title="Next Track">
          ⏭
        </button>
        <button type="button"
                class="cc-btn cc-sp-icon-btn ${sp.repeatMode !== 'off' ? 'is-on' : ''}"
                data-cc-focusable="true"
                data-cc-focus-key="sp-repeat"
                data-cc-sp-cmd="repeat"
                title="${repeatLabel}">
          ${sp.repeatMode === 'track' ? '🔂' : '🔁'}
        </button>
      </div>

      <div class="cc-setting-row cc-sp-vol-row"
           data-cc-focusable="true"
           data-cc-focus-key="sp-vol-row"
           data-cc-spotify-vol="true">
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

      <div class="cc-sp-device-box">
        <div class="cc-sp-device-head">
          <span class="cc-sp-vol-label">📺 Playing On</span>
          <span class="cc-sp-device-current">${escapeHtml(activeDeviceName)}</span>
          <button type="button"
                  class="cc-btn cc-btn-sm"
                  data-cc-focusable="true"
                  data-cc-focus-key="sp-devices-refresh"
                  data-cc-sp-device-refresh="true">
            ↻ Refresh
          </button>
        </div>
        <div class="cc-sp-device-list">
          ${
            devices.length > 0
              ? devices
                  .map(
                    (d, idx) => `
                <button type="button"
                        class="cc-btn cc-btn-sm ${d.active ? 'cc-btn-primary is-active' : ''}"
                        data-cc-focusable="true"
                        data-cc-focus-key="sp-device-${idx}"
                        data-cc-sp-device="${escapeAttr(d.name)}">
                  ${d.active ? '✓ ' : ''}${escapeHtml(d.name)}
                </button>
              `
                  )
                  .join('')
              : '<div class="cc-empty-inline">No playback devices — press Refresh, then choose a device.</div>'
          }
        </div>
      </div>
    </section>
  `;
}

export function renderMusicConsoleHtml(state: MusicConsoleState): string {
  const sp = state.spotify;
  const view = state.view || 'home';
  const devices = sp.devices || [];
  const lyricsLines = sp.lyricsLines || [];
  const filteredCollections =
    state.filter === 'all' ? sp.collections : sp.collections.filter((c) => c.kind === state.filter);
  const viewLabels: Record<string, string> = {
    home: 'Home',
    playlists: 'Your Library',
    liked: 'Liked Songs',
    queue: 'Up Next',
    search: 'Search',
    lyrics: 'Lyrics'
  };
  const collectionOpen = Boolean(state.collectionOpen);
  const collectionTitle = state.collectionTitle || sp.activeCollectionTitle || 'Collection';
  const viewLabel = collectionOpen ? collectionTitle : viewLabels[view] || 'Browse';
  const showCollections =
    !collectionOpen && (view === 'home' || view === 'playlists' || view === 'search') && sp.collections.length > 0;
  const showSearchBox = !collectionOpen && view === 'search';
  const trackHeading = collectionOpen
    ? `Tracks (${sp.tracks.length})`
    : view === 'queue'
    ? `Up Next (${sp.tracks.length})`
    : view === 'liked'
    ? `Liked Songs (${sp.tracks.length})`
    : view === 'search'
    ? `Songs (${sp.tracks.length})`
    : sp.activeCollectionTitle
    ? sp.activeCollectionTitle
    : `Tracks (${sp.tracks.length})`;

  const searchHtml = showSearchBox ? renderSearchBox(state) : '';
  const collectionsHtml = showCollections
    ? `
      <section class="cc-sp-browse-section">
        <div class="cc-sp-section-head">
          <div>
            <div class="cc-sp-section-eyebrow">${view === 'home' ? 'PICK UP WHERE YOU LEFT OFF' : view === 'search' ? 'BROWSE RESULTS' : 'YOUR LIBRARY'}</div>
            <div class="cc-sp-section-heading">${view === 'home' ? 'Jump Back In' : view === 'search' ? 'Albums & Playlists' : 'Your Library'}</div>
          </div>
          <div class="cc-sp-filter-row">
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
                      class="cc-channel-pill cc-sp-chip ${state.filter === fKey ? 'is-active' : ''}"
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
        <div class="cc-sp-card-grid cc-sp-collection-grid">
          ${
            filteredCollections.length > 0
              ? filteredCollections.map((col, idx) => renderCollectionCard(col, idx)).join('')
              : '<div class="cc-empty-inline cc-sp-span-all">No items match this filter. Select All or press L2 / R2 to switch views.</div>'
          }
        </div>
      </section>
    `
    : '';

  const tracksHtml =
    sp.tracks.length > 0
      ? `
      <section class="cc-sp-browse-section ${collectionOpen ? 'is-collection' : ''}">
        <div class="cc-sp-section-head ${collectionOpen ? 'is-collection' : ''}">
          <div>
            ${collectionOpen ? '<div class="cc-sp-section-eyebrow">ALBUM / PLAYLIST</div>' : ''}
            <div class="cc-sp-section-heading">${escapeHtml(trackHeading)}</div>
          </div>
          <div class="cc-sp-collection-actions">
            ${
              collectionOpen
                ? `<button type="button"
                          class="cc-btn cc-btn-sm cc-sp-collection-back"
                          data-cc-focusable="true"
                          data-cc-focus-key="sp-collection-back"
                          data-cc-sp-view="playlists"
                          data-cc-sp-collection-back="true">
                    ← Library
                  </button>`
                : ''
            }
            ${
              view !== 'queue'
                ? `<button type="button"
                          class="cc-btn cc-btn-sm cc-sp-green-pill cc-sp-play-context-btn"
                          data-cc-focusable="true"
                          data-cc-focus-key="sp-play-context"
                          data-cc-sp-cmd="play-context">▶ Play All</button>`
                : ''
            }
          </div>
        </div>
        <div class="cc-sys-list cc-sp-track-table cc-sp-tracks">
          ${sp.tracks.map((tr, idx) => renderTrackRow(tr, idx)).join('')}
        </div>
      </section>
    `
      : '';

  const lyricsHtml =
    view === 'lyrics'
      ? `
      <section class="cc-sp-browse-section cc-sp-lyrics-section">
        <div class="cc-sp-section-head">
          <div>
            <div class="cc-sp-section-eyebrow">LIVE LYRICS</div>
            <div class="cc-sp-section-heading">${sp.trackTitle ? escapeHtml(sp.trackTitle) : 'Lyrics'}</div>
          </div>
        </div>
        <div class="cc-sys-list cc-sp-lyrics">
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
              : '<div class="cc-empty-inline">No lyrics for this track yet. Start a song or try another track.</div>'
          }
        </div>
      </section>
    `
      : '';

  const emptyHtml =
    view !== 'lyrics' && !showCollections && sp.tracks.length === 0
      ? collectionOpen
        ? `<div class="cc-empty-inline cc-sp-console-empty">No tracks loaded for ${escapeHtml(collectionTitle)} yet. Press ↻ Sync or go back to Library.</div>`
        : '<div class="cc-empty-inline cc-sp-console-empty">Use L2 / R2 to switch between Home, Library, Liked Songs, Up Next and Search — or press ↻ Sync.</div>'
      : '';

  const bodyHtml =
    view === 'lyrics'
      ? lyricsHtml
      : `${searchHtml}${collectionsHtml}${tracksHtml}${emptyHtml}`;

  return `
    <div class="cc-music-grid cc-sp-tv-shell cc-sp-console">
      <div class="cc-music-left">
        ${renderNowPlaying(sp, devices, state.activeDeviceName)}
      </div>
      <div class="cc-music-right">
        <section class="cc-card cc-sp-browser cc-sp-browse-card">
          <div class="cc-sp-browse-head">
            <div class="cc-sp-browse-title">
              <span class="cc-sp-browse-kicker">SPOTIFY CONSOLE</span>
              <strong>${escapeHtml(viewLabel)}</strong>
            </div>
            <div class="cc-sp-browse-tools">
              <span class="cc-sp-bump-hint"><kbd>L2</kbd><kbd>R2</kbd> Switch View</span>
              <button type="button"
                      class="cc-btn cc-btn-sm cc-sp-sync-btn"
                      data-cc-focusable="true"
                      data-cc-focus-key="sp-sync"
                      data-cc-sp-cmd="sync"
                      title="Refresh Spotify View">
                ↻ Sync
              </button>
            </div>
          </div>
          <div class="cc-sp-view-bar">
            <div class="cc-sp-view-pills">
              <button type="button" class="cc-btn cc-btn-sm ${view === 'home' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-home" data-cc-sp-view="home">Home</button>
              <button type="button" class="cc-btn cc-btn-sm ${view === 'playlists' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-playlists" data-cc-sp-view="playlists">Library</button>
              <button type="button" class="cc-btn cc-btn-sm ${view === 'liked' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-liked" data-cc-sp-view="liked">♥ Liked</button>
              <button type="button" class="cc-btn cc-btn-sm ${view === 'queue' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-view-queue" data-cc-sp-view="queue">Up Next</button>
              <button type="button" class="cc-btn cc-btn-sm ${view === 'search' ? 'cc-btn-active-green' : ''}" data-cc-focusable="true" data-cc-focus-key="sp-search-osk" data-cc-action="sp-search-osk">Search</button>
            </div>
          </div>
          <div class="cc-sp-browser-body" data-cc-scroll-key="sp-content">
            ${bodyHtml}
          </div>
        </section>
      </div>
    </div>
  `;
}

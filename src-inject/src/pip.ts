import type { DomBridgeSnapshot, PipTelemetryPayload, PipTelemetryPreset } from './types';

const MIC_OFF_SVG =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';

const DEAF_SVG =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>';

export class CompactVoicePip {
  private root: HTMLDivElement;
  private listEl: HTMLDivElement;
  private perfEl: HTMLDivElement;
  private lastStructSig = '';
  private rowEls = new Map<string, HTMLDivElement>();
  private perfOverlayEnabled = false;
  private perfPreset: PipTelemetryPreset = 'full';
  private lastPerf: PipTelemetryPayload | null = null;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'couchcord-pip';
    this.root.className = 'cc-pip hidden';
    this.listEl = document.createElement('div');
    this.listEl.className = 'cc-pip-list';
    this.perfEl = document.createElement('div');
    this.perfEl.className = 'cc-pip-perf hidden';
    this.root.appendChild(this.listEl);
    this.root.appendChild(this.perfEl);
    document.body.appendChild(this.root);
  }

  setPerfOverlayEnabled(enabled: boolean): void {
    this.perfOverlayEnabled = Boolean(enabled);
    this.syncPerfFooter();
  }

  setPerfPreset(preset: PipTelemetryPreset): void {
    this.perfPreset = preset === 'minimal' ? 'minimal' : 'full';
    this.syncPerfFooter();
  }

  getPerfPreset(): PipTelemetryPreset {
    return this.perfPreset;
  }

  setTelemetry(perf: PipTelemetryPayload | null): void {
    this.lastPerf = perf;
    this.syncPerfFooter();
  }

  private syncPerfFooter(): void {
    if (!this.perfOverlayEnabled || !this.lastPerf || this.root.classList.contains('hidden')) {
      this.perfEl.classList.add('hidden');
      return;
    }
    const perf = this.lastPerf;
    const parts: string[] = [];
    if (this.perfPreset === 'minimal') {
      parts.push(`CPU ${Math.round(perf.cpuPercent)}%`);
      if (typeof perf.gpuPercent === 'number') {
        parts.push(`GPU ${Math.round(perf.gpuPercent)}%`);
      }
      parts.push(`RAM ${Math.round(perf.ramPercent)}%`);
    } else {
      parts.push(`CPU ${Math.round(perf.cpuPercent)}%`);
      if (typeof perf.gpuPercent === 'number') {
        const tempSuffix = typeof perf.gpuTempC === 'number' ? ` ${Math.round(perf.gpuTempC)}°C` : '';
        parts.push(`GPU ${Math.round(perf.gpuPercent)}%${tempSuffix}`);
      } else if (typeof perf.gpuTempC === 'number') {
        parts.push(`GPU ${Math.round(perf.gpuTempC)}°C`);
      }
      parts.push(`RAM ${Math.round(perf.ramPercent)}%`);
      if (typeof perf.batteryPercent === 'number') {
        parts.push(`🔋${Math.round(perf.batteryPercent)}%`);
      }
    }
    this.perfEl.textContent = parts.join(' • ');
    this.perfEl.classList.remove('hidden');
  }

  render(visible: boolean, snap: DomBridgeSnapshot): void {
    if (!visible || !snap.inVoice) {
      if (!this.root.classList.contains('hidden')) {
        this.root.classList.add('hidden');
      }
      this.perfEl.classList.add('hidden');
      if (this.lastStructSig !== '') {
        this.lastStructSig = '';
        this.rowEls.clear();
        this.listEl.innerHTML = '';
      }
      return;
    }

    if (this.root.classList.contains('hidden')) {
      this.root.classList.remove('hidden');
    }

    const stable = [...snap.participants]
      .sort((a, b) => a.id.localeCompare(b.id))
      .slice(0, 5)
      .map((member) => {
        const avatarUrl =
          member.avatarUrl || (member.isSelf ? snap.selfAvatarUrl || null : null);
        const isSpeaking = member.isSelf
          ? !snap.selfMuted && Boolean(snap.selfSpeaking)
          : Boolean(member.isSpeaking);
        return { ...member, avatarUrl, isSpeaking };
      });

    const structSig = stable
      .map(
        (m) =>
          `${m.id}|${m.name}|${m.avatarUrl || ''}|${m.deafened ? 1 : 0}|${
            m.muted || m.localMuted ? 1 : 0
          }`
      )
      .join(';;');

    if (structSig !== this.lastStructSig) {
      this.lastStructSig = structSig;
      this.rowEls.clear();
      this.listEl.innerHTML = stable
        .map((member) => {
          const avatarHtml = member.avatarUrl
            ? `<img src="${escapeAttr(member.avatarUrl)}" alt="" class="cc-pip-avatar-img" />`
            : `<span>${escapeHtml(member.initials)}</span>`;

          return `
            <div class="cc-pip-row ${member.isSpeaking ? 'is-speaking' : 'is-silent'}" data-cc-pip-id="${escapeAttr(member.id)}">
              <div class="cc-pip-avatar-wrap">
                <div class="cc-pip-avatar" style="background:${escapeAttr(member.color)}">
                  ${avatarHtml}
                </div>
              </div>
              <span class="cc-pip-name">${escapeHtml(member.name)}</span>
              ${
                member.deafened
                  ? `<span class="cc-pip-status-icon">${DEAF_SVG}</span>`
                  : member.muted || member.localMuted
                  ? `<span class="cc-pip-status-icon">${MIC_OFF_SVG}</span>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

      this.listEl.querySelectorAll<HTMLDivElement>('[data-cc-pip-id]').forEach((el) => {
        const id = el.getAttribute('data-cc-pip-id');
        if (id) this.rowEls.set(id, el);
      });
    }

    // Update speaking classes and flex order in-place without tearing down <img> elements
    for (const member of stable) {
      const row = this.rowEls.get(member.id);
      if (!row) continue;
      const speaking = Boolean(member.isSpeaking);
      row.classList.toggle('is-speaking', speaking);
      row.classList.toggle('is-silent', !speaking);
      row.style.order = speaking ? '0' : '1';
    }
    this.syncPerfFooter();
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

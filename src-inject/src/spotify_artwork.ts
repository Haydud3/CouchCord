export function upgradeSpotifyArtworkUrl(raw: string): string {
  const url = raw.trim().startsWith('//') ? `https:${raw.trim()}` : raw.trim();
  if (!url || url.startsWith('data:') || !url.includes('i.scdn.co/image/')) return url;
  const match = url.match(/^((?:https?:)?\/\/i\.scdn\.co\/image\/[0-9a-f]{8})([0-9a-f]{8})([0-9a-f]{20,})(\?.*)?$/i);
  if (!match) return url;
  return `${match[1]}0000b273${match[3]}${match[4] || ''}`;
}

export function spotifyArtworkScore(url: string): number {
  const match = url.match(/i\.scdn\.co\/image\/[0-9a-f]{8}([0-9a-f]{8})/i);
  if (!match) return 300;
  const size = match[1].toLowerCase();
  if (size === '0000b273' || size === '000082c1' || size === '0000e5eb') return 640;
  if (size === '00001e02') return 300;
  if (size === '00004851') return 64;
  return 300;
}

function bestSrcsetCandidate(srcset: string): { url: string; score: number } | null {
  let best: { url: string; score: number } | null = null;
  for (const part of srcset.split(',')) {
    const chunks = part.trim().split(/\s+/);
    const candidate = chunks[0] || '';
    if (!candidate || candidate.startsWith('data:')) continue;
    const descriptor = (chunks[1] || '').toLowerCase();
    const numeric = parseFloat(descriptor) || 0;
    const score = descriptor.endsWith('x') ? numeric * 300 : descriptor.endsWith('w') ? numeric : 0;
    if (!best || score > best.score) best = { url: candidate, score };
  }
  return best;
}

export function chooseSpotifyArtworkUrl(directRaw: string, srcset: string): string | null {
  const direct = directRaw.trim();
  const candidates: Array<{ url: string; score: number }> = [];
  if (direct && !direct.startsWith('data:image/gif')) {
    candidates.push({ url: direct, score: spotifyArtworkScore(direct) });
  }
  const bestSrcset = bestSrcsetCandidate(srcset);
  if (bestSrcset) {
    candidates.push({
      url: bestSrcset.url,
      score: Math.max(bestSrcset.score, spotifyArtworkScore(bestSrcset.url))
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

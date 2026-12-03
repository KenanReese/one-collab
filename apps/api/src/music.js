import { httpError } from "./store.js";

/**
 * Music library backed by the iTunes Search API — free, keyless, and returns
 * 30-second legal preview clips with artwork. Results are cached briefly.
 */

const cache = new Map(); // query -> { at, tracks }
const CACHE_TTL_MS = 10 * 60 * 1000;

export async function searchMusic(q) {
  const term = (q ?? "").trim().toLowerCase();
  if (!term) return [];
  const hit = cache.get(term);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.tracks;

  let data;
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?media=music&entity=song&limit=20&term=${encodeURIComponent(term)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error(`iTunes ${res.status}`);
    data = await res.json();
  } catch {
    throw httpError(502, "Music search is unavailable right now. Try again in a moment.");
  }

  const tracks = (data.results ?? [])
    .filter((r) => r.previewUrl)
    .map((r) => ({
      id: String(r.trackId),
      title: r.trackName,
      artist: r.artistName,
      artworkUrl: r.artworkUrl100 ?? null,
      previewUrl: r.previewUrl,
      durationMs: r.trackTimeMillis ?? null,
    }));
  cache.set(term, { at: Date.now(), tracks });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return tracks;
}

/** Sanitize a client-submitted track before storing it on a story. */
export function cleanTrack(track) {
  if (!track || typeof track !== "object" || !track.title || !track.previewUrl) return null;
  const str = (v, n) => (typeof v === "string" ? v.slice(0, n) : null);
  const url = (v) => {
    const s = str(v, 500);
    return s && /^https:\/\//.test(s) ? s : null;
  };
  const previewUrl = url(track.previewUrl);
  if (!previewUrl) return null;
  return {
    id: str(track.id, 40) ?? "",
    title: str(track.title, 120) ?? "",
    artist: str(track.artist, 120) ?? "",
    artworkUrl: url(track.artworkUrl),
    previewUrl,
  };
}

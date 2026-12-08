const cache = new Map(); // query -> { at, gifs }
const CACHE_TTL_MS = 10 * 60 * 1000;

const FALLBACK_GIFS = [
  {
    id: "party-1",
    url: "https://media.giphy.com/media/3o7aD2saalBwwftBIY/giphy.gif",
    previewUrl: "https://media.giphy.com/media/3o7aD2saalBwwftBIY/giphy.gif",
    tags: ["party", "celebrate", "hype", "happy"],
  },
  {
    id: "laugh-1",
    url: "https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif",
    previewUrl: "https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif",
    tags: ["lol", "laugh", "funny", "haha"],
  },
  {
    id: "yes-1",
    url: "https://media.giphy.com/media/111ebonMs90YLu/giphy.gif",
    previewUrl: "https://media.giphy.com/media/111ebonMs90YLu/giphy.gif",
    tags: ["yes", "yess", "win", "approve"],
  },
  {
    id: "no-1",
    url: "https://media.giphy.com/media/26tOXgoz0WNQhwb04/giphy.gif",
    previewUrl: "https://media.giphy.com/media/26tOXgoz0WNQhwb04/giphy.gif",
    tags: ["no", "nope", "nah"],
  },
  {
    id: "love-1",
    url: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif",
    previewUrl: "https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif",
    tags: ["love", "heart", "cute"],
  },
  {
    id: "wow-1",
    url: "https://media.giphy.com/media/3oEduOnl5IHM5NRodO/giphy.gif",
    previewUrl: "https://media.giphy.com/media/3oEduOnl5IHM5NRodO/giphy.gif",
    tags: ["wow", "omg", "shocked"],
  },
];

function fallbackGifs(term) {
  const q = term.toLowerCase();
  const picks = FALLBACK_GIFS.filter((g) => g.tags.some((t) => t.includes(q)));
  const source = picks.length > 0 ? picks : FALLBACK_GIFS;
  return source.map(({ id, url, previewUrl }) => ({ id, url, previewUrl })).slice(0, 20);
}

export async function searchGifs(q) {
  const term = (q ?? "").trim().toLowerCase();
  if (!term) return [];
  const hit = cache.get(term);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.gifs;

  const key = process.env.GIPHY_API_KEY?.trim();
  if (!key) {
    const gifs = fallbackGifs(term);
    cache.set(term, { at: Date.now(), gifs });
    return gifs;
  }

  const url = `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(
    key
  )}&q=${encodeURIComponent(term)}&limit=20&rating=pg-13&lang=en`;
  let data;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`Giphy ${res.status}`);
    data = await res.json();
  } catch {
    const gifs = fallbackGifs(term);
    cache.set(term, { at: Date.now(), gifs });
    return gifs;
  }

  const gifs = (data.data ?? [])
    .map((r) => {
      const tiny = r.images?.fixed_width_small?.url ?? r.images?.downsized_small?.mp4 ?? null;
      const full = r.images?.original?.url ?? r.images?.downsized?.url ?? tiny;
      if (!full || !/^https:\/\//.test(full)) return null;
      return {
        id: String(r.id ?? full),
        url: full,
        previewUrl: tiny ?? full,
      };
    })
    .filter(Boolean);

  const final = gifs.length > 0 ? gifs : fallbackGifs(term);
  cache.set(term, { at: Date.now(), gifs: final });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return final;
}

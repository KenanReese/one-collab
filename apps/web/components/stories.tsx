"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { absUrl, api, fileToBase64, type Story, type StoryGroup, type StorySticker, type User } from "@/lib/api";
import { UserAvatar } from "./app-shell";

const EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💸"];
const IMAGE_MS = 5000;
const VIDEO_MS = 15000;

export function StoriesRow({ token, me }: { token: string; me: User }) {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [compose, setCompose] = useState<{ media: string; isVideo: boolean } | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const { groups } = await api.stories(token);
      setGroups(groups);
    } catch {
      // non-critical
    }
  }, [token]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function pick(file: File) {
    const media = await fileToBase64(file);
    setCompose({ media, isVideo: file.type.startsWith("video/") });
  }

  return (
    <div className="mb-6">
      <div className="flex gap-4 overflow-x-auto pb-2">
        {/* own bubble with + */}
        <button onClick={() => fileInput.current?.click()} className="flex w-[70px] shrink-0 flex-col items-center gap-1">
          <span className="relative">
            <UserAvatar user={me} size={58} />
            <span className="absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-zinc-950 bg-emerald-400 text-xs font-black text-zinc-950">
              +
            </span>
          </span>
          <span className="w-full truncate text-center text-xs text-zinc-500">Your story</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,video/mp4,video/quicktime,video/webm"
          capture="environment"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pick(f);
            e.target.value = "";
          }}
        />

        {groups.map((g, i) => (
          <button key={g.user.id} onClick={() => setViewer(i)} className="flex w-[70px] shrink-0 flex-col items-center gap-1">
            <span className="rounded-full border-2 border-emerald-400 p-0.5">
              <UserAvatar user={g.user} size={54} />
            </span>
            <span className="w-full truncate text-center text-xs text-zinc-500">
              {g.user.id === me.id ? "You" : g.user.name.split(" ")[0]}
            </span>
          </button>
        ))}
      </div>

      {compose && (
        <StoryComposer
          token={token}
          media={compose.media}
          isVideo={compose.isVideo}
          onClose={() => setCompose(null)}
          onPosted={() => {
            setCompose(null);
            refresh();
          }}
        />
      )}

      {viewer !== null && groups[viewer] && (
        <StoryViewer
          token={token}
          groups={groups}
          startGroup={viewer}
          onClose={() => {
            setViewer(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function StoryComposer({
  token,
  media,
  isVideo,
  onClose,
  onPosted,
}: {
  token: string;
  media: string;
  isVideo: boolean;
  onClose: () => void;
  onPosted: () => void;
}) {
  const [stickers, setStickers] = useState<StorySticker[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [music, setMusic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function place(e: React.MouseEvent<HTMLDivElement>) {
    if (!selected) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setStickers((prev) => [...prev.slice(-19), { emoji: selected, x, y }]);
  }

  async function post() {
    setBusy(true);
    setError(null);
    try {
      await api.createStory(token, { mediaBase64: media, caption, stickers, music: music.trim() || undefined });
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your story.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
      <div className="w-full max-w-md">
        <div className="relative aspect-[9/14] w-full cursor-crosshair overflow-hidden rounded-2xl bg-zinc-900" onClick={place}>
          {isVideo ? (
            <video src={media} className="h-full w-full object-cover" autoPlay loop muted playsInline />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media} alt="Story preview" className="h-full w-full object-cover" />
          )}
          {stickers.map((s, i) => (
            <button
              key={i}
              onClick={(e) => {
                e.stopPropagation();
                setStickers((prev) => prev.filter((_, j) => j !== i));
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl"
              style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }}
            >
              {s.emoji}
            </button>
          ))}
          {selected && (
            <p className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              Click to place {selected} · click a sticker to remove
            </p>
          )}
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              onClick={() => setSelected(selected === e ? null : e)}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border text-xl ${
                selected === e ? "border-emerald-400 bg-emerald-400/15" : "border-white/10 bg-zinc-900"
              }`}
            >
              {e}
            </button>
          ))}
        </div>

        <input
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Add a caption…"
          className="mt-2 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
        />
        <input
          value={music}
          onChange={(e) => setMusic(e.target.value)}
          placeholder="🎵 Add music (song · artist)"
          className="mt-2 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
        />
        {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
        <div className="mt-3 flex gap-3">
          <button
            onClick={post}
            disabled={busy}
            className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {busy ? "Posting…" : "Share to story"}
          </button>
          <button onClick={onClose} className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 hover:bg-white/5">
            Discard
          </button>
        </div>
      </div>
    </div>
  );
}

function StoryViewer({
  token,
  groups,
  startGroup,
  onClose,
}: {
  token: string;
  groups: StoryGroup[];
  startGroup: number;
  onClose: () => void;
}) {
  const [g, setG] = useState(startGroup);
  const [s, setS] = useState(0);
  const group = groups[g];
  const story: Story | undefined = group?.stories[s];

  const advance = useCallback(() => {
    if (!group) return onClose();
    if (s + 1 < group.stories.length) setS(s + 1);
    else if (g + 1 < groups.length) {
      setG(g + 1);
      setS(0);
    } else onClose();
  }, [g, s, group, groups.length, onClose]);

  function back() {
    if (s > 0) setS(s - 1);
    else if (g > 0) {
      setG(g - 1);
      setS(groups[g - 1].stories.length - 1);
    }
  }

  useEffect(() => {
    if (!story) return;
    const t = setTimeout(advance, story.mediaType === "video" ? VIDEO_MS : IMAGE_MS);
    return () => clearTimeout(t);
  }, [story, advance]);

  async function remove() {
    if (!story) return;
    try {
      await api.deleteStory(token, story.id);
    } finally {
      onClose();
    }
  }

  if (!story) return null;
  const url = absUrl(story.mediaUrl) ?? "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95" onClick={onClose}>
      <div className="relative h-[85vh] w-full max-w-md overflow-hidden rounded-2xl bg-zinc-950" onClick={(e) => e.stopPropagation()}>
        {story.mediaType === "video" ? (
          <video key={story.id} src={url} className="h-full w-full object-contain" autoPlay playsInline onEnded={advance} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={story.id} src={url} alt={story.caption || "Story"} className="h-full w-full object-contain" />
        )}

        {story.stickers.map((st, i) => (
          <span
            key={i}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl"
            style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%` }}
          >
            {st.emoji}
          </span>
        ))}

        {/* progress */}
        <div className="absolute left-3 right-3 top-3 flex gap-1">
          {group.stories.map((_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${i <= s ? "bg-emerald-400" : "bg-white/25"}`} />
          ))}
        </div>

        {/* header */}
        <div className="absolute left-3 right-3 top-6 flex items-center gap-2">
          <UserAvatar user={group.user} size={32} />
          <span className="flex-1 text-sm font-bold text-white drop-shadow">{group.user.name}</span>
          {story.mine && (
            <button onClick={remove} className="rounded px-2 py-1 text-xs font-bold text-red-300">
              Delete
            </button>
          )}
          <button onClick={onClose} className="px-2 text-xl text-white">
            ✕
          </button>
        </div>

        {/* footer */}
        <div className="absolute bottom-5 left-4 right-4 space-y-2">
          {story.music && (
            <span className="inline-block rounded-full bg-black/60 px-4 py-1.5 text-sm text-white">
              🎵 {story.music}
            </span>
          )}
          {!!story.caption && (
            <p className="rounded-xl bg-black/60 px-3 py-2 text-sm text-white">{story.caption}</p>
          )}
        </div>

        {/* nav zones */}
        <button className="absolute bottom-24 left-0 top-20 w-1/3" onClick={back} aria-label="Previous" />
        <button className="absolute bottom-24 right-0 top-20 w-1/3" onClick={advance} aria-label="Next" />
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  absUrl,
  api,
  fileToBase64,
  type MusicStyle,
  type Story,
  type StoryGroup,
  type StorySticker,
  type StoryViewerEntry,
  type TextOverlay,
  type TextStyleKey,
  type Track,
  type User,
} from "@/lib/api";
import { UserAvatar } from "./app-shell";

const EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💸"];
const IMAGE_MS = 5000;
const VIDEO_MS = 15000;

/** Shared text style presets — keys match the API + mobile app. */
const TEXT_STYLE_CLASSES: Record<TextStyleKey, { label: string; className: string }> = {
  classic: { label: "Classic", className: "text-white text-2xl font-extrabold [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]" },
  bar: { label: "Bar", className: "bg-white text-zinc-950 text-xl font-black px-3 py-1 rounded-lg" },
  accent: { label: "Mint", className: "bg-emerald-400 text-zinc-950 text-xl font-black px-3 py-1 rounded-lg" },
  neon: { label: "Neon", className: "text-emerald-300 text-2xl font-black [text-shadow:0_0_14px_#34d399]" },
  mono: { label: "Type", className: "bg-black/60 text-white font-mono text-xl font-bold px-3 py-1 rounded-lg" },
  serif: { label: "Serif", className: "text-white italic font-serif text-2xl font-bold [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]" },
};

function StyledText({ overlay, small = false }: { overlay: TextOverlay; small?: boolean }) {
  const def = TEXT_STYLE_CLASSES[overlay.style] ?? TEXT_STYLE_CLASSES.classic;
  return (
    <span className={`inline-block max-w-[85%] whitespace-pre-wrap ${def.className} ${small ? "scale-75" : ""}`}>
      {overlay.text}
    </span>
  );
}

/** Search the music library (30s previews) and pick a track. */
function MusicPicker({
  token,
  onSelect,
  onClose,
}: {
  token: string;
  onSelect: (t: Track) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setTracks([]);
        return;
      }
      try {
        const { tracks } = await api.searchMusic(token, q.trim());
        setTracks(tracks);
      } catch {
        // transient
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token]);

  useEffect(() => () => audioRef.current?.pause(), []);

  function togglePreview(t: Track) {
    if (playingId === t.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    audioRef.current = new Audio(t.previewUrl);
    audioRef.current.play().catch(() => {});
    setPlayingId(t.id);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-t-2xl border border-white/10 bg-zinc-900 p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h4 className="mb-3 font-bold text-white">🎵 Add music</h4>
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search songs or artists…"
          className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
        />
        <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">
          {tracks.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-white/5">
              <button onClick={() => togglePreview(t)} className="relative shrink-0">
                {t.artworkUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.artworkUrl} alt="" className="h-11 w-11 rounded-lg object-cover" />
                ) : (
                  <span className="grid h-11 w-11 place-items-center rounded-lg bg-zinc-800">🎵</span>
                )}
                <span className="absolute bottom-0.5 right-0.5 grid h-4 w-4 place-items-center rounded-full bg-black/70 text-[9px] text-white">
                  {playingId === t.id ? "⏸" : "▶"}
                </span>
              </button>
              <button onClick={() => togglePreview(t)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-bold text-white">{t.title}</span>
                <span className="block truncate text-xs text-zinc-500">{t.artist}</span>
              </button>
              <button
                onClick={() => {
                  audioRef.current?.pause();
                  onSelect(t);
                }}
                className="rounded-full bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-300"
              >
                Use
              </button>
            </div>
          ))}
          {q.trim() !== "" && tracks.length === 0 && (
            <p className="py-6 text-center text-sm text-zinc-500">No songs found.</p>
          )}
        </div>
        <button
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-white/15 py-2 text-sm text-zinc-300 hover:bg-white/5"
        >
          Close
        </button>
      </div>
    </div>
  );
}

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
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragText, setDragText] = useState(false);
  const [caption, setCaption] = useState("");
  const [track, setTrack] = useState<Track | null>(null);
  const [musicStyle, setMusicStyle] = useState<MusicStyle>("card");
  const [musicOpen, setMusicOpen] = useState(false);
  const [textOverlay, setTextOverlay] = useState<TextOverlay | null>(null);
  const [textEditor, setTextEditor] = useState<{ draft: string; style: TextStyleKey } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function place(e: React.MouseEvent<HTMLDivElement>) {
    if (!selected || dragIdx !== null || dragText) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setStickers((prev) => [...prev.slice(-19), { emoji: selected, x, y }]);
  }

  function dragMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.02), 0.95);
    const y = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0.02), 0.95);
    if (dragText) {
      setTextOverlay((prev) => (prev ? { ...prev, x, y } : prev));
    } else if (dragIdx !== null) {
      setStickers((prev) => prev.map((s, i) => (i === dragIdx ? { ...s, x, y } : s)));
    }
  }

  async function post() {
    setBusy(true);
    setError(null);
    try {
      await api.createStory(token, { mediaBase64: media, caption, stickers, track, musicStyle, textOverlay });
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post your story.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
      <div className="w-full max-w-md">
        <div
          className="relative aspect-[9/14] w-full cursor-crosshair touch-none overflow-hidden rounded-2xl bg-zinc-900"
          onClick={place}
          onPointerMove={dragMove}
          onPointerUp={() => {
            setDragIdx(null);
            setDragText(false);
          }}
          onPointerLeave={() => {
            setDragIdx(null);
            setDragText(false);
          }}
        >
          {isVideo ? (
            <video src={media} className="h-full w-full object-cover" autoPlay loop muted playsInline />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media} alt="Story preview" className="h-full w-full object-cover" />
          )}
          {stickers.map((s, i) => (
            <button
              key={i}
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragIdx(i);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setStickers((prev) => prev.filter((_, j) => j !== i));
              }}
              onClick={(e) => e.stopPropagation()}
              className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab text-4xl active:cursor-grabbing"
              style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }}
              title="Drag to move · double-click to remove"
            >
              {s.emoji}
            </button>
          ))}
          {textOverlay && (
            <span
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragText(true);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setTextEditor({ draft: textOverlay.text, style: textOverlay.style });
              }}
              onClick={(e) => e.stopPropagation()}
              className="absolute cursor-grab select-none active:cursor-grabbing"
              style={{ left: `${textOverlay.x * 100}%`, top: `${textOverlay.y * 100}%` }}
              title="Drag to move · double-click to edit"
            >
              <StyledText overlay={textOverlay} />
            </span>
          )}
          {selected && (
            <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              Click to place {selected} · drag to move · double-click to remove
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
        <button
          onClick={() =>
            setTextEditor({ draft: textOverlay?.text ?? "", style: textOverlay?.style ?? "classic" })
          }
          className="mt-2 w-full rounded-xl border border-dashed border-white/15 bg-zinc-900 py-2.5 text-sm text-zinc-300 hover:border-white/30"
        >
          Aa {textOverlay ? "Edit text" : "Add text"}
        </button>
        {track ? (
          <>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-zinc-900 px-3 py-2">
              {track.artworkUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={track.artworkUrl} alt="" className="h-8 w-8 rounded-md object-cover" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm text-white">
                🎵 {track.title} · {track.artist}
              </span>
              <button onClick={() => setTrack(null)} className="px-1 text-red-300">
                ✕
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
              Show music as
              {(["card", "pill", "hidden"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setMusicStyle(s)}
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${
                    musicStyle === s
                      ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                      : "border-white/15 text-zinc-400 hover:text-white"
                  }`}
                >
                  {s === "card" ? "Card" : s === "pill" ? "Small" : "Hidden"}
                </button>
              ))}
            </div>
          </>
        ) : (
          <button
            onClick={() => setMusicOpen(true)}
            className="mt-2 w-full rounded-xl border border-dashed border-white/15 bg-zinc-900 py-2.5 text-sm text-zinc-300 hover:border-white/30"
          >
            🎵 Add music
          </button>
        )}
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
      {musicOpen && (
        <MusicPicker
          token={token}
          onClose={() => setMusicOpen(false)}
          onSelect={(t) => {
            setTrack(t);
            setMusicOpen(false);
          }}
        />
      )}
      {textEditor && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4" onClick={() => setTextEditor(null)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 grid min-h-28 place-items-center rounded-2xl border border-white/10 bg-zinc-950 p-6">
              <StyledText overlay={{ text: textEditor.draft || "Your text", style: textEditor.style, x: 0, y: 0 }} />
            </div>
            <textarea
              autoFocus
              rows={2}
              value={textEditor.draft}
              onChange={(e) => setTextEditor({ ...textEditor, draft: e.target.value })}
              placeholder="Type something…"
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
            />
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              {(Object.keys(TEXT_STYLE_CLASSES) as TextStyleKey[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setTextEditor({ ...textEditor, style: key })}
                  className={`flex min-w-[72px] shrink-0 flex-col items-center gap-1 rounded-xl border bg-zinc-950 px-2 py-2 ${
                    textEditor.style === key ? "border-emerald-400" : "border-white/10"
                  }`}
                >
                  <StyledText overlay={{ text: "Aa", style: key, x: 0, y: 0 }} small />
                  <span className="text-[10px] text-zinc-500">{TEXT_STYLE_CLASSES[key].label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => {
                  const text = textEditor.draft.trim();
                  setTextOverlay(
                    text
                      ? { text, style: textEditor.style, x: textOverlay?.x ?? 0.1, y: textOverlay?.y ?? 0.4 }
                      : null
                  );
                  setTextEditor(null);
                }}
                className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 hover:bg-emerald-300"
              >
                Done
              </button>
              {textOverlay && (
                <button
                  onClick={() => {
                    setTextOverlay(null);
                    setTextEditor(null);
                  }}
                  className="rounded-xl border border-red-400/40 px-5 py-2.5 text-red-300 hover:bg-red-400/10"
                >
                  Remove
                </button>
              )}
              <button
                onClick={() => setTextEditor(null)}
                className="rounded-xl border border-white/15 px-5 py-2.5 text-zinc-300 hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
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
  const [paused, setPaused] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerEntry[] | null>(null);
  const [reply, setReply] = useState("");
  const [sent, setSent] = useState(false);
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

  // Count the view (not for your own stories).
  useEffect(() => {
    if (story && !story.mine) api.viewStory(token, story.id).catch(() => {});
  }, [story, token]);

  useEffect(() => {
    if (!story || paused || viewersOpen) return;
    const t = setTimeout(advance, story.mediaType === "video" ? VIDEO_MS : IMAGE_MS);
    return () => clearTimeout(t);
  }, [story, advance, paused, viewersOpen]);

  async function openViewers() {
    setViewersOpen(true);
    setViewers(null);
    if (!story) return;
    try {
      const { viewers } = await api.storyViewers(token, story.id);
      setViewers(viewers);
    } catch {
      setViewers([]);
    }
  }

  async function sendReply() {
    const body = reply.trim();
    if (!body || !story) return;
    setReply("");
    try {
      await api.replyToStory(token, story.id, body);
      setSent(true);
      setTimeout(() => setSent(false), 1500);
    } catch {
      setReply(body);
    }
  }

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
          <video
            key={story.id}
            src={url}
            className="h-full w-full object-contain"
            autoPlay
            playsInline
            muted={Boolean(story.track)}
            onEnded={advance}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={story.id} src={url} alt={story.caption || "Story"} className="h-full w-full object-contain" />
        )}

        {story.track?.previewUrl && !paused && !viewersOpen && (
          <audio key={`audio-${story.id}`} src={story.track.previewUrl} autoPlay loop />
        )}

        {story.textOverlay && (
          <span
            className="absolute"
            style={{ left: `${story.textOverlay.x * 100}%`, top: `${story.textOverlay.y * 100}%` }}
          >
            <StyledText overlay={story.textOverlay} />
          </span>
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
          {story.music && story.musicStyle !== "hidden" && (
            story.musicStyle === "card" ? (
              <span className="flex w-fit max-w-[75%] items-center gap-2.5 rounded-xl bg-black/70 p-2.5 pr-4">
                {story.track?.artworkUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={story.track.artworkUrl} alt="" className="h-10 w-10 rounded-lg object-cover" />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-white">
                    {story.track?.title ?? story.music}
                  </span>
                  <span className="block truncate text-xs text-white/70">
                    🎵 {story.track?.artist ?? "Now playing"}
                  </span>
                </span>
              </span>
            ) : (
              <span className="inline-block max-w-[60%] truncate rounded-full bg-black/60 px-3 py-1 text-xs text-white">
                🎵 {story.track?.title ?? story.music}
              </span>
            )
          )}
          {!!story.caption && (
            <p className="rounded-xl bg-black/60 px-3 py-2 text-sm text-white">{story.caption}</p>
          )}
          {story.mine ? (
            <button
              onClick={openViewers}
              className="rounded-full border border-white/30 bg-black/60 px-4 py-1.5 text-sm font-bold text-white hover:bg-black/80"
            >
              👁 {story.viewCount} {story.viewCount === 1 ? "view" : "views"}
            </button>
          ) : (
            <div className="flex gap-2">
              <input
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendReply()}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                placeholder={sent ? "Sent 💬" : `Reply to ${group.user.name.split(" ")[0]}…`}
                className="flex-1 rounded-full border border-white/30 bg-black/60 px-4 py-2 text-sm text-white placeholder-white/60 outline-none focus:border-emerald-400"
              />
              <button
                onClick={sendReply}
                className="rounded-full bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-emerald-300"
              >
                Send
              </button>
            </div>
          )}
        </div>

        {/* nav zones */}
        <button className="absolute bottom-24 left-0 top-20 w-1/3" onClick={back} aria-label="Previous" />
        <button className="absolute bottom-24 right-0 top-20 w-1/3" onClick={advance} aria-label="Next" />

        {/* viewers sheet (owner only) */}
        {viewersOpen && (
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-white/10 bg-zinc-900 p-5">
            <h4 className="mb-3 font-bold text-white">Viewers</h4>
            {viewers === null && <p className="text-sm text-zinc-500">Loading…</p>}
            {viewers?.length === 0 && <p className="py-3 text-sm text-zinc-500">No views yet.</p>}
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {viewers?.map((v) => (
                <div key={v.user.id} className="flex items-center gap-3 border-b border-white/5 py-2">
                  <UserAvatar user={v.user} size={32} />
                  <span className="flex-1 text-sm font-bold text-white">{v.user.name}</span>
                  <span className="text-xs text-zinc-500">
                    {new Date(v.viewedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                  </span>
                </div>
              ))}
            </div>
            <button
              onClick={() => setViewersOpen(false)}
              className="mt-3 w-full rounded-xl border border-white/15 py-2 text-sm text-zinc-300 hover:bg-white/5"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

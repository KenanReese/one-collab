"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  absUrl,
  api,
  buildCallEventBody,
  buildCallInviteBody,
  fileToBase64,
  parseCallEvent,
  parseCallInvite,
  type ChatCallEventKind,
  type ChatCallType,
  type Conversation,
  type GifResult,
  type Message,
  type PublicUser,
} from "@/lib/api";
import { AppShell, ErrorNote, Spinner, UserAvatar, useAuth } from "@/components/app-shell";

const CALL_RINGING_MS = 45_000;

export default function MessagesPage() {
  return (
    <Suspense>
      <MessagesInner />
    </Suspense>
  );
}

function MessagesInner() {
  const { user, token, loading } = useAuth();
  const searchParams = useSearchParams();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [active, setActive] = useState<PublicUser | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [mediaDraft, setMediaDraft] = useState<{ base64: string; type: "image" | "video" | "gif"; previewUrl: string } | null>(null);
  const [gifDraft, setGifDraft] = useState<{ mediaUrl: string; previewUrl: string; type: "gif" } | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const [gifQuery, setGifQuery] = useState("");
  const [gifResults, setGifResults] = useState<GifResult[]>([]);
  const [q, setQ] = useState("");
  const [searchType, setSearchType] = useState<"all" | "influencer" | "brand">("all");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);

  const refreshConvos = useCallback(async () => {
    if (!token) return;
    try {
      const { conversations } = await api.conversations(token);
      setConversations(conversations);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load messages.");
    }
  }, [token]);

  useEffect(() => {
    refreshConvos();
    const i = setInterval(refreshConvos, 5000);
    return () => clearInterval(i);
  }, [refreshConvos]);

  // Open a chat directly via ?user=<id>
  const targetId = searchParams.get("user");
  useEffect(() => {
    if (!token || !targetId || active) return;
    api
      .profile(token, targetId)
      .then((p) => setActive(p.user))
      .catch(() => {});
  }, [token, targetId, active]);

  const refreshThread = useCallback(async () => {
    if (!token || !active) return;
    try {
      const { messages } = await api.thread(token, active.id);
      setMessages(messages);
    } catch {
      // transient
    }
  }, [token, active]);

  useEffect(() => {
    refreshThread();
    const i = setInterval(refreshThread, 3000);
    return () => clearInterval(i);
  }, [refreshThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
  }, [messages.length]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!token || !q.trim()) {
        setResults([]);
        return;
      }
      try {
        const { users } = await api.searchUsers(token, q.trim(), searchType);
        setResults(users);
      } catch {
        // ignore
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token, searchType]);

  useEffect(() => {
    if (!token || !gifOpen) return;
    const t = setTimeout(async () => {
      if (!gifQuery.trim()) {
        setGifResults([]);
        return;
      }
      try {
        const { gifs } = await api.searchGifs(token, gifQuery.trim());
        setGifResults(gifs);
      } catch {
        // ignore GIF search errors
      }
    }, 250);
    return () => clearTimeout(t);
  }, [gifQuery, gifOpen, token]);

  async function send() {
    if (!token || !active) return;
    const body = draft.trim();
    if (!body && !mediaDraft && !gifDraft) return;
    setDraft("");
    try {
      const { message } = await api.sendMessage(token, active.id, {
        body,
        mediaBase64: mediaDraft?.base64,
        mediaUrl: gifDraft?.mediaUrl,
        mediaType: gifDraft?.type,
      });
      setMessages((prev) => [...prev, message]);
      if (mediaDraft?.previewUrl) URL.revokeObjectURL(mediaDraft.previewUrl);
      setMediaDraft(null);
      setGifDraft(null);
      refreshConvos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send.");
      setDraft(body);
    }
  }

  function openCallUrl(url: string) {
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function startCall(type: ChatCallType) {
    if (!token || !active) return;
    try {
      const { call } = await api.startCall(token, active.id, type);
      const body = buildCallInviteBody(call.type, call.id, call.room, call.createdAt);
      const { message } = await api.sendMessage(token, active.id, { body });
      setMessages((prev) => [...prev, message]);
      refreshConvos();
      openCallUrl(call.joinUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start call.");
    }
  }

  async function sendCallEvent(kind: ChatCallEventKind, type: ChatCallType, callId: string, room?: string) {
    if (!token || !active) return;
    await api.sendMessage(token, active.id, { body: buildCallEventBody(kind, type, callId, room) });
  }

  async function joinCall(invite: { type: ChatCallType; room: string; callId: string }) {
    if (!token || !active) return;
    try {
      const { call } = await api.joinCall(token, invite.callId);
      await sendCallEvent("joined", invite.type, invite.callId, invite.room);
      refreshConvos();
      openCallUrl(call.joinUrl);
    } catch {
      setError("Could not join call.");
    }
  }

  async function declineCall(invite: { type: ChatCallType; room: string; callId: string }) {
    if (!token || !active) return;
    try {
      await api.endCall(token, invite.callId, "missed");
      await sendCallEvent("missed", invite.type, invite.callId, invite.room);
      await refreshThread();
      refreshConvos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update call status.");
    }
  }

  function inviteStatus(invite: { callId: string; room: string; startedAt: string }): "ringing" | "joined" | "missed" {
    const roomEvents = messages
      .map((m) => parseCallEvent(m.body))
      .filter((e): e is NonNullable<ReturnType<typeof parseCallEvent>> => Boolean(e && (e.callId === invite.callId || e.room === invite.room)));
    if (roomEvents.some((e) => e.kind === "joined")) return "joined";
    if (roomEvents.some((e) => e.kind === "missed")) return "missed";
    const ageMs = Date.now() - new Date(invite.startedAt).getTime();
    return ageMs <= CALL_RINGING_MS ? "ringing" : "missed";
  }

  function previewText(m: Message) {
    const event = parseCallEvent(m.body);
    if (event) {
      if (event.kind === "joined") return `${m.mine ? "You: " : ""}${event.type === "video" ? "🎥 Joined video call" : "📞 Joined voice call"}`;
      return `${m.mine ? "You: " : ""}${event.type === "video" ? "🎥 Missed video call" : "📞 Missed voice call"}`;
    }
    const invite = parseCallInvite(m.body);
    if (invite) {
      const ageMs = Date.now() - new Date(invite.startedAt).getTime();
      const ringing = ageMs <= CALL_RINGING_MS;
      if (ringing) return `${m.mine ? "You: " : ""}${invite.type === "video" ? "🎥 Video call ringing…" : "📞 Voice call ringing…"}`;
      return `${m.mine ? "You: " : ""}${invite.type === "video" ? "🎥 Missed video call" : "📞 Missed voice call"}`;
    }
    if (m.body) return `${m.mine ? "You: " : ""}${m.body}`;
    if (m.media?.type === "video") return `${m.mine ? "You: " : ""}🎬 Video`;
    if (m.media?.type === "gif") return `${m.mine ? "You: " : ""}✨ GIF`;
    if (m.media?.type === "image") return `${m.mine ? "You: " : ""}📷 Photo`;
    return "";
  }

  return (
    <AppShell user={user}>
      {loading ? (
        <Spinner />
      ) : (
        <div className="grid gap-6 md:grid-cols-[320px_1fr]">
          {/* Conversation list */}
          <div>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search people…"
              className="mb-4 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
            />
            <div className="mb-3 flex gap-1">
              {([
                ["all", "All"],
                ["influencer", "Influencers"],
                ["brand", "Brands"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setSearchType(value)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    searchType === value
                      ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-300"
                      : "border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <ErrorNote message={error} />
            <div className="space-y-1">
              {(q.trim() ? results : []).map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    setQ("");
                    setMessages([]);
                    setActive(u);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/5"
                >
                  <UserAvatar user={u} size={40} />
                  <span>
                    <span className="block text-sm font-bold text-white">@{u.handle}</span>
                    <span className="block text-xs text-zinc-500">
                      {u.bio || (u.accountType === "brand" ? "Brand account" : u.accountType === "both" ? "Influencer + brand" : "Influencer")}
                    </span>
                  </span>
                </button>
              ))}
              {!q.trim() &&
                conversations.map((c) => (
                  <button
                    key={c.user.id}
                    onClick={() => {
                      setMessages([]);
                      setActive(c.user);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      active?.id === c.user.id ? "bg-emerald-400/10" : "hover:bg-white/5"
                    }`}
                  >
                    <UserAvatar user={c.user} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-white">@{c.user.handle}</span>
                      <span className="block truncate text-xs text-zinc-500">{previewText(c.lastMessage)}</span>
                    </span>
                  </button>
                ))}
              {!q.trim() && conversations.length === 0 && (
                <p className="px-3 py-6 text-sm text-zinc-500">
                  No conversations yet. Search for someone to say hi.
                </p>
              )}
            </div>
          </div>

          {/* Thread */}
          <div className="flex h-[70vh] flex-col rounded-2xl border border-white/10 bg-white/5">
            {!active ? (
              <div className="grid flex-1 place-items-center text-zinc-500">Pick a conversation</div>
            ) : (
              <>
                <div className="flex items-center gap-3 border-b border-white/10 px-5 py-3">
                  <UserAvatar user={active} size={34} />
                  <p className="font-bold text-white">@{active.handle}</p>
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      onClick={() => startCall("voice")}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/5"
                      title="Start voice call"
                    >
                      📞 Voice
                    </button>
                    <button
                      onClick={() => startCall("video")}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/5"
                      title="Start video call"
                    >
                      🎥 Video
                    </button>
                  </div>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto p-5">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${
                        m.mine ? "ml-auto bg-emerald-400 font-medium text-zinc-950" : "bg-zinc-800 text-zinc-100"
                      }`}
                    >
                      {m.story && (
                        <span className="mb-1.5 flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={absUrl(m.story.mediaUrl) ?? ""}
                            alt="Story"
                            className="h-11 w-8 rounded object-cover"
                          />
                          <span className={`text-xs ${m.mine ? "text-zinc-800" : "text-zinc-400"}`}>
                            {m.mine ? "You replied to their story" : "Replied to your story"}
                          </span>
                        </span>
                      )}
                      {m.media?.type === "video" && (
                        <video src={absUrl(m.media.url) ?? ""} controls className="mb-1.5 max-h-72 w-56 rounded-lg bg-black object-cover" />
                      )}
                      {(m.media?.type === "image" || m.media?.type === "gif") && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={absUrl(m.media.url) ?? ""} alt="Attachment" className="mb-1.5 max-h-72 w-56 rounded-lg object-cover" />
                      )}
                      {(() => {
                        const event = parseCallEvent(m.body);
                        if (event) {
                          return (
                            <p className={`text-xs font-semibold ${m.mine ? "text-zinc-800" : "text-zinc-300"}`}>
                              {event.kind === "joined"
                                ? event.type === "video"
                                  ? "🎥 Joined video call"
                                  : "📞 Joined voice call"
                                : event.type === "video"
                                ? "🎥 Missed video call"
                                : "📞 Missed voice call"}
                            </p>
                          );
                        }
                        const invite = parseCallInvite(m.body);
                        if (!invite) return m.body;
                        const status = inviteStatus(invite);
                        return (
                          <div className="space-y-2">
                            <p className={`text-xs font-semibold ${m.mine ? "text-zinc-800" : "text-zinc-300"}`}>
                              {invite.type === "video" ? "🎥 Video call" : "📞 Voice call"} ·{" "}
                              {status === "ringing" ? "Ringing…" : status === "joined" ? "Connected" : "Missed"}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => joinCall(invite)}
                                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                                  m.mine
                                    ? "bg-zinc-950 text-emerald-300 hover:bg-zinc-900"
                                    : "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
                                }`}
                              >
                                Join call
                              </button>
                              {!m.mine && status === "ringing" && (
                                <button
                                  onClick={() => declineCall(invite)}
                                  className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
                                >
                                  Mark missed
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                  <div ref={bottomRef} />
                </div>
                {mediaDraft && (
                  <div className="flex items-center gap-2 border-t border-white/10 px-4 py-2">
                    {mediaDraft.type === "video" ? (
                      <span className="text-xs text-zinc-300">🎬 Video ready to send</span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaDraft.previewUrl} alt="Draft attachment" className="h-12 w-12 rounded-lg object-cover" />
                    )}
                    <button
                      onClick={() => {
                        URL.revokeObjectURL(mediaDraft.previewUrl);
                        setMediaDraft(null);
                      }}
                      className="text-xs font-bold text-emerald-300 hover:text-emerald-200"
                    >
                      Remove
                    </button>
                  </div>
                )}
                {gifDraft && (
                  <div className="flex items-center gap-2 border-t border-white/10 px-4 py-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={gifDraft.previewUrl} alt="GIF draft" className="h-12 w-12 rounded-lg object-cover" />
                    <span className="text-xs text-zinc-300">✨ GIF ready to send</span>
                    <button
                      onClick={() => setGifDraft(null)}
                      className="text-xs font-bold text-emerald-300 hover:text-emerald-200"
                    >
                      Remove
                    </button>
                  </div>
                )}
                {gifOpen && (
                  <div className="border-t border-white/10 p-4">
                    <input
                      value={gifQuery}
                      onChange={(e) => setGifQuery(e.target.value)}
                      placeholder="Search GIFs…"
                      className="mb-2 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                    <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto">
                      {gifResults.map((g) => (
                        <button
                          key={g.id}
                          onClick={() => {
                            setMediaDraft(null);
                            setGifDraft({ mediaUrl: g.url, previewUrl: g.previewUrl, type: "gif" });
                            setGifOpen(false);
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={g.previewUrl} alt="" className="h-24 w-full rounded-lg object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex gap-2 border-t border-white/10 p-4">
                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/quicktime,video/webm"
                    hidden
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        const base64 = await fileToBase64(file);
                        const type = file.type.startsWith("video/")
                          ? "video"
                          : file.type === "image/gif"
                          ? "gif"
                          : "image";
                        setGifDraft(null);
                        setMediaDraft({ base64, type, previewUrl: URL.createObjectURL(file) });
                      } catch {
                        setError("Could not load attachment.");
                      }
                    }}
                  />
                  <button
                    onClick={() => mediaInputRef.current?.click()}
                    className="rounded-xl border border-white/15 px-3 py-2.5 text-zinc-200 transition hover:bg-white/5"
                  >
                    +
                  </button>
                  <button
                    onClick={() => setGifOpen((v) => !v)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                      gifOpen
                        ? "border-emerald-400 bg-emerald-400/15 text-emerald-300"
                        : "border-white/15 text-zinc-200 hover:bg-white/5"
                    }`}
                  >
                    GIF
                  </button>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && send()}
                    placeholder={`Message @${active.handle}…`}
                    className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                  />
                  <button
                    onClick={send}
                    className="rounded-xl bg-emerald-400 px-5 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300"
                  >
                    Send
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

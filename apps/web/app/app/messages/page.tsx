"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { absUrl, api, type Conversation, type Message, type PublicUser } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, UserAvatar, useAuth } from "@/components/app-shell";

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
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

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
        const { users } = await api.searchUsers(token, q.trim());
        setResults(users);
      } catch {
        // ignore
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, token]);

  async function send() {
    if (!token || !active) return;
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    try {
      const { message } = await api.sendMessage(token, active.id, body);
      setMessages((prev) => [...prev, message]);
      refreshConvos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed to send.");
      setDraft(body);
    }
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
                    <span className="block text-sm font-bold text-white">{u.name}</span>
                    <span className="block text-xs text-zinc-500">@{u.handle}</span>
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
                      <span className="block text-sm font-bold text-white">{c.user.name}</span>
                      <span className="block truncate text-xs text-zinc-500">
                        {c.lastMessage.mine ? "You: " : ""}
                        {c.lastMessage.body}
                      </span>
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
                  <p className="font-bold text-white">{active.name}</p>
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
                      {m.body}
                    </div>
                  ))}
                  <div ref={bottomRef} />
                </div>
                <div className="flex gap-2 border-t border-white/10 p-4">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && send()}
                    placeholder={`Message ${active.name.split(" ")[0]}…`}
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

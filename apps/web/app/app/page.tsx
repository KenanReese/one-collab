"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type OCEvent, type Post } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { PostCard } from "@/components/post-card";
import { EventCard } from "@/components/event-card";
import { StoriesRow } from "@/components/stories";

type FeedItem = { key: string; type: "post"; post: Post } | { key: string; type: "event"; event: OCEvent };

/** Weave events into the posts stream (one event every few posts). */
function mergeFeed(posts: Post[], events: OCEvent[]): FeedItem[] {
  const items: FeedItem[] = [];
  const queue = [...events];
  posts.forEach((post, i) => {
    items.push({ key: `p-${post.id}`, type: "post", post });
    if ((i + 1) % 3 === 0 && queue.length > 0) {
      const ev = queue.shift()!;
      items.push({ key: `e-${ev.id}`, type: "event", event: ev });
    }
  });
  for (const ev of queue) items.push({ key: `e-${ev.id}`, type: "event", event: ev });
  return items;
}

export default function AppFeedPage() {
  const { user, token, loading } = useAuth();
  const [scope, setScope] = useState<"all" | "following">("all");
  const [posts, setPosts] = useState<Post[]>([]);
  const [events, setEvents] = useState<OCEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const [{ posts }, { events }] = await Promise.all([api.feed(token, scope), api.events(token)]);
      setPosts(posts);
      setEvents(events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the feed.");
    }
  }, [token, scope]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const items = useMemo(() => mergeFeed(posts, events), [posts, events]);

  return (
    <AppShell user={user}>
      {loading || !user || !token ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <div className="mb-5 flex gap-2">
            {(["all", "following"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`rounded-full border px-4 py-1.5 text-sm font-bold transition ${
                  scope === s
                    ? "border-emerald-400 bg-emerald-400 text-zinc-950"
                    : "border-white/15 text-zinc-400 hover:text-white"
                }`}
              >
                {s === "all" ? "For you" : "Following"}
              </button>
            ))}
          </div>

          <StoriesRow token={token} me={user} />

          <ErrorNote message={error} />

          <div className="space-y-6">
            {items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-zinc-500">
                {scope === "following"
                  ? "Posts from people you follow show up here."
                  : "Nothing here yet. Share your work from your profile."}
              </div>
            )}
            {items.map((item) =>
              item.type === "post" ? (
                <PostCard
                  key={item.key}
                  post={item.post}
                  token={token}
                  onChanged={(updated) =>
                    setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                  }
                  onError={setError}
                />
              ) : (
                <EventCard
                  key={item.key}
                  event={item.event}
                  onChanged={(updated) =>
                    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
                  }
                  onError={setError}
                />
              )
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

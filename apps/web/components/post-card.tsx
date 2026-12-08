"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { absUrl, api, type Comment, type Post, type ReactionKind } from "@/lib/api";
import { UserAvatar } from "./app-shell";
import { OverlaysView } from "./overlay-tools";

const REACTIONS: { kind: ReactionKind; emoji: string }[] = [
  { kind: "like", emoji: "👍" },
  { kind: "heart", emoji: "❤️" },
  { kind: "sad", emoji: "😢" },
];

export function PostCard({
  post,
  token,
  onChanged,
  onError,
}: {
  post: Post;
  token: string;
  onChanged: (p: Post) => void;
  onError: (m: string) => void;
}) {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [draft, setDraft] = useState("");

  async function react(kind: ReactionKind) {
    try {
      const summary = await api.react(token, post.id, kind);
      onChanged({ ...post, ...summary });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not react.");
    }
  }

  async function toggleFollow() {
    try {
      if (post.isFollowing) await api.unfollow(token, post.user.id);
      else await api.follow(token, post.user.id);
      onChanged({ ...post, isFollowing: !post.isFollowing });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not update follow.");
    }
  }

  useEffect(() => {
    if (showComments && comments === null) {
      api
        .comments(token, post.id)
        .then(({ comments }) => setComments(comments))
        .catch(() => setComments([]));
    }
  }, [showComments, comments, token, post.id]);

  async function sendComment() {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    try {
      const { comment } = await api.addComment(token, post.id, body);
      setComments((prev) => [...(prev ?? []), comment]);
      onChanged({ ...post, commentCount: post.commentCount + 1 });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not comment.");
      setDraft(body);
    }
  }

  return (
    <article className="rounded-2xl border border-white/10 bg-white/5">
      <div className="flex items-center justify-between px-4 py-3">
        <Link href={`/app/u/${post.user.id}`} className="flex items-center gap-3">
          <UserAvatar user={post.user} size={36} />
          <span>
            <span className="block text-sm font-bold text-white">@{post.user.handle}</span>
            <span className="block text-xs text-zinc-500">{post.user.bio || "One Collab creator"}</span>
          </span>
        </Link>
        {!post.isMine && (
          <button
            onClick={toggleFollow}
            className={`text-sm font-bold ${post.isFollowing ? "text-zinc-500" : "text-emerald-400"}`}
          >
            {post.isFollowing ? "Following" : "Follow"}
          </button>
        )}
      </div>
      <div className="relative">
        {post.mediaType === "video" ? (
          <video
            src={absUrl(post.imageUrl) ?? undefined}
            controls
            playsInline
            className="aspect-square w-full object-cover"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={absUrl(post.imageUrl) ?? ""} alt={post.caption || "Post"} className="aspect-square w-full object-cover" />
        )}
        <OverlaysView stickers={post.overlays?.stickers} texts={post.overlays?.texts} />
      </div>
      <div className="space-y-2 px-4 py-3">
        <div className="flex gap-2">
          {REACTIONS.map(({ kind, emoji }) => (
            <button
              key={kind}
              onClick={() => react(kind)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${
                post.myReaction === kind
                  ? "border-emerald-400 bg-emerald-400/15 text-emerald-300"
                  : "border-white/15 text-zinc-300 hover:bg-white/5"
              }`}
            >
              <span>{emoji}</span>
              {post.reactions[kind] > 0 && <span className="font-bold">{post.reactions[kind]}</span>}
            </button>
          ))}
          <button
            onClick={() => setShowComments((v) => !v)}
            className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-sm text-zinc-300 transition hover:bg-white/5"
          >
            💬 {post.commentCount > 0 && <span className="font-bold">{post.commentCount}</span>}
          </button>
        </div>
        {!!post.caption && (
          <p className="text-sm leading-relaxed text-zinc-200">
            <span className="font-bold text-white">@{post.user.handle}</span> {post.caption}
          </p>
        )}
        <p className="text-xs text-zinc-600">{new Date(post.createdAt).toLocaleString()}</p>

        {showComments && (
          <div className="space-y-3 border-t border-white/10 pt-3">
            {comments === null && <p className="text-sm text-zinc-500">Loading…</p>}
            {comments?.length === 0 && <p className="text-sm text-zinc-500">Be the first to comment.</p>}
            {comments?.map((c) => (
              <div key={c.id} className="flex gap-2">
                <UserAvatar user={c.user} size={26} />
                <p className="flex-1 text-sm text-zinc-200">
                  <span className="font-bold text-white">@{c.user.handle}</span> {c.body}
                  <span className="ml-2 text-xs text-zinc-600">{new Date(c.createdAt).toLocaleDateString()}</span>
                </p>
              </div>
            ))}
            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendComment()}
                placeholder="Add a comment…"
                className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
              />
              <button
                onClick={sendComment}
                className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                Post
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

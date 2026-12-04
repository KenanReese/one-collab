"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { absUrl, api, fileToBase64, money, type Profile, type StorySticker, type TextLayer } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, UserAvatar, useAuth } from "@/components/app-shell";
import {
  OVERLAY_EMOJIS,
  OverlayCanvasEditor,
  TextEditorDialog,
} from "@/components/overlay-tools";

export default function MyProfilePage() {
  const { user, token, loading, refresh: refreshMe } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bio, setBio] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newPost, setNewPost] = useState<{ image: string; caption: string } | null>(null);
  const [postStickers, setPostStickers] = useState<StorySticker[]>([]);
  const [postTexts, setPostTexts] = useState<TextLayer[]>([]);
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<number | "new" | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  const postInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    if (!token || !user) return;
    try {
      const p = await api.profile(token, user.id);
      setProfile(p);
      setBio(p.user.bio);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your profile.");
    }
  }, [token, user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function changeAvatar(file: File) {
    if (!token) return;
    setBusy(true);
    try {
      await api.updateMe(token, { avatarBase64: await fileToBase64(file) });
      await Promise.all([refresh(), refreshMe()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your photo.");
    } finally {
      setBusy(false);
    }
  }

  async function saveBio() {
    if (!token) return;
    setBusy(true);
    try {
      await api.updateMe(token, { bio });
      setEditing(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  async function sharePost() {
    if (!token || !newPost) return;
    setBusy(true);
    try {
      await api.createPost(token, {
        imageBase64: newPost.image,
        caption: newPost.caption,
        stickers: postStickers,
        textLayers: postTexts,
      });
      setNewPost(null);
      setPostStickers([]);
      setPostTexts([]);
      setSelectedEmoji(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share the post.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePost(id: string) {
    if (!token || !window.confirm("Delete this post?")) return;
    try {
      await api.deletePost(token, id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the post.");
    }
  }

  return (
    <AppShell user={user}>
      {loading || !profile ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-2xl">
          <ErrorNote message={error} />
          <div className="flex items-center gap-8">
            <button
              onClick={() => avatarInput.current?.click()}
              title="Change photo"
              className="group relative"
            >
              <UserAvatar user={profile.user} size={96} />
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/50 text-xs font-bold text-white opacity-0 transition group-hover:opacity-100">
                Edit
              </span>
            </button>
            <input
              ref={avatarInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && changeAvatar(e.target.files[0])}
            />
            <div className="flex flex-1 justify-around text-center">
              {[
                [profile.postCount, "Posts"],
                [profile.followers, "Followers"],
                [profile.following, "Following"],
              ].map(([n, label]) => (
                <div key={label}>
                  <p className="text-xl font-black text-white">{n}</p>
                  <p className="text-sm text-zinc-500">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <h1 className="mt-5 text-2xl font-bold text-white">{profile.user.name}</h1>
          <p className="text-zinc-500">@{profile.user.handle}</p>

          {editing ? (
            <div className="mt-4 space-y-3">
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                placeholder="Tell clients what you do…"
                className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
              />
              <div className="flex gap-3">
                <button
                  onClick={saveBio}
                  disabled={busy}
                  className="rounded-xl bg-emerald-400 px-6 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              {!!profile.user.bio && <p className="mt-3 text-zinc-200">{profile.user.bio}</p>}
              <button onClick={() => setEditing(true)} className="mt-2 text-sm text-emerald-400 hover:underline">
                {profile.user.bio ? "Edit bio" : "Add a bio"}
              </button>
            </>
          )}

          <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-zinc-500">OC wallet</p>
            <p className="text-2xl font-black text-emerald-400">{money(user?.balanceCents ?? 0)}</p>
          </div>

          <button
            onClick={() => postInput.current?.click()}
            className="mt-6 w-full rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300"
          >
            + Share your work
          </button>
          <input
            ref={postInput}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setNewPost({ image: await fileToBase64(f), caption: "" });
              e.target.value = "";
            }}
          />

          <div className="mt-6 grid grid-cols-3 gap-1.5">
            {profile.posts.map((p) => (
              <button key={p.id} onClick={() => deletePost(p.id)} title="Click to delete" className="group relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={absUrl(p.imageUrl) ?? ""} alt={p.caption} className="aspect-square w-full rounded-md object-cover" />
                <span className="absolute inset-0 grid place-items-center rounded-md bg-black/60 text-xs font-bold text-red-300 opacity-0 transition group-hover:opacity-100">
                  Delete
                </span>
              </button>
            ))}
          </div>
          {profile.posts.length === 0 && (
            <p className="mt-6 text-center text-zinc-500">No posts yet — share your work above.</p>
          )}

          {newPost && (
            <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-6">
              <div className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-900 p-6">
                <h3 className="mb-4 text-lg font-bold text-white">New post</h3>
                <OverlayCanvasEditor
                  aspectClass="aspect-square"
                  stickers={postStickers}
                  setStickers={setPostStickers}
                  texts={postTexts}
                  setTexts={setPostTexts}
                  selectedEmoji={selectedEmoji}
                  onEditText={(i) => setEditingText(i)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={newPost.image} alt="Preview" className="h-full w-full object-cover" />
                </OverlayCanvasEditor>
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                  {OVERLAY_EMOJIS.map((e) => (
                    <button
                      key={e}
                      onClick={() => setSelectedEmoji(selectedEmoji === e ? null : e)}
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-lg ${
                        selectedEmoji === e ? "border-emerald-400 bg-emerald-400/15" : "border-white/10 bg-zinc-950"
                      }`}
                    >
                      {e}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setEditingText("new")}
                  className="mt-2 w-full rounded-xl border border-dashed border-white/15 bg-zinc-950 py-2 text-sm text-zinc-300 hover:border-white/30"
                >
                  Aa Add text{postTexts.length > 0 ? ` (${postTexts.length})` : ""}
                </button>
                <textarea
                  value={newPost.caption}
                  onChange={(e) => setNewPost({ ...newPost, caption: e.target.value })}
                  rows={2}
                  placeholder="Write a caption…"
                  className="mt-3 w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                />
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={sharePost}
                    disabled={busy}
                    className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
                  >
                    {busy ? "Sharing…" : "Share"}
                  </button>
                  <button
                    onClick={() => {
                      setNewPost(null);
                      setPostStickers([]);
                      setPostTexts([]);
                      setSelectedEmoji(null);
                    }}
                    className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {editingText !== null && (
            <TextEditorDialog
              initial={
                editingText === "new"
                  ? { draft: "", style: "classic" }
                  : { draft: postTexts[editingText].text, style: postTexts[editingText].style }
              }
              canRemove={editingText !== "new"}
              onClose={() => setEditingText(null)}
              onRemove={() => {
                if (editingText !== "new") setPostTexts((prev) => prev.filter((_, i) => i !== editingText));
                setEditingText(null);
              }}
              onDone={(text, style) => {
                if (!text) {
                  if (editingText !== "new") setPostTexts((prev) => prev.filter((_, i) => i !== editingText));
                } else if (editingText === "new") {
                  setPostTexts((prev) => [
                    ...prev.slice(-7),
                    { text, style, x: 0.1, y: 0.3 + prev.length * 0.08, scale: 1, rotate: 0 },
                  ]);
                } else {
                  setPostTexts((prev) => prev.map((l, i) => (i === editingText ? { ...l, text, style } : l)));
                }
                setEditingText(null);
              }}
            />
          )}
        </div>
      )}
    </AppShell>
  );
}

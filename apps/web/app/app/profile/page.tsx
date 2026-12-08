"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { absUrl, api, fileToBase64, money, session, type Profile, type StorySticker, type TextLayer } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, UserAvatar, useAuth } from "@/components/app-shell";
import {
  OVERLAY_EMOJIS,
  OverlayCanvasEditor,
  TextEditorDialog,
} from "@/components/overlay-tools";

export default function MyProfilePage() {
  const router = useRouter();
  const { user, token, loading, refresh: refreshMe } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bio, setBio] = useState("");
  const [publicUsername, setPublicUsername] = useState("");
  const [accountType, setAccountType] = useState<"influencer" | "brand" | "both">("influencer");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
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
      setPublicUsername((p.user.handle ?? "").replace(/^@+/, ""));
      setAccountType((p.user.accountType as "influencer" | "brand" | "both") ?? "influencer");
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

  async function saveSettings() {
    if (!token) return;
    setBusy(true);
    try {
      await api.updateMe(token, {
        handle: publicUsername.trim().replace(/^@+/, ""),
        bio: bio.trim().slice(0, 300),
        accountType,
      });
      setSettingsOpen(false);
      await Promise.all([refresh(), refreshMe()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your settings.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    if (!token) return;
    setBusy(true);
    try {
      await api.changePassword(token, { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      window.alert("Password updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset your password.");
    } finally {
      setBusy(false);
    }
  }

  function openSettings() {
    if (!profile) return;
    setPublicUsername((profile.user.handle ?? "").replace(/^@+/, ""));
    setBio(profile.user.bio ?? "");
    setAccountType((profile.user.accountType as "influencer" | "brand" | "both") ?? "influencer");
    setCurrentPassword("");
    setNewPassword("");
    setSettingsOpen(true);
  }

  function logout() {
    session.clear();
    router.push("/");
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

          <div className="mt-5 flex items-center gap-2">
            <h1 className="text-2xl font-bold text-white">@{profile.user.handle}</h1>
            <button
              onClick={openSettings}
              aria-label="Open settings"
              title="Settings"
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 text-zinc-300 transition hover:bg-white/5 hover:text-white"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7Z" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.4-1.7 1.7 1.7 0 0 0-1.3.2 1.7 1.7 0 0 0-.6.5l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H2.9a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.7-1.4 1.7 1.7 0 0 0-.2-1.3 1.7 1.7 0 0 0-.5-.6l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V2.9a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1.4 1.7 1.7 1.7 0 0 0 1.3-.2 1.7 1.7 0 0 0 .6-.5l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 .6 1 1.7 1.7 0 0 0 1.1.4h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.7 1.4Z" />
              </svg>
            </button>
          </div>
          <p className="mt-1 text-[11px] uppercase tracking-wide text-zinc-500">
            {profile.user.accountType === "brand"
              ? "Brand"
              : profile.user.accountType === "both"
              ? "Influencer + Brand"
              : "Influencer"}
          </p>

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

          <Link href="/app/wallet" className="mt-6 block rounded-2xl border border-white/10 bg-white/5 p-5 transition hover:border-emerald-400/40 hover:bg-white/10">
            <p className="text-sm text-zinc-500">OC wallet</p>
            <p className="text-2xl font-black text-emerald-400">{money(user?.balanceCents ?? 0)}</p>
            <p className="mt-2 text-xs font-semibold text-emerald-300">Tap to open wallet →</p>
          </Link>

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
                {p.mediaType === "video" ? (
                  <video src={absUrl(p.imageUrl) ?? undefined} className="aspect-square w-full rounded-md object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={absUrl(p.imageUrl) ?? ""} alt={p.caption} className="aspect-square w-full rounded-md object-cover" />
                )}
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

          {settingsOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
              <div className="w-full max-w-md rounded-2xl border border-white/10 bg-zinc-900 p-6">
                <h3 className="text-lg font-bold text-white">Settings</h3>
                <div className="mt-4 space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-sm text-zinc-300">Public username</span>
                    <input
                      value={publicUsername}
                      onChange={(e) =>
                        setPublicUsername(e.target.value.replace(/\s+/g, "").toLowerCase().replace(/^@+/, ""))
                      }
                      placeholder="your.public-name"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm text-zinc-300">Bio</span>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={3}
                      placeholder="Tell clients what you do…"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm text-zinc-300">Account type</span>
                    <select
                      value={accountType}
                      onChange={(e) => setAccountType(e.target.value as "influencer" | "brand" | "both")}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white outline-none focus:border-emerald-400/60"
                    >
                      <option value="influencer">Influencer</option>
                      <option value="brand">Brand</option>
                      <option value="both">Influencer + Brand</option>
                    </select>
                  </label>
                  <p className="text-xs text-zinc-500">Shown as @{publicUsername || "username"} and never as your email.</p>
                  <div className="flex gap-3">
                    <button
                      onClick={saveSettings}
                      disabled={busy}
                      className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
                    >
                      Save profile
                    </button>
                    <button
                      onClick={() => setSettingsOpen(false)}
                      className="rounded-xl border border-white/15 px-6 py-2.5 text-zinc-300 transition hover:bg-white/5"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className="my-5 border-t border-white/10" />

                <div className="space-y-3">
                  <label className="block">
                    <span className="mb-1 block text-sm text-zinc-300">Current password</span>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm text-zinc-300">New password</span>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
                    />
                  </label>
                  <button
                    onClick={resetPassword}
                    disabled={busy}
                    className="w-full rounded-xl border border-white/15 py-2.5 text-zinc-200 transition hover:bg-white/5 disabled:opacity-50"
                  >
                    Reset password
                  </button>
                  <button
                    onClick={logout}
                    className="w-full rounded-xl bg-red-500/90 py-2.5 font-bold text-white transition hover:bg-red-400"
                  >
                    Log out
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}

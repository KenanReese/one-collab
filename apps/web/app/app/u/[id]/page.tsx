"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { absUrl, api, type Profile } from "@/lib/api";
import { AppShell, ErrorNote, Spinner, UserAvatar, useAuth } from "@/components/app-shell";

export default function UserProfilePage() {
  return (
    <Suspense>
      <UserProfileInner />
    </Suspense>
  );
}

function UserProfileInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, token, loading } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setProfile(await api.profile(token, id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this profile.");
    }
  }, [token, id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (profile?.isMe) router.replace("/app/profile");
  }, [profile?.isMe, router]);

  async function toggleFollow() {
    if (!token || !profile) return;
    try {
      const updated = profile.isFollowing ? await api.unfollow(token, id) : await api.follow(token, id);
      setProfile(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update follow.");
    }
  }

  return (
    <AppShell user={user}>
      {loading || !profile ? (
        <>
          <ErrorNote message={error} />
          <Spinner />
        </>
      ) : (
        <div className="mx-auto max-w-2xl">
          <ErrorNote message={error} />
          <div className="flex items-center gap-8">
            <UserAvatar user={profile.user} size={96} />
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
          {!!profile.user.bio && <p className="mt-3 text-zinc-200">{profile.user.bio}</p>}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={toggleFollow}
              className={`rounded-xl px-6 py-2.5 font-bold transition ${
                profile.isFollowing
                  ? "border border-white/15 text-zinc-300 hover:bg-white/5"
                  : "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
              }`}
            >
              {profile.isFollowing ? "Following" : "Follow"}
            </button>
            <button
              onClick={() => router.push(`/app/messages?user=${profile.user.id}`)}
              className="rounded-xl border border-white/15 px-6 py-2.5 font-semibold text-zinc-200 transition hover:bg-white/5"
            >
              Message
            </button>
            <button
              onClick={() => router.push(`/app/collabs?book=${encodeURIComponent(profile.user.email)}`)}
              className="rounded-xl bg-emerald-400/15 px-6 py-2.5 font-bold text-emerald-300 transition hover:bg-emerald-400/25"
            >
              Book a collab
            </button>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-1.5">
            {profile.posts.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={p.id}
                src={absUrl(p.imageUrl) ?? ""}
                alt={p.caption}
                className="aspect-square w-full rounded-md object-cover"
              />
            ))}
          </div>
          {profile.posts.length === 0 && <p className="mt-8 text-center text-zinc-500">No posts yet.</p>}
        </div>
      )}
    </AppShell>
  );
}

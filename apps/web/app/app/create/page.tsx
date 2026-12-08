"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, ErrorNote, Spinner, useAuth } from "@/components/app-shell";
import { api, fileToBase64 } from "@/lib/api";

type SelectedMedia = { file: File; previewUrl: string; mediaType: "image" | "video" };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"];

export default function CreatePostPage() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [media, setMedia] = useState<SelectedMedia | null>(null);
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (media) URL.revokeObjectURL(media.previewUrl);
    };
  }, [media]);

  function chooseFile(file: File | undefined) {
    if (!file) return;
    const mediaType = IMAGE_TYPES.includes(file.type)
      ? "image"
      : VIDEO_TYPES.includes(file.type)
        ? "video"
        : null;
    if (!mediaType) {
      setError("Choose a JPEG, PNG, or WebP image, or an MP4, MOV, or WebM video.");
      return;
    }
    const maxBytes = (mediaType === "video" ? 40 : 8) * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(`File too large (max ${mediaType === "video" ? 40 : 8} MB).`);
      return;
    }
    setError(null);
    setMedia({ file, previewUrl: URL.createObjectURL(file), mediaType });
  }

  async function sharePost() {
    if (!token || !media) return;
    setBusy(true);
    setError(null);
    try {
      await api.createPost(token, { imageBase64: await fileToBase64(media.file), caption });
      URL.revokeObjectURL(media.previewUrl);
      setMedia(null);
      setCaption("");
      router.replace("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share the post.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell user={user}>
      {loading || !user || !token ? (
        <Spinner />
      ) : (
        <div className="mx-auto max-w-xl">
          <h1 className="text-2xl font-bold text-white">Create a post</h1>
          <p className="mt-1 text-sm text-zinc-400">Share an image or video with the community.</p>
          <ErrorNote message={error} />

          <div className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-6">
            {media ? (
              media.mediaType === "video" ? (
                <video src={media.previewUrl} controls playsInline className="max-h-[65vh] w-full rounded-xl bg-black object-contain" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.previewUrl} alt="Post preview" className="max-h-[65vh] w-full rounded-xl object-contain" />
              )
            ) : (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="grid aspect-square w-full place-items-center rounded-xl border border-dashed border-white/20 text-center text-zinc-300 transition hover:border-emerald-400/60 hover:bg-white/5"
              >
                <span>
                  <span className="mb-2 block text-4xl text-emerald-400">+</span>
                  Choose an image or video
                  <span className="mt-1 block text-xs text-zinc-500">Images up to 8 MB · videos up to 40 MB</span>
                </span>
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
              hidden
              onChange={(event) => {
                chooseFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            {media && (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="text-sm font-semibold text-emerald-300 hover:text-emerald-200"
              >
                Change file
              </button>
            )}
            <textarea
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              rows={3}
              placeholder="Write a caption…"
              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-3 text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
            />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={sharePost}
                disabled={!media || busy}
                className="flex-1 rounded-xl bg-emerald-400 py-3 font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Sharing…" : "Share post"}
              </button>
              <button
                type="button"
                onClick={() => router.push("/app")}
                disabled={busy}
                className="rounded-xl border border-white/15 px-5 text-zinc-300 transition hover:bg-white/5 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

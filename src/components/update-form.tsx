"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { VIDEO_MAX_BYTES, validateMediaFile } from "@/lib/media";
import { UPDATE_BODY_MAX, UPDATE_TITLE_MAX } from "@/lib/limits";
import type { UpdatePost } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { LinkPreviewCard } from "./link-preview-card";

export function UpdateForm({ existing }: { existing?: UpdatePost | null }) {
  const { user, demoMode, saveUpdate, previewUpdateLink, loadUpdate } = useChuurch();
  const router = useRouter();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [linkUrl, setLinkUrl] = useState(existing?.link_url ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [preview, setPreview] = useState(existing ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!existing?.id) return;
    void loadUpdate(existing.id).then((next) => {
      if (!next) return;
      setTitle(next.title);
      setBody(next.body);
      setLinkUrl(next.link_url ?? "");
      setPreview(next);
    });
  }, [existing?.id, loadUpdate]);

  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  if (!demoMode && !user) {
    return (
      <div className="feed-shell pt-8">
        <h1 className="text-2xl font-semibold">{existing ? "Edit update" : "New update"}</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">Sign in as an admin to write updates.</p>
      </div>
    );
  }

  if (user?.role !== "admin") {
    return (
      <div className="feed-shell pt-8">
        <h1 className="text-2xl font-semibold">{existing ? "Edit update" : "New update"}</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">Only admins can publish updates.</p>
      </div>
    );
  }

  return (
    <div className="feed-shell pt-8">
      <h1 className="text-2xl font-semibold">{existing ? "Edit update" : "New update"}</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Title, a short note, an optional link, and an optional MP4 up to {Math.round(VIDEO_MAX_BYTES / (1024 * 1024))} MB.
      </p>

      <form
        className="mt-6 flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const id = await saveUpdate({
              id: existing?.id,
              title,
              body,
              linkUrl,
              file,
              removeVideo,
            });
            router.push(id ? `/updates/${id}` : "/updates");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not save that update.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="flex flex-col gap-2 text-sm">
          Title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={UPDATE_TITLE_MAX}
            className="field"
            placeholder="What did you see?"
          />
        </label>

        <label className="flex flex-col gap-2 text-sm">
          Note
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={UPDATE_BODY_MAX}
            rows={7}
            className="w-full resize-y rounded-[4px] border border-[var(--line)] bg-[var(--bg-elev)] px-3 py-2 text-sm"
            placeholder="A few sentences on how it affects the projects."
          />
        </label>

        <label className="flex flex-col gap-2 text-sm">
          Link (optional)
          <input
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            onBlur={() => {
              const trimmed = linkUrl.trim();
              if (!trimmed) {
                setPreview(null);
                return;
              }
              void previewUpdateLink(trimmed).then((next) => {
                setPreview({
                  id: existing?.id ?? "preview",
                  author_id: user.id,
                  title,
                  body,
                  link_url: trimmed,
                  link_title: next.title,
                  link_image: next.image,
                  link_site_name: next.siteName,
                  media_url: null,
                  mime_type: null,
                  score: 0,
                  upvotes: 0,
                  downvotes: 0,
                  comment_count: 0,
                  created_at: new Date().toISOString(),
                  updated_at: null,
                });
              });
            }}
            className="field"
            placeholder="https://"
          />
        </label>

        {preview?.link_url ? <LinkPreviewCard update={preview} /> : null}

        <label className="flex flex-col gap-2 text-sm">
          Video clip (optional MP4)
          <input
            type="file"
            accept=".mp4,video/mp4"
            onChange={(event) => {
              const next = event.target.files?.[0] ?? null;
              setFile(next);
              setRemoveVideo(false);
              if (!next) return;
              const result = validateMediaFile(next);
              if (!result.ok) setError(result.error);
              else if (result.mediaType !== "video") setError("Updates can attach an MP4 clip only.");
              else setError(null);
            }}
          />
        </label>

        {filePreview ? (
          <video src={filePreview} className="w-full rounded-[4px] border border-[var(--line)]" controls muted loop playsInline />
        ) : existing?.media_url && !removeVideo ? (
          <div className="flex flex-col gap-2">
            <video src={existing.media_url} className="w-full rounded-[4px] border border-[var(--line)]" controls muted loop playsInline />
            <button type="button" className="ghost-btn h-10 self-start px-4 text-sm" onClick={() => setRemoveVideo(true)}>
              Remove video
            </button>
          </div>
        ) : null}

        {error ? <p className="text-sm text-[var(--text-2)]">{error}</p> : null}

        <button type="submit" disabled={busy} className="gold-cta h-11 px-5 text-sm font-semibold disabled:opacity-60">
          {busy ? "Saving…" : existing ? "Save update" : "Publish update"}
        </button>
      </form>
    </div>
  );
}

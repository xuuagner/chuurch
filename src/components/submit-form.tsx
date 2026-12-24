"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ACCEPT_ATTRIBUTE, validateMediaFile } from "@/lib/media";
import { TAGS, type Tag } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";

export function SubmitForm() {
  const { demoMode, user, submitPost } = useChuurch();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState<Tag>("Classic");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const validation = file ? validateMediaFile(file) : null;

  const pickFile = (next: File | null) => {
    setFile(next);
    setError(null);
    if (!next) return;
    const result = validateMediaFile(next);
    if (!result.ok) setError(result.error);
    else if (result.mediaType === "video") setTag("Video");
  };

  if (!demoMode && !user) {
    return (
      <div className="feed-shell pt-8">
        <h1 className="text-2xl font-semibold">Submit a meme</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">Sign in to upload JPG, PNG, GIF, WebP, or MP4.</p>
        <button
          type="button"
          className="silver-cta mt-5 h-11 rounded-full px-5 text-sm font-semibold"
          onClick={() => router.push("/login")}
        >
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="feed-shell pt-8">
      <h1 className="text-2xl font-semibold">Submit a meme</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        JPG, PNG, GIF, WebP up to 10 MB. MP4 up to 25 MB.
      </p>

      <form
        className="mt-6 flex flex-col gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!file) {
            setError("Choose a file first.");
            return;
          }
          setBusy(true);
          setError(null);
          try {
            const id = await submitPost({ title, tag, file });
            router.push(id ? `/post/${id}` : "/");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not submit.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label
          className={`flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-8 text-center ${
            dragOver ? "border-[var(--text-2)] bg-[var(--bg-elev)]" : "border-[var(--line)] bg-[var(--bg-card)]"
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragOver(false);
            pickFile(event.dataTransfer.files[0] ?? null);
          }}
        >
          <input
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          />
          <span className="text-sm text-[var(--text-2)]">Drop a meme here or tap to browse</span>
          <span className="mt-2 text-xs text-[var(--muted)]">Images and MP4 video are both allowed</span>
        </label>

        {preview && validation?.ok ? (
          validation.mediaType === "video" ? (
            <video src={preview} className="w-full rounded-2xl border border-[var(--line)]" controls muted loop playsInline />
          ) : (
            <img src={preview} alt="Preview" className="w-full rounded-2xl border border-[var(--line)]" />
          )
        ) : null}

        <label className="flex flex-col gap-2 text-sm">
          Title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={140}
            className="h-11 rounded-xl border border-[var(--line)] bg-[var(--bg-elev)] px-3"
            placeholder="Give it a title"
          />
        </label>

        <label className="flex flex-col gap-2 text-sm">
          Tag
          <select
            value={tag}
            onChange={(event) => setTag(event.target.value as Tag)}
            className="h-11 rounded-xl border border-[var(--line)] bg-[var(--bg-elev)] px-3"
          >
            {TAGS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        {error ? <p className="text-sm text-[var(--text-2)]">{error}</p> : null}

        <button type="submit" disabled={busy} className="silver-cta h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-60">
          {busy ? "Posting…" : "Post meme"}
        </button>
      </form>
    </div>
  );
}

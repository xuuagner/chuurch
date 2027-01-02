"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { POST_TITLE_MAX } from "@/lib/limits";
import { ACCEPT_ATTRIBUTE, validateMediaFile } from "@/lib/media";
import {
  emptySubmitFormFields,
  submitFormFieldsAfterAttempt,
  SUBMIT_FORM_DEFAULT_TAG,
} from "@/lib/submit-form";
import { TAGS, type Tag } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";

export function SubmitForm() {
  const { demoMode, user, submitPost } = useChuurch();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState<Tag>(SUBMIT_FORM_DEFAULT_TAG);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const resetForm = () => {
    const cleared = emptySubmitFormFields();
    setTitle(cleared.title);
    setTag(cleared.tag);
    setFile(cleared.file);
    setError(cleared.error);
    setDragOver(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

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
          className="gold-cta mt-5 h-11 px-5 text-sm font-semibold"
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
            resetForm();
            router.push(id ? `/post/${id}` : "/");
          } catch (err) {
            const kept = submitFormFieldsAfterAttempt(false, {
              title,
              tag,
              file,
              error: err instanceof Error ? err.message : "Could not submit.",
            });
            setTitle(kept.title);
            setTag(kept.tag);
            setFile(kept.file);
            setError(kept.error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label
          className={`flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-[4px] border border-dashed px-4 py-8 text-center ${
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
            ref={fileInputRef}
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
            <video src={preview} className="w-full rounded-[4px] border border-[var(--line)]" controls muted loop playsInline />
          ) : (
            <img src={preview} alt="Preview" className="w-full rounded-[4px] border border-[var(--line)]" />
          )
        ) : null}

        <label className="flex flex-col gap-2 text-sm">
          Title
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={POST_TITLE_MAX}
            className="field"
            placeholder="Give it a title"
          />
        </label>

        <label className="flex flex-col gap-2 text-sm">
          Tag
          <select
            value={tag}
            onChange={(event) => setTag(event.target.value as Tag)}
            className="field"
          >
            {TAGS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        {error ? <p className="text-sm text-[var(--text-2)]">{error}</p> : null}

        <button type="submit" disabled={busy} className="gold-cta h-11 px-5 text-sm font-semibold disabled:opacity-60">
          {busy ? "Posting…" : "Post meme"}
        </button>
      </form>
    </div>
  );
}

"use client";

import { useState } from "react";
import { downloadOriginalMedia } from "@/lib/download";
import { downloadFilename } from "@/lib/media";

export function DownloadButton({
  src,
  title,
  mimeType,
}: {
  src: string;
  title: string;
  mimeType: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      className="card-action"
      aria-label={failed ? "Download failed. Try again" : "Download original file"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        setFailed(false);
        try {
          await downloadOriginalMedia(src, downloadFilename(title, src, mimeType));
        } catch {
          setFailed(true);
          window.setTimeout(() => setFailed(false), 2000);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Saving…" : failed ? "Failed" : "Download"}
    </button>
  );
}

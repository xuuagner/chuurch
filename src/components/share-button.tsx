"use client";

import { useState } from "react";
import { sharePostLink } from "@/lib/share";

export function ShareButton({
  postId,
  title,
  path,
}: {
  postId: string;
  title: string;
  path?: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "shared">("idle");

  return (
    <button
      type="button"
      className="card-action"
      aria-label={status === "copied" ? "Link copied" : "Share post"}
      onClick={async () => {
        const result = await sharePostLink({ postId, title, path });
        if (result === "copied" || result === "prompted") {
          setStatus("copied");
          window.setTimeout(() => setStatus("idle"), 1500);
          return;
        }
        if (result === "shared") {
          setStatus("shared");
          window.setTimeout(() => setStatus("idle"), 1500);
        }
      }}
    >
      <span aria-live="polite">{status === "copied" ? "Copied" : status === "shared" ? "Shared" : "Share"}</span>
    </button>
  );
}

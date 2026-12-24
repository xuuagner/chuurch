"use client";

import { useState } from "react";

export function ShareButton({ postId }: { postId: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm"
      onClick={async () => {
        const url = `${window.location.origin}/post/${postId}`;
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy this link", url);
        }
      }}
    >
      {copied ? "Copied" : "Share"}
    </button>
  );
}

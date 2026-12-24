"use client";

import { useRef, useState } from "react";

export function MediaPlayer({
  src,
  mediaType,
  title,
}: {
  src: string;
  mediaType: "image" | "video";
  title: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  if (mediaType === "image") {
    return (
      <img
        src={src}
        alt={title}
        className="mx-auto block h-auto max-h-[52vh] w-full max-w-full bg-[var(--bg)] object-contain"
      />
    );
  }

  return (
    <div className="relative bg-black">
      <video
        ref={videoRef}
        src={src}
        className="mx-auto block h-auto max-h-[52vh] w-full max-w-full object-contain"
        autoPlay
        muted={muted}
        loop
        playsInline
        controls
        preload="metadata"
      />
      <button
        type="button"
        className="absolute right-3 top-3 rounded-full border border-[var(--line)] bg-[rgba(5,5,7,0.78)] px-3 py-1.5 text-xs font-medium text-[var(--text)]"
        onClick={() => {
          const next = !muted;
          setMuted(next);
          if (videoRef.current) videoRef.current.muted = next;
        }}
      >
        {muted ? "Unmute" : "Mute"}
      </button>
    </div>
  );
}

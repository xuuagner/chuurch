"use client";

import { useEffect, useRef, useState } from "react";
import { shouldPlayVisibleVideo, VIDEO_AUTOPLAY_THRESHOLD } from "@/lib/media";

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

  useEffect(() => {
    if (mediaType !== "video") return;
    const video = videoRef.current;
    if (!video) return;

    const syncPlayback = (ratio: number) => {
      if (shouldPlayVisibleVideo(ratio)) {
        void video.play().catch(() => {
          // Autoplay can be blocked until the user interacts with the page.
        });
      } else {
        video.pause();
      }
    };

    if (typeof IntersectionObserver === "undefined") {
      syncPlayback(1);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        syncPlayback(entry?.intersectionRatio ?? 0);
      },
      { threshold: VIDEO_AUTOPLAY_THRESHOLD },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [mediaType, src]);

  if (mediaType === "image") {
    return (
      <img
        src={src}
        alt={title}
        loading="lazy"
        decoding="async"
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

"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  getFeedMuted,
  getServerFeedMuted,
  hydrateFeedMutedPreference,
  playFeedVideo,
  reportFeedVideoVisibility,
  setFeedMuted,
  subscribeFeedMuted,
  unregisterFeedVideo,
} from "@/lib/feed-playback";
import {
  shouldLoadNearbyVideo,
  shouldPlayVisibleVideo,
  VIDEO_AUTOPLAY_THRESHOLD,
  VIDEO_LOAD_ROOT_MARGIN,
} from "@/lib/media";

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10v4h3l4 3V7L7 10H4z" />
      {muted ? (
        <>
          <path d="M16 9l5 6" />
          <path d="M21 9l-5 6" />
        </>
      ) : (
        <>
          <path d="M16 9.5a4 4 0 0 1 0 5" />
          <path d="M18.5 7a7 7 0 0 1 0 10" />
        </>
      )}
    </svg>
  );
}

export function MediaPlayer({
  src,
  mediaType,
  title,
  playbackId,
}: {
  src: string;
  mediaType: "image" | "video";
  title: string;
  playbackId?: string;
}) {
  const generatedId = useId();
  const videoId = playbackId ?? generatedId;
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ratioRef = useRef(0);
  const nearbyRef = useRef(false);
  const [nearby, setNearby] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<string | null>(null);
  const muted = useSyncExternalStore(subscribeFeedMuted, getFeedMuted, getServerFeedMuted);

  useEffect(() => {
    hydrateFeedMutedPreference();
  }, []);

  useEffect(() => {
    nearbyRef.current = nearby;
  }, [nearby]);

  useEffect(() => {
    if (mediaType !== "video") return;
    const frame = frameRef.current;
    if (!frame) return;

    const play = () => {
      const video = videoRef.current;
      if (!video || !shouldPlayVisibleVideo(ratioRef.current)) return;
      void playFeedVideo(video, getFeedMuted());
    };
    const pause = () => {
      videoRef.current?.pause();
    };

    if (typeof IntersectionObserver === "undefined") {
      const frameId = window.requestAnimationFrame(() => {
        nearbyRef.current = true;
        setNearby(true);
        ratioRef.current = 1;
        reportFeedVideoVisibility(videoId, 1, play, pause);
      });
      return () => {
        window.cancelAnimationFrame(frameId);
        unregisterFeedVideo(videoId);
      };
    }

    const loadObserver = new IntersectionObserver(
      (entries) => {
        const nextNearby = shouldLoadNearbyVideo(Boolean(entries[0]?.isIntersecting));
        nearbyRef.current = nextNearby;
        setNearby(nextNearby);
      },
      { rootMargin: VIDEO_LOAD_ROOT_MARGIN, threshold: 0 },
    );

    const playObserver = new IntersectionObserver(
      (entries) => {
        const ratio = entries[0]?.intersectionRatio ?? 0;
        ratioRef.current = ratio;
        if (!nearbyRef.current) {
          unregisterFeedVideo(videoId);
          return;
        }
        reportFeedVideoVisibility(videoId, ratio, play, pause);
      },
      { threshold: [0, 0.25, VIDEO_AUTOPLAY_THRESHOLD, 0.75, 1] },
    );

    loadObserver.observe(frame);
    playObserver.observe(frame);
    return () => {
      loadObserver.disconnect();
      playObserver.disconnect();
      unregisterFeedVideo(videoId);
    };
  }, [mediaType, videoId]);

  useEffect(() => {
    if (mediaType !== "video") return;

    const play = () => {
      const video = videoRef.current;
      if (!video || !shouldPlayVisibleVideo(ratioRef.current)) return;
      void playFeedVideo(video, getFeedMuted());
    };
    const pause = () => {
      videoRef.current?.pause();
    };

    if (!nearby) {
      unregisterFeedVideo(videoId);
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    reportFeedVideoVisibility(videoId, ratioRef.current, play, pause);
  }, [mediaType, nearby, src, videoId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
  }, [muted, nearby]);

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
    <div
      ref={frameRef}
      className="relative bg-black"
      style={aspectRatio ? { aspectRatio } : { minHeight: "12rem" }}
    >
      <video
        ref={videoRef}
        src={nearby ? src : undefined}
        className="mx-auto block h-auto max-h-[52vh] w-full max-w-full object-contain"
        muted={muted}
        loop
        playsInline
        controls
        preload={nearby ? "metadata" : "none"}
        aria-label={title}
        onLoadedMetadata={(event) => {
          const video = event.currentTarget;
          if (video.videoWidth > 0 && video.videoHeight > 0) {
            setAspectRatio(`${video.videoWidth} / ${video.videoHeight}`);
          }
        }}
      />
      {nearby ? (
        <button
          type="button"
          className="unmute-btn"
          aria-label={muted ? "Unmute video" : "Mute video"}
          aria-pressed={!muted}
          onClick={() => {
            const nextMuted = !getFeedMuted();
            setFeedMuted(nextMuted);
            const video = videoRef.current;
            if (!video) return;
            video.muted = nextMuted;
            if (!nextMuted && shouldPlayVisibleVideo(ratioRef.current)) {
              void playFeedVideo(video, false);
            }
          }}
        >
          <SpeakerIcon muted={muted} />
          <span>{muted ? "Unmute" : "Mute"}</span>
        </button>
      ) : null}
    </div>
  );
}

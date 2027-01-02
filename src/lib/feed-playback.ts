import {
  FEED_MUTE_STORAGE_KEY,
  pickActiveVideoId,
  readFeedMutedPreference,
  writeFeedMutedPreference,
} from "./media";

type FeedVideoEntry = {
  id: string;
  ratio: number;
  play: () => void;
  pause: () => void;
};

const videos = new Map<string, FeedVideoEntry>();
const muteListeners = new Set<() => void>();

let feedMuted = true;
let muteHydrated = false;

function notifyMuteListeners() {
  for (const listener of muteListeners) listener();
}

function reconcilePlayback() {
  const activeId = pickActiveVideoId(
    [...videos.values()].map((entry) => ({ id: entry.id, ratio: entry.ratio })),
  );
  for (const entry of videos.values()) {
    if (entry.id === activeId) entry.play();
    else entry.pause();
  }
}

export function reportFeedVideoVisibility(
  id: string,
  ratio: number,
  play: () => void,
  pause: () => void,
) {
  videos.set(id, { id, ratio, play, pause });
  reconcilePlayback();
}

export function unregisterFeedVideo(id: string) {
  const existing = videos.get(id);
  videos.delete(id);
  existing?.pause();
  reconcilePlayback();
}

export function hydrateFeedMutedPreference() {
  if (muteHydrated || typeof window === "undefined") return;
  muteHydrated = true;
  try {
    feedMuted = readFeedMutedPreference(window.sessionStorage.getItem(FEED_MUTE_STORAGE_KEY));
  } catch {
    feedMuted = true;
  }
  notifyMuteListeners();
}

export function getFeedMuted(): boolean {
  return feedMuted;
}

export function getServerFeedMuted(): boolean {
  return true;
}

export function setFeedMuted(next: boolean) {
  hydrateFeedMutedPreference();
  if (feedMuted === next) return;
  feedMuted = next;
  try {
    window.sessionStorage.setItem(FEED_MUTE_STORAGE_KEY, writeFeedMutedPreference(next));
  } catch {
    // Session storage can be blocked; keep the in-memory preference.
  }
  notifyMuteListeners();
}

export function subscribeFeedMuted(listener: () => void) {
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

export async function playFeedVideo(video: HTMLVideoElement, wantMuted: boolean): Promise<boolean> {
  video.muted = wantMuted;
  try {
    await video.play();
    return video.muted;
  } catch {
    if (!wantMuted) {
      video.muted = true;
      try {
        await video.play();
      } catch {
        // Autoplay can still be blocked until the visitor interacts.
      }
    }
    return true;
  }
}

export function resetFeedPlaybackForTests() {
  videos.clear();
  muteListeners.clear();
  feedMuted = true;
  muteHydrated = false;
}

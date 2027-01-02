import type { MediaType } from "./types";

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4"] as const;
export const ALLOWED_MIME_TYPES = [...IMAGE_MIME_TYPES, ...VIDEO_MIME_TYPES] as const;

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024;

export const ACCEPT_ATTRIBUTE = ".jpg,.jpeg,.png,.gif,.webp,.mp4,image/jpeg,image/png,image/gif,image/webp,video/mp4";

const EXTENSION_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  mp4: "video/mp4",
};

export type MediaValidationInput = {
  name: string;
  type: string;
  size: number;
};

export type MediaValidationResult =
  | { ok: true; mimeType: string; mediaType: MediaType }
  | { ok: false; error: string };

export function mimeFromName(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_MIME[ext] ?? null;
}

export function resolveMimeType(file: MediaValidationInput): string {
  if (file.type && ALLOWED_MIME_TYPES.includes(file.type as (typeof ALLOWED_MIME_TYPES)[number])) {
    return file.type;
  }
  return mimeFromName(file.name) ?? file.type;
}

export function validateMediaFile(file: MediaValidationInput): MediaValidationResult {
  const mimeType = resolveMimeType(file);
  const isImage = IMAGE_MIME_TYPES.includes(mimeType as (typeof IMAGE_MIME_TYPES)[number]);
  const isVideo = VIDEO_MIME_TYPES.includes(mimeType as (typeof VIDEO_MIME_TYPES)[number]);

  if (!isImage && !isVideo) {
    return {
      ok: false,
      error: "Use JPG, PNG, GIF, WebP, or MP4.",
    };
  }

  if (isImage && file.size > IMAGE_MAX_BYTES) {
    return { ok: false, error: "Images must be 10 MB or smaller." };
  }

  if (isVideo && file.size > VIDEO_MAX_BYTES) {
    return { ok: false, error: "MP4 videos must be 25 MB or smaller." };
  }

  if (file.size <= 0) {
    return { ok: false, error: "That file looks empty." };
  }

  return {
    ok: true,
    mimeType,
    mediaType: isVideo ? "video" : "image",
  };
}

export const VIDEO_AUTOPLAY_THRESHOLD = 0.5;
export const VIDEO_LOAD_ROOT_MARGIN = "320px 0px";
export const FEED_MUTE_STORAGE_KEY = "chuurch-feed-muted";

export function shouldPlayVisibleVideo(
  intersectionRatio: number,
  threshold = VIDEO_AUTOPLAY_THRESHOLD,
): boolean {
  return intersectionRatio >= threshold;
}

export function shouldLoadNearbyVideo(isIntersecting: boolean): boolean {
  return isIntersecting;
}

export type VisibleVideoCandidate = {
  id: string;
  ratio: number;
};

export function pickActiveVideoId(
  candidates: VisibleVideoCandidate[],
  threshold = VIDEO_AUTOPLAY_THRESHOLD,
): string | null {
  let best: VisibleVideoCandidate | null = null;
  for (const candidate of candidates) {
    if (!shouldPlayVisibleVideo(candidate.ratio, threshold)) continue;
    if (!best || candidate.ratio > best.ratio) best = candidate;
  }
  return best?.id ?? null;
}

export function readFeedMutedPreference(stored: string | null | undefined): boolean {
  return stored !== "0";
}

export function writeFeedMutedPreference(muted: boolean): "0" | "1" {
  return muted ? "1" : "0";
}

export function extensionFromMediaUrl(mediaUrl: string): string | null {
  const cleaned = mediaUrl.trim().split("#")[0]?.split("?")[0] ?? "";
  const ext = cleaned.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "jpeg") return "jpg";
  if (EXTENSION_MIME[ext]) return ext;
  return null;
}

export function downloadFilename(title: string, mediaUrl: string, mimeType: string): string {
  const fromMime = extensionForMime(mimeType);
  const ext = fromMime !== "bin" ? fromMime : (extensionFromMediaUrl(mediaUrl) ?? "bin");
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${slug || "chuurch-post"}.${ext}`;
}

export function postPermalink(origin: string, postId: string): string {
  return `${origin.replace(/\/+$/, "")}/post/${encodeURIComponent(postId)}`;
}

export function canUseNativeShare(
  share: unknown,
  canShare?: ((data: { url: string; title?: string }) => boolean) | undefined,
  data?: { url: string; title?: string },
): boolean {
  if (typeof share !== "function") return false;
  if (typeof canShare === "function" && data) {
    try {
      return canShare(data);
    } catch {
      return false;
    }
  }
  return true;
}

export function extensionForMime(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/gif":
      return "gif";
    case "image/webp":
      return "webp";
    case "video/mp4":
      return "mp4";
    default:
      return "bin";
  }
}

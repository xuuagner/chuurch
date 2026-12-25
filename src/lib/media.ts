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

export function shouldPlayVisibleVideo(
  intersectionRatio: number,
  threshold = VIDEO_AUTOPLAY_THRESHOLD,
): boolean {
  return intersectionRatio >= threshold;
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

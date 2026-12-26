export const AVATAR_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_ACCEPT_ATTRIBUTE =
  ".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif";
export const AVATARS_PUBLIC_OBJECT_PREFIX = "/storage/v1/object/public/avatars/";

const EXTENSION_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export type AvatarValidationInput = {
  name: string;
  type: string;
  size: number;
};

export type AvatarValidationResult =
  | { ok: true; mimeType: (typeof AVATAR_MIME_TYPES)[number]; extension: string }
  | { ok: false; error: string };

export function mimeFromAvatarName(name: string): string | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_MIME[ext] ?? null;
}

export function resolveAvatarMimeType(file: AvatarValidationInput): string {
  if (file.type && AVATAR_MIME_TYPES.includes(file.type as (typeof AVATAR_MIME_TYPES)[number])) {
    return file.type;
  }
  return mimeFromAvatarName(file.name) ?? file.type;
}

export function extensionForAvatarMime(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}

export function validateAvatarFile(file: AvatarValidationInput): AvatarValidationResult {
  const mimeType = resolveAvatarMimeType(file);
  if (!AVATAR_MIME_TYPES.includes(mimeType as (typeof AVATAR_MIME_TYPES)[number])) {
    return { ok: false, error: "Use JPG, PNG, WebP, or GIF." };
  }
  if (file.size <= 0) {
    return { ok: false, error: "That file looks empty." };
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return { ok: false, error: "Profile pictures must be 2 MB or smaller." };
  }
  return {
    ok: true,
    mimeType: mimeType as (typeof AVATAR_MIME_TYPES)[number],
    extension: extensionForAvatarMime(mimeType),
  };
}

export function avatarObjectPath(userId: string, mimeType: string): string {
  return `${userId}/avatar.${extensionForAvatarMime(mimeType)}`;
}

export function avatarMonogram(handle: string | null | undefined): string {
  const trimmed = (handle ?? "").trim();
  if (!trimmed) return "?";
  return trimmed.slice(0, 1).toUpperCase();
}

function decodePath(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isUnsafeObjectPath(objectPath: string): boolean {
  return (
    objectPath.length === 0 ||
    objectPath.includes("..") ||
    objectPath.startsWith("/") ||
    objectPath.includes("\\")
  );
}

export function extractAvatarStoragePath(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;

  const cleaned = avatarUrl.trim().split("#")[0]?.split("?")[0] ?? "";
  if (!cleaned) return null;

  const markerIndex = cleaned.indexOf(AVATARS_PUBLIC_OBJECT_PREFIX);
  let rawPath: string | null = null;

  if (markerIndex >= 0) {
    rawPath = cleaned.slice(markerIndex + AVATARS_PUBLIC_OBJECT_PREFIX.length);
  } else if (cleaned.startsWith("storage/v1/object/public/avatars/")) {
    rawPath = cleaned.slice("storage/v1/object/public/avatars/".length);
  }

  if (!rawPath) return null;

  const objectPath = decodePath(rawPath).replace(/^\/+/, "");
  if (isUnsafeObjectPath(objectPath)) return null;
  return objectPath;
}

export function isOwnedAvatarUrl(avatarUrl: string | null | undefined, userId: string): boolean {
  const path = extractAvatarStoragePath(avatarUrl);
  if (!path) return false;
  return path.split("/")[0] === userId;
}

export function profileUpdatePayload(input: {
  displayName?: string;
  avatarUrl?: string | null;
}): { display_name?: string; avatar_url?: string | null } {
  const payload: { display_name?: string; avatar_url?: string | null } = {};
  if (typeof input.displayName === "string") {
    payload.display_name = input.displayName.trim();
  }
  if (input.avatarUrl !== undefined) {
    payload.avatar_url = input.avatarUrl;
  }
  return payload;
}

export function applyAvatarToAuthoredItems<T extends { author_id: string; author_avatar_url?: string | null }>(
  items: T[],
  authorId: string,
  avatarUrl: string | null,
): T[] {
  return items.map((item) =>
    item.author_id === authorId ? { ...item, author_avatar_url: avatarUrl } : item,
  );
}

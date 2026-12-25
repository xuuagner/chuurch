export const MEMES_PUBLIC_OBJECT_PREFIX = "/storage/v1/object/public/memes/";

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

export function extractMemeStoragePath(mediaUrl: string | null | undefined): string | null {
  if (!mediaUrl) return null;

  const cleaned = mediaUrl.trim().split("#")[0]?.split("?")[0] ?? "";
  if (!cleaned) return null;

  const markerIndex = cleaned.indexOf(MEMES_PUBLIC_OBJECT_PREFIX);
  let rawPath: string | null = null;

  if (markerIndex >= 0) {
    rawPath = cleaned.slice(markerIndex + MEMES_PUBLIC_OBJECT_PREFIX.length);
  } else if (cleaned.startsWith("storage/v1/object/public/memes/")) {
    rawPath = cleaned.slice("storage/v1/object/public/memes/".length);
  }

  if (!rawPath) return null;

  const objectPath = decodePath(rawPath).replace(/^\/+/, "");
  if (isUnsafeObjectPath(objectPath)) return null;
  return objectPath;
}

export function isMissingStorageObjectError(error: { message?: string; statusCode?: string | number } | null): boolean {
  if (!error) return false;
  const message = (error.message ?? "").toLowerCase();
  const status = String(error.statusCode ?? "");
  return (
    status === "404" ||
    message.includes("not found") ||
    message.includes("does not exist") ||
    message.includes("no such file") ||
    message.includes("object not found")
  );
}

export async function deletePostAndCleanupStorage(options: {
  mediaUrl: string | null | undefined;
  deleteRow: () => Promise<void>;
  removeObject: (path: string) => Promise<{ error: { message?: string; statusCode?: string | number } | null }>;
}): Promise<{ storagePath: string | null; storageRemoved: boolean }> {
  await options.deleteRow();

  const storagePath = extractMemeStoragePath(options.mediaUrl);
  if (!storagePath) {
    return { storagePath: null, storageRemoved: false };
  }

  try {
    const { error } = await options.removeObject(storagePath);
    if (!error || isMissingStorageObjectError(error)) {
      return { storagePath, storageRemoved: !error };
    }
    return { storagePath, storageRemoved: false };
  } catch {
    return { storagePath, storageRemoved: false };
  }
}

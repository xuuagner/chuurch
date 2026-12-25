export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024;

export const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};

export const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

export const SCHEMA_TAGS = ["Classic", "Video", "Gaming", "Tech", "Chaos", "Archive"];

export const DEFAULT_MANIFEST_NAME = ".chuurch-import-manifest.json";
export const DEFAULT_AUTHOR_HANDLE = "xuuagner";
export const MEMES_BUCKET = "memes";
export const RETRY_ATTEMPTS = 3;
export const RETRY_BASE_MS = 250;

export const HIDDEN_FILE_NAMES = new Set(["thumbs.db", "desktop.ini", ".ds_store"]);

export const BROWSER_SAFE_VIDEO_CODECS = new Set(["h264", "avc1", "hevc", "h265", "hev1", "hvc1"]);

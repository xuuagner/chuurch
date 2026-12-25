import path from "node:path";
import { HIDDEN_FILE_NAMES, MIME_BY_EXT, SCHEMA_TAGS } from "./constants.mjs";

export function toPosixPath(value) {
  return String(value ?? "").replace(/\\/g, "/");
}

export function splitPathSegments(value) {
  return toPosixPath(value)
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== ".");
}

export function isHiddenName(name) {
  const base = String(name ?? "");
  if (!base) return false;
  if (base.startsWith(".")) return true;
  return HIDDEN_FILE_NAMES.has(base.toLowerCase());
}

export function isHiddenRelativePath(relativePath) {
  return splitPathSegments(relativePath).some((segment) => isHiddenName(segment));
}

export function extensionOf(filePath) {
  const posix = toPosixPath(filePath);
  const base = posix.slice(posix.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";
  return base.slice(dot).toLowerCase();
}

export function mimeFromPath(filePath) {
  return MIME_BY_EXT[extensionOf(filePath)] ?? null;
}

export function normalizeTag(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function uniqueTags(tags) {
  const seen = new Set();
  const result = [];
  for (const tag of tags) {
    const normalized = normalizeTag(tag);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

/**
 * @param {string} relativePath
 * @returns {string[]}
 */
export function tagsFromRelativePath(relativePath) {
  const segments = splitPathSegments(relativePath);
  if (segments.length <= 1) return [];
  return uniqueTags(segments.slice(0, -1));
}

/**
 * @param {string[]} folderTags
 * @param {string[]} cliTags
 * @returns {string[]}
 */
export function mergeTags(folderTags, cliTags) {
  return uniqueTags([...(folderTags ?? []), ...(cliTags ?? [])]);
}

/**
 * @param {string} value
 * @returns {string[]}
 */
export function parseCliTags(value) {
  if (!value) return [];
  return uniqueTags(String(value).split(","));
}

export function schemaTagForPost({ mediaType, derivedTags, explicitTag }) {
  if (explicitTag) {
    const match = SCHEMA_TAGS.find((tag) => tag.toLowerCase() === String(explicitTag).toLowerCase());
    if (match) return match;
  }

  for (const tag of derivedTags ?? []) {
    const match = SCHEMA_TAGS.find((allowed) => allowed.toLowerCase() === tag.toLowerCase());
    if (match) return match;
  }

  if (mediaType === "video") return "Video";
  return "Archive";
}

export function titleFromFilename(filename) {
  const posix = toPosixPath(filename);
  const base = posix.slice(posix.lastIndexOf("/") + 1);
  const ext = extensionOf(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  const title = stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  return title || "Untitled meme";
}

export function storageObjectPath(authorId, sha256, mimeType) {
  const ext = mimeType === "image/jpeg" ? "jpg" : (mimeType.split("/")[1] ?? "bin");
  return `${authorId}/${sha256}.${ext}`;
}

export function mediaUrlContainsHash(mediaUrl, sha256) {
  if (!mediaUrl || !sha256) return false;
  return String(mediaUrl).toLowerCase().includes(String(sha256).toLowerCase());
}

export function relativeFromRoot(rootDir, filePath) {
  const relative = path.relative(rootDir, filePath);
  return toPosixPath(relative);
}

import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { IMAGE_MAX_BYTES, VIDEO_MAX_BYTES } from "./constants.mjs";
import {
  isHiddenName,
  mergeTags,
  mimeFromPath,
  relativeFromRoot,
  tagsFromRelativePath,
  titleFromFilename,
} from "./paths.mjs";

async function walk(dir, files) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (isHiddenName(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, files);
      continue;
    }
    if (!entry.isFile()) continue;
    files.push(full);
  }
}

/**
 * @param {string} rootDir
 * @param {{ cliTags?: string[] }} [options]
 */
export async function scanImportFolder(rootDir, { cliTags = [] } = {}) {
  const root = path.resolve(rootDir);
  const found = [];
  await walk(root, found);
  found.sort((a, b) => a.localeCompare(b));

  const scanned = [];
  const skipped = [];

  for (const full of found) {
    const relativePath = relativeFromRoot(root, full);
    const mimeType = mimeFromPath(full);
    const info = await stat(full);
    const size = info.size;

    if (!mimeType) {
      skipped.push({
        relativePath,
        reason: "unsupported",
        detail: "Use JPG, PNG, GIF, WebP, or MP4.",
        size,
      });
      continue;
    }

    const mediaType = mimeType.startsWith("video/") ? "video" : "image";
    const max = mediaType === "video" ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
    if (size <= 0) {
      skipped.push({
        relativePath,
        reason: "empty",
        detail: "That file looks empty.",
        size,
      });
      continue;
    }
    if (size > max) {
      skipped.push({
        relativePath,
        reason: "oversized",
        detail: mediaType === "video" ? "MP4 videos must be 25 MB or smaller." : "Images must be 10 MB or smaller.",
        size,
      });
      continue;
    }

    const folderTags = tagsFromRelativePath(relativePath);
    scanned.push({
      fullPath: full,
      relativePath,
      mimeType,
      mediaType,
      size,
      title: titleFromFilename(relativePath),
      folderTags,
      tags: mergeTags(folderTags, cliTags),
    });
  }

  return { root, files: scanned, skipped, totalScanned: found.length };
}

import { readFile } from "node:fs/promises";
import { IMAGE_MAX_BYTES } from "./constants.mjs";
import { stripMediaMetadata } from "./exif.mjs";
import { sha256Hex } from "./hash.mjs";
import { validateMp4Buffer, probeMp4Codec } from "./mp4.mjs";
import { schemaTagForPost } from "./paths.mjs";

export async function prepareImportFile(file, options = {}) {
  const original = await readFile(file.fullPath);
  const warnings = [];

  if (file.mediaType === "video") {
    const mp4 = validateMp4Buffer(original, original.length);
    if (!mp4.ok) {
      return { ok: false, reason: "invalid-mp4", detail: mp4.error, warnings };
    }
    if (options.probeCodec !== false) {
      const probe = probeMp4Codec(file.fullPath, options.ffprobe);
      if (probe.warning) warnings.push(probe.warning);
    }
    const sha256 = sha256Hex(original);
    return {
      ok: true,
      bytes: original,
      sha256,
      size: original.length,
      mimeType: file.mimeType,
      mediaType: file.mediaType,
      title: file.title,
      tags: file.tags,
      schemaTag: schemaTagForPost({
        mediaType: file.mediaType,
        derivedTags: file.tags,
        explicitTag: options.explicitTag,
      }),
      relativePath: file.relativePath,
      warnings,
    };
  }

  const stripped = stripMediaMetadata(original, file.mimeType);
  if (stripped.length > IMAGE_MAX_BYTES) {
    return {
      ok: false,
      reason: "oversized",
      detail: "Images must be 10 MB or smaller.",
      warnings,
    };
  }
  if (stripped.length <= 0) {
    return { ok: false, reason: "empty", detail: "That file looks empty.", warnings };
  }

  const sha256 = sha256Hex(stripped);
  return {
    ok: true,
    bytes: stripped,
    sha256,
    size: stripped.length,
    mimeType: file.mimeType,
    mediaType: file.mediaType,
    title: file.title,
    tags: file.tags,
    schemaTag: schemaTagForPost({
      mediaType: file.mediaType,
      derivedTags: file.tags,
      explicitTag: options.explicitTag,
    }),
    relativePath: file.relativePath,
    warnings,
  };
}

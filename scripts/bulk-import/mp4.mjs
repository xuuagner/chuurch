import { spawnSync } from "node:child_process";
import { BROWSER_SAFE_VIDEO_CODECS, VIDEO_MAX_BYTES } from "./constants.mjs";

export function readFtypBrand(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 12) return null;
  if (buf.subarray(4, 8).toString("ascii") !== "ftyp") return null;
  const boxSize = buf.readUInt32BE(0);
  if (boxSize !== 0 && boxSize !== 1 && boxSize < 8) return null;
  return buf.subarray(8, 12).toString("ascii");
}

/**
 * @param {Buffer | Uint8Array} buffer
 * @param {number} [size]
 */
export function validateMp4Buffer(buffer, size = buffer?.length ?? 0) {
  if (size <= 0) {
    return { ok: false, error: "That file looks empty." };
  }
  if (size > VIDEO_MAX_BYTES) {
    return { ok: false, error: "MP4 videos must be 25 MB or smaller." };
  }
  const brand = readFtypBrand(buffer);
  if (!brand) {
    return { ok: false, error: "MP4 file is missing a valid ISO BMFF ftyp header." };
  }
  return { ok: true, brand };
}

export function probeMp4Codec(filePath, { spawn = spawnSync } = {}) {
  const result = spawn(
    "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", filePath],
    { encoding: "utf8" },
  );

  if (result.error && result.error.code === "ENOENT") {
    return { available: false, codec: null, warning: null };
  }
  if (result.status !== 0) {
    return {
      available: true,
      codec: null,
      warning: `ffprobe could not read ${filePath}`,
    };
  }

  const codec = String(result.stdout ?? "")
    .trim()
    .split(/\r?\n/)[0]
    ?.toLowerCase();
  if (!codec) {
    return { available: true, codec: null, warning: `ffprobe found no video stream in ${filePath}` };
  }
  if (!BROWSER_SAFE_VIDEO_CODECS.has(codec)) {
    return {
      available: true,
      codec,
      warning: `${filePath} uses codec ${codec}, which may not play in browsers`,
    };
  }
  return { available: true, codec, warning: null };
}

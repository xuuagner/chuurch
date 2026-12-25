import { createHash } from "node:crypto";

/**
 * @param {Buffer | Uint8Array | string} buffer
 * @returns {string}
 */
export function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

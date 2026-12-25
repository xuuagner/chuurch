import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_MANIFEST_NAME } from "./constants.mjs";

export function defaultManifestPath(folder) {
  return path.join(folder, DEFAULT_MANIFEST_NAME);
}

export function emptyManifest() {
  return { version: 1, entries: {} };
}

/**
 * @param {string} manifestPath
 */
export async function loadManifest(manifestPath) {
  try {
    const raw = await readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyManifest();
    const entries = parsed.entries && typeof parsed.entries === "object" ? parsed.entries : {};
    return { version: 1, entries };
  } catch (error) {
    if (error && error.code === "ENOENT") return emptyManifest();
    throw error;
  }
}

export function manifestHasHash(manifest, sha256) {
  return Boolean(manifest?.entries?.[sha256]);
}

/**
 * @param {string} manifestPath
 * @param {{ version?: number, entries?: Record<string, any> }} manifest
 */
export async function saveManifest(manifestPath, manifest) {
  await mkdir(path.dirname(manifestPath), { recursive: true });
  const payload = {
    version: 1,
    entries: manifest.entries ?? {},
  };
  await writeFile(manifestPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export function recordManifestEntry(manifest, sha256, entry) {
  manifest.entries[sha256] = {
    ...entry,
    importedAt: entry.importedAt ?? new Date().toISOString(),
  };
  return manifest;
}

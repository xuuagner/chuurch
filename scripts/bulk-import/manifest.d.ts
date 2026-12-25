export function defaultManifestPath(folder: string): string;
export function emptyManifest(): { version: number; entries: Record<string, Record<string, unknown>> };
export function loadManifest(manifestPath: string): Promise<{
  version: number;
  entries: Record<string, Record<string, unknown>>;
}>;
export function manifestHasHash(
  manifest: { entries?: Record<string, unknown> },
  sha256: string,
): boolean;
export function saveManifest(
  manifestPath: string,
  manifest: { version?: number; entries?: Record<string, unknown> },
): Promise<void>;
export function recordManifestEntry(
  manifest: { entries: Record<string, unknown> },
  sha256: string,
  entry: Record<string, unknown>,
): { entries: Record<string, unknown> };

export function readFtypBrand(buffer: Buffer | Uint8Array): string | null;
export function validateMp4Buffer(
  buffer: Buffer | Uint8Array,
  size?: number,
): { ok: true; brand: string } | { ok: false; error: string };
export function probeMp4Codec(
  filePath: string,
  options?: { spawn?: unknown },
): { available: boolean; codec: string | null; warning: string | null };

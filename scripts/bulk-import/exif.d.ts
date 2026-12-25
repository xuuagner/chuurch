export function stripJpegMetadata(input: Buffer | Uint8Array): Buffer;
export function stripPngMetadata(input: Buffer | Uint8Array): Buffer;
export function stripWebpMetadata(input: Buffer | Uint8Array): Buffer;
export function stripGifMetadata(input: Buffer | Uint8Array): Buffer;
export function stripMediaMetadata(buffer: Buffer | Uint8Array, mimeType: string): Buffer;
export function jpegContainsExif(buffer: Buffer | Uint8Array): boolean;

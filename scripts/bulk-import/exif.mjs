function concat(chunks) {
  return Buffer.concat(chunks);
}

/**
 * @param {Buffer | Uint8Array} input
 * @returns {Buffer}
 */
export function stripJpegMetadata(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;

  const parts = [Buffer.from([0xff, 0xd8])];
  let offset = 2;

  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      parts.push(buf.subarray(offset));
      break;
    }

    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset += 1;

    if (marker === 0xd9) {
      parts.push(Buffer.from([0xff, 0xd9]));
      break;
    }

    if (marker === 0xda) {
      parts.push(Buffer.from([0xff, 0xda]));
      parts.push(buf.subarray(offset));
      break;
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (offset + 1 >= buf.length) {
      parts.push(buf.subarray(offset - 2));
      break;
    }

    const length = buf.readUInt16BE(offset);
    if (length < 2 || offset + length > buf.length) {
      parts.push(buf.subarray(offset - 2));
      break;
    }

    const strip = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!strip) {
      parts.push(Buffer.from([0xff, marker]));
      parts.push(buf.subarray(offset, offset + length));
    }
    offset += length;
  }

  return concat(parts);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_STRIP_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

/**
 * @param {Buffer | Uint8Array} input
 * @returns {Buffer}
 */
export function stripPngMetadata(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return buf;

  const parts = [buf.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const end = offset + 12 + length;
    if (end > buf.length) {
      parts.push(buf.subarray(offset));
      break;
    }
    if (!PNG_STRIP_CHUNKS.has(type)) {
      parts.push(buf.subarray(offset, end));
    }
    offset = end;
    if (type === "IEND") break;
  }

  if (offset < buf.length) parts.push(buf.subarray(offset));
  return concat(parts);
}

const WEBP_STRIP_CHUNKS = new Set(["EXIF", "XMP "]);

export function stripWebpMetadata(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 12) return buf;
  if (buf.subarray(0, 4).toString("ascii") !== "RIFF") return buf;
  if (buf.subarray(8, 12).toString("ascii") !== "WEBP") return buf;

  const kept = [];
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const fourcc = buf.subarray(offset, offset + 4).toString("ascii");
    const size = buf.readUInt32LE(offset + 4);
    const padded = size + (size % 2);
    const end = offset + 8 + padded;
    if (end > buf.length) {
      kept.push(buf.subarray(offset));
      offset = buf.length;
      break;
    }
    if (!WEBP_STRIP_CHUNKS.has(fourcc)) {
      kept.push(buf.subarray(offset, end));
    }
    offset = end;
  }
  if (offset < buf.length) kept.push(buf.subarray(offset));

  const payload = concat(kept);
  const out = Buffer.alloc(12 + payload.length);
  out.write("RIFF", 0, "ascii");
  out.writeUInt32LE(4 + payload.length, 4);
  out.write("WEBP", 8, "ascii");
  payload.copy(out, 12);
  return out;
}

export function stripGifMetadata(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 6) return buf;
  const header = buf.subarray(0, 6).toString("ascii");
  if (header !== "GIF87a" && header !== "GIF89a") return buf;

  const parts = [buf.subarray(0, 6)];
  let offset = 6;
  if (offset + 7 > buf.length) return buf;

  const packed = buf[offset + 4];
  parts.push(buf.subarray(offset, offset + 7));
  offset += 7;
  if (packed & 0x80) {
    const gctSize = 3 * 2 ** ((packed & 0x07) + 1);
    if (offset + gctSize > buf.length) return buf;
    parts.push(buf.subarray(offset, offset + gctSize));
    offset += gctSize;
  }

  while (offset < buf.length) {
    const introducer = buf[offset];
    if (introducer === 0x3b) {
      parts.push(buf.subarray(offset, offset + 1));
      break;
    }
    if (introducer === 0x2c) {
      if (offset + 10 > buf.length) {
        parts.push(buf.subarray(offset));
        break;
      }
      const localPacked = buf[offset + 9];
      let cursor = offset + 10;
      if (localPacked & 0x80) {
        cursor += 3 * 2 ** ((localPacked & 0x07) + 1);
      }
      if (cursor >= buf.length) {
        parts.push(buf.subarray(offset));
        break;
      }
      cursor += 1; // LZW min code size
      while (cursor < buf.length) {
        const block = buf[cursor];
        cursor += 1 + block;
        if (block === 0) break;
      }
      parts.push(buf.subarray(offset, Math.min(cursor, buf.length)));
      offset = cursor;
      continue;
    }
    if (introducer === 0x21) {
      if (offset + 2 > buf.length) {
        parts.push(buf.subarray(offset));
        break;
      }
      const label = buf[offset + 1];
      let cursor = offset + 2;
      while (cursor < buf.length) {
        const block = buf[cursor];
        cursor += 1 + block;
        if (block === 0) break;
      }
      if (label !== 0xfe) {
        parts.push(buf.subarray(offset, Math.min(cursor, buf.length)));
      }
      offset = cursor;
      continue;
    }
    parts.push(buf.subarray(offset));
    break;
  }

  return concat(parts);
}

export function stripMediaMetadata(buffer, mimeType) {
  switch (mimeType) {
    case "image/jpeg":
      return stripJpegMetadata(buffer);
    case "image/png":
      return stripPngMetadata(buffer);
    case "image/webp":
      return stripWebpMetadata(buffer);
    case "image/gif":
      return stripGifMetadata(buffer);
    default:
      return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  }
}

/**
 * @param {Buffer | Uint8Array} buffer
 * @returns {boolean}
 */
export function jpegContainsExif(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 3 < buf.length) {
    if (buf[offset] !== 0xff) return false;
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) return false;
    const marker = buf[offset];
    offset += 1;
    if (marker === 0xda || marker === 0xd9) return false;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= buf.length) return false;
    const length = buf.readUInt16BE(offset);
    if (marker === 0xe1) {
      const payload = buf.subarray(offset + 2, offset + length);
      if (payload.subarray(0, 4).toString("ascii") === "Exif" || payload.includes(Buffer.from("Exif"))) {
        return true;
      }
      return true;
    }
    offset += length;
  }
  return false;
}

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { stripJpegMetadata, jpegContainsExif, stripPngMetadata } from "../../scripts/bulk-import/exif.mjs";
import { sha256Hex } from "../../scripts/bulk-import/hash.mjs";
import { importPreparedFile } from "../../scripts/bulk-import/live.mjs";
import { loadManifest, saveManifest } from "../../scripts/bulk-import/manifest.mjs";
import { validateMp4Buffer } from "../../scripts/bulk-import/mp4.mjs";
import { mergeTags, parseCliTags, tagsFromRelativePath } from "../../scripts/bulk-import/paths.mjs";
import { formatDryRunSummary, planImport } from "../../scripts/bulk-import/plan.mjs";
import { withRetry } from "../../scripts/bulk-import/retry.mjs";
import { scanImportFolder } from "../../scripts/bulk-import/scan.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function jpegWithExif() {
  const exifPayload = Buffer.concat([Buffer.from("Exif\0\0", "binary"), Buffer.from("GPSLatitude=12.34;Camera=Pixel")]);
  const app1 = Buffer.alloc(4 + exifPayload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(exifPayload.length + 2, 2);
  exifPayload.copy(app1, 4);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sos]);
}

function minimalPngWithText() {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  function chunk(type: string, data: Buffer) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "ascii");
    data.copy(out, 8);
    out.writeUInt32BE(0, 8 + data.length);
    return out;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("tEXt", Buffer.from("Comment\0secret-camera")),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function minimalMp4() {
  const buf = Buffer.alloc(24);
  buf.writeUInt32BE(24, 0);
  buf.write("ftyp", 4, "ascii");
  buf.write("isom", 8, "ascii");
  buf.writeUInt32BE(0, 12);
  buf.write("isom", 16, "ascii");
  buf.write("mp41", 20, "ascii");
  return buf;
}

async function tempDir() {
  return mkdtemp(path.join(os.tmpdir(), "chuurch-import-"));
}

describe("bulk import folder tags", () => {
  it("maps POSIX and Windows subfolders to lowercase tags", () => {
    assert.deepEqual(tagsFromRelativePath("funny/space/meme.jpg"), ["funny", "space"]);
    assert.deepEqual(tagsFromRelativePath("funny\\space\\meme.jpg"), ["funny", "space"]);
    assert.deepEqual(tagsFromRelativePath("Classic/clip.mp4"), ["classic"]);
    assert.deepEqual(tagsFromRelativePath("meme.jpg"), []);
  });

  it("merges and deduplicates CLI tags with folder tags", () => {
    assert.deepEqual(mergeTags(["funny", "space"], parseCliTags("Space, archive")), ["funny", "space", "archive"]);
  });
});

describe("bulk import recursive scan", () => {
  it("walks nested folders, skips hidden files, and derives tags", async () => {
    const root = await tempDir();
    await mkdir(path.join(root, "funny", "space"), { recursive: true });
    await mkdir(path.join(root, ".git"), { recursive: true });
    await writeFile(path.join(root, "funny", "space", "meme.jpg"), jpegWithExif());
    await writeFile(path.join(root, "root.png"), minimalPngWithText());
    await writeFile(path.join(root, ".DS_Store"), "hidden");
    await writeFile(path.join(root, "Thumbs.db"), "hidden");
    await writeFile(path.join(root, ".git", "config"), "nope");
    await writeFile(path.join(root, "notes.txt"), "unsupported");

    const scan = await scanImportFolder(root, { cliTags: ["archive"] });
    const relative = scan.files.map((file) => file.relativePath).sort();
    assert.deepEqual(relative, ["funny/space/meme.jpg", "root.png"]);
    const nested = scan.files.find((file) => file.relativePath === "funny/space/meme.jpg");
    assert.deepEqual(nested?.tags, ["funny", "space", "archive"]);
    assert.equal(scan.skipped.some((item) => item.relativePath === "notes.txt"), true);
    assert.equal(scan.files.some((file) => file.relativePath.includes(".git")), false);
  });
});

describe("bulk import hashing and dedup", () => {
  it("hashes identical content the same even when filenames differ", async () => {
    const root = await tempDir();
    const bytes = jpegWithExif();
    await writeFile(path.join(root, "one.jpg"), bytes);
    await writeFile(path.join(root, "two.jpeg"), bytes);

    const plan = await planImport({ folder: root, probeCodec: false });
    assert.equal(plan.planned.length, 1);
    assert.equal(plan.skippedDuplicates.length, 1);
    assert.equal(plan.skippedDuplicates[0]?.source, "batch");
    assert.equal(plan.planned[0]?.sha256, sha256Hex(stripJpegMetadata(bytes)));
  });

  it("skips hashes already recorded in the local manifest", async () => {
    const root = await tempDir();
    const bytes = stripJpegMetadata(jpegWithExif());
    await writeFile(path.join(root, "saved.jpg"), jpegWithExif());
    const hash = sha256Hex(bytes);
    const manifestPath = path.join(root, ".chuurch-import-manifest.json");
    await saveManifest(manifestPath, {
      version: 1,
      entries: { [hash]: { relativePath: "saved.jpg" } },
    });

    const plan = await planImport({ folder: root, manifestPath, probeCodec: false });
    assert.equal(plan.planned.length, 0);
    assert.equal(plan.skippedDuplicates[0]?.source, "manifest");
  });

  it("skips hashes already present on live posts", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "live.jpg"), jpegWithExif());
    const hash = sha256Hex(stripJpegMetadata(jpegWithExif()));
    const plan = await planImport({
      folder: root,
      liveHashes: new Set([hash]),
      probeCodec: false,
    });
    assert.equal(plan.planned.length, 0);
    assert.equal(plan.skippedDuplicates[0]?.source, "live");
  });
});

describe("bulk import dry-run", () => {
  it("plans offline without Supabase environment variables", async () => {
    const root = await tempDir();
    await mkdir(path.join(root, "funny"), { recursive: true });
    await writeFile(path.join(root, "funny", "hello-world.jpg"), jpegWithExif());

    const env = { ...process.env };
    delete env.NEXT_PUBLIC_SUPABASE_URL;
    delete env.SUPABASE_URL;
    delete env.SUPABASE_SERVICE_ROLE_KEY;
    delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const result = spawnSync(process.execPath, ["scripts/bulk-import.mjs", root, "--dry-run", "--tags", "archive"], {
      cwd: repoRoot,
      env,
      encoding: "utf8",
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Bulk import dry-run \(offline\)/);
    assert.match(result.stdout, /Planned uploads: 1/);
    assert.match(result.stdout, /title: hello world/);
    assert.match(result.stdout, /tags: funny, archive/);
    assert.match(result.stdout, /hash: [a-f0-9]{12}/);
  });

  it("prints skipped duplicates and invalid files in the summary", async () => {
    const root = await tempDir();
    await writeFile(path.join(root, "a.jpg"), jpegWithExif());
    await writeFile(path.join(root, "b.jpg"), jpegWithExif());
    await writeFile(path.join(root, "bad.mp4"), Buffer.from("not-an-mp4"));
    const plan = await planImport({ folder: root, probeCodec: false });
    const summary = formatDryRunSummary(plan);
    assert.match(summary, /Skipped duplicates: 1/);
    assert.match(summary, /Skipped unsupported\/oversized: 1/);
  });
});

describe("bulk import media hygiene", () => {
  it("strips EXIF APP1 bytes from a synthetic JPEG", () => {
    const original = jpegWithExif();
    assert.equal(jpegContainsExif(original), true);
    const stripped = stripJpegMetadata(original);
    assert.equal(jpegContainsExif(stripped), false);
    assert.equal(stripped[0], 0xff);
    assert.equal(stripped[1], 0xd8);
    assert.equal(stripped.includes(Buffer.from("GPSLatitude")), false);
    assert.equal(stripped.includes(Buffer.from("Exif")), false);
  });

  it("strips PNG text metadata chunks", () => {
    const original = minimalPngWithText();
    assert.equal(original.includes(Buffer.from("secret-camera")), true);
    const stripped = stripPngMetadata(original);
    assert.equal(stripped.includes(Buffer.from("secret-camera")), false);
    assert.equal(stripped.includes(Buffer.from("IHDR")), true);
  });

  it("validates MP4 ftyp headers and size limits", () => {
    assert.equal(validateMp4Buffer(minimalMp4()).ok, true);
    assert.equal(validateMp4Buffer(Buffer.from("nope")).ok, false);
    const oversized = validateMp4Buffer(minimalMp4(), 25 * 1024 * 1024 + 1);
    assert.equal(oversized.ok, false);
  });
});

describe("bulk import retries and orphan cleanup", () => {
  it("retries a failing operation with exponential backoff", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) {
          const error = new Error("temporary network timeout");
          throw error;
        }
        return "ok";
      },
      {
        attempts: 3,
        baseMs: 10,
        retryAll: true,
        sleep: async (ms: number) => {
          delays.push(ms);
        },
      },
    );
    assert.equal(result, "ok");
    assert.equal(calls, 3);
    assert.deepEqual(delays, [10, 20]);
  });

  it("deletes the uploaded Storage object when the posts insert fails", async () => {
    const removed: string[][] = [];
    const supabase = {
      storage: {
        from() {
          return {
            async upload() {
              return { error: null };
            },
            getPublicUrl(objectPath: string) {
              return { data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/memes/${objectPath}` } };
            },
            async remove(paths: string[]) {
              removed.push(paths);
              return { error: null };
            },
          };
        },
      },
      from() {
        return {
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: null, error: { message: "insert failed", statusCode: 400 } };
                  },
                };
              },
            };
          },
        };
      },
    };

    await assert.rejects(
      () =>
        importPreparedFile({
          supabase,
          authorId: "author-1",
          prepared: {
            sha256: "a".repeat(64),
            bytes: jpegWithExif(),
            mimeType: "image/jpeg",
            mediaType: "image",
            title: "Orphan",
            schemaTag: "Archive",
          },
          retryOptions: { attempts: 1, retryAll: false, sleep: async () => {} },
        }),
      /insert failed/,
    );

    assert.deepEqual(removed, [[`author-1/${"a".repeat(64)}.jpg`]]);
  });
});

describe("bulk import manifest file", () => {
  it("round-trips a local JSON manifest", async () => {
    const root = await tempDir();
    const manifestPath = path.join(root, "custom-manifest.json");
    await saveManifest(manifestPath, { version: 1, entries: { abc: { relativePath: "x.jpg" } } });
    const loaded = await loadManifest(manifestPath);
    assert.equal(loaded.entries.abc.relativePath, "x.jpg");
    const raw = await readFile(manifestPath, "utf8");
    assert.match(raw, /"version": 1/);
  });
});

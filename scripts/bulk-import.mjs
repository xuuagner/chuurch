#!/usr/bin/env node
/**
 * Bulk-upload a folder of saved memes into Supabase Storage + posts.
 *
 * Usage:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/bulk-import.mjs ./old-memes --tag Archive
 *
 * Optional:
 *   --author <profile-uuid>
 *   --tag Classic|Video|Gaming|Tech|Chaos|Archive
 *   --dry-run
 */

import { createClient } from "@supabase/supabase-js";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 25 * 1024 * 1024;
const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
};
const TAGS = new Set(["Classic", "Video", "Gaming", "Tech", "Chaos", "Archive"]);

function parseArgs(argv) {
  const args = { folder: null, tag: "Archive", author: process.env.IMPORT_AUTHOR_ID || "", dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === "--tag") args.tag = argv[++i];
    else if (value === "--author") args.author = argv[++i];
    else if (value === "--dry-run") args.dryRun = true;
    else if (!value.startsWith("-") && !args.folder) args.folder = value;
  }
  return args;
}

function titleFromFilename(filename) {
  return path
    .basename(filename, path.extname(filename))
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140) || "Untitled meme";
}

async function loadEnvFile() {
  for (const file of [".env.local", ".env"]) {
    try {
      const raw = await readFile(file, "utf8");
      for (const line of raw.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
        const idx = trimmed.indexOf("=");
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
        if (!process.env[key]) process.env[key] = val;
      }
    } catch {
      // optional
    }
  }
}

async function main() {
  await loadEnvFile();
  const args = parseArgs(process.argv.slice(2));
  if (!args.folder) {
    console.error("Usage: node scripts/bulk-import.mjs <folder> [--tag Archive] [--author <uuid>] [--dry-run]");
    process.exit(1);
  }
  if (!TAGS.has(args.tag)) {
    console.error(`Unknown tag: ${args.tag}`);
    process.exit(1);
  }

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }

  const folder = path.resolve(args.folder);
  const entries = await readdir(folder);
  const files = [];
  for (const entry of entries) {
    const full = path.join(folder, entry);
    const info = await stat(full);
    if (!info.isFile()) continue;
    const ext = path.extname(entry).toLowerCase();
    const mime = MIME_BY_EXT[ext];
    if (!mime) continue;
    const max = mime.startsWith("video/") ? VIDEO_MAX : IMAGE_MAX;
    if (info.size > max) {
      console.warn(`Skipping ${entry}: exceeds ${mime.startsWith("video/") ? "25 MB" : "10 MB"}`);
      continue;
    }
    files.push({ full, entry, mime, size: info.size });
  }

  if (files.length === 0) {
    console.error("No JPG, PNG, GIF, WebP, or MP4 files found.");
    process.exit(1);
  }

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
  let authorId = args.author;
  if (!authorId) {
    const { data: admin } = await supabase.from("profiles").select("id").eq("role", "admin").limit(1).maybeSingle();
    authorId = admin?.id;
  }
  if (!authorId) {
    console.error("No author found. Pass --author <profile-uuid> or promote an admin profile first.");
    process.exit(1);
  }

  console.log(`Importing ${files.length} file(s) as ${authorId} with tag ${args.tag}${args.dryRun ? " (dry run)" : ""}`);

  for (const file of files) {
    const mediaType = file.mime.startsWith("video/") ? "video" : "image";
    const tag = mediaType === "video" && args.tag === "Archive" ? "Video" : args.tag;
    const objectPath = `${authorId}/${crypto.randomUUID()}${path.extname(file.entry).toLowerCase()}`;
    const title = titleFromFilename(file.entry);

    if (args.dryRun) {
      console.log(`would import ${file.entry} -> ${title} [${tag}]`);
      continue;
    }

    const buffer = await readFile(file.full);
    const { error: uploadError } = await supabase.storage.from("memes").upload(objectPath, buffer, {
      contentType: file.mime,
      upsert: false,
    });
    if (uploadError) {
      console.error(`Upload failed for ${file.entry}: ${uploadError.message}`);
      continue;
    }

    const { data: publicUrl } = supabase.storage.from("memes").getPublicUrl(objectPath);
    const { error: insertError } = await supabase.from("posts").insert({
      author_id: authorId,
      title,
      media_url: publicUrl.publicUrl,
      media_type: mediaType,
      mime_type: file.mime,
      tag,
    });
    if (insertError) {
      console.error(`Insert failed for ${file.entry}: ${insertError.message}`);
      continue;
    }
    console.log(`imported ${file.entry}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

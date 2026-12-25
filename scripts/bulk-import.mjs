#!/usr/bin/env node
/**
 * Bulk-upload a folder of saved memes into Supabase Storage + posts.
 *
 * Dry-run works offline:
 *   node scripts/bulk-import.mjs ./old-memes --dry-run
 *
 * Live import:
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/bulk-import.mjs ./old-memes --author-handle xuuagner
 */

import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_AUTHOR_HANDLE } from "./bulk-import/constants.mjs";
import { importPreparedFile, loadLiveHashes, resolveAuthorId } from "./bulk-import/live.mjs";
import { recordManifestEntry, saveManifest } from "./bulk-import/manifest.mjs";
import { parseCliTags } from "./bulk-import/paths.mjs";
import { formatDryRunSummary, planImport } from "./bulk-import/plan.mjs";

function parseArgs(argv) {
  const args = {
    folder: null,
    tags: [],
    tag: "",
    authorId: process.env.IMPORT_AUTHOR_ID || "",
    authorHandle: process.env.IMPORT_AUTHOR_HANDLE || "",
    dryRun: false,
    manifest: "",
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === "--tags") args.tags = parseCliTags(argv[++i]);
    else if (value === "--tag") args.tag = argv[++i] ?? "";
    else if (value === "--author-id" || value === "--author") args.authorId = argv[++i] ?? "";
    else if (value === "--author-handle") args.authorHandle = argv[++i] ?? "";
    else if (value === "--manifest") args.manifest = argv[++i] ?? "";
    else if (value === "--dry-run") args.dryRun = true;
    else if (value === "--help" || value === "-h") args.help = true;
    else if (!value.startsWith("-") && !args.folder) args.folder = value;
  }
  return args;
}

function usage() {
  return `Usage: node scripts/bulk-import.mjs <folder> [options]

Options:
  --dry-run                 Plan the import offline (no Supabase env vars required)
  --tags tag1,tag2          Extra lowercase tags merged with subfolder names
  --tag Classic|Video|...   Optional schema tag override for posts.tag
  --author-handle <handle>  Attribute posts to this profile handle (default: xuuagner)
  --author-id <uuid>        Attribute posts to this profile UUID
  --author <uuid>           Alias for --author-id
  --manifest <path>         JSON manifest path (default: <folder>/.chuurch-import-manifest.json)
`;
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

function requireLiveEnv() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
  }
  return { url, serviceKey };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.folder) {
    console.log(usage());
    process.exit(args.help ? 0 : 1);
  }

  const folder = path.resolve(args.folder);
  const cliTags = [...args.tags];
  if (args.tag) cliTags.push(args.tag);

  if (args.dryRun) {
    const plan = await planImport({
      folder,
      cliTags,
      explicitTag: args.tag,
      manifestPath: args.manifest || undefined,
      probeCodec: true,
    });
    process.stdout.write(formatDryRunSummary(plan));
    return;
  }

  await loadEnvFile();
  const { url, serviceKey } = requireLiveEnv();
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const liveHashes = await loadLiveHashes(supabase);
  const plan = await planImport({
    folder,
    cliTags,
    explicitTag: args.tag,
    manifestPath: args.manifest || undefined,
    liveHashes,
    probeCodec: true,
  });

  const authorId = await resolveAuthorId(supabase, {
    authorId: args.authorId,
    authorHandle: args.authorHandle,
    fallbackHandle: DEFAULT_AUTHOR_HANDLE,
  });

  console.log(
    `Importing ${plan.planned.length} file(s) as ${authorId}` +
      `${plan.skippedDuplicates.length ? `, skipping ${plan.skippedDuplicates.length} duplicate(s)` : ""}`,
  );

  let imported = 0;
  let failed = 0;
  for (const prepared of plan.planned) {
    try {
      const result = await importPreparedFile({ supabase, authorId, prepared });
      recordManifestEntry(plan.manifest, prepared.sha256, {
        relativePath: prepared.relativePath,
        title: prepared.title,
        mediaUrl: result.mediaUrl,
        objectPath: result.objectPath,
        postId: result.postId,
      });
      await saveManifest(plan.manifestPath, plan.manifest);
      imported += 1;
      console.log(`imported ${prepared.relativePath} -> ${prepared.sha256.slice(0, 12)}`);
    } catch (error) {
      failed += 1;
      console.error(`failed ${prepared.relativePath}: ${error instanceof Error ? error.message : error}`);
    }
  }

  if (plan.warnings.length > 0) {
    for (const warning of plan.warnings) console.warn(`warning: ${warning}`);
  }

  console.log(
    `Done. imported=${imported} failed=${failed} duplicates=${plan.skippedDuplicates.length} skipped=${plan.skippedInvalid.length}`,
  );
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

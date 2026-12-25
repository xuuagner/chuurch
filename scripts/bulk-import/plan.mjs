import { loadManifest, manifestHasHash, defaultManifestPath } from "./manifest.mjs";
import { prepareImportFile } from "./prepare.mjs";
import { scanImportFolder } from "./scan.mjs";

/**
 * @param {{
 *   folder: string,
 *   cliTags?: string[],
 *   explicitTag?: string,
 *   manifestPath?: string,
 *   liveHashes?: Set<string>,
 *   probeCodec?: boolean,
 *   ffprobe?: unknown,
 * }} options
 */
export async function planImport({
  folder,
  cliTags = [],
  explicitTag = "",
  manifestPath,
  liveHashes = new Set(),
  probeCodec = true,
  ffprobe,
} = {}) {
  const scan = await scanImportFolder(folder, { cliTags });
  const resolvedManifestPath = manifestPath || defaultManifestPath(scan.root);
  const manifest = await loadManifest(resolvedManifestPath);

  const planned = [];
  const skippedDuplicates = [];
  const skippedInvalid = [...scan.skipped];
  const warnings = [];
  const seenHashes = new Map();

  for (const file of scan.files) {
    const prepared = await prepareImportFile(file, { explicitTag, probeCodec, ffprobe });
    if (!prepared.ok) {
      skippedInvalid.push({
        relativePath: file.relativePath,
        reason: prepared.reason,
        detail: prepared.detail,
        size: file.size,
      });
      continue;
    }

    for (const warning of prepared.warnings) warnings.push(warning);

    if (seenHashes.has(prepared.sha256)) {
      skippedDuplicates.push({
        relativePath: prepared.relativePath,
        sha256: prepared.sha256,
        source: "batch",
        duplicateOf: seenHashes.get(prepared.sha256),
      });
      continue;
    }

    if (manifestHasHash(manifest, prepared.sha256)) {
      skippedDuplicates.push({
        relativePath: prepared.relativePath,
        sha256: prepared.sha256,
        source: "manifest",
      });
      seenHashes.set(prepared.sha256, prepared.relativePath);
      continue;
    }

    if (liveHashes.has(prepared.sha256)) {
      skippedDuplicates.push({
        relativePath: prepared.relativePath,
        sha256: prepared.sha256,
        source: "live",
      });
      seenHashes.set(prepared.sha256, prepared.relativePath);
      continue;
    }

    seenHashes.set(prepared.sha256, prepared.relativePath);
    planned.push(prepared);
  }

  return {
    root: scan.root,
    manifestPath: resolvedManifestPath,
    manifest,
    totalScanned: scan.totalScanned,
    planned,
    skippedDuplicates,
    skippedInvalid,
    warnings,
  };
}

/**
 * @param {any} plan
 */
export function formatDryRunSummary(plan) {
  const lines = [];
  lines.push("Bulk import dry-run (offline)");
  lines.push(`Scanned: ${plan.totalScanned}`);
  lines.push(`Planned uploads: ${plan.planned.length}`);
  lines.push(
    `Skipped duplicates: ${plan.skippedDuplicates.length} (batch ${plan.skippedDuplicates.filter((item) => item.source === "batch").length}, manifest ${plan.skippedDuplicates.filter((item) => item.source === "manifest").length}, live ${plan.skippedDuplicates.filter((item) => item.source === "live").length})`,
  );
  lines.push(`Skipped unsupported/oversized: ${plan.skippedInvalid.length}`);
  lines.push(`Warnings: ${plan.warnings.length}`);
  lines.push("");

  if (plan.planned.length > 0) {
    lines.push("Planned uploads:");
    for (const item of plan.planned) {
      lines.push(`  ${item.relativePath}`);
      lines.push(`    title: ${item.title}`);
      lines.push(`    media: ${item.mediaType}`);
      lines.push(`    tags: ${item.tags.join(", ") || "(none)"}`);
      lines.push(`    schema tag: ${item.schemaTag}`);
      lines.push(`    hash: ${item.sha256.slice(0, 12)}`);
      lines.push(`    size: ${item.size}`);
    }
    lines.push("");
  }

  if (plan.skippedDuplicates.length > 0) {
    lines.push("Skipped duplicates:");
    for (const item of plan.skippedDuplicates) {
      lines.push(`  ${item.relativePath} [${item.source}] ${item.sha256.slice(0, 12)}`);
    }
    lines.push("");
  }

  if (plan.skippedInvalid.length > 0) {
    lines.push("Skipped unsupported/oversized:");
    for (const item of plan.skippedInvalid) {
      lines.push(`  ${item.relativePath}: ${item.detail}`);
    }
    lines.push("");
  }

  if (plan.warnings.length > 0) {
    lines.push("Warnings:");
    for (const warning of plan.warnings) {
      lines.push(`  ${warning}`);
    }
  }

  return lines.join("\n").trimEnd() + "\n";
}

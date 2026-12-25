export type ImportPlanItem = {
  relativePath: string;
  title: string;
  mediaType: string;
  mimeType: string;
  tags: string[];
  schemaTag: string;
  sha256: string;
  size: number;
  bytes: Buffer;
  warnings: string[];
};

export type ImportPlan = {
  root: string;
  manifestPath: string;
  manifest: { version: number; entries: Record<string, unknown> };
  totalScanned: number;
  planned: ImportPlanItem[];
  skippedDuplicates: Array<{
    relativePath: string;
    sha256: string;
    source: string;
    duplicateOf?: string;
  }>;
  skippedInvalid: Array<{
    relativePath: string;
    reason: string;
    detail: string;
    size: number;
  }>;
  warnings: string[];
};

export function planImport(options: {
  folder: string;
  cliTags?: string[];
  explicitTag?: string;
  manifestPath?: string;
  liveHashes?: Set<string>;
  probeCodec?: boolean;
  ffprobe?: unknown;
}): Promise<ImportPlan>;

export function formatDryRunSummary(plan: ImportPlan): string;

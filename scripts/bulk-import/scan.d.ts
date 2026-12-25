export function scanImportFolder(
  rootDir: string,
  options?: { cliTags?: string[] },
): Promise<{
  root: string;
  totalScanned: number;
  files: Array<{
    fullPath: string;
    relativePath: string;
    mimeType: string;
    mediaType: string;
    size: number;
    title: string;
    folderTags: string[];
    tags: string[];
  }>;
  skipped: Array<{
    relativePath: string;
    reason: string;
    detail: string;
    size: number;
  }>;
}>;

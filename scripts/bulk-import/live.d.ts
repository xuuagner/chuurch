export function resolveAuthorId(
  supabase: unknown,
  options: { authorId?: string; authorHandle?: string; fallbackHandle?: string },
): Promise<string>;

export function loadLiveHashes(supabase: unknown): Promise<Set<string>>;
export function livePostMatchesHash(mediaUrl: string, sha256: string): boolean;

export function importPreparedFile(options: {
  supabase: unknown;
  authorId: string;
  prepared: {
    sha256: string;
    bytes: Buffer;
    mimeType: string;
    mediaType: string;
    title: string;
    schemaTag: string;
  };
  retryOptions?: {
    attempts?: number;
    baseMs?: number;
    retryAll?: boolean;
    sleep?: (ms: number) => Promise<void>;
  };
}): Promise<{
  objectPath: string;
  mediaUrl: string;
  postId: string | null;
  uploaded: boolean;
}>;

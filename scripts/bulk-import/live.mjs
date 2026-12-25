import { MEMES_BUCKET } from "./constants.mjs";
import { mediaUrlContainsHash, storageObjectPath } from "./paths.mjs";
import { isTransientError, withRetry } from "./retry.mjs";

function asError(error, fallback) {
  if (!error) return new Error(fallback);
  if (error instanceof Error) return error;
  const wrapped = new Error(error.message || fallback);
  wrapped.statusCode = error.statusCode ?? error.status;
  return wrapped;
}

export async function resolveAuthorId(supabase, { authorId, authorHandle, fallbackHandle }) {
  if (authorId) return authorId;

  const handle = authorHandle || fallbackHandle;
  if (handle) {
    const { data, error } = await supabase.from("profiles").select("id").eq("handle", handle).maybeSingle();
    if (error) throw asError(error, `Could not look up handle ${handle}`);
    if (data?.id) return data.id;
    if (authorHandle) {
      throw new Error(`No profile found for handle ${authorHandle}`);
    }
  }

  const { data: admin, error: adminError } = await supabase
    .from("profiles")
    .select("id")
    .eq("role", "admin")
    .limit(1)
    .maybeSingle();
  if (adminError) throw asError(adminError, "Could not look up an admin profile");
  if (admin?.id) return admin.id;
  throw new Error("No author found. Pass --author-handle, --author-id, or IMPORT_AUTHOR_ID.");
}

export async function loadLiveHashes(supabase) {
  const hashes = new Set();
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase.from("posts").select("media_url").range(from, from + pageSize - 1);
    if (error) throw asError(error, "Could not load existing posts for deduplication");
    const rows = data ?? [];
    for (const row of rows) {
      const url = String(row.media_url ?? "");
      const match = url.toLowerCase().match(/\/([a-f0-9]{64})\.[a-z0-9]+(?:\?|#|$)/i);
      if (match) hashes.add(match[1].toLowerCase());
    }
    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return hashes;
}

export function livePostMatchesHash(mediaUrl, sha256) {
  return mediaUrlContainsHash(mediaUrl, sha256);
}

async function uploadObject(supabase, objectPath, bytes, mimeType, retryOptions) {
  return withRetry(
    async () => {
      const { error } = await supabase.storage.from(MEMES_BUCKET).upload(objectPath, bytes, {
        contentType: mimeType,
        upsert: false,
      });
      if (!error) return { uploaded: true, existed: false };
      const message = String(error.message ?? "").toLowerCase();
      const status = String(error.statusCode ?? error.status ?? "");
      if (status === "409" || message.includes("already exists") || message.includes("duplicate")) {
        return { uploaded: false, existed: true };
      }
      throw asError(error, `Upload failed for ${objectPath}`);
    },
    {
      ...retryOptions,
      shouldRetry: (error) => isTransientError(error) || retryOptions?.retryAll === true,
    },
  );
}

async function insertPost(supabase, row, retryOptions) {
  return withRetry(
    async () => {
      const { data, error } = await supabase.from("posts").insert(row).select("id").single();
      if (error) throw asError(error, `Insert failed for ${row.title}`);
      return data;
    },
    {
      ...retryOptions,
      shouldRetry: (error) => isTransientError(error) || retryOptions?.retryAll === true,
    },
  );
}

async function removeObject(supabase, objectPath, retryOptions) {
  return withRetry(
    async () => {
      const { error } = await supabase.storage.from(MEMES_BUCKET).remove([objectPath]);
      if (error) throw asError(error, `Could not delete orphaned object ${objectPath}`);
    },
    retryOptions,
  );
}

/**
 * @param {{
 *   supabase: any,
 *   authorId: string,
 *   prepared: {
 *     sha256: string,
 *     bytes: Buffer,
 *     mimeType: string,
 *     mediaType: string,
 *     title: string,
 *     schemaTag: string,
 *   },
 *   retryOptions?: {
 *     attempts?: number,
 *     baseMs?: number,
 *     retryAll?: boolean,
 *     sleep?: (ms: number) => Promise<void>,
 *   },
 * }} options
 */
export async function importPreparedFile({
  supabase,
  authorId,
  prepared,
  retryOptions,
}) {
  const objectPath = storageObjectPath(authorId, prepared.sha256, prepared.mimeType);
  const upload = await uploadObject(supabase, objectPath, prepared.bytes, prepared.mimeType, retryOptions);
  const { data: publicUrl } = supabase.storage.from(MEMES_BUCKET).getPublicUrl(objectPath);

  try {
    const inserted = await insertPost(
      supabase,
      {
        author_id: authorId,
        title: prepared.title,
        media_url: publicUrl.publicUrl,
        media_type: prepared.mediaType,
        mime_type: prepared.mimeType,
        tag: prepared.schemaTag,
      },
      retryOptions,
    );
    return {
      objectPath,
      mediaUrl: publicUrl.publicUrl,
      postId: inserted?.id ?? null,
      uploaded: upload.uploaded,
    };
  } catch (error) {
    if (upload.uploaded) {
      try {
        await removeObject(supabase, objectPath, retryOptions);
      } catch (cleanupError) {
        error.cleanupError = cleanupError;
      }
    }
    throw error;
  }
}

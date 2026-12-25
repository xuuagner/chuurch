import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deletePostAndCleanupStorage,
  extractMemeStoragePath,
  isMissingStorageObjectError,
} from "../lib/storage.ts";

describe("meme storage path extraction", () => {
  it("reads the object path from a public memes URL", () => {
    assert.equal(
      extractMemeStoragePath(
        "https://example.supabase.co/storage/v1/object/public/memes/user-1/meme.jpg",
      ),
      "user-1/meme.jpg",
    );
  });

  it("strips query strings and hashes", () => {
    assert.equal(
      extractMemeStoragePath(
        "https://example.supabase.co/storage/v1/object/public/memes/user-1/meme.jpg?token=abc#preview",
      ),
      "user-1/meme.jpg",
    );
  });

  it("decodes encoded object paths", () => {
    assert.equal(
      extractMemeStoragePath(
        "https://example.supabase.co/storage/v1/object/public/memes/user-1/file%20name.png",
      ),
      "user-1/file name.png",
    );
  });

  it("skips non-bucket URLs and unsafe paths", () => {
    assert.equal(extractMemeStoragePath("/demo-memes/01-tigers-frosted-flakes.jpg"), null);
    assert.equal(extractMemeStoragePath("https://cdn.example/memes/user-1/meme.jpg"), null);
    assert.equal(
      extractMemeStoragePath(
        "https://example.supabase.co/storage/v1/object/public/avatars/user-1/meme.jpg",
      ),
      null,
    );
    assert.equal(
      extractMemeStoragePath(
        "https://example.supabase.co/storage/v1/object/public/memes/../secret.jpg",
      ),
      null,
    );
  });
});

describe("post delete storage cleanup", () => {
  it("deletes the row and removes the extracted storage object", async () => {
    const removed: string[] = [];
    let deleted = false;
    const result = await deletePostAndCleanupStorage({
      mediaUrl: "https://example.supabase.co/storage/v1/object/public/memes/user-1/meme.jpg?x=1",
      deleteRow: async () => {
        deleted = true;
      },
      removeObject: async (path) => {
        removed.push(path);
        return { error: null };
      },
    });

    assert.equal(deleted, true);
    assert.deepEqual(removed, ["user-1/meme.jpg"]);
    assert.equal(result.storagePath, "user-1/meme.jpg");
    assert.equal(result.storageRemoved, true);
  });

  it("still finishes cleanly when the storage object is already missing", async () => {
    let deleted = false;
    const result = await deletePostAndCleanupStorage({
      mediaUrl: "https://example.supabase.co/storage/v1/object/public/memes/user-1/gone.mp4",
      deleteRow: async () => {
        deleted = true;
      },
      removeObject: async () => ({ error: { message: "Object not found", statusCode: "404" } }),
    });

    assert.equal(deleted, true);
    assert.equal(result.storagePath, "user-1/gone.mp4");
    assert.equal(result.storageRemoved, false);
    assert.equal(isMissingStorageObjectError({ message: "Object not found", statusCode: 404 }), true);
  });

  it("does not call storage for demo or non-bucket URLs", async () => {
    let removeCalls = 0;
    const result = await deletePostAndCleanupStorage({
      mediaUrl: "/demo-memes/01-tigers-frosted-flakes.jpg",
      deleteRow: async () => {},
      removeObject: async () => {
        removeCalls += 1;
        return { error: null };
      },
    });
    assert.equal(removeCalls, 0);
    assert.equal(result.storagePath, null);
  });
});

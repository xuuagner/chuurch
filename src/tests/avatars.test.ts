import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AVATAR_MAX_BYTES,
  applyAvatarToAuthoredItems,
  avatarMonogram,
  avatarObjectPath,
  extractAvatarStoragePath,
  isOwnedAvatarUrl,
  profileUpdatePayload,
  validateAvatarFile,
} from "../lib/avatars.ts";
import { mapCommentRow } from "../lib/comments.ts";
import { mapPostRow } from "../lib/feed.ts";

describe("avatar file validation", () => {
  it("accepts jpg, png, webp, and gif within 2 MB", () => {
    for (const [name, type] of [
      ["face.jpg", "image/jpeg"],
      ["face.png", "image/png"],
      ["face.webp", "image/webp"],
      ["face.gif", "image/gif"],
    ] as const) {
      const result = validateAvatarFile({ name, type, size: 1024 });
      assert.equal(result.ok, true);
      if (result.ok) assert.equal(result.mimeType, type);
    }
  });

  it("rejects oversized, empty, and disallowed files", () => {
    assert.equal(validateAvatarFile({ name: "face.jpg", type: "image/jpeg", size: AVATAR_MAX_BYTES + 1 }).ok, false);
    assert.equal(validateAvatarFile({ name: "face.jpg", type: "image/jpeg", size: 0 }).ok, false);
    assert.equal(validateAvatarFile({ name: "clip.mp4", type: "video/mp4", size: 1024 }).ok, false);
    assert.equal(validateAvatarFile({ name: "face.bmp", type: "image/bmp", size: 1024 }).ok, false);
  });

  it("falls back to the file extension when the browser omits MIME type", () => {
    const result = validateAvatarFile({ name: "portrait.PNG", type: "", size: 2048 });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.mimeType, "image/png");
      assert.equal(result.extension, "png");
    }
  });
});

describe("avatar storage helpers", () => {
  it("builds the per-user avatar object path", () => {
    assert.equal(avatarObjectPath("user-1", "image/webp"), "user-1/avatar.webp");
  });

  it("extracts owned avatar paths and rejects unsafe URLs", () => {
    assert.equal(
      extractAvatarStoragePath(
        "https://example.supabase.co/storage/v1/object/public/avatars/user-1/avatar.jpg?v=1",
      ),
      "user-1/avatar.jpg",
    );
    assert.equal(extractAvatarStoragePath("https://evil.example/avatar.jpg"), null);
    assert.equal(
      isOwnedAvatarUrl(
        "https://example.supabase.co/storage/v1/object/public/avatars/user-1/avatar.png",
        "user-1",
      ),
      true,
    );
    assert.equal(
      isOwnedAvatarUrl(
        "https://example.supabase.co/storage/v1/object/public/avatars/other/avatar.png",
        "user-1",
      ),
      false,
    );
  });

  it("builds a monogram from the handle", () => {
    assert.equal(avatarMonogram("guest"), "G");
    assert.equal(avatarMonogram(""), "?");
  });
});

describe("profile update paths", () => {
  it("only includes display_name and avatar_url in the update payload", () => {
    assert.deepEqual(profileUpdatePayload({ displayName: "  Ada  ", avatarUrl: null }), {
      display_name: "Ada",
      avatar_url: null,
    });
    assert.deepEqual(profileUpdatePayload({ avatarUrl: "https://cdn.example/a.jpg" }), {
      avatar_url: "https://cdn.example/a.jpg",
    });
  });

  it("maps avatar_url from joined profile rows", () => {
    const post = mapPostRow({
      id: "p1",
      author_id: "u1",
      title: "Title",
      media_url: "/x.jpg",
      media_type: "image",
      mime_type: "image/jpeg",
      tag: "Classic",
      score: 1,
      upvotes: 1,
      downvotes: 0,
      comment_count: 0,
      status: "published",
      created_at: "2026-12-24T12:00:00.000Z",
      profiles: { handle: "guest", avatar_url: "https://cdn.example/a.jpg" },
    });
    assert.equal(post.author_handle, "guest");
    assert.equal(post.author_avatar_url, "https://cdn.example/a.jpg");

    const comment = mapCommentRow({
      id: "c1",
      post_id: "p1",
      parent_id: null,
      author_id: "u1",
      body: "hi",
      status: "published",
      created_at: "2026-12-24T12:00:00.000Z",
      profiles: [{ handle: "guest", avatar_url: null }],
    });
    assert.equal(comment.author_avatar_url, null);
  });

  it("applies a new avatar to authored posts and comments only", () => {
    const updated = applyAvatarToAuthoredItems(
      [
        { author_id: "u1", author_avatar_url: null },
        { author_id: "u2", author_avatar_url: null },
      ],
      "u1",
      "data:image/png;base64,abc",
    );
    assert.equal(updated[0]?.author_avatar_url, "data:image/png;base64,abc");
    assert.equal(updated[1]?.author_avatar_url, null);
  });
});

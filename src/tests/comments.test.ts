import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCommentTree,
  commentsForPost,
  countComments,
  mergeCommentsForPost,
  publishedCommentCount,
  shouldFetchPostComments,
} from "../lib/comments.ts";
import type { Comment } from "../lib/types.ts";

function comment(partial: Partial<Comment> & Pick<Comment, "id" | "parent_id">): Comment {
  return {
    post_id: "p1",
    author_id: "a",
    body: partial.id,
    status: "published",
    created_at: "2026-12-24T12:00:00.000Z",
    ...partial,
  };
}

describe("nested comment tree", () => {
  it("builds roots and nested replies at least two levels deep", () => {
    const tree = buildCommentTree([
      comment({ id: "root", parent_id: null, created_at: "2026-12-24T12:00:00.000Z" }),
      comment({ id: "child", parent_id: "root", created_at: "2026-12-24T12:01:00.000Z" }),
      comment({ id: "grandchild", parent_id: "child", created_at: "2026-12-24T12:02:00.000Z" }),
      comment({ id: "other", parent_id: null, created_at: "2026-12-24T12:03:00.000Z" }),
    ]);

    assert.equal(tree.length, 2);
    assert.equal(tree[0]?.id, "root");
    assert.equal(tree[0]?.depth, 0);
    assert.equal(tree[0]?.replies[0]?.id, "child");
    assert.equal(tree[0]?.replies[0]?.depth, 1);
    assert.equal(tree[0]?.replies[0]?.replies[0]?.id, "grandchild");
    assert.equal(tree[0]?.replies[0]?.replies[0]?.depth, 2);
    assert.equal(countComments(tree), 4);
  });

  it("omits hidden comments unless requested", () => {
    const comments = [
      comment({ id: "visible", parent_id: null }),
      comment({ id: "hidden", parent_id: null, status: "hidden" }),
    ];
    assert.equal(buildCommentTree(comments).length, 1);
    assert.equal(buildCommentTree(comments, true).length, 2);
  });
});

describe("on-demand comment loading", () => {
  it("does not fetch comments for the whole feed up front", () => {
    assert.equal(
      shouldFetchPostComments({
        demoMode: false,
        loadedPostIds: [],
        loadingPostIds: [],
        postId: "p1",
      }),
      true,
    );
    assert.equal(
      shouldFetchPostComments({
        demoMode: true,
        loadedPostIds: [],
        loadingPostIds: [],
        postId: "p1",
      }),
      false,
    );
  });

  it("skips a post whose comments are already loaded or in flight", () => {
    assert.equal(
      shouldFetchPostComments({
        demoMode: false,
        loadedPostIds: ["p1"],
        loadingPostIds: [],
        postId: "p1",
      }),
      false,
    );
    assert.equal(
      shouldFetchPostComments({
        demoMode: false,
        loadedPostIds: [],
        loadingPostIds: ["p1"],
        postId: "p1",
      }),
      false,
    );
  });

  it("merges comments for one post and keeps comment_count in sync", () => {
    const existing = [
      comment({ id: "old", parent_id: null, post_id: "p1" }),
      comment({ id: "other", parent_id: null, post_id: "p2" }),
    ];
    const incoming = [
      comment({ id: "fresh", parent_id: null, post_id: "p1" }),
      comment({ id: "hidden", parent_id: null, post_id: "p1", status: "hidden" }),
    ];
    const merged = mergeCommentsForPost(existing, "p1", incoming);
    assert.deepEqual(
      commentsForPost(merged, "p1").map((item) => item.id),
      ["fresh", "hidden"],
    );
    assert.equal(commentsForPost(merged, "p2").length, 1);
    assert.equal(publishedCommentCount(merged, "p1"), 1);
  });
});

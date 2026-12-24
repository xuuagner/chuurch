import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCommentTree, countComments } from "../lib/comments.ts";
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

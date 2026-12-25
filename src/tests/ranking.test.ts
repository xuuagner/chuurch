import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterPosts, hotScore, sortPosts, visibleFeed } from "../lib/ranking.ts";
import type { Post } from "../lib/types.ts";

const now = Date.parse("2026-12-24T18:00:00.000Z");

function post(partial: Partial<Post> & Pick<Post, "id" | "score" | "created_at">): Post {
  return {
    author_id: "a",
    title: partial.id,
    media_url: "/demo-memes/01-tigers-frosted-flakes.jpg",
    media_type: "image",
    mime_type: "image/jpeg",
    tag: "Classic",
    upvotes: Math.max(partial.score, 0),
    downvotes: 0,
    comment_count: 0,
    status: "published",
    ...partial,
  };
}

describe("hot ranking", () => {
  it("ranks a newer post above an older post with the same score", () => {
    const newer = hotScore(10, "2026-12-24T17:00:00.000Z", now);
    const older = hotScore(10, "2026-12-23T18:00:00.000Z", now);
    assert.ok(newer > older);
  });

  it("ranks a higher score above a lower score at the same age", () => {
    const created = "2026-12-24T12:00:00.000Z";
    assert.ok(hotScore(40, created, now) > hotScore(8, created, now));
  });

  it("sorts hot, new, and top differently", () => {
    const posts = [
      post({ id: "old-high", score: 90, created_at: "2026-12-20T18:00:00.000Z" }),
      post({ id: "fresh-mid", score: 20, created_at: "2026-12-24T17:30:00.000Z" }),
      post({ id: "fresh-low", score: 4, created_at: "2026-12-24T17:50:00.000Z" }),
    ];

    assert.deepEqual(
      sortPosts(posts, "new", now).map((item) => item.id),
      ["fresh-low", "fresh-mid", "old-high"],
    );
    assert.deepEqual(
      sortPosts(posts, "top", now).map((item) => item.id),
      ["old-high", "fresh-mid", "fresh-low"],
    );
    assert.equal(sortPosts(posts, "hot", now)[0]?.id, "fresh-mid");
  });
});

describe("feed filters", () => {
  it("hides unpublished posts and filters by tag", () => {
    const posts = [
      post({ id: "classic", score: 1, created_at: "2026-12-24T17:00:00.000Z", tag: "Classic" }),
      post({
        id: "clip",
        score: 1,
        created_at: "2026-12-24T17:00:00.000Z",
        tag: "Chaos",
        media_type: "video",
        mime_type: "video/mp4",
      }),
      post({
        id: "hidden",
        score: 1,
        created_at: "2026-12-24T17:00:00.000Z",
        status: "hidden",
      }),
    ];

    assert.deepEqual(
      filterPosts(posts, "All").map((item) => item.id),
      ["classic", "clip"],
    );
    assert.deepEqual(
      filterPosts(posts, "Video").map((item) => item.id),
      ["clip"],
    );
    assert.equal(visibleFeed(posts, "new", "Classic").length, 1);
  });
});

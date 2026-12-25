import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  appendFeedPage,
  dedupePostsById,
  FEED_PAGE_SIZE,
  feedPageRange,
  liveFeedQuery,
  nextVisibleCount,
  pageHasMore,
  sliceVisibleFeed,
} from "../lib/feed.ts";
import type { Post } from "../lib/types.ts";

function post(id: string, createdAt = "2026-12-24T12:00:00.000Z"): Post {
  return {
    id,
    author_id: "a",
    title: id,
    media_url: "/demo-memes/01-tigers-frosted-flakes.jpg",
    media_type: "image",
    mime_type: "image/jpeg",
    tag: "Classic",
    score: 1,
    upvotes: 1,
    downvotes: 0,
    comment_count: 0,
    status: "published",
    created_at: createdAt,
  };
}

describe("feed pagination", () => {
  it("uses 20-post pages", () => {
    assert.equal(FEED_PAGE_SIZE, 20);
    assert.deepEqual(feedPageRange(0), { from: 0, to: 19 });
    assert.deepEqual(feedPageRange(1), { from: 20, to: 39 });
  });

  it("builds live queries that match the composite feed indexes", () => {
    const latest = liveFeedQuery({ sort: "new", tag: "All", pageIndex: 0 });
    assert.equal(latest.includeHidden, false);
    assert.deepEqual(latest.orders, [{ column: "created_at", ascending: false }]);
    assert.equal(latest.from, 0);
    assert.equal(latest.to, 19);

    const top = liveFeedQuery({ sort: "top", tag: "All", pageIndex: 1 });
    assert.deepEqual(top.orders, [
      { column: "score", ascending: false },
      { column: "created_at", ascending: false },
    ]);
    assert.equal(top.from, 20);
    assert.equal(top.to, 39);

    const tagged = liveFeedQuery({ sort: "new", tag: "Classic", pageIndex: 0 });
    assert.equal(tagged.tag, "Classic");
    assert.equal(tagged.includeVideoMedia, false);

    const video = liveFeedQuery({ sort: "hot", tag: "Video", pageIndex: 0 });
    assert.equal(video.tag, null);
    assert.equal(video.includeVideoMedia, true);
    assert.deepEqual(video.orders, [{ column: "created_at", ascending: false }]);
  });

  it("slices demo pages and reports when another page exists", () => {
    const items = Array.from({ length: 25 }, (_, index) => index);
    assert.deepEqual(sliceVisibleFeed(items, FEED_PAGE_SIZE), items.slice(0, 20));
    assert.equal(pageHasMore(20), true);
    assert.equal(pageHasMore(14), false);
    assert.equal(nextVisibleCount(20), 40);
  });
});

describe("feed deduplication", () => {
  it("keeps the first copy of each post id", () => {
    const unique = dedupePostsById([post("a"), post("b"), post("a"), post("c")]);
    assert.deepEqual(
      unique.map((item) => item.id),
      ["a", "b", "c"],
    );
  });

  it("does not append posts that arrived again while scrolling", () => {
    const firstPage = [post("p1"), post("p2")];
    const nextPage = [post("p2"), post("p3"), post("p1")];
    const merged = appendFeedPage(firstPage, nextPage);
    assert.deepEqual(
      merged.map((item) => item.id),
      ["p1", "p2", "p3"],
    );
  });
});

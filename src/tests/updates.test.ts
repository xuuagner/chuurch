import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fallbackPreview,
  isBlockedHostname,
  isPrivateIp,
  parseOpenGraph,
} from "../lib/link-preview.ts";
import { UPDATE_BODY_MAX, UPDATE_TITLE_MAX } from "../lib/limits.ts";
import {
  buildUpdatesFeed,
  buildUpdatesRss,
  excerptFromBody,
  parseUpdatesFeedLimit,
  publicFeedCorsHeaders,
  splitBodyLinks,
  toUpdateFeedItem,
  UPDATES_FEED_CORS_ORIGIN,
  validateUpdateInput,
} from "../lib/updates.ts";
import type { UpdatePost } from "../lib/types.ts";

function update(partial: Partial<UpdatePost> = {}): UpdatePost {
  return {
    id: "u1",
    author_id: "admin",
    title: "A note",
    body: "Saw a clip.\nIt changes the archive plan. https://example.test/story",
    link_url: "https://example.test/story",
    link_title: "Example story",
    link_image: "https://example.test/og.jpg",
    link_site_name: "Example",
    media_url: "https://example.supabase.co/storage/v1/object/public/memes/admin/clip.mp4",
    mime_type: "video/mp4",
    score: 1,
    upvotes: 1,
    downvotes: 0,
    comment_count: 2,
    created_at: "2026-12-24T12:00:00.000Z",
    updated_at: null,
    ...partial,
  };
}

describe("updates feed shape", () => {
  it("returns id, title, excerpt, date, permalink, preview fields, and has_video", () => {
    const item = toUpdateFeedItem(update(), "https://chuurch-drab.vercel.app");
    assert.deepEqual(Object.keys(item).sort(), [
      "date",
      "excerpt",
      "has_video",
      "id",
      "link_image",
      "link_site_name",
      "link_title",
      "link_url",
      "permalink",
      "title",
    ]);
    assert.equal(item.permalink, "https://chuurch-drab.vercel.app/updates/u1");
    assert.equal(item.has_video, true);
    assert.match(item.excerpt, /Saw a clip/);
  });

  it("marks has_video false when no clip is attached", () => {
    const item = toUpdateFeedItem(update({ media_url: null, mime_type: null }), "https://chuurch.example");
    assert.equal(item.has_video, false);
  });

  it("wraps items in an updates array and honors limit", () => {
    const feed = buildUpdatesFeed([update({ id: "a" }), update({ id: "b" })], "https://chuurch.example", 1);
    assert.equal(feed.updates.length, 1);
    assert.equal(feed.updates[0]?.id, "a");
  });

  it("clamps the public limit", () => {
    assert.equal(parseUpdatesFeedLimit(null), 10);
    assert.equal(parseUpdatesFeedLimit("3"), 3);
    assert.equal(parseUpdatesFeedLimit("999"), 50);
    assert.equal(parseUpdatesFeedLimit("0"), 1);
  });
});

describe("updates CORS and RSS", () => {
  it("allows the named browser origin and otherwise uses a public GET wildcard", () => {
    const named = publicFeedCorsHeaders(UPDATES_FEED_CORS_ORIGIN) as Record<string, string>;
    assert.equal(named["Access-Control-Allow-Origin"], UPDATES_FEED_CORS_ORIGIN);
    assert.equal(named["Access-Control-Allow-Methods"], "GET, OPTIONS");
    const other = publicFeedCorsHeaders("https://example.test") as Record<string, string>;
    assert.equal(other["Access-Control-Allow-Origin"], "*");
  });

  it("renders an RSS channel of update permalinks", () => {
    const xml = buildUpdatesRss(
      [toUpdateFeedItem(update(), "https://chuurch-drab.vercel.app")],
      "https://chuurch-drab.vercel.app",
    );
    assert.match(xml, /<rss version="2.0">/);
    assert.match(xml, /https:\/\/chuurch-drab.vercel.app\/updates\/u1/);
    assert.match(xml, /A note/);
  });
});

describe("update text helpers", () => {
  it("builds a short excerpt and keeps body links", () => {
    assert.equal(excerptFromBody("short"), "short");
    assert.ok(excerptFromBody("x".repeat(400)).endsWith("…"));
    const segments = splitBodyLinks("See https://example.test/a and stop.");
    assert.equal(segments.some((segment) => segment.type === "link" && segment.value === "https://example.test/a"), true);
  });

  it("validates title, body, and optional http links from the shared limits", () => {
    assert.equal(UPDATE_TITLE_MAX, 140);
    assert.equal(UPDATE_BODY_MAX, 4000);
    assert.equal(validateUpdateInput({ title: "Hi", body: "Note" }).ok, true);
    assert.equal(validateUpdateInput({ title: "", body: "Note" }).ok, false);
    assert.equal(validateUpdateInput({ title: "x".repeat(UPDATE_TITLE_MAX + 1), body: "Note" }).ok, false);
    assert.equal(validateUpdateInput({ title: "Hi", body: "x".repeat(UPDATE_BODY_MAX + 1) }).ok, false);
    assert.equal(validateUpdateInput({ title: "Hi", body: "Note", linkUrl: "ftp://x" }).ok, false);
  });
});

describe("link preview parsing", () => {
  it("reads Open Graph tags and falls back to the hostname", () => {
    const preview = parseOpenGraph(
      `<html><head>
        <meta property="og:title" content="Headline">
        <meta property="og:image" content="/cover.jpg">
        <meta property="og:site_name" content="Daily">
      </head></html>`,
      "https://news.example/story",
    );
    assert.equal(preview.title, "Headline");
    assert.equal(preview.image, "https://news.example/cover.jpg");
    assert.equal(preview.siteName, "Daily");
    assert.equal(fallbackPreview("https://news.example/story").siteName, "news.example");
  });

  it("blocks private hosts used for SSRF", () => {
    assert.equal(isPrivateIp("127.0.0.1"), true);
    assert.equal(isPrivateIp("10.0.0.4"), true);
    assert.equal(isPrivateIp("192.168.1.9"), true);
    assert.equal(isPrivateIp("8.8.8.8"), false);
    assert.equal(isBlockedHostname("localhost"), true);
    assert.equal(isBlockedHostname("example.com"), false);
  });
});

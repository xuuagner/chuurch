import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canUseNativeShare,
  downloadFilename,
  IMAGE_MAX_BYTES,
  pickActiveVideoId,
  postPermalink,
  readFeedMutedPreference,
  shouldLoadNearbyVideo,
  shouldPlayVisibleVideo,
  VIDEO_AUTOPLAY_THRESHOLD,
  VIDEO_MAX_BYTES,
  validateMediaFile,
  writeFeedMutedPreference,
} from "../lib/media.ts";

describe("media validation", () => {
  it("accepts jpg, png, gif, and webp within 10 MB", () => {
    for (const [name, type] of [
      ["meme.jpg", "image/jpeg"],
      ["meme.png", "image/png"],
      ["meme.gif", "image/gif"],
      ["meme.webp", "image/webp"],
    ] as const) {
      const result = validateMediaFile({ name, type, size: 1024 });
      assert.equal(result.ok, true);
      if (result.ok) {
        assert.equal(result.mediaType, "image");
        assert.equal(result.mimeType, type);
      }
    }
  });

  it("accepts mp4 within 25 MB", () => {
    const result = validateMediaFile({ name: "clip.mp4", type: "video/mp4", size: VIDEO_MAX_BYTES });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.mediaType, "video");
      assert.equal(result.mimeType, "video/mp4");
    }
  });

  it("rejects oversized images and videos", () => {
    const image = validateMediaFile({ name: "huge.png", type: "image/png", size: IMAGE_MAX_BYTES + 1 });
    const video = validateMediaFile({ name: "huge.mp4", type: "video/mp4", size: VIDEO_MAX_BYTES + 1 });
    assert.equal(image.ok, false);
    assert.equal(video.ok, false);
  });

  it("rejects unsupported types such as webm and pdf", () => {
    assert.equal(validateMediaFile({ name: "clip.webm", type: "video/webm", size: 1000 }).ok, false);
    assert.equal(validateMediaFile({ name: "notes.pdf", type: "application/pdf", size: 1000 }).ok, false);
  });

  it("falls back to the file extension when the browser omits MIME type", () => {
    const result = validateMediaFile({ name: "archive.MP4", type: "", size: 2048 });
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.mimeType, "video/mp4");
  });
});

describe("viewport video playback", () => {
  it("autoplays only when at least half of the MP4 is visible", () => {
    assert.equal(VIDEO_AUTOPLAY_THRESHOLD, 0.5);
    assert.equal(shouldPlayVisibleVideo(0.49), false);
    assert.equal(shouldPlayVisibleVideo(0.5), true);
    assert.equal(shouldPlayVisibleVideo(1), true);
  });

  it("loads a video only when it is near the viewport", () => {
    assert.equal(shouldLoadNearbyVideo(false), false);
    assert.equal(shouldLoadNearbyVideo(true), true);
  });

  it("plays only the most visible video when several are on screen", () => {
    assert.equal(
      pickActiveVideoId([
        { id: "a", ratio: 0.4 },
        { id: "b", ratio: 0.72 },
        { id: "c", ratio: 0.61 },
      ]),
      "b",
    );
    assert.equal(pickActiveVideoId([{ id: "a", ratio: 0.2 }]), null);
  });
});

describe("feed sound preference", () => {
  it("starts muted and treats only an explicit unmute as sound-on", () => {
    assert.equal(readFeedMutedPreference(null), true);
    assert.equal(readFeedMutedPreference("1"), true);
    assert.equal(readFeedMutedPreference("0"), false);
    assert.equal(writeFeedMutedPreference(true), "1");
    assert.equal(writeFeedMutedPreference(false), "0");
  });
});

describe("download filenames and permalinks", () => {
  it("builds a slug filename from the post title and media type", () => {
    assert.equal(
      downloadFilename("The circus is just one of my careers.", "/demo-memes/01.jpg", "image/jpeg"),
      "the-circus-is-just-one-of-my-careers.jpg",
    );
    assert.equal(downloadFilename("???", "https://cdn.example/clip.mp4", "video/mp4"), "chuurch-post.mp4");
    assert.equal(downloadFilename("Loop", "/demo-memes/party.gif", "image/gif"), "loop.gif");
  });

  it("builds a stable per-post permalink", () => {
    assert.equal(postPermalink("https://chuurch.example/", "abc 1"), "https://chuurch.example/post/abc%201");
  });
});

describe("share helpers", () => {
  it("uses the native share sheet only when the browser exposes it", () => {
    assert.equal(canUseNativeShare(undefined), false);
    assert.equal(canUseNativeShare(async () => undefined), true);
    assert.equal(
      canUseNativeShare(async () => undefined, () => false, { url: "https://chuurch.example/post/1" }),
      false,
    );
  });
});

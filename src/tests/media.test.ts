import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  IMAGE_MAX_BYTES,
  shouldPlayVisibleVideo,
  VIDEO_AUTOPLAY_THRESHOLD,
  VIDEO_MAX_BYTES,
  validateMediaFile,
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
});

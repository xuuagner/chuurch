import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyVoteDelta, nextVote } from "../lib/votes.ts";

describe("vote toggle state", () => {
  it("casts a vote from a neutral state", () => {
    assert.equal(nextVote(0, 1), 1);
    assert.equal(nextVote(0, -1), -1);
  });

  it("toggles the active vote off", () => {
    assert.equal(nextVote(1, 1), 0);
    assert.equal(nextVote(-1, -1), 0);
  });

  it("flips cleanly between upvote and downvote", () => {
    assert.equal(nextVote(1, -1), -1);
    assert.equal(nextVote(-1, 1), 1);
  });

  it("updates score, upvotes, and downvotes for each transition", () => {
    const start = { score: 4, upvotes: 5, downvotes: 1 };
    const up = applyVoteDelta(start, 0, 1);
    assert.deepEqual(up, { score: 5, upvotes: 6, downvotes: 1 });

    const flipped = applyVoteDelta(up, 1, -1);
    assert.deepEqual(flipped, { score: 3, upvotes: 5, downvotes: 2 });

    const cleared = applyVoteDelta(flipped, -1, 0);
    assert.deepEqual(cleared, { score: 4, upvotes: 5, downvotes: 1 });
  });
});

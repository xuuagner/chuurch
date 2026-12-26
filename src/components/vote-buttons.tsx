"use client";

import type { VoteState } from "@/lib/votes";

export function VoteButtons({
  score,
  vote,
  onVote,
}: {
  score: number;
  vote: VoteState;
  onVote: (value: 1 | -1) => void;
}) {
  return (
    <div className="inline-flex items-center gap-3">
      <button
        type="button"
        aria-label="Upvote"
        aria-pressed={vote === 1}
        className={`card-action ${vote === 1 ? "is-active" : ""}`}
        onClick={() => onVote(1)}
      >
        ▲
      </button>
      <span className="text-[13px] font-medium tabular-nums text-[var(--text)]">{score}</span>
      <button
        type="button"
        aria-label="Downvote"
        aria-pressed={vote === -1}
        className={`card-action ${vote === -1 ? "is-active" : ""}`}
        onClick={() => onVote(-1)}
      >
        ▼
      </button>
    </div>
  );
}

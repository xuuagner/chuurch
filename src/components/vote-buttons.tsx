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
    <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg-elev)] p-1">
      <button
        type="button"
        aria-label="Upvote"
        aria-pressed={vote === 1}
        className={`inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-sm ${
          vote === 1 ? "silver-cta" : "text-[var(--text-2)]"
        }`}
        onClick={() => onVote(1)}
      >
        ▲
      </button>
      <span className="min-w-8 text-center text-sm font-semibold tabular-nums text-[var(--text)]">{score}</span>
      <button
        type="button"
        aria-label="Downvote"
        aria-pressed={vote === -1}
        className={`inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-sm ${
          vote === -1 ? "silver-cta" : "text-[var(--text-2)]"
        }`}
        onClick={() => onVote(-1)}
      >
        ▼
      </button>
    </div>
  );
}

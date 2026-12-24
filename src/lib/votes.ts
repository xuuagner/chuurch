import type { VoteValue } from "./types";

export type VoteState = VoteValue | 0;

export function nextVote(current: VoteState, clicked: VoteValue): VoteState {
  if (current === clicked) return 0;
  return clicked;
}

export function applyVoteDelta(
  post: { score: number; upvotes: number; downvotes: number },
  previous: VoteState,
  next: VoteState,
): { score: number; upvotes: number; downvotes: number } {
  let { score, upvotes, downvotes } = post;
  if (previous === 1) {
    upvotes -= 1;
    score -= 1;
  } else if (previous === -1) {
    downvotes -= 1;
    score += 1;
  }
  if (next === 1) {
    upvotes += 1;
    score += 1;
  } else if (next === -1) {
    downvotes += 1;
    score -= 1;
  }
  return { score, upvotes, downvotes };
}

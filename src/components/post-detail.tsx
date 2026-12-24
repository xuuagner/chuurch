"use client";

import { useHydrated } from "@/lib/use-hydrated";
import { useChuurch } from "./chuurch-provider";
import { MemeCard } from "./meme-card";
import { CommentThread } from "./comment-thread";

export function PostDetail({ id }: { id: string }) {
  const hydrated = useHydrated();
  const { ready, posts, user } = useChuurch();
  const post = posts.find((item) => item.id === id);

  if (!hydrated || !ready) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading post…</p>;
  }

  if (!post || (post.status === "hidden" && user?.role !== "admin" && user?.id !== post.author_id)) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">That meme is gone or hidden.</p>;
  }

  return (
    <div className="feed-shell pt-6">
      <MemeCard post={post} />
      <CommentThread postId={post.id} />
    </div>
  );
}

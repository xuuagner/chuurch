"use client";

import { useEffect, useState } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import type { Post } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { MemeCard } from "./meme-card";
import { CommentThread } from "./comment-thread";

export function PostDetail({ id }: { id: string }) {
  const hydrated = useHydrated();
  const { ready, posts, user, loadPost } = useChuurch();
  const cached = posts.find((item) => item.id === id) ?? null;
  const [lookup, setLookup] = useState<{ id: string; post: Post | null } | null>(null);
  const fetched = lookup?.id === id ? lookup.post : null;
  const post = cached ?? fetched;
  const lookupDone = Boolean(cached) || lookup?.id === id;

  useEffect(() => {
    if (!hydrated || !ready || cached) return;
    let cancelled = false;
    void loadPost(id)
      .then((next) => {
        if (!cancelled) setLookup({ id, post: next });
      })
      .catch(() => {
        if (!cancelled) setLookup({ id, post: null });
      });
    return () => {
      cancelled = true;
    };
  }, [cached, hydrated, id, loadPost, ready]);

  if (!hydrated || !ready || (!post && !lookupDone)) {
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

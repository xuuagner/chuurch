"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FEED_PAGE_SIZE,
  nextVisibleCount,
  sliceVisibleFeed,
} from "@/lib/feed";
import { filterPosts, sortPosts, visibleFeed } from "@/lib/ranking";
import { useHydrated } from "@/lib/use-hydrated";
import { useChuurch } from "./chuurch-provider";
import { useFeedQuery } from "./feed-query";
import { MemeCard } from "./meme-card";

export function Feed() {
  const hydrated = useHydrated();
  const {
    ready,
    posts,
    error,
    user,
    demoMode,
    feedHasMore,
    feedLoadingMore,
    setFeedQuery,
    loadMorePosts,
  } = useChuurch();
  const { sort, tag } = useFeedQuery();
  const [demoPage, setDemoPage] = useState({ sort, tag, count: FEED_PAGE_SIZE });
  const demoVisibleCount =
    demoPage.sort === sort && demoPage.tag === tag ? demoPage.count : FEED_PAGE_SIZE;
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void setFeedQuery({ sort, tag });
  }, [setFeedQuery, sort, tag]);

  const ranked = useMemo(() => {
    const newest = posts.reduce((max, post) => Math.max(max, Date.parse(post.created_at) || 0), 0);
    const now = newest + 60_000;
    if (demoMode) {
      return visibleFeed(posts, sort, tag, user?.role === "admin", now);
    }
    const filtered = filterPosts(posts, tag, user?.role === "admin");
    if (sort === "hot") return sortPosts(filtered, "hot", now);
    return filtered;
  }, [demoMode, posts, sort, tag, user?.role]);

  const items = demoMode ? sliceVisibleFeed(ranked, demoVisibleCount) : ranked;
  const hasMore = demoMode ? ranked.length > demoVisibleCount : feedHasMore;
  const loadingMore = demoMode ? false : feedLoadingMore;

  const loadMore = () => {
    if (demoMode) {
      setDemoPage({ sort, tag, count: nextVisibleCount(demoVisibleCount) });
      return;
    }
    void loadMorePosts();
  };

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loadingMore) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (demoMode) {
          setDemoPage({ sort, tag, count: nextVisibleCount(demoVisibleCount) });
          return;
        }
        void loadMorePosts();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [demoMode, demoVisibleCount, hasMore, loadMorePosts, loadingMore, items.length, sort, tag]);

  if (!hydrated) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading memes…</p>;
  }

  return (
    <div className="feed-shell pt-6">
      {error ? <p className="py-8 text-sm text-[var(--text-2)]">{error}</p> : null}
      {!ready ? <p className="py-8 text-sm text-[var(--muted)]">Loading memes…</p> : null}
      {ready && items.length === 0 ? (
        <p className="py-8 text-sm text-[var(--muted)]">No memes in this lane yet.</p>
      ) : null}

      <div className="feed-list">
        {items.map((post) => (
          <MemeCard key={post.id} post={post} />
        ))}
      </div>

      {ready && items.length > 0 ? (
        <div className="flex flex-col items-center gap-3 py-8">
          {hasMore ? (
            <>
              <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />
              {loadingMore ? (
                <p className="text-sm text-[var(--muted)]">Loading more memes…</p>
              ) : (
                <button type="button" className="ghost-btn h-10 px-4 text-sm" onClick={loadMore}>
                  Load more
                </button>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--muted)]">You&apos;re caught up. No more memes in this lane.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  FEED_PAGE_SIZE,
  nextVisibleCount,
  sliceVisibleFeed,
} from "@/lib/feed";
import { filterPosts, sortPosts, visibleFeed } from "@/lib/ranking";
import { SORT_MODES, TAG_FILTERS, type SortMode, type TagFilter } from "@/lib/types";
import { useHydrated } from "@/lib/use-hydrated";
import { useChuurch } from "./chuurch-provider";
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
  const [sort, setSort] = useState<SortMode>("hot");
  const [tag, setTag] = useState<TagFilter>("All");
  const [demoVisibleCount, setDemoVisibleCount] = useState(FEED_PAGE_SIZE);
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
      setDemoVisibleCount((count) => nextVisibleCount(count));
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
          setDemoVisibleCount((count) => nextVisibleCount(count));
          return;
        }
        void loadMorePosts();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [demoMode, hasMore, loadMorePosts, loadingMore, items.length]);

  if (!hydrated) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading memes…</p>;
  }

  return (
    <div className="feed-shell pt-6">
      <div className="flex gap-2 overflow-x-auto pb-2">
        {SORT_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold capitalize ${
              sort === mode ? "silver-cta" : "ghost-btn"
            }`}
            onClick={() => {
              setSort(mode);
              setDemoVisibleCount(FEED_PAGE_SIZE);
            }}
          >
            {mode}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-3">
        {TAG_FILTERS.map((item) => (
          <button
            key={item}
            type="button"
            className={`h-9 shrink-0 rounded-full px-3 text-sm ${
              tag === item ? "silver-cta font-semibold" : "ghost-btn"
            }`}
            onClick={() => {
              setTag(item);
              setDemoVisibleCount(FEED_PAGE_SIZE);
            }}
          >
            {item}
          </button>
        ))}
      </div>

      {error ? <p className="py-8 text-sm text-[var(--text-2)]">{error}</p> : null}
      {!ready ? <p className="py-8 text-sm text-[var(--muted)]">Loading memes…</p> : null}
      {ready && items.length === 0 ? (
        <p className="py-8 text-sm text-[var(--muted)]">No memes in this lane yet.</p>
      ) : null}

      <div className="mt-2 flex flex-col gap-5">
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
                <button type="button" className="ghost-btn h-10 rounded-full px-4 text-sm" onClick={loadMore}>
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

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { nextVisibleCount, sliceVisibleFeed } from "@/lib/feed";
import { UPDATES_PAGE_SIZE } from "@/lib/updates";
import { useHydrated } from "@/lib/use-hydrated";
import { useChuurch } from "./chuurch-provider";
import { UpdateCard } from "./update-card";

export function UpdatesFeed() {
  const hydrated = useHydrated();
  const {
    ready,
    updates,
    error,
    user,
    demoMode,
    updatesHasMore,
    updatesLoadingMore,
    loadUpdates,
    loadMoreUpdates,
  } = useChuurch();
  const [visibleCount, setVisibleCount] = useState(UPDATES_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hydrated || demoMode) return;
    void loadUpdates();
  }, [demoMode, hydrated, loadUpdates]);

  const ranked = [...updates].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const items = demoMode ? sliceVisibleFeed(ranked, visibleCount) : ranked;
  const hasMore = demoMode ? ranked.length > visibleCount : updatesHasMore;
  const loadingMore = demoMode ? false : updatesLoadingMore;

  const loadMore = () => {
    if (demoMode) {
      setVisibleCount((count) => nextVisibleCount(count));
      return;
    }
    void loadMoreUpdates();
  };

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || loadingMore) return;
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        if (demoMode) {
          setVisibleCount((count) => nextVisibleCount(count));
          return;
        }
        void loadMoreUpdates();
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [demoMode, hasMore, loadMoreUpdates, loadingMore, items.length]);

  if (!hydrated) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading updates…</p>;
  }

  return (
    <div className="feed-shell pt-6">
      <div className="mb-5 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Updates</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Notes on stories and videos, newest first.</p>
        </div>
        {user?.role === "admin" ? (
          <Link href="/updates/new" className="gold-cta submit-btn shrink-0 whitespace-nowrap">
            New update
          </Link>
        ) : null}
      </div>

      {error ? <p className="py-8 text-sm text-[var(--text-2)]">{error}</p> : null}
      {!ready ? <p className="py-8 text-sm text-[var(--muted)]">Loading updates…</p> : null}
      {ready && items.length === 0 ? (
        <p className="py-8 text-sm text-[var(--muted)]">No updates yet.</p>
      ) : null}

      <div className="feed-list">
        {items.map((update) => (
          <UpdateCard key={update.id} update={update} />
        ))}
      </div>

      {ready && items.length > 0 ? (
        <div className="flex flex-col items-center gap-3 py-8">
          {hasMore ? (
            <>
              <div ref={sentinelRef} className="h-4 w-full" aria-hidden="true" />
              {loadingMore ? (
                <p className="text-sm text-[var(--muted)]">Loading more updates…</p>
              ) : (
                <button type="button" className="ghost-btn h-10 px-4 text-sm" onClick={loadMore}>
                  Load more
                </button>
              )}
            </>
          ) : (
            <p className="text-sm text-[var(--muted)]">You&apos;re caught up. No more updates.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

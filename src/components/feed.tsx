"use client";

import { useMemo, useState } from "react";
import { visibleFeed } from "@/lib/ranking";
import { SORT_MODES, TAG_FILTERS, type SortMode, type TagFilter } from "@/lib/types";
import { useHydrated } from "@/lib/use-hydrated";
import { useChuurch } from "./chuurch-provider";
import { MemeCard } from "./meme-card";

export function Feed() {
  const hydrated = useHydrated();
  const { ready, posts, error, user } = useChuurch();
  const [sort, setSort] = useState<SortMode>("hot");
  const [tag, setTag] = useState<TagFilter>("All");

  const items = useMemo(() => {
    const newest = posts.reduce((max, post) => Math.max(max, Date.parse(post.created_at) || 0), 0);
    return visibleFeed(posts, sort, tag, user?.role === "admin", newest + 60_000);
  }, [posts, sort, tag, user?.role]);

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
            onClick={() => setSort(mode)}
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
            onClick={() => setTag(item)}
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
    </div>
  );
}

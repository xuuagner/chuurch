"use client";

import { useEffect, useState } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import type { UpdatePost } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { CommentThread } from "./comment-thread";
import { UpdateCard } from "./update-card";

export function UpdateDetail({ id }: { id: string }) {
  const hydrated = useHydrated();
  const { ready, updates, loadUpdate } = useChuurch();
  const cached = updates.find((item) => item.id === id) ?? null;
  const [lookup, setLookup] = useState<{ id: string; update: UpdatePost | null } | null>(null);
  const fetched = lookup?.id === id ? lookup.update : null;
  const update = cached ?? fetched;
  const lookupDone = Boolean(cached) || lookup?.id === id;

  useEffect(() => {
    if (!hydrated || !ready || cached) return;
    let cancelled = false;
    void loadUpdate(id)
      .then((next) => {
        if (!cancelled) setLookup({ id, update: next });
      })
      .catch(() => {
        if (!cancelled) setLookup({ id, update: null });
      });
    return () => {
      cancelled = true;
    };
  }, [cached, hydrated, id, loadUpdate, ready]);

  if (!hydrated || !ready || (!update && !lookupDone)) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading update…</p>;
  }

  if (!update) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">That update is gone.</p>;
  }

  return (
    <div className="feed-shell pt-6">
      <UpdateCard update={update} />
      <CommentThread updateId={update.id} />
    </div>
  );
}

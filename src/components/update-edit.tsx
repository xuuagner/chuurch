"use client";

import { useEffect, useState } from "react";
import type { UpdatePost } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { UpdateForm } from "./update-form";

export function UpdateEdit({ id }: { id: string }) {
  const { ready, updates, loadUpdate } = useChuurch();
  const cached = updates.find((item) => item.id === id) ?? null;
  const [lookup, setLookup] = useState<UpdatePost | null>(cached);

  useEffect(() => {
    if (!ready || cached) return;
    void loadUpdate(id).then(setLookup);
  }, [cached, id, loadUpdate, ready]);

  const update = cached ?? lookup;
  if (!ready) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading update…</p>;
  }
  if (!update) {
    return <p className="feed-shell pt-8 text-sm text-[var(--muted)]">That update is gone.</p>;
  }
  return <UpdateForm existing={update} />;
}

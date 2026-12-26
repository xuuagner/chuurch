"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { SortMode, TagFilter } from "@/lib/types";

type FeedQueryValue = {
  sort: SortMode;
  tag: TagFilter;
  setSort: (sort: SortMode) => void;
  setTag: (tag: TagFilter) => void;
};

const FeedQueryContext = createContext<FeedQueryValue | null>(null);

export function FeedQueryProvider({ children }: { children: ReactNode }) {
  const [sort, setSort] = useState<SortMode>("hot");
  const [tag, setTag] = useState<TagFilter>("All");
  const value = useMemo(() => ({ sort, tag, setSort, setTag }), [sort, tag]);
  return <FeedQueryContext.Provider value={value}>{children}</FeedQueryContext.Provider>;
}

export function useFeedQuery() {
  const context = useContext(FeedQueryContext);
  if (!context) throw new Error("useFeedQuery must be used within FeedQueryProvider");
  return context;
}

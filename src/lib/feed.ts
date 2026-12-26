import type { Post, SortMode, Tag, TagFilter } from "./types";

export const FEED_PAGE_SIZE = 20;

export type FeedOrder = {
  column: "created_at" | "score";
  ascending: boolean;
};

export type LiveFeedQuery = {
  includeHidden: boolean;
  tag: Tag | null;
  includeVideoMedia: boolean;
  orders: FeedOrder[];
  from: number;
  to: number;
};

export function feedPageRange(pageIndex: number, pageSize = FEED_PAGE_SIZE): { from: number; to: number } {
  const safePage = Math.max(0, pageIndex);
  const from = safePage * pageSize;
  return { from, to: from + pageSize - 1 };
}

export function liveFeedQuery(options: {
  sort: SortMode;
  tag: TagFilter;
  pageIndex: number;
  includeHidden?: boolean;
  pageSize?: number;
}): LiveFeedQuery {
  const pageSize = options.pageSize ?? FEED_PAGE_SIZE;
  const { from, to } = feedPageRange(options.pageIndex, pageSize);
  const orders: FeedOrder[] =
    options.sort === "top"
      ? [
          { column: "score", ascending: false },
          { column: "created_at", ascending: false },
        ]
      : [{ column: "created_at", ascending: false }];

  return {
    includeHidden: Boolean(options.includeHidden),
    tag: options.tag === "All" || options.tag === "Video" ? null : options.tag,
    includeVideoMedia: options.tag === "Video",
    orders,
    from,
    to,
  };
}

export function dedupePostsById(posts: Post[]): Post[] {
  const seen = new Set<string>();
  const unique: Post[] = [];
  for (const post of posts) {
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    unique.push(post);
  }
  return unique;
}

export function appendFeedPage(existing: Post[], incoming: Post[]): Post[] {
  return dedupePostsById([...existing, ...incoming]);
}

export function pageHasMore(fetchedCount: number, pageSize = FEED_PAGE_SIZE): boolean {
  return fetchedCount >= pageSize;
}

export function sliceVisibleFeed<T>(items: T[], visibleCount: number): T[] {
  return items.slice(0, Math.max(0, visibleCount));
}

export function nextVisibleCount(current: number, pageSize = FEED_PAGE_SIZE): number {
  return current + pageSize;
}

export function mapPostRow(row: {
  id: string;
  author_id: string;
  title: string;
  media_url: string;
  media_type: Post["media_type"];
  mime_type: string;
  tag: Post["tag"];
  score: number;
  upvotes: number;
  downvotes: number;
  comment_count: number;
  status: Post["status"];
  created_at: string;
  profiles?: { handle?: string; avatar_url?: string | null } | { handle?: string; avatar_url?: string | null }[] | null;
}): Post {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    author_id: row.author_id,
    title: row.title,
    media_url: row.media_url,
    media_type: row.media_type,
    mime_type: row.mime_type,
    tag: row.tag,
    score: row.score,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    comment_count: row.comment_count,
    status: row.status,
    created_at: row.created_at,
    author_handle: profile?.handle,
    author_avatar_url: profile?.avatar_url ?? null,
  };
}

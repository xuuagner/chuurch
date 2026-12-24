import type { Post, SortMode, TagFilter } from "./types";

export function hotScore(score: number, createdAt: string | number | Date, now = Date.now()): number {
  const created = new Date(createdAt).getTime();
  const ageHours = Math.max(0, (now - created) / 3_600_000);
  return (score + 1) / Math.pow(ageHours + 2, 1.5);
}

export function sortPosts(posts: Post[], sort: SortMode, now = Date.now()): Post[] {
  const copy = [...posts];
  if (sort === "new") {
    return copy.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  if (sort === "top") {
    return copy.sort((a, b) => b.score - a.score || new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  return copy.sort(
    (a, b) => hotScore(b.score, b.created_at, now) - hotScore(a.score, a.created_at, now),
  );
}

export function filterPosts(posts: Post[], tag: TagFilter, includeHidden = false): Post[] {
  return posts.filter((post) => {
    if (!includeHidden && post.status !== "published") return false;
    if (tag === "All") return true;
    if (tag === "Video") return post.tag === "Video" || post.media_type === "video";
    return post.tag === tag;
  });
}

export function visibleFeed(
  posts: Post[],
  sort: SortMode,
  tag: TagFilter,
  includeHidden = false,
  now = 0,
): Post[] {
  return sortPosts(filterPosts(posts, tag, includeHidden), sort, now);
}

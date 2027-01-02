import type { Comment, CommentNode } from "./types";

export function buildCommentTree(comments: Comment[], includeHidden = false): CommentNode[] {
  const visible = comments.filter((comment) => includeHidden || comment.status === "published");
  const byParent = new Map<string | null, Comment[]>();

  for (const comment of visible) {
    const key = comment.parent_id;
    const list = byParent.get(key) ?? [];
    list.push(comment);
    byParent.set(key, list);
  }

  const knownIds = new Set(visible.map((comment) => comment.id));

  const walk = (parentId: string | null, depth: number): CommentNode[] => {
    const children = (byParent.get(parentId) ?? []).slice().sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    return children.map((comment) => ({
      ...comment,
      depth,
      replies: walk(comment.id, depth + 1),
    }));
  };

  const roots = walk(null, 0);
  const orphans = visible
    .filter((comment) => comment.parent_id && !knownIds.has(comment.parent_id))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map((comment) => ({
      ...comment,
      depth: 0,
      replies: walk(comment.id, 1),
    }));

  return [...roots, ...orphans];
}

export function countComments(nodes: CommentNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countComments(node.replies), 0);
}

export function commentsForPost(comments: Comment[], postId: string): Comment[] {
  return comments.filter((comment) => comment.post_id === postId);
}

export function commentsForUpdate(comments: Comment[], updateId: string): Comment[] {
  return comments.filter((comment) => comment.update_id === updateId);
}

export function mergeCommentsForPost(existing: Comment[], postId: string, incoming: Comment[]): Comment[] {
  const others = existing.filter((comment) => comment.post_id !== postId);
  const seen = new Set<string>();
  const merged: Comment[] = [];
  for (const comment of incoming) {
    if (comment.post_id !== postId || seen.has(comment.id)) continue;
    seen.add(comment.id);
    merged.push(comment);
  }
  return [...others, ...merged];
}

export function mergeCommentsForUpdate(existing: Comment[], updateId: string, incoming: Comment[]): Comment[] {
  const others = existing.filter((comment) => comment.update_id !== updateId);
  const seen = new Set<string>();
  const merged: Comment[] = [];
  for (const comment of incoming) {
    if (comment.update_id !== updateId || seen.has(comment.id)) continue;
    seen.add(comment.id);
    merged.push(comment);
  }
  return [...others, ...merged];
}

export function publishedCommentCount(comments: Comment[], postId: string): number {
  return comments.filter((comment) => comment.post_id === postId && comment.status === "published").length;
}

export function publishedUpdateCommentCount(comments: Comment[], updateId: string): number {
  return comments.filter((comment) => comment.update_id === updateId && comment.status === "published").length;
}

export function shouldFetchPostComments(options: {
  demoMode: boolean;
  loadedPostIds: Iterable<string>;
  loadingPostIds: Iterable<string>;
  postId: string;
}): boolean {
  if (options.demoMode) return false;
  const loaded = options.loadedPostIds instanceof Set ? options.loadedPostIds : new Set(options.loadedPostIds);
  const loading = options.loadingPostIds instanceof Set ? options.loadingPostIds : new Set(options.loadingPostIds);
  return !loaded.has(options.postId) && !loading.has(options.postId);
}

export function mapCommentRow(row: {
  id: string;
  post_id: string | null;
  update_id?: string | null;
  parent_id: string | null;
  author_id: string;
  body: string;
  status: Comment["status"];
  created_at: string;
  profiles?: { handle?: string; avatar_url?: string | null } | { handle?: string; avatar_url?: string | null }[] | null;
}): Comment {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    post_id: row.post_id,
    update_id: row.update_id ?? null,
    parent_id: row.parent_id,
    author_id: row.author_id,
    body: row.body,
    status: row.status,
    created_at: row.created_at,
    author_handle: profile?.handle,
    author_avatar_url: profile?.avatar_url ?? null,
  };
}

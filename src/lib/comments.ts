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

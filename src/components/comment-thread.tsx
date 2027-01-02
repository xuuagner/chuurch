"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buildCommentTree, commentsForPost, commentsForUpdate } from "@/lib/comments";
import { COMMENT_MAX } from "@/lib/limits";
import type { CommentNode } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { AdminActions } from "./admin-actions";
import { Avatar } from "./avatar";

type ThreadTarget = { postId: string; updateId?: never } | { updateId: string; postId?: never };

function Composer({
  target,
  parentId,
  onDone,
}: {
  target: ThreadTarget;
  parentId: string | null;
  onDone?: () => void;
}) {
  const { addComment, addUpdateComment, user, demoMode } = useChuurch();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mt-3 flex flex-col gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!demoMode && !user) {
          router.push("/login");
          return;
        }
        try {
          if (target.updateId) {
            await addUpdateComment(target.updateId, body, parentId);
          } else if (target.postId) {
            await addComment(target.postId, body, parentId);
          }
          setBody("");
          setError(null);
          onDone?.();
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not post comment.");
        }
      }}
    >
      <textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder={parentId ? "Write a reply" : "Add a comment"}
        maxLength={COMMENT_MAX}
        rows={3}
        className="w-full resize-y rounded-[4px] border border-[var(--line)] bg-[var(--bg-elev)] px-3 py-2 text-sm text-[var(--text)] outline-none"
      />
      {error ? <p className="text-sm text-[var(--text-2)]">{error}</p> : null}
      <button type="submit" className="gold-cta h-10 self-start px-4 text-sm font-semibold">
        {parentId ? "Reply" : "Comment"}
      </button>
    </form>
  );
}

function CommentItem({ node, target }: { node: CommentNode; target: ThreadTarget }) {
  const { user, hideComment, deleteComment } = useChuurch();
  const [replying, setReplying] = useState(false);
  const canModerate = user?.role === "admin" || user?.id === node.author_id;
  const indent = Math.min(node.depth, 4) * 16;

  return (
    <div style={{ marginLeft: indent }} className="border-l border-[var(--line)] pl-3">
      <div className="rounded-[4px] bg-[var(--bg-elev)] px-3 py-2">
        <p className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <Avatar src={node.author_avatar_url} handle={node.author_handle ?? "anon"} size={20} />
          <span>
            @{node.author_handle ?? "anon"}
            {node.status === "hidden" ? " · hidden" : ""}
          </span>
        </p>
        <p className="mt-1 text-sm leading-6 text-[var(--text)]">{node.body}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="text-xs text-[var(--text-2)] hover:underline"
            onClick={() => setReplying((value) => !value)}
          >
            Reply
          </button>
          {canModerate ? (
            <AdminActions
              onHide={() => void hideComment(node.id)}
              onDelete={() => void deleteComment(node.id)}
            />
          ) : null}
        </div>
        {replying ? <Composer target={target} parentId={node.id} onDone={() => setReplying(false)} /> : null}
      </div>
      <div className="mt-3 flex flex-col gap-3">
        {node.replies.map((reply) => (
          <CommentItem key={reply.id} node={reply} target={target} />
        ))}
      </div>
    </div>
  );
}

export function CommentThread({ postId, updateId }: { postId?: string; updateId?: string }) {
  const { comments, user, demoMode, loadComments, loadUpdateComments, commentsLoading } = useChuurch();
  const target: ThreadTarget | null = updateId ? { updateId } : postId ? { postId } : null;
  const loadingKey = updateId ?? postId ?? "";
  const loading = Boolean(commentsLoading[loadingKey]);

  useEffect(() => {
    if (demoMode) return;
    if (updateId) {
      void loadUpdateComments(updateId);
      return;
    }
    if (postId) void loadComments(postId);
  }, [demoMode, loadComments, loadUpdateComments, postId, updateId]);

  if (!target) return null;

  const tree = buildCommentTree(
    target.updateId ? commentsForUpdate(comments, target.updateId) : commentsForPost(comments, target.postId ?? ""),
    user?.role === "admin",
  );

  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-[var(--text)]">Comments</h2>
      <Composer target={target} parentId={null} />
      <div className="mt-5 flex flex-col gap-3">
        {loading ? <p className="text-sm text-[var(--muted)]">Loading comments…</p> : null}
        {!loading && tree.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No comments yet. Start the thread.</p>
        ) : (
          tree.map((node) => <CommentItem key={node.id} node={node} target={target} />)
        )}
      </div>
    </section>
  );
}

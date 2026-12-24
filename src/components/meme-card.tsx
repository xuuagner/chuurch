"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChuurch } from "./chuurch-provider";
import { AdminActions } from "./admin-actions";
import { MediaPlayer } from "./media-player";
import { ShareButton } from "./share-button";
import { VoteButtons } from "./vote-buttons";
import type { Post } from "@/lib/types";

export function MemeCard({ post }: { post: Post }) {
  const { user, votes, vote, hidePost, deletePost, demoMode } = useChuurch();
  const router = useRouter();
  const currentVote = votes[post.id] ?? 0;
  const canModerate = user?.role === "admin" || user?.id === post.author_id;

  return (
    <article className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--bg-card)]">
      <div className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <Link href={`/post/${post.id}`} className="block text-base font-semibold leading-snug text-[var(--text)]">
            {post.title}
          </Link>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {post.author_handle ?? "anon"} · {post.tag}
            {post.status === "hidden" ? " · hidden" : ""}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-[var(--line)] px-2.5 py-1 text-xs text-[var(--text-2)]">
          {post.tag}
        </span>
      </div>

      <MediaPlayer src={post.media_url} mediaType={post.media_type} title={post.title} />

      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <VoteButtons
          score={post.score}
          vote={currentVote}
          onVote={(value) => {
            if (!demoMode && !user) {
              router.push("/login");
              return;
            }
            void vote(post.id, value);
          }}
        />
        <Link href={`/post/${post.id}`} className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm">
          {post.comment_count} {post.comment_count === 1 ? "comment" : "comments"}
        </Link>
        <ShareButton postId={post.id} />
        {canModerate ? (
          <AdminActions
            onHide={() => void hidePost(post.id)}
            onDelete={() => void deletePost(post.id)}
          />
        ) : null}
      </div>
    </article>
  );
}

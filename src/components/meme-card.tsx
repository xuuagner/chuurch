"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useChuurch } from "./chuurch-provider";
import { AdminActions } from "./admin-actions";
import { Avatar } from "./avatar";
import { DownloadButton } from "./download-button";
import { MediaPlayer } from "./media-player";
import { ShareButton } from "./share-button";
import { VoteButtons } from "./vote-buttons";
import type { Post } from "@/lib/types";

export function MemeCard({ post }: { post: Post }) {
  const { user, votes, vote, hidePost, deletePost, demoMode } = useChuurch();
  const router = useRouter();
  const currentVote = votes[post.id] ?? 0;
  const canModerate = user?.role === "admin" || user?.id === post.author_id;
  const handle = post.author_handle ?? "anon";

  return (
    <article className="meme-card">
      <span className="meme-card-corner meme-card-corner-tl" />
      <span className="meme-card-corner meme-card-corner-tr" />
      <span className="meme-card-corner meme-card-corner-bl" />
      <span className="meme-card-corner meme-card-corner-br" />

      <div className="meme-card-header">
        <Link href={`/post/${post.id}`} className="meme-title">
          {post.title}
        </Link>
        <p className="meme-meta">
          <Avatar src={post.author_avatar_url} handle={handle} size={20} />
          <span>
            @{handle} · {post.tag}
            {post.status === "hidden" ? " · hidden" : ""}
          </span>
        </p>
      </div>

      <MediaPlayer
        src={post.media_url}
        mediaType={post.media_type}
        title={post.title}
        playbackId={post.id}
      />

      <div className="meme-card-footer">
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
        <Link href={`/post/${post.id}`} className="card-action">
          <span aria-hidden="true">💬</span>
          {post.comment_count}
        </Link>
        <DownloadButton src={post.media_url} title={post.title} mimeType={post.mime_type} />
        <ShareButton postId={post.id} title={post.title} />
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

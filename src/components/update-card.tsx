"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UpdatePost } from "@/lib/types";
import { useChuurch } from "./chuurch-provider";
import { Avatar } from "./avatar";
import { DownloadButton } from "./download-button";
import { LinkPreviewCard } from "./link-preview-card";
import { MediaPlayer } from "./media-player";
import { ShareButton } from "./share-button";
import { UpdateBody } from "./update-body";
import { VoteButtons } from "./vote-buttons";

function formatStamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function UpdateCard({ update }: { update: UpdatePost }) {
  const { user, updateVotes, voteUpdate, deleteUpdate, demoMode } = useChuurch();
  const router = useRouter();
  const currentVote = updateVotes[update.id] ?? 0;
  const isAdmin = user?.role === "admin";
  const handle = update.author_handle ?? "anon";

  return (
    <article className="meme-card">
      <span className="meme-card-corner meme-card-corner-tl" />
      <span className="meme-card-corner meme-card-corner-tr" />
      <span className="meme-card-corner meme-card-corner-bl" />
      <span className="meme-card-corner meme-card-corner-br" />

      <div className="meme-card-header">
        <Link href={`/updates/${update.id}`} className="meme-title">
          {update.title}
        </Link>
        <p className="meme-meta">
          <Avatar src={update.author_avatar_url} handle={handle} size={20} />
          <span>
            @{handle} · {formatStamp(update.created_at)}
            {update.updated_at ? ` · edited ${formatStamp(update.updated_at)}` : ""}
          </span>
        </p>
      </div>

      <div className="px-[18px] pb-3">
        <UpdateBody body={update.body} />
        <LinkPreviewCard update={update} />
      </div>

      {update.media_url ? (
        <MediaPlayer
          src={update.media_url}
          mediaType="video"
          title={update.title}
          playbackId={`update-${update.id}`}
        />
      ) : null}

      <div className="meme-card-footer">
        <VoteButtons
          score={update.score}
          vote={currentVote}
          onVote={(value) => {
            if (!demoMode && !user) {
              router.push("/login");
              return;
            }
            void voteUpdate(update.id, value);
          }}
        />
        <Link href={`/updates/${update.id}`} className="card-action">
          <span aria-hidden="true">💬</span>
          {update.comment_count}
        </Link>
        {update.media_url ? (
          <DownloadButton src={update.media_url} title={update.title} mimeType={update.mime_type ?? "video/mp4"} />
        ) : null}
        <ShareButton postId={update.id} title={update.title} path={`/updates/${update.id}`} />
        {isAdmin ? (
          <>
            <Link href={`/updates/${update.id}/edit`} className="card-action">
              Edit
            </Link>
            <button type="button" className="card-action" onClick={() => void deleteUpdate(update.id)}>
              Delete
            </button>
          </>
        ) : null}
      </div>
    </article>
  );
}

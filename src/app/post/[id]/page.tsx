import { Suspense } from "react";
import { PostDetail } from "@/components/post-detail";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading post…</p>}>
      <PostDetail id={id} />
    </Suspense>
  );
}

import { Suspense } from "react";
import { PostDetail } from "@/components/post-detail";

async function PostPageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PostDetail id={id} />;
}

export default function PostPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading post…</p>}>
      <PostPageInner params={params} />
    </Suspense>
  );
}

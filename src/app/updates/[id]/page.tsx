import { Suspense } from "react";
import { UpdateDetail } from "@/components/update-detail";

async function UpdatePageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UpdateDetail id={id} />;
}

export default function UpdatePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading update…</p>}>
      <UpdatePageInner params={params} />
    </Suspense>
  );
}

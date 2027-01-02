import { Suspense } from "react";
import { UpdateEdit } from "@/components/update-edit";

async function EditInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UpdateEdit id={id} />;
}

export default function EditUpdatePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading update…</p>}>
      <EditInner params={params} />
    </Suspense>
  );
}

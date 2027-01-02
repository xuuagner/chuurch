import { Suspense } from "react";
import { UpdatesFeed } from "@/components/updates-feed";

export default function UpdatesPage() {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading updates…</p>}>
      <UpdatesFeed />
    </Suspense>
  );
}

import { Suspense } from "react";
import { Feed } from "@/components/feed";

export default function HomePage() {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading memes…</p>}>
      <Feed />
    </Suspense>
  );
}

import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";

export default function LoginPage() {
  return (
    <Suspense fallback={<p className="feed-shell pt-8 text-sm text-[var(--muted)]">Loading sign in…</p>}>
      <AuthForm />
    </Suspense>
  );
}

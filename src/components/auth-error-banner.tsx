"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AUTH_ERROR_PARAM, readAuthErrorParam } from "@/lib/auth";

export function AuthErrorBanner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const message = readAuthErrorParam(searchParams);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  if (!message || dismissedFor === message) return null;

  return (
    <div className="border-b border-[var(--line)] bg-[var(--bg-elev)] px-4 py-2 text-center text-sm text-[var(--text-2)]">
      <span>{message}</span>
      <button
        type="button"
        className="ml-3 text-[var(--muted)] underline-offset-2 hover:underline"
        onClick={() => {
          setDismissedFor(message);
          const next = new URLSearchParams(searchParams.toString());
          next.delete(AUTH_ERROR_PARAM);
          const query = next.toString();
          router.replace(query ? `${pathname}?${query}` : pathname);
        }}
      >
        Dismiss
      </button>
    </div>
  );
}

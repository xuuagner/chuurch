"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { isWebAuthnSupported } from "@/lib/passkeys";
import { useHydrated } from "@/lib/use-hydrated";
import { AuthErrorBanner } from "./auth-error-banner";
import { ConfigErrorState } from "./config-error";
import { useChuurch } from "./chuurch-provider";

export function AppChrome({ children }: { children: ReactNode }) {
  const { demoMode, configMissing, user, signOut, enterDemo, registerPasskey } = useChuurch();
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const [bannerOpen, setBannerOpen] = useState(true);
  const [passkeyMessage, setPasskeyMessage] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const passkeyAvailable = !hydrated || isWebAuthnSupported();

  return (
    <div className="flex min-h-full flex-col">
      {demoMode && bannerOpen ? (
        <div className="border-b border-[var(--line)] bg-[var(--bg-elev)] px-4 py-2 text-center text-sm text-[var(--muted)]">
          <span>Demo mode: running on local sample data until Supabase keys are connected.</span>
          <button
            type="button"
            className="ml-3 text-[var(--text-2)] underline-offset-2 hover:underline"
            onClick={() => setBannerOpen(false)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <AuthErrorBanner />

      {passkeyMessage || passkeyError ? (
        <div className="border-b border-[var(--line)] bg-[var(--bg-elev)] px-4 py-2 text-center text-sm text-[var(--text-2)]">
          <span>{passkeyError ?? passkeyMessage}</span>
          <button
            type="button"
            className="ml-3 text-[var(--muted)] underline-offset-2 hover:underline"
            onClick={() => {
              setPasskeyMessage(null);
              setPasskeyError(null);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[rgba(5,5,7,0.92)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-[980px] items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-xl font-semibold tracking-tight text-[var(--text)]">
            chuurch
          </Link>
          <nav className="flex items-center gap-2">
            {configMissing ? null : (
              <Link
                href="/submit"
                className="silver-cta inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold"
              >
                Submit
              </Link>
            )}
            {user && !demoMode && !configMissing ? (
              <>
                {passkeyAvailable ? (
                  <button
                    type="button"
                    className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm"
                    onClick={async () => {
                      setPasskeyError(null);
                      setPasskeyMessage(null);
                      const result = await registerPasskey();
                      if (result.ok) setPasskeyMessage("Passkey added. You can use it the next time you sign in.");
                      else if (result.cancelled) setPasskeyMessage(result.error);
                      else setPasskeyError(result.error);
                    }}
                  >
                    Add passkey
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm"
                  onClick={() => void signOut()}
                >
                  {user.handle}
                </button>
              </>
            ) : demoMode ? (
              <button
                type="button"
                className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm"
                onClick={() => enterDemo(user?.role === "admin" ? "user" : "admin")}
              >
                {user?.role === "admin" ? "Admin" : "Guest"}
              </button>
            ) : configMissing ? null : (
              <Link href="/login" className="ghost-btn inline-flex h-10 items-center rounded-full px-3 text-sm">
                Sign in
              </Link>
            )}
          </nav>
        </div>
        {pathname !== "/" ? (
          <div className="mx-auto w-full max-w-[980px] px-4 pb-3">
            <button
              type="button"
              className="text-sm text-[var(--muted)] hover:text-[var(--text-2)]"
              onClick={() => router.push("/")}
            >
              Back to feed
            </button>
          </div>
        ) : null}
      </header>

      <main className="flex-1">{configMissing ? <ConfigErrorState /> : children}</main>

      <footer className="border-t border-[var(--line)] px-4 py-6 text-center text-sm text-[var(--muted)]">
        chuurch · ad-free meme board
      </footer>
    </div>
  );
}

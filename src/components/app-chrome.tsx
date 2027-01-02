"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { SORT_MODES, TAG_FILTERS } from "@/lib/types";
import { AuthErrorBanner } from "./auth-error-banner";
import { Avatar } from "./avatar";
import { ConfigErrorState } from "./config-error";
import { useChuurch } from "./chuurch-provider";
import { useFeedQuery } from "./feed-query";
import { GothicArches, MastheadEmblem } from "./gothic-arches";
import { ProfileModal } from "./profile-modal";

export function AppChrome({ children }: { children: ReactNode }) {
  const { demoMode, configMissing, user } = useChuurch();
  const { sort, tag, setSort, setTag } = useFeedQuery();
  const pathname = usePathname();
  const router = useRouter();
  const [bannerOpen, setBannerOpen] = useState(true);
  const [profileOpen, setProfileOpen] = useState(false);
  const onFeed = pathname === "/";
  const onUpdates = pathname === "/updates" || pathname.startsWith("/updates/");

  return (
    <div className="app-frame flex min-h-full flex-col">
      <GothicArches />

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

      <header className="masthead">
        <div className="masthead-tier masthead-utility">
          <div className="sort-tabs">
            {onFeed
              ? SORT_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className="sort-tab"
                    aria-pressed={sort === mode}
                    onClick={() => setSort(mode)}
                  >
                    {mode}
                  </button>
                ))
              : (
                <button
                  type="button"
                  className="text-xs text-[var(--muted)] hover:text-[var(--text-2)]"
                  onClick={() => router.push("/")}
                >
                  Back to feed
                </button>
              )}
          </div>
          <nav className="flex items-center gap-2">
            <Link
              href="/updates"
              className={`text-xs ${onUpdates ? "text-[var(--accent)]" : "text-[var(--muted)] hover:text-[var(--text-2)]"}`}
            >
              Updates
            </Link>
            {configMissing ? null : (
              <Link href="/submit" className="gold-cta submit-btn">
                Submit
              </Link>
            )}
            {user ? (
              <button
                type="button"
                className="account-btn"
                onClick={() => setProfileOpen(true)}
              >
                <Avatar src={user.avatar_url} handle={user.handle} size={20} />
                <span>{demoMode ? (user.role === "admin" ? "Admin" : user.handle) : user.handle}</span>
              </button>
            ) : configMissing ? null : (
              <Link href="/login" className="account-btn">
                Sign in
              </Link>
            )}
          </nav>
        </div>

        <Link href="/" className="wordmark">
          <MastheadEmblem />
          <span className="wordmark-text">CHUURCH</span>
        </Link>

        {onFeed ? (
          <div className="category-strip">
            <div className="category-tabs">
              {TAG_FILTERS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="category-tab"
                  aria-pressed={tag === item}
                  onClick={() => setTag(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="category-fade" />
          </div>
        ) : (
          <div className="border-b border-[var(--line)]" />
        )}
      </header>

      <main className="flex-1">{configMissing ? <ConfigErrorState /> : children}</main>

      <footer className="border-t border-[var(--line)] px-4 py-6 text-center text-sm text-[var(--muted)]">
        chuurch · ad-free meme board
      </footer>

      <ProfileModal
        key={profileOpen ? "open" : "closed"}
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
      />
    </div>
  );
}

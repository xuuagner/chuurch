"use client";

import { useEffect, useRef, useState } from "react";
import { AVATAR_ACCEPT_ATTRIBUTE } from "@/lib/avatars";
import { isWebAuthnSupported } from "@/lib/passkeys";
import { useHydrated } from "@/lib/use-hydrated";
import { Avatar } from "./avatar";
import { useChuurch } from "./chuurch-provider";

export function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    user,
    demoMode,
    updateAvatar,
    removeAvatar,
    signOut,
    registerPasskey,
    enterDemo,
  } = useChuurch();
  const hydrated = useHydrated();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passkeyAvailable = !hydrated || isWebAuthnSupported();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, open]);

  if (!open || !user) return null;

  return (
    <div
      className="profile-modal-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">Account</p>
            <h2 id="profile-modal-title" className="mt-2 text-lg font-semibold text-[var(--text)]">
              @{user.handle}
            </h2>
          </div>
          <button
            type="button"
            className="ghost-btn h-8 px-3 text-xs"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <Avatar src={user.avatar_url} handle={user.handle} size={48} />
          <div>
            <p className="text-sm text-[var(--text)]">{user.display_name}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Profile picture is optional.</p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="gold-cta h-9 px-3 text-xs font-semibold"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {user.avatar_url ? "Replace picture" : "Upload picture"}
          </button>
          {user.avatar_url ? (
            <button
              type="button"
              className="ghost-btn h-9 px-3 text-xs"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                setMessage(null);
                try {
                  await removeAvatar();
                  setMessage("Profile picture removed.");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not remove picture.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remove
            </button>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            accept={AVATAR_ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={async (event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              if (!file) return;
              setBusy(true);
              setError(null);
              setMessage(null);
              try {
                await updateAvatar(file);
                setMessage("Profile picture updated.");
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not update picture.");
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">JPG, PNG, WebP, or GIF up to 2 MB.</p>

        {demoMode ? (
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              className="ghost-btn h-9 px-3 text-xs"
              onClick={() => {
                setError(null);
                setMessage(null);
                enterDemo(user.role === "admin" ? "user" : "admin");
              }}
            >
              Switch to {user.role === "admin" ? "guest" : "admin"}
            </button>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            {passkeyAvailable ? (
              <button
                type="button"
                className="ghost-btn h-9 px-3 text-xs"
                onClick={async () => {
                  setError(null);
                  setMessage(null);
                  const result = await registerPasskey();
                  if (result.ok) setMessage("Passkey added. You can use it the next time you sign in.");
                  else if (result.cancelled) setMessage(result.error);
                  else setError(result.error);
                }}
              >
                Add passkey
              </button>
            ) : null}
            <button
              type="button"
              className="ghost-btn h-9 px-3 text-xs"
              onClick={() => {
                void signOut();
                onClose();
              }}
            >
              Sign out
            </button>
          </div>
        )}

        {error ? <p className="mt-4 text-sm text-[var(--text-2)]">{error}</p> : null}
        {message ? <p className="mt-4 text-sm text-[var(--text-2)]">{message}</p> : null}
      </div>
    </div>
  );
}

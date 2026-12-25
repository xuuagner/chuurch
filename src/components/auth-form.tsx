"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { readAuthErrorParam, validatePasswordSignIn, validatePasswordSignUp } from "@/lib/auth";
import { isWebAuthnSupported } from "@/lib/passkeys";
import { useHydrated } from "@/lib/use-hydrated";
import { ConfigErrorState } from "./config-error";
import { useChuurch } from "./chuurch-provider";

export function AuthForm() {
  const {
    demoMode,
    configMissing,
    enterDemo,
    signInWithPassword,
    signUpWithPassword,
    signInWithMagicLink,
    signInWithPasskey,
  } = useChuurch();
  const router = useRouter();
  const searchParams = useSearchParams();
  const hydrated = useHydrated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(readAuthErrorParam(searchParams));
  const passkeyAvailable = !hydrated || isWebAuthnSupported();

  if (configMissing) {
    return <ConfigErrorState />;
  }

  if (demoMode) {
    return (
      <div className="feed-shell pt-8">
        <h1 className="text-2xl font-semibold">Demo session</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Supabase is not connected yet, so chuurch is using a local guest session. You can still vote, comment, and submit.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="silver-cta h-11 rounded-full px-5 text-sm font-semibold"
            onClick={() => {
              enterDemo("user");
              router.push("/");
            }}
          >
            Continue as guest
          </button>
          <button
            type="button"
            className="ghost-btn h-11 rounded-full px-5 text-sm"
            onClick={() => {
              enterDemo("admin");
              router.push("/");
            }}
          >
            Continue as admin
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="feed-shell pt-8">
      <h1 className="text-2xl font-semibold">Sign in</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Use a passkey, magic link, or email and password.</p>

      {passkeyAvailable ? (
        <button
          type="button"
          className="silver-cta mt-6 h-11 w-full rounded-full px-5 text-sm font-semibold"
          onClick={async () => {
            setError(null);
            setMessage(null);
            const result = await signInWithPasskey();
            if (result.ok) {
              router.push("/");
              return;
            }
            if (result.cancelled) setMessage(result.error);
            else setError(result.error);
          }}
        >
          Sign in with Passkey
        </button>
      ) : null}

      <form
        className="mt-6 flex flex-col gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          setMessage(null);
          const validation = validatePasswordSignIn(password);
          if (!validation.ok) {
            setError(validation.error);
            return;
          }
          try {
            await signInWithPassword(email, password);
            router.push("/");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not sign in.");
          }
        }}
      >
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Email"
          autoComplete="username webauthn"
          className="h-11 rounded-xl border border-[var(--line)] bg-[var(--bg-elev)] px-3"
        />
        <input
          type="password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Password"
          autoComplete="current-password"
          className="h-11 rounded-xl border border-[var(--line)] bg-[var(--bg-elev)] px-3"
        />
        {error ? <p className="text-sm text-[var(--text-2)]">{error}</p> : null}
        {message ? <p className="text-sm text-[var(--text-2)]">{message}</p> : null}
        <button type="submit" className="silver-cta h-11 rounded-full px-5 text-sm font-semibold">
          Sign in
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          className="ghost-btn h-11 rounded-full px-5 text-sm"
          onClick={async () => {
            setError(null);
            setMessage(null);
            const validation = validatePasswordSignUp(email, password);
            if (!validation.ok) {
              setError(validation.error);
              return;
            }
            try {
              await signUpWithPassword(email, password);
              setMessage("Account created. Check your email if confirmation is required.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not sign up.");
            }
          }}
        >
          Create account
        </button>
        <button
          type="button"
          className="ghost-btn h-11 rounded-full px-5 text-sm"
          onClick={async () => {
            setError(null);
            setMessage(null);
            try {
              await signInWithMagicLink(email);
              setMessage("Magic link sent. Check your email.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not send magic link.");
            }
          }}
        >
          Send magic link
        </button>
      </div>
    </div>
  );
}

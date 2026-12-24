"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useChuurch } from "./chuurch-provider";

export function AuthForm() {
  const { demoMode, enterDemo, signInWithPassword, signUpWithPassword, signInWithMagicLink } = useChuurch();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      <p className="mt-2 text-sm text-[var(--muted)]">Use a magic link or email and password.</p>

      <form
        className="mt-6 flex flex-col gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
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
          className="h-11 rounded-xl border border-[var(--line)] bg-[var(--bg-elev)] px-3"
        />
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Password"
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

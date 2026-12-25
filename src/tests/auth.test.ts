import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTH_ERROR_PARAM,
  authCallbackUrl,
  buildAuthErrorRedirect,
  readAuthCallbackError,
  readAuthErrorParam,
  resolveAuthCallbackRedirect,
  validatePasswordSignIn,
  validatePasswordSignUp,
} from "../lib/auth.ts";

describe("auth callback error surfacing", () => {
  it("builds the signup and magic-link callback URL", () => {
    assert.equal(authCallbackUrl("https://chuurch-drab.vercel.app"), "https://chuurch-drab.vercel.app/auth/callback");
    assert.equal(authCallbackUrl("http://localhost:3000/"), "http://localhost:3000/auth/callback");
  });

  it("reads provider errors from the callback query string", () => {
    const params = new URLSearchParams("error=access_denied&error_description=Email+link+is+invalid+or+has+expired");
    assert.equal(readAuthCallbackError(params), "Email link is invalid or has expired");
  });

  it("redirects callback failures to a dismissible home error param", async () => {
    const missingCode = await resolveAuthCallbackRedirect(new URL("https://chuurch.example/auth/callback"), {
      auth: { exchangeCodeForSession: async () => ({ error: null }) },
    });
    assert.equal(missingCode.pathname, "/");
    assert.equal(missingCode.searchParams.get(AUTH_ERROR_PARAM), "Missing sign-in code.");

    const denied = await resolveAuthCallbackRedirect(
      new URL("https://chuurch.example/auth/callback?error=access_denied&error_description=otp_expired"),
      { auth: { exchangeCodeForSession: async () => ({ error: null }) } },
    );
    assert.equal(denied.searchParams.get(AUTH_ERROR_PARAM), "otp_expired");

    const exchangeFailed = await resolveAuthCallbackRedirect(
      new URL("https://chuurch.example/auth/callback?code=abc"),
      { auth: { exchangeCodeForSession: async () => ({ error: { message: "PKCE code verifier not found" } }) } },
    );
    assert.equal(exchangeFailed.searchParams.get(AUTH_ERROR_PARAM), "PKCE code verifier not found");
  });

  it("redirects a successful callback to the home page", async () => {
    const success = await resolveAuthCallbackRedirect(new URL("https://chuurch.example/auth/callback?code=abc"), {
      auth: { exchangeCodeForSession: async () => ({ error: null }) },
    });
    assert.equal(success.href, "https://chuurch.example/");
  });

  it("surfaces the home auth_error query param", () => {
    const redirect = buildAuthErrorRedirect("https://chuurch.example", "Could not finish sign-in.");
    assert.equal(readAuthErrorParam(redirect.searchParams), "Could not finish sign-in.");
  });
});

describe("password sign-in validation", () => {
  it("rejects an empty password with clear feedback", () => {
    assert.deepEqual(validatePasswordSignIn(""), { ok: false, error: "Enter your password." });
    assert.deepEqual(validatePasswordSignIn("   "), { ok: false, error: "Enter your password." });
  });

  it("accepts a non-empty password", () => {
    assert.deepEqual(validatePasswordSignIn("secret"), { ok: true });
  });

  it("requires email and password when creating an account", () => {
    assert.deepEqual(validatePasswordSignUp("", "secret"), { ok: false, error: "Enter your email." });
    assert.deepEqual(validatePasswordSignUp("a@b.c", ""), { ok: false, error: "Enter your password." });
    assert.deepEqual(validatePasswordSignUp("a@b.c", "secret"), { ok: true });
  });
});

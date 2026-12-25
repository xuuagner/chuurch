import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getRuntimeMode,
  isConfigMissing,
  isDemoMode,
  isLiveMode,
  isSupabaseConfigured,
} from "../lib/config.ts";

const liveEnv = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
};

describe("live-mode guard", () => {
  it("uses live mode when public Supabase keys are present", () => {
    assert.equal(isSupabaseConfigured(liveEnv), true);
    assert.equal(getRuntimeMode({ ...liveEnv, NODE_ENV: "production" }), "live");
    assert.equal(isLiveMode({ ...liveEnv, NODE_ENV: "production" }), true);
  });

  it("falls back to demo mode in local development when keys are unset", () => {
    const env = { NODE_ENV: "development" };
    assert.equal(getRuntimeMode(env), "demo");
    assert.equal(isDemoMode(env), true);
    assert.equal(isConfigMissing(env), false);
  });

  it("fails closed in production when keys are unset", () => {
    const env = { NODE_ENV: "production" };
    assert.equal(getRuntimeMode(env), "misconfigured");
    assert.equal(isConfigMissing(env), true);
    assert.equal(isDemoMode(env), false);
  });

  it("fails closed in production when keys are placeholders", () => {
    const env = {
      NODE_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: "https://your-project.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "your-anon-key",
    };
    assert.equal(getRuntimeMode(env), "misconfigured");
  });

  it("allows demo mode in production only with an explicit opt-in", () => {
    const env = {
      NODE_ENV: "production",
      NEXT_PUBLIC_ALLOW_DEMO_MODE: "true",
    };
    assert.equal(getRuntimeMode(env), "demo");
    assert.equal(isDemoMode(env), true);
    assert.equal(isConfigMissing(env), false);
  });

  it("does not treat a non-true opt-in value as demo mode in production", () => {
    const env = {
      NODE_ENV: "production",
      NEXT_PUBLIC_ALLOW_DEMO_MODE: "1",
    };
    assert.equal(getRuntimeMode(env), "misconfigured");
  });
});

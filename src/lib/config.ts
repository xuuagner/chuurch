export type RuntimeMode = "live" | "demo" | "misconfigured";

export type ConfigEnv = {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  NEXT_PUBLIC_ALLOW_DEMO_MODE?: string;
  NODE_ENV?: string;
};

export const CONFIG_ERROR_TITLE = "chuurch is not configured";
export const CONFIG_ERROR_MESSAGE =
  "This production deployment is missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Add those keys, or set NEXT_PUBLIC_ALLOW_DEMO_MODE=true to opt into Demo Mode.";

function currentEnv(): ConfigEnv {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_ALLOW_DEMO_MODE: process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE,
    NODE_ENV: process.env.NODE_ENV,
  };
}

function resolveEnv(env?: ConfigEnv): ConfigEnv {
  return env ?? currentEnv();
}

export function isSupabaseConfigured(env?: ConfigEnv): boolean {
  const resolved = resolveEnv(env);
  const url = resolved.NEXT_PUBLIC_SUPABASE_URL;
  const key = resolved.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && key && !url.includes("your-project") && !key.includes("your-anon-key"));
}

export function getSupabasePublicEnv(env?: ConfigEnv): { url: string; anonKey: string } | null {
  const resolved = resolveEnv(env);
  if (!isSupabaseConfigured(resolved)) return null;
  return {
    url: resolved.NEXT_PUBLIC_SUPABASE_URL as string,
    anonKey: resolved.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
  };
}

export function isProductionRuntime(env?: ConfigEnv): boolean {
  return resolveEnv(env).NODE_ENV === "production";
}

export function isDemoModeOptIn(env?: ConfigEnv): boolean {
  return resolveEnv(env).NEXT_PUBLIC_ALLOW_DEMO_MODE === "true";
}

export function getRuntimeMode(env?: ConfigEnv): RuntimeMode {
  const resolved = resolveEnv(env);
  if (isSupabaseConfigured(resolved)) return "live";
  if (isDemoModeOptIn(resolved)) return "demo";
  if (!isProductionRuntime(resolved)) return "demo";
  return "misconfigured";
}

export function isDemoMode(env?: ConfigEnv): boolean {
  return getRuntimeMode(env) === "demo";
}

export function isLiveMode(env?: ConfigEnv): boolean {
  return getRuntimeMode(env) === "live";
}

export function isConfigMissing(env?: ConfigEnv): boolean {
  return getRuntimeMode(env) === "misconfigured";
}

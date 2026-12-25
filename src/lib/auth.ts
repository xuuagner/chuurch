export const AUTH_ERROR_PARAM = "auth_error";
export const AUTH_CALLBACK_PATH = "/auth/callback";

export function authCallbackUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}${AUTH_CALLBACK_PATH}`;
}

export function sanitizeAuthErrorMessage(raw: string | null | undefined): string {
  const text = (raw ?? "").replace(/\+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return "Sign-in could not be completed.";
  return text.slice(0, 180);
}

export function readAuthCallbackError(searchParams: URLSearchParams): string | null {
  const description = searchParams.get("error_description");
  const error = searchParams.get("error");
  const errorCode = searchParams.get("error_code");
  if (description || error || errorCode) {
    return sanitizeAuthErrorMessage(description || error || errorCode);
  }
  return null;
}

export function buildAuthErrorRedirect(origin: string, message: string): URL {
  const url = new URL("/", origin);
  url.searchParams.set(AUTH_ERROR_PARAM, sanitizeAuthErrorMessage(message));
  return url;
}

export function readAuthErrorParam(searchParams: URLSearchParams): string | null {
  const value = searchParams.get(AUTH_ERROR_PARAM);
  if (!value) return null;
  return sanitizeAuthErrorMessage(value);
}

export function validatePasswordSignIn(password: string): { ok: true } | { ok: false; error: string } {
  if (!password.trim()) {
    return { ok: false, error: "Enter your password." };
  }
  return { ok: true };
}

export function validatePasswordSignUp(
  email: string,
  password: string,
): { ok: true } | { ok: false; error: string } {
  if (!email.trim()) {
    return { ok: false, error: "Enter your email." };
  }
  return validatePasswordSignIn(password);
}

export type AuthCallbackClient = {
  auth: {
    exchangeCodeForSession: (code: string) => Promise<{ error: { message: string } | null }>;
  };
} | null;

export async function resolveAuthCallbackRedirect(
  requestUrl: URL,
  supabase: AuthCallbackClient,
): Promise<URL> {
  const callbackError = readAuthCallbackError(requestUrl.searchParams);
  if (callbackError) {
    return buildAuthErrorRedirect(requestUrl.origin, callbackError);
  }

  const code = requestUrl.searchParams.get("code");
  if (!code) {
    return buildAuthErrorRedirect(requestUrl.origin, "Missing sign-in code.");
  }
  if (!supabase) {
    return buildAuthErrorRedirect(requestUrl.origin, "Supabase is not configured.");
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return buildAuthErrorRedirect(requestUrl.origin, error.message);
  }

  return new URL("/", requestUrl.origin);
}

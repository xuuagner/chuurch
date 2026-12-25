export type PasskeyCeremonyResult =
  | { ok: true }
  | { ok: false; cancelled: boolean; error: string };

export type PasskeyAuthClient = {
  signInWithPasskey: () => Promise<{ error: unknown }>;
  registerPasskey: () => Promise<{ error: unknown }>;
};

const PASSKEY_ERROR_MESSAGES: Record<string, string> = {
  passkey_disabled: "Passkey sign-in is not enabled for this project.",
  too_many_passkeys: "This account already has the maximum number of passkeys.",
  webauthn_credential_exists: "This device already has a passkey on the account.",
  webauthn_credential_not_found: "That passkey is not registered on chuurch.",
  webauthn_challenge_not_found: "The passkey challenge expired. Try again.",
  webauthn_challenge_expired: "The passkey challenge expired. Try again.",
  webauthn_verification_failed: "The passkey could not be verified.",
  email_not_confirmed: "Confirm your email before signing in with a passkey.",
  phone_not_confirmed: "Confirm your phone before signing in with a passkey.",
  user_banned: "This account cannot sign in.",
};

export function isWebAuthnSupported(
  candidate: { PublicKeyCredential?: unknown } | undefined | null = typeof window === "undefined"
    ? undefined
    : window,
): boolean {
  return Boolean(candidate && "PublicKeyCredential" in candidate);
}

function errorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  if ("code" in error && typeof error.code === "string") return error.code;
  return null;
}

function errorName(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  if ("name" in error && typeof error.name === "string") return error.name;
  return null;
}

function errorMessage(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === "string") return error;
  if (typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return null;
}

function causeOf(error: unknown): unknown {
  if (!error || typeof error !== "object" || !("cause" in error)) return null;
  return error.cause;
}

export function isPasskeyCancellation(error: unknown): boolean {
  const code = errorCode(error);
  const name = errorName(error);
  const message = (errorMessage(error) ?? "").toLowerCase();
  const cause = causeOf(error);
  const causeName = errorName(cause);
  const causeMessage = (errorMessage(cause) ?? "").toLowerCase();

  if (code === "ERROR_CEREMONY_ABORTED") return true;
  if (name === "AbortError" || name === "NotAllowedError") return true;
  if (causeName === "AbortError" || causeName === "NotAllowedError") return true;
  if (message.includes("cancel") || message.includes("aborted") || message.includes("not allowed")) {
    return true;
  }
  if (
    causeMessage.includes("cancel") ||
    causeMessage.includes("aborted") ||
    causeMessage.includes("not allowed")
  ) {
    return true;
  }
  return false;
}

export function interpretPasskeyError(
  error: unknown,
  action: "sign-in" | "register",
): PasskeyCeremonyResult {
  if (!error) return { ok: true };

  if (isPasskeyCancellation(error)) {
    return {
      ok: false,
      cancelled: true,
      error: action === "sign-in" ? "Passkey sign-in was cancelled." : "Passkey registration was cancelled.",
    };
  }

  const code = errorCode(error);
  if (code && PASSKEY_ERROR_MESSAGES[code]) {
    return { ok: false, cancelled: false, error: PASSKEY_ERROR_MESSAGES[code] };
  }

  const message = errorMessage(error);
  if (message) {
    return { ok: false, cancelled: false, error: message };
  }

  return {
    ok: false,
    cancelled: false,
    error: action === "sign-in" ? "Could not sign in with a passkey." : "Could not add a passkey.",
  };
}

export async function runPasskeySignIn(auth: PasskeyAuthClient): Promise<PasskeyCeremonyResult> {
  try {
    const { error } = await auth.signInWithPasskey();
    return interpretPasskeyError(error, "sign-in");
  } catch (error) {
    return interpretPasskeyError(error, "sign-in");
  }
}

export async function runPasskeyRegistration(auth: PasskeyAuthClient): Promise<PasskeyCeremonyResult> {
  try {
    const { error } = await auth.registerPasskey();
    return interpretPasskeyError(error, "register");
  } catch (error) {
    return interpretPasskeyError(error, "register");
  }
}

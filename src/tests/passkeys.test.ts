import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  interpretPasskeyError,
  isPasskeyCancellation,
  isWebAuthnSupported,
  runPasskeyRegistration,
  runPasskeySignIn,
} from "../lib/passkeys.ts";

describe("passkey helpers", () => {
  it("detects WebAuthn support from PublicKeyCredential", () => {
    assert.equal(isWebAuthnSupported(undefined), false);
    assert.equal(isWebAuthnSupported({}), false);
    assert.equal(isWebAuthnSupported({ PublicKeyCredential: function PublicKeyCredential() {} }), true);
  });

  it("treats ceremony abort and NotAllowedError as cancellation", () => {
    assert.equal(isPasskeyCancellation({ code: "ERROR_CEREMONY_ABORTED", message: "Ceremony aborted" }), true);
    assert.equal(isPasskeyCancellation({ name: "NotAllowedError", message: "The operation either timed out or was not allowed." }), true);
    assert.equal(
      isPasskeyCancellation({
        code: "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY",
        cause: { name: "NotAllowedError", message: "The operation was cancelled." },
      }),
      true,
    );
    assert.equal(isPasskeyCancellation({ code: "webauthn_verification_failed", message: "bad signature" }), false);
  });

  it("maps cancel, known Auth codes, and unknown failures", () => {
    assert.deepEqual(interpretPasskeyError({ name: "NotAllowedError" }, "sign-in"), {
      ok: false,
      cancelled: true,
      error: "Passkey sign-in was cancelled.",
    });
    assert.deepEqual(interpretPasskeyError({ code: "passkey_disabled" }, "register"), {
      ok: false,
      cancelled: false,
      error: "Passkey sign-in is not enabled for this project.",
    });
    assert.deepEqual(interpretPasskeyError({ message: "network down" }, "register"), {
      ok: false,
      cancelled: false,
      error: "network down",
    });
    assert.deepEqual(interpretPasskeyError(null, "sign-in"), { ok: true });
  });

  it("runs discoverable passkey sign-in and registration ceremonies", async () => {
    const signInOk = await runPasskeySignIn({
      signInWithPasskey: async () => ({ error: null }),
      registerPasskey: async () => ({ error: null }),
    });
    assert.deepEqual(signInOk, { ok: true });

    const signInCancelled = await runPasskeySignIn({
      signInWithPasskey: async () => ({ error: { code: "ERROR_CEREMONY_ABORTED" } }),
      registerPasskey: async () => ({ error: null }),
    });
    assert.equal(signInCancelled.ok, false);
    if (!signInCancelled.ok) {
      assert.equal(signInCancelled.cancelled, true);
      assert.equal(signInCancelled.error, "Passkey sign-in was cancelled.");
    }

    const registered = await runPasskeyRegistration({
      signInWithPasskey: async () => ({ error: null }),
      registerPasskey: async () => ({ error: null }),
    });
    assert.deepEqual(registered, { ok: true });

    const registerFailed = await runPasskeyRegistration({
      signInWithPasskey: async () => ({ error: null }),
      registerPasskey: async () => {
        throw { code: "too_many_passkeys" };
      },
    });
    assert.deepEqual(registerFailed, {
      ok: false,
      cancelled: false,
      error: "This account already has the maximum number of passkeys.",
    });
  });
});

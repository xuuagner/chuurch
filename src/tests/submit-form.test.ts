import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  emptySubmitFormFields,
  submitFormFieldsAfterAttempt,
  SUBMIT_FORM_DEFAULT_TAG,
} from "../lib/submit-form.ts";

describe("submit form reset", () => {
  it("starts empty with the Classic tag", () => {
    assert.deepEqual(emptySubmitFormFields(), {
      title: "",
      tag: SUBMIT_FORM_DEFAULT_TAG,
      file: null,
      error: null,
    });
  });

  it("clears title, tag, file, and error after a successful submit", () => {
    const file = new File(["meme"], "meme.jpg", { type: "image/jpeg" });
    const next = submitFormFieldsAfterAttempt(true, {
      title: "Keep this title after post",
      tag: "Gaming",
      file,
      error: "Could not submit.",
    });
    assert.deepEqual(next, emptySubmitFormFields());
  });

  it("keeps the current fields when submit fails so the user can retry", () => {
    const file = new File(["meme"], "meme.jpg", { type: "image/jpeg" });
    const current = {
      title: "Retry this meme",
      tag: "Chaos" as const,
      file,
      error: "Could not submit.",
    };
    assert.equal(submitFormFieldsAfterAttempt(false, current), current);
  });
});

import type { Tag } from "./types.ts";

export const SUBMIT_FORM_DEFAULT_TAG: Tag = "Classic";

export type SubmitFormFields = {
  title: string;
  tag: Tag;
  file: File | null;
  error: string | null;
};

export function emptySubmitFormFields(): SubmitFormFields {
  return {
    title: "",
    tag: SUBMIT_FORM_DEFAULT_TAG,
    file: null,
    error: null,
  };
}

export function submitFormFieldsAfterAttempt(
  succeeded: boolean,
  current: SubmitFormFields,
): SubmitFormFields {
  return succeeded ? emptySubmitFormFields() : current;
}

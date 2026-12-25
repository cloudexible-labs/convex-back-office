import { useEffect, useRef, useState } from "react";
import type { BackOfficeError } from "../shared.js";

export function errorMessage(error: unknown) {
  // Checked by shape, because an app can end up with two copies of the class.
  const data = (error as { data?: Partial<BackOfficeError> } | null)?.data;
  return typeof data?.message === "string"
    ? data.message
    : "Something went wrong. Try again.";
}

/** Runs a change and keeps what the person should see about it. */
export function useSubmit() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Resolves to whether it worked, so forms only clear themselves then. */
  async function submit(change: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await change();
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    } finally {
      setPending(false);
    }
  }

  return { pending, error, submit };
}

/**
 * For a field that saves as soon as it changes. It shows the new value while
 * it's being saved, and goes back to the server's when that fails.
 */
export function useSavedValue<Value>(
  saved: Value,
  save: (value: Value) => Promise<unknown>,
) {
  const [draft, setDraft] = useState<{ value: Value } | null>(null);
  const { pending, error, submit } = useSubmit();

  async function change(value: Value) {
    const next = { value };
    setDraft(next);
    const worked = await submit(() => save(value));
    // A newer change may have started in the meantime.
    setDraft((current) => (current === next ? null : current));
    return worked;
  }

  return { value: draft ? draft.value : saved, pending, error, change };
}

/** Opens a form in place, and gives focus back to its button afterwards. */
export function useEditing() {
  const [isEditing, setIsEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !isEditing) button.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing]);
  return { isEditing, setIsEditing, button };
}

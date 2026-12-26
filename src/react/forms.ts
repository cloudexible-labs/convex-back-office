import { useEffect, useRef, useState } from "react";
import type { BackOfficeError } from "../shared.js";
import { changeLabels, splitLabels } from "./columns.js";
import { useHasDraft } from "./drafts.js";

export function errorMessage(error: unknown) {
  const data = errorData(error);
  // Only text when it isn't ours.
  const message = typeof data === "string" ? data : data?.message;
  return typeof message === "string"
    ? message
    : "Something went wrong. Try again.";
}

/** Whether the app itself didn't let them, with its `beforeGivingAccess`. */
export function isRefusedByApp(error: unknown) {
  const data = errorData(error);
  return typeof data === "object" && data?.code === "refused";
}

// Checked by shape, because an app can end up with two copies of the class.
function errorData(error: unknown) {
  return ((error ?? {}) as { data?: string | BackOfficeError }).data;
}

/** Runs changes and keeps what the person should see about them. */
export function useSaves() {
  const [running, setRunning] = useState(0);
  const [error, setError] = useState<string | null>(null);

  /** Resolves to whether it worked, so forms only clear themselves then. */
  async function save(change: () => Promise<unknown>) {
    setRunning((count) => count + 1);
    setError(null);
    try {
      await change();
      return true;
    } catch (reason) {
      setError(errorMessage(reason));
      return false;
    } finally {
      setRunning((count) => count - 1);
    }
  }

  return {
    pending: running > 0,
    error,
    save,
    clearError: () => setError(null),
  };
}

/** `useSaves` for a form or a button, where a second press is a mistake. */
export function useSubmit() {
  const { pending, error, save, clearError } = useSaves();
  // Not `pending`, which only changes with the next render. A second press can
  // come before that.
  const isBusy = useRef(false);

  async function submit(change: () => Promise<unknown>) {
    if (isBusy.current) return false;
    isBusy.current = true;
    const worked = await save(change);
    isBusy.current = false;
    return worked;
  }

  return { pending, error, submit, clearError };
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
  const { pending, error, save: run } = useSaves();

  async function change(value: Value) {
    const next = { value };
    setDraft(next);
    const worked = await run(() => save(value));
    // A newer change may have started in the meantime.
    setDraft((current) => (current === next ? null : current));
    return worked;
  }

  return { value: draft ? draft.value : saved, pending, error, change };
}

/**
 * Opens a form in place, and gives focus back to its button afterwards. It is
 * open from the start when the page was left with a draft in it.
 */
export function useEditing(draftName?: string) {
  const isResumed = useHasDraft(draftName);
  const [isEditing, setIsEditing] = useState(isResumed);
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !isEditing) button.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing]);
  return { isEditing, isResumed, setIsEditing, button };
}

/** The labels, with one that was typed but not added yet. */
export function labelsIn(form: HTMLFormElement, labels: string[]) {
  const typed = new FormData(form).get("label");
  return changeLabels(labels, {
    add: splitLabels(String(typed ?? "")),
    remove: [],
  });
}

/**
 * The fields of `to` that are different. Saving only those never undoes what
 * someone else did.
 */
export function changedFields<Fields extends object>(
  from: Fields,
  to: Fields,
): Partial<Fields> {
  const names = Object.keys(to) as (keyof Fields)[];
  return Object.fromEntries(
    names
      .filter((name) => JSON.stringify(from[name]) !== JSON.stringify(to[name]))
      .map((name) => [name, to[name]]),
  ) as Partial<Fields>;
}

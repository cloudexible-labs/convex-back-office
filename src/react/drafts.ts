import { useState } from "react";
import { useStaff } from "./context.js";

// Text that isn't saved yet, so that leaving a page by accident loses nothing.
// Only kept until the browser tab is closed or reloaded. Keyed by person, as
// someone else may sign in on the same screen.
const drafts = new Map<string, unknown>();

function useKey(name: string) {
  return `${useStaff().me.id} ${name}`;
}

/** `useState` for something that is remembered until it is discarded. */
export function useDraft<Value>(name: string, initial: Value) {
  const key = useKey(name);
  const [value, setValue] = useState(() =>
    drafts.has(key) ? (drafts.get(key) as Value) : initial,
  );

  function change(next: Value) {
    drafts.set(key, next);
    setValue(next);
  }

  /** With `sent`, only if nothing was changed since. */
  function discard(sent?: Value) {
    if (sent !== undefined && drafts.get(key) !== sent) return;
    drafts.delete(key);
    setValue(initial);
  }

  return { value, change, discard };
}

/** Whether something was left behind when the page was opened. */
export function useHasDraft(name = "") {
  const key = useKey(name);
  const [hasDraft] = useState(() => drafts.has(key));
  return hasDraft;
}

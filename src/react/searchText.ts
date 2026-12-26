import { useEffect, useRef, useState } from "react";
import { changeSearch, navigate, useRouter } from "./routes.js";

/**
 * Text that a list is filtered by. It is in the address as `name`, but only
 * once the typing stops.
 */
export function useSearchText(path: string, name: string) {
  const { href, search } = useRouter();
  const [text, setText] = useState(
    () => new URLSearchParams(search).get(name) ?? "",
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Leaving the page first would otherwise bring the person back to it.
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Changes the address at once. */
  function change(changes: Record<string, string | null>) {
    clearTimeout(timer.current);
    // Replaced, so Back leaves the page and doesn't undo letters one by one.
    navigate(href(`${path}${changeSearch(search, changes)}`), {
      replace: true,
    });
  }

  function type(next: string) {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => change({ [name]: next }), 250);
  }

  return { text, setText, type, change };
}

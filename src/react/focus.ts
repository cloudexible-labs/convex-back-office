import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

type Request = { from: Element; selectors: string[] };

/**
 * When the thing with the keyboard focus goes away, the browser drops the focus
 * to the top of the page. Say where it should go instead right before starting
 * the change. The first selector that matches something gets it, and only if
 * the person hasn't moved on by then.
 *
 * Use it in the component that renders again when the thing goes away.
 */
export function useFocusNext(container: RefObject<HTMLElement | null>) {
  const [request, setRequest] = useState<Request | null>(null);
  const settled = useRef<Request | null>(null);

  // After every render, as any of them may be the one it goes away in.
  useEffect(() => {
    if (!request || settled.current === request) return;
    const { from, selectors } = request;
    const active = document.activeElement;
    if (from.isConnected && active === from) return;
    if (from.isConnected || (active && active !== document.body)) {
      settled.current = request;
      return;
    }
    for (const selector of selectors) {
      const next = container.current?.querySelector<HTMLElement>(selector);
      if (!next) continue;
      settled.current = request;
      return next.focus();
    }
    // None of them is there yet, such as while something loads.
  });

  return useCallback((...selectors: string[]) => {
    const from = document.activeElement;
    if (from && from !== document.body) setRequest({ from, selectors });
  }, []);
}

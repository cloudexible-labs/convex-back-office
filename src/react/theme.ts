import { useSyncExternalStore } from "react";

type Theme = "light" | "dark" | "system";

/**
 * What the page's CSS `color-scheme` says, also after it changes.
 *
 * The stylesheet could follow it alone, with light-dark(). But the bundlers of
 * Vite and Next.js turn that into variables, which they only set in CSS rules
 * that have a `color-scheme`. In an app without one, or with one in a style
 * attribute, all our colors would be gone. So we always say which it is.
 */
export function usePageTheme(): Theme | undefined {
  return useSyncExternalStore(onThemeChange, getPageTheme, () => undefined);
}

function getPageTheme(): Theme {
  let scheme = getComputedStyle(document.body).colorScheme;
  if (!scheme || scheme === "normal") {
    const meta = document.querySelector('meta[name="color-scheme" i]');
    scheme = meta?.getAttribute("content") ?? "";
  }
  if (!/\bdark\b/i.test(scheme)) return "light";
  return /\blight\b/i.test(scheme) ? "system" : "dark";
}

/**
 * Apps switch it with a class, a style or another attribute on <html> or
 * <body>, with something in the <head>, or in CSS that asks the device.
 */
function onThemeChange(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true });
  observer.observe(document.body, { attributes: true });
  observer.observe(document.head, {
    attributes: true,
    childList: true,
    subtree: true,
  });
  const device = window.matchMedia("(prefers-color-scheme: dark)");
  device.addEventListener("change", listener);
  return () => {
    observer.disconnect();
    device.removeEventListener("change", listener);
  };
}

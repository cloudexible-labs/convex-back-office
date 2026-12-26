import { createContext, useContext } from "react";

export type Route =
  | { page: "board" }
  | { page: "new_task" }
  | { page: "task"; number: number }
  | { page: "archived" }
  | { page: "calendar" }
  | { page: "schedules" }
  | { page: "new_schedule" }
  | { page: "schedule"; id: string }
  | { page: "templates" }
  | { page: "new_template" }
  | { page: "template"; id: string }
  | { page: "public_template"; id: string }
  | { page: "library" }
  | { page: "file"; id: string }
  | { page: "staff" }
  | { page: "settings" }
  | { page: "connect" }
  | { page: "not_found" };

/** "/backoffice/" and "backoffice" both become "/backoffice", and "/" "". */
export function cleanBasePath(basePath: string) {
  const path = basePath.replace(/^\/+|\/+$/g, "");
  // Written the way the address bar has it: "/é" is "/%C3%A9" there.
  return path ? new URL(`/${path}`, "http://localhost").pathname : "";
}

export function isInside(basePath: string, pathname: string) {
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

export function parseRoute(basePath: string, pathname: string): Route {
  if (!isInside(basePath, pathname)) return { page: "not_found" };
  const path = pathname.slice(basePath.length).replace(/\/+$/, "");
  if (path === "") return { page: "board" };
  if (path === "/tasks/new") return { page: "new_task" };
  if (path === "/archived") return { page: "archived" };
  if (path === "/staff") return { page: "staff" };
  if (path === "/settings") return { page: "settings" };
  if (path === "/connect") return { page: "connect" };
  if (path === "/calendar") return { page: "calendar" };
  if (path === "/schedules") return { page: "schedules" };
  if (path === "/schedules/new") return { page: "new_schedule" };
  const schedule = /^\/schedules\/(\w+)$/.exec(path);
  if (schedule) return { page: "schedule", id: schedule[1] };
  if (path === "/templates") return { page: "templates" };
  if (path === "/templates/new") return { page: "new_template" };
  const template = /^\/templates\/(\w+)$/.exec(path);
  if (template) return { page: "template", id: template[1] };
  const shared = /^\/templates\/public\/([\w-]+)$/.exec(path);
  if (shared) return { page: "public_template", id: shared[1] };
  if (path === "/library") return { page: "library" };
  const file = /^\/library\/(\w+)$/.exec(path);
  if (file) return { page: "file", id: file[1] };
  const task = /^\/tasks\/([1-9]\d{0,14})$/.exec(path);
  if (task) return { page: "task", number: Number(task[1]) };
  return { page: "not_found" };
}

/** A query string with these in it. What is null or empty is taken out. */
export function changeSearch(
  search: string,
  changes: Record<string, string | null>,
) {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(changes)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export type Router = {
  route: Route;
  /** The query string, such as "?label=docs". */
  search: string;
  /** The path and query string of this page, for coming back to it. */
  address: string;
  /** The full address of a page: `href("/staff")`. The board is `href("")`. */
  href: (path: string) => string;
};

export const RouterContext = createContext<Router | null>(null);

export function useRouter() {
  const router = useContext(RouterContext);
  if (!router) throw new Error("Back Office pages need a RouterProvider.");
  return router;
}

// `pushState` tells nobody, so our own moves are sent out as an event.
const NAVIGATED = "back-office:navigated";
let navigated = false;

/** False until the first move between pages. */
export function hasNavigated() {
  return navigated;
}

/** For a change that shows a new page at the same address, such as joining. */
export function expectNewPage() {
  navigated = true;
}

export function navigate(url: string, options?: { replace?: boolean }) {
  if (options?.replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(NAVIGATED));
}

/** Hears about every change of address, also those made by the app's router. */
export function onNavigate(onChange: () => void) {
  let { pathname } = window.location;
  function listener() {
    if (window.location.pathname !== pathname) {
      pathname = window.location.pathname;
      navigated = true;
    }
    onChange();
  }
  window.addEventListener("popstate", listener);
  window.addEventListener(NAVIGATED, listener);
  const { navigation } = window as { navigation?: EventTarget };
  navigation?.addEventListener("currententrychange", listener);
  // Older browsers have no event for an address that another router pushes, so
  // look now and then. React ignores it when nothing changed.
  const timer = navigation ? undefined : setInterval(listener, 250);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(NAVIGATED, listener);
    navigation?.removeEventListener("currententrychange", listener);
    clearInterval(timer);
  };
}

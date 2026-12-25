import { createContext, useContext } from "react";

export type Route =
  | { page: "board" }
  | { page: "new_task" }
  | { page: "task"; number: number }
  | { page: "archived" }
  | { page: "staff" }
  | { page: "not_found" };

/** "/backoffice/" and "backoffice" both become "/backoffice", and "/" "". */
export function cleanBasePath(basePath: string) {
  const path = basePath.replace(/^\/+|\/+$/g, "");
  return path ? `/${path}` : "";
}

export function parseRoute(basePath: string, pathname: string): Route {
  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`)) {
    return { page: "not_found" };
  }
  const path = pathname.slice(basePath.length).replace(/\/+$/, "");
  if (path === "") return { page: "board" };
  if (path === "/tasks/new") return { page: "new_task" };
  if (path === "/archived") return { page: "archived" };
  if (path === "/staff") return { page: "staff" };
  const task = /^\/tasks\/([1-9]\d{0,14})$/.exec(path);
  if (task) return { page: "task", number: Number(task[1]) };
  return { page: "not_found" };
}

export type Router = {
  route: Route;
  /** The query string, such as "?label=docs". */
  search: string;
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

export function navigate(url: string, options?: { replace?: boolean }) {
  if (options?.replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(NAVIGATED));
}

export function onNavigate(onChange: () => void) {
  function listener() {
    navigated = true;
    onChange();
  }
  window.addEventListener("popstate", listener);
  window.addEventListener(NAVIGATED, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(NAVIGATED, listener);
  };
}

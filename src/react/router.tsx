import {
  useMemo,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  RouterContext,
  cleanBasePath,
  navigate,
  onNavigate,
  parseRoute,
  useRouter,
} from "./routes.js";

export function RouterProvider(props: {
  basePath: string;
  /** Shown while the address isn't known yet, which is on the server. */
  fallback: ReactNode;
  children: ReactNode;
}) {
  const basePath = cleanBasePath(props.basePath);
  const pathname = useSyncExternalStore(
    onNavigate,
    () => window.location.pathname,
    () => null,
  );
  const search = useSyncExternalStore(
    onNavigate,
    () => window.location.search,
    () => "",
  );
  const router = useMemo(
    () =>
      pathname === null
        ? null
        : {
            route: parseRoute(basePath, pathname),
            search,
            href: (path: string) => `${basePath}${path}` || "/",
          },
    [basePath, pathname, search],
  );
  if (!router) return props.fallback;
  return (
    <RouterContext.Provider value={router}>
      {props.children}
    </RouterContext.Provider>
  );
}

/** A real link, so opening it in a new tab and copying it both work. */
export function Link({
  to,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { to: string }) {
  const { href } = useRouter();
  const url = href(to);

  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const opensElsewhere =
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey;
    if (event.defaultPrevented || opensElsewhere) return;
    event.preventDefault();
    navigate(url);
    window.scrollTo(0, 0);
  }

  return <a {...props} href={url} onClick={onClick} />;
}

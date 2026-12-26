import {
  useMemo,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from "react";
import { cleanBasePath } from "../shared.js";
import {
  RouterContext,
  isInside,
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
  const address = useAddress(basePath);
  const router = useMemo(() => {
    if (address === null) return null;
    const [pathname] = address.split("?");
    const search = address.slice(pathname.length);
    return {
      route: parseRoute(basePath, pathname),
      search,
      // With two slashes in front it would be the address of another site.
      address: address.replace(/^\/+/, "/"),
      href: (path: string) => `${basePath}${path}` || "/",
    };
  }, [basePath, address]);
  if (!router) return props.fallback;
  return (
    <RouterContext.Provider value={router}>
      {props.children}
    </RouterContext.Provider>
  );
}

/** The path and query string of the last page that was one of ours. */
function useAddress(basePath: string) {
  const last = useRef<string | null>(null);
  function getAddress() {
    const { pathname, search } = window.location;
    // On the way to another page of the app, this stays until that page is
    // ready. Only an address that was never ours is worth a message.
    if (last.current === null || isInside(basePath, pathname)) {
      last.current = pathname + search;
    }
    return last.current;
  }
  return useSyncExternalStore(onNavigate, getAddress, () => null);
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
    props.onClick?.(event);
    event.preventDefault();
    navigate(url);
    window.scrollTo(0, 0);
  }

  return <a {...props} href={url} onClick={onClick} />;
}

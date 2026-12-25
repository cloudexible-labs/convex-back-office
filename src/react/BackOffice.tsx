import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { BackOfficeApi } from "../client/index.js";
import type { Me, StaffMember } from "../shared.js";
import { Archived } from "./Archived.js";
import { Board } from "./Board.js";
import { ConnectionNote } from "./ConnectionNote.js";
import { StaffContext, useDocumentTitle } from "./context.js";
import { NewTask } from "./NewTask.js";
import { NotFound } from "./NotFound.js";
import { Link, RouterProvider } from "./router.js";
import { expectNewPage, useRouter, type Route } from "./routes.js";
import { Staff } from "./Staff.js";
import { useSubmit } from "./forms.js";
import { TaskPage } from "./TaskPage.js";
import { Button, ErrorBoundary, ErrorNote, Loading, Notice } from "./ui.js";

export type BackOfficeProps = {
  /** The functions your app exports from `createBackOffice`. */
  api: BackOfficeApi;
  /** Where your app shows this, such as "/backoffice", or "/" for all of it. */
  basePath: string;
  /** Shown to people who are signed out, such as a link to your sign-in page. */
  signIn?: ReactNode;
  /**
   * Leave this out to go along with your page's CSS `color-scheme`, which is
   * light when it doesn't set one. "system" follows the device.
   */
  theme?: "light" | "dark" | "system";
};

/**
 * The whole interface. Render it under your app's Convex provider, at every
 * path that starts with `basePath`.
 */
export function BackOffice(props: BackOfficeProps) {
  return (
    <div className="back-office" data-theme={props.theme}>
      {/* Apart from the element above, which takes its width from this one
          and can't do that while it is also a size container. */}
      <div className="bo-root">
        <RouterProvider basePath={props.basePath} fallback={<Loading />}>
          <ConnectionNote />
          <ErrorBoundary>
            <Entrance api={props.api} signIn={props.signIn} />
          </ErrorBoundary>
        </RouterProvider>
      </div>
    </div>
  );
}

function Entrance(props: { api: BackOfficeApi; signIn?: ReactNode }) {
  const me = useQuery(props.api.me, {});
  const isSigningIn = useIsSigningIn();
  if (!me || (me.status === "signed_out" && isSigningIn)) return <Loading />;
  if (me.status === "active") return <Shell api={props.api} me={me.staff} />;
  return <Outside api={props.api} me={me} signIn={props.signIn} />;
}

/**
 * Whether the app's sign-in library is still finding out who this is. Until
 * then the server takes everyone for signed out.
 */
function useIsSigningIn() {
  try {
    return useConvexAuth().isLoading;
  } catch {
    // It throws in an app that has a plain ConvexProvider and sets the session
    // on the client itself. There is nothing to wait for that we know of.
    return false;
  }
}

/** For everyone who can't come in, or not yet. */
function Outside(props: {
  api: BackOfficeApi;
  me: Exclude<Me, { status: "active" }>;
  signIn?: ReactNode;
}) {
  const { api, me } = props;
  const join = useMutation(api.join);
  const { pending, error, submit } = useSubmit();
  useDocumentTitle("Welcome");

  if (me.status === "signed_out") {
    return (
      <Notice title="Sign in to continue">
        <p>The Back Office is for staff only.</p>
        {/* The app's own, so our styles leave it alone. */}
        <div className="bo-host">{props.signIn}</div>
      </Notice>
    );
  }
  if (me.status === "invited") {
    return (
      <Notice title="You’re invited to the Back Office">
        <p>
          It is where staff keep track of what needs doing. You’ll join as{" "}
          {me.role === "owner" ? "an owner" : "a member"}, with {me.email}.
        </p>
        <ErrorNote>{error}</ErrorNote>
        <Button
          className="bo-button bo-button-primary"
          inactive={pending}
          onClick={() => {
            expectNewPage();
            void submit(() => join({}));
          }}
        >
          {pending ? "Joining…" : "Join"}
        </Button>
      </Notice>
    );
  }
  if (!me.emailVerified) {
    return (
      <Notice title="Verify your email address first">
        <p>
          You’re signed in as {me.email || "someone without an email address"},
          but that address isn’t verified yet. Once it is, come back here.
        </p>
      </Notice>
    );
  }
  return (
    <Notice title="You’re not on the staff list">
      <p>
        You’re signed in as {me.email}. If you should have access, ask an owner
        to add this address. If you have another account, sign in with that one.
      </p>
    </Notice>
  );
}

function Shell({ api, me }: { api: BackOfficeApi; me: StaffMember }) {
  const { route } = useRouter();
  const [news, setNews] = useState({ text: "", count: 0 });
  const announce = useCallback(
    (text: string) => setNews(({ count }) => ({ text, count: count + 1 })),
    [],
  );
  const context = useMemo(() => ({ api, me, announce }), [api, me, announce]);
  return (
    <StaffContext.Provider value={context}>
      <header className="bo-header">
        <Link to="" className="bo-brand">
          Back Office
        </Link>
        <nav className="bo-nav" aria-label="Back Office">
          <NavLink to="" current={route.page === "board"}>
            Board
          </NavLink>
          <NavLink to="/archived" current={route.page === "archived"}>
            Archived
          </NavLink>
          <NavLink to="/staff" current={route.page === "staff"}>
            Staff
          </NavLink>
        </nav>
        <Link to="/tasks/new" className="bo-button bo-button-primary">
          New task
        </Link>
      </header>
      {/* Keyed, so an error or half-typed text on one page stays there. */}
      <ErrorBoundary key={JSON.stringify(route)}>
        <Page route={route} />
      </ErrorBoundary>
      <div className="bo-visually-hidden" role="status">
        {/* A new element each time, so the same words are read out again. */}
        <span key={news.count}>{news.text}</span>
      </div>
    </StaffContext.Provider>
  );
}

function NavLink(props: { to: string; current: boolean; children: string }) {
  return (
    <Link
      to={props.to}
      className="bo-nav-link"
      aria-current={props.current ? "page" : undefined}
    >
      {props.children}
    </Link>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case "board":
      return <Board />;
    case "new_task":
      return <NewTask />;
    case "task":
      return <TaskPage number={route.number} />;
    case "archived":
      return <Archived />;
    case "staff":
      return <Staff />;
    case "not_found":
      return (
        <NotFound title="There is no page here">
          The link may be old or mistyped.
        </NotFound>
      );
  }
}

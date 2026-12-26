import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { BackOfficeApi } from "../client/index.js";
import type { Me } from "../shared.js";
import { Archived } from "./Archived.js";
import { Board } from "./Board.js";
import { Calendar } from "./Calendar.js";
import { Connect } from "./Connect.js";
import { ConnectionNote } from "./ConnectionNote.js";
import { NameContext, StaffContext, useDocumentTitle } from "./context.js";
import { ignoreDroppedFiles } from "./drops.js";
import { FilePage } from "./FilePage.js";
import { Library } from "./Library.js";
import { NewTask } from "./NewTask.js";
import { NewTemplate } from "./NewTemplate.js";
import { NotFound } from "./NotFound.js";
import { PublicTemplatePage } from "./PublicTemplatePage.js";
import { Link, RouterProvider } from "./router.js";
import { expectNewPage, useRouter, type Route } from "./routes.js";
import { SchedulePage } from "./SchedulePage.js";
import { Schedules } from "./Schedules.js";
import { Settings } from "./Settings.js";
import { Staff } from "./Staff.js";
import { useSubmit } from "./forms.js";
import { TaskPage } from "./TaskPage.js";
import { TemplatePage } from "./TemplatePage.js";
import { Templates } from "./Templates.js";
import { usePageTheme } from "./theme.js";
import { Button, ErrorBoundary, ErrorNote, Loading, Notice } from "./ui.js";

export type BackOfficeProps = {
  /** The functions your app exports from `createBackOffice`. */
  api: BackOfficeApi;
  /** Where your app shows this, such as "/backoffice", or "/" for all of it. */
  basePath: string;
  /**
   * Shown to people who are signed out, such as a link to your sign-in page.
   * As a function it gets the address, without the domain, to come back to.
   */
  signIn?: SignInOrOut;
  /**
   * Your button to sign out. It is in Settings, on the page for people whose
   * account can't come in, and where your `beforeGivingAccess` refuses to let
   * someone allow an AI app. As a function it gets the address, without the
   * domain, to come back to after signing in again.
   */
  signOut?: SignInOrOut;
  /**
   * Leave this out to go along with your page's CSS `color-scheme`, which is
   * light when it doesn't set one. "system" follows the device.
   */
  theme?: "light" | "dark" | "system";
};

type SignInOrOut = ReactNode | ((returnTo: string) => ReactNode);

/**
 * The whole interface. Render it under your app's Convex provider, at every
 * path that starts with `basePath`.
 */
export function BackOffice(props: BackOfficeProps) {
  const pageTheme = usePageTheme();
  return (
    <div className="back-office" data-theme={props.theme ?? pageTheme}>
      {/* Apart from the element above, which takes its width from this one
          and can't do that while it is also a size container. */}
      <div className="bo-root" {...ignoreDroppedFiles}>
        <RouterProvider basePath={props.basePath} fallback={<Loading />}>
          <ConnectionNote />
          <ErrorBoundary>
            <Entrance {...props} />
          </ErrorBoundary>
        </RouterProvider>
      </div>
    </div>
  );
}

function Entrance(props: BackOfficeProps) {
  const { route } = useRouter();
  const me = useQuery(props.api.me, {});
  const isSigningIn = useIsSigningIn();
  // Not even the app itself can have an AI app allowed inside of its page.
  const isAllowing = route.page === "connect" && window.parent !== window;
  if (isAllowing || isInsideAnotherSite()) return <Framed />;
  if (!me || (me.status === "signed_out" && isSigningIn)) return <Loading />;
  return (
    <NameContext.Provider value={me.backOfficeName}>
      {me.status === "active" ? (
        <Shell {...props} me={me} />
      ) : (
        <Outside {...props} me={me} />
      )}
    </NameContext.Provider>
  );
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

/**
 * That site could cover ours, and have people press things they can't see.
 * Asking browsers to refuse it takes a header, and not every host sends one.
 */
function isInsideAnotherSite() {
  try {
    // Reading this throws for another site. All pages around ours count, as the
    // outermost can be the app's own, with someone else's in between.
    for (let page: Window = window; page !== page.parent; page = page.parent) {
      void page.parent.location.href;
    }
    return false;
  } catch {
    return true;
  }
}

function Framed() {
  return (
    <Notice title="Open this page by itself">
      <p>
        Another page is showing this one inside of it, and could cover a part of
        it. On a page of its own you can be sure of what you press.
      </p>
      <a
        className="bo-button"
        href={useRouter().address}
        target="_blank"
        rel="noopener"
      >
        Open it in a new tab
      </a>
    </Notice>
  );
}

/** What the app gave for signing in or out, on the page with this address. */
function showFor(address: string, given: SignInOrOut) {
  return typeof given === "function" ? given(address) : given;
}

/** For everyone who can't come in, or not yet. */
function Outside(
  props: BackOfficeProps & { me: Exclude<Me, { status: "active" }> },
) {
  const { api, me, signIn } = props;
  const { route, address } = useRouter();
  const join = useMutation(api.join);
  const { pending, error, submit } = useSubmit();
  useDocumentTitle("Welcome");

  if (me.status === "signed_out") {
    return (
      <Notice title="Sign in to continue">
        <p>
          {route.page === "connect"
            ? "An AI app asks to work in the Back Office as you. First sign in, and then you can see what it asks for."
            : "The Back Office is for staff only."}
        </p>
        {/* The app's own, so our styles leave it alone. */}
        <div className="bo-host">{showFor(address, signIn)}</div>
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
  const signOut = props.signOut && (
    <div className="bo-host">{showFor(address, props.signOut)}</div>
  );
  if (!me.email) {
    return (
      <Notice title="This account can’t join">
        <p>
          You’re signed in, but this app has no email address for you. The Back
          Office needs a verified one to find your invitation.
        </p>
        {signOut}
      </Notice>
    );
  }
  if (!me.emailVerified) {
    return (
      // Not whether they are invited: anyone could sign up with this address
      // to find out. Nor can we know whether the app has a way to verify it.
      <Notice title="You can’t come in with this account">
        <p>
          The Back Office is for staff only. You’re signed in as {me.email}, but
          nobody has checked that this address is yours. If you should have
          access, verify it and come back, or ask an owner how. If you have
          another account, sign in with that one.
        </p>
        {signOut}
      </Notice>
    );
  }
  return (
    <Notice title="You’re not on the staff list">
      <p>
        You’re signed in as {me.email}. If you should have access, ask an owner
        to add this address. If you have another account, sign in with that one.
      </p>
      {signOut}
    </Notice>
  );
}

function Shell({
  api,
  signOut,
  me: { backOfficeName, staff: me },
}: BackOfficeProps & { me: Extract<Me, { status: "active" }> }) {
  const { route, address } = useRouter();
  const [news, setNews] = useState({ text: "", count: 0 });
  const announce = useCallback(
    (text: string) => setNews(({ count }) => ({ text, count: count + 1 })),
    [],
  );
  // Every page shows times, and in the wrong time zone they would be wrong.
  const settings = useQuery(api.getSettings, {});
  const context = useMemo(
    () => settings && { api, me, settings, announce },
    [api, me, settings, announce],
  );
  return (
    <>
      <header className="bo-header">
        <Link to="" className="bo-brand" title={backOfficeName}>
          {backOfficeName}
        </Link>
        <nav className="bo-nav" aria-label="Back Office">
          <NavLink to="" pages={["board", "archived"]}>
            Board
          </NavLink>
          <NavLink to="/calendar" pages={["calendar"]}>
            Calendar
          </NavLink>
          <NavLink
            to="/schedules"
            pages={["schedules", "schedule", "new_schedule"]}
          >
            Schedules
          </NavLink>
          <NavLink
            to="/templates"
            pages={["templates", "template", "public_template", "new_template"]}
          >
            Templates
          </NavLink>
          <NavLink to="/library" pages={["library", "file"]}>
            Library
          </NavLink>
        </nav>
        {/* Apart, as they are for now and then. On a phone they go next to the
            name, which leaves one row for the rest. */}
        <nav className="bo-nav-more" aria-label="Staff and settings">
          <NavLink to="/staff" pages={["staff"]}>
            Staff
          </NavLink>
          <NavLink to="/settings" pages={["settings"]}>
            Settings
          </NavLink>
        </nav>
        <Link to="/tasks/new" className="bo-button bo-button-primary">
          New task
        </Link>
      </header>
      {/* Keyed, so an error or half-typed text on one page stays there. */}
      <ErrorBoundary key={JSON.stringify(route)}>
        {context ? (
          <StaffContext.Provider value={context}>
            <Page route={route} signOut={showFor(address, signOut)} />
          </StaffContext.Provider>
        ) : (
          <Loading />
        )}
      </ErrorBoundary>
      <div className="bo-visually-hidden" role="status">
        {/* A new element each time, so the same words are read out again. */}
        <span key={news.count}>{news.text}</span>
      </div>
    </>
  );
}

function NavLink(props: {
  to: string;
  /** The page it goes to, and then the ones that belong to it. */
  pages: Route["page"][];
  children: string;
}) {
  const { page } = useRouter().route;
  const place = props.pages.indexOf(page);
  return (
    <Link
      to={props.to}
      className="bo-nav-link"
      aria-current={place === 0 ? "page" : place > 0 ? "true" : undefined}
    >
      {props.children}
    </Link>
  );
}

function Page({ route, signOut }: { route: Route; signOut?: ReactNode }) {
  switch (route.page) {
    case "board":
      return <Board />;
    case "new_task":
      return <NewTask />;
    case "task":
      return <TaskPage number={route.number} />;
    case "archived":
      return <Archived />;
    case "calendar":
      return <Calendar />;
    case "schedules":
      return <Schedules />;
    case "new_schedule":
      // Keyed, as it is another form with its own draft.
      return <NewTask key="schedule" repeats />;
    case "schedule":
      return <SchedulePage id={route.id} />;
    case "templates":
      return <Templates />;
    case "new_template":
      return <NewTemplate />;
    case "template":
      return <TemplatePage id={route.id} />;
    case "public_template":
      return <PublicTemplatePage id={route.id} />;
    case "library":
      return <Library />;
    case "file":
      return <FilePage id={route.id} />;
    case "staff":
      return <Staff />;
    case "settings":
      return <Settings signOut={signOut} />;
    case "connect":
      return <Connect signOut={signOut} />;
    case "not_found":
      return (
        <NotFound title="There is no page here">
          The link may be old or mistyped.
        </NotFound>
      );
  }
}

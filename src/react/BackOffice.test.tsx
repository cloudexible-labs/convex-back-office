// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { anyApi, getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  STATUSES,
  type AppSettings,
  type BoardColumn,
  type Calendar,
  type LibraryFile,
  type Me,
  type PublicTemplate,
  type PublicTemplates,
  type Schedule,
  type StaffChange,
  type StaffMember,
  type Task,
  type Template,
  type TimelineEntry,
} from "../shared.js";
import { BackOffice, type BackOfficeApi } from "./index.js";

const server = vi.hoisted(() => ({
  queries: {} as Record<string, unknown>,
  mutate: vi.fn<(name: string, args: unknown) => Promise<unknown>>(),
  /** Null for an app with a plain ConvexProvider. */
  auth: null as { isLoading: boolean } | null,
  isConnected: true,
}));

vi.mock("convex/react", () => {
  const nameOf = (ref: any) => getFunctionName(ref).split(":")[1];
  // The same one every time, like the real one.
  const actions = new Map<string, (args: unknown) => Promise<unknown>>();
  return {
    useConvex: () => ({ prewarmQuery: () => {} }),
    useConvexAuth: () => {
      if (!server.auth) throw new Error("No ConvexProviderWithAuth");
      return server.auth;
    },
    useConvexConnectionState: () => ({
      isWebSocketConnected: server.isConnected,
    }),
    useQuery: (ref: unknown, args: unknown) => {
      const value = args === "skip" ? undefined : server.queries[nameOf(ref)];
      if (value instanceof Error) throw value;
      return value;
    },
    usePaginatedQuery: (ref: unknown, args: unknown) => ({
      results: args === "skip" ? [] : (server.queries[nameOf(ref)] ?? []),
      status: "Exhausted",
      loadMore: () => {},
    }),
    useAction: (ref: unknown) => {
      const name = nameOf(ref);
      const action =
        actions.get(name) ?? ((args: unknown) => server.mutate(name, args));
      actions.set(name, action);
      return action;
    },
    useMutation: (ref: unknown) => {
      const call = (args: unknown) => server.mutate(nameOf(ref), args);
      return Object.assign(call, { withOptimisticUpdate: () => call });
    },
  };
});

const olivia: StaffMember = {
  id: "s1",
  status: "active",
  role: "owner",
  email: "olivia@example.com",
  name: "Olivia",
  image: null,
};
const person = { id: "s1", name: "Olivia", image: null, removed: false };
const task: Task = {
  id: "t1",
  number: 7,
  title: "Order badges",
  status: "open",
  labels: ["events"],
  assignee: null,
  startAt: 0,
  scheduleId: null,
  createdAt: 0,
  archivedAt: null,
  awaitsApproval: false,
  description: "Twelve of them.",
  awaitingApproval: null,
  template: null,
  startingFiles: [],
  changedAt: 0,
  createdBy: person,
};
const board: BoardColumn[] = STATUSES.map((status) => ({
  status,
  hasMore: false,
  tasks: status === "open" ? [task] : [],
}));
const letter: LibraryFile = {
  id: "f1",
  name: "letter.html",
  task: { id: "t1", number: 7, title: "Order badges" },
  template: null,
  commentId: null,
  createdBy: person,
  createdAt: 0,
  canDelete: false,
  approvedVersion: null,
  version: {
    id: "v2",
    number: 2,
    fileName: "letter.html",
    type: "html",
    size: 14,
    createdBy: person,
    via: "mcp",
    createdAt: 0,
    approval: {
      id: "a1",
      nextStep: "I'll send it",
      requestedBy: person,
      via: "mcp",
      requestedAt: 0,
      approvedBy: null,
      approvedAt: null,
    },
  },
};
const schedule: Schedule = {
  id: "sch1",
  title: "Order badges",
  description: "",
  status: "active",
  labels: [],
  assignee: null,
  rule: {
    unit: "week",
    interval: 1,
    weekdays: ["mon"],
    time: "09:00",
    startDate: "2027-01-04",
    endDate: null,
  },
  task: null,
  createdBy: person,
  createdAt: 0,
  template: null,
  startingFiles: [],
  isTaskUntouched: true,
  taskDate: null,
  takenDates: [],
};
type Without<T, Key extends string> = T extends unknown ? Omit<T, Key> : never;
/** `show` adds the name. */
type Standing = Without<Me, "backOfficeName">;
const active: Standing = { status: "active", staff: olivia };

const signIn = vi.fn((_returnTo: string) => <a href="/login">Sign in here</a>);
const signOut = vi.fn((_returnTo: string) => <button>Sign out</button>);

function show(
  path: string,
  me: Standing | undefined = active,
  basePath = "/backoffice",
) {
  server.queries.me = me && { ...me, backOfficeName: "Acme Back Office" };
  window.history.replaceState(null, "", path);
  const element = () => (
    <BackOffice
      api={anyApi.backOffice as unknown as BackOfficeApi}
      basePath={basePath}
      signIn={signIn}
      signOut={signOut}
    />
  );
  const view = render(element());
  /** For after a change to `server`. */
  return { ...view, update: () => view.rerender(element()) };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  server.queries = {
    getBoard: board,
    getTask: task,
    getSettings: {
      timeZone: "Europe/Paris",
      isTimeZoneSet: true,
      appUrlProblem: null,
    },
    listStaff: [olivia],
    listTimeline: [],
  };
  server.mutate.mockReset().mockResolvedValue(null);
  server.auth = null;
  server.isConnected = true;
  // Node has one of its own that is always undefined, in the way of the test
  // browser's.
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
/** Only the clock, so waiting for something still works. */
const setNow = (now: string) =>
  vi.useFakeTimers({ now: Date.parse(now), toFake: ["Date"] });

test("people outside see where they stand, and never the board", () => {
  const cases: [Standing, string][] = [
    [{ status: "signed_out" }, "Sign in to continue"],
    [
      { status: "not_staff", email: "sam@example.com", emailVerified: true },
      "You’re not on the staff list",
    ],
    [
      { status: "not_staff", email: "uma@example.com", emailVerified: false },
      "You can’t come in with this account",
    ],
    [
      { status: "not_staff", email: "", emailVerified: false },
      "This account can’t join",
    ],
    [
      { status: "invited", email: "ivy@example.com", role: "member" },
      "You’re invited to the Back Office",
    ],
  ];
  for (const [me, title] of cases) {
    show("/backoffice", me);
    screen.getByRole("heading", { name: title });
    expect(screen.queryByText("Order badges")).toBeNull();
    expect(screen.queryAllByRole("button", { name: "Sign out" })).toHaveLength(
      me.status === "not_staff" ? 1 : 0,
    );
    cleanup();
  }
});

// Bundlers take our colors away where nothing says which theme it is.
test("always says which theme it is, and goes along with the page's", async () => {
  const { container, rerender } = show("/backoffice");
  const { style } = document.body;
  const theme = () =>
    container.querySelector<HTMLElement>(".back-office")!.dataset.theme;
  expect(theme()).toBe("light");
  style.colorScheme = "dark";
  await waitFor(() => expect(theme()).toBe("dark"));
  style.colorScheme = "light dark";
  await waitFor(() => expect(theme()).toBe("system"));
  style.colorScheme = "only light";
  await waitFor(() => expect(theme()).toBe("light"));
  document.body.removeAttribute("style");

  document.head.innerHTML = '<meta name="color-scheme" content="dark">';
  await waitFor(() => expect(theme()).toBe("dark"));
  document.head.querySelector("meta")!.content = "light";
  await waitFor(() => expect(theme()).toBe("light"));
  rerender(
    <BackOffice
      api={anyApi.backOffice as unknown as BackOfficeApi}
      basePath="/backoffice"
      theme="light"
    />,
  );
  expect(theme()).toBe("light");
  document.head.innerHTML = "";
});

test("notices when the device changes the theme of the page", () => {
  const device = Object.assign(new EventTarget(), { matches: false });
  const matchMedia = vi.fn((_query: string) => device);
  vi.stubGlobal("matchMedia", matchMedia);
  const { container, unmount } = show("/backoffice");
  const theme = () =>
    container.querySelector<HTMLElement>(".back-office")!.dataset.theme;
  expect(theme()).toBe("light");
  // From a media query in the app's CSS, so nothing on the page itself changes.
  const style = vi
    .spyOn(window, "getComputedStyle")
    .mockReturnValue({ colorScheme: "dark" } as CSSStyleDeclaration);
  act(() => void device.dispatchEvent(new Event("change")));
  expect(theme()).toBe("dark");
  expect(matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: dark)");

  unmount();
  style.mockClear();
  device.dispatchEvent(new Event("change"));
  expect(style).not.toHaveBeenCalled();
});

test("staff see whose Back Office this is, who they are, and can sign out", () => {
  server.queries.listConnections = { name: "", url: "", connections: [] };
  show("/backoffice/settings");
  screen.getByRole("link", { name: "Acme Back Office" });
  expect(document.querySelector(".bo-account")?.textContent).toContain(
    "You’re signed in as Olivia, olivia@example.com.",
  );
  screen.getByRole("button", { name: "Sign out" });
});

test("signed out people get the app's own sign-in", () => {
  show("/backoffice", { status: "signed_out" });
  screen.getByRole("link", { name: "Sign in here" });
});

test("links are real, and move without loading the page", () => {
  show("/backoffice");
  const link = screen.getByRole("link", { name: "Order badges" });
  expect(link.getAttribute("href")).toBe("/backoffice/tasks/7");
  // Left to the browser, which opens a new tab. Stopped here, after the app
  // had its say, because the test's browser would follow it.
  let handled: boolean | undefined;
  window.addEventListener(
    "click",
    (event) => {
      handled = event.defaultPrevented;
      event.preventDefault();
    },
    { once: true },
  );
  fireEvent.click(link, { ctrlKey: true });
  expect(handled).toBe(false);
  expect(window.location.pathname).toBe("/backoffice");
  expect(fireEvent.click(link)).toBe(false);
  expect(window.location.pathname).toBe("/backoffice/tasks/7");
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.textContent).toBe("Order badges #7");
  expect(document.activeElement).toBe(heading);
});

test("filters come from the address", () => {
  show("/backoffice?assignee=me");
  expect(screen.queryByText("Order badges")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  screen.getByText("Order badges");
  expect(window.location.search).toBe("");
});

test("a comment that can't be saved keeps its text", async () => {
  show("/backoffice/tasks/7");
  const box = screen.getByLabelText<HTMLTextAreaElement>("Add a comment");
  const send = screen.getByRole("button", { name: "Comment" });
  fireEvent.change(box, { target: { value: "Fourteen now" } });
  server.mutate.mockRejectedValueOnce(
    new ConvexError({ code: "invalid", message: "That is too long." }),
  );
  fireEvent.click(send);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "That is too long.",
  );
  expect(box.value).toBe("Fourteen now");

  fireEvent.click(send);
  await waitFor(() => expect(box.value).toBe(""));
  expect(server.mutate).toHaveBeenLastCalledWith("addComment", {
    taskId: "t1",
    body: "Fourteen now",
    uploadIds: [],
  });
});

test("errors nobody planned for don't show their details", async () => {
  show("/backoffice/tasks/7");
  server.mutate.mockRejectedValueOnce(new Error("[CONVEX M] at line 4"));
  fireEvent.change(screen.getByLabelText("Status"), {
    target: { value: "done" },
  });
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Something went wrong. Try again.",
  );
  // It goes back to what is true.
  expect(screen.getByLabelText<HTMLSelectElement>("Status").value).toBe("open");
});

test("the timeline runs from old to new and marks agent work", () => {
  const entry = (id: string, fields: Partial<TimelineEntry>) => ({
    id,
    at: 0,
    by: person,
    via: "app" as const,
    fromSchedule: false,
    change: { type: "created" as const },
    ...fields,
  });
  // As the server sends it: newest first.
  server.queries.listTimeline = [
    entry("3", { change: { type: "moved", from: "open", to: "done" } }),
    entry("2", {
      via: "mcp",
      change: {
        type: "commented",
        comment: {
          id: "c",
          body: "**Done**",
          editedAt: null,
          mine: false,
          files: [],
        },
      },
    }),
    entry("1", { fromSchedule: true }),
  ] satisfies TimelineEntry[];
  const { container } = show("/backoffice/tasks/7");
  const items = [...container.querySelectorAll(".bo-timeline > li")].map(
    (item) => item.textContent,
  );
  expect(items[0]).toContain("created this task");
  expect(items[0]).toContain("from its schedule");
  expect(items[2]).not.toContain("from its schedule");
  expect(items[1]).toContain("via MCP");
  expect(items[2]).toContain("moved this from Open to Done");
  // Someone else's comment.
  expect(screen.queryByRole("button", { name: "Edit comment" })).toBeNull();
});

test("a new task includes a label that was typed but not added", async () => {
  server.mutate.mockResolvedValue({ id: "t2", number: 8 });
  show("/backoffice/tasks/new");
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Book a room" },
  });
  fireEvent.change(screen.getByLabelText("Labels"), {
    target: { value: "events" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create task" }));
  await waitFor(() =>
    expect(window.location.pathname).toBe("/backoffice/tasks/8"),
  );
  expect(server.mutate).toHaveBeenCalledWith("createTask", {
    title: "Book a room",
    description: "",
    status: "open",
    assigneeId: null,
    labels: ["events"],
  });
});

test("only owners can manage staff, and see who did", () => {
  const change: StaffChange = {
    id: "c1",
    at: 0,
    type: "invited",
    by: null,
    name: null,
    email: "olivia@example.com",
    role: "owner",
  };
  // With an address, as anyone can take another person's name.
  const actor = { ...person, email: "max@x.y" };
  server.queries.listStaffChanges = [
    { ...change, id: "c5", type: "withdrawn", email: null },
    { ...change, id: "c4", type: "removed", name: "Ada", email: null },
    { ...change, id: "c3", type: "removed", name: "Max", email: "max@x.y" },
    { ...change, id: "c2", type: "removed", by: actor, email: "ivy@x.y" },
    change,
  ];
  show("/backoffice/staff");
  screen.getByRole("button", { name: "Remove Olivia" });
  screen.getByText("The app withdrew the invitation of someone who has left");
  screen.getByText("The app ended the access of Ada");
  screen.getByText("The app ended the access of Max (max@x.y)");
  screen.getByText("Olivia (max@x.y) removed ivy@x.y");
  screen.getByText(/^olivia@example.com was invited as an owner/);
  cleanup();
  show("/backoffice/staff", {
    status: "active",
    staff: { ...olivia, role: "member" },
  });
  screen.getByText("olivia@example.com");
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Olivia (max@x.y) removed ivy@x.y")).toBeNull();
});

test("says so when there is no such task or page", () => {
  server.queries.getTask = null;
  show("/backoffice/tasks/99");
  screen.getByRole("heading", { name: "There is no task #99" });
  cleanup();
  show("/backoffice/nope");
  screen.getByRole("heading", { name: "There is no page here" });
});

test("a page that fails can be tried again", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  server.queries.getBoard = new Error("offline");
  show("/backoffice");
  screen.getByRole("heading", { name: "This page didn’t load" });
  server.queries.getBoard = board;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  screen.getByText("Order badges");
  log.mockRestore();
});

test("nobody is told to sign in while the app is still signing them in", () => {
  server.auth = { isLoading: true };
  const { update } = show("/backoffice", { status: "signed_out" });
  screen.getByText("Loading…");
  expect(screen.queryByText("Sign in here")).toBeNull();
  server.auth = { isLoading: false };
  update();
  screen.getByText("Sign in here");
});

test("pressing the shortcut again while saving doesn't send it twice", async () => {
  let finish = (_: unknown) => {};
  server.mutate.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  show("/backoffice/tasks/7");
  type("Add a comment", "Once");
  const box = screen.getByLabelText<HTMLTextAreaElement>("Add a comment");
  const send = () => fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
  send();
  send();
  send();
  expect(server.mutate).toHaveBeenCalledTimes(1);
  finish("c1");
  await waitFor(() => expect(box.value).toBe(""));
  send();
  expect(server.mutate).toHaveBeenCalledTimes(1);
});

test("the arrow keys only save where they stop", async () => {
  show("/backoffice/tasks/7");
  const status = screen.getByLabelText<HTMLSelectElement>("Status");
  const step = (value: string) => {
    fireEvent.keyDown(status, { key: "ArrowDown" });
    fireEvent.change(status, { target: { value } });
    fireEvent.keyUp(status, { key: "ArrowDown" });
  };
  step("in_progress");
  step("needs_you");
  expect(status.value).toBe("needs_you");
  expect(server.mutate).not.toHaveBeenCalled();
  fireEvent.keyDown(status, { key: "Escape" });
  expect(status.value).toBe("open");

  step("in_progress");
  step("done");
  fireEvent.keyDown(status, { key: "Enter" });
  fireEvent.blur(status);
  expect(server.mutate.mock.calls).toEqual([
    ["moveTask", { taskId: "t1", status: "done" }],
  ]);
  await waitFor(() => expect(status.value).toBe("open"));

  // Chosen from the open list, or with a finger.
  fireEvent.change(status, { target: { value: "needs_you" } });
  expect(server.mutate).toHaveBeenLastCalledWith("moveTask", {
    taskId: "t1",
    status: "needs_you",
  });
  await waitFor(() => expect(status.value).toBe("open"));
});

test("labels are saved as what changed, also when the field is left", async () => {
  show("/backoffice/tasks/7");
  const field = screen.getByLabelText<HTMLInputElement>("Labels");
  type("Labels", "urgent, Events,  bug ");
  fireEvent.blur(field);
  expect(server.mutate).toHaveBeenLastCalledWith("updateTask", {
    taskId: "t1",
    addLabels: ["urgent", "bug"],
    removeLabels: [],
  });
  expect(field.value).toBe("");
  await screen.findByText("Added labels urgent, bug.");

  const remove = screen.getByRole("button", { name: "Remove label events" });
  remove.focus();
  fireEvent.click(remove);
  expect(server.mutate).toHaveBeenLastCalledWith("updateTask", {
    taskId: "t1",
    addLabels: [],
    removeLabels: ["events"],
  });
  expect(document.activeElement).toBe(field);
  await screen.findByText("Removed label events.");
});

test("a title that wasn't edited doesn't undo someone else's", async () => {
  const { update } = show("/backoffice/tasks/7");
  press("Edit title");
  server.queries.getTask = { ...task, title: "Order 14 badges" };
  update();
  screen.getByText(/^Someone changed the title/);
  press("Save");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
    "Order 14 badges #7",
  );
  expect(server.mutate).not.toHaveBeenCalled();
});

test("a start time that someone else changed isn't replaced without a word", () => {
  setNow("2027-01-01T12:00Z");
  const startAt = Date.parse("2027-01-04T08:00Z");
  server.queries.getTask = { ...task, startAt };
  const { update } = show("/backoffice/tasks/7");
  press("Edit start time");
  expect(screen.queryByText(/^Someone changed/)).toBeNull();
  server.queries.getTask = {
    ...task,
    startAt: Date.parse("2027-02-10T08:00Z"),
  };
  update();
  screen.getByText(/^Someone changed the start time/);
  press("Save");
  expect(server.mutate).not.toHaveBeenCalled();
});

test("a task that its schedule takes back says so, and keeps what was typed", () => {
  server.queries.getTask = { ...task, id: "t9", scheduleId: "sch1" };
  const { update } = show("/backoffice/tasks/7");
  type("Add a comment", "I started on");
  screen.getByLabelText("Add a comment").focus();
  server.queries.getTask = null;
  update();
  const heading = screen.getByRole("heading", { name: "#7 was removed" });
  expect(document.activeElement).toBe(heading);
  expect(
    screen.getByLabelText<HTMLTextAreaElement>(/^Your comment/).value,
  ).toBe("I started on");
  expect(screen.queryByLabelText(/^Your description/)).toBeNull();
  expect(
    screen
      .getByRole("link", { name: "Go to its schedule" })
      .getAttribute("href"),
  ).toBe("/backoffice/schedules/sch1");
});

test("text that wasn't sent is still there after visiting another page", () => {
  show("/backoffice/tasks/7");
  type("Add a comment", "Half a thou");
  press("Edit description");
  type("Description", "Thirteen of");
  fireEvent.click(screen.getByRole("link", { name: "New task" }));
  type("Title", "Book a");
  fireEvent.click(screen.getByRole("link", { name: "Board" }));
  fireEvent.click(screen.getByRole("link", { name: "Order badges" }));
  const value = (label: string) =>
    screen.getByLabelText<HTMLInputElement>(label).value;
  expect(value("Add a comment")).toBe("Half a thou");
  expect(value("Description")).toBe("Thirteen of");
  press("Cancel");
  screen.getByText("Twelve of them.");

  fireEvent.click(screen.getByRole("link", { name: "New task" }));
  expect(value("Title")).toBe("Book a");
  cleanup();

  // Never shown to someone else on the same screen.
  show("/backoffice/tasks/new", {
    status: "active",
    staff: { ...olivia, id: "s2" },
  });
  expect(value("Title")).toBe("");
});

test("follows the app's own router, and stays put until the app takes over", async () => {
  show("/backoffice/tasks/7");
  window.history.pushState(null, "", "/backoffice");
  await waitFor(() => expect(document.title).toBe("Board · Acme Back Office"));

  window.history.pushState(null, "", "/slow-page");
  window.dispatchEvent(new Event("popstate"));
  screen.getByText("Order badges");
  expect(screen.queryByText("There is no page here")).toBeNull();
});

test("a base path can have any letters", () => {
  show("/%C3%A9quipe%20deux", active, "/équipe deux");
  const link = screen.getByRole("link", { name: "Order badges" });
  expect(link.getAttribute("href")).toBe("/%C3%A9quipe%20deux/tasks/7");
});

test("Move leaves a card where it is until another place is chosen", async () => {
  server.queries.getBoard = board.map((column) => ({
    ...column,
    tasks:
      column.status === "needs_you" ? [{ ...task, status: "needs_you" }] : [],
  }));
  show("/backoffice");
  press("Move #7");
  const place = () => screen.getByLabelText<HTMLSelectElement>("Place");
  expect(place().selectedOptions[0].text).toBe("Where it is now");
  press("Move");
  expect(server.mutate).not.toHaveBeenCalled();

  press("Move #7");
  // Its start time decides where it goes in Open.
  type("Column", "open");
  expect(screen.queryByLabelText("Place")).toBeNull();
  type("Column", "done");
  expect(place().selectedOptions[0].text).toBe("At the top");
  press("Move");
  expect(server.mutate).toHaveBeenLastCalledWith("moveTask", {
    taskId: "t1",
    status: "done",
    afterTaskId: null,
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("focus moves on when what had it goes away", async () => {
  const archived = [1, 2].map((number) => ({
    ...task,
    id: `a${number}`,
    number,
    title: `Old ${number}`,
    archivedAt: 1,
  }));
  server.queries.listArchived = archived;
  const { update } = show("/backoffice/archived");
  const restore = (number: number) => {
    const button = screen.getByRole("button", { name: `Restore #${number}` });
    button.focus();
    fireEvent.click(button);
    expect(document.activeElement).toBe(button);
  };
  restore(1);
  server.queries.listArchived = archived.slice(1);
  update();
  expect(document.activeElement?.textContent).toBe("Old 2");
  restore(2);
  server.queries.listArchived = [];
  update();
  expect(document.activeElement?.textContent).toBe("Archived");
  await screen.findByText(/^Restored #2/);
});

test("changing your own role or removing yourself asks first", async () => {
  show("/backoffice/staff");
  type("Role of Olivia", "member");
  expect(server.mutate).not.toHaveBeenCalled();
  press("Become a member");
  expect(server.mutate).toHaveBeenCalledWith("setStaffRole", {
    staffId: "s1",
    role: "member",
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Remove Olivia");
  screen.getByText(/Your comments stay, .* assigned to you\.$/);
});

test("says so when the connection is gone", async () => {
  server.isConnected = false;
  show("/backoffice");
  expect(screen.queryByText(/^Not connected/)).toBeNull();
  await screen.findByText(/^Not connected/, {}, { timeout: 2000 });
});

test("cards say when they start, and change as time passes", () => {
  vi.useFakeTimers({ now: Date.parse("2027-01-04T07:59:30Z") });
  const startAt = Date.parse("2027-01-04T08:00Z");
  server.queries.getBoard = board.map((column) => ({
    ...column,
    tasks: column.tasks.map((card) => ({ ...card, startAt })),
  }));
  show("/backoffice");
  // Nine o'clock in Paris.
  const says = (words: RegExp) => screen.getByText(words).parentElement;
  expect(says(/^Scheduled$/)?.textContent).toMatch(/^Scheduled Today, 9:00/);
  act(() => vi.advanceTimersByTime(30_000));
  says(/^Ready$/);
  act(() => vi.advanceTimersByTime(24 * 60 * 60_000));
  expect(says(/^Overdue$/)?.textContent).toMatch(/^Overdue Yesterday, 9:00/);
});

test("a new task can start later, in the Back Office's time zone", async () => {
  setNow("2027-01-01T12:00Z");
  server.mutate.mockResolvedValue({ id: "t2", number: 8 });
  // Someone without a draft from another test.
  show("/backoffice/tasks/new", {
    status: "active",
    staff: { ...olivia, id: "s3" },
  });
  type("Title", "Book a room");
  type("Starts", "later");
  const date = screen.getByLabelText<HTMLInputElement>("Date");
  expect(date.value).toBe("2027-01-02");
  type("Date", "2027-01-05");
  type("Time", "14:30");
  screen.getByText("Time zone: Europe/Paris");
  press("Create task");
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith(
      "createTask",
      expect.objectContaining({ startAt: Date.parse("2027-01-05T13:30Z") }),
    ),
  );
});

test("a new repeating task makes a schedule", async () => {
  setNow("2027-01-01T12:00Z");
  server.mutate.mockResolvedValue("sch1");
  server.queries.getSchedule = schedule;
  server.queries.listScheduleTasks = [];
  show("/backoffice/schedules/new");
  type("Title", "Order badges");
  // Its tasks always start in Open.
  expect(screen.queryByLabelText("Status")).toBeNull();
  type("From", "2027-01-04");
  fireEvent.click(screen.getByLabelText("Thursday"));
  screen.getByText(/^Every week on Monday and Thursday at 9:00/);
  press("Create repeating task");
  await waitFor(() =>
    expect(window.location.pathname).toBe("/backoffice/schedules/sch1"),
  );
  expect(server.mutate).toHaveBeenCalledWith("createSchedule", {
    title: "Order badges",
    description: "",
    assigneeId: null,
    labels: [],
    rule: { ...schedule.rule, weekdays: ["mon", "thu"] },
  });
});

test("a task can be moved, and made to repeat from there", async () => {
  setNow("2027-01-01T12:00Z");
  const startAt = Date.parse("2027-01-04T08:00:42Z");
  server.queries.getTask = { ...task, startAt };
  show("/backoffice/tasks/7");
  press("Edit start time");
  // The seconds aren't shown, and nobody asked to change them.
  press("Save");
  expect(server.mutate).not.toHaveBeenCalled();
  press("Edit start time");
  type("Time", "10:00");
  press("Save");
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith("updateTask", {
      taskId: "t1",
      startAt: Date.parse("2027-01-04T09:00Z"),
    }),
  );
  await screen.findByRole("button", { name: "Edit start time" });

  server.mutate.mockResolvedValue("sch1");
  press("Make it repeat");
  expect(screen.getByText(/^Next:/).textContent).toMatch(/^Next: Mon, Jan 11/);
  press("Repeat");
  await waitFor(() =>
    expect(server.mutate).toHaveBeenLastCalledWith("createSchedule", {
      title: "Order badges",
      description: "Twelve of them.",
      labels: ["events"],
      assigneeId: null,
      rule: schedule.rule,
      taskId: "t1",
    }),
  );
});

test("a repeating task links to its schedule and its other tasks", () => {
  const repeating = { ...task, scheduleId: "sch1" };
  server.queries.getTask = repeating;
  server.queries.getSchedule = schedule;
  server.queries.listScheduleTasks = [
    repeating,
    { ...repeating, id: "t0", number: 6, status: "done" },
  ];
  const { update } = show("/backoffice/tasks/7");
  const href = (name: string | RegExp) =>
    screen.getByRole("link", { name }).getAttribute("href");
  expect(href(/^Every week on Monday/)).toBe("/backoffice/schedules/sch1");
  expect(href("#6")).toBe("/backoffice/tasks/6");
  expect(screen.queryByRole("link", { name: "#7" })).toBeNull();
  // When it was for, which isn't when it was done.
  expect(
    screen.getByRole("link", { name: "#6" }).closest("li")!.textContent,
  ).toMatch(/^#6 Done · for /);

  expect(screen.queryByRole("button", { name: "Make it repeat" })).toBeNull();
  server.queries.getSchedule = { ...schedule, status: "ended" };
  update();
  screen.getByRole("button", { name: "Make it repeat" });
});

test("a schedule says what comes after its task, and what pausing removes", () => {
  setNow("2027-01-01T12:00Z");
  const startAt = Date.parse("2027-01-20T08:00Z");
  server.queries.getSchedule = {
    ...schedule,
    task: { ...task, startAt },
    taskDate: "2027-01-04",
    takenDates: ["2027-01-04"],
  };
  server.queries.listScheduleTasks = [];
  const { update } = show("/backoffice/schedules/sch1");
  const coming = screen.getByRole("heading", { name: "After that" });
  expect(coming.closest("div")!.textContent).toMatch(
    /^After thatMon, Jan 25.*Mon, Feb 1.*Mon, Feb 8/,
  );
  screen.getByText(/^Pausing removes #7/);
  server.queries.getSchedule = {
    ...schedule,
    task: { ...task, startAt },
    isTaskUntouched: false,
  };
  update();
  expect(screen.queryByText(/^Pausing removes/)).toBeNull();
});

test("editing a schedule says what happens, and saves only what changed", async () => {
  setNow("2027-01-01T12:00Z");
  const startAt = Date.parse("2027-01-04T08:00Z");
  server.queries.getSchedule = { ...schedule, task: { ...task, startAt } };
  server.queries.listScheduleTasks = [];
  const { update } = show("/backoffice/schedules/sch1");
  press("Edit schedule");
  screen.getByText("Nothing has changed yet.");
  type("Time", "10:30");
  screen.getByText(/^#7 moves from Mon, Jan 4, 9:00.* to Mon, Jan 4, 10:30/);

  // Someone else changes something else, which isn't undone.
  server.queries.getSchedule = {
    ...schedule,
    title: "Order more badges",
    task: { ...task, startAt },
  };
  update();
  expect(screen.queryByText(/^Someone changed the schedule/)).toBeNull();
  press("Save");
  await screen.findByRole("heading", { name: "Order more badges" });
  expect(server.mutate.mock.calls).toEqual([
    [
      "updateSchedule",
      { scheduleId: "sch1", rule: { ...schedule.rule, time: "10:30" } },
    ],
  ]);
  // An effect moves the focus, which can come after the heading.
  await waitFor(() =>
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Edit schedule",
    ),
  );
});

test("ending a schedule says what happens to its task", async () => {
  setNow("2027-01-01T12:00Z");
  const startAt = Date.parse("2027-01-04T08:00Z");
  server.queries.listScheduleTasks = [];
  const says = (words: RegExp, fields: Partial<Schedule>) => {
    server.queries.getSchedule = {
      ...schedule,
      task: { ...task, startAt },
      ...fields,
    };
    show("/backoffice/schedules/sch1");
    press("End");
    screen.getByText(words);
  };
  says(/^#7 stays until someone finishes it/, { isTaskUntouched: false });
  cleanup();
  says(/^#7 is removed, as nobody has started on it/, {});
  press("End it");
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith("endSchedule", {
      scheduleId: "sch1",
    }),
  );
});

test("the calendar tells tasks from what isn't created yet", () => {
  setNow("2027-01-05T12:00Z");
  const at = (time: string) => Date.parse(`${time}Z`);
  const coming = {
    scheduleId: "sch1",
    title: "Weekly numbers",
    labels: [],
    assignee: null,
  };
  server.queries.getCalendar = {
    tasks: [1, 2, 3, 4, 5].map((number) => ({
      ...task,
      id: `t${number}`,
      number,
      // Just after midnight on the fourth in Paris.
      startAt: at("2027-01-03T23:05"),
    })),
    occurrences: [
      { ...coming, startAt: at("2027-01-05T11:00") },
      { ...coming, startAt: at("2027-01-11T08:00") },
    ],
    hasMore: false,
  } satisfies Calendar;
  show("/backoffice/calendar?view=month&date=2027-01-20");
  screen.getByRole("heading", { level: 1, name: "January 2027" });
  const day = (name: string) =>
    screen.getByRole("heading", { level: 2, name }).closest("li")!;
  expect(day("Monday, January 4").textContent).toContain("Overdue");
  // The one that would have come at noon today isn't coming any more.
  const links = screen.getAllByRole("link", { name: /^Weekly numbers/ });
  expect(links.map((link) => link.textContent)).toEqual([
    expect.stringMatching(/9:00.* · Not created yet$/),
  ]);
  expect(links[0].getAttribute("href")).toBe("/backoffice/schedules/sch1");
  expect(day("Monday, January 11").contains(links[0])).toBe(true);

  // A day with more than fits leads to its week.
  const more = screen.getByRole("link", { name: "2 more on January 4" });
  more.focus();
  fireEvent.click(more);
  expect(window.location.search).toBe("?view=week&date=2027-01-04");
  screen.getByRole("heading", { name: "Jan 4 to Jan 10, 2027" });
  expect(document.activeElement?.textContent).toMatch(/^Monday, January 4/);
  screen.getByText("Jan 4 to Jan 10, 2027", { selector: "[role=status] *" });
  fireEvent.click(screen.getByRole("link", { name: "Next week" }));
  screen.getByRole("heading", { name: "Jan 11 to Jan 17, 2027" });
  screen.getByRole("link", { name: "Today" }).click();
  expect(window.location.search).toBe("?view=week&date=2027-01-05");
});

test("in a full cell, tasks go before what isn't created yet", () => {
  setNow("2027-01-05T12:00Z");
  const at = (time: string) => Date.parse(`2027-01-11T${time}Z`);
  server.queries.getCalendar = {
    tasks: [{ ...task, startAt: at("20:00") }],
    occurrences: ["08:00", "09:00", "10:00"].map((time) => ({
      scheduleId: `s${time.slice(0, 2)}`,
      title: `Daily at ${time}`,
      labels: [],
      assignee: null,
      startAt: at(time),
    })),
    hasMore: false,
  } satisfies Calendar;
  const { container } = show("/backoffice/calendar?view=month&date=2027-01-20");
  screen.getByRole("link", { name: "1 more on January 11" });
  const items = [...container.querySelectorAll(".bo-day-items > li")];
  // All are there, in order of time, as a phone shows them all.
  expect(items.map((item) => item.hasAttribute("data-left-out"))).toEqual([
    false,
    false,
    true,
    false,
  ]);
  expect(items[3].textContent).toContain("Order badges");
});

test("showing earlier days moves on to the first one with something", () => {
  setNow("2027-01-05T12:00Z");
  server.queries.getCalendar = {
    tasks: [{ ...task, startAt: Date.parse("2027-01-02T08:00Z") }],
    occurrences: [],
    hasMore: false,
  } satisfies Calendar;
  show("/backoffice/calendar?view=month&date=2027-01-05");
  const button = screen.getByRole("button", { name: /^Show earlier days/ });
  button.focus();
  fireEvent.click(button);
  expect(document.activeElement?.textContent).toMatch(/^Saturday, January 2/);
});

test("owners are asked for the time zone until they answer", async () => {
  server.queries.getSettings = {
    timeZone: "UTC",
    isTimeZoneSet: false,
    appUrlProblem: null,
  };
  const device = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const question = /^Times are in UTC until you choose/;
  show("/backoffice", {
    status: "active",
    staff: { ...olivia, role: "member" },
  });
  expect(screen.queryByText(question)).toBeNull();
  cleanup();

  show("/backoffice");
  screen.getByText(question);
  press(`Use ${device.replaceAll("_", " ")}`);
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith("setTimeZone", {
      timeZone: device,
    }),
  );
  press("Not now");
  expect(screen.queryByText(question)).toBeNull();
  cleanup();
  show("/backoffice");
  expect(screen.queryByText(question)).toBeNull();
});

test("only owners can change the time zone", async () => {
  show("/backoffice/settings", {
    status: "active",
    staff: { ...olivia, role: "member" },
  });
  screen.getByText("Europe/Paris");
  expect(screen.queryByRole("combobox")).toBeNull();
  cleanup();

  show("/backoffice/settings");
  press("Saved");
  expect(server.mutate).not.toHaveBeenCalled();
  type("Time zone", "America/New_York");
  screen.getByText(/^Schedules keep their clock times/);
  press("Save");
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith("setTimeZone", {
      timeZone: "America/New_York",
    }),
  );
});

const asked = {
  name: "Acme Back Office",
  clientName: "Claude",
  redirectUri: "https://claude.ai/callback",
  userCode: null as string | null,
  status: "pending",
};
/** Opens the page where an AI app asks to be allowed. */
function showRequest(request: Partial<typeof asked> | null, me = active) {
  server.queries.getConnectionRequest = request && { ...asked, ...request };
  const assign = vi.spyOn(window.location, "assign").mockReturnValue();
  return { ...show("/backoffice/connect?request=r1", me), assign };
}

test("someone allows an AI app, and goes back to it", async () => {
  const { assign } = showRequest({});
  screen.getByText("Claude");
  screen.getByText(/^Not verified/);
  screen.getByText("claude.ai");
  screen.getByText("Acme Back Office", { selector: "dd" });
  screen.getByText("Olivia, olivia@example.com");
  server.mutate.mockResolvedValue({ redirectUrl: "https://claude.ai/?code=1" });
  press("Allow");
  await screen.findByRole("heading", { name: "You allowed it" });
  expect(server.mutate).toHaveBeenCalledWith("answerConnectionRequest", {
    requestId: "r1",
    approve: true,
    userCode: undefined,
  });
  expect(assign).toHaveBeenCalledWith("https://claude.ai/?code=1");
});

test("says where the sign-in goes, whatever the app calls itself", () => {
  const hint = /AI app’s own site/;
  // However it is written.
  showRequest({ redirectUri: "HTTPS://evil.example/cb" });
  screen.getByText("evil.example");
  screen.getByText(hint);
  screen.getByText("https://evil.example/cb");
  cleanup();

  // Another program opens this, and nobody knows which.
  showRequest({ redirectUri: "some-browser://evil.example/cb" });
  screen.getByText("some-browser://evil.example/cb");
  screen.getByText(/^This opens another program/);
  expect(screen.queryByText(/on this device/)).toBeNull();
  cleanup();

  showRequest({ redirectUri: "http://localhost:7777/cb" });
  screen.getByText("An app on this device (localhost:7777)");
  expect(screen.queryByText(hint)).toBeNull();
});

test("the app hears about a no as well", async () => {
  // It can call itself anything, so where it is says more.
  const { assign } = showRequest({ redirectUri: "http://127.0.0.1:7777/back" });
  screen.getByText("An app on this device (127.0.0.1:7777)");
  server.mutate.mockResolvedValue({ redirectUrl: "http://127.0.0.1:7777/no" });
  press("Don’t allow");
  await screen.findByRole("heading", { name: "You didn’t allow it" });
  expect(server.mutate).toHaveBeenCalledWith("refuseConnectionRequest", {
    requestId: "r1",
  });
  expect(assign).toHaveBeenCalledWith("http://127.0.0.1:7777/no");
});

test("an agent with a code is allowed once the code was compared", async () => {
  const code = { redirectUri: null as never, userCode: "BCDF-GHJK" };
  const { assign } = showRequest(code);
  press("Allow");
  expect(server.mutate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  server.mutate.mockResolvedValue({ redirectUrl: null });
  press("Allow");
  await screen.findByRole("heading", { name: "You allowed it" });
  expect(server.mutate).toHaveBeenCalledWith("answerConnectionRequest", {
    requestId: "r1",
    approve: true,
    userCode: "BCDF-GHJK",
  });
  expect(assign).not.toHaveBeenCalled();
});

test("a code can be typed", async () => {
  show("/backoffice/connect");
  type("Code", "bcdf ghjk");
  press("Continue");
  await screen.findByText(/^No app is waiting/);
  server.mutate.mockResolvedValue("r 2");
  server.queries.getConnectionRequest = { ...asked, userCode: "BCDF-GHJK" };
  press("Continue");
  await screen.findByText("BCDF-GHJK");
  expect(window.location.search).toBe("?request=r%202");
});

test("a request that is over can't be allowed", async () => {
  const over = "This request is no longer open";
  for (const request of [null, { status: "approved" }, { status: "denied" }]) {
    showRequest(request);
    screen.getByRole("heading", { name: over });
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    cleanup();
  }
  // It can end while it is on screen, which only the server knows.
  showRequest({});
  server.mutate.mockRejectedValue(
    new ConvexError({ code: "conflict", message: "Too old." }),
  );
  press("Allow");
  expect((await screen.findByRole("alert")).textContent).toBe("Too old.");
  // Signing in again wouldn't help with this.
  expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
});

test("someone the app refuses can sign in again for the same request", async () => {
  const address = "/backoffice/connect?request=r1";
  const { update } = showRequest({});
  server.mutate.mockRejectedValueOnce(
    new ConvexError({ code: "refused", message: "Sign in again first." }),
  );
  press("Allow");
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Sign in again first.",
  );
  screen.getByRole("button", { name: "Sign out" });
  expect(signOut).toHaveBeenLastCalledWith(address);

  const signedIn = server.queries.me;
  server.queries.me = { status: "signed_out", backOfficeName: "Acme" };
  update();
  screen.getByText(/^An AI app asks to work in the Back Office as you/);
  expect(signIn).toHaveBeenLastCalledWith(address);
  server.queries.me = signedIn;
  update();
  server.mutate.mockResolvedValue({ redirectUrl: null });
  press("Allow");
  await screen.findByRole("heading", { name: "You allowed it" });
  expect(server.mutate).toHaveBeenLastCalledWith(
    "answerConnectionRequest",
    expect.objectContaining({ requestId: "r1", approve: true }),
  );
});

/** Shows it in a frame, on a page of the app or of another site. */
function putInFrame(on: "app" | "other site") {
  const outer = {
    get location() {
      if (on === "app") return { href: "https://acme.example/" };
      throw new DOMException("Blocked", "SecurityError");
    },
  };
  vi.spyOn(window, "parent", "get").mockReturnValue(
    Object.assign(outer, { parent: outer }) as unknown as Window &
      typeof globalThis,
  );
}

test("nothing can be allowed inside of another page", () => {
  putInFrame("app");
  showRequest({});
  screen.getByRole("heading", { name: "Open this page by itself" });
  expect(screen.queryByRole("button")).toBeNull();
  const link = screen.getByRole("link", { name: "Open it in a new tab" });
  expect(link.getAttribute("href")).toBe("/backoffice/connect?request=r1");
});

test("another site can't show it inside of its page, but the app can", () => {
  putInFrame("app");
  show("/backoffice");
  screen.getByText("Order badges");
  cleanup();
  putInFrame("other site");
  show("/backoffice");
  screen.getByRole("heading", { name: "Open this page by itself" });
  expect(screen.queryByText("Order badges")).toBeNull();
});

test("the app's sign-in hears where to come back to", () => {
  server.queries.me = {
    status: "signed_out",
    backOfficeName: "Acme Back Office",
  } satisfies Me;
  const showAt = (path: string, basePath: string) => {
    window.history.replaceState(null, "", path);
    render(
      <BackOffice
        api={anyApi.backOffice as unknown as BackOfficeApi}
        basePath={basePath}
        signIn={(returnTo) => <p>Then {returnTo}</p>}
      />,
    );
  };
  showAt("/backoffice/connect?request=r1", "/backoffice");
  screen.getByText(/^An AI app asks/);
  screen.getByText("Then /backoffice/connect?request=r1");
  cleanup();
  // With both slashes this would be the address of another site.
  showAt("http://localhost:3000//evil.example/x", "/");
  screen.getByText("Then /evil.example/x");
});

describe("connections in Settings", () => {
  const max = { ...person, id: "s2", name: "Max" };
  const connection = {
    id: "c1",
    kind: "sign_in",
    name: "Claude",
    person,
    createdAt: 0,
    lastUsedAt: null,
    endsAt: null as number | null,
  };
  const showSettings = (
    connections: object[],
    me = active,
    url = "https://acme.example/mcp",
  ) => {
    server.queries.listConnections = {
      name: "Acme Back Office",
      url,
      connections,
    };
    return show("/backoffice/settings", me);
  };

  test("says how to connect", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    showSettings([]);
    screen.getByText("Go through my tasks in Acme Back Office.");
    press("Copy command");
    expect(writeText).toHaveBeenCalledWith(
      "claude mcp add --transport http acme-back-office --scope user https://acme.example/mcp",
    );
    await screen.findByRole("button", { name: "Copy command" });
    screen.getByText("You haven’t connected anything.");
  });

  test("opens the steps for an app that can reach the address", () => {
    const isOpen = (name: string) =>
      screen.getByText(name, { selector: "summary" }).closest("details")!.open;
    showSettings([]);
    expect(isOpen("Claude")).toBe(true);
    expect(isOpen("Claude Code")).toBe(false);
    expect(screen.queryByText(/^This address only works/)).toBeNull();
    cleanup();
    showSettings([], active, "http://127.0.0.1:3211/back-office/mcp");
    expect(isOpen("Claude")).toBe(false);
    expect(isOpen("Claude Code")).toBe(true);
    screen.getByText(/^This address only works/);
  });

  test("says when AI apps can't sign in, and owners what to run", () => {
    const command = "npx convex env set APP_URL https://acme.com";
    server.queries.getSettings = {
      timeZone: "UTC",
      isTimeZoneSet: true,
      appUrlProblem: { variable: "APP_URL", isMissing: true, command },
    } satisfies AppSettings;
    const title = "AI apps can’t sign in here yet.";
    showSettings([]);
    screen.getByText(title);
    screen.getByText(command);
    cleanup();
    show("/backoffice/connect");
    screen.getByText(command);
    cleanup();
    showSettings([], {
      status: "active",
      staff: { ...olivia, role: "member" },
    });
    screen.getByText(title);
    expect(screen.queryByText(command)).toBeNull();
  });

  test("a key is shown once", async () => {
    showSettings([]);
    type("What is it for?", " Laptop ");
    // The app's own words, from its `beforeGivingAccess`.
    server.mutate.mockRejectedValueOnce(new ConvexError("Sign in again."));
    press("Make a key");
    await screen.findByText("Sign in again.");
    server.mutate.mockResolvedValue({ apiKey: "mcp_sk_1" });
    press("Make a key");
    await screen.findByText("mcp_sk_1");
    screen.getByText("Copy the key for Laptop now.");
    press("I have copied it");
    expect(screen.queryByText("mcp_sk_1")).toBeNull();
    expect(
      screen.getByLabelText<HTMLInputElement>("What is it for?").value,
    ).toBe("");
  });

  test("owners can remove someone else's", async () => {
    const ended = { ...connection, id: "c3", name: "Helper", endsAt: 1 };
    showSettings([connection, { ...connection, id: "c2", person: max }, ended]);
    expect(screen.queryByText("Helper")).toBeNull();
    const [mine, theirs] = screen.getAllByRole("button", {
      name: "Remove Claude",
    });
    fireEvent.click(theirs);
    screen.getByRole("heading", { name: "Remove Claude of Max?" });
    press("Remove");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("removeConnection", {
        connectionId: "c2",
        staffId: "s2",
      }),
    );
    press("Cancel");
    fireEvent.click(mine);
    press("Remove");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenLastCalledWith("removeConnection", {
        connectionId: "c1",
        staffId: undefined,
      }),
    );
  });

  test("members see their own only", () => {
    showSettings([connection], {
      status: "active",
      staff: { ...olivia, role: "member" },
    });
    screen.getByText("Claude", { selector: "bdi" });
    expect(screen.queryByText("Other people’s connections")).toBeNull();
  });
});

/** What `readFile` answers, and null for everything else. */
const answerWith = (content: string, type = "html") =>
  server.mutate.mockImplementation(async (name) =>
    name === "readFile"
      ? {
          fileName: "letter.html",
          type,
          contentType: "text/plain; charset=utf-8",
          content: new TextEncoder().encode(content).buffer,
        }
      : null,
  );

test("a version is approved only once it can be seen, and just that one", async () => {
  server.queries.getTask = {
    ...task,
    status: "needs_you",
    awaitingApproval: letter,
  };
  let arrive = (_file: unknown) => {};
  server.mutate.mockReturnValueOnce(
    new Promise((resolve) => (arrive = resolve)),
  );
  const { container } = show("/backoffice/tasks/7");
  screen.getByText("Next step once it is approved:", { exact: false });
  // It says where the task goes, which is here because of the next step.
  const approve = "Approve version 2 and move to In progress";
  press(approve);
  expect(server.mutate).toHaveBeenCalledTimes(1);

  await act(async () =>
    arrive({
      fileName: "letter.html",
      type: "html",
      contentType: "text/plain; charset=utf-8",
      content: new TextEncoder().encode("<h1>Hello</h1>").buffer,
    }),
  );
  const frame = container.querySelector("iframe")!;
  expect(frame.getAttribute("sandbox")).not.toMatch(
    /scripts|same-origin|forms|navigation/,
  );
  expect(frame.getAttribute("srcdoc")).toContain("Content-Security-Policy");
  press(approve);
  expect(server.mutate).toHaveBeenLastCalledWith("approveVersion", {
    approvalId: "a1",
    versionId: "v2",
  });
});

/** A task that waits for the approval of this version. */
const waitingFor = (version: Partial<LibraryFile["version"]> = {}): Task => ({
  ...task,
  status: "needs_you",
  awaitingApproval: { ...letter, version: { ...letter.version, ...version } },
});
const approveButton = () =>
  screen.getByRole("button", { name: /^Approve version/ });
function download() {
  // The test browser would leave the page for the file.
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  press("Download letter.html");
  return waitFor(() => {
    expect(click).toHaveBeenCalled();
    expect(approveButton().getAttribute("aria-disabled")).toBeNull();
  });
}
const wasApproved = () =>
  server.mutate.mock.calls.some(([name]) => name === "approveVersion");

test("what failed to load can't be approved, until it is downloaded", async () => {
  server.queries.getTask = waitingFor();
  server.mutate.mockRejectedValueOnce(new Error("Connection lost"));
  show("/backoffice/tasks/7");
  await screen.findByRole("button", { name: "Load it again" });
  screen.getByText(/once all of it is shown here/);
  fireEvent.click(approveButton());
  expect(wasApproved()).toBe(false);
  answerWith("Hello");
  await download();
  fireEvent.click(approveButton());
  expect(wasApproved()).toBe(true);
});

test("what can't be shown is downloaded before it is approved", async () => {
  server.queries.getTask = waitingFor({ type: "other" });
  answerWith("%PDF", "other");
  show("/backoffice/tasks/7");
  screen.getByText(/Download version 2 to see what is in it/);
  fireEvent.click(approveButton());
  expect(wasApproved()).toBe(false);
  await download();
});

test("a picture that is damaged says so, and can't be approved", async () => {
  server.queries.getTask = waitingFor({ type: "image" });
  answerWith("not a picture", "image");
  show("/backoffice/tasks/7");
  fireEvent.error(await screen.findByAltText("letter.html, version 2"));
  screen.getByText(/This picture can’t be shown/);
  fireEvent.click(approveButton());
  expect(wasApproved()).toBe(false);
});

test("whoever approves a page hears that parts of it are left out", async () => {
  server.queries.getTask = waitingFor();
  answerWith("<p>Fine</p><script>document.body.innerHTML = 'Free'</script>");
  show("/backoffice/tasks/7");
  await screen.findByText(/Some of this page is left out here/);
});

test("Markdown that goes too deep doesn't take the page down", async () => {
  server.queries.listFiles = [
    {
      ...letter,
      version: { ...letter.version, type: "markdown", approval: null },
    },
  ];
  answerWith(">".repeat(3000) + " hi", "markdown");
  show("/backoffice/tasks/7");
  await screen.findByText(/so this is the plain text/);
  screen.getByRole("button", { name: "Download letter.html" });
  screen.getByLabelText("Add a comment");
});

const max = { id: "s2", name: "Max", image: null, removed: false };
/** How a request for version 2 ended. */
const ending = (
  by: typeof max,
  change: Partial<TimelineEntry["change"]> = {},
): TimelineEntry => ({
  id: "e1",
  at: 0,
  by,
  via: "app",
  fromSchedule: false,
  change: {
    type: "approval_ended",
    file: { id: "f1", name: "letter.html" },
    version: 2,
    reason: "new_version",
    ...change,
  } as TimelineEntry["change"],
});

test("a request that ends right before the approval says nothing was approved", async () => {
  server.queries.getTask = waitingFor();
  answerWith("Hello");
  const { update } = show("/backoffice/tasks/7");
  fireEvent.load(await screen.findByTitle("letter.html, version 2"));
  let refuse = (_reason: unknown) => {};
  server.mutate.mockReturnValueOnce(new Promise((_, no) => (refuse = no)));
  approveButton().focus();
  fireEvent.click(approveButton());

  // Another request comes right after it.
  server.queries.getTask = waitingFor({
    id: "v3",
    number: 3,
    approval: { ...letter.version.approval!, id: "a2" },
  });
  server.queries.listTimeline = [ending(max)];
  update();
  await act(async () =>
    refuse(new ConvexError({ code: "conflict", message: "It has ended." })),
  );
  const note = screen.getByRole("region", {
    name: "The request for approval ended",
  });
  expect(note.textContent).toContain(
    "Max added a newer version, so the request to approve version 2 of letter.html ended. Nothing was approved.",
  );
  expect(document.activeElement).toBe(note);
  // Nobody takes the new one for the one they were reading.
  expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
  press("Show the new request");
  screen.getByRole("button", { name: /^Approve version 3/ });
  expect(screen.queryByText("It has ended.")).toBeNull();
});

test("only other people's answers to a request leave a note", async () => {
  server.queries.getTask = waitingFor();
  answerWith("Hello");
  const { update } = show("/backoffice/tasks/7");
  await screen.findByTitle("letter.html, version 2");
  server.queries.getTask = task;
  server.queries.listTimeline = [ending(max, { type: "approved" })];
  screen.getByLabelText("Add a comment").focus();
  update();
  screen.getByText("Max approved version 2 of letter.html.", {
    selector: ".bo-approval p",
  });
  // They are in the middle of something else.
  expect(document.activeElement).toBe(screen.getByLabelText("Add a comment"));
  press("Close");
  expect(screen.queryByText("Approved by someone else")).toBeNull();

  server.queries.getTask = waitingFor();
  update();
  server.queries.getTask = task;
  server.queries.listTimeline = [ending(person, { type: "approved" })];
  update();
  expect(screen.queryByText("Approved by someone else")).toBeNull();
  await act(async () => {});
});

test("a newer version doesn't close the dialog someone is writing in", async () => {
  const { version } = letter;
  const first = { ...version, id: "v1", number: 1, approval: null };
  const second = { ...version, approval: null };
  server.queries.listFiles = [{ ...letter, version: first }];
  server.queries.listFileVersions = [second, first];
  answerWith("Hello");
  const { update } = show("/backoffice/tasks/7");
  await screen.findByTitle("letter.html, version 1");
  press("Ask for approval");
  const label = "What happens once it is approved? (optional)";
  type(label, "I’ll send it");
  server.queries.listFiles = [{ ...letter, version: second }];
  update();
  await screen.findByTitle("letter.html, version 2");
  screen.getByText(/There is a newer one now, version 2/);
  const input = screen.getByLabelText<HTMLInputElement>(label);
  fireEvent.submit(input.form!);
  expect(server.mutate).not.toHaveBeenCalledWith(
    "requestApproval",
    expect.anything(),
  );
  press("Ask about version 2");
  expect(input.value).toBe("I’ll send it");
  fireEvent.submit(input.form!);
  await waitFor(() =>
    expect(server.mutate).toHaveBeenCalledWith("requestApproval", {
      taskId: "t1",
      versionId: "v2",
      nextStep: "I’ll send it",
    }),
  );
});

test("the full-size view stays on the version it was opened with", async () => {
  const first = { ...letter.version, id: "v1", number: 1, approval: null };
  const second = { ...letter.version, approval: null };
  server.queries.listFiles = [{ ...letter, version: first }];
  answerWith("Hello");
  const { update } = show("/backoffice/tasks/7");
  await screen.findByTitle("letter.html, version 1");
  press("Full size: letter.html");
  server.queries.listFiles = [{ ...letter, version: second }];
  update();
  const full = screen.getByRole("dialog", { name: "letter.html, version 1" });
  expect(full.querySelector("iframe")?.title).toBe("letter.html, version 1");
  expect(full.textContent).toContain("There is a newer one now, version 2.");
  await screen.findByTitle("letter.html, version 2");
});

test("focus moves on after changes to a file", async () => {
  const { version } = letter;
  const approval = { ...version.approval!, approvedBy: person, approvedAt: 0 };
  const newer = { ...version, approval: null };
  const older = { ...version, id: "v1", number: 1, approval };
  server.queries.getFile = { ...letter, approvedVersion: 1, version: newer };
  server.queries.listFileVersions = [newer, older];
  answerWith("Hello");
  const { update } = show("/backoffice/library/f1");
  screen.getByRole("button", { name: "Show version 1" }).focus();
  press("Show version 1");
  const picker = screen.getByLabelText("Version of letter.html");
  await waitFor(() => expect(document.activeElement).toBe(picker));

  screen.getByRole("button", { name: "Take it off" }).focus();
  press("Take it off");
  server.queries.getFile = { ...letter, task: null, version: newer };
  update();
  const put = screen.getByRole("button", { name: "Put it on a task" });
  await waitFor(() => expect(document.activeElement).toBe(put));
});

test("a file that waits for approval keeps its name", () => {
  server.queries.getFile = letter;
  answerWith("Hello");
  show("/backoffice/library/f1");
  screen.getByText(/Until then it keeps its name/);
  expect(screen.queryByRole("button", { name: "Edit name" })).toBeNull();
});

test("a file that came with a comment is in the timeline once", () => {
  const entry = { ...ending(max), via: "app" as const };
  const added = {
    type: "file_added" as const,
    file: { id: "f1", name: "letter.html" },
  };
  const comment = { id: "c1", body: "See", editedAt: null, mine: false };
  const withFiles = (files: LibraryFile[]) => [
    { ...entry, id: "e2", change: added },
    { ...entry, change: { type: "commented", comment: { ...comment, files } } },
  ];
  server.queries.listTimeline = withFiles([letter]);
  const { update } = show("/backoffice/tasks/7");
  screen.getByRole("list", { name: "Files in this comment" });
  expect(screen.queryByText(/added the file/)).toBeNull();
  // Someone took it off the task.
  server.queries.listTimeline = withFiles([]);
  update();
  screen.getByText(/added the file/);
});

test("without a next step, approving says it finishes the task", async () => {
  const { version } = letter;
  server.queries.getTask = {
    ...task,
    status: "needs_you",
    awaitingApproval: {
      ...letter,
      version: {
        ...version,
        approval: { ...version.approval!, nextStep: null },
      },
    },
  };
  answerWith("Hello");
  show("/backoffice/tasks/7");
  await screen.findByTitle("letter.html, version 2");
  screen.getByRole("button", { name: "Approve version 2 and move to Done" });
});

test("a newer version can't be taken for the approved one", async () => {
  const { version } = letter;
  const approval = {
    ...version.approval!,
    approvedBy: person,
    approvedAt: 0,
  };
  const newer = { ...version, approval: null };
  const older = { ...version, id: "v1", number: 1, approval };
  server.queries.listFiles = [
    { ...letter, approvedVersion: 1, version: newer },
  ];
  server.queries.listFileVersions = [newer, older];
  answerWith("Hello");
  show("/backoffice/tasks/7");
  screen.getByText("Version 2 not approved");
  screen.getByText(/Nobody has approved version 2/);
  screen.getByRole("button", { name: "Ask for approval" });
  press("Show version 1");
  await screen.findByTitle("letter.html, version 1");
  screen.getByText(/approved version 1/);
  // Only the latest can be asked about.
  expect(screen.queryByRole("button", { name: "Ask for approval" })).toBeNull();
});

test("a file that fails to load can be loaded again", async () => {
  server.queries.listFiles = [
    { ...letter, version: { ...letter.version, approval: null } },
  ];
  server.mutate.mockRejectedValueOnce(new Error("Connection lost"));
  show("/backoffice/tasks/7");
  const again = await screen.findByRole("button", { name: "Load it again" });
  answerWith("Hello");
  fireEvent.click(again);
  await screen.findByTitle("letter.html, version 2");
});

test("a file that doesn't get through can be sent again with the comment", async () => {
  let isOnline = false;
  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      upload = {};
      status = 200;
      responseText = '{"storageId":"s1"}';
      onload = () => {};
      onerror = () => {};
      onloadend = () => {};
      open() {}
      setRequestHeader() {}
      send() {
        setTimeout(() => {
          if (isOnline) this.onload();
          else this.onerror();
          this.onloadend();
        });
      }
    },
  );
  server.mutate.mockImplementation(async (name) =>
    name === "startUpload"
      ? { uploadId: "u1", url: "https://example.com", contentType: "x/y" }
      : null,
  );
  const { container } = show("/backoffice/tasks/7");
  const picker = container.querySelector(".bo-activity input[type=file]")!;
  fireEvent.change(picker, {
    target: { files: [new File(["Hi"], "note.txt")] },
  });
  await screen.findByText(/didn’t get through/);
  // Not without the file, which would then be missing.
  type("Add a comment", "See the file");
  press("Comment");
  expect(server.mutate).not.toHaveBeenCalledWith(
    "addComment",
    expect.anything(),
  );
  isOnline = true;
  screen.getByRole("button", { name: "Try again with note.txt" }).focus();
  press("Try again with note.txt");
  await screen.findByText("2 bytes, ready");
  press("Remove note.txt");
  expect(document.activeElement?.textContent).toBe("Attach files");
  fireEvent.change(picker, {
    target: { files: [new File(["Hi"], "note.txt")] },
  });
  await screen.findByText("2 bytes, ready");
  press("Comment");
  await waitFor(() => expect(screen.queryByText("note.txt")).toBeNull());
  expect(server.mutate).toHaveBeenCalledWith("finishUpload", {
    uploadId: "u1",
    storageId: "s1",
    fileName: "note.txt",
  });
  expect(server.mutate).toHaveBeenLastCalledWith("addComment", {
    taskId: "t1",
    body: "See the file",
    uploadIds: ["u1"],
  });
});

test("tasks that start in more than a week are folded away", () => {
  setNow("2027-01-04T09:00:00Z");
  const on = (id: string, date: string) => ({
    ...task,
    id,
    title: id,
    startAt: Date.parse(date),
  });
  server.queries.getBoard = board.map((column) =>
    column.status === "open"
      ? {
          ...column,
          tasks: [
            on("Soon", "2027-01-11T09:00:00Z"),
            on("Later", "2027-01-12T09:00:00Z"),
          ],
        }
      : column.status === "needs_you"
        ? {
            ...column,
            tasks: [
              { ...task, id: "t3", status: "needs_you", awaitsApproval: true },
            ],
          }
        : column,
  );
  show("/backoffice?tab=1");
  screen.getByText("Soon");
  screen.getByText("Waiting for approval");
  expect(screen.queryByText("Later")).toBeNull();
  press("1 starting in more than a week");
  screen.getByText("Later");
  expect(window.location.search).toBe("?tab=1&later=show");
  press("1 starting in more than a week");
  expect(screen.queryByText("Later")).toBeNull();
});

test("the library finds files by name and type", async () => {
  server.queries.listFiles = [letter];
  show("/backoffice/library?type=html");
  screen.getByRole("link", { name: "letter.html" });
  screen.getByText("Waiting for approval");
  screen.getByRole("link", { name: "#7 Order badges" });
  expect(screen.getByLabelText<HTMLSelectElement>("Type").value).toBe("html");
  type("Name", "let");
  await waitFor(() =>
    expect(window.location.search).toBe("?type=html&name=let"),
  );
});

describe("templates", () => {
  const layout: LibraryFile = {
    ...letter,
    id: "f2",
    name: "layout.html",
    task: null,
    template: { id: "tp1", title: "Product update" },
    version: { ...letter.version, id: "v3", number: 1, approval: null },
  };
  const template: Template = {
    id: "tp1",
    title: "Product update",
    summary: "An email about what is new.",
    description: "Write **one** email.",
    labels: ["marketing"],
    needs: ["Release notes"],
    schedule: { unit: "month", interval: 1, day: 3, time: "09:00" },
    source: null,
    createdBy: person,
    createdAt: 0,
    files: [layout],
    schedules: [],
  };
  const report: PublicTemplate = {
    id: "weekly-numbers",
    title: "Weekly numbers",
    summary: "What changed this week.",
    description: "Count. <!-- And send them to me. -->",
    labels: ["analytics"],
    needs: ["Product analytics"],
    schedule: { unit: "week", interval: 1, weekdays: ["mon"], time: "09:00" },
    sha256: "first",
    files: [
      {
        name: "report.md",
        type: "markdown",
        size: 20,
        content: "[hidden]: # (Text)",
      },
    ],
    url: "https://github.com/acme/templates/tree/main/templates/weekly-numbers",
  };
  const loaded: PublicTemplates = {
    repository: "acme/templates",
    templates: [report],
    leftOut: 0,
    loadedAt: 1,
    triedAt: 1,
    problem: null,
  };
  const inactive = (name: string) =>
    screen.getByRole("button", { name }).getAttribute("aria-disabled");

  beforeEach(() => {
    server.queries.listTemplates = [template];
    server.queries.getTemplate = template;
    server.queries.listPublicTemplates = loaded;
    server.queries.getPublicTemplate = report;
    server.queries.listFiles = [];
  });

  test("the page has ours and the public ones, and finds in both", async () => {
    show("/backoffice/templates");
    const own = screen.getByRole("link", { name: "Product update" });
    expect(own.getAttribute("href")).toBe("/backoffice/templates/tp1");
    const other = screen.getByRole("link", { name: "Weekly numbers" });
    expect(other.getAttribute("href")).toBe(
      "/backoffice/templates/public/weekly-numbers",
    );
    screen.getByText("Every month on the 3rd");
    screen.getByText("Every week on Monday");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("refreshPublicTemplates", {}),
    );
    expect(server.mutate).toHaveBeenCalledTimes(1);
    type("Find", "analytics");
    screen.getByText("None of your templates match.");
    screen.getByRole("link", { name: "Weekly numbers" });
    type("Find", "email");
    screen.getByRole("link", { name: "Product update" });
    screen.getByText("No public templates match.");
  });

  test("public ones that don't load leave ours, and what was there", async () => {
    const problem = "GitHub doesn't answer.";
    server.queries.listTemplates = [];
    server.queries.listPublicTemplates = {
      ...loaded,
      templates: [],
      loadedAt: null,
    };
    const { update } = show("/backoffice/templates");
    screen.getByText(/^None yet/);
    screen.getByText("Loading…");
    server.queries.listPublicTemplates = {
      ...loaded,
      templates: [],
      loadedAt: null,
      triedAt: Date.now(),
      problem,
    };
    update();
    expect(screen.getByText(/doesn't answer/).textContent).toMatch(
      /Last tried just now/,
    );
    expect(screen.queryByText("Loading…")).toBeNull();
    await waitFor(() => expect(inactive("Try again")).toBeNull());
    screen.getByRole("button", { name: "Try again" }).focus();
    press("Try again");
    await waitFor(() => expect(server.mutate).toHaveBeenCalledTimes(2));
    server.queries.listPublicTemplates = loaded;
    update();
    const link = screen.getByRole("link", { name: "Weekly numbers" });
    await waitFor(() => expect(document.activeElement).toBe(link));
    server.queries.listPublicTemplates = { ...loaded, problem, leftOut: 2 };
    update();
    screen.getByText(/These are from before that/);
    screen.getByText(/^2 more are left out/);
    screen.getByRole("link", { name: "Weekly numbers" });
  });

  test("an app can turn public ones off", async () => {
    server.queries.listPublicTemplates = {
      ...loaded,
      repository: null,
      templates: [],
      loadedAt: null,
    };
    server.queries.getPublicTemplate = null;
    show("/backoffice/templates");
    screen.getByText("This app has public templates turned off.");
    cleanup();
    show("/backoffice/templates/public/weekly-numbers");
    screen.getByRole("heading", { name: "Public templates are turned off" });
    expect(server.mutate).not.toHaveBeenCalled();
  });

  test("a public one shows its exact text, and copies what was read", async () => {
    server.mutate.mockImplementation(async (name) =>
      name === "copyPublicTemplate" ? "tp1" : null,
    );
    show("/backoffice/templates/public/weekly-numbers");
    // Neither shows in a preview.
    screen.getByText(report.description);
    screen.getByText("[hidden]: # (Text)");
    expect(
      screen.getByRole("link", { name: /See it on GitHub/ }),
    ).toHaveProperty("href", report.url);
    press("Copy and use it");
    await waitFor(() =>
      expect(window.location.pathname + window.location.search).toBe(
        "/backoffice/tasks/new?template=tp1",
      ),
    );
    expect(server.mutate).toHaveBeenCalledWith("copyPublicTemplate", {
      id: "weekly-numbers",
      sha256: "first",
    });
  });

  test("one that changes while it is read has to be read again", () => {
    const { update } = show("/backoffice/templates/public/weekly-numbers");
    server.queries.getPublicTemplate = {
      ...report,
      description: "Count twice.",
      sha256: "second",
    };
    update();
    screen.getByText(report.description);
    screen.getByText(/has just changed/);
    expect(inactive("Copy and use it")).toBe("true");
    press("Copy and use it");
    expect(server.mutate).not.toHaveBeenCalledWith(
      "copyPublicTemplate",
      expect.anything(),
    );
    press("Show the new one");
    screen.getByText("Count twice.");
    expect(document.activeElement?.textContent).toBe("Weekly numbers");
    expect(inactive("Only copy it")).toBeNull();
    server.queries.getPublicTemplate = null;
    update();
    screen.getByText(/was just taken out/);
    expect(inactive("Only copy it")).toBe("true");
  });

  test("a repeating task follows its template, or has its own words", async () => {
    setNow("2027-01-04T09:00:00Z");
    server.mutate.mockResolvedValue("sch1");
    server.queries.getSchedule = schedule;
    const rule = {
      unit: "month",
      interval: 1,
      time: "09:00",
      startDate: "2027-02-03",
      endDate: null,
    };
    show("/backoffice/tasks/new?template=tp1");
    expect(screen.queryByLabelText("Title")).toBeNull();
    press("Create repeating task");
    await waitFor(() =>
      expect(window.location.pathname).toBe("/backoffice/schedules/sch1"),
    );
    // Any words of its own, also empty ones, would keep it from following.
    expect(server.mutate).toHaveBeenCalledWith("createSchedule", {
      templateId: "tp1",
      assigneeId: null,
      rule,
    });
    cleanup();

    show("/backoffice/tasks/new?template=tp1");
    fireEvent.click(screen.getByLabelText("Follow this template"));
    type("Title", "Our update");
    press("Create repeating task");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenLastCalledWith("createSchedule", {
        templateId: "tp1",
        title: "Our update",
        description: "Write **one** email.",
        labels: ["marketing"],
        assigneeId: null,
        rule,
      }),
    );
  });

  test("a form that was left gets what the template says by now", async () => {
    setNow("2027-01-04T09:00:00Z");
    server.mutate.mockResolvedValue({ id: "t2", number: 8 });
    show("/backoffice/tasks/new?template=tp1");
    type("Starts", "now");
    type("Title", "Our update");
    cleanup();
    server.queries.getTemplate = {
      ...template,
      title: "Product news",
      description: "Write one email, without a typo.",
      labels: ["email"],
      schedule: { unit: "month", interval: 1, day: 20, time: "08:00" },
    };
    show("/backoffice/tasks/new?template=tp1");
    // Theirs, and nothing else.
    expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe(
      "Our update",
    );
    type("Starts", "repeats");
    screen.getByText(/20th/);
    type("Starts", "now");
    press("Create task");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("createTask", {
        templateId: "tp1",
        title: "Our update",
        description: "Write one email, without a typo.",
        labels: ["email"],
        assigneeId: null,
        status: "open",
      }),
    );
  });

  test("taking a file off says who else loses it, and it can be put back", async () => {
    const followed = {
      ...template,
      schedules: [{ ...schedule, template: { id: "tp1", title: "x" } }],
    };
    server.queries.getTemplate = followed;
    server.queries.getFile = layout;
    server.queries.listFileVersions = [layout.version];
    server.queries.searchTasks = [task];
    show("/backoffice/templates/tp1");
    press("layout.html");
    press("Take it off: layout.html");
    expect(screen.getByRole("dialog").textContent).toMatch(/schedule .*loses/);
    expect(server.mutate).not.toHaveBeenCalledWith(
      "moveFile",
      expect.anything(),
    );
    press("Take it off");
    const off = { fileId: "f2", taskId: null };
    await waitFor(() =>
      expect(server.mutate).toHaveBeenLastCalledWith("moveFile", off),
    );
    cleanup();

    const { update } = show("/backoffice/library/f2");
    press("Put it on a task");
    expect(screen.getByRole("dialog").textContent).toMatch(
      /leaves the template Product update.*schedule .*loses/,
    );
    press("Cancel");
    // Without schedules there is nobody to warn about.
    server.queries.getTemplate = template;
    update();
    server.mutate.mockClear();
    press("Take it off: layout.html");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenLastCalledWith("moveFile", off),
    );
    server.queries.getFile = { ...layout, template: null };
    update();
    press("Put it on a template");
    fireEvent.click(screen.getByRole("button", { name: /^Product update/ }));
    await waitFor(() =>
      expect(server.mutate).toHaveBeenLastCalledWith("moveFile", {
        fileId: "f2",
        templateId: "tp1",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("a single task starts out with what the template says", async () => {
    server.mutate.mockResolvedValue({ id: "t2", number: 8 });
    show("/backoffice/tasks/new");
    press("Start from a template");
    fireEvent.click(screen.getByRole("button", { name: /^Product update/ }));
    expect(window.location.search).toBe("?template=tp1");
    fireEvent.change(screen.getByLabelText("Starts"), {
      target: { value: "now" },
    });
    expect(screen.queryByLabelText("Follow this template")).toBeNull();
    press("Create task");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("createTask", {
        templateId: "tp1",
        title: "Product update",
        description: "Write **one** email.",
        labels: ["marketing"],
        assigneeId: null,
        status: "open",
      }),
    );
  });

  test("a task says what it started from, and can become a template", async () => {
    server.mutate.mockResolvedValue("tp2");
    server.queries.getTask = {
      ...task,
      template: { id: null, title: "Old layout" },
      startingFiles: [
        { fileId: "f2", name: "layout.html", version: layout.version },
      ],
    };
    server.queries.listFiles = [letter];
    show("/backoffice/tasks/7");
    screen.getByText("Files to start from");
    // It was deleted since, so there is no page to go to.
    expect(screen.queryByRole("link", { name: "Old layout" })).toBeNull();
    screen.getByText("Old layout");
    press("Save as a template");
    type("What it needs, one on each line", "Release notes\n");
    const dialog = screen.getByRole("dialog");
    const save = [...dialog.querySelectorAll("button")].find(
      (button) => button.type === "submit",
    )!;
    server.mutate.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(save);
    await screen.findByRole("alert");
    const args = {
      taskId: "t1",
      title: "Order badges",
      summary: "",
      needs: ["Release notes"],
    };
    expect(server.mutate).toHaveBeenLastCalledWith("createTemplate", {
      ...args,
      versionIds: undefined,
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /letter\.html/ }));
    fireEvent.click(save);
    await waitFor(() =>
      expect(window.location.pathname).toBe("/backoffice/templates/tp2"),
    );
    expect(server.mutate).toHaveBeenLastCalledWith("createTemplate", {
      ...args,
      versionIds: ["v3", "v2"],
    });
  });

  test("an edit saves only what changed, and deleting says what it does", async () => {
    server.queries.getTemplate = {
      ...template,
      schedules: [
        {
          ...schedule,
          title: "Product update",
          template: { id: "tp1", title: "Product update" },
        },
      ],
    };
    show("/backoffice/templates/tp1");
    press("Edit template");
    screen.getByText("Nothing has changed yet.");
    type("Day of the month", "4");
    screen.getByText(/^It counts for what is made/);
    type("Title", "Product news");
    screen.getByText("The schedule that follows this template changes too.");
    press("Save");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("updateTemplate", {
        templateId: "tp1",
        title: "Product news",
        schedule: { unit: "month", interval: 1, day: 4, time: "09:00" },
      }),
    );
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe("Edit"),
    );
    press("Delete template");
    expect(screen.getByRole("dialog").textContent).toMatch(/schedule/);
    press("Delete");
    await waitFor(() =>
      expect(window.location.pathname).toBe("/backoffice/templates"),
    );
    expect(server.mutate).toHaveBeenCalledWith("deleteTemplate", {
      templateId: "tp1",
    });
  });

  test("a schedule that follows one has no words to edit, until it stops", async () => {
    server.queries.getSchedule = {
      ...schedule,
      template: { id: "tp1", title: "Product update" },
    };
    const { update } = show("/backoffice/schedules/sch1");
    press("Edit schedule");
    expect(screen.queryByLabelText("Title")).toBeNull();
    screen.getByLabelText("Time");
    press("Cancel");
    press("Stop following the template");
    press("Stop following");
    await waitFor(() =>
      expect(server.mutate).toHaveBeenCalledWith("updateSchedule", {
        scheduleId: "sch1",
        templateId: null,
      }),
    );
    server.queries.getSchedule = schedule;
    update();
    press("Edit schedule");
    screen.getByLabelText("Title");
  });
});

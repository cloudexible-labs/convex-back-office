// @vitest-environment happy-dom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { anyApi, getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  STATUSES,
  type BoardColumn,
  type Me,
  type StaffMember,
  type Task,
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
  description: "Twelve of them.",
  createdBy: person,
};
const board: BoardColumn[] = STATUSES.map((status) => ({
  status,
  hasMore: false,
  tasks: status === "open" ? [task] : [],
}));
const active: Me = { status: "active", staff: olivia };

function show(
  path: string,
  me: Me | undefined = active,
  basePath = "/backoffice",
) {
  server.queries.me = me;
  window.history.replaceState(null, "", path);
  const element = () => (
    <BackOffice
      api={anyApi.backOffice as unknown as BackOfficeApi}
      basePath={basePath}
      signIn={<a href="/login">Sign in here</a>}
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
    listStaff: [olivia],
    listTimeline: [],
  };
  server.mutate.mockReset().mockResolvedValue(null);
  server.auth = null;
  server.isConnected = true;
});
afterEach(cleanup);

test("people outside see where they stand, and never the board", () => {
  const cases: [Me, string][] = [
    [{ status: "signed_out" }, "Sign in to continue"],
    [
      { status: "not_staff", email: "sam@example.com", emailVerified: true },
      "You’re not on the staff list",
    ],
    [
      { status: "not_staff", email: "uma@example.com", emailVerified: false },
      "Verify your email address first",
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
    cleanup();
  }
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
        comment: { id: "c", body: "**Done**", editedAt: null, mine: false },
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

test("only owners can manage staff", () => {
  show("/backoffice/staff");
  screen.getByRole("button", { name: "Remove Olivia" });
  cleanup();
  show("/backoffice/staff", {
    status: "active",
    staff: { ...olivia, role: "member" },
  });
  screen.getByText("olivia@example.com");
  expect(screen.queryByRole("button")).toBeNull();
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
  await waitFor(() => expect(document.title).toBe("Board · Back Office"));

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

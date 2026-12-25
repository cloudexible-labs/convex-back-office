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
}));

vi.mock("convex/react", () => {
  const nameOf = (ref: any) => getFunctionName(ref).split(":")[1];
  return {
    useConvex: () => ({ prewarmQuery: () => {} }),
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

function show(path: string, me: Me | undefined = active) {
  server.queries.me = me;
  window.history.replaceState(null, "", path);
  return render(
    <BackOffice
      api={anyApi.backOffice as unknown as BackOfficeApi}
      basePath="/backoffice"
      signIn={<a href="/login">Sign in here</a>}
    />,
  );
}

beforeEach(() => {
  server.queries = {
    getBoard: board,
    getTask: task,
    listStaff: [olivia],
    listTimeline: [],
  };
  server.mutate.mockReset().mockResolvedValue(null);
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
    entry("1", {}),
  ] satisfies TimelineEntry[];
  const { container } = show("/backoffice/tasks/7");
  const items = [...container.querySelectorAll(".bo-timeline > li")].map(
    (item) => item.textContent,
  );
  expect(items[0]).toContain("created this task");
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

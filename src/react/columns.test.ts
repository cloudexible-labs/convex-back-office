import { expect, test } from "vitest";
import type { BoardColumn, Person, Status, TaskCard } from "../shared.js";
import {
  dropTarget,
  labelsOn,
  matches,
  moveCard,
  placeInOpen,
  readFilters,
} from "./columns.js";
import { changeSearch } from "./routes.js";

const max: Person = { id: "max", name: "Max", image: null, removed: false };

function card(id: string, fields: Partial<TaskCard> = {}): TaskCard {
  return {
    id,
    number: 1,
    title: id,
    status: "open",
    labels: [],
    assignee: null,
    startAt: 0,
    scheduleId: null,
    createdAt: 0,
    archivedAt: null,
    awaitsApproval: false,
    ...fields,
  };
}

function column(status: Status, ids: string[]): BoardColumn {
  return {
    status,
    hasMore: false,
    tasks: ids.map((id) => card(id, { status })),
  };
}

const board = [column("open", ["a", "b", "c"]), column("done", ["d"])];
const ids = (columns: BoardColumn[]) =>
  columns.map((each) => each.tasks.map((task) => task.id).join(""));

test("moving a card shows where it will end up", () => {
  const top = moveCard(board, { taskId: "b", status: "done" });
  expect(ids(top)).toEqual(["ac", "bd"]);
  expect(top[1].tasks[0].status).toBe("done");
  const done = [column("open", ["d"]), column("done", ["a", "b", "c"])];
  const below = { taskId: "a", status: "done" as const, afterTaskId: "b" };
  expect(ids(moveCard(done, below))).toEqual(["d", "bac"]);
  const unloaded = { taskId: "d", status: "done" as const, afterTaskId: "z" };
  expect(ids(moveCard(done, unloaded))).toEqual(["", "abcd"]);
  // A card further down than the board loads is left to the server.
  expect(moveCard(board, { taskId: "z", status: "done" })).toBe(board);
  expect(ids(board)).toEqual(["abc", "d"]);
});

test("a card that goes to Open is placed by its start time", () => {
  const open = [
    card("a", { startAt: 10 }),
    card("b", { startAt: 20, createdAt: 1 }),
    card("c", { startAt: 30 }),
  ];
  const places: [number, string][] = [
    [5, "dabc"],
    [20, "abdc"],
    [40, "abcd"],
  ];
  for (const [startAt, expected] of places) {
    const moved = card("d", { status: "done", startAt, createdAt: 2 });
    const columns: BoardColumn[] = [
      { status: "open", hasMore: false, tasks: open },
      { status: "done", hasMore: false, tasks: [moved] },
    ];
    const move = { taskId: "d", status: "open" as const, afterTaskId: null };
    expect(ids(moveCard(columns, move))).toEqual([expected, ""]);
  }
  // One that is in Open already lands where it is, so nothing happens.
  expect(dropTarget(open, placeInOpen(open, open[1]), "b")).toBeUndefined();
});

test("dropping a card says which one it goes below", () => {
  const { tasks } = board[0];
  expect(dropTarget(tasks, 0, "c")).toBeNull();
  expect(dropTarget(tasks, 1, "c")).toBe("a");
  expect(dropTarget(tasks, 3, "a")).toBe("c");
  expect(dropTarget(tasks, 3, "d")).toBe("c");
  expect(dropTarget([], 0, "d")).toBeNull();
  // On either side of itself, it stays where it is.
  expect(dropTarget(tasks, 1, "b")).toBeUndefined();
  expect(dropTarget(tasks, 2, "b")).toBeUndefined();
});

test("filters go in the address without touching the app's own", () => {
  const filters = { assignee: "me", label: "a & b" };
  const search = changeSearch("?tab=1", filters);
  expect(search).toBe("?tab=1&assignee=me&label=a+%26+b");
  expect(readFilters(search)).toEqual(filters);
  expect(changeSearch(search, { assignee: null, label: null })).toBe("?tab=1");
});

test("filters by assignee and label", () => {
  const task = card("a", { assignee: max, labels: ["Bug"] });
  const shows = (assignee: string | null, label: string | null, me = "max") =>
    matches(task, { assignee, label }, me);
  expect(shows(null, null)).toBe(true);
  expect(shows("me", "bug")).toBe(true);
  expect(shows("me", null, "olivia")).toBe(false);
  expect(shows("max", null, "olivia")).toBe(true);
  expect(shows("none", null)).toBe(false);
  expect(shows(null, "docs")).toBe(false);
  expect(matches(card("b"), { assignee: "none", label: null }, "max")).toBe(
    true,
  );
});

test("lists each label once, however it was typed", () => {
  const tasks = [
    card("a", { labels: ["support", "Bug"] }),
    card("b", { labels: ["bug"] }),
  ];
  expect(labelsOn([{ status: "open", hasMore: false, tasks }])).toEqual([
    "Bug",
    "support",
  ]);
});

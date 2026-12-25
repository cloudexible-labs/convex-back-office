import { expect, test } from "vitest";
import type { BoardColumn, Person, Status, TaskCard } from "../shared.js";
import {
  dropTarget,
  labelsOn,
  matches,
  moveCard,
  readFilters,
  writeFilters,
} from "./columns.js";

const max: Person = { id: "max", name: "Max", image: null, removed: false };

function card(id: string, fields: Partial<TaskCard> = {}): TaskCard {
  return {
    id,
    number: 1,
    title: id,
    status: "open",
    labels: [],
    assignee: null,
    createdAt: 0,
    archivedAt: null,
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
  const below = { taskId: "a", status: "open" as const, afterTaskId: "b" };
  expect(ids(moveCard(board, below))).toEqual(["bac", "d"]);
  const unloaded = { taskId: "d", status: "open" as const, afterTaskId: "z" };
  expect(ids(moveCard(board, unloaded))).toEqual(["abcd", ""]);
  // A card further down than the board loads is left to the server.
  expect(moveCard(board, { taskId: "z", status: "done" })).toBe(board);
  expect(ids(board)).toEqual(["abc", "d"]);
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
  const search = writeFilters("?tab=1", filters);
  expect(search).toBe("?tab=1&assignee=me&label=a+%26+b");
  expect(readFilters(search)).toEqual(filters);
  expect(writeFilters(search, { assignee: null, label: null })).toBe("?tab=1");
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

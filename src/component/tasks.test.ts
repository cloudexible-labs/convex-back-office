import { describe, expect, test, vi } from "vitest";
import { LIMITS, type Status } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  expectError,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const olivia = { actor: actor("olivia") };
const firstPage = { numItems: 100, cursor: null };
const HOUR = 3_600_000;

async function addTask(t: TestBackend, title: string, status?: Status) {
  return await t.mutation(api.tasks.create, { ...olivia, title, status });
}

async function titles(t: TestBackend, status: Status = "open") {
  const board = await t.query(api.tasks.board, { userId: "olivia" });
  return board
    .find((column) => column.status === status)!
    .tasks.map((task) => task.title);
}

async function changes(t: TestBackend, taskId: string) {
  const { page } = await t.query(api.timeline.list, {
    userId: "olivia",
    taskId,
    paginationOpts: firstPage,
  });
  return page.map((entry) => entry.change).reverse();
}

describe("creating", () => {
  test("gives tasks made at the same time their own numbers", async () => {
    const { t } = await withStaff();
    const made = await Promise.all(
      Array.from({ length: 20 }, (_, i) => addTask(t, `Task ${i}`)),
    );
    expect(made.map((task) => task.number).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
  });

  test("saves every field", async () => {
    const { t, ids } = await withStaff("max");
    const { number } = await t.mutation(api.tasks.create, {
      ...olivia,
      title: "  Write\n the guide ",
      description: "# Guide",
      status: "needs_you",
      labels: [" docs ", "Docs", "", "help  desk"],
      assigneeId: ids.max,
    });
    expect(
      await t.query(api.tasks.get, { userId: "max", number }),
    ).toMatchObject({
      title: "Write the guide",
      description: "# Guide",
      status: "needs_you",
      labels: ["docs", "help desk"],
      assignee: { id: ids.max, name: "Max", removed: false },
      createdBy: { name: "Olivia" },
      archivedAt: null,
    });
    expect(
      await t.query(api.tasks.get, { userId: "max", number: 99 }),
    ).toBeNull();
  });

  test("explains what is wrong with the input", async () => {
    const { t, ids } = await withStaff("max");
    await t.mutation(api.staff.remove, { ...olivia, staffId: ids.max });
    const invalid = [
      { title: "   " },
      { title: "x".repeat(LIMITS.title + 1) },
      { title: "x", description: "x".repeat(LIMITS.text + 1) },
      { title: "x", labels: ["x".repeat(LIMITS.label + 1)] },
      {
        title: "x",
        labels: Array.from(
          { length: LIMITS.labelsPerTask + 1 },
          (_, i) => `${i}`,
        ),
      },
      { title: "x", assigneeId: "nonsense" },
      { title: "x", assigneeId: ids.max },
      { title: "x", startAt: NaN },
      { title: "x", startAt: -1 },
      { title: "x", startAt: 1e15 },
    ];
    for (const fields of invalid) {
      await expectError(
        t.mutation(api.tasks.create, { ...olivia, ...fields }),
        "invalid",
      );
    }
    // None of those used up a number.
    expect((await addTask(t, "First")).number).toBe(1);
  });
});

describe("the board", () => {
  test("has the four columns, Open in start order, others newest first", async () => {
    const { t } = await withStaff();
    for (const title of ["A", "B", "C"]) await addTask(t, title);
    for (const title of ["D", "E"]) await addTask(t, title, "needs_you");
    const board = await t.query(api.tasks.board, { userId: "olivia" });
    expect(board.map((column) => column.status)).toEqual([
      "open",
      "in_progress",
      "needs_you",
      "done",
    ]);
    expect(await titles(t)).toEqual(["A", "B", "C"]);
    expect(await titles(t, "needs_you")).toEqual(["E", "D"]);
  });

  test("keeps Open in start order, whatever happens to a task", async () => {
    const { t } = await withStaff();
    const now = Date.now();
    const add = async (title: string, startAt?: number) =>
      (await t.mutation(api.tasks.create, { ...olivia, title, startAt })).id;
    const later = await add("Later", now + 2 * HOUR);
    await add("Soon", now + HOUR);
    await add("Now");
    const early = await add("Early", now - HOUR);
    expect(await titles(t)).toEqual(["Early", "Now", "Soon", "Later"]);

    const change = { ...olivia, taskId: later, startAt: now - 2 * HOUR };
    await t.mutation(api.tasks.update, change);
    expect((await titles(t))[0]).toBe("Later");
    expect(await changes(t, later)).toEqual([
      { type: "created" },
      { type: "rescheduled", from: now + 2 * HOUR, to: now - 2 * HOUR },
    ]);

    // There and back, it has the place its start time gives it.
    const move = (status: Status, afterTaskId?: string | null) =>
      t.mutation(api.tasks.move, {
        ...olivia,
        taskId: early,
        status,
        afterTaskId,
      });
    await move("done");
    await move("open", null);
    expect(await titles(t)).toEqual(["Later", "Early", "Now", "Soon"]);
    await expectError(move("open", later), "invalid");

    const { page } = await t.query(api.tasks.column, {
      userId: "olivia",
      status: "open",
      paginationOpts: { numItems: 3, cursor: null },
    });
    expect(page.map((task) => task.title)).toEqual(["Later", "Early", "Now"]);
  });

  test("places a task where it was dropped", async () => {
    const { t } = await withStaff();
    const ids: Record<string, string> = {};
    for (const title of ["D", "C", "B", "A"]) {
      ids[title] = (await addTask(t, title, "needs_you")).id;
    }
    const move = (title: string, after: string | null, status?: Status) =>
      t.mutation(api.tasks.move, {
        ...olivia,
        taskId: ids[title],
        status: status ?? "needs_you",
        afterTaskId: after && ids[after],
      });

    await move("A", "C");
    expect(await titles(t, "needs_you")).toEqual(["B", "C", "A", "D"]);
    await move("B", "D");
    expect(await titles(t, "needs_you")).toEqual(["C", "A", "D", "B"]);
    await move("B", null);
    expect(await titles(t, "needs_you")).toEqual(["B", "C", "A", "D"]);
    // Dropped where it already was.
    await move("C", "B");
    expect(await titles(t, "needs_you")).toEqual(["B", "C", "A", "D"]);

    await move("A", null, "in_progress");
    await move("D", "A", "in_progress");
    await move("B", "A", "in_progress");
    expect(await titles(t, "needs_you")).toEqual(["C"]);
    expect(await titles(t, "in_progress")).toEqual(["A", "B", "D"]);

    // C was moved to another column in the meantime.
    await move("C", null, "done");
    await expectError(move("A", "C"), "conflict");
    await expectError(move("A", "A"), "invalid");
  });

  test("keeps every place unique when tasks move at the same time", async () => {
    const { t } = await withStaff();
    const target = await addTask(t, "Target", "done");
    const made = [];
    for (let i = 0; i < 10; i++) made.push(await addTask(t, `Task ${i}`));
    await Promise.all(
      made.map((task) =>
        t.mutation(api.tasks.move, {
          ...olivia,
          taskId: task.id,
          status: "done",
          afterTaskId: target.id,
        }),
      ),
    );
    const ranks = await t.run(async (ctx) =>
      (await ctx.db.query("tasks").take(50)).map((task) => task.rank),
    );
    expect(new Set(ranks).size).toBe(11);
    expect((await titles(t, "done"))[0]).toBe("Target");
  });

  test("shows a limited number of finished tasks, and the rest by page", async () => {
    const { t } = await withStaff();
    const total = LIMITS.boardDone + 25;
    for (let i = 0; i < total; i++) await addTask(t, `Task ${i}`, "done");
    const board = await t.query(api.tasks.board, { userId: "olivia" });
    expect(board[3].tasks).toHaveLength(LIMITS.boardDone);
    expect(board[3].hasMore).toBe(true);
    expect(board[0].hasMore).toBe(false);

    const page = await t.query(api.tasks.column, {
      userId: "olivia",
      status: "done",
      paginationOpts: { numItems: 10_000, cursor: null },
    });
    expect(page.page).toHaveLength(LIMITS.page);
    const rest = await t.query(api.tasks.column, {
      userId: "olivia",
      status: "done",
      paginationOpts: { numItems: 50, cursor: page.continueCursor },
    });
    expect(rest.page.at(-1)?.title).toBe("Task 0");
    expect(rest.isDone).toBe(true);
  });
});

describe("the timeline", () => {
  test("records who changed what, and how", async () => {
    const { t, ids } = await withStaff("max");
    const { id: taskId } = await addTask(t, "Old title");
    const update = (fields: object) =>
      t.mutation(api.tasks.update, {
        actor: actor("max", "mcp"),
        taskId,
        ...fields,
      });
    await update({ title: "New title" });
    await update({ description: "Details" });
    await update({ addLabels: ["a", "b"] });
    await update({ addLabels: ["c"], removeLabels: ["A"] });
    await update({ assigneeId: ids.max });
    await update({ assigneeId: null });
    await t.mutation(api.tasks.move, { ...olivia, taskId, status: "done" });

    const max = expect.objectContaining({ id: ids.max, name: "Max" });
    expect(await changes(t, taskId)).toEqual([
      { type: "created" },
      { type: "renamed", from: "Old title", to: "New title" },
      { type: "described" },
      { type: "labeled", added: ["a", "b"], removed: [] },
      { type: "labeled", added: ["c"], removed: ["a"] },
      { type: "assigned", from: null, to: max },
      { type: "assigned", from: max, to: null },
      { type: "moved", from: "open", to: "done" },
    ]);
    const { page } = await t.query(api.timeline.list, {
      userId: "max",
      taskId,
      paginationOpts: firstPage,
    });
    expect(page.map((entry) => [entry.by.name, entry.via]).slice(0, 2)).toEqual(
      [
        ["Olivia", "app"],
        ["Max", "mcp"],
      ],
    );
  });

  test("has nothing to say when nothing changed", async () => {
    const { t, ids } = await withStaff();
    const { id: taskId } = await t.mutation(api.tasks.create, {
      ...olivia,
      title: "Same",
      labels: ["a"],
      assigneeId: ids.olivia,
      startAt: 5,
    });
    await t.mutation(api.tasks.update, {
      ...olivia,
      taskId,
      startAt: 5,
      title: " Same ",
      description: "",
      addLabels: ["A"],
      removeLabels: ["b"],
      assigneeId: ids.olivia,
    });
    await t.mutation(api.tasks.move, { ...olivia, taskId, status: "open" });
    expect(await changes(t, taskId)).toEqual([{ type: "created" }]);
  });

  test("can clear a description, and leaves other fields alone", async () => {
    const { t } = await withStaff();
    const { id: taskId, number } = await t.mutation(api.tasks.create, {
      ...olivia,
      title: "Task",
      description: "Text",
      labels: ["a"],
    });
    await t.mutation(api.tasks.update, { ...olivia, taskId, description: "" });
    expect(
      await t.query(api.tasks.get, { userId: "olivia", number }),
    ).toMatchObject({ title: "Task", description: "", labels: ["a"] });
  });
});

describe("labels", () => {
  test("added by two people at once are all kept", async () => {
    const { t } = await withStaff("max");
    const { id: taskId, number } = await addTask(t, "Task");
    await Promise.all(
      ["olivia", "max"].map((name) =>
        t.mutation(api.tasks.update, {
          actor: actor(name),
          taskId,
          addLabels: [`from ${name}`],
        }),
      ),
    );
    const task = await t.query(api.tasks.get, { userId: "max", number });
    expect(task?.labels.sort()).toEqual(["from max", "from olivia"]);
  });

  test("count towards the limit together with the ones there are", async () => {
    const { t } = await withStaff();
    const { id: taskId } = await addTask(t, "Task");
    const add = (addLabels: string[], removeLabels?: string[]) =>
      t.mutation(api.tasks.update, {
        ...olivia,
        taskId,
        addLabels,
        removeLabels,
      });
    await add(Array.from({ length: LIMITS.labelsPerTask }, (_, i) => `${i}`));
    await expectError(add(["one more"]), "invalid");
    await add(["one more"], ["0"]);
  });
});

describe("the archive", () => {
  test("takes finished tasks off the board and puts them back", async () => {
    vi.useFakeTimers();
    try {
      const { t } = await withStaff();
      const first = await addTask(t, "First", "done");
      const second = await addTask(t, "Second", "done");
      for (const task of [second, first]) {
        vi.advanceTimersByTime(1000);
        await t.mutation(api.tasks.archive, { ...olivia, taskId: task.id });
      }
      expect(await titles(t, "done")).toEqual([]);
      const page = await t.query(api.tasks.archived, {
        userId: "olivia",
        paginationOpts: { numItems: 1, cursor: null },
      });
      expect(page.page.map((task) => task.title)).toEqual(["First"]);
      expect(page.isDone).toBe(false);

      // Archiving twice does nothing, and an archived task can't be moved.
      await t.mutation(api.tasks.archive, { ...olivia, taskId: first.id });
      await expectError(
        t.mutation(api.tasks.move, {
          ...olivia,
          taskId: first.id,
          status: "open",
        }),
        "conflict",
      );

      await addTask(t, "Third", "done");
      await t.mutation(api.tasks.restore, { ...olivia, taskId: second.id });
      await t.mutation(api.tasks.restore, { ...olivia, taskId: second.id });
      expect(await titles(t, "done")).toEqual(["Second", "Third"]);
      expect(await changes(t, second.id)).toEqual([
        { type: "created" },
        { type: "archived" },
        { type: "restored" },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("is only for finished tasks", async () => {
    const { t } = await withStaff();
    const { id: taskId } = await addTask(t, "Busy", "in_progress");
    await expectError(
      t.mutation(api.tasks.archive, { ...olivia, taskId }),
      "conflict",
    );
  });
});

test("search finds titles and numbers, archived tasks too", async () => {
  const { t } = await withStaff();
  await addTask(t, "Send the invoice");
  const old = await addTask(t, "Invoice template", "done");
  await addTask(t, "Buy a chair");
  await t.mutation(api.tasks.archive, { ...olivia, taskId: old.id });
  const search = async (text: string) =>
    (await t.query(api.tasks.search, { userId: "olivia", text })).map(
      (task) => task.number,
    );
  expect((await search("invoice")).sort()).toEqual([1, 2]);
  expect(await search("#3")).toEqual([3]);
  expect(await search(" 2 ")).toEqual([2]);
  expect(await search("  ")).toEqual([]);
});

test("ids that aren't a task's give a clean error", async () => {
  const { t, ids } = await withStaff();
  for (const taskId of ["nonsense", "", ids.olivia]) {
    await expectError(
      t.query(api.timeline.list, {
        userId: "olivia",
        taskId,
        paginationOpts: firstPage,
      }),
      "not_found",
    );
    await expectError(
      t.mutation(api.tasks.move, { ...olivia, taskId, status: "done" }),
      "not_found",
    );
  }
});

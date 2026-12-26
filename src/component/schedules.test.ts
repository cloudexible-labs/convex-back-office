import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LIMITS, type Rule, type Status } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  expectError,
  user,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const olivia = { actor: actor("olivia") };
const max = { actor: actor("max") };

/** Every Monday at 9:00 UTC, from 4 January 2027. */
const mondays: Rule = {
  unit: "week",
  interval: 1,
  weekdays: ["mon"],
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null,
};

// The Friday before that.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2027-01-01T12:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

async function withSchedule(fields: { rule?: Rule; assigneeId?: string } = {}) {
  const { t, ids } = await withStaff("max");
  const scheduleId = await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Send the report",
    description: "To everyone",
    labels: ["reports"],
    rule: mondays,
    ...fields,
  });
  const schedule = async () =>
    (await t.query(api.schedules.get, { userId: "max", scheduleId }))!;
  return {
    t,
    ids,
    scheduleId,
    schedule,
    /** The schedule's unfinished task. */
    task: async () => (await schedule()).task!,
    change: (fields: object, by: object = max) =>
      t.mutation(api.schedules.update, {
        ...max,
        ...by,
        scheduleId,
        ...fields,
      }),
    move: (taskId: string, status: Status) =>
      t.mutation(api.tasks.move, { ...max, taskId, status }),
  };
}

/** Every task there is, by number, as "status date". */
async function allTasks(t: TestBackend) {
  const tasks = await t.run(
    async (ctx) => await ctx.db.query("tasks").withIndex("by_number").take(50),
  );
  return tasks.map(
    ({ status, startAt }) =>
      `${status} ${new Date(startAt).toISOString().slice(0, 10)}`,
  );
}

async function timeline(t: TestBackend, taskId: string) {
  const { page } = await t.query(api.timeline.list, {
    userId: "max",
    taskId,
    paginationOpts: { numItems: 50, cursor: null },
  });
  return page.reverse();
}

const startOf = (task: { startAt: number }) =>
  new Date(task.startAt).toISOString().slice(0, 16);

describe("creating a schedule", () => {
  test("adds its first task, by the person who made the schedule", async () => {
    const { t, ids, scheduleId, schedule, task } = await withSchedule();
    expect(await schedule()).toEqual({
      id: scheduleId,
      title: "Send the report",
      description: "To everyone",
      status: "active",
      labels: ["reports"],
      assignee: null,
      rule: mondays,
      task: expect.objectContaining({ scheduleId, status: "open" }),
      createdBy: expect.objectContaining({ id: ids.olivia }),
      createdAt: expect.any(Number),
      isTaskUntouched: true,
      template: null,
      startingFiles: [],
      taskDate: "2027-01-04",
      takenDates: ["2027-01-04"],
    });
    const { id, number } = await task();
    expect(
      await t.query(api.tasks.get, { userId: "max", number }),
    ).toMatchObject({
      title: "Send the report",
      description: "To everyone",
      labels: ["reports"],
      startAt: Date.parse("2027-01-04T09:00Z"),
      createdBy: { id: ids.olivia },
    });
    expect(await timeline(t, id)).toMatchObject([
      {
        by: { id: ids.olivia },
        via: "app",
        fromSchedule: true,
        change: { type: "created" },
      },
    ]);
  });

  test("starts from now when its start date has passed", async () => {
    const { task } = await withSchedule({
      rule: { ...mondays, interval: 2, startDate: "2026-12-21" },
    });
    // 21 December, 4 January.
    expect(startOf(await task())).toBe("2027-01-04T09:00");
  });

  test("explains what is wrong with the input", async () => {
    const { t, ids } = await withSchedule();
    const create = (fields: object) =>
      t.mutation(api.schedules.create, {
        ...olivia,
        title: "x",
        rule: mondays,
        ...fields,
      });
    for (const fields of [
      { title: " " },
      { description: "x".repeat(LIMITS.text + 1) },
      { labels: ["x".repeat(LIMITS.label + 1)] },
      { assigneeId: "nonsense" },
      { rule: { ...mondays, interval: 0 } },
      { rule: { ...mondays, weekdays: [] } },
      { rule: { ...mondays, time: "9am" } },
      { rule: { ...mondays, startDate: "2027-02-30" } },
    ]) {
      await expectError(create(fields), "invalid");
    }
    // Everything it could have made is in the past.
    const over = { startDate: "2026-12-01", endDate: "2026-12-31" };
    expect(
      await expectError(create({ rule: { ...mondays, ...over } }), "invalid"),
    ).toBe("Nothing is left before the end date. Choose a later one.");
    expect(await allTasks(t)).toHaveLength(1);

    await create({
      title: "Tidy",
      assigneeId: ids.max,
      rule: { ...mondays, weekdays: ["sun", "tue", "sun"] },
    });
    const list = await t.query(api.schedules.list, { userId: "max" });
    expect(list[1]).toMatchObject({
      title: "Tidy",
      assignee: { id: ids.max },
      rule: { weekdays: ["tue", "sun"] },
    });
  });

  test("stops at the limit", async () => {
    const { t, scheduleId } = await withSchedule();
    const create = () =>
      t.mutation(api.schedules.create, {
        ...olivia,
        title: "x",
        rule: mondays,
      });
    for (let n = 1; n < LIMITS.schedules; n++) await create();
    await expectError(create(), "conflict");
    // Paused ones count too, as they can be resumed at any time.
    await t.mutation(api.schedules.pause, { ...olivia, scheduleId });
    await expectError(create(), "conflict");
    await t.mutation(api.schedules.end, { ...olivia, scheduleId });
    await create();
    expect(await t.query(api.schedules.list, { userId: "max" })).toHaveLength(
      LIMITS.schedules,
    );
  });
});

describe("repeating a task that is there already", () => {
  async function withTask(startAt: string) {
    const { t } = await withStaff("max");
    const { id: taskId } = await t.mutation(api.tasks.create, {
      ...olivia,
      title: "Pay the rent",
      startAt: Date.parse(startAt),
    });
    const repeat = (rule: Rule = mondays) =>
      t.mutation(api.schedules.create, {
        ...max,
        title: "Rent",
        rule,
        taskId,
      });
    return { t, taskId, repeat };
  }

  test("makes it the first one, and leaves it as it is", async () => {
    const { t, taskId, repeat } = await withTask("2026-12-28T09:00Z");
    const scheduleId = await repeat();
    const schedule = async () =>
      (await t.query(api.schedules.get, { userId: "max", scheduleId }))!;
    expect(await schedule()).toMatchObject({
      task: { id: taskId, title: "Pay the rent", scheduleId },
      isTaskUntouched: false,
    });
    await t.mutation(api.schedules.update, {
      ...max,
      scheduleId,
      title: "Office rent",
    });
    expect((await schedule()).task?.title).toBe("Pay the rent");

    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    expect(await schedule()).toMatchObject({
      task: { title: "Office rent" },
      isTaskUntouched: true,
      takenDates: ["2027-01-04", "2026-12-28"],
    });
    expect(await allTasks(t)).toEqual(["done 2026-12-28", "open 2027-01-04"]);
  });

  test("skips nothing when it is finished months early", async () => {
    const { t, taskId, repeat } = await withTask("2027-06-01T09:00Z");
    await repeat();
    await t.mutation(api.tasks.update, {
      ...max,
      taskId,
      startAt: Date.now(),
    });
    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    expect(await allTasks(t)).toEqual(["done 2027-01-01", "open 2027-01-04"]);
  });

  test("needs something to come after it", async () => {
    const { t, repeat } = await withTask("2027-01-04T09:00Z");
    const until = (endDate: string) => repeat({ ...mondays, endDate });
    expect(await expectError(until("2027-01-10"), "invalid")).toBe(
      "Nothing is left before the end date. Choose a later one.",
    );
    expect(await t.query(api.schedules.list, { userId: "max" })).toEqual([]);
    await until("2027-01-11");
  });

  test("works again once its schedule has ended", async () => {
    const { t, taskId, repeat } = await withTask("2027-01-04T09:00Z");
    const first = await repeat();
    await t.mutation(api.schedules.pause, { ...max, scheduleId: first });
    await expectError(repeat(), "conflict");
    await t.mutation(api.schedules.end, { ...max, scheduleId: first });
    const second = await repeat();
    const get = (scheduleId: string) =>
      t.query(api.schedules.get, { userId: "max", scheduleId });
    expect(await get(first)).toMatchObject({ status: "ended", task: null });
    expect(await get(second)).toMatchObject({ task: { id: taskId } });
    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);
  });

  test("works once, and only while it is unfinished", async () => {
    const { t, taskId, repeat } = await withTask("2027-01-04T09:00Z");
    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    await expectError(repeat(), "conflict");
    await t.mutation(api.tasks.move, { ...max, taskId, status: "open" });
    await repeat();
    await expectError(repeat(), "conflict");
    expect(await t.query(api.schedules.list, { userId: "max" })).toHaveLength(
      1,
    );
  });
});

test("a schedule's tasks are listed newest first, archived ones too", async () => {
  const { t, scheduleId, task, move } = await withSchedule();
  await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Another",
    rule: mondays,
  });
  const first = await task();
  await move(first.id, "done");
  await t.mutation(api.tasks.archive, { ...max, taskId: first.id });
  const { page } = await t.query(api.schedules.tasks, {
    userId: "max",
    scheduleId,
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(page.map(({ id }) => id)).toEqual([(await task()).id, first.id]);
});

describe("finishing a task", () => {
  test("adds the next one", async () => {
    const { t, task, move, ids } = await withSchedule();
    const first = await task();
    vi.setSystemTime("2027-01-04T10:00Z");
    await move(first.id, "in_progress");
    expect(await allTasks(t)).toHaveLength(1);
    await move(first.id, "done");
    const second = await task();
    expect(startOf(second)).toBe("2027-01-11T09:00");
    // By the schedule's person, although Max finished the one before it.
    expect(await timeline(t, second.id)).toMatchObject([
      { by: { id: ids.olivia }, fromSchedule: true },
    ]);
    // Archiving and restoring the finished one changes nothing.
    await t.mutation(api.tasks.archive, { ...max, taskId: first.id });
    await t.mutation(api.tasks.restore, { ...max, taskId: first.id });
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);
  });

  test("early doesn't bring the same one back", async () => {
    const { t, task, move } = await withSchedule();
    await move((await task()).id, "done");
    expect(startOf(await task())).toBe("2027-01-11T09:00");
    await move((await task()).id, "done");
    expect(startOf(await task())).toBe("2027-01-18T09:00");
    expect(await allTasks(t)).toHaveLength(3);
  });

  test("late goes on with the first one that is still to come", async () => {
    const { t, task, move } = await withSchedule();
    vi.setSystemTime("2027-02-03T10:00Z");
    expect(startOf(await task())).toBe("2027-01-04T09:00");
    expect(await allTasks(t)).toHaveLength(1);
    await move((await task()).id, "done");
    expect(startOf(await task())).toBe("2027-02-08T09:00");
    expect(await allTasks(t)).toHaveLength(2);
  });

  test("after someone gave it another start time doesn't repeat it", async () => {
    const { t, task, move, schedule } = await withSchedule();
    const { id: taskId } = await task();
    await t.mutation(api.tasks.update, {
      ...max,
      taskId,
      startAt: Date.parse("2027-01-02T09:00Z"),
    });
    expect((await schedule()).taskDate).toBe("2027-01-04");
    vi.setSystemTime("2027-01-02T10:00Z");
    await move(taskId, "done");
    expect(startOf(await task())).toBe("2027-01-11T09:00");
  });

  test("by two people at once adds one", async () => {
    const { t, task } = await withSchedule();
    const { id: taskId } = await task();
    await Promise.all(
      [olivia, max, olivia, max].map((by) =>
        t.mutation(api.tasks.move, { ...by, taskId, status: "done" }),
      ),
    );
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);
  });

  test("ends the schedule when it was the last one", async () => {
    const { t, scheduleId, task, move, schedule, change } = await withSchedule({
      rule: { ...mondays, endDate: "2027-01-11" },
    });
    await move((await task()).id, "done");
    const last = await task();
    expect((await schedule()).status).toBe("active");
    await move(last.id, "done");
    expect(await schedule()).toMatchObject({ status: "ended", task: null });
    expect(await allTasks(t)).toHaveLength(2);

    expect(await t.query(api.schedules.list, { userId: "max" })).toEqual([]);
    const { page } = await t.query(api.schedules.ended, {
      userId: "max",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(page.map((one) => one.id)).toEqual([scheduleId]);
    await expectError(change({ title: "Again" }), "conflict");
    for (const change of [api.schedules.pause, api.schedules.resume]) {
      await expectError(t.mutation(change, { ...max, scheduleId }), "conflict");
    }
    // Nothing left to do, so nothing wrong either.
    await t.mutation(api.schedules.end, { ...max, scheduleId });
  });
});

describe("moving a finished task back", () => {
  test("takes back the next one until it is finished again", async () => {
    const { t, task, move, schedule } = await withSchedule();
    vi.setSystemTime("2027-01-04T10:00Z");
    const first = await task();
    await move(first.id, "done");
    const second = await task();
    await move(first.id, "in_progress");
    expect(await allTasks(t)).toEqual(["in_progress 2027-01-04"]);
    expect((await schedule()).task?.id).toBe(first.id);
    // Nothing of it is left behind.
    const rows = await t.run(async (ctx) => [
      ...(await ctx.db.query("events").take(50)).map((row) => row.taskId),
      ...(await ctx.db.query("descriptions").take(50)).map(
        (row) => row.ownerId,
      ),
    ]);
    expect(rows).not.toContain(second.id);

    await move(first.id, "done");
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);
  });

  test("keeps the next one when someone touched it or it is due", async () => {
    const { t, task, move, schedule } = await withSchedule();
    const first = await task();
    await move(first.id, "done");
    const second = await task();
    await t.mutation(api.comments.add, {
      ...max,
      taskId: second.id,
      body: "Starting on this early",
    });
    await move(first.id, "open");
    expect((await schedule()).task?.id).toBe(second.id);
    // Finishing the old one again doesn't add a third.
    await move(first.id, "done");
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);

    await move(second.id, "done");
    vi.setSystemTime("2027-01-18T10:00Z");
    await move(second.id, "needs_you");
    expect(await allTasks(t)).toEqual([
      "done 2027-01-04",
      "needs_you 2027-01-11",
      "open 2027-01-18",
    ]);
  });
});

test("reopening two goes on after the newer one, in either order", async () => {
  for (const isOlderFirst of [true, false]) {
    const { t, task, move } = await withSchedule();
    const older = (await task()).id;
    await move(older, "done");
    const newer = (await task()).id;
    await move(newer, "done");
    for (const id of isOlderFirst ? [older, newer] : [newer, older]) {
      await move(id, "in_progress");
    }
    expect((await task()).id).toBe(newer);
    await move(older, "done");
    expect(await allTasks(t)).toEqual([
      "done 2027-01-04",
      "in_progress 2027-01-11",
    ]);
    await move(newer, "done");
    expect(await allTasks(t)).toEqual([
      "done 2027-01-04",
      "done 2027-01-11",
      "open 2027-01-18",
    ]);
  }
});

describe("reopening the last task", () => {
  const last = { rule: { ...mondays, endDate: "2027-01-10" } };

  test("brings back a schedule that ran out", async () => {
    const { task, move, schedule, change } = await withSchedule(last);
    const { id } = await task();
    await move(id, "done");
    expect((await schedule()).status).toBe("ended");
    await move(id, "open");
    expect(await schedule()).toMatchObject({ status: "active", task: { id } });
    await change({ rule: mondays });
    await move(id, "done");
    expect(startOf(await task())).toBe("2027-01-11T09:00");
  });

  test("leaves one alone that someone ended", async () => {
    const { t, scheduleId, task, move, schedule } = await withSchedule(last);
    const { id } = await task();
    // Ran out, came back, and only then was ended by someone.
    await move(id, "done");
    await move(id, "open");
    await t.mutation(api.schedules.end, { ...max, scheduleId });
    await move(id, "done");
    await move(id, "open");
    expect((await schedule()).status).toBe("ended");
  });

  test("never makes more schedules run than can", async () => {
    const { t, task, move, schedule } = await withSchedule(last);
    const { id } = await task();
    await move(id, "done");
    for (let n = 0; n < LIMITS.schedules; n++) {
      await t.mutation(api.schedules.create, {
        ...olivia,
        title: "x",
        rule: mondays,
      });
    }
    await move(id, "open");
    expect(await schedule()).toMatchObject({ status: "ended", task: { id } });
  });
});

describe("changing a schedule", () => {
  test("changes its next task while nobody has touched it", async () => {
    const { t, ids, schedule, task, change } = await withSchedule();
    const { id, number } = await task();
    await change({
      title: " Send  the numbers ",
      description: "To the owners",
      labels: ["numbers"],
      assigneeId: ids.max,
      rule: { ...mondays, weekdays: ["tue"], time: "14:30" },
    });
    // Its own changes don't count, so it still follows the schedule.
    await change({ title: "Send the figures" });
    const expected = {
      title: "Send the figures",
      description: "To the owners",
      labels: ["numbers"],
      assignee: { id: ids.max },
    };
    expect(await schedule()).toMatchObject(expected);
    expect(await t.query(api.tasks.get, { userId: "max", number })).toEqual(
      expect.objectContaining({
        ...expected,
        assignee: expect.objectContaining(expected.assignee),
        id,
        startAt: Date.parse("2027-01-05T14:30Z"),
      }),
    );
    const entries = await timeline(t, id);
    expect(entries.map(({ change }) => change.type)).toEqual([
      "created",
      "renamed",
      "described",
      "labeled",
      "assigned",
      "rescheduled",
      "renamed",
    ]);
    expect(entries.every((entry) => entry.fromSchedule)).toBe(true);
    expect(entries[1].by.id).toBe(ids.max);
  });

  test.each([
    ["edited", { title: "Mine now" }],
    ["given another start time", { startAt: 5 }],
    ["assigned", { assigneeId: "max" }],
  ])("leaves a task alone that was %s", async (_name, fields) => {
    const { t, ids, task, change } = await withSchedule();
    const { id: taskId } = await task();
    await t.mutation(api.tasks.update, {
      ...max,
      taskId,
      ...fields,
      ...("assigneeId" in fields && { assigneeId: ids.max }),
    });
    const before = await task();
    await change({
      title: "Other",
      labels: [],
      rule: { ...mondays, time: "10:00" },
    });
    expect(await task()).toEqual(before);
  });

  test("leaves a task alone that was started or commented on", async () => {
    const { t, task, change, move } = await withSchedule();
    const { id: taskId } = await task();
    await move(taskId, "in_progress");
    await move(taskId, "open");
    await change({ title: "Other" });
    expect((await task()).title).toBe("Send the report");

    await move(taskId, "done");
    const next = await task();
    expect(next.title).toBe("Other");
    const commentId = await t.mutation(api.comments.add, {
      ...max,
      taskId: next.id,
      body: "Hm",
    });
    await t.mutation(api.comments.remove, { ...max, commentId });
    await change({ title: "Another" });
    expect((await task()).title).toBe("Other");
  });

  test("doesn't move a task that is due", async () => {
    const { task, change, move } = await withSchedule();
    vi.setSystemTime("2027-01-05T12:00Z");
    await change({ title: "Other", rule: { ...mondays, weekdays: ["fri"] } });
    const missed = await task();
    expect(missed.title).toBe("Other");
    expect(startOf(missed)).toBe("2027-01-04T09:00");
    await move(missed.id, "done");
    expect(startOf(await task())).toBe("2027-01-08T09:00");
  });

  test("leaves out what was finished early, and nothing else", async () => {
    const { task, change, move, schedule } = await withSchedule();
    // The 4th and the 11th.
    await move((await task()).id, "done");
    await move((await task()).id, "done");
    await change({ rule: { ...mondays, time: "08:00" } });
    expect(startOf(await task())).toBe("2027-01-18T08:00");
    const daily = {
      unit: "day",
      interval: 1,
      time: "08:00",
      startDate: "2027-01-03",
      endDate: null,
    };
    await change({ rule: daily });
    for (const day of ["03", "05", "06"]) {
      expect(startOf(await task())).toBe(`2027-01-${day}T08:00`);
      await move((await task()).id, "done");
    }
    expect((await schedule()).takenDates.slice(0, 3)).toEqual([
      "2027-01-11",
      "2027-01-07",
      "2027-01-06",
    ]);
  });

  test("refuses an end date with nothing before it, unless one is under way", async () => {
    const { task, schedule, change, move } = await withSchedule();
    const rule = { ...mondays, endDate: "2027-01-04" };
    await move((await task()).id, "done");
    await expectError(change({ title: "No", rule }), "invalid");
    expect((await schedule()).title).toBe("Send the report");
    // This one is to be the last.
    await move((await task()).id, "in_progress");
    await change({ rule });
    await move((await task()).id, "done");
    expect((await schedule()).status).toBe("ended");
  });
});

describe("pausing", () => {
  test("takes back the next task, and resuming goes on from now", async () => {
    const { t, scheduleId, schedule } = await withSchedule();
    const pause = () => t.mutation(api.schedules.pause, { ...max, scheduleId });
    const resume = () =>
      t.mutation(api.schedules.resume, { ...max, scheduleId });
    await pause();
    await pause();
    expect(await schedule()).toMatchObject({ status: "paused", task: null });
    expect(await allTasks(t)).toEqual([]);

    vi.setSystemTime("2027-01-20T12:00Z");
    await Promise.all([resume(), resume()]);
    expect((await schedule()).status).toBe("active");
    expect(await allTasks(t)).toEqual(["open 2027-01-25"]);
  });

  test("keeps a task that is due or touched, and adds none after it", async () => {
    const { t, scheduleId, schedule, task, change, move } =
      await withSchedule();
    vi.setSystemTime("2027-01-04T10:00Z");
    await t.mutation(api.schedules.pause, { ...max, scheduleId });
    await change({ title: "Other" });
    const due = await task();
    expect(due.title).toBe("Other");
    await t.mutation(api.schedules.resume, { ...max, scheduleId });
    expect((await task()).id).toBe(due.id);
    await t.mutation(api.schedules.pause, { ...max, scheduleId });
    await move(due.id, "done");
    expect(await schedule()).toMatchObject({ status: "paused", task: null });
    expect(await allTasks(t)).toEqual(["done 2027-01-04"]);
    await t.mutation(api.schedules.resume, { ...max, scheduleId });
    expect(await allTasks(t)).toEqual(["done 2027-01-04", "open 2027-01-11"]);
  });

  test("can't be resumed after its end date, until that changes", async () => {
    const { t, scheduleId, schedule, change } = await withSchedule({
      rule: { ...mondays, endDate: "2027-01-11" },
    });
    await t.mutation(api.schedules.pause, { ...max, scheduleId });
    vi.setSystemTime("2027-01-20T12:00Z");
    const resume = () =>
      t.mutation(api.schedules.resume, { ...max, scheduleId });
    await expectError(resume(), "invalid");
    expect((await schedule()).status).toBe("paused");
    await change({ rule: mondays });
    await resume();
    expect(await allTasks(t)).toEqual(["open 2027-01-25"]);
  });
});

test("ending a schedule takes back its next task, but not one under way", async () => {
  const { t, scheduleId, schedule, task, move } = await withSchedule();
  const busy = await task();
  await move(busy.id, "in_progress");
  await t.mutation(api.schedules.end, { ...max, scheduleId });
  expect(await schedule()).toMatchObject({
    status: "ended",
    task: { id: busy.id },
  });
  await move(busy.id, "done");
  expect(await allTasks(t)).toEqual(["done 2027-01-04"]);
  expect((await schedule()).task).toBeNull();

  const other = await t.mutation(api.schedules.create, {
    ...max,
    title: "Other",
    rule: mondays,
  });
  await t.mutation(api.schedules.end, { ...max, scheduleId: other });
  expect(await allTasks(t)).toEqual(["done 2027-01-04"]);
});

test("tasks go to nobody while the assignee is off the staff list", async () => {
  const { t, ids } = await withStaff("max");
  const scheduleId = await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Report",
    assigneeId: ids.max,
    rule: mondays,
  });
  const schedule = async () =>
    (await t.query(api.schedules.get, { userId: "olivia", scheduleId }))!;
  const finish = async () =>
    await t.mutation(api.tasks.move, {
      ...olivia,
      taskId: (await schedule()).task!.id,
      status: "done",
    });
  expect((await schedule()).task?.assignee?.id).toBe(ids.max);
  await t.mutation(api.staff.remove, { ...olivia, staffId: ids.max });
  await finish();
  expect(await schedule()).toMatchObject({
    assignee: { id: ids.max, removed: true },
    task: { assignee: null },
  });
  // The rest can still be changed, with that person on it.
  await t.mutation(api.schedules.update, {
    ...olivia,
    scheduleId,
    title: "Report 2",
    assigneeId: ids.max,
  });
  expect((await schedule()).task).toMatchObject({
    title: "Report 2",
    assignee: null,
  });
  // Welcome back.
  await t.mutation(api.staff.add, {
    ...olivia,
    email: "max@example.com",
    role: "member",
  });
  await t.mutation(api.staff.join, { user: user("max") });
  await finish();
  expect((await schedule()).task?.assignee?.id).toBe(ids.max);
});

test("ids that aren't a schedule's give a clean error", async () => {
  const { t, ids } = await withStaff();
  for (const scheduleId of ["nonsense", "", ids.olivia]) {
    expect(
      await t.query(api.schedules.get, { userId: "olivia", scheduleId }),
    ).toBeNull();
    await expectError(
      t.mutation(api.schedules.end, { ...olivia, scheduleId }),
      "not_found",
    );
  }
});

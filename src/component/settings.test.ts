import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Rule } from "../shared.js";
import { api } from "./_generated/api.js";
import { actor, expectError, withStaff } from "./setup.test.js";

const olivia = { actor: actor("olivia") };
const daily: Rule = {
  unit: "day",
  interval: 1,
  time: "09:00",
  startDate: "2027-01-01",
  endDate: null,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2027-01-01T12:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

test("the time zone is UTC until an owner sets one", async () => {
  const { t } = await withStaff("max");
  const settings = () => t.query(api.settings.get, { userId: "max" });
  const set = (who: string, timeZone: string) =>
    t.mutation(api.settings.setTimeZone, { actor: actor(who), timeZone });
  expect(await settings()).toEqual({ timeZone: "UTC", isTimeZoneSet: false });
  await expectError(set("max", "Europe/Paris"), "not_owner");
  await expectError(set("olivia", "Paris"), "invalid");
  await expectError(set("olivia", "+01:00"), "invalid");
  expect((await settings()).isTimeZoneSet).toBe(false);
  await Promise.all([set("olivia", "UTC"), set("olivia", "UTC")]);
  expect(await settings()).toEqual({ timeZone: "UTC", isTimeZoneSet: true });
  await set("olivia", "Asia/Karachi");
  expect((await settings()).timeZone).toBe("Asia/Karachi");
  expect(
    await t.run(async (ctx) => await ctx.db.query("settings").take(5)),
  ).toHaveLength(1);
});

test("another time zone keeps clock times for schedules, and the moment for tasks", async () => {
  const { t } = await withStaff("max");
  const board = async () => {
    const [open] = await t.query(api.tasks.board, { userId: "max" });
    return Object.fromEntries(
      open.tasks.map((task) => [
        task.title,
        new Date(task.startAt).toISOString().slice(0, 16),
      ]),
    );
  };
  const add = (title: string) =>
    t.mutation(api.schedules.create, { ...olivia, title, rule: daily });
  const at = "2027-01-02T09:00";
  await t.mutation(api.tasks.create, {
    ...olivia,
    title: "One-off",
    startAt: Date.parse(`${at}Z`),
  });
  const scheduleId = await add("Follows");
  const touched = await add("Touched");
  const taskOf = async (scheduleId: string) =>
    (await t.query(api.schedules.get, { userId: "max", scheduleId }))!.task!;
  await t.mutation(api.tasks.update, {
    ...olivia,
    taskId: (await taskOf(touched)).id,
    addLabels: ["mine"],
  });
  expect(await board()).toEqual({ "One-off": at, Follows: at, Touched: at });

  await t.mutation(api.settings.setTimeZone, {
    ...olivia,
    timeZone: "America/New_York",
  });
  expect(await board()).toEqual({
    "One-off": at,
    Follows: "2027-01-02T14:00",
    Touched: at,
  });
  const { id: taskId } = await taskOf(scheduleId);
  const { page } = await t.query(api.timeline.list, {
    userId: "max",
    taskId,
    paginationOpts: { numItems: 1, cursor: null },
  });
  expect(page).toMatchObject([
    { fromSchedule: true, change: { type: "rescheduled" } },
  ]);
  // It is still the turn of the 2nd, so that one doesn't come again. The 1st
  // had no task, and its 9:00 is still to come there.
  await t.mutation(api.tasks.move, { ...olivia, taskId, status: "done" });
  expect((await board()).Follows).toBe("2027-01-01T14:00");
  await t.mutation(api.tasks.move, {
    ...olivia,
    taskId: (await taskOf(scheduleId)).id,
    status: "done",
  });
  expect((await board()).Follows).toBe("2027-01-03T14:00");
});

test("another time zone doesn't move a task that is due", async () => {
  const { t } = await withStaff();
  const scheduleId = await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Daily",
    rule: daily,
  });
  vi.setSystemTime("2027-01-02T09:30Z");
  await t.mutation(api.settings.setTimeZone, {
    ...olivia,
    timeZone: "America/New_York",
  });
  const schedule = await t.query(api.schedules.get, {
    userId: "olivia",
    scheduleId,
  });
  expect(schedule?.task?.startAt).toBe(Date.parse("2027-01-02T09:00Z"));
});

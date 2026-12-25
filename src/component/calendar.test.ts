import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LIMITS, type Rule } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  expectError,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const olivia = { actor: actor("olivia") };
const DAY = 24 * 60 * 60 * 1000;
const mondays: Rule = {
  unit: "week",
  interval: 1,
  weekdays: ["mon"],
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2027-01-01T12:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

const getCalendar = (t: TestBackend, from: string, to: string) =>
  t.query(api.calendar.get, {
    userId: "olivia",
    from: Date.parse(from),
    to: Date.parse(to),
    now: Date.now(),
  });

/** What January looks like, as "title day" for each kind. */
async function january(t: TestBackend) {
  const { tasks, occurrences } = await getCalendar(
    t,
    "2027-01-01",
    "2027-02-01",
  );
  const label = (item: { title: string; startAt: number }) =>
    `${item.title} ${new Date(item.startAt).getUTCDate()}`;
  return { tasks: tasks.map(label), occurrences: occurrences.map(label) };
}

test("shows tasks that start in the range, whatever their column", async () => {
  const { t } = await withStaff();
  const add = (title: string, date: string, status?: "done") =>
    t.mutation(api.tasks.create, {
      ...olivia,
      title,
      status,
      startAt: Date.parse(date),
    });
  await add("Last", "2027-01-31T23:59:59.999Z");
  await add("Before", "2026-12-31T23:59:59.999Z");
  await add("After", "2027-02-01");
  await add("First", "2027-01-01", "done");
  const gone = await add("Archived", "2027-01-05", "done");
  await t.mutation(api.tasks.archive, { ...olivia, taskId: gone.id });
  expect(await january(t)).toEqual({
    tasks: ["First 1", "Last 31"],
    occurrences: [],
  });
});

test("shows what is coming after a schedule's open task", async () => {
  const { t, ids } = await withStaff("max");
  const scheduleId = await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Report",
    labels: ["a"],
    assigneeId: ids.max,
    rule: mondays,
  });
  expect(await january(t)).toEqual({
    tasks: ["Report 4"],
    occurrences: ["Report 11", "Report 18", "Report 25"],
  });
  const { occurrences } = await getCalendar(t, "2027-02-01", "2027-02-02");
  expect(occurrences).toEqual([
    {
      scheduleId,
      title: "Report",
      labels: ["a"],
      startAt: Date.parse("2027-02-01T09:00Z"),
      assignee: expect.objectContaining({ id: ids.max }),
    },
  ]);

  // Missed for two weeks: 11 January went by without a task, and always will.
  vi.setSystemTime("2027-01-13T12:00Z");
  expect(await january(t)).toEqual({
    tasks: ["Report 4"],
    occurrences: ["Report 18", "Report 25"],
  });

  // Finished ahead of time, 18 January isn't coming any more either.
  for (let n = 0; n < 2; n++) {
    const schedule = await t.query(api.schedules.get, {
      userId: "max",
      scheduleId,
    });
    await t.mutation(api.tasks.move, {
      ...olivia,
      taskId: schedule!.task!.id,
      status: "done",
    });
  }
  expect(await january(t)).toEqual({
    tasks: ["Report 4", "Report 18", "Report 25"],
    occurrences: [],
  });

  await t.mutation(api.staff.remove, { ...olivia, staffId: ids.max });
  const later = await getCalendar(t, "2027-02-01", "2027-03-01");
  expect(later.occurrences.map(({ assignee }) => assignee)).toEqual([
    null,
    null,
    null,
    null,
  ]);
  await t.mutation(api.schedules.pause, { ...olivia, scheduleId });
  expect(
    (await getCalendar(t, "2027-02-01", "2027-03-01")).occurrences,
  ).toEqual([]);
});

test("shows nothing before an open task that was moved", async () => {
  const { t } = await withStaff();
  const scheduleId = await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Report",
    rule: mondays,
  });
  const schedule = await t.query(api.schedules.get, {
    userId: "olivia",
    scheduleId,
  });
  const start = (date: string) =>
    t.mutation(api.tasks.update, {
      ...olivia,
      taskId: schedule!.task!.id,
      startAt: Date.parse(date),
    });
  await start("2027-01-20T09:00Z");
  expect(await january(t)).toEqual({
    tasks: ["Report 20"],
    occurrences: ["Report 25"],
  });
  // Its own date doesn't come again when it goes the other way.
  await start("2027-01-02T09:00Z");
  expect((await january(t)).occurrences).toEqual([
    "Report 11",
    "Report 18",
    "Report 25",
  ]);
});

test("puts occurrences where the clock is in the Back Office's time zone", async () => {
  const { t } = await withStaff();
  await t.mutation(api.settings.setTimeZone, {
    ...olivia,
    timeZone: "Europe/Paris",
  });
  await t.mutation(api.schedules.create, {
    ...olivia,
    title: "Report",
    rule: mondays,
  });
  const { occurrences } = await getCalendar(t, "2027-03-15", "2027-04-01");
  expect(
    occurrences.map(({ startAt }) => new Date(startAt).toISOString()),
  ).toEqual([
    "2027-03-15T08:00:00.000Z",
    "2027-03-22T08:00:00.000Z",
    // Summer time began the day before.
    "2027-03-29T07:00:00.000Z",
  ]);
});

test("has a limit, and says when there is more", async () => {
  const { t } = await withStaff();
  // Each day at 9:00, from tomorrow on.
  const rule: Rule = {
    unit: "day",
    interval: 1,
    time: "09:00",
    startDate: "2027-01-01",
    endDate: null,
  };
  const enough = Math.ceil(LIMITS.calendarItems / 40);
  for (let n = 0; n < enough; n++) {
    await t.mutation(api.schedules.create, { ...olivia, title: "x", rule });
  }
  const week = await getCalendar(t, "2027-01-01", "2027-01-08");
  expect(week).toMatchObject({ hasMore: false });
  expect(week.occurrences).toHaveLength(enough * 5);
  const all = await getCalendar(t, "2027-01-01", "2027-02-15");
  expect(all.hasMore).toBe(true);
  expect(all.occurrences).toHaveLength(LIMITS.calendarItems);
  const starts = all.occurrences.map(({ startAt }) => startAt);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));
});

test("refuses a range that is too long or makes no sense", async () => {
  const { t } = await withStaff();
  const from = Date.parse("2027-01-01");
  const get = (range: { from?: number; to?: number; now?: number }) =>
    t.query(api.calendar.get, {
      userId: "olivia",
      from,
      to: from + DAY,
      now: from,
      ...range,
    });
  await get({ to: from + LIMITS.calendarDays * DAY });
  for (const range of [
    { to: from + LIMITS.calendarDays * DAY + 1 },
    { to: from },
    { from: -1 },
    { to: Infinity },
    { now: NaN },
  ]) {
    await expectError(get(range), "invalid");
  }
});

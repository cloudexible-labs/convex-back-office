import { expect, test } from "vitest";
import {
  formatDay,
  formatFull,
  formatMoment,
  startState,
  timeAgo,
} from "./time.js";

const minute = 60_000;
const day = 24 * 60 * minute;
// Newer versions of Intl put a narrow space before AM and PM.
const plain = (text: string) => text.replace(/\s/g, " ");

test("says how long ago in plain words", () => {
  const now = Date.UTC(2026, 5, 15, 12);
  const ago = (at: number) => timeAgo(at, now, "UTC");
  expect(ago(now + minute)).toBe("just now");
  expect(ago(now - 5 * minute)).toBe("5 minutes ago");
  expect(ago(now - 3 * 60 * minute)).toBe("3 hours ago");
  expect(ago(now - day)).toBe("yesterday");
  expect(ago(now - 60 * day)).toBe("Apr 16, 2026");
  // Half a day ahead of UTC, that was the next day already.
  expect(timeAgo(now - 60 * day, now, "Pacific/Auckland")).toBe("Apr 17, 2026");
});

test("a task is ready when its minute comes, and overdue a day later", () => {
  const start = Date.UTC(2027, 0, 4, 9);
  expect(startState(start, start - minute)).toBe("scheduled");
  expect(startState(start, start)).toBe("ready");
  // Created "now", which is some seconds into the minute.
  expect(startState(start + 42_000, start)).toBe("ready");
  expect(startState(start, start + day - minute)).toBe("ready");
  expect(startState(start, start + day)).toBe("overdue");
});

test("near days have names, and far ones a year", () => {
  const show = (date: string) => formatDay(date, "2026-12-31");
  expect(show("2026-12-30")).toBe("Yesterday");
  expect(show("2026-12-31")).toBe("Today");
  expect(show("2027-01-01")).toBe("Tomorrow");
  expect(show("2027-01-04")).toBe("Mon, Jan 4");
  expect(show("2027-12-31")).toBe("Fri, Dec 31, 2027");
});

test("moments are shown in the Back Office's time zone", () => {
  const now = Date.parse("2027-01-04T03:00Z");
  const at = Date.parse("2027-01-04T14:30Z");
  expect(plain(formatMoment(at, now, "UTC"))).toBe("Today, 2:30 PM");
  // Still the third there.
  expect(plain(formatMoment(at, now, "America/New_York"))).toBe(
    "Tomorrow, 9:30 AM",
  );
  expect(plain(formatFull(at, "America/New_York"))).toBe(
    "Monday, January 4, 2027, 9:30 AM (America/New York)",
  );
});

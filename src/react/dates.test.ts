import { expect, test } from "vitest";
import { readView, titleOf } from "./calendarView.js";
import {
  addDays,
  addMonths,
  isDate,
  monthOf,
  weekOf,
  weekdayOf,
} from "./dates.js";

test("weeks run from Monday to Sunday", () => {
  expect(weekdayOf("2027-01-04")).toBe("mon");
  expect(weekdayOf("2027-01-10")).toBe("sun");
  for (const date of ["2027-01-04", "2027-01-07", "2027-01-10"]) {
    const week = weekOf(date);
    expect([week[0], week[6]]).toEqual(["2027-01-04", "2027-01-10"]);
  }
});

test("a month has whole weeks, and never more than the calendar loads", () => {
  const days = monthOf("2026-12-25");
  expect([days[0], days[days.length - 1]]).toEqual([
    "2026-11-30",
    "2027-01-03",
  ]);
  // Four weeks exactly, and one that needs six.
  expect(monthOf("2027-02-14")).toHaveLength(28);
  expect(monthOf("2027-08-01")).toHaveLength(42);
});

test("moving by days and months goes across years", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-01");
  expect(addMonths("2027-01-31", -1)).toBe("2026-12-01");
  expect(addDays("9999-12-31", 1)).toBe("9999-12-31");
});

test("the address says what the calendar shows, and nonsense means today", () => {
  const today = "2026-12-25";
  expect(readView("?view=week&date=2027-01-04", today)).toEqual({
    view: "week",
    date: "2027-01-04",
  });
  for (const search of ["", "?view=year&date=2027-02-30", "?date=soon"]) {
    expect(readView(search, today)).toEqual({ view: "month", date: today });
  }
  expect(isDate("2028-02-29")).toBe(true);
  expect(titleOf("month", "2027-01-04")).toBe("January 2027");
  expect(titleOf("week", "2027-01-06")).toBe("Jan 4 to Jan 10, 2027");
  expect(titleOf("week", "2027-01-01")).toBe("Dec 28, 2026 to Jan 3, 2027");
});

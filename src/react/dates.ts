import { WEEKDAYS } from "../recurrence.js";
import type { Weekday } from "../shared.js";
import { DAY } from "./time.js";

// Dates written as "2027-01-04", as in `Rule`. They sort as text, and nothing
// about them depends on a time zone.

export function isDate(text: string) {
  return /^\d{4}-\d\d-\d\d$/.test(text) && toText(Date.parse(text)) === text;
}

export function addDays(date: string, days: number) {
  return toText(Date.parse(date) + days * DAY) ?? date;
}

/** The first day of the month, that many months on. */
export function addMonths(date: string, months: number) {
  const [year, month] = date.split("-").map(Number);
  return toText(Date.UTC(year, month - 1 + months)) ?? date;
}

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[(new Date(date).getUTCDay() + 6) % 7];
}

/** Monday to Sunday. */
export function weekOf(date: string) {
  const monday = addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)));
  return WEEKDAYS.map((_, index) => addDays(monday, index));
}

/** Every week that has a day of this month in it, as one list of days. */
export function monthOf(date: string) {
  const [year, month] = date.split("-").map(Number);
  const [monday] = weekOf(addMonths(date, 0));
  const nextMonth = Date.UTC(year, month);
  const weeks = Math.ceil((nextMonth - Date.parse(monday)) / (7 * DAY));
  return Array.from({ length: weeks * 7 }, (_, index) =>
    addDays(monday, index),
  );
}

/** Null outside of the years with four digits. */
function toText(at: number) {
  const text = isNaN(at) ? "" : new Date(at).toISOString();
  return /^\d{4}-/.test(text) ? text.slice(0, 10) : null;
}

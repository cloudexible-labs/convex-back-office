import { isDate, weekOf } from "./dates.js";
import { formatDate } from "./time.js";

export type View = "month" | "week";

// A month also shows days of the ones around it, and the server has no moments
// before 1970 or after 9999.
const FIRST = "1970-02-01";
const LAST = "9999-11-30";

/** Kept in the address, so a week can be shared. Without a good date it's today. */
export function readView(search: string, today: string) {
  const params = new URLSearchParams(search);
  const date = params.get("date") ?? "";
  const view: View = params.get("view") === "week" ? "week" : "month";
  const canShow = isDate(date) && date >= FIRST && date <= LAST;
  return { view, date: canShow ? date : today };
}

export function viewPath(view: View, date: string) {
  return `/calendar?view=${view}&date=${date}`;
}

/** "January 2027" or "Jan 4 to Jan 10, 2027" */
export function titleOf(view: View, date: string) {
  if (view === "month") {
    return formatDate(date, { month: "long", year: "numeric" });
  }
  const days = weekOf(date);
  const [first, last] = [days[0], days[6]];
  const day = { month: "short", day: "numeric" } as const;
  const withYear = { ...day, year: "numeric" } as const;
  const isOneYear = first.slice(0, 4) === last.slice(0, 4);
  return `${formatDate(first, isOneYear ? day : withYear)} to ${formatDate(last, withYear)}`;
}

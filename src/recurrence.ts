// When a repeating task comes round. Pure, so the server and the interface get
// the same answers.
//
// The rule is about a calendar and a clock on the wall, so everything is worked
// out in local dates first. Only then is a date and a time turned into a
// moment, which is what keeps 9:00 at 9:00 when the clocks change.
import type { Rule, SuggestedSchedule, Weekday } from "./shared.js";

/** The longest a rule can wait, such as every 365 days. */
export const MAX_INTERVAL = 365;

/** In the order they have in a week. */
export const WEEKDAYS: readonly Weekday[] = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
];

const DAY = 24 * 60 * 60 * 1000;
/** Later dates have five-digit years, which no longer sort as text. */
const LAST_DAY = toDay("9999-12-31");

export type Occurrence = {
  /** The local date, as "2027-01-04". It stays the same in any time zone. */
  date: string;
  /** The moment it starts. */
  at: number;
};

/** What is wrong with a rule, in words for the person who made it, or null. */
export function ruleProblem(rule: Rule): string | null {
  const { interval, startDate, endDate } = rule;
  if (!Number.isInteger(interval) || interval < 1 || interval > MAX_INTERVAL) {
    return `Repeat every 1 to ${MAX_INTERVAL} ${rule.unit}s.`;
  }
  if (rule.unit === "week" && rule.weekdays.length === 0) {
    return "Choose at least one day of the week.";
  }
  if (!isTime(rule.time)) return "Choose a time, such as 09:00.";
  if (!isDate(startDate)) return "Choose a valid start date.";
  if (endDate !== null && !isDate(endDate)) return "Choose a valid end date.";
  if (endDate !== null && endDate < startDate) {
    return "The end date can’t be before the start date.";
  }
  return null;
}

/**
 * The first occurrence after a moment, or null when there are none left. A
 * rule with a `ruleProblem` has none.
 */
export function nextOccurrence(
  rule: Rule,
  timeZone: string,
  after: number,
  /** Dates to leave out, such as those that have had their task. */
  taken: Iterable<string> = [],
): Occurrence | null {
  return occurrences(rule, timeZone, after + 1, taken).next().value ?? null;
}

/** The first `limit` occurrences from `from` up to, but not at, `to`. */
export function occurrencesBetween(
  rule: Rule,
  timeZone: string,
  range: { from: number; to: number; limit: number },
  /** Dates to leave out. */
  taken: Iterable<string> = [],
): Occurrence[] {
  const found: Occurrence[] = [];
  for (const next of occurrences(rule, timeZone, range.from, taken)) {
    if (next.at >= range.to || found.length >= range.limit) break;
    found.push(next);
  }
  return found;
}

function* occurrences(
  rule: Rule,
  timeZone: string,
  from: number,
  taken: Iterable<string>,
): Generator<Occurrence, undefined> {
  // A form may ask about a rule that isn't finished. Without this, one with an
  // interval of 0 would never end.
  if (ruleProblem(rule)) return;
  const leftOut = new Set(taken);
  const firstDay = Math.max(
    toDay(rule.startDate),
    // A day early, as a time that the clocks skip can end up on the next day.
    toDay(toLocal(from, timeZone).date) - 1,
  );
  const lastDay = rule.endDate === null ? LAST_DAY : toDay(rule.endDate);
  for (const day of days(rule, firstDay)) {
    if (day > lastDay) return;
    const date = toDate(day);
    if (leftOut.has(date)) continue;
    const at = toInstant(date, rule.time, timeZone);
    if (at >= from) yield { date, at };
  }
}

/**
 * The days a rule falls on, from `firstDay` on and without an end. It goes to
 * the first one directly, so it takes as long for a start date far back.
 */
function* days(rule: Rule, firstDay: number): Generator<number, never> {
  const start = toDay(rule.startDate);
  const { interval } = rule;
  // How many whole intervals to skip, given how many units have gone by.
  const skipped = (units: number) => Math.max(0, Math.floor(units / interval));

  if (rule.unit === "day") {
    for (let n = skipped(firstDay - start); ; n++) {
      const day = start + n * interval;
      if (day >= firstDay) yield day;
    }
  }

  if (rule.unit === "week") {
    // Weeks start on Monday. Day 0, 1 January 1970, was a Thursday.
    const monday = start - ((start + 3) % 7);
    const offsets = WEEKDAYS.flatMap((weekday, index) =>
      rule.weekdays.includes(weekday) ? [index] : [],
    );
    for (let n = skipped((firstDay - monday) / 7); ; n++) {
      for (const offset of offsets) {
        const day = monday + n * interval * 7 + offset;
        if (day >= firstDay) yield day;
      }
    }
  }

  const months = rule.unit === "year" ? 12 : 1;
  const [year, month, dayOfMonth] = rule.startDate.split("-").map(Number);
  const first = new Date(firstDay * DAY);
  const monthsPassed =
    (first.getUTCFullYear() - year) * 12 + first.getUTCMonth() + 1 - month;
  for (let n = skipped(monthsPassed / months); ; n++) {
    const index = month - 1 + n * interval * months;
    const lastOfMonth = Date.UTC(year, index + 1, 0) / DAY;
    // Always counted from the start date, so the 31st becomes the 28th in
    // February and is the 31st again in March.
    const day = Math.min(
      Date.UTC(year, index, 1) / DAY + dayOfMonth - 1,
      lastOfMonth,
    );
    if (day >= firstDay) yield day;
  }
}

/** What is wrong with a suggestion, in words, or null. */
export function suggestionProblem(suggestion: SuggestedSchedule) {
  if (suggestion.unit === "month" || suggestion.unit === "year") {
    // A leap year, and January, which have all the days there can be.
    const month = suggestion.unit === "year" ? suggestion.month : 1;
    const { day } = suggestion;
    if (!isDate(`2024-${twoDigits(month)}-${twoDigits(day)}`)) {
      return "Choose a day of the month that exists.";
    }
  }
  return ruleProblem(withStart(suggestion, "2024-01-01"));
}

/** The rule for a suggestion, from the first moment that fits after now. */
export function suggestedRule(
  suggestion: SuggestedSchedule,
  now: number,
  timeZone: string,
): Rule {
  const { date, time } = toLocal(now, timeZone);
  let day = toDay(date);
  if (time >= suggestion.time) day++;
  // Eight years at most, for 29 February. One with a problem may never fit.
  const last = suggestionProblem(suggestion) ? day : LAST_DAY;
  while (day < last && !fits(suggestion, day)) day++;
  return withStart(suggestion, toDate(day));
}

/** The suggestion that says the same as a rule. */
export function toSuggestion(rule: Rule): SuggestedSchedule {
  const { interval, time, startDate } = rule;
  const [, month, day] = startDate.split("-").map(Number);
  switch (rule.unit) {
    case "day":
      return { unit: "day", interval, time };
    case "week":
      return { unit: "week", interval, weekdays: rule.weekdays, time };
    case "month":
      return { unit: "month", interval, day, time };
    case "year":
      return { unit: "year", interval, month, day, time };
  }
}

function withStart(suggestion: SuggestedSchedule, startDate: string): Rule {
  const { interval, time } = suggestion;
  const fields = { interval, time, startDate, endDate: null };
  return suggestion.unit === "week"
    ? { unit: "week", weekdays: suggestion.weekdays, ...fields }
    : { unit: suggestion.unit, ...fields };
}

function fits(suggestion: SuggestedSchedule, day: number) {
  const date = new Date(day * DAY);
  switch (suggestion.unit) {
    case "day":
      return true;
    case "week":
      return suggestion.weekdays.includes(WEEKDAYS[(date.getUTCDay() + 6) % 7]);
    case "month":
      return date.getUTCDate() === suggestion.day;
    case "year":
      return (
        date.getUTCMonth() + 1 === suggestion.month &&
        date.getUTCDate() === suggestion.day
      );
  }
}

const twoDigits = (n: number) => String(n).padStart(2, "0");

/** The date and time shown on a clock in this time zone. */
export function toLocal(instant: number, timeZone: string) {
  const [date, time] = new Date(wallClock(instant, timeZone))
    .toISOString()
    .split("T");
  return { date, time: time.slice(0, 5) };
}

/** The date and time with how far it is from UTC: "2027-01-04T09:00+01:00". */
export function toZoned(instant: number, timeZone: string) {
  const { date, time } = toLocal(instant, timeZone);
  const minutes = Math.round((wallClock(instant, timeZone) - instant) / 60_000);
  const two = (n: number) => String(Math.trunc(n)).padStart(2, "0");
  const ahead = Math.abs(minutes);
  const sign = minutes < 0 ? "-" : "+";
  return `${date}T${time}${sign}${two(ahead / 60)}:${two(ahead % 60)}`;
}

/**
 * Reads "2027-01-04T09:00", which is on a clock in this time zone, a date
 * alone, which is when that day starts, or a time with an offset, which means
 * the same everywhere. Null for anything else.
 */
export function parseMoment(text: string, timeZone: string) {
  const parts =
    /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/.exec(
      text.trim(),
    );
  if (!parts) return null;
  const [, date, time = "00:00", offset] = parts;
  if (!isDate(date) || !isTime(time)) return null;
  if (!offset) return toInstant(date, time, timeZone);
  const instant = Date.parse(`${date}T${time}${offset}`);
  return isNaN(instant) ? null : instant;
}

/**
 * The moment a clock in this time zone shows a date and time. A time that comes
 * twice when the clocks go back means the first one. One that is skipped when
 * they go forward moves along with them: 2:30 becomes 3:30.
 */
export function toInstant(date: string, time: string, timeZone: string) {
  const wall = Date.parse(`${date}T${time}Z`);
  // The clocks change at most once around any date, so one of these is right.
  const [before, after] = [wall - DAY, wall + DAY].map(
    (nearby) => wall - (wallClock(nearby, timeZone) - nearby),
  );
  const right = [before, after].filter(
    (at) => wallClock(at, timeZone) === wall,
  );
  return right.length > 0 ? Math.min(...right) : before;
}

/** What the clock shows, as if it were in UTC. */
function wallClock(instant: number, timeZone: string) {
  const parts: Record<string, number> = {};
  for (const { type, value } of formatter(timeZone).formatToParts(instant)) {
    parts[type] = Number(value);
  }
  const { year, month, day, hour, minute, second } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

// Making one is slow, and a calendar needs thousands of dates in one time zone.
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, format);
  }
  return format;
}

/** A name such as "Europe/Paris". A fixed offset, "+01:00", isn't one. */
export function isTimeZone(name: string) {
  if (!/^[a-z]/i.test(name)) return false;
  try {
    formatter(name);
    return true;
  } catch {
    return false;
  }
}

/** Whether this is a day on the calendar, written as "2027-01-04". */
function isDate(text: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(text) || text < "1970-01-01") return false;
  const parsed = new Date(text);
  // Some engines read 30 February as 2 March.
  return !isNaN(+parsed) && parsed.toISOString().startsWith(text);
}

/** Whether this is a time on a 24-hour clock, written as "09:00". */
function isTime(text: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
}

/** Days since 1 January 1970. */
function toDay(date: string) {
  return Date.parse(date) / DAY;
}

function toDate(day: number) {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

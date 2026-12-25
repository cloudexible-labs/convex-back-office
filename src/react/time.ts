import { useSyncExternalStore } from "react";
import { toLocal } from "../recurrence.js";

export const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "5 minutes ago", or the date for anything older than a month. */
export function timeAgo(at: number, now: number, timeZone: string) {
  const age = now - at;
  if (age < MINUTE) return "just now";
  if (age < HOUR) return relative.format(-Math.floor(age / MINUTE), "minute");
  if (age < DAY) return relative.format(-Math.floor(age / HOUR), "hour");
  if (age < 30 * DAY) return relative.format(-Math.floor(age / DAY), "day");
  return formatDate(toLocal(at, timeZone).date, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Where an open task is between being planned and being late. */
export type StartState = "scheduled" | "ready" | "overdue";

export const START_NAMES: Record<StartState, string> = {
  scheduled: "Scheduled",
  ready: "Ready",
  overdue: "Overdue",
};

/** With `now` from `useNow`, so a start in this minute counts as come. */
export function startState(startAt: number, now: number): StartState {
  if (startAt >= now + MINUTE) return "scheduled";
  return now < startAt + DAY ? "ready" : "overdue";
}

/** Formats a date such as "2027-01-04", which has no time zone of its own. */
export function formatDate(date: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en", { ...options, timeZone: "UTC" });
    formats.set(key, format);
  }
  return format.format(new Date(date));
}

// Making one is slow, and a calendar can have hundreds of dates.
const formats = new Map<string, Intl.DateTimeFormat>();

/** "Today", "Mon, Jan 4", or with the year when it is far away. */
export function formatDay(date: string, today: string) {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / DAY);
  if (Math.abs(days) <= 1) {
    const words = relative.format(days, "day");
    return words[0].toUpperCase() + words.slice(1);
  }
  return formatDate(date, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(Math.abs(days) > 180 && { year: "numeric" }),
  });
}

// The words are English, like the rest. The clock is the one the reader is used
// to, because the browser's own time fields show that one too.
const clock = new Intl.DateTimeFormat("en", {
  hour: "numeric",
  minute: "2-digit",
  hourCycle: new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
  }).resolvedOptions().hourCycle,
  timeZone: "UTC",
});

/** "09:00" as "9:00 AM", or as "09:00" for who is used to that. */
export function formatClock(time: string) {
  return clock.format(new Date(`1970-01-01T${time}Z`));
}

/** "Tomorrow, 9:00 AM", on a clock in this time zone. */
export function formatMoment(at: number, now: number, timeZone: string) {
  const { date, time } = toLocal(at, timeZone);
  return `${formatDay(date, toLocal(now, timeZone).date)}, ${formatClock(time)}`;
}

/** "Monday, January 4, 2027, 9:00 AM (Europe/Paris)" */
export function formatFull(at: number, timeZone: string) {
  const { date, time } = toLocal(at, timeZone);
  const day = formatDate(date, { dateStyle: "full" });
  return `${day}, ${formatClock(time)} (${zoneName(timeZone)})`;
}

/** "America/New_York" with a space. */
export function zoneName(timeZone: string) {
  return timeZone.replaceAll("_", " ");
}

const currentMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

// One timer for the page, so a board full of tasks changes all at once.
function tick() {
  timer = setTimeout(
    () => {
      tick();
      for (const listener of listeners) listener();
    },
    currentMinute() + MINUTE - Date.now(),
  );
}

function everyMinute(onChange: () => void) {
  if (listeners.size === 0) tick();
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0) clearTimeout(timer);
  };
}

/** The start of this minute. */
export function useNow() {
  return useSyncExternalStore(everyMinute, currentMinute, () => 0);
}

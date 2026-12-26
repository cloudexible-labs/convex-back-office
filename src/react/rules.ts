import {
  WEEKDAYS,
  occurrencesBetween,
  ruleProblem,
  toLocal,
} from "../recurrence.js";
import type { Rule, Schedule, Weekday } from "../shared.js";
import { isDate, weekdayOf } from "./dates.js";
import { MINUTE, formatClock, formatDate, formatMoment } from "./time.js";

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const list = new Intl.ListFormat("en");

/** "Every 2 weeks on Monday and Thursday at 9:00 AM" */
export function ruleWords(rule: Rule) {
  const { endDate } = rule;
  const until = endDate ? `, until ${formatDate(endDate, DATE)}` : "";
  return `${daysWords(rule)} at ${formatClock(rule.time)}${until}`;
}

/** The same without the time: "Every 2 weeks on Monday and Thursday" */
export function daysWords(rule: Rule) {
  const { interval, startDate } = rule;
  // The same thing, said more simply.
  const isDaily =
    rule.unit === "week" && interval === 1 && rule.weekdays.length === 7;
  const unit = isDaily ? "day" : rule.unit;
  const every = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`;
  return `${every}${daysOf()}`;

  function daysOf() {
    if (unit === "day") return "";
    if (rule.unit === "week") {
      const { weekdays } = rule;
      if (weekdays.length === 7) return " on every day";
      if (WEEKDAYS.slice(0, 5).join() === weekdays.join()) {
        return " from Monday to Friday";
      }
      return ` on ${list.format(weekdays.map((day) => WEEKDAY_NAMES[day]))}`;
    }
    const day = Number(startDate.slice(8));
    if (rule.unit === "year") {
      return ` on ${formatDate(startDate, { month: "long", day: "numeric" })}`;
    }
    const shorter = day > 28 ? ", or the last day of a shorter month," : "";
    return ` on the ${ordinal(day)}${shorter}`;
  }
}

const DATE = { month: "short", day: "numeric", year: "numeric" } as const;

const ordinals = new Intl.PluralRules("en", { type: "ordinal" });
const ENDINGS: Record<string, string> = { one: "st", two: "nd", few: "rd" };

function ordinal(day: number) {
  return `${day}${ENDINGS[ordinals.select(day)] ?? "th"}`;
}

/** A rule while it is being filled in, as the form's fields have it. */
export type RuleDraft = {
  unit: Rule["unit"];
  interval: string;
  weekdays: Weekday[];
  /** Whether the day of the week still goes along with the start date. */
  weekdayFollows: boolean;
  time: string;
  startDate: string;
  /** Empty to go on. */
  endDate: string;
};

/** Every week from this moment on. */
export function weeklyFrom(at: number, timeZone: string): RuleDraft {
  const { date, time } = toLocal(at, timeZone);
  return {
    unit: "week",
    interval: "1",
    weekdays: [weekdayOf(date)],
    weekdayFollows: true,
    time,
    startDate: date,
    endDate: "",
  };
}

/** A start for a form to suggest: tomorrow at 9:00. */
export function suggestedStart(now: number, timeZone: string): RuleDraft {
  const tomorrow = weeklyFrom(now + 24 * 60 * MINUTE, timeZone);
  return { ...tomorrow, time: "09:00" };
}

export function toDraft(rule: Rule): RuleDraft {
  const weekdays =
    rule.unit === "week" ? rule.weekdays : [weekdayOf(rule.startDate)];
  return {
    ...rule,
    interval: String(rule.interval),
    weekdays,
    weekdayFollows: isOnly(weekdays, rule.startDate),
    endDate: rule.endDate ?? "",
  };
}

const isOnly = (weekdays: Weekday[], date: string) =>
  weekdays.join() === weekdayOf(date);

/** What the fields say, which can still have a `ruleProblem`. */
export function toRule(draft: RuleDraft): Rule {
  const { unit, weekdays, time, startDate } = draft;
  const fields = {
    interval: Number(draft.interval),
    time,
    startDate,
    endDate: draft.endDate || null,
  };
  return unit === "week"
    ? {
        unit,
        weekdays: WEEKDAYS.filter((day) => weekdays.includes(day)),
        ...fields,
      }
    : { unit, ...fields };
}

/**
 * The day of the week goes along with the date, unless others were chosen. The
 * date is empty for a while when it is typed, which changes nothing.
 */
export function changeStartDate(
  draft: RuleDraft,
  startDate: string,
): RuleDraft {
  const follows = draft.weekdayFollows && isDate(startDate);
  return {
    ...draft,
    startDate,
    ...(follows && { weekdays: [weekdayOf(startDate)] }),
  };
}

export function changeWeekdays(
  draft: RuleDraft,
  weekdays: Weekday[],
): RuleDraft {
  const weekdayFollows = isOnly(weekdays, draft.startDate);
  return { ...draft, weekdays, weekdayFollows };
}

/** What a schedule has had, so that only what comes next is shown. */
export type Past = {
  /** Its open task starts here, and nothing comes before that is finished. */
  startAt?: number;
  /** Dates that have a task already. */
  taken: string[];
};

/** The next moments a rule gives, the way the server works them out. */
export function upcoming(
  rule: Rule,
  timeZone: string,
  now: number,
  limit: number,
  { startAt = 0, taken }: Past = { taken: [] },
) {
  const from = Math.max(now + MINUTE, startAt + 1);
  return occurrencesBetween(
    rule,
    timeZone,
    { from, to: Infinity, limit },
    taken,
  );
}

/** For what comes after a schedule's open task, if it has one. */
export function pastOf({ task, takenDates }: Schedule): Past {
  return { startAt: task?.startAt, taken: takenDates };
}

/** For what a new rule gives, which can also move the open task. */
export function pastOfEdit(schedule: Schedule, now: number): Past {
  if (!hasWaitingTask(schedule, now)) return pastOf(schedule);
  const { taskDate, takenDates } = schedule;
  return { taken: takenDates.filter((date) => date !== taskDate) };
}

/** Whether the schedule may still move its task, or take it back. */
export function hasWaitingTask(schedule: Schedule, now: number) {
  const { task, isTaskUntouched } = schedule;
  return task !== null && isTaskUntouched && task.startAt >= now + MINUTE;
}

/**
 * What saving a change to a schedule does, in sentences. `rule` is only given
 * when it is different.
 */
export function editEffects(
  schedule: Schedule,
  change: { content: boolean; rule: Rule | null },
  now: number,
  timeZone: string,
): string[] {
  const { task } = schedule;
  const { content, rule } = change;
  if (!content && !rule) return ["Nothing has changed yet."];
  const problem = rule && ruleProblem(rule);
  if (problem) return [problem];

  const isPaused = schedule.status === "paused";
  const isWaiting = hasWaitingTask(schedule, now);
  const [next] = upcoming(
    rule ?? schedule.rule,
    timeZone,
    now,
    1,
    pastOfEdit(schedule, now),
  );
  const moment = (at: number) => formatMoment(at, now, timeZone);
  const effects: string[] = [];

  if (!task) {
    effects.push(
      "It is paused, so nothing happens until it is resumed.",
      next
        ? `Its next task would then start ${moment(next.at)}.`
        : "Nothing is left before its end date, so it needs a later one first.",
    );
  } else if (!schedule.isTaskUntouched) {
    effects.push(
      `#${task.number} stays as it is, because someone wrote, changed or commented on it.`,
      ...(next ? ["The change starts with the task after it."] : []),
    );
  } else {
    if (content) {
      effects.push(`#${task.number}, its next task, gets the change too.`);
    }
    if (rule && !isWaiting) {
      effects.push(
        `#${task.number} keeps its start time, because that has come already.`,
        ...(next ? ["The task after it follows the new times."] : []),
      );
    } else if (rule && next?.at === task.startAt) {
      effects.push(`#${task.number} still starts ${moment(next.at)}.`);
    } else if (rule && next) {
      effects.push(
        `#${task.number} moves from ${moment(task.startAt)} to ${moment(next.at)}.`,
      );
    } else if (rule) {
      return ["Nothing is left before the end date. Choose a later one."];
    }
  }
  if (task && !isWaiting && !next) {
    effects.push(
      isPaused
        ? "Nothing is left after it, so it needs a later end date before it can be resumed."
        : `No task comes after #${task.number}, so the schedule ends when it is finished.`,
    );
  } else if (task && isPaused) {
    effects.push("No task comes after it until the schedule is resumed.");
  }
  effects.push("Finished tasks don’t change.");
  return effects;
}

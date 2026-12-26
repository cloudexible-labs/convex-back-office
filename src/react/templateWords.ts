import { WEEKDAYS, suggestedRule } from "../recurrence.js";
import type { SuggestedSchedule, Template, Weekday } from "../shared.js";
import { daysWords, ruleWords } from "./rules.js";

/** "Every month on the 3rd at 9:00 AM" */
export const suggestionWords = (suggestion: SuggestedSchedule) =>
  ruleWords(anyRule(suggestion));

/** "Every month on the 3rd" */
export const suggestedDays = (suggestion: SuggestedSchedule) =>
  daysWords(anyRule(suggestion)).replace(/,$/, "");

/** With any day that fits. The words don't have it in them. */
const anyRule = (suggestion: SuggestedSchedule) =>
  suggestedRule(suggestion, 0, "UTC");

/** Whether every word that was typed is in something people see in the list. */
export function matchesText(
  template: Pick<Template, "title" | "summary" | "labels" | "needs">,
  text: string,
) {
  const { title, summary, labels, needs } = template;
  const all = [title, summary, ...labels, ...needs].join("\n").toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .every((word) => all.includes(word));
}

/** A suggested schedule while it is being filled in. */
export type SuggestionDraft = {
  isOn: boolean;
  unit: SuggestedSchedule["unit"];
  interval: string;
  weekdays: Weekday[];
  day: string;
  month: string;
  time: string;
};

export function toSuggestionDraft(
  suggestion: SuggestedSchedule | null,
): SuggestionDraft {
  const start: SuggestionDraft = {
    isOn: suggestion !== null,
    unit: "week",
    interval: "1",
    weekdays: ["mon"],
    day: "1",
    month: "1",
    time: "09:00",
  };
  if (!suggestion) return start;
  const { unit, interval, time } = suggestion;
  return {
    ...start,
    unit,
    interval: String(interval),
    time,
    ...(suggestion.unit === "week" && { weekdays: suggestion.weekdays }),
    ...("day" in suggestion && { day: String(suggestion.day) }),
    ...("month" in suggestion && { month: String(suggestion.month) }),
  };
}

/** What the fields say, which can still have a `suggestionProblem`. */
export function toSuggested(draft: SuggestionDraft): SuggestedSchedule | null {
  if (!draft.isOn) return null;
  const { unit, weekdays, time } = draft;
  const interval = Number(draft.interval);
  const day = Number(draft.day);
  switch (unit) {
    case "day":
      return { unit, interval, time };
    case "week":
      return {
        unit,
        interval,
        weekdays: WEEKDAYS.filter((one) => weekdays.includes(one)),
        time,
      };
    case "month":
      return { unit, interval, day, time };
    case "year":
      return { unit, interval, month: Number(draft.month), day, time };
  }
}

/** A template while it is being written. */
export type TemplateDraft = {
  title: string;
  summary: string;
  description: string;
  labels: string[];
  /** One on each line. */
  needs: string;
  suggestion: SuggestionDraft;
};

export function toTemplateDraft(template: TemplateContent): TemplateDraft {
  const { title, summary, description, labels, needs, schedule } = template;
  return {
    title,
    summary,
    description,
    labels,
    needs: needs.join("\n"),
    suggestion: toSuggestionDraft(schedule),
  };
}

export type TemplateContent = Pick<
  Template,
  "title" | "summary" | "description" | "labels" | "needs" | "schedule"
>;

export const EMPTY: TemplateContent = {
  title: "",
  summary: "",
  description: "",
  labels: [],
  needs: [],
  schedule: null,
};

export function toContent(draft: TemplateDraft): TemplateContent {
  const { title, summary, description, labels, needs, suggestion } = draft;
  return {
    title,
    summary,
    description,
    labels,
    needs: linesOf(needs),
    schedule: toSuggested(suggestion),
  };
}

export const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** What a template and its schedules lose with a file, in sentences. */
export function takeOffEffects(
  /** How many schedules follow it. Absent while that isn't known. */
  followers: number | undefined,
) {
  const text = "The text of the template may still name it.";
  if (followers === undefined || followers === 0) return text;
  const lose =
    followers === 1
      ? "The schedule that follows the template loses it too, and so does its next task, unless someone has touched that."
      : `The ${followers} schedules that follow the template lose it too, and so do their next tasks, unless someone has touched those.`;
  return `${lose} ${text}`;
}

/** What saving a change to a template does, in sentences. */
export function templateEffects(
  changed: Partial<TemplateContent>,
  /** How many schedules follow it. */
  followers: number,
): string[] {
  if (Object.keys(changed).length === 0) return ["Nothing has changed yet."];
  const reaches =
    "title" in changed || "description" in changed || "labels" in changed;
  if (!reaches || followers === 0) {
    return [
      "It counts for what is made from this template from now on.",
      "Tasks and schedules that are there already don’t change.",
    ];
  }
  return [
    followers === 1
      ? "The schedule that follows this template changes too."
      : `The ${followers} schedules that follow this template change too.`,
    `${followers === 1 ? "Its next task" : "The next task of each"} changes now, unless someone has started, edited or commented on it.`,
    "Other tasks that are there already don’t change.",
  ];
}

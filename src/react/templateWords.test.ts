import { expect, test } from "vitest";
import type { SuggestedSchedule } from "../shared.js";
import {
  EMPTY,
  matchesText,
  suggestedDays,
  suggestionWords,
  templateEffects,
  toContent,
  toTemplateDraft,
} from "./templateWords.js";

const time = "09:00";
const suggestions: [SuggestedSchedule, string][] = [
  [{ unit: "day", interval: 1, time }, "Every day"],
  [
    { unit: "week", interval: 2, weekdays: ["mon", "thu"], time },
    "Every 2 weeks on Monday and Thursday",
  ],
  [{ unit: "month", interval: 1, day: 3, time }, "Every month on the 3rd"],
  [
    { unit: "year", interval: 1, month: 2, day: 28, time },
    "Every year on February 28",
  ],
];

test("a suggested schedule reads like any other, but has no dates", () => {
  for (const [suggestion, days] of suggestions) {
    expect(suggestedDays(suggestion)).toBe(days);
    expect(suggestionWords(suggestion).replace(/\s/g, " ")).toMatch(
      new RegExp(`^${days},? at 9:00 AM$`),
    );
  }
});

test("the fields say the same as what they were filled in with", () => {
  for (const [schedule] of [...suggestions, [null]]) {
    const content = {
      ...EMPTY,
      title: "Product update",
      needs: ["Release notes", "Email tool"],
      schedule,
    };
    expect(toContent(toTemplateDraft(content))).toEqual(content);
  }
  const draft = toTemplateDraft(EMPTY);
  const needs = " Release notes \n\nEmail tool\n";
  expect(toContent({ ...draft, needs }).needs).toEqual([
    "Release notes",
    "Email tool",
  ]);
});

test("every word has to be somewhere in what the list shows", () => {
  const template = {
    title: "Weekly numbers",
    summary: "What changed.",
    labels: ["analytics"],
    needs: ["Product analytics (read access)"],
  };
  for (const text of ["", "  ", "WEEKLY", "read numbers", "chang analy"]) {
    expect(matchesText(template, text)).toBe(true);
  }
  expect(matchesText(template, "weekly email")).toBe(false);
});

test("an edit says who else it reaches", () => {
  const first = (changed: object, followers: number) =>
    templateEffects(changed, followers)[0];
  expect(first({}, 2)).toBe("Nothing has changed yet.");
  expect(first({ title: "New" }, 1)).toBe(
    "The schedule that follows this template changes too.",
  );
  expect(first({ labels: [] }, 2)).toBe(
    "The 2 schedules that follow this template change too.",
  );
  // Schedules have none of these.
  const own = "It counts for what is made from this template from now on.";
  expect(first({ needs: [], summary: "", schedule: null }, 2)).toBe(own);
  expect(first({ title: "New" }, 0)).toBe(own);
});

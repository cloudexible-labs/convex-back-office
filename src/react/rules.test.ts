import { expect, test } from "vitest";
import type { Rule, Schedule, TaskCard } from "../shared.js";
import {
  changeStartDate,
  editEffects,
  ruleWords,
  suggestedStart,
  takenDate,
  toDraft,
  toRule,
  upcoming,
} from "./rules.js";

const mondays: Rule = {
  unit: "week",
  interval: 1,
  weekdays: ["mon"],
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null,
};
const words = (rule: Rule) => ruleWords(rule).replace(/\s/g, " ");

test("says how often in plain words", () => {
  const { weekdays: _, ...times } = { ...mondays, weekdays: [] };
  const cases: [Rule, string][] = [
    [{ ...times, unit: "day" }, "Every day at 9:00 AM"],
    [{ ...times, unit: "day", interval: 10 }, "Every 10 days at 9:00 AM"],
    [mondays, "Every week on Monday at 9:00 AM"],
    [
      { ...mondays, interval: 2, weekdays: ["mon", "wed", "sun"] },
      "Every 2 weeks on Monday, Wednesday, and Sunday at 9:00 AM",
    ],
    [
      { ...mondays, weekdays: ["mon", "tue", "wed", "thu", "fri"] },
      "Every week from Monday to Friday at 9:00 AM",
    ],
    [
      {
        ...mondays,
        weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
      },
      "Every day at 9:00 AM",
    ],
    [
      { ...times, unit: "month", startDate: "2027-01-22" },
      "Every month on the 22nd at 9:00 AM",
    ],
    [
      { ...times, unit: "month", interval: 3, startDate: "2027-01-31" },
      "Every 3 months on the 31st, or the last day of a shorter month, at 9:00 AM",
    ],
    [
      { ...times, unit: "year", endDate: "2030-12-31" },
      "Every year on January 4 at 9:00 AM, until Dec 31, 2030",
    ],
  ];
  for (const [rule, expected] of cases) expect(words(rule)).toBe(expected);
});

test("a rule stays the same through the form", () => {
  expect(toRule(toDraft(mondays))).toEqual(mondays);
  // In the order of the week, however they were ticked.
  expect(
    toRule({ ...toDraft(mondays), weekdays: ["fri", "mon"] }),
  ).toMatchObject({ weekdays: ["mon", "fri"] });
});

test("a form starts with tomorrow at nine, there and not here", () => {
  // Already the fifth in Auckland.
  const now = Date.parse("2027-01-04T12:00Z");
  expect(suggestedStart(now, "Pacific/Auckland")).toMatchObject({
    startDate: "2027-01-06",
    time: "09:00",
    weekdays: ["wed"],
  });
});

test("the weekday goes along with the date until others are chosen", () => {
  const draft = toDraft(mondays);
  expect(changeStartDate(draft, "2027-01-06").weekdays).toEqual(["wed"]);
  expect(
    changeStartDate({ ...draft, weekdays: ["mon", "tue"] }, "2027-01-06")
      .weekdays,
  ).toEqual(["mon", "tue"]);
  // Half typed.
  expect(changeStartDate(draft, "").weekdays).toEqual(["mon"]);
});

test("what comes next leaves out what was finished", () => {
  const now = Date.parse("2027-01-01T12:00Z");
  expect(
    upcoming(mondays, "UTC", now, 2, "2027-01-04").map(({ date }) => date),
  ).toEqual(["2027-01-11", "2027-01-18"]);
});

test("the task there is now counts as taken, unless a later one is done", () => {
  const taken = (startAt: string | null, finishedDate: string | null) =>
    takenDate(
      {
        task: startAt && { startAt: Date.parse(startAt) },
        finishedDate,
      } as Schedule,
      "Europe/Paris",
    );
  expect(taken(null, null)).toBeNull();
  expect(taken(null, "2027-01-04")).toBe("2027-01-04");
  expect(taken("2027-01-04T23:30Z", null)).toBe("2027-01-05");
  expect(taken("2027-01-04T08:00Z", "2027-01-11")).toBe("2027-01-11");
  expect(taken("2027-01-18T08:00Z", "2027-01-11")).toBe("2027-01-18");
});

test("says what an edit will do before it is saved", () => {
  const now = Date.parse("2027-01-01T12:00Z");
  const task = {
    number: 12,
    status: "open",
    startAt: Date.parse("2027-01-04T09:00Z"),
  } as TaskCard;
  const schedule = {
    status: "active",
    rule: mondays,
    task,
    isTaskUntouched: true,
    finishedDate: null,
  } as Schedule;
  const effects = (
    change: Partial<Parameters<typeof editEffects>[1]>,
    fields: Partial<Schedule> = {},
    at = now,
  ) =>
    editEffects(
      { ...schedule, ...fields },
      { content: false, rule: null, ...change },
      at,
      "UTC",
    )
      .join(" ")
      .replace(/\s/g, " ");
  const tuesdays: Rule = { ...mondays, weekdays: ["tue"] };

  expect(effects({})).toBe("Nothing has changed yet.");
  expect(effects({ content: true })).toBe(
    "#12, its next task, gets the change too. Finished tasks don’t change.",
  );
  expect(effects({ rule: tuesdays })).toBe(
    "#12 moves from Mon, Jan 4, 9:00 AM to Tue, Jan 5, 9:00 AM. Finished tasks don’t change.",
  );
  // A later end doesn't move anything.
  expect(effects({ rule: { ...mondays, endDate: "2028-01-01" } })).toContain(
    "#12 still starts Mon, Jan 4, 9:00 AM.",
  );
  expect(effects({ rule: tuesdays }, { finishedDate: "2027-01-05" })).toContain(
    "to Tue, Jan 12, 9:00 AM.",
  );
  expect(effects({ content: true }, { isTaskUntouched: false })).toContain(
    "#12 stays as it is",
  );
  const due = Date.parse("2027-01-04T10:00Z");
  expect(effects({ content: true, rule: tuesdays }, {}, due)).toMatch(
    /gets the change too\. #12 keeps its start time/,
  );
  const paused = { status: "paused", task: null } as const;
  expect(effects({ rule: tuesdays }, paused)).toContain(
    "would then start Tue, Jan 5, 9:00 AM.",
  );
  // The same words as the server's, before it has to say them.
  expect(effects({ rule: { ...mondays, weekdays: [] } })).toBe(
    "Choose at least one day of the week.",
  );
  expect(
    effects({ rule: { ...mondays, endDate: "2027-01-04" } }, {}, due),
  ).toBe(
    "#12 keeps its start time, because that has come already. The task after it follows the new times. Finished tasks don’t change.",
  );
  expect(
    effects(
      { rule: { ...mondays, endDate: "2027-01-04" } },
      { finishedDate: "2027-01-04" },
    ),
  ).toBe("Nothing is left before the end date. Choose a later one.");
});

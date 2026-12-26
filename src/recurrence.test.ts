import { describe, expect, test } from "vitest";
import {
  isTimeZone,
  nextOccurrence,
  occurrencesBetween,
  parseMoment,
  ruleProblem,
  suggestedRule,
  suggestionProblem,
  toInstant,
  toLocal,
  toSuggestion,
  toZoned,
} from "./recurrence.js";
import type { Rule, Weekday } from "./shared.js";

const common = {
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null as string | null,
};

function every(
  interval: number,
  unit: "day" | "month" | "year",
  changes: Partial<typeof common> = {},
): Rule {
  return { ...common, ...changes, interval, unit };
}

function weekly(
  interval: number,
  weekdays: Weekday[],
  changes: Partial<typeof common> = {},
): Rule {
  return { ...common, ...changes, interval, unit: "week", weekdays };
}

/** The first few dates from the start of a day on, in UTC. */
function dates(rule: Rule, count: number, from = "2027-01-01") {
  const range = {
    from: Date.parse(from),
    to: Date.parse("9999-12-31"),
    limit: count,
  };
  return occurrencesBetween(rule, "UTC", range).map(({ date }) => date);
}

describe("dates", () => {
  test("every so many days", () => {
    expect(dates(every(1, "day"), 3)).toEqual([
      "2027-01-04",
      "2027-01-05",
      "2027-01-06",
    ]);
    expect(dates(every(10, "day"), 3, "2027-02-01")).toEqual([
      "2027-02-03",
      "2027-02-13",
      "2027-02-23",
    ]);
  });

  test("on weekdays, from the start date on", () => {
    // 6 January 2027 is a Wednesday, so that week has no Monday.
    const rule = weekly(1, ["fri", "mon"], { startDate: "2027-01-06" });
    expect(dates(rule, 4)).toEqual([
      "2027-01-08",
      "2027-01-11",
      "2027-01-15",
      "2027-01-18",
    ]);
  });

  test("every other week, with Sunday as the last day of one", () => {
    const rule = weekly(2, ["mon", "sun"], { startDate: "2027-01-06" });
    expect(dates(rule, 5)).toEqual([
      "2027-01-10",
      "2027-01-18",
      "2027-01-24",
      "2027-02-01",
      "2027-02-07",
    ]);
    // Asked from the middle, in a week that is skipped.
    expect(dates(rule, 2, "2027-01-12")).toEqual(["2027-01-18", "2027-01-24"]);
  });

  test("late in the month, on the last day of shorter ones", () => {
    const rule = every(1, "month", { startDate: "2027-01-31" });
    expect(dates(rule, 5)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
    expect(dates(rule, 2, "2028-02-01")).toEqual(["2028-02-29", "2028-03-31"]);
    expect(
      dates(every(1, "month", { startDate: "2027-01-29" }), 3, "2027-02-01"),
    ).toEqual(["2027-02-28", "2027-03-29", "2027-04-29"]);
    expect(
      dates(every(5, "month", { startDate: "2026-11-30" }), 4, "2026-11-01"),
    ).toEqual(["2026-11-30", "2027-04-30", "2027-09-30", "2028-02-29"]);
  });

  test("on 29 February, and the day before in other years", () => {
    const rule = every(1, "year", { startDate: "2028-02-29" });
    expect(dates(rule, 5)).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
    expect(
      dates(every(3, "year", { startDate: "2020-06-01" }), 2, "2027-01-01"),
    ).toEqual(["2029-06-01", "2032-06-01"]);
  });

  test("up to and with the end date", () => {
    const rule = weekly(1, ["mon"], { endDate: "2027-01-18" });
    expect(dates(rule, 10)).toEqual(["2027-01-04", "2027-01-11", "2027-01-18"]);
    expect(nextOccurrence(rule, "UTC", Date.parse("2027-01-18T09:00Z"))).toBe(
      null,
    );
    // An end date before the first chosen weekday leaves nothing at all.
    expect(dates(weekly(1, ["sun"], { endDate: "2027-01-05" }), 1)).toEqual([]);
  });

  test("the same as counting day by day", () => {
    const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
    const DAY = 86_400_000;
    const start = Date.parse("2027-01-06");
    for (const interval of [1, 2, 3, 7]) {
      const byDay: string[] = [];
      const byWeek: string[] = [];
      for (let n = 0; n < 1000; n++) {
        const day = new Date(start + n * DAY);
        const date = day.toISOString().slice(0, 10);
        if (n % interval === 0) byDay.push(date);
        // The start date is a Wednesday, two days into its week.
        const isWeek = Math.floor((n + 2) / 7) % interval === 0;
        if (isWeek && ["tue", "sat"].includes(names[day.getUTCDay()])) {
          byWeek.push(date);
        }
      }
      const startDate = "2027-01-06";
      for (const from of ["2027-01-01", "2027-03-17", "2028-02-28"]) {
        const expected = (all: string[]) =>
          all.filter((date) => date >= from).slice(0, 20);
        expect(dates(every(interval, "day", { startDate }), 20, from)).toEqual(
          expected(byDay),
        );
        expect(
          dates(weekly(interval, ["sat", "tue"], { startDate }), 20, from),
        ).toEqual(expected(byWeek));
      }
    }
  });
});

describe("the next occurrence", () => {
  const rule = weekly(1, ["mon"]);
  const next = (after: string, taken?: string[]) =>
    nextOccurrence(rule, "UTC", Date.parse(after), taken)?.date;

  test("is after the moment itself", () => {
    expect(next("2027-01-04T08:59:59.999Z")).toBe("2027-01-04");
    expect(next("2027-01-04T09:00Z")).toBe("2027-01-11");
  });

  test("leaves out the dates that are taken, and only those", () => {
    const first = (taken: string[]) => next("2027-01-01T00:00Z", taken);
    expect(first(["2027-01-04"])).toBe("2027-01-11");
    expect(first(["2027-01-11", "2027-01-04"])).toBe("2027-01-18");
    expect(first(["2027-01-11", "2027-01-05"])).toBe("2027-01-04");
  });

  test("is found directly, however far away", () => {
    const daily = every(1, "day", { startDate: "1970-01-01" });
    expect(nextOccurrence(daily, "UTC", Date.UTC(9000, 0))?.date).toBe(
      "9000-01-01",
    );
    const rare = every(365, "year", { startDate: "2027-01-31" });
    expect(nextOccurrence(rare, "UTC", Date.UTC(2027, 1))?.date).toBe(
      "2392-01-31",
    );
    // The calendar stops at the year 9999, and so does every rule.
    expect(nextOccurrence(daily, "UTC", Date.UTC(9999, 11, 31, 9))).toBeNull();
    expect(nextOccurrence(rare, "UTC", Date.UTC(9900, 0))).toBeNull();
  });
});

describe("clock times", () => {
  const PARIS = "Europe/Paris";
  const NEW_YORK = "America/New_York";
  const iso = (rule: Rule, timeZone: string, from: string, limit = 3) =>
    occurrencesBetween(rule, timeZone, {
      from: Date.parse(from),
      to: Date.parse("2100-01-01"),
      limit,
    }).map(({ at }) => new Date(at).toISOString().slice(0, 16));

  test("stay the same when the clocks change", () => {
    // Paris went to summer time on 28 March 2027, and back on 31 October.
    const daily = every(1, "day");
    expect(iso(daily, PARIS, "2027-03-27T00:00Z")).toEqual([
      "2027-03-27T08:00",
      "2027-03-28T07:00",
      "2027-03-29T07:00",
    ]);
    expect(iso(daily, PARIS, "2027-10-30T00:00Z")).toEqual([
      "2027-10-30T07:00",
      "2027-10-31T08:00",
      "2027-11-01T08:00",
    ]);
  });

  test("that are skipped move along with the clocks", () => {
    // In New York, 2:00 became 3:00 on 14 March 2027.
    const daily = every(1, "day", { time: "02:30" });
    expect(iso(daily, NEW_YORK, "2027-03-13T00:00Z")).toEqual([
      "2027-03-13T07:30",
      "2027-03-14T07:30", // 3:30 in New York
      "2027-03-15T06:30",
    ]);
    expect(
      toLocal(toInstant("2027-03-14", "02:30", NEW_YORK), NEW_YORK),
    ).toEqual({ date: "2027-03-14", time: "03:30" });
  });

  test("that come twice mean the first one, and only once", () => {
    // In New York, 2:00 became 1:00 again on 7 November 2027.
    const daily = every(1, "day", { time: "01:30" });
    expect(iso(daily, NEW_YORK, "2027-11-06T00:00Z")).toEqual([
      "2027-11-06T05:30",
      "2027-11-07T05:30",
      "2027-11-08T06:30",
    ]);
    // Between the two, the next one is tomorrow.
    expect(iso(daily, NEW_YORK, "2027-11-07T06:00Z", 1)).toEqual([
      "2027-11-08T06:30",
    ]);
  });

  test("at midnight, where that is what the clocks skip", () => {
    // In Santiago, midnight on 5 September 2027 was 1:00.
    const daily = every(1, "day", { time: "00:00" });
    const found = iso(daily, "America/Santiago", "2027-09-04T00:00Z");
    expect(found).toEqual([
      "2027-09-04T04:00",
      "2027-09-05T04:00",
      "2027-09-06T03:00",
    ]);
  });

  test("are right in time zones far from UTC", () => {
    const daily = every(1, "day");
    expect(iso(daily, "Pacific/Kiritimati", "2027-02-01T00:00Z", 1)).toEqual([
      "2027-02-01T19:00", // 2 February there
    ]);
    expect(iso(daily, "Pacific/Pago_Pago", "2027-02-01T00:00Z", 1)).toEqual([
      "2027-02-01T20:00",
    ]);
    expect(iso(daily, "Asia/Kathmandu", "2027-02-01T00:00Z", 1)).toEqual([
      "2027-02-01T03:15",
    ]);
  });

  test("survive a round trip on every hour of a year", () => {
    const HOUR = 3_600_000;
    for (const timeZone of [PARIS, NEW_YORK, "Australia/Lord_Howe"]) {
      let differences = 0;
      for (let n = 0; n < 365 * 24; n++) {
        const at = Date.UTC(2027, 0) + n * HOUR;
        const { date, time } = toLocal(at, timeZone);
        if (toInstant(date, time, timeZone) !== at) differences++;
      }
      // Only the hour that comes twice, which means the first one.
      expect(differences).toBe(1);
    }
  });
});

test("a time zone is a name, not an offset", () => {
  for (const name of ["UTC", "Europe/Paris", "Asia/Kolkata"]) {
    expect(isTimeZone(name)).toBe(true);
  }
  for (const name of ["", "+01:00", "-05", "Mars/Olympus", "Europe/Paris "]) {
    expect(isTimeZone(name)).toBe(false);
  }
});

test("a rule that makes no sense says why, and has no occurrences", () => {
  const wrong: [Rule, string][] = [
    [every(0, "day"), "Repeat every 1 to 365 days."],
    [every(NaN, "day"), "Repeat every 1 to 365 days."],
    [every(1.5, "month"), "Repeat every 1 to 365 months."],
    [every(366, "year"), "Repeat every 1 to 365 years."],
    [weekly(1, []), "Choose at least one day of the week."],
    [every(1, "day", { time: "24:00" }), "Choose a time, such as 09:00."],
    [every(1, "day", { time: "9:00" }), "Choose a time, such as 09:00."],
    [every(1, "day", { startDate: "" }), "Choose a valid start date."],
    [
      every(1, "day", { startDate: "2027-02-29" }),
      "Choose a valid start date.",
    ],
    [
      every(1, "day", { startDate: "1969-12-31" }),
      "Choose a valid start date.",
    ],
    [every(1, "day", { endDate: "2027-13-01" }), "Choose a valid end date."],
    [
      every(1, "day", { endDate: "2027-01-03" }),
      "The end date can’t be before the start date.",
    ],
  ];
  for (const [rule, problem] of wrong) {
    expect(ruleProblem(rule)).toBe(problem);
    expect(nextOccurrence(rule, "UTC", 0)).toBeNull();
  }
  expect(ruleProblem(every(1, "day", { endDate: "2027-01-04" }))).toBeNull();
});

test("a moment is written with its offset, and read back the same", () => {
  const moment = Date.UTC(2027, 0, 4, 8, 30);
  for (const [zone, text] of [
    ["UTC", "2027-01-04T08:30+00:00"],
    ["Europe/Paris", "2027-01-04T09:30+01:00"],
    ["America/St_Johns", "2027-01-04T05:00-03:30"],
    ["Asia/Kathmandu", "2027-01-04T14:15+05:45"],
  ]) {
    expect(toZoned(moment, zone)).toBe(text);
    // Whatever the time zone it is read in.
    expect(parseMoment(text, "Asia/Tokyo")).toBe(moment);
  }
  expect(toZoned(Date.UTC(2027, 6, 4, 8), "Europe/Paris")).toBe(
    "2027-07-04T10:00+02:00",
  );
});

test("a time without an offset is on a clock in the time zone", () => {
  const paris = (text: string) => parseMoment(text, "Europe/Paris");
  const nine = Date.UTC(2027, 0, 4, 8);
  expect(paris("2027-01-04T09:00")).toBe(nine);
  expect(paris(" 2027-01-04 09:00:00 ")).toBe(nine);
  expect(paris("2027-01-04T08:00:00.000Z")).toBe(nine);
  expect(paris("2027-01-04")).toBe(Date.UTC(2027, 0, 3, 23));
  for (const text of [
    "tomorrow",
    "",
    "2027-02-30",
    "2027-01-04T25:00",
    "2027-01-04T09:00+99:99",
    "2027-01-04T9:00",
    "1767513600000",
  ]) {
    expect(paris(text)).toBeNull();
  }
});

describe("a suggested schedule", () => {
  // A Friday, in summer time.
  const now = Date.parse("2027-04-30T08:30Z");
  const startOf = (
    suggestion: Parameters<typeof suggestedRule>[0],
    timeZone = "UTC",
  ) => suggestedRule(suggestion, now, timeZone).startDate;
  const day = { unit: "day" as const, interval: 3, time: "09:00" };

  test("starts at the first moment that fits after now", () => {
    expect(startOf(day)).toBe("2027-04-30");
    // It is 10:30 there.
    expect(startOf(day, "Europe/Paris")).toBe("2027-05-01");
    expect(startOf({ ...day, time: "08:30" })).toBe("2027-05-01");
    const week = { ...day, unit: "week" as const };
    expect(startOf({ ...week, weekdays: ["fri"] })).toBe("2027-04-30");
    expect(startOf({ ...week, weekdays: ["mon", "thu"] })).toBe("2027-05-03");
    expect(startOf({ ...day, unit: "month", day: 31 })).toBe("2027-05-31");
    expect(startOf({ ...day, unit: "month", day: 3 })).toBe("2027-05-03");
    expect(startOf({ ...day, unit: "year", month: 2, day: 29 })).toBe(
      "2028-02-29",
    );
  });

  test("that can't be right is told, and never searched for", () => {
    const wrong = { ...day, unit: "year" as const, month: 2, day: 30 };
    expect(suggestionProblem(wrong)).toContain("day of the month");
    expect(suggestedRule(wrong, now, "UTC").unit).toBe("year");
    expect(suggestionProblem({ ...day, interval: 0 })).toContain("Repeat");
    expect(suggestionProblem(day)).toBeNull();
  });

  test("says the same as the rule it was made from", () => {
    for (const rule of [
      every(2, "day"),
      weekly(2, ["mon", "fri"]),
      every(1, "month"),
      every(1, "year"),
    ]) {
      expect(suggestedRule(toSuggestion(rule), 0, "UTC")).toEqual({
        ...rule,
        startDate: expect.any(String),
      });
      // The Monday before the rule starts.
      const before = Date.parse("2026-12-28T10:00Z");
      const { startDate } = suggestedRule(toSuggestion(rule), before, "UTC");
      if (rule.unit === "month" || rule.unit === "year") {
        expect(startDate).toBe(rule.startDate);
      }
    }
  });
});

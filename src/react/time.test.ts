import { expect, test } from "vitest";
import { timeAgo } from "./time.js";

test("says how long ago in plain words", () => {
  const now = Date.UTC(2026, 5, 15, 12);
  const minute = 60_000;
  const day = 24 * 60 * minute;
  expect(timeAgo(now + minute, now)).toBe("just now");
  expect(timeAgo(now - 5 * minute, now)).toBe("5 minutes ago");
  expect(timeAgo(now - 3 * 60 * minute, now)).toBe("3 hours ago");
  expect(timeAgo(now - day, now)).toBe("yesterday");
  expect(timeAgo(now - 60 * day, now)).toBe("Apr 16, 2026");
});

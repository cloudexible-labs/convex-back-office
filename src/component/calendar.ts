import { v } from "convex/values";
import { occurrencesBetween } from "../recurrence.js";
import { LIMITS, vCalendar } from "../shared.js";
import { query } from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { currentTask, takenDates, withStatus } from "./helpers/schedules.js";
import { currentTimeZone } from "./helpers/settings.js";
import { peopleLoader, requireStaff } from "./helpers/staff.js";
import { isInstant, toCard } from "./helpers/tasks.js";

const DAY = 24 * 60 * 60 * 1000;

/** Tasks that start in a range, and what schedules will add to it. */
export const get = query({
  args: {
    userId: v.string(),
    /** The first moment in the range. */
    from: v.number(),
    /** The first moment after it. */
    to: v.number(),
    /** The reader's clock, as an answer that reads its own would go stale. */
    now: v.number(),
  },
  returns: vCalendar,
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const { from, to, now } = args;
    if (![from, to, now].every(isInstant) || from >= to) {
      fail("invalid", "Choose a valid range of days.");
    }
    if (to - from > LIMITS.calendarDays * DAY) {
      fail(
        "invalid",
        `The calendar shows at most ${LIMITS.calendarDays} days at once.`,
      );
    }
    const limit = LIMITS.calendarItems;
    const person = peopleLoader(ctx);

    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_startAt", (q) =>
        q.eq("archivedAt", undefined).gte("startAt", from).lt("startAt", to),
      )
      .take(limit + 1);

    const timeZone = await currentTimeZone(ctx);
    const schedules = await withStatus(ctx, "active").take(LIMITS.schedules);
    const coming = await Promise.all(
      schedules.map(async (schedule) => {
        const task = await currentTask(ctx, schedule);
        const assignee =
          schedule.assigneeId && (await person(schedule.assigneeId));
        return occurrencesBetween(
          schedule.rule,
          timeZone,
          {
            // What has been missed by now won't become a task any more, and
            // nothing comes before the open task has started.
            from: Math.max(from, now + 1, (task?.startAt ?? 0) + 1),
            to,
            limit: limit + 1,
          },
          await takenDates(ctx, schedule._id, now),
        ).map(({ at }) => ({
          scheduleId: schedule._id,
          startAt: at,
          title: schedule.title,
          labels: schedule.labels,
          assignee: assignee && !assignee.removed ? assignee : null,
        }));
      }),
    );
    const occurrences = coming.flat().sort((a, b) => a.startAt - b.startAt);

    return {
      tasks: await Promise.all(
        tasks.slice(0, limit).map((task) => toCard(ctx, task, person)),
      ),
      occurrences: occurrences.slice(0, limit),
      hasMore: tasks.length > limit || occurrences.length > limit,
    };
  },
});

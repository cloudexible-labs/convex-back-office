import { v } from "convex/values";
import { isTimeZone, toInstant } from "../recurrence.js";
import { LIMITS, vActor, vSettings } from "../shared.js";
import { mutation, query } from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { currentTask, isWaiting } from "./helpers/schedules.js";
import { currentTimeZone, settingsRow } from "./helpers/settings.js";
import { requireOwner, requireStaff } from "./helpers/staff.js";
import { changeTask } from "./helpers/tasks.js";

export const get = query({
  args: { userId: v.string() },
  returns: vSettings,
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    return {
      timeZone: await currentTimeZone(ctx),
      isTimeZoneSet: (await settingsRow(ctx)) !== null,
    };
  },
});

/**
 * Sets the time zone for everyone. Schedules keep their clock times, and so do
 * their next tasks while nobody has touched them. Any other task keeps the
 * moment it starts, and is shown at another time.
 */
export const setTimeZone = mutation({
  args: { actor: vActor, timeZone: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireOwner(ctx, args.actor);
    const { timeZone } = args;
    if (!isTimeZone(timeZone)) {
      fail("invalid", "Choose a time zone, such as Europe/Paris.");
    }
    const row = await settingsRow(ctx);
    if (row) await ctx.db.patch("settings", row._id, { timeZone });
    else await ctx.db.insert("settings", { timeZone });

    // One that is paused or has ended has no task that could still move.
    const schedules = await ctx.db
      .query("schedules")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .take(LIMITS.schedules);
    for (const schedule of schedules) {
      const task = await currentTask(ctx, schedule);
      if (!task?.occurrence || !(await isWaiting(ctx, task))) continue;
      await changeTask(
        ctx,
        { staffId: staff._id, via: args.actor.via, fromSchedule: true },
        task,
        {
          startAt: toInstant(
            task.occurrence.date,
            schedule.rule.time,
            timeZone,
          ),
        },
      );
    }
    return null;
  },
});

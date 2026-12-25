import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import {
  WEEKDAYS,
  nextOccurrence,
  ruleProblem,
  toLocal,
} from "../recurrence.js";
import {
  LIMITS,
  vActor,
  vRule,
  vSchedule,
  vScheduleCard,
  vTaskCard,
  type Rule,
  type ScheduleCard,
} from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import {
  addNextTask,
  contentFor,
  currentTask,
  deleteTask,
  hasRoom,
  isUntouched,
  isWaiting,
  nextAfterNow,
  withStatus,
} from "./helpers/schedules.js";
import { currentTimeZone } from "./helpers/settings.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import {
  changeTask,
  descriptionOf,
  limitPage,
  requireTask,
  setDescription,
  toCard,
  validAssignee,
  validLabels,
  validTitle,
} from "./helpers/tasks.js";

/** Every schedule that hasn't ended: active ones by title, then paused ones. */
export const list = query({
  args: { userId: v.string() },
  returns: v.array(vScheduleCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    const byTitle = (a: Doc<"schedules">, b: Doc<"schedules">) =>
      a.title.localeCompare(b.title);
    // Complete, because `create` keeps both together under the limit.
    const active = await withStatus(ctx, "active").take(LIMITS.schedules);
    const paused = await withStatus(ctx, "paused").take(LIMITS.schedules);
    return await Promise.all(
      [...active.sort(byTitle), ...paused.sort(byTitle)].map((schedule) =>
        toScheduleCard(ctx, schedule, person),
      ),
    );
  },
});

/** Schedules that have ended, newest first. */
export const ended = query({
  args: { userId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vScheduleCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    const result = await withStatus(ctx, "ended")
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map((schedule) => toScheduleCard(ctx, schedule, person)),
      ),
    };
  },
});

/** The schedule with this id, ended or not, or null. */
export const get = query({
  args: { userId: v.string(), scheduleId: v.string() },
  returns: v.nullable(vSchedule),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const id = ctx.db.normalizeId("schedules", args.scheduleId);
    const schedule = id && (await ctx.db.get("schedules", id));
    if (!schedule) return null;
    const task = await currentTask(ctx, schedule);
    // Without a clock, which a query shouldn't read. Only dates that are still
    // to come matter, and nobody finishes this many ahead of time.
    const latest = await ctx.db
      .query("tasks")
      .withIndex("by_occurrence", (q) =>
        q.eq("occurrence.scheduleId", schedule._id),
      )
      .order("desc")
      .take(LIMITS.page);
    return {
      ...(await toScheduleCard(ctx, schedule, peopleLoader(ctx))),
      description: await descriptionOf(ctx, schedule._id),
      isTaskUntouched: task !== null && (await isUntouched(ctx, task)),
      taskDate: task?.occurrence?.date ?? null,
      takenDates: latest.flatMap(({ occurrence }) => occurrence?.date ?? []),
    };
  },
});

/** Every task a schedule has had, newest first, archived ones included. */
export const tasks = query({
  args: {
    userId: v.string(),
    scheduleId: v.string(),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(vTaskCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const { _id } = await requireSchedule(ctx, args.scheduleId);
    const person = peopleLoader(ctx);
    const result = await ctx.db
      .query("tasks")
      .withIndex("by_schedule", (q) => q.eq("occurrence.scheduleId", _id))
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map((task) => toCard(ctx, task, person)),
      ),
    };
  },
});

/** Adds a schedule and its first task. */
export const create = mutation({
  args: {
    actor: vActor,
    title: v.string(),
    description: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    assigneeId: v.optional(v.nullable(v.string())),
    rule: vRule,
    /** An unfinished task to repeat. It becomes the first, just as it is. */
    taskId: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    if (!(await hasRoom(ctx))) {
      fail(
        "conflict",
        `There can be at most ${LIMITS.schedules} schedules. End one first.`,
      );
    }
    const id = await ctx.db.insert("schedules", {
      status: "active",
      title: validTitle(args.title),
      labels: validLabels(args.labels ?? []),
      assigneeId:
        (await validAssignee(ctx, args.assigneeId ?? null)) ?? undefined,
      rule: validRule(args.rule),
      createdBy: staff._id,
    });
    if (args.description) await setDescription(ctx, id, args.description);
    const schedule = await requireSchedule(ctx, id);
    if (args.taskId !== undefined) {
      await adoptTask(ctx, schedule, args.taskId);
      return id;
    }
    const isAdded = await addNextTask(ctx, schedule, {
      staffId: staff._id,
      via: args.actor.via,
      fromSchedule: true,
    });
    if (!isAdded) failWithoutNext();
    return id;
  },
});

/**
 * Changes the fields that are given. The schedule's open task changes along
 * while nobody has touched it, and also moves while its time hasn't come.
 */
export const update = mutation({
  args: {
    actor: vActor,
    scheduleId: v.string(),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    /** Null for nobody. */
    assigneeId: v.optional(v.nullable(v.string())),
    rule: v.optional(vRule),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const before = await requireRunning(ctx, args.scheduleId);
    const { assigneeId } = args;
    await ctx.db.patch("schedules", before._id, {
      ...(args.title !== undefined && { title: validTitle(args.title) }),
      ...(args.labels && { labels: validLabels(args.labels) }),
      ...(args.rule && { rule: validRule(args.rule) }),
      // Someone who was removed may stay, so the rest can still be changed.
      ...(assigneeId !== undefined &&
        assigneeId !== before.assigneeId && {
          assigneeId: (await validAssignee(ctx, assigneeId)) ?? undefined,
        }),
    });
    if (args.description !== undefined) {
      await setDescription(ctx, before._id, args.description);
    }

    const schedule = await requireSchedule(ctx, before._id);
    const task = await currentTask(ctx, schedule);
    if (!task || !(await isUntouched(ctx, task))) return null;
    const by = {
      staffId: staff._id,
      via: args.actor.via,
      fromSchedule: true as const,
    };
    await changeTask(ctx, by, task, await contentFor(ctx, schedule));
    if (args.rule && (await isWaiting(ctx, task))) {
      const next = await nextAfterNow(ctx, schedule, task);
      if (!next) failWithoutNext();
      await ctx.db.patch("tasks", task._id, {
        occurrence: { scheduleId: schedule._id, date: next.date },
      });
      await changeTask(ctx, by, task, { startAt: next.at });
    }
    return null;
  },
});

/** Stops making tasks until it is resumed. */
export const pause = mutation({
  args: { actor: vActor, scheduleId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actor);
    const schedule = await requireRunning(ctx, args.scheduleId);
    if (schedule.status === "active") await stop(ctx, schedule, "paused");
    return null;
  },
});

/** Goes on from the first occurrence that is still to come. */
export const resume = mutation({
  args: { actor: vActor, scheduleId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actor);
    const schedule = await requireRunning(ctx, args.scheduleId);
    if (schedule.status === "active") return null;
    await ctx.db.patch("schedules", schedule._id, { status: "active" });
    // A task from before the pause may still need to be finished first.
    if (!schedule.taskId && !(await addNextTask(ctx, schedule))) {
      failWithoutNext();
    }
    return null;
  },
});

/** Stops making tasks for good. */
export const end = mutation({
  args: { actor: vActor, scheduleId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actor);
    const schedule = await requireSchedule(ctx, args.scheduleId);
    if (schedule.status !== "ended") await stop(ctx, schedule, "ended");
    return null;
  },
});

/** Makes a task that someone wrote the first one of a new schedule. */
async function adoptTask(
  ctx: MutationCtx,
  schedule: Doc<"schedules">,
  taskId: string,
) {
  const task = await requireTask(ctx, taskId);
  const old =
    task.occurrence &&
    (await ctx.db.get("schedules", task.occurrence.scheduleId));
  if (old && old.status !== "ended") {
    fail("conflict", "This task repeats already.");
  }
  if (task.status === "done") {
    fail("conflict", "This task is done. Only an unfinished one can repeat.");
  }
  const timeZone = await currentTimeZone(ctx);
  const { date } = toLocal(task.startAt, timeZone);
  const start = Math.max(Date.now(), task.startAt);
  if (!nextOccurrence(schedule.rule, timeZone, start, [date])) {
    failWithoutNext();
  }
  if (old?.taskId === task._id) {
    await ctx.db.patch("schedules", old._id, { taskId: undefined });
  }
  await ctx.db.patch("tasks", task._id, {
    occurrence: { scheduleId: schedule._id, date },
  });
  await ctx.db.patch("schedules", schedule._id, { taskId: task._id });
}

/** Takes back the next task, unless someone touched it or it is due. */
async function stop(
  ctx: MutationCtx,
  schedule: Doc<"schedules">,
  status: "paused" | "ended",
) {
  await ctx.db.patch("schedules", schedule._id, { status });
  const task = await currentTask(ctx, schedule);
  if (task && (await isWaiting(ctx, task))) {
    await deleteTask(ctx, task);
    await ctx.db.patch("schedules", schedule._id, { taskId: undefined });
  }
}

async function requireSchedule(ctx: QueryCtx, scheduleId: string) {
  const id = ctx.db.normalizeId("schedules", scheduleId);
  const schedule = id && (await ctx.db.get("schedules", id));
  if (!schedule) fail("not_found", "That schedule doesn’t exist.");
  return schedule;
}

/** A schedule that hasn't ended. */
async function requireRunning(ctx: QueryCtx, scheduleId: string) {
  const schedule = await requireSchedule(ctx, scheduleId);
  if (schedule.status === "ended") {
    fail("conflict", "This schedule has ended. Create a new one instead.");
  }
  return schedule;
}

function failWithoutNext(): never {
  fail("invalid", "Nothing is left before the end date. Choose a later one.");
}

function validRule(rule: Rule): Rule {
  const problem = ruleProblem(rule);
  if (problem) fail("invalid", problem);
  if (rule.unit !== "week") return rule;
  // In order, and each of them once.
  const weekdays = WEEKDAYS.filter((day) => rule.weekdays.includes(day));
  return { ...rule, weekdays };
}

async function toScheduleCard(
  ctx: QueryCtx,
  schedule: Doc<"schedules">,
  person: ReturnType<typeof peopleLoader>,
): Promise<ScheduleCard> {
  const task = await currentTask(ctx, schedule);
  return {
    id: schedule._id,
    title: schedule.title,
    status: schedule.status,
    labels: schedule.labels,
    assignee: schedule.assigneeId ? await person(schedule.assigneeId) : null,
    rule: schedule.rule,
    task: task && (await toCard(ctx, task, person)),
    createdBy: await person(schedule.createdBy),
    createdAt: schedule._creationTime,
  };
}

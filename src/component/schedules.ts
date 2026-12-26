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
  changeNextTask,
  currentTask,
  deleteTask,
  hasRoom,
  isUntouched,
  isWaiting,
  nextAfterNow,
  templateOf,
  toScheduleCard,
  withStatus,
} from "./helpers/schedules.js";
import { toStartingFiles } from "./helpers/files.js";
import { currentTimeZone } from "./helpers/settings.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import { setStartingFiles, startingFilesOf } from "./helpers/startingFiles.js";
import {
  addEvent,
  changeTask,
  descriptionOf,
  limitPage,
  madeFromOf,
  requireTask,
  setDescription,
  toCard,
  validAssignee,
  validLabels,
  validTitle,
  type Author,
} from "./helpers/tasks.js";
import { requireTemplate, templateContent } from "./helpers/templates.js";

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
    const person = peopleLoader(ctx);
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
      ...(await toScheduleCard(ctx, schedule, person)),
      description: await descriptionOf(ctx, schedule._id),
      startingFiles: await toStartingFiles(ctx, schedule._id, person),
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

/**
 * Adds a schedule and its first task. With a template it follows that one, or
 * when it is given any words of its own, it only starts out with the rest. With
 * both a template and a task, the template counts from the next task on.
 */
export const create = mutation({
  args: {
    actor: vActor,
    /** Needed without a template. */
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    assigneeId: v.optional(v.nullable(v.string())),
    rule: vRule,
    templateId: v.optional(v.string()),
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
    const { title, labels, description } = args;
    const template =
      args.templateId === undefined
        ? undefined
        : await requireTemplate(ctx, args.templateId);
    const given = template && (await templateContent(ctx, template));
    const hasOwnWords = [title, labels, description].some(
      (words) => words !== undefined,
    );
    const id = await ctx.db.insert("schedules", {
      status: "active",
      title: validTitle(title ?? given?.title ?? ""),
      labels: validLabels(labels ?? given?.labels ?? []),
      templateId: hasOwnWords ? undefined : template?._id,
      madeFrom: template && { id: template._id, title: template.title },
      assigneeId:
        (await validAssignee(ctx, args.assigneeId ?? null)) ?? undefined,
      rule: validRule(args.rule),
      createdBy: staff._id,
    });
    const body = description ?? given?.description;
    if (body) await setDescription(ctx, id, body);
    if (given) await setStartingFiles(ctx, id, given.startingFiles);
    const by = { staffId: staff._id, via: args.actor.via };
    if (args.taskId !== undefined) {
      const task = await requireTask(ctx, args.taskId);
      if (!template) {
        // The next ones start from the same as this one.
        await setStartingFiles(ctx, id, await startingFilesOf(ctx, task._id));
        const madeFrom = await madeFromOf(ctx, task._id);
        await ctx.db.patch("schedules", id, { madeFrom });
      }
      await adoptTask(ctx, by, await requireSchedule(ctx, id), task);
      return id;
    }
    const isAdded = await addNextTask(ctx, await requireSchedule(ctx, id), {
      ...by,
      fromSchedule: true,
    });
    if (!isAdded) failWithoutNext();
    return id;
  },
});

/**
 * Changes the fields that are given. The schedule's open task changes along
 * while nobody has touched it, and also moves while its time hasn't come.
 *
 * One that follows a template has no words of its own to change. It keeps what
 * it has when it stops following.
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
    /** Null to stop following its template. */
    templateId: v.optional(v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const before = await requireRunning(ctx, args.scheduleId);
    const { assigneeId } = args;
    if (args.templateId === undefined && (await templateOf(ctx, before))) {
      await checkSameWords(ctx, before, args);
    }
    await ctx.db.patch("schedules", before._id, {
      ...(args.templateId === null && { templateId: undefined }),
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

    const by = {
      staffId: staff._id,
      via: args.actor.via,
      fromSchedule: true as const,
    };
    const task = await changeNextTask(ctx, by, before._id);
    if (task && args.rule && (await isWaiting(ctx, task))) {
      const schedule = await requireSchedule(ctx, before._id);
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

/** Refuses words other than those of the template that a schedule follows. */
async function checkSameWords(
  ctx: QueryCtx,
  schedule: Doc<"schedules">,
  words: { title?: string; description?: string; labels?: string[] },
) {
  const { title, description, labels } = words;
  const isSame =
    (title === undefined || validTitle(title) === schedule.title) &&
    (description === undefined ||
      description === (await descriptionOf(ctx, schedule._id))) &&
    (labels === undefined ||
      validLabels(labels).join("\n") === schedule.labels.join("\n"));
  if (!isSame) {
    fail(
      "conflict",
      "This schedule follows a template, and takes its title, description and labels from there. Change the template, or stop following it first.",
    );
  }
}

/** Makes a task that someone wrote the first one of a new schedule. */
async function adoptTask(
  ctx: MutationCtx,
  by: Author,
  schedule: Doc<"schedules">,
  task: Doc<"tasks">,
) {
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
  // It also counts as touched by this, so it keeps its words when the schedule
  // or its template changes. An old schedule may have made it untouched.
  await addEvent(ctx, by, task._id, { type: "repeated" });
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

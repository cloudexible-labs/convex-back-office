import { nextOccurrence } from "../../recurrence.js";
import {
  LIMITS,
  type ScheduleCard,
  type ScheduleStatus,
} from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { forgetAgentWork } from "./news.js";
import { currentTimeZone } from "./settings.js";
import type { peopleLoader } from "./staff.js";
import { setStartingFiles, startingFilesOf } from "./startingFiles.js";
import {
  changeTask,
  descriptionOf,
  descriptionRow,
  insertTask,
  setDescription,
  toCard,
  type Author,
  type TaskContent,
} from "./tasks.js";
import { templateContent } from "./templates.js";

// A schedule needs no background job. Its next task is made in the same
// mutation that finishes the one before it, so two people finishing it at once
// can't make two, and a missed task has nothing pile up behind it.

/** The schedule's unfinished task, or null. */
export async function currentTask(ctx: QueryCtx, schedule: Doc<"schedules">) {
  return schedule.taskId ? await ctx.db.get("tasks", schedule.taskId) : null;
}

export function withStatus(ctx: QueryCtx, status: ScheduleStatus) {
  return ctx.db
    .query("schedules")
    .withIndex("by_status", (q) => q.eq("status", status));
}

/** Whether one more schedule can run. Paused ones may be resumed any time. */
export async function hasRoom(ctx: QueryCtx) {
  const active = await withStatus(ctx, "active").take(LIMITS.schedules);
  const paused = await withStatus(ctx, "paused").take(LIMITS.schedules);
  return active.length + paused.length < LIMITS.schedules;
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The dates still to come that have a task already, finished early or not. None
 * of them comes again, whatever the rule is now.
 */
export async function takenDates(
  ctx: QueryCtx,
  scheduleId: Id<"schedules">,
  now: number,
) {
  // Two days back, which is early enough in every time zone.
  const from = new Date(Math.max(0, now - 2 * DAY)).toISOString().slice(0, 10);
  const tasks = ctx.db
    .query("tasks")
    .withIndex("by_occurrence", (q) =>
      q.eq("occurrence.scheduleId", scheduleId).gte("occurrence.date", from),
    );
  const dates = new Set<string>();
  for await (const { occurrence } of tasks) {
    if (occurrence) dates.add(occurrence.date);
  }
  return dates;
}

/** When the schedule's next task would start, or null when none are left. */
export async function nextAfterNow(
  ctx: QueryCtx,
  schedule: Doc<"schedules">,
  /** A task that is still to be moved, and so can also stay on its date. */
  moving?: Doc<"tasks">,
) {
  const now = Date.now();
  const taken = await takenDates(ctx, schedule._id, now);
  if (moving?.occurrence) taken.delete(moving.occurrence.date);
  return nextOccurrence(schedule.rule, await currentTimeZone(ctx), now, taken);
}

/** Makes the next task. False when the schedule has no occurrences left. */
export async function addNextTask(
  ctx: MutationCtx,
  schedule: Doc<"schedules">,
  by: Author = {
    staffId: schedule.createdBy,
    via: "app",
    fromSchedule: true,
  },
) {
  const next = await nextAfterNow(ctx, schedule);
  if (!next) return false;
  const task = {
    ...(await contentFor(ctx, schedule)),
    status: "open" as const,
    startAt: next.at,
    occurrence: { scheduleId: schedule._id, date: next.date },
  };
  const { id: taskId } = await insertTask(ctx, by, task, schedule.madeFrom);
  await ctx.db.patch("schedules", schedule._id, { taskId });
  return true;
}

/** What the schedule's task says when nobody has changed it. */
export async function contentFor(
  ctx: QueryCtx,
  schedule: Doc<"schedules">,
): Promise<Omit<TaskContent, "startAt">> {
  const assignee =
    schedule.assigneeId && (await ctx.db.get("staff", schedule.assigneeId));
  return {
    title: schedule.title,
    description: await descriptionOf(ctx, schedule._id),
    labels: schedule.labels,
    // Work for someone who was removed is better seen to be nobody's.
    assigneeId: assignee?.status === "active" ? assignee._id : null,
    startingFiles: await startingFilesOf(ctx, schedule._id),
  };
}

/** The template that a schedule follows, or null. */
export async function templateOf(ctx: QueryCtx, schedule: Doc<"schedules">) {
  return schedule.templateId && schedule.status !== "ended"
    ? await ctx.db.get("templates", schedule.templateId)
    : null;
}

/** Makes a schedule say what its template says by now. */
async function takeOver(
  ctx: MutationCtx,
  schedule: Doc<"schedules">,
  template: Doc<"templates">,
  content: Awaited<ReturnType<typeof templateContent>>,
) {
  const { title, labels, description, startingFiles } = content;
  const madeFrom = { id: template._id, title };
  await ctx.db.patch("schedules", schedule._id, { title, labels, madeFrom });
  await setDescription(ctx, schedule._id, description);
  await setStartingFiles(ctx, schedule._id, startingFiles);
}

/**
 * After any change to a template or its files: on to the schedules that follow
 * it, and to their next tasks while nobody has touched those.
 */
export async function updateFollowers(
  ctx: MutationCtx,
  by: Author,
  templateId: Id<"templates">,
) {
  const template = await ctx.db.get("templates", templateId);
  if (!template) return;
  const content = await templateContent(ctx, template);
  for (const schedule of await followersOf(ctx, templateId)) {
    await takeOver(ctx, schedule, template, content);
    await changeNextTask(ctx, by, schedule._id);
  }
}

/** The schedules that follow a template. Those that have ended don't. */
export async function followersOf(ctx: QueryCtx, templateId: Id<"templates">) {
  const having = (status: ScheduleStatus) =>
    ctx.db
      .query("schedules")
      .withIndex("by_templateId", (q) =>
        q.eq("templateId", templateId).eq("status", status),
      )
      .take(LIMITS.schedules);
  return [...(await having("active")), ...(await having("paused"))];
}

/**
 * Gives the schedule's unfinished task what the schedule says now. Returns the
 * task, or null when there is none or someone has touched it.
 */
export async function changeNextTask(
  ctx: MutationCtx,
  by: Author,
  scheduleId: Id<"schedules">,
) {
  const schedule = await ctx.db.get("schedules", scheduleId);
  const task = schedule && (await currentTask(ctx, schedule));
  if (!task || !(await isUntouched(ctx, task))) return null;
  await changeTask(
    ctx,
    { ...by, fromSchedule: true },
    task,
    await contentFor(ctx, schedule),
  );
  return task;
}

/** Whether nobody has started, edited or commented on a schedule's task. */
export async function isUntouched(ctx: QueryCtx, task: Doc<"tasks">) {
  const touched = await ctx.db
    .query("events")
    .withIndex("by_source", (q) =>
      q.eq("taskId", task._id).eq("fromSchedule", undefined),
    )
    .first();
  return touched === null;
}

/**
 * Whether the schedule may still move or take back its task. Once the start
 * time has come it is work that is due, so then it stays where it is.
 */
export async function isWaiting(ctx: QueryCtx, task: Doc<"tasks">) {
  return task.startAt > Date.now() && (await isUntouched(ctx, task));
}

/** Leaves no trace of a task that nobody has touched. */
export async function deleteTask(ctx: MutationCtx, task: Doc<"tasks">) {
  const events = ctx.db
    .query("events")
    .withIndex("by_taskId", (q) => q.eq("taskId", task._id));
  for await (const event of events) await ctx.db.delete("events", event._id);
  const description = await descriptionRow(ctx, task._id);
  if (description) await ctx.db.delete("descriptions", description._id);
  await setStartingFiles(ctx, task._id, []);
  await forgetAgentWork(ctx, task._id);
  await ctx.db.delete("tasks", task._id);
}

/** After a task went to Done: on to the schedule's next one. */
export async function onFinished(ctx: MutationCtx, task: Doc<"tasks">) {
  if (!task.occurrence) return;
  const { scheduleId } = task.occurrence;
  const schedule = await ctx.db.get("schedules", scheduleId);
  // An earlier one that was reopened, with the next one already under way.
  if (schedule?.taskId !== task._id) return;
  await ctx.db.patch("schedules", schedule._id, { taskId: undefined });
  if (schedule.status !== "active") return;
  if (!(await addNextTask(ctx, schedule))) {
    await ctx.db.patch("schedules", schedule._id, {
      status: "ended",
      ranOut: true,
    });
  }
}

/**
 * After a task came back out of Done. It is the schedule's open task again, and
 * the next one, if it is still waiting, goes away until this one is finished.
 */
export async function onReopened(ctx: MutationCtx, task: Doc<"tasks">) {
  if (!task.occurrence) return;
  const { scheduleId } = task.occurrence;
  const schedule = await ctx.db.get("schedules", scheduleId);
  if (!schedule) return;
  const other = await currentTask(ctx, schedule);
  if (other) {
    if (await isWaiting(ctx, other)) await deleteTask(ctx, other);
    // Someone is working on it, or should be by now. Then both stay, and the
    // schedule goes on after the newer one, whichever was reopened first.
    else if (other.number > task.number) return;
  }
  await ctx.db.patch("schedules", schedule._id, { taskId: task._id });
  if (schedule.ranOut && (await hasRoom(ctx))) {
    await ctx.db.patch("schedules", schedule._id, {
      status: "active",
      ranOut: undefined,
    });
    // It wasn't kept up to date after it ended.
    const template = await templateOf(ctx, { ...schedule, status: "active" });
    if (template) {
      const content = await templateContent(ctx, template);
      await takeOver(ctx, schedule, template, content);
    }
  }
}

export async function toScheduleCard(
  ctx: QueryCtx,
  schedule: Doc<"schedules">,
  person: ReturnType<typeof peopleLoader>,
): Promise<ScheduleCard> {
  const task = await currentTask(ctx, schedule);
  const template = await templateOf(ctx, schedule);
  return {
    id: schedule._id,
    title: schedule.title,
    status: schedule.status,
    labels: schedule.labels,
    assignee: schedule.assigneeId ? await person(schedule.assigneeId) : null,
    rule: schedule.rule,
    template: template && { id: template._id, title: template.title },
    task: task && (await toCard(ctx, task, person)),
    createdBy: await person(schedule.createdBy),
    createdAt: schedule._creationTime,
  };
}

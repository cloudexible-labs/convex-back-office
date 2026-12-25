import { nextOccurrence } from "../../recurrence.js";
import type { Doc } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { currentTimeZone } from "./settings.js";
import {
  descriptionOf,
  descriptionRow,
  insertTask,
  type Author,
  type TaskContent,
} from "./tasks.js";

// A schedule needs no background job. Its next task is made in the same
// mutation that finishes the one before it, so two people finishing it at once
// can't make two, and a missed task has nothing pile up behind it.

/** The schedule's unfinished task, or null. */
export async function currentTask(ctx: QueryCtx, schedule: Doc<"schedules">) {
  return schedule.taskId ? await ctx.db.get("tasks", schedule.taskId) : null;
}

/** When the schedule's next task would start, or null when none are left. */
export async function nextAfterNow(ctx: QueryCtx, schedule: Doc<"schedules">) {
  return nextOccurrence(
    schedule.rule,
    await currentTimeZone(ctx),
    Date.now(),
    // One that was finished early doesn't come again.
    schedule.finishedDate,
  );
}

/** The later of two local dates, either of which may be missing. */
export function laterDate(a: string | undefined, b: string | undefined) {
  if (a === undefined || b === undefined) return a ?? b;
  return a > b ? a : b;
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
  const { id: taskId } = await insertTask(ctx, by, {
    ...(await contentFor(ctx, schedule)),
    status: "open",
    startAt: next.at,
    occurrence: { scheduleId: schedule._id, date: next.date },
  });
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
  };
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
  await ctx.db.delete("tasks", task._id);
}

/** After a task went to Done: on to the schedule's next one. */
export async function onFinished(ctx: MutationCtx, task: Doc<"tasks">) {
  if (!task.occurrence) return;
  const { scheduleId, date } = task.occurrence;
  const schedule = await ctx.db.get("schedules", scheduleId);
  // An earlier one that was reopened, with the next one already under way.
  if (schedule?.taskId !== task._id) return;
  const finished = {
    taskId: undefined,
    finishedDate: laterDate(schedule.finishedDate, date),
  };
  await ctx.db.patch("schedules", schedule._id, finished);
  if (schedule.status !== "active") return;
  if (!(await addNextTask(ctx, { ...schedule, ...finished }))) {
    await ctx.db.patch("schedules", schedule._id, { status: "ended" });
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
  const next = await currentTask(ctx, schedule);
  if (next) {
    // Someone is working on it, or should be by now. Then both stay.
    if (!(await isWaiting(ctx, next))) return;
    await deleteTask(ctx, next);
  }
  await ctx.db.patch("schedules", schedule._id, { taskId: task._id });
}

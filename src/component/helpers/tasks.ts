import { LIMITS, type Person, type TaskCard, type Via } from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";

export async function requireTask(ctx: QueryCtx, taskId: string) {
  const id = ctx.db.normalizeId("tasks", taskId);
  const task = id && (await ctx.db.get("tasks", id));
  if (!task) fail("not_found", "That task doesn't exist.");
  return task;
}

export async function addEvent(
  ctx: MutationCtx,
  by: { staff: Doc<"staff">; via: Via },
  taskId: Id<"tasks">,
  change: Doc<"events">["change"],
) {
  await ctx.db.insert("events", {
    taskId,
    actorId: by.staff._id,
    via: by.via,
    change,
  });
}

export async function toCard(
  task: Doc<"tasks">,
  person: (id: Id<"staff">) => Promise<Person>,
): Promise<TaskCard> {
  return {
    id: task._id,
    number: task.number,
    title: task.title,
    status: task.status,
    labels: task.labels,
    assignee: task.assigneeId ? await person(task.assigneeId) : null,
    createdAt: task._creationTime,
    archivedAt: task.archivedAt ?? null,
  };
}

/** Text is stored as written, so only its length is checked. */
export function checkLength(text: string) {
  if (text.length > LIMITS.text) {
    fail(
      "invalid",
      `Text can be at most ${LIMITS.text.toLocaleString("en-US")} characters.`,
    );
  }
}

/** Keeps a page small, whatever size the caller asks for. */
export function limitPage<Options extends { numItems: number }>(
  options: Options,
) {
  return { ...options, numItems: Math.min(options.numItems, LIMITS.page) };
}

import type { Status } from "../../shared.js";
import type { Doc } from "../_generated/dataModel.js";
import type { MutationCtx } from "../_generated/server.js";
import { endRequest } from "./files.js";
import { onFinished, onReopened } from "./schedules.js";
import { addEvent, openRequest, rankAfter, type Author } from "./tasks.js";

/**
 * Puts a task on the board in a column, below another task or at the top, with
 * everything that follows from it.
 */
export async function moveTask(
  ctx: MutationCtx,
  by: Author,
  task: Doc<"tasks">,
  to: Status,
  afterTaskId: string | null = null,
) {
  const rank = await rankAfter(ctx, to, afterTaskId, task._id);
  await ctx.db.patch("tasks", task._id, { status: to, rank });
  if (to === task.status) return;
  if (task.nextStep) {
    await ctx.db.patch("tasks", task._id, { nextStep: undefined });
  }
  await addEvent(ctx, by, task._id, { type: "moved", from: task.status, to });
  // A task only waits for an approval while it is in Needs you.
  const request = await openRequest(ctx, task._id);
  if (request && to !== "needs_you") {
    await endRequest(ctx, by, request, "moved");
  }
  if (to === "done") await onFinished(ctx, task);
  if (task.status === "done") await onReopened(ctx, task);
}

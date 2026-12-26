import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import { vTimelineEntry, type TimelineEntry } from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import { query, type QueryCtx } from "./_generated/server.js";
import { filesOf, toFile } from "./helpers/files.js";
import { peopleLoader, requireStaff } from "./helpers/staff.js";
import { limitPage, requireTask } from "./helpers/tasks.js";

/**
 * A task's comments and changes. Newest first, so the first page is always the
 * latest news however long the task gets.
 */
export const list = query({
  args: {
    userId: v.string(),
    taskId: v.string(),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(vTimelineEntry),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    const task = await requireTask(ctx, args.taskId);
    const person = peopleLoader(ctx);
    const result = await ctx.db
      .query("events")
      .withIndex("by_taskId", (q) => q.eq("taskId", task._id))
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (event) => ({
          id: event._id,
          at: event._creationTime,
          by: await person(event.actorId),
          via: event.via,
          fromSchedule: event.fromSchedule ?? false,
          change: await describe(ctx, event.change, reader, person),
        })),
      ),
    };
  },
});

async function describe(
  ctx: QueryCtx,
  change: Doc<"events">["change"],
  reader: Doc<"staff">,
  person: ReturnType<typeof peopleLoader>,
): Promise<TimelineEntry["change"]> {
  if (change.type === "assigned") {
    return {
      type: "assigned",
      from: change.from && (await person(change.from)),
      to: change.to && (await person(change.to)),
    };
  }
  if (change.type === "commented") {
    const comment = await ctx.db.get("comments", change.commentId);
    return {
      type: "commented",
      comment: comment && {
        id: comment._id,
        body: comment.body,
        editedAt: comment.edited?.at ?? null,
        mine: comment.authorId === reader._id,
        files: await Promise.all(
          (await filesOf(ctx, comment._id)).map((file) =>
            toFile(ctx, file, reader, person),
          ),
        ),
      },
    };
  }
  if (change.type === "created") {
    const { template } = change;
    if (!template) return change;
    const { id, title } = template;
    const isThere = (await ctx.db.get("templates", id)) !== null;
    return { type: "created", template: { id: isThere ? id : null, title } };
  }
  if ("file" in change) {
    const { id, name } = change.file;
    const file = await ctx.db.get("files", id);
    return { ...change, file: { id: file && id, name } };
  }
  return change;
}

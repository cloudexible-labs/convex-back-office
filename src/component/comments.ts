import { v } from "convex/values";
import { LIMITS, vActor, vPerson } from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import { mutation, query, type QueryCtx } from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { filesOf, insertFile, takeUpload } from "./helpers/files.js";
import { lastChange } from "./helpers/news.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import { addEvent, checkLength, requireTask } from "./helpers/tasks.js";

/** The text of the comment with this id, or null. */
export const get = query({
  args: { userId: v.string(), commentId: v.string() },
  returns: v.nullable(
    v.object({ taskId: v.string(), body: v.string(), by: vPerson }),
  ),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const id = ctx.db.normalizeId("comments", args.commentId);
    const comment = id && (await ctx.db.get("comments", id));
    if (!comment) return null;
    const by = await peopleLoader(ctx)(comment.authorId);
    return { taskId: comment.taskId, body: comment.body, by };
  },
});

/** Files added with it are on the task too, and make the text optional. */
export const add = mutation({
  args: {
    actor: vActor,
    taskId: v.string(),
    body: v.string(),
    uploadIds: v.optional(v.array(v.string())),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    const uploadIds = args.uploadIds ?? [];
    checkBody(args.body, uploadIds.length > 0);
    if (uploadIds.length > LIMITS.filesPerComment) {
      fail(
        "invalid",
        `A comment can have at most ${LIMITS.filesPerComment} files.`,
      );
    }
    const commentId = await ctx.db.insert("comments", {
      taskId: task._id,
      authorId: staff._id,
      via: args.actor.via,
      body: args.body,
    });
    await addEvent(ctx, by, task._id, { type: "commented", commentId });
    for (const uploadId of uploadIds) {
      const content = await takeUpload(ctx, staff._id, uploadId);
      const place = { taskId: task._id, commentId };
      const file = await insertFile(ctx, by, content, place);
      // The comment may be deleted later, and the file stays.
      await addEvent(ctx, by, task._id, { type: "file_added", file });
    }
    return commentId;
  },
});

export const edit = mutation({
  args: { actor: vActor, commentId: v.string(), body: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const comment = await requireOwnComment(ctx, staff, args.commentId);
    const files = await filesOf(ctx, comment._id);
    checkBody(args.body, files.length > 0);
    if (args.body !== comment.body) {
      // So that it is edited after everything else here, for `newsSince`.
      await lastChange(ctx, comment.taskId);
      await ctx.db.patch("comments", comment._id, {
        body: args.body,
        edited: { at: Date.now(), via: args.actor.via },
      });
    }
    return null;
  },
});

/**
 * Deletes the text for good. The timeline still shows there was a comment, and
 * files that came with it stay on the task.
 */
export const remove = mutation({
  args: { actor: vActor, commentId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const comment = await requireOwnComment(ctx, staff, args.commentId);
    for (const file of await filesOf(ctx, comment._id)) {
      await ctx.db.patch("files", file._id, { commentId: undefined });
    }
    await ctx.db.delete("comments", comment._id);
    return null;
  },
});

/** Not even an owner may change what someone else wrote. */
async function requireOwnComment(
  ctx: QueryCtx,
  staff: Doc<"staff">,
  commentId: string,
) {
  const id = ctx.db.normalizeId("comments", commentId);
  const comment = id && (await ctx.db.get("comments", id));
  if (!comment) fail("not_found", "That comment doesn't exist.");
  if (comment.authorId !== staff._id) {
    fail("not_author", "Only the person who wrote a comment can change it.");
  }
  return comment;
}

function checkBody(body: string, hasFiles: boolean) {
  if (!body.trim() && !hasFiles) fail("invalid", "Write something first.");
  checkLength(body);
}

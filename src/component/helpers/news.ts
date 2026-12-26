import type { News } from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import type { peopleLoader } from "./staff.js";

// "Since the agent last worked on it" is not "since the last thing it did".
// Someone can comment while an agent is working, and what the agent does after
// that says nothing about whether it saw the comment. So we keep what an agent
// has read up to, and when it does something, that is what it worked with.
// Whatever came later is news. It may have read a comment later and already
// have acted on it, and then sees it once more, which is better than never.

/**
 * When anything about a task changed last, comments included.
 *
 * Each change reads this before it is made. So when two come at the same time,
 * Convex runs one of them again, and it gets a later moment than the other.
 * Without that, one could appear with an earlier moment than what an agent has
 * read up to, and be missed.
 */
export async function lastChange(ctx: QueryCtx, taskId: Id<"tasks">) {
  const event = await ctx.db
    .query("events")
    .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
    .order("desc")
    .first();
  const comment = await ctx.db
    .query("comments")
    .withIndex("by_edited", (q) => q.eq("taskId", taskId))
    .order("desc")
    .first();
  return Math.max(event?._creationTime ?? 0, comment?.edited?.at ?? 0);
}

/** How far this person's agents have followed a task, or null if not at all. */
export async function agentWork(
  ctx: QueryCtx,
  staffId: Id<"staff">,
  taskId: Id<"tasks">,
) {
  return await ctx.db
    .query("agentWork")
    .withIndex("by_taskId", (q) =>
      q.eq("taskId", taskId).eq("staffId", staffId),
    )
    .unique();
}

/** An agent has read the task, with everything on it up to this moment. */
export async function noteRead(
  ctx: MutationCtx,
  staffId: Id<"staff">,
  taskId: Id<"tasks">,
  upTo: number,
) {
  const row = await agentWork(ctx, staffId, taskId);
  if (!row) {
    await ctx.db.insert("agentWork", { staffId, taskId, read: upTo });
  } else if (upTo > row.read) {
    await ctx.db.patch("agentWork", row._id, { read: upTo });
  }
}

/**
 * An agent did something on the task, with what it had read by then. One that
 * never read it can't tell what was new, so for that one it is everything after
 * `before`, the last change that came before its own.
 */
export async function noteWork(
  ctx: MutationCtx,
  staffId: Id<"staff">,
  taskId: Id<"tasks">,
  before: number,
) {
  const row = await agentWork(ctx, staffId, taskId);
  if (!row) {
    await ctx.db.insert("agentWork", {
      staffId,
      taskId,
      read: before,
      worked: before,
    });
  } else if (row.worked !== row.read) {
    await ctx.db.patch("agentWork", row._id, { worked: row.read });
  }
}

/** The last thing that anyone but this person's agents changed since then. */
export async function newsSince(
  ctx: QueryCtx,
  staffId: Id<"staff">,
  taskId: Id<"tasks">,
  since: number,
  person: ReturnType<typeof peopleLoader>,
): Promise<News | null> {
  let last: { by: Id<"staff">; news: Omit<News, "by"> } | null = null;

  const events = ctx.db
    .query("events")
    .withIndex("by_taskId", (q) =>
      q.eq("taskId", taskId).gt("_creationTime", since),
    )
    .order("desc");
  for await (const { actorId, via, change, _creationTime } of events) {
    if (actorId === staffId && via === "mcp") continue;
    const commentId = change.type === "commented" ? change.commentId : null;
    last = {
      by: actorId,
      news: { at: _creationTime, change: change.type, commentId },
    };
    break;
  }

  const comments = ctx.db
    .query("comments")
    .withIndex("by_edited", (q) =>
      q.eq("taskId", taskId).gt("edited.at", since),
    )
    .order("desc");
  for await (const { _id, authorId, edited } of comments) {
    // For the types: the index leaves out what was never edited.
    if (!edited) continue;
    if (last && last.news.at > edited.at) break;
    if (authorId === staffId && edited.via === "mcp") continue;
    last = {
      by: authorId,
      news: { at: edited.at, change: "comment_edited", commentId: _id },
    };
    break;
  }

  return last && { by: await person(last.by), ...last.news };
}

/** For a task that leaves no trace. */
export async function forgetAgentWork(ctx: MutationCtx, taskId: Id<"tasks">) {
  const rows: AsyncIterable<Doc<"agentWork">> = ctx.db
    .query("agentWork")
    .withIndex("by_taskId", (q) => q.eq("taskId", taskId));
  for await (const { _id } of rows) await ctx.db.delete("agentWork", _id);
}

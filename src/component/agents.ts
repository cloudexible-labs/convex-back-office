import { v } from "convex/values";
import { LIMITS, vActor, vNews, vTodo, type Todo } from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import { mutation, query, type QueryCtx } from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { moveTask } from "./helpers/moves.js";
import { agentWork, newsSince, noteRead, noteWork } from "./helpers/news.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import { isInstant, requireTask, toCard } from "./helpers/tasks.js";

// What only people's agents need. Everything else they do goes through the same
// functions as the interface.

/**
 * "Go through my tasks": what the reader's agent can do now, in the order to do
 * it in. First what was approved and has a step left, then what someone reacted
 * to since an agent worked on it, then the open tasks whose time has come.
 */
export const todo = query({
  args: {
    userId: v.string(),
    /** The reader's clock, as an answer that reads its own would go stale. */
    now: v.number(),
  },
  returns: vTodo,
  handler: async (ctx, args): Promise<Todo> => {
    const me = await requireStaff(ctx, args.userId);
    if (!isInstant(args.now)) fail("invalid", "Choose a valid time.");
    const person = peopleLoader(ctx);
    const inProgress = await assigned(ctx, me, "in_progress");
    const needsYou = await assigned(ctx, me, "needs_you");
    const open = await ctx.db
      .query("tasks")
      .withIndex("by_assignee", (q) =>
        q
          .eq("assigneeId", me._id)
          .eq("archivedAt", undefined)
          .eq("status", "open")
          .lte("startAt", args.now),
      )
      .take(LIMITS.agentTasks + 1);

    const approved: Todo["tasks"] = [];
    const underWay: Doc<"tasks">[] = [];
    for (const task of inProgress) {
      const { nextStep } = task;
      if (nextStep === undefined) underWay.push(task);
      else {
        approved.push({
          task: await toCard(ctx, task, person),
          why: { type: "approved", nextStep },
        });
      }
    }

    const answered: Todo["tasks"] = [];
    const waiting: Doc<"tasks">[] = [];
    for (const task of needsYou) {
      // One that no agent has worked on is waiting for the person.
      const since = (await agentWork(ctx, me._id, task._id))?.worked;
      const news =
        since === undefined
          ? null
          : await newsSince(ctx, me._id, task._id, since, person);
      if (!news) waiting.push(task);
      else {
        answered.push({
          task: await toCard(ctx, task, person),
          why: { type: "news", news },
        });
      }
    }

    const ready = await Promise.all(
      open.map(async (task) => ({
        task: await toCard(ctx, task, person),
        why: { type: "ready" as const },
      })),
    );
    const tasks = [...approved, ...answered, ...ready];
    const cards = (list: Doc<"tasks">[]) =>
      Promise.all(
        list
          .slice(0, LIMITS.agentTasks)
          .map((task) => toCard(ctx, task, person)),
      );
    return {
      tasks: tasks.slice(0, LIMITS.agentTasks),
      inProgress: await cards(underWay),
      waiting: await cards(waiting),
      hasMore:
        [tasks, underWay, waiting].some(
          (list) => list.length > LIMITS.agentTasks,
        ) ||
        [inProgress, needsYou].some(
          (list) => list.length === LIMITS.boardColumn,
        ),
    };
  },
});

function assigned(
  ctx: QueryCtx,
  staff: Doc<"staff">,
  status: "in_progress" | "needs_you",
) {
  return ctx.db
    .query("tasks")
    .withIndex("by_assignee", (q) =>
      q
        .eq("assigneeId", staff._id)
        .eq("archivedAt", undefined)
        .eq("status", status),
    )
    .take(LIMITS.boardColumn);
}

/**
 * Starts work on one of the person's own tasks, for one agent only: whoever
 * comes second is told, and nothing changes. A task in In progress can be
 * started too, once, when an approval left something to do.
 */
export const start = mutation({
  args: { actor: vActor, taskId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    const name = `#${task.number}`;
    if (task.assigneeId !== staff._id) {
      fail(
        "conflict",
        `${name} isn't assigned to the person you work for. Only start it if they ask you to: then assign it to them first.`,
      );
    }
    if (task.status === "done") {
      fail("conflict", `${name} is done. To do more on it, move it to Open.`);
    }
    if (task.status === "in_progress") {
      if (task.nextStep === undefined) {
        fail(
          "conflict",
          `${name} is being worked on already. Leave it, unless you started it yourself, and go on with the next one.`,
        );
      }
      await ctx.db.patch("tasks", task._id, { nextStep: undefined });
      if (by.via === "mcp") await noteWork(ctx, staff._id, task._id);
      return null;
    }
    await moveTask(ctx, by, task, "in_progress");
    return null;
  },
});

/** Remembers that an agent has read a task, up to the `changedAt` it got. */
export const markRead = mutation({
  args: { actor: vActor, taskId: v.string(), upTo: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const task = await requireTask(ctx, args.taskId);
    await noteRead(ctx, staff._id, task._id, args.upTo);
    return null;
  },
});

/** What changed on a task since an agent read it, or null. */
export const unread = query({
  args: { userId: v.string(), taskId: v.string() },
  returns: v.nullable(vNews),
  handler: async (ctx, args) => {
    const me = await requireStaff(ctx, args.userId);
    const task = await requireTask(ctx, args.taskId);
    const work = await agentWork(ctx, me._id, task._id);
    // Everything would be news to one that has only just made it.
    if (!work?.read) return null;
    return await newsSince(ctx, me._id, task._id, work.read, peopleLoader(ctx));
  },
});

import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import {
  LIMITS,
  STATUSES,
  vActor,
  vBoardColumn,
  vStatus,
  vTask,
  vTaskCard,
  type Status,
} from "../shared.js";
import type { Id } from "./_generated/dataModel.js";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { rankBetween } from "./helpers/rank.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import {
  addEvent,
  checkLength,
  limitPage,
  requireTask,
  toCard,
} from "./helpers/tasks.js";

/** All columns, in order. Long columns are cut off: see `column`. */
export const board = query({
  args: { userId: v.string() },
  returns: v.array(vBoardColumn),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    return await Promise.all(
      STATUSES.map(async (status) => {
        const limit = status === "done" ? LIMITS.boardDone : LIMITS.boardColumn;
        const tasks = await inColumn(ctx, status).take(limit + 1);
        return {
          status,
          tasks: await Promise.all(
            tasks.slice(0, limit).map((task) => toCard(task, person)),
          ),
          hasMore: tasks.length > limit,
        };
      }),
    );
  },
});

/** One column, page by page, for the tasks the board leaves out. */
export const column = query({
  args: {
    userId: v.string(),
    status: vStatus,
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(vTaskCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    const result = await inColumn(ctx, args.status).paginate(
      limitPage(args.paginationOpts),
    );
    return {
      ...result,
      page: await Promise.all(result.page.map((task) => toCard(task, person))),
    };
  },
});

/** Archived tasks, most recently archived first. */
export const archived = query({
  args: { userId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vTaskCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    const result = await ctx.db
      .query("tasks")
      .withIndex("by_column", (q) => q.gt("archivedAt", 0))
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(result.page.map((task) => toCard(task, person))),
    };
  },
});

/** The task with this number, or null. */
export const get = query({
  args: { userId: v.string(), number: v.number() },
  returns: v.nullable(vTask),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const task = await byNumber(ctx, args.number);
    if (!task) return null;
    const person = peopleLoader(ctx);
    return {
      ...(await toCard(task, person)),
      description: (await descriptionOf(ctx, task._id))?.body ?? "",
      createdBy: await person(task.createdBy),
    };
  },
});

/** Finds tasks by number ("12" or "#12") or title, archived ones included. */
export const search = query({
  args: { userId: v.string(), text: v.string() },
  returns: v.array(vTaskCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    // Convex search takes at most 16 words.
    const text = args.text.trim().split(/\s+/).slice(0, 16).join(" ");
    if (!text) return [];
    const number = /^#?(\d+)$/.exec(text);
    const exact = number && (await byNumber(ctx, Number(number[1])));
    const matches = await ctx.db
      .query("tasks")
      .withSearchIndex("search_title", (q) => q.search("title", text))
      .take(LIMITS.searchResults);
    const found = exact
      ? [exact, ...matches.filter((task) => task._id !== exact._id)]
      : matches;
    const person = peopleLoader(ctx);
    return await Promise.all(
      found.slice(0, LIMITS.searchResults).map((task) => toCard(task, person)),
    );
  },
});

/** Adds a task at the top of its column. */
export const create = mutation({
  args: {
    actor: vActor,
    title: v.string(),
    description: v.optional(v.string()),
    status: v.optional(vStatus),
    labels: v.optional(v.array(v.string())),
    assigneeId: v.optional(v.nullable(v.string())),
  },
  returns: v.object({ id: v.string(), number: v.number() }),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const status = args.status ?? "open";
    const number = await nextNumber(ctx);
    const id = await ctx.db.insert("tasks", {
      number,
      title: validTitle(args.title),
      status,
      rank: await rankAfter(ctx, status, null),
      labels: validLabels(args.labels ?? []),
      assigneeId: args.assigneeId
        ? await validAssignee(ctx, args.assigneeId)
        : undefined,
      createdBy: staff._id,
    });
    if (args.description) await setDescription(ctx, id, args.description);
    await addEvent(ctx, { staff, via: args.actor.via }, id, {
      type: "created",
    });
    return { id, number };
  },
});

/** Changes the fields that are given and leaves the rest alone. */
export const update = mutation({
  args: {
    actor: vActor,
    taskId: v.string(),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    // Changes, not the whole list, so two people can add labels at once.
    addLabels: v.optional(v.array(v.string())),
    removeLabels: v.optional(v.array(v.string())),
    /** Null unassigns. */
    assigneeId: v.optional(v.nullable(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staff, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);

    if (args.title !== undefined) {
      const title = validTitle(args.title);
      if (title !== task.title) {
        await ctx.db.patch("tasks", task._id, { title });
        await addEvent(ctx, by, task._id, {
          type: "renamed",
          from: task.title,
          to: title,
        });
      }
    }

    if (args.description !== undefined) {
      const current = (await descriptionOf(ctx, task._id))?.body ?? "";
      if (args.description !== current) {
        await setDescription(ctx, task._id, args.description);
        await addEvent(ctx, by, task._id, { type: "described" });
      }
    }

    if (args.addLabels || args.removeLabels) {
      const removing = new Set(args.removeLabels?.map(labelKey));
      const labels = validLabels([
        ...task.labels.filter((label) => !removing.has(labelKey(label))),
        ...(args.addLabels ?? []),
      ]);
      const added = labels.filter((label) => !task.labels.includes(label));
      const removed = task.labels.filter((label) => !labels.includes(label));
      if (added.length > 0 || removed.length > 0) {
        await ctx.db.patch("tasks", task._id, { labels });
        await addEvent(ctx, by, task._id, { type: "labeled", added, removed });
      }
    }

    if (
      args.assigneeId !== undefined &&
      args.assigneeId !== (task.assigneeId ?? null)
    ) {
      const to =
        args.assigneeId === null
          ? null
          : await validAssignee(ctx, args.assigneeId);
      await ctx.db.patch("tasks", task._id, { assigneeId: to ?? undefined });
      await addEvent(ctx, by, task._id, {
        type: "assigned",
        from: task.assigneeId ?? null,
        to,
      });
    }
    return null;
  },
});

/** Puts a task in a column: right below another task, or else at the top. */
export const move = mutation({
  args: {
    actor: vActor,
    taskId: v.string(),
    status: vStatus,
    afterTaskId: v.optional(v.nullable(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt !== undefined) {
      fail("conflict", "This task is archived. Restore it first.");
    }
    if (args.afterTaskId === task._id) {
      fail("invalid", "A task can't be placed below itself.");
    }
    const rank = await rankAfter(
      ctx,
      args.status,
      args.afterTaskId ?? null,
      task._id,
    );
    await ctx.db.patch("tasks", task._id, { status: args.status, rank });
    if (args.status !== task.status) {
      await addEvent(ctx, { staff, via: args.actor.via }, task._id, {
        type: "moved",
        from: task.status,
        to: args.status,
      });
    }
    return null;
  },
});

/** Takes a finished task off the board. */
export const archive = mutation({
  args: { actor: vActor, taskId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt !== undefined) return null;
    if (task.status !== "done") {
      fail("conflict", "Only tasks in Done can be archived.");
    }
    await ctx.db.patch("tasks", task._id, { archivedAt: Date.now() });
    await addEvent(ctx, { staff, via: args.actor.via }, task._id, {
      type: "archived",
    });
    return null;
  },
});

/** Puts an archived task back at the top of Done. */
export const restore = mutation({
  args: { actor: vActor, taskId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt === undefined) return null;
    await ctx.db.patch("tasks", task._id, {
      archivedAt: undefined,
      // Another task may have taken its old place.
      rank: await rankAfter(ctx, task.status, null),
    });
    await addEvent(ctx, { staff, via: args.actor.via }, task._id, {
      type: "restored",
    });
    return null;
  },
});

function inColumn(ctx: QueryCtx, status: Status) {
  return ctx.db
    .query("tasks")
    .withIndex("by_column", (q) =>
      q.eq("archivedAt", undefined).eq("status", status),
    );
}

async function byNumber(ctx: QueryCtx, number: number) {
  return await ctx.db
    .query("tasks")
    .withIndex("by_number", (q) => q.eq("number", number))
    .unique();
}

async function descriptionOf(ctx: QueryCtx, taskId: Id<"tasks">) {
  return await ctx.db
    .query("descriptions")
    .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
    .unique();
}

async function setDescription(
  ctx: MutationCtx,
  taskId: Id<"tasks">,
  body: string,
) {
  checkLength(body);
  const existing = await descriptionOf(ctx, taskId);
  if (existing) {
    await ctx.db.patch("descriptions", existing._id, { body });
  } else {
    await ctx.db.insert("descriptions", { taskId, body });
  }
}

async function nextNumber(ctx: MutationCtx) {
  const counter = await ctx.db
    .query("counters")
    .withIndex("by_name", (q) => q.eq("name", "tasks"))
    .unique();
  const value = (counter?.value ?? 0) + 1;
  if (counter) {
    await ctx.db.patch("counters", counter._id, { value });
  } else {
    await ctx.db.insert("counters", { name: "tasks", value });
  }
  return value;
}

/**
 * A rank right below `afterTaskId` in a column, or at its top when null.
 * `movingId` is the task being placed, which doesn't count as a neighbour.
 */
async function rankAfter(
  ctx: MutationCtx,
  status: Status,
  afterTaskId: string | null,
  movingId?: Id<"tasks">,
) {
  let above: string | null = null;
  if (afterTaskId !== null) {
    const after = await requireTask(ctx, afterTaskId);
    if (after.status !== status || after.archivedAt !== undefined) {
      fail("conflict", "The board just changed. Try moving the task again.");
    }
    above = after.rank;
  }
  const below = await ctx.db
    .query("tasks")
    .withIndex("by_column", (q) => {
      const column = q.eq("archivedAt", undefined).eq("status", status);
      return above === null ? column : column.gt("rank", above);
    })
    .take(2);
  const next = below.find((task) => task._id !== movingId);
  return rankBetween(above, next?.rank ?? null);
}

async function validAssignee(ctx: QueryCtx, staffId: string) {
  const id = ctx.db.normalizeId("staff", staffId);
  const staff = id && (await ctx.db.get("staff", id));
  if (staff?.status !== "active") {
    fail("invalid", "Tasks can only be assigned to someone who has joined.");
  }
  return staff._id;
}

function validTitle(input: string) {
  const title = input.trim().replace(/\s+/g, " ");
  if (!title) fail("invalid", "Give the task a title.");
  if (title.length > LIMITS.title) {
    fail("invalid", `Titles can be at most ${LIMITS.title} characters.`);
  }
  return title;
}

/** "Bug" and "bug" are the same label. */
function labelKey(label: string) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Tidies labels up. Of the same label twice, the first one stays. */
function validLabels(input: string[]) {
  const labels = new Map<string, string>();
  for (const raw of input) {
    const label = raw.trim().replace(/\s+/g, " ");
    if (label.length > LIMITS.label) {
      fail("invalid", `Labels can be at most ${LIMITS.label} characters.`);
    }
    const key = labelKey(raw);
    if (label && !labels.has(key)) labels.set(key, label);
  }
  if (labels.size > LIMITS.labelsPerTask) {
    fail("invalid", `A task can have at most ${LIMITS.labelsPerTask} labels.`);
  }
  return [...labels.values()];
}

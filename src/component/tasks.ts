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
import { mutation, query, type QueryCtx } from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { requireFile, toFile, toStartingFiles } from "./helpers/files.js";
import { moveTask } from "./helpers/moves.js";
import { lastChange } from "./helpers/news.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import {
  addEvent,
  changeTask,
  descriptionOf,
  insertTask,
  labelKey,
  limitPage,
  openRequest,
  rankAfter,
  requireTask,
  searchWords,
  toCard,
  validAssignee,
  validLabels,
  validStartAt,
  validTitle,
} from "./helpers/tasks.js";
import {
  madeFrom,
  requireTemplate,
  templateContent,
} from "./helpers/templates.js";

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
            tasks.slice(0, limit).map((task) => toCard(ctx, task, person)),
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
      page: await Promise.all(
        result.page.map((task) => toCard(ctx, task, person)),
      ),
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
      page: await Promise.all(
        result.page.map((task) => toCard(ctx, task, person)),
      ),
    };
  },
});

/** The task with this number, or null. */
export const get = query({
  args: { userId: v.string(), number: v.number() },
  returns: v.nullable(vTask),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    const task = await byNumber(ctx, args.number);
    if (!task) return null;
    const person = peopleLoader(ctx);
    const request = await openRequest(ctx, task._id);
    return {
      ...(await toCard(ctx, task, person)),
      description: await descriptionOf(ctx, task._id),
      createdBy: await person(task.createdBy),
      template: await templateOf(ctx, task._id),
      startingFiles: await toStartingFiles(ctx, task._id, person),
      awaitingApproval:
        request &&
        (await toFile(
          ctx,
          await requireFile(ctx, request.fileId),
          reader,
          person,
        )),
      changedAt: await lastChange(ctx, task._id),
    };
  },
});

/** What someone or a schedule made the task from, which its first event says. */
async function templateOf(ctx: QueryCtx, taskId: Id<"tasks">) {
  const first = await ctx.db
    .query("events")
    .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
    .first();
  return first?.change.type === "created" && first.change.template
    ? await madeFrom(ctx, first.change.template)
    : null;
}

/** Finds tasks by number ("12" or "#12") or title, archived ones included. */
export const search = query({
  args: { userId: v.string(), text: v.string() },
  returns: v.array(vTaskCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const text = searchWords(args.text);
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
      found
        .slice(0, LIMITS.searchResults)
        .map((task) => toCard(ctx, task, person)),
    );
  },
});

/**
 * Adds a task: to Open by its start time, or else at the top of a column. With
 * a template it starts from the files that has now, and what isn't given comes
 * from there too.
 */
export const create = mutation({
  args: {
    actor: vActor,
    /** Needed without a template. */
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    status: v.optional(vStatus),
    labels: v.optional(v.array(v.string())),
    assigneeId: v.optional(v.nullable(v.string())),
    /** Now, unless given. */
    startAt: v.optional(v.number()),
    templateId: v.optional(v.string()),
  },
  returns: v.object({ id: v.string(), number: v.number() }),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const template =
      args.templateId === undefined
        ? undefined
        : await requireTemplate(ctx, args.templateId);
    const given = template && (await templateContent(ctx, template));
    const task = {
      title: validTitle(args.title ?? given?.title ?? ""),
      description: args.description ?? given?.description ?? "",
      status: args.status ?? "open",
      labels: validLabels(args.labels ?? given?.labels ?? []),
      assigneeId: await validAssignee(ctx, args.assigneeId ?? null),
      startAt: validStartAt(args.startAt ?? Date.now()),
      startingFiles: given?.startingFiles ?? [],
    };
    return await insertTask(ctx, by, task, template);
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
    startAt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    const { title, assigneeId, startAt } = args;
    const removing = new Set(args.removeLabels?.map(labelKey));
    await changeTask(ctx, by, task, {
      title: title === undefined ? undefined : validTitle(title),
      description: args.description,
      labels: validLabels([
        ...task.labels.filter((label) => !removing.has(labelKey(label))),
        ...(args.addLabels ?? []),
      ]),
      // Someone who was removed keeps the tasks they have.
      assigneeId:
        assigneeId === undefined || assigneeId === task.assigneeId
          ? undefined
          : await validAssignee(ctx, assigneeId),
      startAt: startAt === undefined ? undefined : validStartAt(startAt),
    });
    return null;
  },
});

/**
 * Puts a task in a column: right below another task, or else at the top. Open
 * is in start order, so there it goes where its start time says.
 */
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
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt !== undefined) {
      fail("conflict", "This task is archived. Restore it first.");
    }
    if (args.afterTaskId === task._id) {
      fail("invalid", "A task can't be placed below itself.");
    }
    if (args.status === "open" && args.afterTaskId) {
      fail("invalid", "Open is in start order. Change the start time instead.");
    }
    await moveTask(ctx, by, task, args.status, args.afterTaskId);
    return null;
  },
});

/** Takes a finished task off the board. */
export const archive = mutation({
  args: { actor: vActor, taskId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt !== undefined) return null;
    if (task.status !== "done") {
      fail("conflict", "Only tasks in Done can be archived.");
    }
    await ctx.db.patch("tasks", task._id, { archivedAt: Date.now() });
    await addEvent(ctx, by, task._id, {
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
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    if (task.archivedAt === undefined) return null;
    await ctx.db.patch("tasks", task._id, {
      archivedAt: undefined,
      // Another task may have taken its old place.
      rank: await rankAfter(ctx, task.status, null),
    });
    await addEvent(ctx, by, task._id, {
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

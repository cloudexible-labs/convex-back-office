import {
  LIMITS,
  type Person,
  type Status,
  type TaskCard,
  type Via,
} from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { readCounter, setCounter } from "./counters.js";
import { fail } from "./errors.js";
import { lastChange, noteWork } from "./news.js";
import { rankBetween } from "./rank.js";
import { setStartingFiles, type StartingPoint } from "./startingFiles.js";

/** Who the timeline says did something, and how. */
export type Author = {
  staffId: Id<"staff">;
  via: Via;
  /** When the schedule did it, for the person who made or changed that. */
  fromSchedule?: true;
};

/** What a task says and who does it, without where it is on the board. */
export type TaskContent = {
  title: string;
  description: string;
  labels: string[];
  assigneeId: Id<"staff"> | null;
  startAt: number;
  startingFiles: StartingPoint[];
};

/** The template of a task, with the title it had when the task was made. */
export type MadeFrom = NonNullable<Doc<"schedules">["madeFrom"]>;

/** The template that a task was made from, which its first event says. */
export async function madeFromOf(ctx: QueryCtx, taskId: Id<"tasks">) {
  const first = await ctx.db
    .query("events")
    .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
    .first();
  return first?.change.type === "created" ? first.change.template : undefined;
}

export async function requireTask(ctx: QueryCtx, taskId: string) {
  const id = ctx.db.normalizeId("tasks", taskId);
  const task = id && (await ctx.db.get("tasks", id));
  if (!task) fail("not_found", "That task doesn't exist.");
  return task;
}

/** Adds a task whose content has been checked. */
export async function insertTask(
  ctx: MutationCtx,
  by: Author,
  task: TaskContent & {
    status: Status;
    occurrence?: Doc<"tasks">["occurrence"];
  },
  /** The template that it is made from, if any. */
  madeFrom?: MadeFrom,
) {
  const { description, assigneeId, startingFiles, ...fields } = task;
  const number = await nextNumber(ctx);
  const id = await ctx.db.insert("tasks", {
    ...fields,
    number,
    rank: await rankAfter(ctx, task.status, null),
    assigneeId: assigneeId ?? undefined,
    createdBy: by.staffId,
  });
  if (description) await setDescription(ctx, id, description);
  await setStartingFiles(ctx, id, startingFiles);
  await addEvent(ctx, by, id, { type: "created", template: madeFrom });
  return { id, number };
}

/** Saves what is given and different, and puts each change in the timeline. */
export async function changeTask(
  ctx: MutationCtx,
  by: Author,
  task: Doc<"tasks">,
  next: Partial<TaskContent>,
) {
  const { title, description, labels, assigneeId, startAt } = next;
  const { startingFiles } = next;

  if (title !== undefined && title !== task.title) {
    await ctx.db.patch("tasks", task._id, { title });
    await addEvent(ctx, by, task._id, {
      type: "renamed",
      from: task.title,
      to: title,
    });
  }

  if (
    description !== undefined &&
    description !== (await descriptionOf(ctx, task._id))
  ) {
    await setDescription(ctx, task._id, description);
    await addEvent(ctx, by, task._id, { type: "described" });
  }

  if (startingFiles && (await setStartingFiles(ctx, task._id, startingFiles))) {
    await addEvent(ctx, by, task._id, { type: "starting_files_changed" });
  }

  if (labels) {
    const added = labels.filter((label) => !task.labels.includes(label));
    const removed = task.labels.filter((label) => !labels.includes(label));
    if (added.length > 0 || removed.length > 0) {
      await ctx.db.patch("tasks", task._id, { labels });
      await addEvent(ctx, by, task._id, { type: "labeled", added, removed });
    }
  }

  const from = task.assigneeId ?? null;
  if (assigneeId !== undefined && assigneeId !== from) {
    await ctx.db.patch("tasks", task._id, {
      assigneeId: assigneeId ?? undefined,
    });
    await addEvent(ctx, by, task._id, {
      type: "assigned",
      from,
      to: assigneeId,
    });
  }

  if (startAt !== undefined && startAt !== task.startAt) {
    await ctx.db.patch("tasks", task._id, { startAt });
    await addEvent(ctx, by, task._id, {
      type: "rescheduled",
      from: task.startAt,
      to: startAt,
    });
  }
}

export async function addEvent(
  ctx: MutationCtx,
  by: Author,
  taskId: Id<"tasks">,
  change: Doc<"events">["change"],
) {
  const before = await lastChange(ctx, taskId);
  await ctx.db.insert("events", {
    taskId,
    actorId: by.staffId,
    via: by.via,
    fromSchedule: by.fromSchedule,
    change,
  });
  if (by.via === "mcp" && !by.fromSchedule) {
    await noteWork(ctx, by.staffId, taskId, before);
  }
}

/** The request on a task that is waiting for an answer, or null. */
export async function openRequest(ctx: QueryCtx, taskId: Id<"tasks">) {
  return await ctx.db
    .query("approvals")
    .withIndex("by_taskId", (q) =>
      q.eq("taskId", taskId).eq("approved", undefined),
    )
    .unique();
}

export async function toCard(
  ctx: QueryCtx,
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
    startAt: task.startAt,
    scheduleId: task.occurrence?.scheduleId ?? null,
    createdAt: task._creationTime,
    archivedAt: task.archivedAt ?? null,
    // A request ends as soon as its task is moved out of Needs you.
    awaitsApproval:
      task.status === "needs_you" &&
      (await openRequest(ctx, task._id)) !== null,
  };
}

/** The description of a task, schedule or template. Empty when it has none. */
export async function descriptionOf(ctx: QueryCtx, ownerId: Owner) {
  return (await descriptionRow(ctx, ownerId))?.body ?? "";
}

export async function setDescription(
  ctx: MutationCtx,
  ownerId: Owner,
  body: string,
) {
  checkLength(body);
  const existing = await descriptionRow(ctx, ownerId);
  if (existing) {
    if (existing.body === body) return;
    await ctx.db.patch("descriptions", existing._id, { body });
  } else {
    await ctx.db.insert("descriptions", { ownerId, body });
  }
}

/** What has a description. */
type Owner = Doc<"descriptions">["ownerId"];

export async function descriptionRow(ctx: QueryCtx, ownerId: Owner) {
  return await ctx.db
    .query("descriptions")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .unique();
}

async function nextNumber(ctx: MutationCtx) {
  const value = (await readCounter(ctx, "tasks")) + 1;
  await setCounter(ctx, "tasks", value);
  return value;
}

/**
 * A rank right below `afterTaskId` in a column, or at its top when null.
 * `movingId` is the task being placed, which doesn't count as a neighbour.
 * There are no ranks in Open.
 */
export async function rankAfter(
  ctx: MutationCtx,
  status: Status,
  afterTaskId: string | null,
  movingId?: Id<"tasks">,
) {
  if (status === "open") return undefined;
  let above: string | null = null;
  if (afterTaskId !== null) {
    const after = await requireTask(ctx, afterTaskId);
    if (after.status !== status || after.archivedAt !== undefined) {
      fail("conflict", "The board just changed. Try moving the task again.");
    }
    above = after.rank ?? null;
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

/** Someone a task can be given to. Null is nobody. */
export async function validAssignee(ctx: QueryCtx, staffId: string | null) {
  if (staffId === null) return null;
  const id = ctx.db.normalizeId("staff", staffId);
  const staff = id && (await ctx.db.get("staff", id));
  if (staff?.status !== "active") {
    fail("invalid", "Tasks can only be assigned to someone who has joined.");
  }
  return staff._id;
}

export function validTitle(input: string) {
  const title = input.trim().replace(/\s+/g, " ");
  if (!title) fail("invalid", "Give it a title.");
  if (title.length > LIMITS.title) {
    fail("invalid", `Titles can be at most ${LIMITS.title} characters.`);
  }
  return title;
}

/** Past ones too: a task may have been due before anyone wrote it down. */
export function validStartAt(at: number) {
  if (!isInstant(at)) fail("invalid", "Choose a valid start time.");
  return at;
}

/** A whole number of milliseconds, from 1970 until years get a fifth digit. */
export function isInstant(at: number) {
  return Number.isInteger(at) && at >= 0 && at < Date.UTC(10_000, 0);
}

/** "Bug" and "bug" are the same label. */
export function labelKey(label: string) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Tidies labels up. Of the same label twice, the first one stays. */
export function validLabels(input: string[]) {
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

/** Text is stored as written, so only its length is checked. */
export function checkLength(text: string) {
  if (text.length > LIMITS.text) {
    fail(
      "invalid",
      `Text can be at most ${LIMITS.text.toLocaleString("en-US")} characters.`,
    );
  }
}

/** What to search for. Convex search takes at most 16 words. */
export function searchWords(text: string) {
  return text.trim().split(/\s+/).slice(0, 16).join(" ");
}

/** Keeps a page small, whatever size the caller asks for. */
export function limitPage<Options extends { numItems: number }>(
  options: Options,
) {
  return { ...options, numItems: Math.min(options.numItems, LIMITS.page) };
}

import type { FunctionReturnType } from "convex/server";
import { v } from "convex/values";
import type { ComponentApi } from "../../component/_generated/component.js";
import type { News, TaskCard, TimelineEntry } from "../../shared.js";
import {
  finishUpload,
  nameOf,
  part,
  refuse,
  startFrom,
  type Agent,
  type MakeTool,
} from "./agent.js";

/** How much text one answer has at most, in characters. */
const DESCRIPTION = 20_000;
const COMMENTS = 30_000;
/** Of one comment, before and after those above are used up. */
const COMMENT = 10_000;
const SHORT_COMMENT = 500;

/** How many entries of the timeline, and tasks in a list, come at once. */
const PAGE = 20;
/** How many pages one call goes through for the tasks that match. */
const PAGES = 25;

const vUploads = v.array(
  v.object({
    uploadId: v.string(),
    storageId: v.string(),
    name: v.string(),
  }),
);

export function taskTools(make: MakeTool) {
  return {
    my_tasks: make({
      description:
        'What to do when your person says "go through my tasks": `todo` has their tasks you can work on now, in order. `why` is "ready" (its start time has come), "approved" (start_task, read what that returns, then do `nextStep`) or "news" (someone reacted since you worked on it). `inProgress` was started already, maybe by an agent that stopped. Tell your person about those. `waitingForPerson` needs them and not you. `news` is the last thing someone did since.',
      args: {},
      does: "read",
      handler: async (agent) => {
        const todo = await agent.ctx.runQuery(agent.component.agents.todo, {
          userId: agent.userId,
          now: Date.now(),
        });
        const { hasMore } = todo;
        const newsIn = async (news: News | null) =>
          news
            ? {
                by: nameOf(news.by),
                at: await agent.time(news.at),
                change: news.change,
                comment: news.commentId ?? undefined,
              }
            : undefined;
        return {
          todo: await Promise.all(
            todo.tasks.map(async ({ task, why }) => ({
              ...(await agent.card(task)),
              why: why.type,
              nextStep: why.type === "approved" ? why.nextStep : undefined,
              news: why.type === "ready" ? undefined : await newsIn(why.news),
            })),
          ),
          moreTodo: hasMore.tasks
            ? "There is more to do than fits here. Finish some, then call this again."
            : undefined,
          inProgress: await Promise.all(
            todo.inProgress.map(async (one) => ({
              ...(await agent.card(one.task)),
              startedAt: await agent.time(one.startedAt),
              startedBy: nameOf(one.startedBy),
              viaAgent: one.via === "mcp" || undefined,
              news: await newsIn(one.news),
            })),
          ),
          waitingForPerson: await Promise.all(
            todo.waiting.map((task) => agent.card(task)),
          ),
          alsoLeftOut:
            hasMore.inProgress || hasMore.waiting
              ? 'Some tasks that are in progress or wait for your person. list_tasks with assignee "me" has them all.'
              : undefined,
          aboutTimeZone: await agent.aboutTimeZone(),
        };
      },
    }),

    read_task: make({
      description:
        "One task: its description, files, and comments and changes, newest first. `startFrom` has files to begin with. `older` is the value this gave you for the entries before those. For the rest of a long text, pass `from`, with `comment` when it is a comment's and without for the description.",
      args: {
        task: v.number(),
        older: v.optional(v.string()),
        comment: v.optional(v.string()),
        from: v.optional(v.number()),
      },
      does: "read",
      handler: async (agent, args) => {
        if (args.comment !== undefined) {
          return await readComment(
            agent,
            args.task,
            args.comment,
            args.from ?? 0,
          );
        }
        if (args.from !== undefined) {
          const { number, description } = await agent.task(args.task);
          return {
            task: number,
            description: describe(description, args.from, number),
          };
        }
        return await readTask(agent, args.task, args.older);
      },
    }),

    start_task: make({
      description:
        "Call this before you work on a task from my_tasks. Moves it to in_progress, so that no other agent does it too, and returns what read_task does. Only for tasks assigned to your person. If it says the task is being worked on already, go on with the next one, unless your person told you to go on with this one: then use read_task. Ends a request for approval that is waiting.",
      args: { task: v.number() },
      does: "change",
      handler: async (agent, args) => {
        const { id: taskId } = await agent.task(args.task);
        await agent.ctx.runMutation(agent.component.agents.start, {
          actor: agent.actor,
          taskId,
        });
        return await readTask(agent, args.task);
      },
    }),

    list_tasks: make({
      description:
        'Finds tasks. With `text`, up to 20 whose title or number matches, done and archived ones too. Without, everything that isn\'t done, or one `status`, page by page: pass on `next`. `assignee` is "me", "nobody", a name or an email address.',
      args: {
        text: v.optional(v.string()),
        status: v.optional(
          v.union(
            v.literal("open"),
            v.literal("in_progress"),
            v.literal("needs_you"),
            v.literal("done"),
            v.literal("archived"),
          ),
        ),
        assignee: v.optional(v.string()),
        label: v.optional(v.string()),
        next: v.optional(v.string()),
      },
      does: "read",
      handler: async (agent, args) => {
        const { status, text, label } = args;
        const assigneeId =
          args.assignee === undefined
            ? undefined
            : await agent.staffId(args.assignee);
        const matches = (task: TaskCard) =>
          (assigneeId === undefined ||
            (task.assignee?.id ?? null) === assigneeId) &&
          (label === undefined ||
            task.labels.some(
              (one) => one.toLowerCase() === label.trim().toLowerCase(),
            ));
        if (text?.trim()) {
          const found = await agent.ctx.runQuery(agent.component.tasks.search, {
            userId: agent.userId,
            text,
          });
          return {
            tasks: await Promise.all(
              found
                .filter(matches)
                .filter(
                  (task) =>
                    status === undefined ||
                    status ===
                      (task.archivedAt === null ? task.status : "archived"),
                )
                .map((task) => agent.card(task)),
            ),
          };
        }
        const { found, next } = await walk(agent, status, args.next, matches);
        return {
          tasks: await Promise.all(found.map((task) => agent.card(task))),
          next,
        };
      },
    }),

    create_task: make({
      description:
        'Adds a task. `description` is Markdown. `assignee` is "me", "nobody" (as without it), a name or an email address. `startsAt` is when to begin with it, such as 2027-01-04T09:00, and now without it. With `template`, what you leave out comes from that template, and the task starts from its files. For work that comes back, use create_schedule.',
      args: {
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        labels: v.optional(v.array(v.string())),
        assignee: v.optional(v.string()),
        startsAt: v.optional(v.string()),
        status: v.optional(
          v.union(v.literal("open"), v.literal("needs_you"), v.literal("done")),
        ),
        template: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { assignee, startsAt, template: templateId, ...fields } = args;
        const { number } = await agent.ctx.runMutation(
          agent.component.tasks.create,
          {
            ...fields,
            actor: agent.actor,
            templateId,
            ...(await assigneeAndStart(agent, assignee, startsAt)),
          },
        );
        return {
          ...(await agent.changed(number)),
          aboutTimeZone: startsAt && (await agent.aboutTimeZone()),
        };
      },
    }),

    update_task: make({
      description:
        'Changes what you give and leaves the rest. A new `description` replaces the whole old one. `assignee` is "me", "nobody", a name or an email address.',
      args: {
        task: v.number(),
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        addLabels: v.optional(v.array(v.string())),
        removeLabels: v.optional(v.array(v.string())),
        assignee: v.optional(v.string()),
        startsAt: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { task, assignee, startsAt, ...fields } = args;
        const { id: taskId } = await agent.task(task);
        await agent.ctx.runMutation(agent.component.tasks.update, {
          ...fields,
          actor: agent.actor,
          taskId,
          ...(await assigneeAndStart(agent, assignee, startsAt)),
        });
        return {
          ...(await agent.changed(task)),
          aboutTimeZone: startsAt && (await agent.aboutTimeZone()),
        };
      },
    }),

    move_task: make({
      description:
        '`to` is "needs_you" when a person has to answer or look, "done" when nothing is left, "open" to put it back, or "archived" to take a done task off the board. An archived task comes back with "done". `below` is the task to place it under, instead of at the top. To begin work, use start_task. Moving a task out of needs_you ends a request for approval that is waiting.',
      args: {
        task: v.number(),
        to: v.union(
          v.literal("open"),
          v.literal("needs_you"),
          v.literal("done"),
          v.literal("archived"),
        ),
        below: v.optional(v.number()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { ctx, component, actor } = agent;
        const { to } = args;
        const task = await agent.task(args.task);
        if (to === "archived") {
          await ctx.runMutation(component.tasks.archive, {
            actor,
            taskId: task.id,
          });
        } else if (task.archivedAt !== null) {
          if (to !== "done") {
            refuse(`#${args.task} is archived. Move it to "done" first.`);
          }
          await ctx.runMutation(component.tasks.restore, {
            actor,
            taskId: task.id,
          });
        } else {
          await ctx.runMutation(component.tasks.move, {
            actor,
            taskId: task.id,
            status: to,
            afterTaskId:
              args.below === undefined
                ? undefined
                : (await agent.task(args.below)).id,
          });
        }
        return await agent.changed(args.task);
      },
    }),

    add_comment: make({
      description:
        "Writes a comment on a task, in Markdown, such as what you did or a question. For files in it, upload them with start_upload first. To give someone a document, use add_file.",
      args: {
        task: v.number(),
        text: v.string(),
        uploads: v.optional(vUploads),
      },
      does: "change",
      handler: async (agent, args) => {
        const { ctx, component, actor } = agent;
        const { id: taskId } = await agent.task(args.task);
        const uploads = args.uploads ?? [];
        for (const { name, ...upload } of uploads) {
          await finishUpload(agent, upload, name);
        }
        const comment = await ctx.runMutation(component.comments.add, {
          actor,
          taskId,
          body: args.text,
          uploadIds: uploads.map(({ uploadId }) => uploadId),
        });
        return { comment, ...(await agent.changed(args.task)) };
      },
    }),

    edit_comment: make({
      description:
        "Replaces the text of a comment that your person wrote, or you for them. With null for `text`, deletes it for good.",
      args: { comment: v.string(), text: v.nullable(v.string()) },
      does: "destroy",
      handler: async (agent, { comment: commentId, text }) => {
        const { ctx, component, actor } = agent;
        if (text === null) {
          await ctx.runMutation(component.comments.remove, {
            actor,
            commentId,
          });
          return { deleted: commentId };
        }
        await ctx.runMutation(component.comments.edit, {
          actor,
          commentId,
          body: text,
        });
        return { comment: commentId };
      },
    }),
  };
}

async function assigneeAndStart(
  agent: Agent,
  assignee: string | undefined,
  startsAt: string | undefined,
) {
  return {
    assigneeId:
      assignee === undefined ? undefined : await agent.staffId(assignee),
    startAt:
      startsAt === undefined ? undefined : await agent.parseTime(startsAt),
  };
}

const UNFINISHED = ["in_progress", "needs_you", "open"] as const;

/**
 * Goes through the board for tasks that match, and says where it stopped. It
 * takes whole pages, because a page can't be picked up in the middle.
 */
async function walk(
  agent: Agent,
  status: TaskCard["status"] | "archived" | undefined,
  next: string | undefined,
  matches: (task: TaskCard) => boolean,
) {
  const { ctx, component, userId } = agent;
  const columns = status === undefined ? UNFINISHED : [status];
  // "2:abc" is the column with this index, from the cursor abc.
  let [column, cursor] = [0, null as string | null];
  if (next !== undefined) {
    const parts = /^(\d):(.*)$/s.exec(next);
    if (!parts) refuse("Pass `next` exactly as you got it, or leave it out.");
    [column, cursor] = [Number(parts[1]), parts[2] || null];
  }
  const found: TaskCard[] = [];
  for (let n = 0; n < PAGES && found.length < PAGE; n++) {
    const at = columns.at(column);
    if (at === undefined) return { found };
    const paginationOpts = { numItems: PAGE, cursor };
    const page: FunctionReturnType<ComponentApi["tasks"]["column"]> =
      at === "archived"
        ? await ctx.runQuery(component.tasks.archived, {
            userId,
            paginationOpts,
          })
        : await ctx.runQuery(component.tasks.column, {
            userId,
            status: at,
            paginationOpts,
          });
    found.push(...page.page.filter(matches));
    [column, cursor] = page.isDone
      ? [column + 1, null]
      : [column, page.continueCursor];
  }
  if (column >= columns.length) return { found };
  return { found, next: `${column}:${cursor ?? ""}` };
}

async function readTask(agent: Agent, number: number, older?: string) {
  const { ctx, component, userId } = agent;
  const task = await agent.task(number);
  // After the task, so nothing can be missing here that was there by its
  // `changedAt`.
  const timeline = await ctx.runQuery(component.timeline.list, {
    userId,
    taskId: task.id,
    paginationOpts: { numItems: PAGE, cursor: older ?? null },
  });
  const history = {
    timeline: await timelineOf(agent, number, timeline.page),
    older: timeline.isDone ? undefined : timeline.continueCursor,
  };
  if (older !== undefined) return { task: number, ...history };

  const files = await ctx.runQuery(component.files.list, {
    userId,
    taskId: task.id,
    paginationOpts: { numItems: PAGE, cursor: null },
  });
  await ctx.runMutation(component.agents.markRead, {
    actor: agent.actor,
    taskId: task.id,
    upTo: task.changedAt,
  });
  const nextStep = task.awaitingApproval?.version.approval?.nextStep;
  return {
    ...(await agent.card(task)),
    createdBy: nameOf(task.createdBy),
    description: describe(task.description, 0, number),
    startFrom: startFrom(task.startingFiles),
    waitingForApproval: task.awaitingApproval
      ? {
          ...(await agent.fileCard(task.awaitingApproval)),
          nextStep: nextStep ?? undefined,
        }
      : undefined,
    files: await Promise.all(files.page.map((file) => agent.fileCard(file))),
    moreFiles: files.isDone ? undefined : "list_files has the rest.",
    ...history,
  };
}

function describe(description: string, from: number, task: number) {
  return part(
    description,
    from,
    DESCRIPTION,
    (next) => `read_task with task ${task} and from ${next}`,
  );
}

async function readComment(
  agent: Agent,
  task: number,
  commentId: string,
  from: number,
) {
  const { ctx, component, userId } = agent;
  const comment = await ctx.runQuery(component.comments.get, {
    userId,
    commentId,
  });
  if (!comment) refuse("That comment is gone.");
  return {
    comment: commentId,
    by: nameOf(comment.by),
    ...part(comment.body, from, DESCRIPTION, (next) =>
      readOnComment(task, commentId, next),
    ),
  };
}

const readOnComment = (task: number, commentId: string, from: number) =>
  `read_task with task ${task}, comment ${commentId} and from ${from}`;

async function timelineOf(
  agent: Agent,
  task: number,
  entries: TimelineEntry[],
) {
  const timeline = [];
  let room = COMMENTS;
  for (const { at, by, via, fromSchedule, change } of entries) {
    const entry = {
      at: await agent.time(at),
      by: nameOf(by),
      viaAgent: via === "mcp" || undefined,
      fromSchedule: fromSchedule || undefined,
    };
    if (change.type !== "commented") {
      timeline.push({ ...entry, ...(await plain(agent, change)) });
      continue;
    }
    const { comment } = change;
    if (!comment) {
      timeline.push({ ...entry, change: "wrote a comment and deleted it" });
      continue;
    }
    const length = Math.max(SHORT_COMMENT, Math.min(COMMENT, room));
    room -= Math.min(length, comment.body.length);
    timeline.push({
      ...entry,
      change: "commented",
      comment: comment.id,
      // Whether `edit_comment` works on it.
      canEdit: comment.mine || undefined,
      editedAt: comment.editedAt
        ? await agent.time(comment.editedAt)
        : undefined,
      ...part(comment.body, 0, length, (next) =>
        readOnComment(task, comment.id, next),
      ),
      files:
        comment.files.length > 0
          ? comment.files.map(({ id, name }) => ({ file: id, name }))
          : undefined,
    });
  }
  return timeline;
}

/** A change without ids of people, and with times that can be read. */
async function plain(
  agent: Agent,
  change: Exclude<TimelineEntry["change"], { type: "commented" }>,
) {
  const { type, ...details } = change;
  if (change.type === "assigned") {
    const { from, to } = change;
    return {
      change: type,
      from: from && nameOf(from),
      to: to && nameOf(to),
    };
  }
  if (change.type === "rescheduled") {
    return {
      change: type,
      from: await agent.time(change.from),
      to: await agent.time(change.to),
    };
  }
  return { change: type, ...details };
}

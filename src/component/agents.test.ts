import { expect, test } from "vitest";
import { LIMITS, type Todo } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  expectError,
  upload,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const max = actor("max");
const agent = actor("max", "mcp");
const olivia = actor("olivia");
const HOUR = 60 * 60 * 1000;

// A little later, as convex-test gives each mutation a moment of its own, and
// those run ahead of the clock when many come at once.
const todo = (t: TestBackend, userId = "max"): Promise<Todo> =>
  t.query(api.agents.todo, { userId, now: Date.now() + 1000 });
const whys = async (t: TestBackend) =>
  (await todo(t)).tasks.map(({ task, why }) => [task.title, why.type]);
const start = (t: TestBackend, taskId: string, by = agent) =>
  t.mutation(api.agents.start, { actor: by, taskId });
const move = (
  t: TestBackend,
  taskId: string,
  status: "open" | "in_progress" | "needs_you" | "done",
  by = agent,
) => t.mutation(api.tasks.move, { actor: by, taskId, status });
const comment = (t: TestBackend, taskId: string, by = olivia) =>
  t.mutation(api.comments.add, { actor: by, taskId, body: "Hello" });

/** What `read_task` does. */
async function read(t: TestBackend, number: number) {
  const task = await t.query(api.tasks.get, { userId: "max", number });
  await t.mutation(api.agents.markRead, {
    actor: agent,
    taskId: task!.id,
    upTo: task!.changedAt,
  });
}

/** A task of Max's. */
async function setUp(startAt?: number) {
  const { t, ids } = await withStaff("max");
  const { id, number } = await t.mutation(api.tasks.create, {
    actor: olivia,
    title: "Newsletter",
    assigneeId: ids.max,
    startAt,
  });
  return { t, ids, id, number };
}

test("open tasks count once their start time has come, soonest first", async () => {
  const { t, ids } = await setUp();
  const add = (title: string, startAt: number, assigneeId: string | null) =>
    t.mutation(api.tasks.create, { actor: olivia, title, startAt, assigneeId });
  const now = Date.now();
  await add("Overdue", now - 50 * HOUR, ids.max);
  await add("Tomorrow", now + 24 * HOUR, ids.max);
  await add("Nobody's", now, null);
  await add("Olivia's", now, ids.olivia);
  expect(await whys(t)).toEqual([
    ["Overdue", "ready"],
    ["Newsletter", "ready"],
  ]);
});

test("an answer is cut off, and says so", async () => {
  const { t, ids } = await setUp();
  for (let n = 1; n < LIMITS.agentTasks; n++) {
    await t.mutation(api.tasks.create, {
      actor: olivia,
      title: "One more",
      assigneeId: ids.max,
    });
  }
  const nothing = { tasks: false, inProgress: false, waiting: false };
  expect((await todo(t)).hasMore).toEqual(nothing);
  await t.mutation(api.tasks.create, {
    actor: olivia,
    title: "Too many",
    assigneeId: ids.max,
  });
  const { tasks, hasMore } = await todo(t);
  expect(tasks).toHaveLength(LIMITS.agentTasks);
  expect(hasMore).toEqual({ ...nothing, tasks: true });
});

test("many tasks that wait for the person don't look like more to do", async () => {
  const { t, ids } = await setUp();
  for (let n = 0; n <= LIMITS.agentTasks; n++) {
    await t.mutation(api.tasks.create, {
      actor: olivia,
      title: "For Max himself",
      assigneeId: ids.max,
      status: "needs_you",
    });
  }
  const { tasks, waiting, hasMore } = await todo(t);
  expect([tasks.length, waiting.length]).toEqual([1, LIMITS.agentTasks]);
  expect(hasMore).toEqual({ tasks: false, inProgress: false, waiting: true });
});

test("a task is started once, by an agent of the person it is for", async () => {
  const { t, id } = await setUp();
  const { id: other } = await t.mutation(api.tasks.create, {
    actor: max,
    title: "For nobody",
  });
  expect(await expectError(start(t, other), "conflict")).toContain("assigned");
  await start(t, id);
  expect(await whys(t)).toEqual([]);
  expect((await todo(t)).inProgress.map(({ task }) => task.id)).toEqual([id]);
  expect(await expectError(start(t, id), "conflict")).toContain("already");
  await move(t, id, "done");
  expect(await expectError(start(t, id), "conflict")).toContain("done");
});

test("two agents that start at the same time can't both have it", async () => {
  const { t, id } = await setUp();
  const results = await Promise.allSettled([start(t, id), start(t, id)]);
  expect(results.map((result) => result.status).sort()).toEqual([
    "fulfilled",
    "rejected",
  ]);
});

test("a task in Needs you is back once someone reacts", async () => {
  const { t, id, number } = await setUp();
  await start(t, id);
  await read(t, number);
  await comment(t, id, agent);
  await move(t, id, "needs_you");
  expect(await todo(t)).toMatchObject({ tasks: [], waiting: [{ id }] });

  const commentId = await comment(t, id);
  expect(await todo(t)).toMatchObject({
    tasks: [
      {
        task: { id },
        why: {
          type: "news",
          news: { by: { name: "Olivia" }, change: "commented", commentId },
        },
      },
    ],
    waiting: [],
  });

  // To look isn't to work: whoever asks next still hears about it.
  await read(t, number);
  expect(await whys(t)).toEqual([["Newsletter", "news"]]);
  await comment(t, id, agent);
  expect(await whys(t)).toEqual([]);
});

test("a comment from while the agent was working isn't missed", async () => {
  const { t, id, number } = await setUp();
  await start(t, id);
  await read(t, number);
  await comment(t, id);
  // The agent doesn't know, and finishes what it was doing.
  await comment(t, id, agent);
  await move(t, id, "needs_you");
  expect(await whys(t)).toEqual([["Newsletter", "news"]]);
  expect(
    await t.query(api.agents.unread, { userId: "max", taskId: id }),
  ).toMatchObject({ change: "commented", by: { name: "Olivia" } });

  // One that it has read before it went on is dealt with.
  await start(t, id);
  await read(t, number);
  await move(t, id, "needs_you");
  expect(await whys(t)).toEqual([]);
  expect(
    await t.query(api.agents.unread, { userId: "max", taskId: id }),
  ).toBeNull();
});

test("the person's own words are news to their agent", async () => {
  const { t, id, number } = await setUp();
  await start(t, id);
  await read(t, number);
  await move(t, id, "needs_you");
  await comment(t, id, max);
  expect(await whys(t)).toEqual([["Newsletter", "news"]]);
});

test("so are an edited comment, and what someone else's agent does", async () => {
  const { t, id, number } = await setUp();
  const commentId = await comment(t, id);
  const mine = await comment(t, id, max);
  await start(t, id);
  await read(t, number);
  await move(t, id, "needs_you");
  // Its own edit isn't.
  await t.mutation(api.comments.edit, {
    actor: agent,
    commentId: mine,
    body: "Shorter",
  });
  expect(await whys(t)).toEqual([]);
  await t.mutation(api.comments.edit, {
    actor: olivia,
    commentId,
    body: "The blue one after all",
  });
  const { tasks } = await todo(t);
  expect(tasks[0].why).toMatchObject({
    news: { change: "comment_edited", commentId, by: { name: "Olivia" } },
  });
  await read(t, number);
  await comment(t, id, agent);
  expect(await whys(t)).toEqual([]);
  await comment(t, id, actor("olivia", "mcp"));
  expect(await whys(t)).toEqual([["Newsletter", "news"]]);
});

test("a task in Needs you that no agent worked on is for the person", async () => {
  const { t, id, number } = await setUp();
  await move(t, id, "needs_you", olivia);
  await comment(t, id);
  await read(t, number);
  expect(await todo(t)).toMatchObject({ tasks: [], waiting: [{ id }] });
});

test("an agent that asked something in a new task hears the answer", async () => {
  const { t, ids } = await setUp();
  const { id } = await t.mutation(api.tasks.create, {
    actor: agent,
    title: "Which date?",
    status: "needs_you",
    assigneeId: ids.max,
  });
  expect(await whys(t)).toEqual([["Newsletter", "ready"]]);
  // Nothing to read again yet, for the one that wrote it.
  expect(
    await t.query(api.agents.unread, { userId: "max", taskId: id }),
  ).toBeNull();
  await comment(t, id, max);
  expect(await whys(t)).toEqual([
    ["Which date?", "news"],
    ["Newsletter", "ready"],
  ]);
});

test("what is left after an approval can be started, once", async () => {
  const { t, id } = await setUp();
  const fileId = await t.mutation(api.files.add, {
    actor: agent,
    uploadId: await upload(t, agent),
    taskId: id,
  });
  const file = await t.query(api.files.get, { userId: "max", fileId });
  const versionId = file!.version.id;
  const approve = async (nextStep?: string) => {
    const approvalId = await t.mutation(api.approvals.request, {
      actor: agent,
      taskId: id,
      versionId,
      nextStep,
    });
    await t.mutation(api.approvals.approve, {
      actor: olivia,
      approvalId,
      versionId,
    });
  };
  await start(t, id);
  await approve("I'll send it");
  const { tasks, inProgress } = await todo(t);
  expect(tasks).toMatchObject([
    { task: { id }, why: { type: "approved", nextStep: "I'll send it" } },
  ]);
  expect(inProgress).toEqual([]);
  // It is still the first thing to do, and what came since is worth reading.
  const commentId = await comment(t, id);
  expect((await todo(t)).tasks[0].why).toMatchObject({
    type: "approved",
    news: { change: "commented", commentId },
  });
  // Nobody approves and starts in the same millisecond.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await start(t, id);
  await expectError(start(t, id), "conflict");
  expect(await todo(t)).toMatchObject({
    tasks: [],
    inProgress: [
      { task: { id }, startedBy: { name: "Max" }, via: "mcp", news: null },
    ],
  });
});

test("a new chat can tell who started a task, and what came after", async () => {
  const { t, id, number } = await setUp();
  await comment(t, id);
  await start(t, id);
  await read(t, number);
  const [before] = (await todo(t)).inProgress;
  // The comment was there when the agent started.
  expect(before).toMatchObject({
    startedBy: { name: "Max" },
    via: "mcp",
    news: null,
  });
  expect(Date.now() - before.startedAt).toBeLessThan(HOUR);
  const commentId = await comment(t, id);
  expect((await todo(t)).inProgress).toMatchObject([
    { task: { id }, news: { change: "commented", commentId } },
  ]);
});

test("a comment counts when its writer put the task in In progress", async () => {
  const { t, id, number } = await setUp();
  await start(t, id);
  await read(t, number);
  await move(t, id, "needs_you");
  await comment(t, id);
  await move(t, id, "in_progress", olivia);
  expect((await todo(t)).inProgress).toMatchObject([
    {
      startedBy: { name: "Olivia" },
      via: "app",
      news: { by: { name: "Olivia" }, change: "moved" },
    },
  ]);
});

test("tidying a task up doesn't make its past news", async () => {
  const { t, id } = await setUp();
  await comment(t, id);
  await move(t, id, "needs_you", olivia);
  await t.mutation(api.tasks.update, {
    actor: agent,
    taskId: id,
    addLabels: ["Newsletter"],
  });
  expect(await todo(t)).toMatchObject({ tasks: [], waiting: [{ id }] });
  // What comes after that is.
  await comment(t, id);
  expect(await whys(t)).toEqual([["Newsletter", "news"]]);
});

test("a next step is gone once the task is moved", async () => {
  const { t, id } = await setUp();
  await move(t, id, "in_progress", max);
  await t.run(
    async (ctx) =>
      await ctx.db.patch("tasks", ctx.db.normalizeId("tasks", id)!, {
        nextStep: "Send it",
      }),
  );
  expect(await whys(t)).toEqual([["Newsletter", "approved"]]);
  await move(t, id, "needs_you", max);
  await move(t, id, "in_progress", max);
  expect(await whys(t)).toEqual([]);
});

test("everyone has their own list, and only staff do", async () => {
  const { t, ids } = await setUp();
  expect((await todo(t, "olivia")).tasks).toEqual([]);
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  await expectError(todo(t), "not_staff");
});

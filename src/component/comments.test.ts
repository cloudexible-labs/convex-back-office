import { expect, test } from "vitest";
import { LIMITS } from "../shared.js";
import { api } from "./_generated/api.js";
import { actor, expectError, withStaff } from "./setup.test.js";

async function withComment() {
  const { t, ids } = await withStaff("max");
  const { id: taskId } = await t.mutation(api.tasks.create, {
    actor: actor("olivia"),
    title: "Task",
  });
  const commentId = await t.mutation(api.comments.add, {
    actor: actor("max", "mcp"),
    taskId,
    body: "First version",
  });
  const latest = async (userId: string) =>
    (
      await t.query(api.timeline.list, {
        userId,
        taskId,
        paginationOpts: { numItems: 1, cursor: null },
      })
    ).page[0];
  return { t, ids, taskId, commentId, latest };
}

test("a comment shows up in the timeline, marked as its author's", async () => {
  const { commentId, latest } = await withComment();
  expect(await latest("max")).toMatchObject({
    by: { name: "Max" },
    via: "mcp",
    change: {
      type: "commented",
      comment: {
        id: commentId,
        body: "First version",
        editedAt: null,
        mine: true,
      },
    },
  });
  expect(await latest("olivia")).toMatchObject({
    change: { comment: { mine: false } },
  });
});

test("only the author can edit or delete, not even an owner", async () => {
  const { t, commentId, latest } = await withComment();
  const olivia = { actor: actor("olivia"), commentId };
  const max = { actor: actor("max"), commentId };
  await expectError(
    t.mutation(api.comments.edit, { ...olivia, body: "Changed" }),
    "not_author",
  );
  await expectError(t.mutation(api.comments.remove, olivia), "not_author");

  await t.mutation(api.comments.edit, { ...max, body: "Second version" });
  expect(await latest("olivia")).toMatchObject({
    change: {
      comment: { body: "Second version", editedAt: expect.any(Number) },
    },
  });

  await t.mutation(api.comments.remove, max);
  expect(await latest("olivia")).toMatchObject({
    by: { name: "Max" },
    change: { type: "commented", comment: null },
  });
  expect(
    await t.run(async (ctx) => await ctx.db.query("comments").first()),
  ).toBeNull();
  await expectError(t.mutation(api.comments.remove, max), "not_found");
});

test("a comment needs text, and not too much of it", async () => {
  const { t, taskId, commentId } = await withComment();
  for (const body of [" \n ", "x".repeat(LIMITS.text + 1)]) {
    await expectError(
      t.mutation(api.comments.add, { actor: actor("max"), taskId, body }),
      "invalid",
    );
    await expectError(
      t.mutation(api.comments.edit, { actor: actor("max"), commentId, body }),
      "invalid",
    );
  }
});

test("ids that aren't a comment's give a clean error", async () => {
  const { t, taskId } = await withComment();
  for (const commentId of ["nonsense", "", taskId]) {
    await expectError(
      t.mutation(api.comments.remove, { actor: actor("max"), commentId }),
      "not_found",
    );
  }
});

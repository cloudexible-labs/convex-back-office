import { expect, test } from "vitest";
import { LIMITS } from "../shared.js";
import { api } from "./_generated/api.js";
import type { Id } from "./_generated/dataModel.js";
import {
  actor,
  changes,
  expectError,
  storedFiles,
  upload,
  withStaff,
} from "./setup.test.js";

const olivia = actor("olivia");
const max = actor("max");
const agent = actor("max", "mcp");
const paginationOpts = { numItems: 50, cursor: null };

async function withTask() {
  const { t, ids } = await withStaff("max", "ivy");
  const task = async (title = "Task") =>
    (await t.mutation(api.tasks.create, { actor: olivia, title })).id;
  const add = async (
    fields: { taskId?: string | null; name?: string; by?: typeof max } = {},
  ) => {
    const { taskId, name, by = max } = fields;
    return await t.mutation(api.files.add, {
      actor: by,
      uploadId: await upload(t, by, name),
      taskId,
    });
  };
  const addVersion = async (fileId: string, name?: string) =>
    await t.mutation(api.files.addVersion, {
      actor: olivia,
      fileId,
      uploadId: await upload(t, olivia, name, "<h1>Hello again</h1>"),
    });
  const get = (fileId: string, userId = "max") =>
    t.query(api.files.get, { userId, fileId });
  const list = async (filters: object = {}) =>
    (
      await t.query(api.files.list, {
        userId: "max",
        paginationOpts,
        ...filters,
      })
    ).page.map((file) => file.name);
  return { t, ids, taskId: await task(), task, add, addVersion, get, list };
}

test("a file on a task, added through someone's agent", async () => {
  const { t, taskId, add, get } = await withTask();
  const fileId = await add({ taskId, by: agent });
  expect(await get(fileId)).toEqual({
    id: fileId,
    name: "letter.html",
    template: null,
    task: { id: taskId, number: 1, title: "Task" },
    commentId: null,
    createdBy: expect.objectContaining({ name: "Max" }),
    createdAt: expect.any(Number),
    canDelete: true,
    approvedVersion: null,
    version: {
      id: expect.any(String),
      number: 1,
      fileName: "letter.html",
      type: "html",
      size: 14,
      createdBy: expect.objectContaining({ name: "Max" }),
      via: "mcp",
      createdAt: expect.any(Number),
      approval: null,
    },
  });
  expect(await changes(t, taskId)).toEqual([
    { type: "file_added", file: { id: fileId, name: "letter.html" } },
    { type: "created" },
  ]);
});

test("versions are added and never replaced", async () => {
  const { t, taskId, add, addVersion, get } = await withTask();
  const fileId = await add({ taskId });
  const first = (await get(fileId))!.version;
  const secondId = await addVersion(fileId, "final.md");
  expect(await get(fileId)).toMatchObject({
    name: "letter.html",
    version: {
      id: secondId,
      number: 2,
      fileName: "final.md",
      type: "markdown",
    },
  });
  const { page } = await t.query(api.files.versions, {
    userId: "max",
    fileId,
    paginationOpts,
  });
  expect(page.map(({ id }) => id)).toEqual([secondId, first.id]);
  expect(page[1]).toEqual(first);
  expect((await changes(t, taskId))[0]).toEqual({
    type: "version_added",
    file: { id: fileId, name: "letter.html" },
    version: 2,
  });

  const read = async (versionId: string) => {
    const file = await t.action(api.files.read, { userId: "max", versionId });
    return { ...file, content: new TextDecoder().decode(file.content) };
  };
  expect(await read(first.id)).toEqual({
    fileName: "letter.html",
    type: "html",
    contentType: "text/plain; charset=utf-8",
    content: "<h1>Hello</h1>",
  });
  expect((await read(secondId)).content).toBe("<h1>Hello again</h1>");
});

test("a file can only have so many versions", async () => {
  const { t, add, addVersion } = await withTask();
  const fileId = await add();
  await t.run(async (ctx) => {
    const version = (await ctx.db.query("versions").first())!;
    await ctx.db.patch("versions", version._id, {
      number: LIMITS.versionsPerFile - 1,
    });
  });
  await addVersion(fileId);
  await expectError(addVersion(fileId), "conflict");
});

test("only active staff can open a file, checked every time", async () => {
  const { t, ids, add, get } = await withTask();
  const fileId = await add({ by: actor("ivy") });
  const { version } = (await get(fileId))!;
  const read = (userId: string, versionId = version.id) =>
    t.action(api.files.read, { userId, versionId });
  await read("ivy");
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.ivy });
  await expectError(read("ivy"), "not_staff");
  await expectError(read("stranger"), "not_staff");
  await expectError(read("max", fileId), "not_found");
  // Nor does anything say where it is stored.
  expect(JSON.stringify(await get(fileId))).not.toMatch(/storage/i);
});

test("the library, by name, type and task", async () => {
  const { t, taskId, task, add, addVersion, list } = await withTask();
  const other = await task("Other");
  await add({ taskId, name: "spring letter.html" });
  await add({ taskId, name: "spring notes.md" });
  await add({ taskId: other, name: "autumn letter.html" });
  const loose = await add({ name: "spring prices.csv" });
  expect(await list()).toEqual([
    "spring prices.csv",
    "autumn letter.html",
    "spring notes.md",
    "spring letter.html",
  ]);
  expect(await list({ type: "html" })).toEqual([
    "autumn letter.html",
    "spring letter.html",
  ]);
  expect(await list({ taskId })).toEqual([
    "spring notes.md",
    "spring letter.html",
  ]);
  expect(await list({ taskId, type: "markdown" })).toEqual(["spring notes.md"]);
  expect(await list({ taskId: null })).toEqual(["spring prices.csv"]);
  expect((await list({ text: " spring " })).sort()).toEqual([
    "spring letter.html",
    "spring notes.md",
    "spring prices.csv",
  ]);
  expect(await list({ text: "letter", taskId, type: "html" })).toEqual([
    "spring letter.html",
  ]);
  expect(await list({ text: "spring", taskId: null })).toEqual([
    "spring prices.csv",
  ]);
  // The type is that of the latest version.
  await addVersion(loose, "prices.md");
  expect(await list({ type: "text" })).toEqual([]);
  expect(await list({ type: "markdown", taskId: null })).toHaveLength(1);

  const first = await t.query(api.files.list, {
    userId: "max",
    paginationOpts: { numItems: 3, cursor: null },
  });
  expect(first).toMatchObject({ page: { length: 3 }, isDone: false });
  expect(
    await list({
      paginationOpts: { numItems: 3, cursor: first.continueCursor },
    }),
  ).toEqual(["spring letter.html"]);
  await expectError(list({ taskId: "nonsense" }), "not_found");
});

test("moving a file to another task, or off its task", async () => {
  const { t, taskId, task, add, get } = await withTask();
  const other = await task("Other");
  const fileId = await add({ taskId });
  const move = (to: string | null) =>
    t.mutation(api.files.move, { actor: olivia, fileId, taskId: to });
  const file = { id: fileId, name: "letter.html" };
  await move(taskId);
  await move(other);
  expect((await get(fileId))?.task?.id).toBe(other);
  expect(await changes(t, taskId)).toMatchObject([
    { type: "file_removed", file },
    { type: "file_added", file },
    { type: "created" },
  ]);
  await move(null);
  expect((await get(fileId))?.task).toBeNull();
  expect(await changes(t, other)).toMatchObject([
    { type: "file_removed", file },
    { type: "file_added", file },
    { type: "created" },
  ]);
  await expectError(move("nonsense"), "not_found");
});

test("a new name is only for the library", async () => {
  const { t, taskId, add, get } = await withTask();
  const fileId = await add({ taskId });
  const rename = (name: string) =>
    t.mutation(api.files.rename, { actor: olivia, fileId, name });
  await rename("  Spring\n letter \u202e");
  await rename("Spring letter");
  expect(await get(fileId)).toMatchObject({
    name: "Spring letter",
    version: { fileName: "letter.html", type: "html" },
  });
  expect(await changes(t, taskId)).toMatchObject([
    {
      type: "file_renamed",
      file: { id: fileId, name: "Spring letter" },
      from: "letter.html",
    },
    { type: "file_added", file: { name: "letter.html" } },
    { type: "created" },
  ]);
  for (const name of [" \n ", "x".repeat(LIMITS.fileName + 1)]) {
    await expectError(rename(name), "invalid");
  }
});

test("whoever added a file can delete it, and so can an owner", async () => {
  const { t, taskId, add, addVersion, get } = await withTask();
  const mine = await add({ taskId });
  // Not theirs because they added a version.
  const olivias = await add({ taskId, by: olivia });
  await addVersion(mine);
  expect((await get(mine, "ivy"))?.canDelete).toBe(false);
  expect((await get(olivias, "max"))?.canDelete).toBe(false);
  expect((await get(mine, "olivia"))?.canDelete).toBe(true);
  const remove = (by: string, fileId: string) =>
    t.mutation(api.files.remove, { actor: actor(by), fileId });
  await expectError(remove("ivy", mine), "not_author");
  await expectError(remove("max", olivias), "not_author");

  await remove("max", mine);
  expect(await get(mine)).toBeNull();
  expect(await storedFiles(t)).toHaveLength(1);
  // The timeline still says what it was, without a link to it.
  const gone = { id: null, name: "letter.html" };
  expect(await changes(t, taskId)).toMatchObject([
    { type: "file_deleted", file: gone },
    { type: "version_added", file: gone },
    { type: "file_added", file: { id: olivias } },
    { type: "file_added", file: gone },
    { type: "created" },
  ]);
  await expectError(remove("max", mine), "not_found");

  await remove("olivia", await add({ by: max }));
  await remove("olivia", olivias);
  expect(await storedFiles(t)).toEqual([]);
  expect(
    await t.run(async (ctx) => await ctx.db.query("versions").first()),
  ).toBeNull();
});

test("files in a comment", async () => {
  const { t, taskId, list } = await withTask();
  const comment = async (body: string, names: string[], by = max) =>
    await t.mutation(api.comments.add, {
      actor: by,
      taskId,
      body,
      uploadIds: await Promise.all(names.map((name) => upload(t, by, name))),
    });
  const commentId = await comment("", ["a.html", "b.md"]);
  const [{ id: a }, { id: b }] = await t.run(async (ctx) =>
    (await ctx.db.query("files").take(5)).map(({ _id }) => ({ id: _id })),
  );
  expect(await changes(t, taskId)).toMatchObject([
    { type: "file_added", file: { id: b, name: "b.md" } },
    { type: "file_added", file: { id: a, name: "a.html" } },
    {
      type: "commented",
      comment: {
        body: "",
        files: [{ id: a, name: "a.html", commentId }, { id: b }],
      },
    },
    { type: "created" },
  ]);
  expect(await list({ taskId })).toEqual(["b.md", "a.html"]);

  // Off the task is out of the comment.
  await t.mutation(api.files.move, { actor: max, fileId: b, taskId: null });
  await t.mutation(api.files.move, { actor: max, fileId: b, taskId });
  expect((await changes(t, taskId))[4]).toMatchObject({
    comment: { files: [{ id: a }] },
  });

  // The files are still the task's when the comment goes.
  await t.mutation(api.comments.edit, { actor: max, commentId, body: "" });
  await t.mutation(api.comments.remove, { actor: max, commentId });
  expect(await list({ taskId })).toEqual(["b.md", "a.html"]);
  expect((await changes(t, taskId)).slice(3)).toMatchObject([
    { type: "file_added", file: { id: a } },
    { type: "commented", comment: null },
    { type: "created" },
  ]);
  expect(
    (await t.run(async (ctx) => await ctx.db.get("files", a as Id<"files">)))
      ?.commentId,
  ).toBeUndefined();

  await expectError(comment(" ", []), "invalid");
  const many = Array.from({ length: LIMITS.filesPerComment + 1 }, () => "a.md");
  await expectError(comment("Too many", many), "invalid");
  // All of it or nothing.
  const before = (await changes(t, taskId)).length;
  const uploadIds = [await upload(t, max), await upload(t, olivia)];
  await expectError(
    t.mutation(api.comments.add, { actor: max, taskId, body: "x", uploadIds }),
    "not_found",
  );
  expect(await changes(t, taskId)).toHaveLength(before);
  expect(await list({ taskId })).toHaveLength(2);
});

test("ids that aren't a file's give a clean error", async () => {
  const { t, taskId, get } = await withTask();
  const uploadId = await upload(t, max);
  for (const fileId of ["nonsense", "", taskId]) {
    expect(await get(fileId)).toBeNull();
    await expectError(
      t.query(api.files.versions, { userId: "max", fileId, paginationOpts }),
      "not_found",
    );
    for (const promise of [
      t.mutation(api.files.addVersion, { actor: max, fileId, uploadId }),
      t.mutation(api.files.rename, { actor: max, fileId, name: "x" }),
      t.mutation(api.files.move, { actor: max, fileId, taskId: null }),
      t.mutation(api.files.remove, { actor: max, fileId }),
    ]) {
      await expectError(promise, "not_found");
    }
  }
  // The upload is still there for the right one.
  await t.mutation(api.files.add, { actor: max, uploadId, taskId });
});

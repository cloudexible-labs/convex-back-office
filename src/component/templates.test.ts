import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LIMITS, type Rule } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  changes,
  expectError,
  storedFiles,
  upload,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const olivia = { actor: actor("olivia") };
const max = { actor: actor("max") };
const me = { userId: "max" };

const mondays: Rule = {
  unit: "week",
  interval: 1,
  weekdays: ["mon"],
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null,
};
/** The same, as a template suggests it. */
const suggestion = {
  unit: "week" as const,
  interval: 1,
  weekdays: ["mon" as const],
  time: "09:00",
};

// The Friday before that.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime("2027-01-01T12:00Z");
});
afterEach(() => {
  vi.useRealTimers();
});

/** Olivia's template, with one file to start from. */
async function withTemplate() {
  const { t, ids } = await withStaff("max");
  const templateId = await t.mutation(api.templates.create, {
    ...olivia,
    title: "Send the newsletter",
    summary: "What is new, once a week",
    description: "Start from `email.html`",
    labels: ["marketing"],
    needs: ["Release notes (read access)"],
    schedule: suggestion,
    uploadIds: [await upload(t, olivia.actor, "email.html", "<h1>One</h1>")],
  });
  const template = async () =>
    (await t.query(api.templates.get, { ...me, templateId }))!;
  const [file] = (await template()).files;
  return {
    t,
    ids,
    templateId,
    template,
    fileId: file.id,
    change: (fields: object) =>
      t.mutation(api.templates.update, { ...max, templateId, ...fields }),
    addVersion: async (content: string) =>
      await t.mutation(api.files.addVersion, {
        ...max,
        fileId: file.id,
        uploadId: await upload(t, max.actor, "email.html", content),
      }),
    follow: async (fields: object = {}) =>
      await t.mutation(api.schedules.create, {
        ...max,
        templateId,
        rule: mondays,
        ...fields,
      }),
  };
}

const readTask = async (t: TestBackend, number: number) =>
  (await t.query(api.tasks.get, { ...me, number }))!;
const readSchedule = async (t: TestBackend, scheduleId: string) =>
  (await t.query(api.schedules.get, { ...me, scheduleId }))!;
async function readFile(t: TestBackend, versionId: string) {
  const { content } = await t.action(api.files.read, { ...me, versionId });
  return new TextDecoder().decode(content);
}
/** As "name version". */
const starts = (from: {
  startingFiles: { name: string; version: { number: number } }[];
}) =>
  from.startingFiles.map(({ name, version }) => `${name} ${version.number}`);

describe("templates", () => {
  test("have words, a suggestion, needs and files", async () => {
    const { t, ids, templateId, template } = await withTemplate();
    expect(await template()).toEqual({
      id: templateId,
      title: "Send the newsletter",
      summary: "What is new, once a week",
      description: "Start from `email.html`",
      labels: ["marketing"],
      needs: ["Release notes (read access)"],
      schedule: suggestion,
      source: null,
      createdBy: expect.objectContaining({ id: ids.olivia }),
      createdAt: expect.any(Number),
      files: [
        expect.objectContaining({
          name: "email.html",
          task: null,
          template: { id: templateId, title: "Send the newsletter" },
          canDelete: false, // It is Olivia's, and Max looks at it.
        }),
      ],
      schedules: [],
    });
    await t.mutation(api.templates.create, { ...max, title: "A smaller one" });
    const list = await t.query(api.templates.list, me);
    expect(list.map(({ title }) => title)).toEqual([
      "A smaller one",
      "Send the newsletter",
    ]);
  });

  test("anyone on staff can change every part of one", async () => {
    const { t, template, change, fileId } = await withTemplate();
    await change({
      title: "  Send   the update ",
      summary: "",
      needs: ["A", " A ", "", "B"],
      labels: ["New", "new"],
      schedule: { ...suggestion, weekdays: ["fri", "mon", "fri"] },
    });
    expect(await template()).toMatchObject({
      title: "Send the update",
      summary: "",
      description: "Start from `email.html`",
      needs: ["A", "B"],
      labels: ["New"],
      schedule: { weekdays: ["mon", "fri"] },
    });
    await change({ schedule: null, description: "" });
    await t.mutation(api.files.rename, { ...max, fileId, name: "layout.html" });
    expect(await template()).toMatchObject({
      schedule: null,
      description: "",
      files: [{ name: "layout.html" }],
    });
  });

  test("explain what is wrong with the input", async () => {
    const { t, change } = await withTemplate();
    const refused = async (fields: object) =>
      await expectError(change(fields), "invalid");
    expect(await refused({ title: " " })).toContain("title");
    expect(await refused({ summary: "x".repeat(301) })).toContain("300");
    expect(await refused({ needs: ["x".repeat(201)] })).toContain("200");
    expect(
      await refused({ needs: [..."abcdefghijk"].map((one) => one) }),
    ).toContain("10");
    for (const schedule of [
      { ...suggestion, weekdays: [] },
      { ...suggestion, interval: 0 },
      { unit: "month", interval: 1, day: 32, time: "09:00" },
      { unit: "year", interval: 1, month: 2, day: 30, time: "09:00" },
      { unit: "year", interval: 1, month: 13, day: 1, time: "09:00" },
      { unit: "day", interval: 1, time: "9:00" },
    ]) {
      await refused({ schedule });
    }
    await expectError(t.mutation(api.templates.create, { ...max }), "invalid");
    await expectError(change({ templateId: "nope" }), "not_found");
  });

  test("there is an end to how many there can be, and to their files", async () => {
    const { t, templateId, fileId } = await withTemplate();
    const add = async (name: string) =>
      await t.mutation(api.files.add, {
        ...max,
        templateId,
        uploadId: await upload(t, max.actor, name),
      });
    for (let n = 1; n < LIMITS.filesPerTemplate; n++) await add(`${n}.html`);
    expect(await expectError(add("more.html"), "conflict")).toContain("10");
    // Not one too many, as it is there already.
    await t.mutation(api.files.move, { ...max, fileId, templateId });

    for (let n = 1; n < LIMITS.templates; n++) {
      await t.mutation(api.templates.create, { ...max, title: `${n}` });
    }
    await expectError(
      t.mutation(api.templates.create, { ...max, title: "One more" }),
      "conflict",
    );
  });

  test("a file is on a task or on a template, and never on both", async () => {
    const { t, templateId, template, fileId } = await withTemplate();
    const task = await t.mutation(api.tasks.create, { ...max, title: "x" });
    const both = { taskId: task.id, templateId };
    const uploadId = await upload(t, max.actor);
    await expectError(
      t.mutation(api.files.add, { ...max, uploadId, ...both }),
      "invalid",
    );
    const move = (to: object) =>
      t.mutation(api.files.move, { ...max, fileId, ...to });
    await expectError(move(both), "invalid");
    await expectError(move({}), "invalid");
    await move({ taskId: task.id });
    expect((await template()).files).toEqual([]);
    expect(await t.query(api.files.get, { ...me, fileId })).toMatchObject({
      task: { number: 1 },
      template: null,
    });
    await move({ templateId });
    expect((await template()).files).toHaveLength(1);
    expect((await changes(t, task.id)).map(({ type }) => type)).toEqual([
      "file_removed",
      "file_added",
      "created",
    ]);
    await move({ taskId: null });
    expect(await t.query(api.files.get, { ...me, fileId })).toMatchObject({
      task: null,
      template: null,
    });
  });
});

test("the files of a template have different names, as its text goes by them", async () => {
  const { t, templateId, template, fileId, addVersion } = await withTemplate();
  const add = async (name: string, place: object = { templateId }) =>
    await t.mutation(api.files.add, {
      ...max,
      ...place,
      uploadId: await upload(t, max.actor, name),
    });
  expect(await expectError(add("email.html"), "conflict")).toContain(
    "new version",
  );
  const other = await add("other.html");
  const rename = (name: string) =>
    t.mutation(api.files.rename, { ...max, fileId: other, name });
  await expectError(rename("email.html"), "conflict");
  await rename("Other.html");
  const loose = await add("email.html", {});
  const move = () =>
    t.mutation(api.files.move, { ...max, fileId: loose, templateId });
  await expectError(move(), "conflict");
  // What to do instead, or what makes room for it.
  await addVersion("<h1>Two</h1>");
  await t.mutation(api.files.move, { ...max, fileId, taskId: null });
  await move();
  const names = (await template()).files.map(({ name }) => name);
  expect(names.sort()).toEqual(["Other.html", "email.html"]);

  const versionIds = await Promise.all(
    [fileId, loose].map(
      async (id) =>
        (await t.query(api.files.get, { ...me, fileId: id }))!.version.id,
    ),
  );
  await expectError(
    t.mutation(api.templates.create, { ...max, title: "Both", versionIds }),
    "conflict",
  );
});

describe("a task made from a template", () => {
  test("has its words, and its files as they were then", async () => {
    const { t, templateId, change, addVersion, fileId } = await withTemplate();
    const { id, number } = await t.mutation(api.tasks.create, {
      ...max,
      templateId,
    });
    const before = await readTask(t, number);
    expect(before).toMatchObject({
      title: "Send the newsletter",
      description: "Start from `email.html`",
      labels: ["marketing"],
      scheduleId: null,
      template: { id: templateId, title: "Send the newsletter" },
    });
    expect(starts(before)).toEqual(["email.html 1"]);
    expect(await changes(t, id)).toEqual([
      {
        type: "created",
        template: { id: templateId, title: "Send the newsletter" },
      },
    ]);

    // Everything about the template changes, and nothing about the task.
    await change({ title: "Other", description: "Other", labels: [] });
    await addVersion("<h1>Two</h1>");
    await t.mutation(api.files.rename, { ...max, fileId, name: "new.html" });
    expect(await readTask(t, number)).toEqual(before);
    expect(await readFile(t, before.startingFiles[0].version.id)).toBe(
      "<h1>One</h1>",
    );

    const next = await t.mutation(api.tasks.create, { ...max, templateId });
    expect(starts(await readTask(t, next.number))).toEqual(["new.html 2"]);

    // Also once the template is gone, and its file on another task.
    await t.mutation(api.files.move, { ...max, fileId, taskId: next.id });
    await t.mutation(api.templates.remove, { ...max, templateId });
    expect(await t.query(api.templates.get, { ...me, templateId })).toBeNull();
    const template = { id: null, title: "Send the newsletter" };
    expect(await readTask(t, number)).toEqual({ ...before, template });
    expect(await changes(t, id)).toMatchObject([{ type: "created", template }]);
  });

  test("can have words of its own", async () => {
    const { t, templateId } = await withTemplate();
    const { number } = await t.mutation(api.tasks.create, {
      ...max,
      templateId,
      title: "Send the first one",
      labels: [],
    });
    const task = await readTask(t, number);
    expect(task).toMatchObject({
      title: "Send the first one",
      description: "Start from `email.html`",
      labels: [],
    });
    expect(starts(task)).toEqual(["email.html 1"]);
    await expectError(
      t.mutation(api.tasks.create, { ...max, templateId: "nope" }),
      "not_found",
    );
    await expectError(t.mutation(api.tasks.create, { ...max }), "invalid");
  });

  test("keeps the file it starts from, whoever wants to delete that", async () => {
    const { t, templateId, fileId } = await withTemplate();
    const remove = () => t.mutation(api.files.remove, { ...olivia, fileId });
    await t.mutation(api.tasks.create, { ...max, templateId });
    expect(
      await t.query(api.files.get, { userId: "olivia", fileId }),
    ).toMatchObject({ canDelete: false });
    expect(await expectError(remove(), "conflict")).toContain("template");
    await t.mutation(api.files.move, { ...max, fileId, taskId: null });
    await expectError(remove(), "conflict");
  });

  test("a file that nothing starts from can be deleted", async () => {
    const { t, template, fileId } = await withTemplate();
    await t.mutation(api.files.remove, { ...olivia, fileId });
    expect((await template()).files).toEqual([]);
    expect(await storedFiles(t)).toEqual([]);
  });
});

describe("a repeating task made from a template", () => {
  test("follows it: the next task changes along, and so do later ones", async () => {
    const { t, template, change, addVersion, follow } = await withTemplate();
    const scheduleId = await follow();
    const schedule = await readSchedule(t, scheduleId);
    expect(schedule).toMatchObject({
      title: "Send the newsletter",
      description: "Start from `email.html`",
      labels: ["marketing"],
      template: { title: "Send the newsletter" },
      isTaskUntouched: true,
    });
    expect((await template()).schedules.map(({ id }) => id)).toEqual([
      scheduleId,
    ]);

    await change({ title: "Send the update", labels: ["email"] });
    await addVersion("<h1>Two</h1>");
    const task = await readTask(t, 1);
    expect(task).toMatchObject({ title: "Send the update", labels: ["email"] });
    expect(starts(task)).toEqual(["email.html 2"]);
    expect(starts(await readSchedule(t, scheduleId))).toEqual(["email.html 2"]);
    // It is still the schedule's, so it can still change and move along.
    expect((await readSchedule(t, scheduleId)).isTaskUntouched).toBe(true);
    expect((await changes(t, task.id)).map(({ type }) => type)).toEqual([
      "starting_files_changed",
      "labeled",
      "renamed",
      "created",
    ]);

    await t.mutation(api.tasks.move, {
      ...max,
      taskId: task.id,
      status: "done",
    });
    await change({ description: "Shorter" });
    expect(await readTask(t, 1)).toMatchObject({
      description: "Start from `email.html`",
    });
    const next = await readTask(t, 2);
    expect(next).toMatchObject({ description: "Shorter", scheduleId });
    expect(starts(next)).toEqual(["email.html 2"]);
  });

  test("leaves its next task alone once someone has touched it", async () => {
    const { t, change, addVersion, follow } = await withTemplate();
    const scheduleId = await follow();
    const { id: taskId } = await readTask(t, 1);
    await t.mutation(api.comments.add, { ...max, taskId, body: "On it" });
    await change({ title: "Send the update" });
    await addVersion("<h1>Two</h1>");
    const task = await readTask(t, 1);
    expect(task.title).toBe("Send the newsletter");
    expect(starts(task)).toEqual(["email.html 1"]);
    expect((await readSchedule(t, scheduleId)).title).toBe("Send the update");

    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    const next = await readTask(t, 2);
    expect(next.title).toBe("Send the update");
    expect(starts(next)).toEqual(["email.html 2"]);
  });

  test("has no words of its own, until it stops following", async () => {
    const { t, change, addVersion, follow } = await withTemplate();
    const scheduleId = await follow();
    const update = (fields: object) =>
      t.mutation(api.schedules.update, { ...max, scheduleId, ...fields });
    for (const words of [
      { title: "Mine" },
      { description: "Mine" },
      { labels: ["mine"] },
    ]) {
      await expectError(update(words), "conflict");
    }
    // A form can send everything it shows, with another rule.
    await update({
      title: "Send the newsletter",
      labels: ["marketing"],
      rule: { ...mondays, weekdays: ["tue"] },
    });
    const { template, taskDate } = await readSchedule(t, scheduleId);
    expect(template).not.toBeNull();
    expect(taskDate).toBe("2027-01-05");

    await update({ templateId: null });
    await change({ title: "Send the update" });
    await addVersion("<h1>Two</h1>");
    const schedule = await readSchedule(t, scheduleId);
    expect(schedule).toMatchObject({
      title: "Send the newsletter",
      description: "Start from `email.html`",
      template: null,
    });
    expect(starts(schedule)).toEqual(["email.html 1"]);
    await update({ title: "Mine" });
    expect((await readTask(t, 1)).title).toBe("Mine");
    expect(starts(await readTask(t, 1))).toEqual(["email.html 1"]);
  });

  test("with words of its own it doesn't follow from the start", async () => {
    const { t, change, follow } = await withTemplate();
    const scheduleId = await follow({ title: "Mine" });
    await change({ description: "Other" });
    const schedule = await readSchedule(t, scheduleId);
    expect(schedule).toMatchObject({
      title: "Mine",
      description: "Start from `email.html`",
      template: null,
    });
    expect(starts(schedule)).toEqual(["email.html 1"]);
  });

  test("goes on as it is when the template is deleted", async () => {
    const { t, templateId, fileId, follow } = await withTemplate();
    const scheduleId = await follow();
    const task = await readTask(t, 1);
    await t.mutation(api.templates.remove, { ...max, templateId });
    expect(await readSchedule(t, scheduleId)).toMatchObject({
      title: "Send the newsletter",
      template: null,
      status: "active",
    });
    expect(await readTask(t, 1)).toEqual({
      ...task,
      template: { id: null, title: "Send the newsletter" },
    });
    await t.mutation(api.tasks.move, {
      ...max,
      taskId: task.id,
      status: "done",
    });
    const next = await readTask(t, 2);
    expect(next.description).toBe("Start from `email.html`");
    expect(starts(next)).toEqual(["email.html 1"]);
    // The file is in the library, and can't be deleted while it is needed.
    expect(await t.query(api.files.get, { ...me, fileId })).toMatchObject({
      template: null,
    });
    await expectError(
      t.mutation(api.files.remove, { ...olivia, fileId }),
      "conflict",
    );
  });

  test("a file that is taken off the template is taken off its next task", async () => {
    const { t, fileId, follow } = await withTemplate();
    await follow();
    await t.mutation(api.files.move, { ...max, fileId, taskId: null });
    expect(starts(await readTask(t, 1))).toEqual([]);
    await t.mutation(api.files.remove, { ...olivia, fileId });
  });

  test("a paused one follows too, and one that has ended doesn't", async () => {
    const { t, template, change, follow } = await withTemplate();
    const paused = await follow();
    const ended = await follow();
    await t.mutation(api.schedules.pause, { ...max, scheduleId: paused });
    await t.mutation(api.schedules.end, { ...max, scheduleId: ended });
    await change({ title: "Send the update" });
    expect((await template()).schedules.map(({ id }) => id)).toEqual([paused]);
    expect(await readSchedule(t, ended)).toMatchObject({
      title: "Send the newsletter",
      template: null,
    });
    await t.mutation(api.schedules.resume, { ...max, scheduleId: paused });
    const { task } = await readSchedule(t, paused);
    expect(task?.title).toBe("Send the update");
  });

  test("one that goes on after its last task catches up", async () => {
    const { t, change, follow } = await withTemplate();
    const scheduleId = await follow({
      rule: { ...mondays, endDate: "2027-01-04" },
    });
    const { id: taskId } = await readTask(t, 1);
    const move = (status: "open" | "done") =>
      t.mutation(api.tasks.move, { ...max, taskId, status });
    await move("done");
    await change({ title: "Send the update" });
    expect(await readSchedule(t, scheduleId)).toMatchObject({
      status: "ended",
      title: "Send the newsletter",
    });
    await move("open");
    expect(await readSchedule(t, scheduleId)).toMatchObject({
      status: "active",
      title: "Send the update",
      template: { title: "Send the update" },
    });
  });

  test("each task says what it came from, followed or not", async () => {
    const { t, templateId, change, follow } = await withTemplate();
    const from = async (number: number) => (await readTask(t, number)).template;
    const finish = async (number: number) =>
      await t.mutation(api.tasks.move, {
        ...max,
        taskId: (await readTask(t, number)).id,
        status: "done",
      });
    const template = { id: templateId, title: "Send the newsletter" };
    await follow({ title: "Mine" });
    expect(await from(1)).toEqual(template);
    await finish(1);
    expect(await from(2)).toEqual(template);

    // As the template was called when the task was made, also once it is gone.
    const scheduleId = await follow();
    await change({ title: "Send the update" });
    await t.mutation(api.schedules.update, {
      ...max,
      scheduleId,
      templateId: null,
    });
    await finish(3);
    expect(await from(4)).toEqual({ ...template, title: "Send the update" });
    await t.mutation(api.templates.remove, { ...max, templateId });
    await finish(4);
    expect(await from(5)).toEqual({ id: null, title: "Send the update" });
  });

  test("a task that comes first stays as it was written", async () => {
    const { t, change, addVersion, follow } = await withTemplate();
    // Nobody has touched this one, as its schedule made it.
    const old = await t.mutation(api.schedules.create, {
      ...max,
      title: "Pay invoices",
      description: "All of them",
      rule: mondays,
    });
    vi.setSystemTime("2027-01-04T12:00Z");
    await t.mutation(api.schedules.end, { ...max, scheduleId: old });
    const before = await readTask(t, 1);
    const scheduleId = await follow({ taskId: before.id });
    expect(await changes(t, before.id)).toMatchObject([
      { type: "repeated" },
      { type: "created" },
    ]);
    await change({ title: "Send the update", summary: "Other" });
    await addVersion("<h1>Two</h1>");
    const after = await readTask(t, 1);
    expect(after).toMatchObject({
      title: "Pay invoices",
      description: "All of them",
      startingFiles: [],
    });
    expect((await readSchedule(t, scheduleId)).isTaskUntouched).toBe(false);
    await t.mutation(api.tasks.move, {
      ...max,
      taskId: after.id,
      status: "done",
    });
    const next = await readTask(t, 2);
    expect(next.title).toBe("Send the update");
    expect(starts(next)).toEqual(["email.html 2"]);
  });

  test("leaves nothing behind when its next task is taken back", async () => {
    const { t, fileId, follow } = await withTemplate();
    const scheduleId = await follow();
    await t.mutation(api.schedules.end, { ...max, scheduleId });
    const left = await t.run(
      async (ctx) => await ctx.db.query("startingFiles").take(10),
    );
    expect(left).toMatchObject([{ ownerId: scheduleId, fileId }]);
  });

  test("a task that is made to repeat hands on what it starts from", async () => {
    const { t, templateId } = await withTemplate();
    const { id: taskId } = await t.mutation(api.tasks.create, {
      ...max,
      templateId,
    });
    await t.mutation(api.schedules.create, {
      ...max,
      title: "Every week",
      rule: mondays,
      taskId,
    });
    await t.mutation(api.tasks.move, { ...max, taskId, status: "done" });
    const next = await readTask(t, 2);
    expect(starts(next)).toEqual(["email.html 1"]);
    expect(next.template).toEqual({
      id: templateId,
      title: "Send the newsletter",
    });
  });
});

describe("a template made from a task", () => {
  test("has its words, when it repeats, and what it started from", async () => {
    const { t, follow, fileId } = await withTemplate();
    await follow({ title: "Mine" });
    const { id: taskId } = await readTask(t, 1);
    const templateId = await t.mutation(api.templates.create, {
      ...max,
      taskId,
      summary: "Saved",
    });
    const saved = (await t.query(api.templates.get, { ...me, templateId }))!;
    expect(saved).toMatchObject({
      title: "Mine",
      summary: "Saved",
      description: "Start from `email.html`",
      labels: ["marketing"],
      needs: [],
      schedule: suggestion,
      files: [{ name: "email.html", version: { number: 1, size: 12 } }],
    });
    // A copy, so changes to one don't reach the other.
    expect(saved.files[0].id).not.toBe(fileId);
    expect(await readFile(t, saved.files[0].version.id)).toBe("<h1>One</h1>");
  });

  test("can take other files, which share what is stored", async () => {
    const { t } = await withStaff("max");
    const { id: taskId } = await t.mutation(api.tasks.create, {
      ...max,
      title: "Write it",
    });
    const fileId = await t.mutation(api.files.add, {
      ...max,
      taskId,
      uploadId: await upload(t, max.actor, "letter.md", "Hello"),
    });
    await t.mutation(api.files.rename, { ...max, fileId, name: "The letter" });
    const file = (await t.query(api.files.get, { ...me, fileId }))!;
    const templateId = await t.mutation(api.templates.create, {
      ...max,
      taskId,
      schedule: null,
      versionIds: [file.version.id, file.version.id],
    });
    const { files } = (await t.query(api.templates.get, {
      ...me,
      templateId,
    }))!;
    expect(files).toMatchObject([
      { name: "The letter", version: { fileName: "letter.md" } },
    ]);
    expect(await storedFiles(t)).toHaveLength(1);

    // Each can be deleted without the other losing anything.
    await t.mutation(api.files.remove, { ...max, fileId });
    expect(await readFile(t, files[0].version.id)).toBe("Hello");
    await t.mutation(api.files.remove, { ...max, fileId: files[0].id });
    expect(await storedFiles(t)).toEqual([]);
  });
});

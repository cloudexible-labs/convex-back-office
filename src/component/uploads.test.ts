import { afterEach, expect, test, vi } from "vitest";
import { LIMITS } from "../shared.js";
import { api, internal } from "./_generated/api.js";
import {
  actor,
  expectError,
  send,
  storedFiles,
  upload,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const max = actor("max");
const olivia = actor("olivia");
const HOUR = 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

const finish = (
  t: TestBackend,
  uploadId: string,
  storageId: string,
  changes: object = {},
) =>
  t.mutation(api.uploads.finish, {
    actor: max,
    uploadId,
    storageId,
    fileName: "letter.html",
    ...changes,
  });

test("the server decides what a file is", async () => {
  const { t } = await withStaff("max");
  const { uploadId, url, contentType } = await t.mutation(api.uploads.start, {
    actor: max,
  });
  expect(url).toMatch(/^https:/);
  // So a file can't be opened as a web page from Convex's own address either.
  expect(contentType).toBe(`application/x-back-office; upload=${uploadId}`);
  const storageId = await send(t, "<h1>Hello</h1>", contentType);
  expect(await finish(t, uploadId, storageId)).toEqual({
    type: "html",
    size: 14,
  });
  // Again, as after a lost connection, and with another name.
  expect(
    await finish(t, uploadId, storageId, { fileName: "C:\\me\\letter.exe" }),
  ).toEqual({ type: "other", size: 14 });
  const fileId = await t.mutation(api.files.add, { actor: max, uploadId });
  expect(await t.query(api.files.get, { userId: "max", fileId })).toMatchObject(
    { name: "letter.exe", version: { type: "other" } },
  );
});

test("only the person who uploaded a file can use it", async () => {
  const { t } = await withStaff("max");
  const mine = await t.mutation(api.uploads.start, { actor: max });
  const theirs = await t.mutation(api.uploads.start, { actor: olivia });
  const storageId = await send(t, "Hello", mine.contentType);
  // With the other person's upload, and with one's own.
  await expectError(
    finish(t, mine.uploadId, storageId, { actor: olivia }),
    "not_found",
  );
  await expectError(
    finish(t, theirs.uploadId, storageId, { actor: olivia }),
    "invalid",
  );
  await finish(t, mine.uploadId, storageId);
  const add = (by: typeof max) =>
    t.mutation(api.files.add, { actor: by, uploadId: mine.uploadId });
  await expectError(add(olivia), "not_found");
  await add(max);
});

test("a file is used once", async () => {
  const { t } = await withStaff("max");
  const uploadId = await upload(t, max);
  const [{ _id: storageId }] = await storedFiles(t);
  const fileId = await t.mutation(api.files.add, { actor: max, uploadId });
  await expectError(
    t.mutation(api.files.add, { actor: max, uploadId }),
    "not_found",
  );
  await expectError(
    t.mutation(api.files.addVersion, { actor: max, fileId, uploadId }),
    "not_found",
  );
  // Nor does the stored file go with a second upload.
  const second = await t.mutation(api.uploads.start, { actor: max });
  await expectError(finish(t, second.uploadId, storageId), "invalid");
});

test("a file has to arrive, have something in it, and not be too large", async () => {
  const { t } = await withStaff("max");
  const { uploadId, contentType } = await t.mutation(api.uploads.start, {
    actor: max,
  });
  await expectError(
    t.mutation(api.files.add, { actor: max, uploadId }),
    "conflict",
  );
  await expectError(finish(t, uploadId, "nonsense"), "invalid");
  await expectError(
    finish(t, uploadId, await send(t, "Hello", "text/html")),
    "invalid",
  );
  await expectError(
    finish(t, uploadId, await send(t, "", contentType)),
    "invalid",
  );
  const size = LIMITS.fileSize;
  const large = await send(t, new Uint8Array(size + 1), contentType);
  await expectError(finish(t, uploadId, large), "invalid");
  const fits = await send(t, new Uint8Array(size), contentType);
  await expectError(finish(t, uploadId, fits, { fileName: "/" }), "invalid");
  expect(await finish(t, uploadId, fits)).toEqual({ type: "other", size });
  await expectError(finish(t, "nonsense", fits), "not_found");
});

/** What the cron job does, and whatever it still schedules after that. */
async function sweep(t: TestBackend) {
  await t.mutation(internal.uploads.sweep, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

test("what nobody uses is deleted a day later, and nothing else", async () => {
  vi.useFakeTimers();
  const { t } = await withStaff("max");
  const start = () => t.mutation(api.uploads.start, { actor: max });
  const text = async () =>
    await t.run(async (ctx) => {
      const files = await ctx.db.system.query("_storage").take(200);
      const contents = await Promise.all(
        files.map(async ({ _id }) => (await ctx.storage.get(_id))!.text()),
      );
      return contents.sort();
    });

  await t.mutation(api.files.add, {
    actor: max,
    uploadId: await upload(t, max, "used.txt", "used"),
  });
  await upload(t, max, "finished.txt", "finished");
  const { uploadId, contentType } = await start();
  await send(t, "never finished", contentType);
  // Somebody who sends it as something else.
  await send(t, "unnamed", "text/html");
  // More than one go gets through.
  for (let i = 0; i < 120; i++) await send(t, "more", contentType);
  for (let i = 0; i < 120; i++) await start();
  vi.advanceTimersByTime(HOUR / 2);
  const later = await start();
  await send(t, "later", later.contentType);

  vi.advanceTimersByTime(23 * HOUR);
  await sweep(t);
  expect(await text()).toHaveLength(125);

  vi.advanceTimersByTime(HOUR * 0.6);
  await sweep(t);
  expect(await text()).toEqual(["later", "used"]);
  await expectError(finish(t, uploadId, "any"), "not_found");

  vi.advanceTimersByTime(HOUR);
  await sweep(t);
  expect(await text()).toEqual(["used"]);
  expect(
    await t.run(async (ctx) => await ctx.db.query("uploads").first()),
  ).toBeNull();
});

test("uploads that are used leave nothing to do later", async () => {
  vi.useFakeTimers();
  const { t } = await withStaff("max");
  for (let i = 0; i < 5; i++) {
    const uploadId = await upload(t, max);
    await t.mutation(api.files.add, { actor: max, uploadId });
  }
  const scheduled = async () =>
    await t.run(
      async (ctx) => await ctx.db.system.query("_scheduled_functions").take(10),
    );
  expect(await scheduled()).toEqual([]);
  vi.advanceTimersByTime(25 * HOUR);
  await t.mutation(internal.uploads.sweep, {});
  expect(await scheduled()).toEqual([]);
  expect(await storedFiles(t)).toHaveLength(5);
});

test("text becomes an upload without being sent to an address", async () => {
  const { t } = await withStaff("max");
  const fromText = (userId: string, text: string) =>
    t.action(api.uploads.fromText, {
      actor: { userId, via: "mcp" },
      fileName: "letter.md",
      text,
    });
  const uploadId = await fromText("max", "Zo\u00eb");
  const fileId = await t.mutation(api.files.add, { actor: max, uploadId });
  expect(await t.query(api.files.get, { userId: "max", fileId })).toMatchObject(
    { name: "letter.md", version: { type: "markdown", size: 4 } },
  );
  await expectError(fromText("max", ""), "invalid");
  await expectError(fromText("nobody", "Hello"), "not_staff");
  expect(await storedFiles(t)).toHaveLength(2);
});

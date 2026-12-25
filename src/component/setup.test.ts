/// <reference types="vite/client" />
import mcp from "@convex-dev/mcp/test";
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect, test } from "vitest";
import type { BackOfficeUser, ErrorCode, Via } from "../shared.js";
import { api, internal } from "./_generated/api.js";
import schema from "./schema.js";

export const modules = import.meta.glob("./**/*.*s");

export function initConvexTest() {
  const t = convexTest(schema, modules);
  mcp.register(t);
  return t;
}

export type TestBackend = ReturnType<typeof initConvexTest>;

export function user(
  id: string,
  changes: Partial<BackOfficeUser> = {},
): BackOfficeUser {
  return {
    id,
    name: id[0].toUpperCase() + id.slice(1),
    email: `${id}@example.com`,
    emailVerified: true,
    ...changes,
  };
}

export function actor(userId: string, via: Via = "app") {
  return { userId, via };
}

/** A Back Office with an owner called olivia, and the given members. */
export async function withStaff(...members: string[]) {
  const t = initConvexTest();
  await t.mutation(internal.staff.addOwner, { email: "olivia@example.com" });
  await t.mutation(api.staff.join, { user: user("olivia") });
  const ids: Record<string, string> = {};
  for (const name of members) {
    ids[name] = await t.mutation(api.staff.add, {
      actor: actor("olivia"),
      email: `${name}@example.com`,
      role: "member",
    });
    await t.mutation(api.staff.join, { user: user(name) });
  }
  ids.olivia = (await t.query(api.staff.list, { userId: "olivia" })).find(
    (staff) => staff.email === "olivia@example.com",
  )!.id;
  return { t, ids };
}

/** What a browser does with the address that `uploads.start` gives. */
export async function send(
  t: TestBackend,
  content: BlobPart,
  contentType: string,
) {
  return await t.run(
    async (ctx) =>
      await ctx.storage.store(new Blob([content], { type: contentType })),
  );
}

/** Uploads a file the whole way, ready to be used. */
export async function upload(
  t: TestBackend,
  by: ReturnType<typeof actor>,
  fileName = "letter.html",
  content: BlobPart = "<h1>Hello</h1>",
) {
  const { uploadId, contentType } = await t.mutation(api.uploads.start, {
    actor: by,
  });
  await t.mutation(api.uploads.finish, {
    actor: by,
    uploadId,
    storageId: await send(t, content, contentType),
    fileName,
  });
  return uploadId;
}

export async function storedFiles(t: TestBackend) {
  return await t.run(
    async (ctx) => await ctx.db.system.query("_storage").take(200),
  );
}

/** What the timeline of a task says, newest first. */
export async function changes(t: TestBackend, taskId: string) {
  const { page } = await t.query(api.timeline.list, {
    userId: "olivia",
    taskId,
    paginationOpts: { numItems: 50, cursor: null },
  });
  return page.map((entry) => entry.change);
}

/** Expects a ConvexError with this code. Returns its message. */
export async function expectError(promise: Promise<unknown>, code: ErrorCode) {
  const error = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  expect(error).toBeInstanceOf(ConvexError);
  const data = (error as ConvexError<{ code: string; message: string }>).data;
  expect(data).toEqual({ code, message: expect.any(String) });
  return data.message;
}

test("setup", () => {});

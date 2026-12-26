import { LIMITS } from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";

/** A version of a file, and what the file was called. */
export type StartingPoint = Pick<
  Doc<"startingFiles">,
  "fileId" | "versionId" | "name"
>;

/** What a task starts from, or the next tasks of a schedule. */
export async function startingFilesOf(
  ctx: QueryCtx,
  ownerId: Id<"tasks"> | Id<"schedules">,
) {
  return await ctx.db
    .query("startingFiles")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId))
    .take(LIMITS.filesPerTemplate);
}

/** Returns whether anything is different now. */
export async function setStartingFiles(
  ctx: MutationCtx,
  ownerId: Id<"tasks"> | Id<"schedules">,
  files: StartingPoint[],
) {
  const before = await startingFilesOf(ctx, ownerId);
  const isSame =
    before.length === files.length &&
    before.every(
      ({ versionId, name }, i) =>
        versionId === files[i].versionId && name === files[i].name,
    );
  if (isSame) return false;
  for (const { _id } of before) await ctx.db.delete("startingFiles", _id);
  for (const { fileId, versionId, name } of files) {
    await ctx.db.insert("startingFiles", { ownerId, fileId, versionId, name });
  }
  return true;
}

/** Whether a task or a schedule starts from a version of this file. */
export async function isStartingFile(ctx: QueryCtx, fileId: Id<"files">) {
  const use = await ctx.db
    .query("startingFiles")
    .withIndex("by_fileId", (q) => q.eq("fileId", fileId))
    .first();
  return use !== null;
}

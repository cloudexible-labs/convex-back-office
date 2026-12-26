import {
  LIMITS,
  type Approval,
  type FileVersion,
  type LibraryFile,
  type StartingFile,
} from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";
import type { peopleLoader } from "./staff.js";
import { isStartingFile, startingFilesOf } from "./startingFiles.js";
import { addEvent, type Author } from "./tasks.js";

/** What is in a version, from an upload or from another version. */
export type Content = NonNullable<Doc<"uploads">["content"]>;

export async function requireFile(ctx: QueryCtx, fileId: string) {
  const id = ctx.db.normalizeId("files", fileId);
  const file = id && (await ctx.db.get("files", id));
  if (!file) fail("not_found", "That file doesn't exist.");
  return file;
}

export async function requireVersion(ctx: QueryCtx, versionId: string) {
  const id = ctx.db.normalizeId("versions", versionId);
  const version = id && (await ctx.db.get("versions", id));
  if (!version) fail("not_found", "That version doesn't exist.");
  return version;
}

export async function latestVersion(ctx: QueryCtx, fileId: Id<"files">) {
  const version = await ctx.db
    .query("versions")
    .withIndex("by_fileId", (q) => q.eq("fileId", fileId))
    .order("desc")
    .first();
  if (!version) throw new Error(`File ${fileId} has no versions`);
  return version;
}

/**
 * Hands over the content of an upload, which is then used up. Only the person
 * who uploaded it can do this, and only once.
 */
export async function takeUpload(
  ctx: MutationCtx,
  staffId: Id<"staff">,
  uploadId: string,
) {
  const upload = await requireUpload(ctx, staffId, uploadId);
  if (!upload.content) fail("conflict", "That file hasn't finished uploading.");
  await ctx.db.delete("uploads", upload._id);
  return upload.content;
}

/** Somebody else's upload looks the same as one that isn't there. */
export async function requireUpload(
  ctx: QueryCtx,
  staffId: Id<"staff">,
  uploadId: string,
) {
  const id = ctx.db.normalizeId("uploads", uploadId);
  const upload = id && (await ctx.db.get("uploads", id));
  if (upload?.staffId !== staffId) {
    fail("not_found", "That upload is no longer there. Choose the file again.");
  }
  return upload;
}

/** Adds a file with its first version. The caller writes the timeline. */
export async function insertFile(
  ctx: MutationCtx,
  by: Author,
  content: Content,
  /** Where it goes, and what to call it if not as it was uploaded. */
  fields: Partial<
    Pick<Doc<"files">, "name" | "taskId" | "commentId" | "templateId">
  >,
) {
  const file = { name: content.fileName, type: content.type, ...fields };
  const id = await ctx.db.insert("files", { ...file, createdBy: by.staffId });
  await insertVersion(ctx, by, id, 1, content);
  return { id, name: file.name };
}

export async function insertVersion(
  ctx: MutationCtx,
  by: Author,
  fileId: Id<"files">,
  number: number,
  content: Content,
) {
  return await ctx.db.insert("versions", {
    fileId,
    number,
    ...content,
    createdBy: by.staffId,
    via: by.via,
  });
}

/** What is in a version, to put in another file. */
export function contentOf(version: Doc<"versions">): Content {
  const { storageId, fileName, type, contentType, size } = version;
  return { storageId, fileName, type, contentType, size };
}

/** Deletes a version, and what is stored unless another one shares that. */
export async function deleteVersion(
  ctx: MutationCtx,
  version: Doc<"versions">,
) {
  const { _id, storageId } = version;
  await ctx.db.delete("versions", _id);
  const other = await ctx.db
    .query("versions")
    .withIndex("by_storageId", (q) => q.eq("storageId", storageId))
    .first();
  if (!other) await ctx.storage.delete(storageId);
}

/** The files that came with a comment. */
export async function filesOf(ctx: QueryCtx, commentId: Id<"comments">) {
  return await ctx.db
    .query("files")
    .withIndex("by_commentId", (q) => q.eq("commentId", commentId))
    .take(LIMITS.filesPerComment);
}

/** Requests and approvals of a file. At most one for each of its versions. */
export async function approvalsOf(ctx: QueryCtx, fileId: Id<"files">) {
  return await ctx.db
    .query("approvals")
    .withIndex("by_fileId", (q) => q.eq("fileId", fileId))
    .take(LIMITS.versionsPerFile);
}

/** Ends a request without an approval. It has to be asked for again. */
export async function endRequest(
  ctx: MutationCtx,
  by: Author,
  request: Doc<"approvals">,
  reason: "withdrawn" | "new_version" | "moved",
) {
  const { file, version } = await requested(ctx, request);
  await ctx.db.delete("approvals", request._id);
  await addEvent(ctx, by, request.taskId, {
    type: "approval_ended",
    file,
    version,
    reason,
  });
}

/** What a request is about, for the timeline. */
export async function requested(ctx: QueryCtx, request: Doc<"approvals">) {
  const file = await requireFile(ctx, request.fileId);
  const { number } = await requireVersion(ctx, request.versionId);
  return { file: { id: file._id, name: file.name }, version: number };
}

type LoadPerson = ReturnType<typeof peopleLoader>;

export async function toFile(
  ctx: QueryCtx,
  file: Doc<"files">,
  reader: Doc<"staff">,
  person: LoadPerson,
): Promise<LibraryFile> {
  const task = file.taskId && (await ctx.db.get("tasks", file.taskId));
  const template =
    file.templateId && (await ctx.db.get("templates", file.templateId));
  const approvals = await approvalsOf(ctx, file._id);
  // Only the latest version can be asked about, so approvals are in the order
  // of the versions.
  const approved = approvals.findLast((approval) => approval.approved);
  return {
    id: file._id,
    name: file.name,
    task: task
      ? { id: task._id, number: task.number, title: task.title }
      : null,
    template: template ? { id: template._id, title: template.title } : null,
    commentId: file.commentId ?? null,
    createdBy: await person(file.createdBy),
    createdAt: file._creationTime,
    version: await toVersion(
      await latestVersion(ctx, file._id),
      approvals,
      person,
    ),
    approvedVersion: approved
      ? (await requireVersion(ctx, approved.versionId)).number
      : null,
    canDelete:
      approvals.length === 0 &&
      mayDelete(file, reader) &&
      !(await isStartingFile(ctx, file._id)),
  };
}

export function mayDelete(file: Doc<"files">, staff: Doc<"staff">) {
  return file.createdBy === staff._id || staff.role === "owner";
}

export async function toVersion(
  version: Doc<"versions">,
  /** All of the file's. */
  approvals: Doc<"approvals">[],
  person: LoadPerson,
): Promise<FileVersion> {
  const approval = approvals.find((one) => one.versionId === version._id);
  return {
    id: version._id,
    number: version.number,
    fileName: version.fileName,
    type: version.type,
    size: version.size,
    createdBy: await person(version.createdBy),
    via: version.via,
    createdAt: version._creationTime,
    approval: approval ? await toApproval(approval, person) : null,
  };
}

async function toApproval(
  approval: Doc<"approvals">,
  person: LoadPerson,
): Promise<Approval> {
  const { approved } = approval;
  return {
    id: approval._id,
    nextStep: approval.nextStep ?? null,
    requestedBy: await person(approval.requestedBy),
    via: approval.via,
    requestedAt: approval._creationTime,
    approvedBy: approved ? await person(approved.by) : null,
    approvedAt: approved?.at ?? null,
  };
}

/** What a task starts from, or the next tasks of a schedule. */
export async function toStartingFiles(
  ctx: QueryCtx,
  ownerId: Id<"tasks"> | Id<"schedules">,
  person: LoadPerson,
): Promise<StartingFile[]> {
  return await Promise.all(
    (await startingFilesOf(ctx, ownerId)).map(
      async ({ fileId, versionId, name }) => ({
        fileId,
        name,
        version: await toVersion(
          await requireVersion(ctx, versionId),
          await approvalsOf(ctx, fileId),
          person,
        ),
      }),
    ),
  );
}

/** Tidies a name up, and takes out what could make it look like another. */
export function validFileName(input: string) {
  const name = input
    .replace(/\s+/g, " ")
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, "")
    .trim();
  if (!name) fail("invalid", "Give the file a name.");
  if (name.length > LIMITS.fileName) {
    fail("invalid", `File names can be at most ${LIMITS.fileName} characters.`);
  }
  return name;
}

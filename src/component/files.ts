import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v, type Infer } from "convex/values";
import {
  LIMITS,
  vActor,
  vFile,
  vFileContent,
  vFileType,
  vFileVersion,
  type FileContent,
  type FileType,
} from "../shared.js";
import { internal } from "./_generated/api.js";
import type { Doc, Id } from "./_generated/dataModel.js";
import {
  action,
  internalQuery,
  mutation,
  query,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import {
  approvalsOf,
  endRequest,
  insertFile,
  insertVersion,
  latestVersion,
  mayDelete,
  requireFile,
  requireVersion,
  takeUpload,
  toFile,
  toVersion,
  validFileName,
} from "./helpers/files.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import {
  addEvent,
  limitPage,
  openRequest,
  requireTask,
  searchWords,
} from "./helpers/tasks.js";

const vStoredContent = v.object({
  storageId: v.id("_storage"),
  fileName: v.string(),
  type: vFileType,
  contentType: v.string(),
});
type StoredContent = Infer<typeof vStoredContent>;

/**
 * The library, newest first. With `text` it searches the names instead, and the
 * best match comes first.
 */
export const list = query({
  args: {
    userId: v.string(),
    text: v.optional(v.string()),
    type: v.optional(vFileType),
    /** Only what is on this task, or on none of them when null. */
    taskId: v.optional(v.nullable(v.string())),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(vFile),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    const result = await matching(ctx, {
      text: searchWords(args.text ?? ""),
      type: args.type,
      onTask:
        args.taskId === undefined
          ? undefined
          : {
              id:
                args.taskId === null
                  ? undefined
                  : (await requireTask(ctx, args.taskId))._id,
            },
    }).paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map((file) => toFile(ctx, file, reader, person)),
      ),
    };
  },
});

function matching(
  ctx: QueryCtx,
  filters: {
    text: string;
    type: FileType | undefined;
    /** Without an id, files that are on no task. */
    onTask: { id: Id<"tasks"> | undefined } | undefined;
  },
) {
  const { text, type, onTask } = filters;
  const files = ctx.db.query("files");
  if (text) {
    return files.withSearchIndex("search_name", (q) => {
      let search = q.search("name", text);
      if (type) search = search.eq("type", type);
      if (onTask) search = search.eq("taskId", onTask.id);
      return search;
    });
  }
  if (onTask && type) {
    return files
      .withIndex("by_taskId_and_type", (q) =>
        q.eq("taskId", onTask.id).eq("type", type),
      )
      .order("desc");
  }
  if (onTask) {
    return files
      .withIndex("by_taskId", (q) => q.eq("taskId", onTask.id))
      .order("desc");
  }
  if (type) {
    return files.withIndex("by_type", (q) => q.eq("type", type)).order("desc");
  }
  return files.order("desc");
}

/** The file with this id, or null. */
export const get = query({
  args: { userId: v.string(), fileId: v.string() },
  returns: v.nullable(vFile),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    const id = ctx.db.normalizeId("files", args.fileId);
    const file = id && (await ctx.db.get("files", id));
    return file && (await toFile(ctx, file, reader, peopleLoader(ctx)));
  },
});

/** Every version of a file, newest first. */
export const versions = query({
  args: {
    userId: v.string(),
    fileId: v.string(),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(vFileVersion),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const file = await requireFile(ctx, args.fileId);
    const person = peopleLoader(ctx);
    const approvals = await approvalsOf(ctx, file._id);
    const result = await ctx.db
      .query("versions")
      .withIndex("by_fileId", (q) => q.eq("fileId", file._id))
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map((version) => toVersion(version, approvals, person)),
      ),
    };
  },
});

/** The version of a file with this number, or null. */
export const version = query({
  args: { userId: v.string(), fileId: v.string(), number: v.number() },
  returns: v.nullable(vFileVersion),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const file = await requireFile(ctx, args.fileId);
    const found = await ctx.db
      .query("versions")
      .withIndex("by_fileId", (q) =>
        q.eq("fileId", file._id).eq("number", args.number),
      )
      .unique();
    return (
      found &&
      (await toVersion(
        found,
        await approvalsOf(ctx, file._id),
        peopleLoader(ctx),
      ))
    );
  },
});

/**
 * What is in a version. The bytes themselves and not an address for them,
 * because a Convex storage URL works for anyone who has it, until the file is
 * deleted. This way someone who is removed from staff can't open files either.
 *
 * An action, as queries can't read files, and Convex stores what a mutation
 * returns to a browser.
 */
export const read = action({
  args: { userId: v.string(), versionId: v.string() },
  returns: vFileContent,
  handler: async (ctx, args): Promise<FileContent> => {
    const { storageId, ...version }: StoredContent = await ctx.runQuery(
      internal.files.stored,
      args,
    );
    const blob = await ctx.storage.get(storageId);
    if (!blob) fail("not_found", "That file was just deleted.");
    return { ...version, content: await blob.arrayBuffer() };
  },
});

/** For `read`, which can't look anything up itself. */
export const stored = internalQuery({
  args: { userId: v.string(), versionId: v.string() },
  returns: vStoredContent,
  handler: async (ctx, args): Promise<StoredContent> => {
    await requireStaff(ctx, args.userId);
    const version = await requireVersion(ctx, args.versionId);
    const { storageId, fileName, type, contentType } = version;
    return { storageId, fileName, type, contentType };
  },
});

/** Adds an uploaded file, to a task or only to the library. */
export const add = mutation({
  args: {
    actor: vActor,
    uploadId: v.string(),
    taskId: v.optional(v.nullable(v.string())),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const taskId = args.taskId ?? null;
    const task = taskId === null ? null : await requireTask(ctx, taskId);
    const content = await takeUpload(ctx, staff._id, args.uploadId);
    const file = await insertFile(ctx, by, content, { taskId: task?._id });
    if (task) await addEvent(ctx, by, task._id, { type: "file_added", file });
    return file.id;
  },
});

/** Adds an uploaded file as the next version. Ends a request to approve it. */
export const addVersion = mutation({
  args: { actor: vActor, fileId: v.string(), uploadId: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const file = await requireFile(ctx, args.fileId);
    const { number } = await latestVersion(ctx, file._id);
    if (number >= LIMITS.versionsPerFile) {
      fail(
        "conflict",
        `A file can have at most ${LIMITS.versionsPerFile} versions. Add this one as a new file.`,
      );
    }
    const content = await takeUpload(ctx, staff._id, args.uploadId);
    const versionId = await insertVersion(
      ctx,
      by,
      file._id,
      number + 1,
      content,
    );
    await ctx.db.patch("files", file._id, { type: content.type });
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, {
        type: "version_added",
        file: { id: file._id, name: file.name },
        version: number + 1,
      });
    }
    const request = await requestFor(ctx, file);
    if (request) await endRequest(ctx, by, request, "new_version");
    return versionId;
  },
});

/** Changes the name in the library. Versions keep the one they came with. */
export const rename = mutation({
  args: { actor: vActor, fileId: v.string(), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const file = await requireFile(ctx, args.fileId);
    const name = validFileName(args.name);
    if (name === file.name) return null;
    // Or an approval would be of a name that the person didn't see.
    if (await requestFor(ctx, file)) failWhileWaiting();
    await ctx.db.patch("files", file._id, { name });
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, {
        type: "file_renamed",
        file: { id: file._id, name },
        from: file.name,
      });
    }
    return null;
  },
});

/** Puts a file on another task, or with null only in the library. */
export const move = mutation({
  args: {
    actor: vActor,
    fileId: v.string(),
    taskId: v.nullable(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const file = await requireFile(ctx, args.fileId);
    const { taskId } = args;
    const to = taskId === null ? null : await requireTask(ctx, taskId);
    if (to?._id === file.taskId) return null;
    if (await requestFor(ctx, file)) failWhileWaiting();
    await ctx.db.patch("files", file._id, {
      taskId: to?._id,
      commentId: undefined,
    });
    const change = { file: { id: file._id, name: file.name } };
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, { type: "file_removed", ...change });
    }
    if (to) await addEvent(ctx, by, to._id, { type: "file_added", ...change });
    return null;
  },
});

/**
 * Deletes a file for good, with all its versions. For whoever added it, and
 * owners. The timeline still shows there was one.
 */
export const remove = mutation({
  args: { actor: vActor, fileId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const file = await requireFile(ctx, args.fileId);
    if (!mayDelete(file, staff)) {
      fail("not_author", "Only who added a file, or an owner, can delete it.");
    }
    if (await requestFor(ctx, file)) failWhileWaiting();
    if ((await approvalsOf(ctx, file._id)).length > 0) {
      fail(
        "conflict",
        "This file has an approved version, which can't be deleted.",
      );
    }
    const all = ctx.db
      .query("versions")
      .withIndex("by_fileId", (q) => q.eq("fileId", file._id));
    for await (const { _id, storageId } of all) {
      await ctx.storage.delete(storageId);
      await ctx.db.delete("versions", _id);
    }
    await ctx.db.delete("files", file._id);
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, {
        type: "file_deleted",
        file: { id: file._id, name: file.name },
      });
    }
    return null;
  },
});

/** The request to approve this file that is waiting, or null. */
async function requestFor(ctx: QueryCtx, file: Doc<"files">) {
  const request = file.taskId && (await openRequest(ctx, file.taskId));
  return request?.fileId === file._id ? request : null;
}

function failWhileWaiting(): never {
  fail(
    "conflict",
    "This file is waiting for approval. Withdraw the request first.",
  );
}

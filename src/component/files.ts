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
  deleteVersion,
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
import { updateFollowers } from "./helpers/schedules.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import { isStartingFile } from "./helpers/startingFiles.js";
import {
  addEvent,
  limitPage,
  openRequest,
  requireTask,
  searchWords,
} from "./helpers/tasks.js";
import {
  checkFileCount,
  checkNewName,
  requireTemplate,
  templateFiles,
} from "./helpers/templates.js";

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

/**
 * Adds an uploaded file: to a task, to a template for its tasks to start from,
 * or only to the library.
 */
export const add = mutation({
  args: {
    actor: vActor,
    uploadId: v.string(),
    taskId: v.optional(v.nullable(v.string())),
    templateId: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const place = await requirePlace(ctx, args);
    const content = await takeUpload(ctx, staff._id, args.uploadId);
    if (place.templateId) {
      await checkNewName(ctx, place.templateId, content.fileName);
    }
    const file = await insertFile(ctx, by, content, place);
    const { taskId, templateId } = place;
    if (taskId) await addEvent(ctx, by, taskId, { type: "file_added", file });
    if (templateId) await updateFollowers(ctx, by, templateId);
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
    if (file.templateId) await updateFollowers(ctx, by, file.templateId);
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
    if (file.templateId) await checkNewName(ctx, file.templateId, name);
    await ctx.db.patch("files", file._id, { name });
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, {
        type: "file_renamed",
        file: { id: file._id, name },
        from: file.name,
      });
    }
    if (file.templateId) await updateFollowers(ctx, by, file.templateId);
    return null;
  },
});

/**
 * Puts a file on another task or a template, or with a `taskId` of null only in
 * the library. It is in one place at a time.
 */
export const move = mutation({
  args: {
    actor: vActor,
    fileId: v.string(),
    taskId: v.optional(v.nullable(v.string())),
    templateId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const file = await requireFile(ctx, args.fileId);
    if (args.taskId === undefined && args.templateId === undefined) {
      fail("invalid", "Say where the file goes.");
    }
    const to = await requirePlace(ctx, args, file);
    if (to.taskId === file.taskId && to.templateId === file.templateId) {
      return null;
    }
    if (await requestFor(ctx, file)) failWhileWaiting();
    if (to.templateId) await checkNewName(ctx, to.templateId, file.name);
    await ctx.db.patch("files", file._id, { ...to, commentId: undefined });
    const change = { file: { id: file._id, name: file.name } };
    if (file.taskId) {
      await addEvent(ctx, by, file.taskId, { type: "file_removed", ...change });
    }
    if (to.taskId) {
      await addEvent(ctx, by, to.taskId, { type: "file_added", ...change });
    }
    for (const templateId of [file.templateId, to.templateId]) {
      if (templateId) await updateFollowers(ctx, by, templateId);
    }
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
    // That includes the schedules that follow its template. Once it is taken off
    // the template, they no longer start from it.
    if (await isStartingFile(ctx, file._id)) {
      fail(
        "conflict",
        file.templateId
          ? "Tasks start from this file, so it can't be deleted. Take it off the template instead."
          : "Tasks start from this file, so it can't be deleted.",
      );
    }
    const all = ctx.db
      .query("versions")
      .withIndex("by_fileId", (q) => q.eq("fileId", file._id));
    for await (const version of all) await deleteVersion(ctx, version);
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

/** Where a file goes: on a task, on a template, or on neither. */
async function requirePlace(
  ctx: QueryCtx,
  to: { taskId?: string | null; templateId?: string },
  file?: Doc<"files">,
) {
  const { taskId = null, templateId } = to;
  if (templateId === undefined) {
    const task = taskId === null ? null : await requireTask(ctx, taskId);
    return { taskId: task?._id, templateId: undefined };
  }
  if (taskId !== null) {
    fail("invalid", "A file goes on a task or on a template, and not on both.");
  }
  const { _id } = await requireTemplate(ctx, templateId);
  if (file?.templateId !== _id) {
    checkFileCount((await templateFiles(ctx, _id)).length + 1);
  }
  return { taskId: undefined, templateId: _id };
}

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

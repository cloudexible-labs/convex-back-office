import { v } from "convex/values";
import { LIMITS, vActor, vFileType } from "../shared.js";
import { api, internal } from "./_generated/api.js";
import { action, internalMutation, mutation } from "./_generated/server.js";
import { readCounter, setCounter } from "./helpers/counters.js";
import { fail } from "./helpers/errors.js";
import { requireUpload, validFileName } from "./helpers/files.js";
import { detectType, hasTextName } from "./helpers/fileType.js";
import { requireActor } from "./helpers/staff.js";

// A file comes in as follows:
//
// 1. `start` gives an address to send it to, and a content type to send along.
// 2. Whoever uploads it does so. The answer has a `storageId`.
// 3. `finish` checks the file and decides what it is.
// 4. `files.add`, `files.addVersion` or `comments.add` uses it, once.
//
// The address takes anything from anyone who has it, and says nothing about who
// that was. The content type does: Convex keeps it with the file, and it names
// the upload, which belongs to one person.
//
// It also means that no file is ever stored as HTML. Its Convex storage URL
// would work for anyone, until the file is deleted, so nothing here gives that
// away either. See `files.read`.

/** Long enough to finish a comment the next morning. */
const KEPT_FOR = 24 * 60 * 60 * 1000;
/** How many of each the sweep deletes in one go. */
const BATCH = 100;

const contentTypeFor = (uploadId: string) =>
  `application/x-back-office; upload=${uploadId}`;

/** Where to send a file. The address works for an hour. */
export const start = mutation({
  args: { actor: vActor },
  returns: v.object({
    uploadId: v.string(),
    url: v.string(),
    /** To send as the Content-Type header, instead of the file's own. */
    contentType: v.string(),
  }),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const uploadId = await ctx.db.insert("uploads", { staffId: staff._id });
    return {
      uploadId,
      url: await ctx.storage.generateUploadUrl(),
      contentType: contentTypeFor(uploadId),
    };
  },
});

/** Checks a file that has arrived, so that it can be used. */
export const finish = mutation({
  args: {
    actor: vActor,
    uploadId: v.string(),
    storageId: v.string(),
    /** What the file is called, such as "newsletter.html". */
    fileName: v.string(),
  },
  returns: v.object({ type: vFileType, size: v.number() }),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const upload = await requireUpload(ctx, staff._id, args.uploadId);
    const storageId = ctx.db.system.normalizeId("_storage", args.storageId);
    const stored =
      storageId && (await ctx.db.system.get("_storage", storageId));
    if (stored?.contentType !== contentTypeFor(upload._id)) {
      fail("invalid", "That file didn't arrive. Upload it again.");
    }
    if (stored.size === 0) fail("invalid", "This file is empty.");
    if (stored.size > LIMITS.fileSize) {
      const megabytes = LIMITS.fileSize / 1024 / 1024;
      fail("invalid", `Files can be at most ${megabytes} MB.`);
    }
    // Some clients send a whole path.
    const fileName = validFileName(args.fileName.replace(/^.*[\\/]/s, ""));
    const blob = await ctx.storage.get(stored._id);
    if (!blob) throw new Error(`Stored file ${stored._id} has no content`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const { type, contentType } = detectType(fileName, bytes);
    const { size } = stored;
    await ctx.db.patch("uploads", upload._id, {
      content: { storageId: stored._id, fileName, type, contentType, size },
    });
    return { type, size };
  },
});

/**
 * All of the above for text that isn't in a file yet, such as what an agent
 * wrote. Returns the id of the upload, ready to be used.
 */
export const fromText = action({
  args: { actor: vActor, fileName: v.string(), text: v.string() },
  returns: v.string(),
  handler: async (ctx, { actor, fileName, text }): Promise<string> => {
    const { uploadId, contentType } = await ctx.runMutation(api.uploads.start, {
      actor,
    });
    // It would be a file that nobody can read here, and nobody would know why.
    if (!hasTextName(fileName.trim())) {
      fail(
        "invalid",
        "End the name in .md, .html, .txt, .csv, .json or another ending for text, so that it can be read here.",
      );
    }
    const blob = new Blob([text], { type: contentType });
    const storageId = await ctx.storage.store(blob);
    await ctx.runMutation(api.uploads.finish, {
      actor,
      uploadId,
      storageId,
      fileName,
    });
    return uploadId;
  },
});

/**
 * Deletes uploads that nobody used within a day, and whatever else arrived at
 * their addresses, which take several files and any content type. It looks at
 * each stored file once.
 */
export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const before = Date.now() - KEPT_FOR;
    const uploads = await ctx.db
      .query("uploads")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", before))
      .take(BATCH);
    for (const { _id } of uploads) await ctx.db.delete("uploads", _id);

    const since = await readCounter(ctx, "swept");
    // A file arrives after its upload has started. So once there are no uploads
    // left from before this moment, no file from before it can be used any more.
    const arrived =
      uploads.length < BATCH
        ? await ctx.db.system
            .query("_storage")
            .withIndex("by_creation_time", (q) =>
              q.gt("_creationTime", since).lt("_creationTime", before),
            )
            .take(BATCH)
        : [];
    for (const { _id } of arrived) {
      const version = await ctx.db
        .query("versions")
        .withIndex("by_storageId", (q) => q.eq("storageId", _id))
        .first();
      if (!version) await ctx.storage.delete(_id);
    }
    const last = arrived.at(-1);
    if (last) await setCounter(ctx, "swept", last._creationTime);

    if (uploads.length === BATCH || arrived.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.uploads.sweep, {});
    }
    return null;
  },
});

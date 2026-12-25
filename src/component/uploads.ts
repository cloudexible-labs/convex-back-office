import { v } from "convex/values";
import { LIMITS, vActor, vFileType } from "../shared.js";
import { internal } from "./_generated/api.js";
import {
  internalMutation,
  mutation,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { requireUpload, validFileName } from "./helpers/files.js";
import { detectType } from "./helpers/fileType.js";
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

const HOUR = 60 * 60 * 1000;
/** The address works for an hour, and an upload can take a few minutes. */
const ARRIVES_WITHIN = 1.1 * HOUR;
/** Long enough to finish a comment the next morning. */
const KEPT_FOR = 24 * HOUR;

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
    await ctx.scheduler.runAfter(KEPT_FOR, internal.uploads.clear, {
      uploadId,
      from: Date.now(),
      cursor: null,
    });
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
 * Deletes an upload that nobody used, and whatever else arrived at its address.
 * One address takes several files, and with any content type.
 */
export const clear = internalMutation({
  args: {
    uploadId: v.id("uploads"),
    from: v.number(),
    cursor: v.nullable(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (await ctx.db.get("uploads", args.uploadId)) {
      await ctx.db.delete("uploads", args.uploadId);
    }
    const { page, isDone, continueCursor } = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) =>
        q
          .gte("_creationTime", args.from)
          .lt("_creationTime", args.from + ARRIVES_WITHIN),
      )
      .paginate({ numItems: 100, cursor: args.cursor });
    for (const stored of page) {
      if (await isNeeded(ctx, stored)) continue;
      await ctx.storage.delete(stored._id);
    }
    if (!isDone) {
      await ctx.scheduler.runAfter(0, internal.uploads.clear, {
        ...args,
        cursor: continueCursor,
      });
    }
    return null;
  },
});

/** Whether a file is in the library, or may still get there. */
async function isNeeded(
  ctx: QueryCtx,
  stored: NonNullable<
    Awaited<ReturnType<typeof ctx.db.system.get<"_storage">>>
  >,
) {
  const version = await ctx.db
    .query("versions")
    .withIndex("by_storageId", (q) => q.eq("storageId", stored._id))
    .first();
  if (version) return true;
  const named = stored.contentType?.split("upload=")[1] ?? "";
  const id = ctx.db.normalizeId("uploads", named);
  return id !== null && (await ctx.db.get("uploads", id)) !== null;
}

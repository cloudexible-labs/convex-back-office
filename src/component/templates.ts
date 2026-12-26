import { v } from "convex/values";
import { toSuggestion } from "../recurrence.js";
import {
  LIMITS,
  vActor,
  vSuggestedSchedule,
  vTemplate,
  vTemplateCard,
} from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import { mutation, query, type QueryCtx } from "./_generated/server.js";
import {
  contentOf,
  requireVersion,
  takeUpload,
  toFile,
} from "./helpers/files.js";
import {
  followersOf,
  toScheduleCard,
  updateFollowers,
} from "./helpers/schedules.js";
import { peopleLoader, requireActor, requireStaff } from "./helpers/staff.js";
import { startingFilesOf } from "./helpers/startingFiles.js";
import {
  descriptionOf,
  descriptionRow,
  requireTask,
  setDescription,
  validLabels,
  validTitle,
} from "./helpers/tasks.js";
import {
  insertTemplate,
  requireTemplate,
  templateFiles,
  toTemplateCard,
  validNeeds,
  validSuggestion,
  validSummary,
} from "./helpers/templates.js";

/** Every template, by title. */
export const list = query({
  args: { userId: v.string() },
  returns: v.array(vTemplateCard),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const person = peopleLoader(ctx);
    // Complete, because `insertTemplate` keeps them under the limit.
    const templates = await ctx.db.query("templates").take(LIMITS.templates);
    templates.sort((a, b) => a.title.localeCompare(b.title));
    return await Promise.all(
      templates.map((template) => toTemplateCard(template, person)),
    );
  },
});

/** The template with this id, or null. */
export const get = query({
  args: { userId: v.string(), templateId: v.string() },
  returns: v.nullable(vTemplate),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    const id = ctx.db.normalizeId("templates", args.templateId);
    const template = id && (await ctx.db.get("templates", id));
    if (!template) return null;
    const person = peopleLoader(ctx);
    const files = await templateFiles(ctx, template._id);
    const schedules = await followersOf(ctx, template._id);
    return {
      ...(await toTemplateCard(template, person)),
      description: await descriptionOf(ctx, template._id),
      files: await Promise.all(
        files.map((file) => toFile(ctx, file, reader, person)),
      ),
      schedules: await Promise.all(
        schedules.map((schedule) => toScheduleCard(ctx, schedule, person)),
      ),
    };
  },
});

/**
 * Adds a template. With a task it is made from that one: what isn't given comes
 * from there, except for the summary and the needs, which a task doesn't have.
 */
export const create = mutation({
  args: {
    actor: vActor,
    /** Needed without a task. */
    title: v.optional(v.string()),
    summary: v.optional(v.string()),
    description: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    needs: v.optional(v.array(v.string())),
    schedule: v.optional(v.nullable(vSuggestedSchedule)),
    /** New files. */
    uploadIds: v.optional(v.array(v.string())),
    /**
     * Versions of files that are here already, each to copy as a new file. With
     * a task, those are what the task started from, unless they are given.
     */
    versionIds: v.optional(v.array(v.string())),
    taskId: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task =
      args.taskId === undefined
        ? undefined
        : await requireTask(ctx, args.taskId);

    const files = [];
    if (args.versionIds) {
      for (const versionId of new Set(args.versionIds)) {
        const version = await requireVersion(ctx, versionId);
        const file = await ctx.db.get("files", version.fileId);
        files.push({
          name: file?.name ?? version.fileName,
          content: contentOf(version),
        });
      }
    } else if (task) {
      for (const { versionId, name } of await startingFilesOf(ctx, task._id)) {
        const version = await requireVersion(ctx, versionId);
        files.push({ name, content: contentOf(version) });
      }
    }
    for (const uploadId of args.uploadIds ?? []) {
      const content = await takeUpload(ctx, staff._id, uploadId);
      files.push({ name: content.fileName, content });
    }

    return await insertTemplate(ctx, by, {
      title: validTitle(args.title ?? task?.title ?? ""),
      summary: validSummary(args.summary ?? ""),
      description:
        args.description ?? (task ? await descriptionOf(ctx, task._id) : ""),
      labels: validLabels(args.labels ?? task?.labels ?? []),
      needs: validNeeds(args.needs ?? []),
      schedule: validSuggestion(
        args.schedule === undefined
          ? await suggestionFrom(ctx, task)
          : args.schedule,
      ),
      files,
    });
  },
});

/** When a task repeats, as a suggestion. */
async function suggestionFrom(ctx: QueryCtx, task: Doc<"tasks"> | undefined) {
  if (!task?.occurrence) return null;
  const { scheduleId } = task.occurrence;
  const schedule = await ctx.db.get("schedules", scheduleId);
  return schedule && toSuggestion(schedule.rule);
}

/**
 * Changes the fields that are given. Schedules that follow the template change
 * along, and their next tasks too while nobody has touched those. Tasks that
 * were made from it stay as they are.
 */
export const update = mutation({
  args: {
    actor: vActor,
    templateId: v.string(),
    title: v.optional(v.string()),
    summary: v.optional(v.string()),
    description: v.optional(v.string()),
    labels: v.optional(v.array(v.string())),
    needs: v.optional(v.array(v.string())),
    /** Null for none. */
    schedule: v.optional(v.nullable(vSuggestedSchedule)),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const { _id } = await requireTemplate(ctx, args.templateId);
    const { title, summary, description, labels, needs, schedule } = args;
    await ctx.db.patch("templates", _id, {
      ...(title !== undefined && { title: validTitle(title) }),
      ...(summary !== undefined && { summary: validSummary(summary) }),
      ...(labels && { labels: validLabels(labels) }),
      ...(needs && { needs: validNeeds(needs) }),
      ...(schedule !== undefined && { schedule: validSuggestion(schedule) }),
    });
    if (description !== undefined) {
      await setDescription(ctx, _id, description);
    }
    await updateFollowers(ctx, by, _id);
    return null;
  },
});

/**
 * Deletes a template. What was made from it stays as it is: schedules go on with
 * the words and files they have. Its files stay in the library.
 */
export const remove = mutation({
  args: { actor: vActor, templateId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireActor(ctx, args.actor);
    const { _id } = await requireTemplate(ctx, args.templateId);
    for (const schedule of await followersOf(ctx, _id)) {
      await ctx.db.patch("schedules", schedule._id, { templateId: undefined });
    }
    for (const file of await templateFiles(ctx, _id)) {
      await ctx.db.patch("files", file._id, { templateId: undefined });
    }
    const description = await descriptionRow(ctx, _id);
    if (description) await ctx.db.delete("descriptions", description._id);
    await ctx.db.delete("templates", _id);
    return null;
  },
});

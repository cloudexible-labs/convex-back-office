import { v, type Infer } from "convex/values";
import {
  LIMITS,
  vActor,
  vPublicTemplate,
  vPublicTemplateData,
  vPublicTemplates,
} from "../shared.js";
import { internal } from "./_generated/api.js";
import {
  action,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import { detectType } from "./helpers/fileType.js";
import { indexOf, pageOf, readIndex } from "./helpers/publicTemplates.js";
import { requireActor, requireStaff } from "./helpers/staff.js";
import { insertTemplate } from "./helpers/templates.js";

// Templates from a repository on GitHub. `refresh` loads all of them at once,
// and everything else reads what is kept here. So a page opens at once, GitHub
// can be away, and what someone copies is what they saw.
//
// The app says which repository, or null when it wants none of this.

const vRepository = v.nullable(v.string());

/** How long what was loaded is new enough. */
const FRESH_FOR = 10 * 60 * 1000;
/** How long to wait after a try that failed, or that is still under way. */
const RETRY_AFTER = 60 * 1000;
const TIMEOUT = 10_000;
/** The most bytes in an index.json. */
const MAX_SIZE = 1_000_000;

/** What there is, without what is in it. Call `refresh` too, to load it. */
export const list = query({
  args: { userId: v.string(), repository: vRepository },
  returns: vPublicTemplates,
  handler: async (ctx, { userId, repository }) => {
    await requireStaff(ctx, userId);
    const index = await indexRow(ctx, repository);
    const templates = index
      ? await ctx.db.query("publicTemplates").take(LIMITS.publicTemplates)
      : [];
    return {
      repository,
      templates: templates
        .sort((a, b) => a.title.localeCompare(b.title))
        .map((template) => {
          const { id, title, summary, labels, needs, schedule, sha256 } =
            template;
          return {
            ...{ id, title, summary, labels, needs, schedule, sha256 },
            files: template.files.map(({ name, type, size }) => ({
              name,
              type,
              size,
            })),
            url: pageOf(index!.repository, id),
          };
        }),
      leftOut: index?.leftOut ?? 0,
      loadedAt: index?.loadedAt ?? null,
      triedAt: index?.startedAt ?? null,
      problem: index?.problem ?? null,
    };
  },
});

/** All of one of them, to read before it is copied, or null. */
export const get = query({
  args: { userId: v.string(), repository: vRepository, id: v.string() },
  returns: v.nullable(vPublicTemplate),
  handler: async (ctx, { userId, repository, id }) => {
    await requireStaff(ctx, userId);
    const template = await find(ctx, repository, id);
    if (!template || repository === null) return null;
    const { _id, _creationTime, ...data } = template;
    return { ...data, url: pageOf(repository, id) };
  },
});

/**
 * Makes a template of a public one, files included. It takes the `sha256` that
 * came with what the person read, so nothing else can be copied.
 */
export const copy = mutation({
  args: {
    actor: vActor,
    repository: vRepository,
    id: v.string(),
    sha256: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, { actor, repository, id, sha256 }) => {
    const staff = await requireActor(ctx, actor);
    const by = { staffId: staff._id, via: actor.via };
    const template = await find(ctx, repository, id);
    if (!template || repository === null) {
      fail("not_found", "That public template is no longer there.");
    }
    if (template.sha256 !== sha256) {
      fail(
        "conflict",
        "This public template has just changed. Read it again before you use it.",
      );
    }
    const files = [];
    for (const { name, content: text } of template.files) {
      const bytes = new TextEncoder().encode(text);
      // Never as HTML, for the same reason as in uploads.ts.
      const blob = new Blob([bytes], { type: "application/x-back-office" });
      files.push({
        name,
        content: {
          storageId: await ctx.storage.store(blob),
          fileName: name,
          size: bytes.length,
          ...detectType(name, bytes),
        },
      });
    }
    const { title, summary, description, labels, needs, schedule } = template;
    return await insertTemplate(ctx, by, {
      ...{ title, summary, description, labels, needs, files },
      schedule: schedule ?? undefined,
      source: { repository, id },
    });
  },
});

/**
 * Loads the public templates, unless that was done in the last ten minutes or
 * tried in the last one. It never fails because of GitHub: `list` says what went wrong, and has what was loaded before.
 */
export const refresh = action({
  args: { userId: v.string(), repository: vRepository },
  returns: v.null(),
  handler: async (ctx, { userId, repository }) => {
    const startedAt: number | null = await ctx.runMutation(
      internal.publicTemplates.begin,
      { userId, repository },
    );
    if (repository === null || startedAt === null) return null;
    const result = await load(repository);
    await ctx.runMutation(internal.publicTemplates.save, {
      repository,
      startedAt,
      result,
    });
    return null;
  },
});

/**
 * Whether to load them now. If so it returns when that began, and saves it, so
 * that nobody else does the same meanwhile.
 */
export const begin = internalMutation({
  args: { userId: v.string(), repository: vRepository },
  returns: v.nullable(v.number()),
  handler: async (ctx, { userId, repository }) => {
    await requireStaff(ctx, userId);
    if (repository === null) return null;
    const startedAt = Date.now();
    const index = await indexRow(ctx, repository);
    if (!index) {
      // What is there is from another repository.
      await clear(ctx);
      const row = { repository, startedAt, leftOut: 0 };
      await ctx.db.insert("publicIndex", row);
      return startedAt;
    }
    const isFresh =
      index.problem === undefined &&
      index.loadedAt !== undefined &&
      index.loadedAt > startedAt - FRESH_FOR;
    if (isFresh || index.startedAt > startedAt - RETRY_AFTER) return null;
    await ctx.db.patch("publicIndex", index._id, { startedAt });
    return startedAt;
  },
});

const vResult = v.union(
  v.object({ templates: v.array(vPublicTemplateData), leftOut: v.number() }),
  v.object({ problem: v.string() }),
);

/**
 * Keeps what was loaded, in place of what was there. Not when another try has
 * begun since: an old answer could bring back a template that was taken out.
 */
export const save = internalMutation({
  args: { repository: v.string(), startedAt: v.number(), result: vResult },
  returns: v.null(),
  handler: async (ctx, { repository, startedAt, result }) => {
    const index = await indexRow(ctx, repository);
    if (index?.startedAt !== startedAt) return null;
    if ("problem" in result) {
      await ctx.db.patch("publicIndex", index._id, result);
      return null;
    }
    await clear(ctx);
    const { templates, leftOut } = result;
    const loadedAt = Date.now();
    await ctx.db.insert("publicIndex", {
      ...{ repository, startedAt, loadedAt, leftOut },
    });
    for (const template of templates) {
      await ctx.db.insert("publicTemplates", template);
    }
    return null;
  },
});

/** Leaves nothing of what was loaded. */
async function clear(ctx: MutationCtx) {
  const index = await ctx.db.query("publicIndex").first();
  if (index) await ctx.db.delete("publicIndex", index._id);
  const templates = await ctx.db
    .query("publicTemplates")
    .take(LIMITS.publicTemplates);
  for (const { _id } of templates) await ctx.db.delete("publicTemplates", _id);
}

async function load(repository: string): Promise<Infer<typeof vResult>> {
  let bytes;
  try {
    const response = await fetch(indexOf(repository), {
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.status === 404) {
      return {
        problem: `${repository} has no index.json, or isn't public. Ask whoever set up this Back Office to check it.`,
      };
    }
    if (!response.ok) {
      return {
        problem: `The public templates can't be loaded now, because ${hostOf(repository)} answered with error ${response.status}. Try again in a few minutes.`,
      };
    }
    bytes = await readUpTo(response, MAX_SIZE);
  } catch {
    return {
      problem: `The public templates can't be loaded now, because ${hostOf(repository)} doesn't answer. Try again in a few minutes.`,
    };
  }
  if (!bytes) {
    return { problem: `The list of templates in ${repository} is too large.` };
  }
  return (
    (await readIndex(bytes)) ?? {
      problem: `The list of templates in ${repository} can't be read. It may need a newer version of Back Office.`,
    }
  );
}

const hostOf = (repository: string) =>
  repository.startsWith("http:") ? repository : "GitHub";

/** The body, or null when it is larger. It stops there, whatever is said. */
async function readUpTo(response: Response, size: number) {
  const reader = response.body?.getReader();
  const bytes = new Uint8Array(size);
  let length = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > size) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, length);
    length += value.length;
  }
  return bytes.slice(0, length);
}

async function find(ctx: QueryCtx, repository: string | null, id: string) {
  if (!(await indexRow(ctx, repository))) return null;
  return await ctx.db
    .query("publicTemplates")
    .withIndex("by_publicId", (q) => q.eq("id", id))
    .unique();
}

/** Null too when what is kept is from another repository. */
async function indexRow(ctx: QueryCtx, repository: string | null) {
  const index = await ctx.db.query("publicIndex").first();
  return index?.repository === repository ? index : null;
}

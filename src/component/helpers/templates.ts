import { WEEKDAYS, suggestionProblem } from "../../recurrence.js";
import {
  LIMITS,
  type SuggestedSchedule,
  type TemplateCard,
} from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";
import { insertFile, latestVersion, type Content } from "./files.js";
import { pageOf } from "./publicTemplates.js";
import type { peopleLoader } from "./staff.js";
import type { StartingPoint } from "./startingFiles.js";
import {
  descriptionOf,
  setDescription,
  type Author,
  type MadeFrom,
  type TaskContent,
} from "./tasks.js";

export async function requireTemplate(ctx: QueryCtx, templateId: string) {
  const id = ctx.db.normalizeId("templates", templateId);
  const template = id && (await ctx.db.get("templates", id));
  if (!template) fail("not_found", "That template doesn't exist.");
  return template;
}

/** The files a template has now, oldest first. */
export async function templateFiles(ctx: QueryCtx, id: Id<"templates">) {
  return await ctx.db
    .query("files")
    .withIndex("by_templateId", (q) => q.eq("templateId", id))
    .take(LIMITS.filesPerTemplate);
}

/** What a task made from the template gets, as the template is now. */
export async function templateContent(
  ctx: QueryCtx,
  template: Doc<"templates">,
): Promise<Omit<TaskContent, "assigneeId" | "startAt">> {
  const files = await templateFiles(ctx, template._id);
  return {
    title: template.title,
    labels: template.labels,
    description: await descriptionOf(ctx, template._id),
    startingFiles: await Promise.all(
      files.map(async ({ _id, name }): Promise<StartingPoint> => ({
        fileId: _id,
        versionId: (await latestVersion(ctx, _id))._id,
        name,
      })),
    ),
  };
}

/** For people to see, with a null id once the template is deleted. */
export async function toMadeFrom(ctx: QueryCtx, { id, title }: MadeFrom) {
  const isThere = (await ctx.db.get("templates", id)) !== null;
  return { id: isThere ? id : null, title };
}

/** Adds a template whose fields have been checked, with its files. */
export async function insertTemplate(
  ctx: MutationCtx,
  by: Author,
  template: Omit<Doc<"templates">, "_id" | "_creationTime" | "createdBy"> & {
    description: string;
    /** Each with the name to give the file. */
    files: { name: string; content: Content }[];
  },
) {
  const { description, files, ...fields } = template;
  const all = await ctx.db.query("templates").take(LIMITS.templates);
  if (all.length >= LIMITS.templates) {
    fail(
      "conflict",
      `There can be at most ${LIMITS.templates} templates. Delete one first.`,
    );
  }
  checkFileCount(files.length);
  if (new Set(files.map(({ name }) => name)).size < files.length) {
    fail(
      "conflict",
      "Two of these files have the same name. A template goes by the names of its files, so leave one out, or rename it first.",
    );
  }
  const templateId = await ctx.db.insert("templates", {
    ...fields,
    createdBy: by.staffId,
  });
  if (description) await setDescription(ctx, templateId, description);
  for (const { name, content } of files) {
    await insertFile(ctx, by, content, { name, templateId });
  }
  return templateId;
}

/** Its text says which file is for what, and then goes by their names. */
export async function checkNewName(
  ctx: QueryCtx,
  templateId: Id<"templates">,
  name: string,
) {
  const files = await templateFiles(ctx, templateId);
  if (files.some((file) => file.name === name)) {
    fail(
      "conflict",
      "The template has a file with this name already. Add yours as a new version of that one, or give it another name.",
    );
  }
}

export function checkFileCount(count: number) {
  if (count > LIMITS.filesPerTemplate) {
    fail(
      "conflict",
      `A template can have at most ${LIMITS.filesPerTemplate} files.`,
    );
  }
}

export function validSummary(input: string) {
  const summary = input.trim().replace(/\s+/g, " ");
  if (summary.length > LIMITS.summary) {
    fail(
      "invalid",
      `The summary can be at most ${LIMITS.summary} characters. The rest goes in the description.`,
    );
  }
  return summary;
}

export function validNeeds(input: string[]) {
  const needs = new Set(
    input.map((need) => need.trim().replace(/\s+/g, " ")).filter(Boolean),
  );
  if (needs.size > LIMITS.needs) {
    fail("invalid", `A template can need at most ${LIMITS.needs} things.`);
  }
  if ([...needs].some((need) => need.length > LIMITS.need)) {
    fail("invalid", `Each need can be at most ${LIMITS.need} characters.`);
  }
  return [...needs];
}

export function validSuggestion(
  suggestion: SuggestedSchedule | null,
): SuggestedSchedule | undefined {
  if (!suggestion) return undefined;
  const problem = suggestionProblem(suggestion);
  if (problem) fail("invalid", problem);
  if (suggestion.unit !== "week") return suggestion;
  // In order, and each of them once.
  const weekdays = WEEKDAYS.filter((day) => suggestion.weekdays.includes(day));
  return { ...suggestion, weekdays };
}

export async function toTemplateCard(
  template: Doc<"templates">,
  person: ReturnType<typeof peopleLoader>,
): Promise<TemplateCard> {
  const { source } = template;
  return {
    id: template._id,
    title: template.title,
    summary: template.summary,
    labels: template.labels,
    needs: template.needs,
    schedule: template.schedule ?? null,
    source: source
      ? {
          repository: source.repository,
          url: pageOf(source.repository, source.id),
        }
      : null,
    createdBy: await person(template.createdBy),
    createdAt: template._creationTime,
  };
}

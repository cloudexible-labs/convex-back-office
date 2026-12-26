import { WEEKDAYS, suggestionProblem } from "../../recurrence.js";
import {
  LIMITS,
  type PublicTemplateData,
  type SuggestedSchedule,
} from "../../shared.js";
import { detectType } from "./fileType.js";

// What a repository of public templates has in its index.json. Anyone can write
// one, and people's agents do what a template says. So everything is checked
// here, and what isn't exactly as expected is left out.

/** The version of the format that this can read. */
const VERSION = 1;

/** What the format allows, which is less than what people can make here. */
const MAX = {
  id: 100,
  title: 80,
  summary: 160,
  needs: 6,
  need: 80,
  labels: 5,
  label: 30,
  description: 4_000,
  files: 5,
  /** In bytes. */
  fileSize: 50_000,
};

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FILE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*\.(html|md|txt|csv)$/;

/**
 * Characters that nobody sees, or that change how others are shown. With one of
 * these an agent could read something else than the person who looked at it. New
 * lines are fine, and so is a normal space.
 */
const HIDDEN =
  /[^\S\n ]|(?!\n)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;

/**
 * So many empty lines or spaces that someone may stop reading, with something
 * after them that an agent does read.
 */
const PUSHES_AWAY = /^(?: *\n){4}| {41}/m;

/** A folder on this machine, for people who write templates. */
const isLocal = (repository: string) => repository.startsWith("http:");

export const indexOf = (repository: string) =>
  isLocal(repository)
    ? `${repository}/index.json`
    : `https://raw.githubusercontent.com/${repository}/HEAD/index.json`;

/** Where people can read a template and what came before it. */
export const pageOf = (repository: string, id: string) =>
  isLocal(repository)
    ? `${repository}/templates/${id}/template.md`
    : `https://github.com/${repository}/tree/HEAD/templates/${id}`;

/**
 * The templates in an index.json, and how many were left out. Null when it isn't
 * one, or is for a newer version of Back Office.
 */
export async function readIndex(bytes: Uint8Array<ArrayBuffer>) {
  const index = parse(bytes);
  if (!isRecord(index) || index.version !== VERSION) return null;
  if (!Array.isArray(index.templates)) return null;
  const templates = new Map<string, PublicTemplateData>();
  for (const entry of index.templates.slice(0, LIMITS.publicTemplates)) {
    const template = await readTemplate(entry);
    if (template && !templates.has(template.id)) {
      templates.set(template.id, template);
    }
  }
  return {
    templates: [...templates.values()],
    leftOut: index.templates.length - templates.size,
  };
}

function parse(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

/** Null when anything about it is wrong. */
async function readTemplate(
  entry: unknown,
): Promise<PublicTemplateData | null> {
  if (!isRecord(entry)) return null;
  // Of everything else in it, in the order it is in. Fields that aren't known
  // here are part of that, but go no further.
  const { sha256, ...rest } = entry;
  if (sha256 !== (await hashOf(JSON.stringify(rest)))) return null;

  const { id, title, summary, needs, labels, description } = entry;
  const schedule = readSchedule(entry.schedule);
  const files = await readFiles(entry.files);
  if (
    !isName(id, MAX.id) ||
    !isLine(title, MAX.title) ||
    !isLine(summary, MAX.summary) ||
    !isListOf(needs, MAX.needs, (need) => isLine(need, MAX.need)) ||
    !isListOf(labels, MAX.labels, (label) => isName(label, MAX.label)) ||
    !isText(description, MAX.description) ||
    schedule === undefined ||
    !files
  ) {
    return null;
  }
  return {
    ...{ id, title, summary, labels, needs, schedule, description, files },
    sha256,
  };
}

async function readFiles(input: unknown) {
  if (!Array.isArray(input) || input.length > MAX.files) return null;
  const files: PublicTemplateData["files"] = [];
  for (const file of input) {
    if (!isRecord(file)) return null;
    const { name, content, size, sha256 } = file;
    if (typeof name !== "string" || !FILE_NAME.test(name)) return null;
    if (name.length > MAX.id || files.some((one) => one.name === name)) {
      return null;
    }
    if (!isText(content, MAX.fileSize)) return null;
    const bytes = new TextEncoder().encode(content);
    if (size !== bytes.length || size > MAX.fileSize) return null;
    if (sha256 !== (await hashOf(content))) return null;
    const { type } = detectType(name, bytes);
    // It starts like a picture, and then nobody could read it here.
    if (type === "other") return null;
    files.push({ name, type, size, content });
  }
  return files;
}

/** Undefined when it is wrong, as null is for a template without one. */
function readSchedule(input: unknown): SuggestedSchedule | null | undefined {
  if (input === null) return null;
  if (!isRecord(input)) return undefined;
  const { unit, interval, weekdays, month, day, time } = input;
  if (typeof interval !== "number" || typeof time !== "string") {
    return undefined;
  }
  let schedule: SuggestedSchedule;
  if (unit === "day") {
    schedule = { unit, interval, time };
  } else if (unit === "week") {
    if (!Array.isArray(weekdays)) return undefined;
    const days = WEEKDAYS.filter((one) => weekdays.includes(one));
    if (days.length !== weekdays.length) return undefined;
    schedule = { unit, interval, weekdays: days, time };
  } else if (typeof day !== "number") {
    return undefined;
  } else if (unit === "month") {
    schedule = { unit, interval, day, time };
  } else if (unit === "year" && typeof month === "number") {
    schedule = { unit, interval, month, day, time };
  } else {
    return undefined;
  }
  return suggestionProblem(schedule) ? undefined : schedule;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isText = (value: unknown, length: number): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  value.length <= length &&
  !HIDDEN.test(value) &&
  !PUSHES_AWAY.test(value);

/** Text on one line, with nothing that is tidied up when it is copied. */
const isLine = (value: unknown, length: number): value is string =>
  isText(value, length) && !/\n| {2}|^ | $/.test(value);

const isName = (value: unknown, length: number): value is string =>
  isText(value, length) && NAME.test(value);

function isListOf(
  value: unknown,
  length: number,
  isItem: (item: unknown) => boolean,
): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= length &&
    value.every(isItem) &&
    new Set(value).size === value.length
  );
}

async function hashOf(text: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

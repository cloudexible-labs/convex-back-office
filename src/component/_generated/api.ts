/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as approvals from "../approvals.js";
import type * as calendar from "../calendar.js";
import type * as comments from "../comments.js";
import type * as crons from "../crons.js";
import type * as files from "../files.js";
import type * as helpers_counters from "../helpers/counters.js";
import type * as helpers_errors from "../helpers/errors.js";
import type * as helpers_fileType from "../helpers/fileType.js";
import type * as helpers_files from "../helpers/files.js";
import type * as helpers_moves from "../helpers/moves.js";
import type * as helpers_rank from "../helpers/rank.js";
import type * as helpers_schedules from "../helpers/schedules.js";
import type * as helpers_settings from "../helpers/settings.js";
import type * as helpers_staff from "../helpers/staff.js";
import type * as helpers_tasks from "../helpers/tasks.js";
import type * as schedules from "../schedules.js";
import type * as settings from "../settings.js";
import type * as staff from "../staff.js";
import type * as tasks from "../tasks.js";
import type * as timeline from "../timeline.js";
import type * as uploads from "../uploads.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import { anyApi, componentsGeneric } from "convex/server";

const fullApi: ApiFromModules<{
  approvals: typeof approvals;
  calendar: typeof calendar;
  comments: typeof comments;
  crons: typeof crons;
  files: typeof files;
  "helpers/counters": typeof helpers_counters;
  "helpers/errors": typeof helpers_errors;
  "helpers/fileType": typeof helpers_fileType;
  "helpers/files": typeof helpers_files;
  "helpers/moves": typeof helpers_moves;
  "helpers/rank": typeof helpers_rank;
  "helpers/schedules": typeof helpers_schedules;
  "helpers/settings": typeof helpers_settings;
  "helpers/staff": typeof helpers_staff;
  "helpers/tasks": typeof helpers_tasks;
  schedules: typeof schedules;
  settings: typeof settings;
  staff: typeof staff;
  tasks: typeof tasks;
  timeline: typeof timeline;
  uploads: typeof uploads;
}> = anyApi as any;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
> = anyApi as any;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
> = anyApi as any;

export const components = componentsGeneric() as unknown as {};

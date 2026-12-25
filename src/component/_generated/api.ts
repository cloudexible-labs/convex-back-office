/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as calendar from "../calendar.js";
import type * as comments from "../comments.js";
import type * as helpers_errors from "../helpers/errors.js";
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

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import { anyApi, componentsGeneric } from "convex/server";

const fullApi: ApiFromModules<{
  calendar: typeof calendar;
  comments: typeof comments;
  "helpers/errors": typeof helpers_errors;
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

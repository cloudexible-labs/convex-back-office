/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as comments from "../comments.js";
import type * as helpers_errors from "../helpers/errors.js";
import type * as helpers_rank from "../helpers/rank.js";
import type * as helpers_staff from "../helpers/staff.js";
import type * as helpers_tasks from "../helpers/tasks.js";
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
  comments: typeof comments;
  "helpers/errors": typeof helpers_errors;
  "helpers/rank": typeof helpers_rank;
  "helpers/staff": typeof helpers_staff;
  "helpers/tasks": typeof helpers_tasks;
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

/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agents from "../agents.js";
import type * as approvals from "../approvals.js";
import type * as calendar from "../calendar.js";
import type * as comments from "../comments.js";
import type * as connections from "../connections.js";
import type * as crons from "../crons.js";
import type * as files from "../files.js";
import type * as helpers_connections from "../helpers/connections.js";
import type * as helpers_counters from "../helpers/counters.js";
import type * as helpers_errors from "../helpers/errors.js";
import type * as helpers_fileType from "../helpers/fileType.js";
import type * as helpers_files from "../helpers/files.js";
import type * as helpers_mcp from "../helpers/mcp.js";
import type * as helpers_moves from "../helpers/moves.js";
import type * as helpers_news from "../helpers/news.js";
import type * as helpers_publicTemplates from "../helpers/publicTemplates.js";
import type * as helpers_rank from "../helpers/rank.js";
import type * as helpers_schedules from "../helpers/schedules.js";
import type * as helpers_settings from "../helpers/settings.js";
import type * as helpers_staff from "../helpers/staff.js";
import type * as helpers_startingFiles from "../helpers/startingFiles.js";
import type * as helpers_tasks from "../helpers/tasks.js";
import type * as helpers_templates from "../helpers/templates.js";
import type * as mcp_clients from "../mcp/clients.js";
import type * as mcp_grants from "../mcp/grants.js";
import type * as mcp_oauth from "../mcp/oauth.js";
import type * as mcp_tokens from "../mcp/tokens.js";
import type * as publicTemplates from "../publicTemplates.js";
import type * as schedules from "../schedules.js";
import type * as settings from "../settings.js";
import type * as staff from "../staff.js";
import type * as tasks from "../tasks.js";
import type * as templates from "../templates.js";
import type * as timeline from "../timeline.js";
import type * as uploads from "../uploads.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";
import { anyApi, componentsGeneric } from "convex/server";

const fullApi: ApiFromModules<{
  agents: typeof agents;
  approvals: typeof approvals;
  calendar: typeof calendar;
  comments: typeof comments;
  connections: typeof connections;
  crons: typeof crons;
  files: typeof files;
  "helpers/connections": typeof helpers_connections;
  "helpers/counters": typeof helpers_counters;
  "helpers/errors": typeof helpers_errors;
  "helpers/fileType": typeof helpers_fileType;
  "helpers/files": typeof helpers_files;
  "helpers/mcp": typeof helpers_mcp;
  "helpers/moves": typeof helpers_moves;
  "helpers/news": typeof helpers_news;
  "helpers/publicTemplates": typeof helpers_publicTemplates;
  "helpers/rank": typeof helpers_rank;
  "helpers/schedules": typeof helpers_schedules;
  "helpers/settings": typeof helpers_settings;
  "helpers/staff": typeof helpers_staff;
  "helpers/startingFiles": typeof helpers_startingFiles;
  "helpers/tasks": typeof helpers_tasks;
  "helpers/templates": typeof helpers_templates;
  "mcp/clients": typeof mcp_clients;
  "mcp/grants": typeof mcp_grants;
  "mcp/oauth": typeof mcp_oauth;
  "mcp/tokens": typeof mcp_tokens;
  publicTemplates: typeof publicTemplates;
  schedules: typeof schedules;
  settings: typeof settings;
  staff: typeof staff;
  tasks: typeof tasks;
  templates: typeof templates;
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

export const components = componentsGeneric() as unknown as {
  mcp: import("@convex-dev/mcp/_generated/component.js").ComponentApi<"mcp">;
};

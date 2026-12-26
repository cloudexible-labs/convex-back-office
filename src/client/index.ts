import {
  actionGeneric,
  internalQueryGeneric,
  makeFunctionReference,
  mutationGeneric,
  paginationOptsValidator,
  queryGeneric,
  type ApiFromModules,
  type FilterApi,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
  type GenericDataModel,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type HttpRouter,
  type RegisteredAction,
  type RegisteredMutation,
  type RegisteredQuery,
} from "convex/server";
import { ConvexError, v, type ObjectType, type Validator } from "convex/values";
import type { ComponentApi } from "../component/_generated/component.js";
import {
  PUBLIC_TEMPLATES,
  vFileType,
  vRole,
  vRule,
  vStatus,
  vSuggestedSchedule,
  type AppSettings,
  type BackOfficeError,
  type BackOfficeUser,
  type Connection,
  type ConnectionRequest,
  type Me,
} from "../shared.js";
import { makeAddress } from "./address.js";
import { mcpServer, registerMcpRoutes } from "./mcp.js";

export type * from "../shared.js";
export type { ComponentApi };

export type BackOfficeOptions<DataModel extends GenericDataModel> = {
  /**
   * Says who is signed in, or null when nobody is. This is the only thing Back
   * Office trusts, so read it from the session and never from an argument.
   *
   * It runs in queries and in mutations, with the app's own `ctx`.
   */
  getUser: (
    ctx: GenericQueryCtx<DataModel>,
  ) => Promise<BackOfficeUser | null> | BackOfficeUser | null;
  /**
   * Runs before someone gives access: invites a person, makes one an owner,
   * allows an AI app or makes a key. Throw a `ConvexError` to refuse it, with
   * the words for the person as its data, such as when they signed in too long
   * ago. Taking access away never waits for this. The page where someone allows
   * an AI app then offers the `signOut` of `<BackOffice />`. What this returns
   * is ignored, so `false` doesn't refuse anything.
   *
   * Like `getUser`, it runs with the app's own `ctx`.
   */
  beforeGivingAccess?: (
    ctx: GenericQueryCtx<DataModel>,
  ) => Promise<void> | void;
  /**
   * What people call it, such as "Acme Back Office". Their AI apps show it, so
   * it should tell this one from the Back Offices of other products.
   */
  name: string;
  /**
   * The address of the app that shows `<BackOffice />`, such as
   * "https://acme.com", usually from an environment variable. People go there to
   * connect an AI app, and agents give links to it. Only that doesn't work while
   * it is missing or wrong, and the interface tells owners how to set it.
   */
  appUrl: string | undefined;
  /** Where the app shows it, such as "/backoffice". The same as in React. */
  basePath: string;
  /**
   * The name of the variable that `appUrl` comes from, for telling people how to
   * set it. "APP_URL", unless given.
   */
  appUrlVariable?: string;
  /**
   * The GitHub repository that public templates come from, as "owner/name", or
   * false for none. Without it that is "cloudexible-labs/back-office-templates".
   * While you write templates it can also be a server on your own machine, such
   * as "http://localhost:8080".
   */
  publicTemplates?: string | false;
  /** Where agents connect. Most apps can leave this out. */
  mcp?: {
    /** "/back-office/mcp", unless given. */
    path?: string;
    /** The origin of your HTTP actions, if they have a domain of their own. */
    siteUrl?: string;
  };
};

/**
 * Makes the functions the app exports for `<BackOffice />`:
 *
 * ```ts
 * // convex/backOffice.ts
 * export const { me, join, listStaff } = createBackOffice(
 *   components.backOffice,
 *   {
 *     name: "Acme Back Office",
 *     appUrl: env.APP_URL,
 *     basePath: "/backoffice",
 *     getUser: async (ctx: QueryCtx) => { ... },
 *   },
 * );
 * ```
 *
 * All of them except `me` and `join` refuse anyone who isn't active staff.
 * Export them from one file, under these names. `registerRoutes` isn't one of
 * them: call it in `convex/http.ts`, for people's AI apps.
 */
export function createBackOffice<DataModel extends GenericDataModel>(
  component: ComponentApi,
  options: BackOfficeOptions<DataModel>,
) {
  async function signedInUser(ctx: AppCtx<DataModel>) {
    const user = await options.getUser(ctx as GenericQueryCtx<DataModel>);
    if (!user) {
      throw new ConvexError<BackOfficeError>({
        code: "signed_out",
        message: "Sign in to use the Back Office.",
      });
    }
    return pickUser(user);
  }

  /** The signed-in user, once the app agrees that they can give access. */
  async function userGivingAccess(ctx: AppCtx<DataModel>) {
    const user = await signedInUser(ctx);
    try {
      await options.beforeGivingAccess?.(ctx as GenericQueryCtx<DataModel>);
    } catch (reason) {
      throw toRefusal(reason);
    }
    return user;
  }

  // The three ways to make a staff function. All take the caller from
  // `getUser` and hand it to the component, which checks the staff list before
  // it does anything else. The caller is spread last, and Convex refuses
  // arguments that aren't declared, so a browser can't choose either.
  function staffQuery<
    Ref extends FunctionReference<"query", "internal", any, any>,
    Args extends ArgsFor<Ref, "userId">,
  >(ref: Ref, args: Args, fixed: Fixed = {}) {
    return queryGeneric({
      args,
      handler: async (ctx: any, input: any) => {
        const { id: userId } = await signedInUser(ctx);
        return await ctx.runQuery(ref, { ...input, ...fixed, userId });
      },
    }) as unknown as RegisteredQuery<
      "public",
      ObjectType<Args>,
      Promise<FunctionReturnType<Ref>>
    >;
  }

  function staffMutation<
    Ref extends FunctionReference<"mutation", "internal", any, any>,
    Args extends ArgsFor<Ref, "actor">,
  >(
    ref: Ref,
    args: Args,
    fixed: Fixed = {},
    givesAccess: (input: ObjectType<Args>) => boolean = () => false,
  ) {
    return mutationGeneric({
      args,
      handler: async (ctx: any, input: any) => {
        const user = givesAccess(input)
          ? await userGivingAccess(ctx)
          : await signedInUser(ctx);
        // Always "app": only a server that has checked an agent's token may
        // say "mcp".
        const actor = { userId: user.id, via: "app", user };
        return await ctx.runMutation(ref, { ...input, ...fixed, actor });
      },
    }) as unknown as RegisteredMutation<
      "public",
      ObjectType<Args>,
      Promise<FunctionReturnType<Ref>>
    >;
  }

  // An action has no database for `getUser` to read, so it asks `caller`, which
  // the app exports next to it. That works in a mutation as well.
  async function callerOfAction(
    ctx: any,
    givesAccess = false,
  ): Promise<BackOfficeUser> {
    const { name } = await ctx.meta.getFunctionMetadata();
    const caller = name.replace(/[^:]*$/, "caller");
    return await ctx.runQuery(makeFunctionReference<"query">(caller), {
      givesAccess,
    });
  }

  function staffAction<
    Ref extends FunctionReference<"action", "internal", any, any>,
    Args extends ArgsFor<Ref, "userId">,
  >(ref: Ref, args: Args, fixed: Fixed = {}) {
    return actionGeneric({
      args,
      handler: async (ctx: any, input: any) => {
        const { id: userId } = await callerOfAction(ctx);
        return await ctx.runAction(ref, { ...input, ...fixed, userId });
      },
    }) as unknown as RegisteredAction<
      "public",
      ObjectType<Args>,
      Promise<FunctionReturnType<Ref>>
    >;
  }

  const { staff, settings, tasks, comments, timeline, schedules, calendar } =
    component;
  const { uploads, files, approvals, connections } = component;
  const { templates, publicTemplates } = component;

  const { name } = options;
  const address = makeAddress(options);
  const repository = templateSource(options.publicTemplates);
  const server = mcpServer(component, {
    ...options.mcp,
    name,
    address,
    repository,
  });
  // What makes codes and keys. The component refuses anyone who isn't active
  // staff.
  const signIn = server.api<DataModel>({
    getUserId: async (ctx) => (await callerOfAction(ctx)).id,
  });
  const giveAccess = server.api<DataModel>({
    getUserId: async (ctx) => (await callerOfAction(ctx, true)).id,
  });

  return {
    /** Where the caller stands: signed out, not staff, invited or active. */
    me: queryGeneric({
      args: {},
      handler: async (ctx: any): Promise<Me> => {
        const user = await options.getUser(ctx);
        const me = user
          ? await ctx.runQuery(staff.me, { user: pickUser(user) })
          : { status: "signed_out" };
        return { ...me, backOfficeName: name };
      },
    }),
    /** Claims the caller's invitation. Safe to call twice. */
    join: mutationGeneric({
      args: {},
      handler: async (ctx: any): Promise<null> => {
        const user = await signedInUser(ctx);
        return await ctx.runMutation(staff.join, { user });
      },
    }),

    /** Internal, so browsers can't call it. It has to be exported for `readFile`. */
    caller: internalQueryGeneric({
      args: { givesAccess: v.boolean() },
      handler: async (ctx: any, args): Promise<BackOfficeUser> =>
        args.givesAccess
          ? await userGivingAccess(ctx)
          : await signedInUser(ctx),
    }),

    /** Active staff by name, then open invitations. */
    listStaff: staffQuery(staff.list, {}),
    /** Owners only. Invites someone by email. Returns their staff id. */
    addStaff: staffMutation(
      staff.add,
      { email: v.string(), role: vRole },
      {},
      () => true,
    ),
    /** Owners only. */
    setStaffRole: staffMutation(
      staff.setRole,
      { staffId: v.string(), role: vRole },
      {},
      ({ role }) => role === "owner",
    ),
    /** Owners only. Takes away access, or withdraws an invitation. */
    removeStaff: staffMutation(staff.remove, { staffId: v.string() }),
    /**
     * Owners only. Who invited, joined, changed and removed, newest first, for
     * `usePaginatedQuery`.
     */
    listStaffChanges: staffQuery(staff.changes, {
      paginationOpts: paginationOptsValidator,
    }),

    /**
     * The time zone, whether an owner has set it yet, and what is wrong with the
     * address of the app.
     */
    getSettings: queryGeneric({
      args: {},
      handler: async (ctx: any): Promise<AppSettings> => {
        const { id: userId } = await signedInUser(ctx);
        return {
          ...(await ctx.runQuery(settings.get, { userId })),
          appUrlProblem: await address.problem(ctx),
        };
      },
    }),
    /** Owners only. Takes an IANA time zone, such as "Europe/Paris". */
    setTimeZone: staffMutation(settings.setTimeZone, { timeZone: v.string() }),

    /** Every column, in order. `hasMore` marks the ones that are cut off. */
    getBoard: staffQuery(tasks.board, {}),
    /** One whole column, for `usePaginatedQuery`. */
    listColumn: staffQuery(tasks.column, {
      status: vStatus,
      paginationOpts: paginationOptsValidator,
    }),
    /** Archived tasks, latest first, for `usePaginatedQuery`. */
    listArchived: staffQuery(tasks.archived, {
      paginationOpts: paginationOptsValidator,
    }),
    /** Finds tasks by title or number, archived ones included. */
    searchTasks: staffQuery(tasks.search, { text: v.string() }),
    /** The task with this number, or null. */
    getTask: staffQuery(tasks.get, { number: v.number() }),
    /**
     * A task's comments and changes, newest first, for `usePaginatedQuery`.
     */
    listTimeline: staffQuery(timeline.list, {
      taskId: v.string(),
      paginationOpts: paginationOptsValidator,
    }),

    /**
     * Adds a task, to Open unless a status is given. It starts now, unless
     * `startAt` gives another moment in milliseconds. With a `templateId` it
     * starts from the files of that template, and takes from it what isn't
     * given. Without one it needs a `title`.
     */
    createTask: staffMutation(tasks.create, {
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      status: v.optional(vStatus),
      labels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
      startAt: v.optional(v.number()),
      templateId: v.optional(v.string()),
    }),
    /** Changes the fields that are given. A null assignee unassigns. */
    updateTask: staffMutation(tasks.update, {
      taskId: v.string(),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      addLabels: v.optional(v.array(v.string())),
      removeLabels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
      startAt: v.optional(v.number()),
    }),
    /**
     * Places a task right below `afterTaskId`, or at the top without it. Open
     * is in start order, so it doesn't take an `afterTaskId`.
     */
    moveTask: staffMutation(tasks.move, {
      taskId: v.string(),
      status: vStatus,
      afterTaskId: v.optional(v.nullable(v.string())),
    }),
    /** Takes a task in Done off the board. */
    archiveTask: staffMutation(tasks.archive, { taskId: v.string() }),
    /** Puts an archived task back at the top of Done. */
    restoreTask: staffMutation(tasks.restore, { taskId: v.string() }),

    /** Schedules that are active or paused. */
    listSchedules: staffQuery(schedules.list, {}),
    /** Schedules that have ended, newest first, for `usePaginatedQuery`. */
    listEndedSchedules: staffQuery(schedules.ended, {
      paginationOpts: paginationOptsValidator,
    }),
    /** The schedule with this id, or null. */
    getSchedule: staffQuery(schedules.get, { scheduleId: v.string() }),
    /** Every task it has had, newest first, for `usePaginatedQuery`. */
    listScheduleTasks: staffQuery(schedules.tasks, {
      scheduleId: v.string(),
      paginationOpts: paginationOptsValidator,
    }),
    /**
     * Adds a schedule and its first task, or makes the unfinished task with
     * `taskId` its first. Returns the schedule's id. With a `templateId` it
     * follows that template, unless it gets a title, description or labels of
     * its own.
     */
    createSchedule: staffMutation(schedules.create, {
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      labels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
      rule: vRule,
      templateId: v.optional(v.string()),
      taskId: v.optional(v.string()),
    }),
    /**
     * Changes the fields that are given, also on the schedule's open task when
     * nobody has touched that yet. While it follows a template, its title,
     * description and labels can't be changed. A `templateId` of null ends that.
     */
    updateSchedule: staffMutation(schedules.update, {
      scheduleId: v.string(),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      labels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
      rule: v.optional(vRule),
      templateId: v.optional(v.null()),
    }),
    /** Stops making tasks until `resumeSchedule`. */
    pauseSchedule: staffMutation(schedules.pause, { scheduleId: v.string() }),
    /** Goes on from the first occurrence that is still to come. */
    resumeSchedule: staffMutation(schedules.resume, { scheduleId: v.string() }),
    /** Stops making tasks for good. */
    endSchedule: staffMutation(schedules.end, { scheduleId: v.string() }),
    /**
     * Tasks that start from `from` up to `to`, and the coming occurrences of
     * schedules, for at most `LIMITS.calendarDays` days. Pass the time as
     * `now`, and not a new one all the time: each one is another query.
     */
    getCalendar: staffQuery(calendar.get, {
      from: v.number(),
      to: v.number(),
      now: v.number(),
    }),

    /** Every template, by title. */
    listTemplates: staffQuery(templates.list, {}),
    /** The template with this id, with its files and who follows it, or null. */
    getTemplate: staffQuery(templates.get, { templateId: v.string() }),
    /**
     * Returns the template's id. With a `taskId` it is made from that task, and
     * takes from it what isn't given. `uploadIds` are new files, and
     * `versionIds` ones to copy from the library. Without those, a template made
     * from a task gets what that task started from.
     */
    createTemplate: staffMutation(templates.create, {
      title: v.optional(v.string()),
      summary: v.optional(v.string()),
      description: v.optional(v.string()),
      labels: v.optional(v.array(v.string())),
      needs: v.optional(v.array(v.string())),
      schedule: v.optional(v.nullable(vSuggestedSchedule)),
      uploadIds: v.optional(v.array(v.string())),
      versionIds: v.optional(v.array(v.string())),
      taskId: v.optional(v.string()),
    }),
    /**
     * Changes the fields that are given, also on the schedules that follow it
     * and on their next tasks when nobody has touched those. For its files, use
     * `addFile`, `addFileVersion`, `renameFile` and `moveFile`.
     */
    updateTemplate: staffMutation(templates.update, {
      templateId: v.string(),
      title: v.optional(v.string()),
      summary: v.optional(v.string()),
      description: v.optional(v.string()),
      labels: v.optional(v.array(v.string())),
      needs: v.optional(v.array(v.string())),
      schedule: v.optional(v.nullable(vSuggestedSchedule)),
    }),
    /** Its files stay in the library, and what was made from it stays as it is. */
    deleteTemplate: staffMutation(templates.remove, { templateId: v.string() }),
    /**
     * The public templates that were loaded last, with what went wrong if the
     * last try failed. Call `refreshPublicTemplates` when a page shows them.
     */
    listPublicTemplates: staffQuery(publicTemplates.list, {}, { repository }),
    /** All of one public template, files included, or null. */
    getPublicTemplate: staffQuery(
      publicTemplates.get,
      { id: v.string() },
      { repository },
    ),
    /**
     * An action. Loads the public templates again, unless that was done in the
     * last ten minutes. The queries above then have them.
     */
    refreshPublicTemplates: staffAction(
      publicTemplates.refresh,
      {},
      { repository },
    ),
    /**
     * Makes a template of a public one. Pass the `sha256` of what the person
     * read. It fails when that has changed since. Returns the template's id.
     */
    copyPublicTemplate: staffMutation(
      publicTemplates.copy,
      { id: v.string(), sha256: v.string() },
      { repository },
    ),

    /** Returns the comment's id. The files in it are added to the task. */
    addComment: staffMutation(comments.add, {
      taskId: v.string(),
      body: v.string(),
      uploadIds: v.optional(v.array(v.string())),
    }),
    /** The author only. */
    editComment: staffMutation(comments.edit, {
      commentId: v.string(),
      body: v.string(),
    }),
    /** The author only. */
    deleteComment: staffMutation(comments.remove, { commentId: v.string() }),

    /**
     * The first step of adding a file. Send the file to `url` in a POST request
     * with `contentType` as its Content-Type. The answer is JSON with a
     * `storageId`.
     */
    startUpload: staffMutation(uploads.start, {}),
    /**
     * The second step: checks the file and decides its type. After this, use
     * the `uploadId` within a day, in `addFile`, `addFileVersion` or
     * `addComment`.
     */
    finishUpload: staffMutation(uploads.finish, {
      uploadId: v.string(),
      storageId: v.string(),
      fileName: v.string(),
    }),
    /**
     * The library, newest first, or the best match for `text` first. With a
     * `taskId` only what is on that task, and with null what is on none. For
     * `usePaginatedQuery`.
     */
    listFiles: staffQuery(files.list, {
      text: v.optional(v.string()),
      type: v.optional(vFileType),
      taskId: v.optional(v.nullable(v.string())),
      paginationOpts: paginationOptsValidator,
    }),
    /** The file with this id, or null. */
    getFile: staffQuery(files.get, { fileId: v.string() }),
    /** Newest first, for `usePaginatedQuery`. */
    listFileVersions: staffQuery(files.versions, {
      fileId: v.string(),
      paginationOpts: paginationOptsValidator,
    }),
    /** An action. The bytes of one version, and what a browser may do with it. */
    readFile: staffAction(files.read, { versionId: v.string() }),
    /**
     * Adds an upload to a task or a template, or only to the library. Returns
     * the file's id.
     */
    addFile: staffMutation(files.add, {
      uploadId: v.string(),
      taskId: v.optional(v.nullable(v.string())),
      templateId: v.optional(v.string()),
    }),
    /** Ends a request to approve the version before it. Returns the version's id. */
    addFileVersion: staffMutation(files.addVersion, {
      fileId: v.string(),
      uploadId: v.string(),
    }),
    /** Versions keep the name they were uploaded with. */
    renameFile: staffMutation(files.rename, {
      fileId: v.string(),
      name: v.string(),
    }),
    /**
     * Puts a file on another task or on a template, which takes it off where it
     * was. With a `taskId` of null it is only in the library.
     */
    moveFile: staffMutation(files.move, {
      fileId: v.string(),
      taskId: v.optional(v.nullable(v.string())),
      templateId: v.optional(v.string()),
    }),
    /**
     * Whoever added it, or an owner. Not once a version is approved, or while a
     * task starts from it.
     */
    deleteFile: staffMutation(files.remove, { fileId: v.string() }),

    /**
     * Asks for approval of the latest version of a file on a task, and moves
     * the task to Needs you. With a `nextStep`, approving moves it to In
     * progress, and otherwise to Done. Returns the request's id.
     */
    requestApproval: staffMutation(approvals.request, {
      taskId: v.string(),
      versionId: v.string(),
      nextStep: v.optional(v.string()),
    }),
    /** Ends a request. The task stays where it is. */
    withdrawApproval: staffMutation(approvals.withdraw, {
      approvalId: v.string(),
    }),
    /**
     * Pass the version that the person was looking at. It fails when the
     * request has changed or ended since.
     */
    approveVersion: staffMutation(approvals.approve, {
      approvalId: v.string(),
      versionId: v.string(),
    }),

    /** Call it in `convex/http.ts` with the app's router, for people's agents. */
    registerRoutes: (http: HttpRouter) =>
      registerMcpRoutes(server, address, http),
    /**
     * The AI apps and keys that work as the caller, or for owners those of
     * everyone, with the address to give to an AI app.
     */
    listConnections: queryGeneric({
      args: { everyone: v.optional(v.boolean()) },
      handler: async (
        ctx: any,
        args,
      ): Promise<{ name: string; url: string; connections: Connection[] }> => {
        const { id: userId } = await signedInUser(ctx);
        return {
          name,
          url: server.resource,
          connections: await ctx.runQuery(connections.list, {
            ...args,
            userId,
          }),
        };
      },
    }),
    /** Ends one at once. Owners can end someone else's, with their `staffId`. */
    removeConnection: staffMutation(connections.remove, {
      connectionId: v.string(),
      staffId: v.optional(v.string()),
    }),
    /** An AI app that wants to connect, by the `request` in the address. */
    getConnectionRequest: queryGeneric({
      args: { requestId: v.string() },
      handler: async (
        ctx: any,
        args,
      ): Promise<(ConnectionRequest & { name: string }) | null> => {
        const { id: userId } = await signedInUser(ctx);
        const request = await ctx.runQuery(connections.request, {
          ...args,
          userId,
        });
        return request && { ...request, name };
      },
    }),
    /**
     * A mutation, called with the `userCode` that an agent without a browser
     * shows. Returns the id of its request, or null.
     */
    findConnectionRequest: signIn.findAuthRequest,
    /**
     * An action, called with `requestId` and `approve`. Send the browser to the
     * `redirectUrl` it returns. It is null for a request with a `userCode`. To
     * allow one of those, pass the code once the person has said that their agent
     * shows the same. For a no, use `refuseConnectionRequest`.
     */
    answerConnectionRequest: giveAccess.authorize,
    /**
     * Says no, without asking `beforeGivingAccess`. Send the browser to the
     * `redirectUrl` it returns, so the AI app hears about it. It is null for a
     * request with a `userCode`.
     */
    refuseConnectionRequest: mutationGeneric({
      args: { requestId: v.string() },
      handler: async (
        ctx: any,
        { requestId },
      ): Promise<{ redirectUrl: string | null }> => {
        const { id: userId } = await signedInUser(ctx);
        const refused = await ctx.runMutation(
          component.mcp.oauth.decideAuthRequest,
          { requestId, userId, approved: false, codeTtlMs: 0 },
        );
        if (refused?.kind !== "redirect") return { redirectUrl: null };
        const url = new URL(refused.redirectUri);
        url.searchParams.set("error", "access_denied");
        if (refused.state !== undefined) {
          url.searchParams.set("state", refused.state);
        }
        url.searchParams.set("iss", server.issuer);
        return { redirectUrl: url.toString() };
      },
    }),
    /**
     * An action, called with a `name`. Makes a key for an AI app that can't sign
     * in. The `apiKey` it returns can't be shown again.
     */
    createKey: giveAccess.createApiKey,
  };
}

/** What `beforeGivingAccess` threw, so that the interface can tell it apart. */
function toRefusal(reason: unknown) {
  // By shape, because an app can end up with two copies of ConvexError. Anything
  // else is a mistake in the app, and stays one.
  const { data } = (reason ?? {}) as { data?: string | { message?: unknown } };
  if (data === undefined) return reason;
  const message = typeof data === "string" ? data : data?.message;
  return new ConvexError<BackOfficeError>({
    code: "refused",
    message:
      typeof message === "string"
        ? message
        : "This app doesn’t let you give access right now.",
  });
}

/** Null for no public templates. */
function templateSource(source: string | false = PUBLIC_TEMPLATES) {
  if (source === false) return null;
  // Part of an address, so nothing in it may lead to another one.
  const isRepository = /^[\w-]+\/[\w-][\w.-]*$/.test(source);
  if (
    !isRepository &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(source)
  ) {
    throw new Error(
      `createBackOffice needs a GitHub repository as \`publicTemplates\`, such as "acme/templates", or false, and not "${source}".`,
    );
  }
  return source;
}

/** The type of `api.backOffice` in an app that exports these functions. */
export type BackOfficeApi = FilterApi<
  ApiFromModules<{
    backOffice: ReturnType<typeof createBackOffice>;
  }>["backOffice"],
  FunctionReference<any, "public">
>;

/** Apps may return a whole user document. Only these fields are passed on. */
function pickUser(user: BackOfficeUser): BackOfficeUser {
  const { id, name, email, emailVerified, image } = user;
  return { id, name, email, emailVerified, image };
}

type AppCtx<DataModel extends GenericDataModel> =
  GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>;

/** What the app has decided, so that a browser can't. */
type Fixed = { repository?: string | null };

/**
 * Validators for a component function's arguments, except the caller and what is
 * `Fixed`.
 */
type ArgsFor<
  Ref extends FunctionReference<any, any, any, any>,
  Caller extends string,
> = {
  [Name in keyof Omit<FunctionArgs<Ref>, Caller | keyof Fixed>]-?: Validator<
    FunctionArgs<Ref>[Name],
    "optional" | "required",
    any
  >;
};

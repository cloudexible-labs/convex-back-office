import {
  mutationGeneric,
  paginationOptsValidator,
  queryGeneric,
  type ApiFromModules,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
  type GenericDataModel,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type RegisteredMutation,
  type RegisteredQuery,
} from "convex/server";
import { ConvexError, v, type ObjectType, type Validator } from "convex/values";
import type { ComponentApi } from "../component/_generated/component.js";
import {
  vRole,
  vStatus,
  type BackOfficeError,
  type BackOfficeUser,
  type Me,
} from "../shared.js";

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
};

/**
 * Makes the functions the app exports for `<BackOffice />`:
 *
 * ```ts
 * // convex/backOffice.ts
 * export const { me, join, listStaff } = createBackOffice(
 *   components.backOffice,
 *   { getUser: async (ctx: QueryCtx) => { ... } },
 * );
 * ```
 *
 * All of them except `me` and `join` refuse anyone who isn't active staff.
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

  // The only two ways to make a staff function. Both take the caller from
  // `getUser` and hand it to the component, which checks the staff list before
  // it does anything else. The caller is spread last, and Convex refuses
  // arguments that aren't declared, so a browser can't choose either.
  function staffQuery<
    Ref extends FunctionReference<"query", "internal", any, any>,
    Args extends ArgsFor<Ref, "userId">,
  >(ref: Ref, args: Args) {
    return queryGeneric({
      args,
      handler: async (ctx: any, input: any) => {
        const { id: userId } = await signedInUser(ctx);
        return await ctx.runQuery(ref, { ...input, userId });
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
  >(ref: Ref, args: Args) {
    return mutationGeneric({
      args,
      handler: async (ctx: any, input: any) => {
        const user = await signedInUser(ctx);
        // Always "app": only a server that has checked an agent's token may
        // say "mcp".
        const actor = { userId: user.id, via: "app", user };
        return await ctx.runMutation(ref, { ...input, actor });
      },
    }) as unknown as RegisteredMutation<
      "public",
      ObjectType<Args>,
      Promise<FunctionReturnType<Ref>>
    >;
  }

  const { staff, tasks, comments, timeline } = component;

  return {
    /** Where the caller stands: signed out, not staff, invited or active. */
    me: queryGeneric({
      args: {},
      handler: async (ctx: any): Promise<Me> => {
        const user = await options.getUser(ctx);
        if (!user) return { status: "signed_out" };
        return await ctx.runQuery(staff.me, { user: pickUser(user) });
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

    /** Active staff by name, then open invitations. */
    listStaff: staffQuery(staff.list, {}),
    /** Owners only. Invites someone by email. Returns their staff id. */
    addStaff: staffMutation(staff.add, { email: v.string(), role: vRole }),
    /** Owners only. */
    setStaffRole: staffMutation(staff.setRole, {
      staffId: v.string(),
      role: vRole,
    }),
    /** Owners only. Takes away access, or withdraws an invitation. */
    removeStaff: staffMutation(staff.remove, { staffId: v.string() }),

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

    /** Adds a task at the top of its column, which is Open unless given. */
    createTask: staffMutation(tasks.create, {
      title: v.string(),
      description: v.optional(v.string()),
      status: v.optional(vStatus),
      labels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
    }),
    /** Changes the fields that are given. A null assignee unassigns. */
    updateTask: staffMutation(tasks.update, {
      taskId: v.string(),
      title: v.optional(v.string()),
      description: v.optional(v.string()),
      addLabels: v.optional(v.array(v.string())),
      removeLabels: v.optional(v.array(v.string())),
      assigneeId: v.optional(v.nullable(v.string())),
    }),
    /** Places a task right below `afterTaskId`, or at the top without it. */
    moveTask: staffMutation(tasks.move, {
      taskId: v.string(),
      status: vStatus,
      afterTaskId: v.optional(v.nullable(v.string())),
    }),
    /** Takes a task in Done off the board. */
    archiveTask: staffMutation(tasks.archive, { taskId: v.string() }),
    /** Puts an archived task back at the top of Done. */
    restoreTask: staffMutation(tasks.restore, { taskId: v.string() }),

    /** Returns the comment's id. */
    addComment: staffMutation(comments.add, {
      taskId: v.string(),
      body: v.string(),
    }),
    /** The author only. */
    editComment: staffMutation(comments.edit, {
      commentId: v.string(),
      body: v.string(),
    }),
    /** The author only. */
    deleteComment: staffMutation(comments.remove, { commentId: v.string() }),
  };
}

/** The type of `api.backOffice` in an app that exports these functions. */
export type BackOfficeApi = ApiFromModules<{
  backOffice: ReturnType<typeof createBackOffice>;
}>["backOffice"];

/** Apps may return a whole user document. Only these fields are passed on. */
function pickUser(user: BackOfficeUser): BackOfficeUser {
  const { id, name, email, emailVerified, image } = user;
  return { id, name, email, emailVerified, image };
}

type AppCtx<DataModel extends GenericDataModel> =
  GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>;

/** Validators for a component function's arguments, except the caller. */
type ArgsFor<
  Ref extends FunctionReference<any, any, any, any>,
  Caller extends string,
> = {
  [Name in keyof Omit<FunctionArgs<Ref>, Caller>]-?: Validator<
    FunctionArgs<Ref>[Name],
    "optional" | "required",
    any
  >;
};

/* eslint-disable */
/**
 * Generated `ComponentApi` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type { FunctionReference } from "convex/server";

/**
 * A utility for referencing a Convex component's exposed API.
 *
 * Useful when expecting a parameter like `components.myComponent`.
 * Usage:
 * ```ts
 * async function myFunction(ctx: QueryCtx, component: ComponentApi) {
 *   return ctx.runQuery(component.someFile.someQuery, { ...args });
 * }
 * ```
 */
export type ComponentApi<Name extends string | undefined = string | undefined> =
  {
    comments: {
      add: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          body: string;
          taskId: string;
        },
        string,
        Name
      >;
      edit: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          body: string;
          commentId: string;
        },
        null,
        Name
      >;
      remove: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          commentId: string;
        },
        null,
        Name
      >;
    };
    staff: {
      add: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          email: string;
          role: "owner" | "member";
        },
        string,
        Name
      >;
      join: FunctionReference<
        "mutation",
        "internal",
        {
          user: {
            email: string;
            emailVerified: boolean;
            id: string;
            image?: string | null;
            name: string;
          };
        },
        null,
        Name
      >;
      list: FunctionReference<
        "query",
        "internal",
        { userId: string },
        Array<{
          email: string;
          id: string;
          image: string | null;
          name: string | null;
          role: "owner" | "member";
          status: "invited" | "active";
        }>,
        Name
      >;
      me: FunctionReference<
        "query",
        "internal",
        {
          user: {
            email: string;
            emailVerified: boolean;
            id: string;
            image?: string | null;
            name: string;
          };
        },
        | { email: string; emailVerified: boolean; status: "not_staff" }
        | { email: string; role: "owner" | "member"; status: "invited" }
        | {
            staff: {
              email: string;
              id: string;
              image: string | null;
              name: string | null;
              role: "owner" | "member";
              status: "invited" | "active";
            };
            status: "active";
          },
        Name
      >;
      remove: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          staffId: string;
        },
        null,
        Name
      >;
      setRole: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          role: "owner" | "member";
          staffId: string;
        },
        null,
        Name
      >;
    };
    tasks: {
      archive: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          taskId: string;
        },
        null,
        Name
      >;
      archived: FunctionReference<
        "query",
        "internal",
        {
          paginationOpts: {
            cursor: string | null;
            endCursor?: string | null;
            id?: number;
            maximumBytesRead?: number;
            maximumRowsRead?: number;
            numItems: number;
          };
          userId: string;
        },
        {
          continueCursor: string;
          isDone: boolean;
          page: Array<{
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
      board: FunctionReference<
        "query",
        "internal",
        { userId: string },
        Array<{
          hasMore: boolean;
          status: "open" | "in_progress" | "needs_you" | "done";
          tasks: Array<{
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          }>;
        }>,
        Name
      >;
      column: FunctionReference<
        "query",
        "internal",
        {
          paginationOpts: {
            cursor: string | null;
            endCursor?: string | null;
            id?: number;
            maximumBytesRead?: number;
            maximumRowsRead?: number;
            numItems: number;
          };
          status: "open" | "in_progress" | "needs_you" | "done";
          userId: string;
        },
        {
          continueCursor: string;
          isDone: boolean;
          page: Array<{
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
      create: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          assigneeId?: string | null;
          description?: string;
          labels?: Array<string>;
          status?: "open" | "in_progress" | "needs_you" | "done";
          title: string;
        },
        { id: string; number: number },
        Name
      >;
      get: FunctionReference<
        "query",
        "internal",
        { number: number; userId: string },
        {
          archivedAt: number | null;
          assignee: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          } | null;
          createdAt: number;
          createdBy: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          description: string;
          id: string;
          labels: Array<string>;
          number: number;
          status: "open" | "in_progress" | "needs_you" | "done";
          title: string;
        } | null,
        Name
      >;
      move: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          afterTaskId?: string | null;
          status: "open" | "in_progress" | "needs_you" | "done";
          taskId: string;
        },
        null,
        Name
      >;
      restore: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          taskId: string;
        },
        null,
        Name
      >;
      search: FunctionReference<
        "query",
        "internal",
        { text: string; userId: string },
        Array<{
          archivedAt: number | null;
          assignee: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          } | null;
          createdAt: number;
          id: string;
          labels: Array<string>;
          number: number;
          status: "open" | "in_progress" | "needs_you" | "done";
          title: string;
        }>,
        Name
      >;
      update: FunctionReference<
        "mutation",
        "internal",
        {
          actor: {
            user?: {
              email: string;
              emailVerified: boolean;
              id: string;
              image?: string | null;
              name: string;
            };
            userId: string;
            via: "app" | "mcp";
          };
          addLabels?: Array<string>;
          assigneeId?: string | null;
          description?: string;
          removeLabels?: Array<string>;
          taskId: string;
          title?: string;
        },
        null,
        Name
      >;
    };
    timeline: {
      list: FunctionReference<
        "query",
        "internal",
        {
          paginationOpts: {
            cursor: string | null;
            endCursor?: string | null;
            id?: number;
            maximumBytesRead?: number;
            maximumRowsRead?: number;
            numItems: number;
          };
          taskId: string;
          userId: string;
        },
        {
          continueCursor: string;
          isDone: boolean;
          page: Array<{
            at: number;
            by: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
            change:
              | { type: "created" }
              | {
                  comment: {
                    body: string;
                    editedAt: number | null;
                    id: string;
                    mine: boolean;
                  } | null;
                  type: "commented";
                }
              | {
                  from: "open" | "in_progress" | "needs_you" | "done";
                  to: "open" | "in_progress" | "needs_you" | "done";
                  type: "moved";
                }
              | { from: string; to: string; type: "renamed" }
              | { type: "described" }
              | {
                  added: Array<string>;
                  removed: Array<string>;
                  type: "labeled";
                }
              | {
                  from: {
                    id: string;
                    image: string | null;
                    name: string;
                    removed: boolean;
                  } | null;
                  to: {
                    id: string;
                    image: string | null;
                    name: string;
                    removed: boolean;
                  } | null;
                  type: "assigned";
                }
              | { type: "archived" }
              | { type: "restored" };
            id: string;
            via: "app" | "mcp";
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
    };
  };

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
    approvals: {
      approve: FunctionReference<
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
          approvalId: string;
          versionId: string;
        },
        null,
        Name
      >;
      request: FunctionReference<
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
          nextStep?: string;
          taskId: string;
          versionId: string;
        },
        string,
        Name
      >;
      withdraw: FunctionReference<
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
          approvalId: string;
        },
        null,
        Name
      >;
    };
    calendar: {
      get: FunctionReference<
        "query",
        "internal",
        { from: number; now: number; to: number; userId: string },
        {
          hasMore: boolean;
          occurrences: Array<{
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            labels: Array<string>;
            scheduleId: string;
            startAt: number;
            title: string;
          }>;
          tasks: Array<{
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          }>;
        },
        Name
      >;
    };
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
          uploadIds?: Array<string>;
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
    files: {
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
          taskId?: string | null;
          uploadId: string;
        },
        string,
        Name
      >;
      addVersion: FunctionReference<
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
          fileId: string;
          uploadId: string;
        },
        string,
        Name
      >;
      get: FunctionReference<
        "query",
        "internal",
        { fileId: string; userId: string },
        {
          approvedVersion: number | null;
          canDelete: boolean;
          commentId: string | null;
          createdAt: number;
          createdBy: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          id: string;
          name: string;
          task: { id: string; number: number; title: string } | null;
          version: {
            approval: {
              approvedAt: number | null;
              approvedBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              } | null;
              id: string;
              nextStep: string | null;
              requestedAt: number;
              requestedBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              };
              via: "app" | "mcp";
            } | null;
            createdAt: number;
            createdBy: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
            fileName: string;
            id: string;
            number: number;
            size: number;
            type: "html" | "markdown" | "text" | "image" | "other";
            via: "app" | "mcp";
          };
        } | null,
        Name
      >;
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
          taskId?: string | null;
          text?: string;
          type?: "html" | "markdown" | "text" | "image" | "other";
          userId: string;
        },
        {
          continueCursor: string;
          isDone: boolean;
          page: Array<{
            approvedVersion: number | null;
            canDelete: boolean;
            commentId: string | null;
            createdAt: number;
            createdBy: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
            id: string;
            name: string;
            task: { id: string; number: number; title: string } | null;
            version: {
              approval: {
                approvedAt: number | null;
                approvedBy: {
                  id: string;
                  image: string | null;
                  name: string;
                  removed: boolean;
                } | null;
                id: string;
                nextStep: string | null;
                requestedAt: number;
                requestedBy: {
                  id: string;
                  image: string | null;
                  name: string;
                  removed: boolean;
                };
                via: "app" | "mcp";
              } | null;
              createdAt: number;
              createdBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              };
              fileName: string;
              id: string;
              number: number;
              size: number;
              type: "html" | "markdown" | "text" | "image" | "other";
              via: "app" | "mcp";
            };
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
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
          fileId: string;
          taskId: string | null;
        },
        null,
        Name
      >;
      read: FunctionReference<
        "action",
        "internal",
        { userId: string; versionId: string },
        {
          content: ArrayBuffer;
          contentType: string;
          fileName: string;
          type: "html" | "markdown" | "text" | "image" | "other";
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
          fileId: string;
        },
        null,
        Name
      >;
      rename: FunctionReference<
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
          fileId: string;
          name: string;
        },
        null,
        Name
      >;
      versions: FunctionReference<
        "query",
        "internal",
        {
          fileId: string;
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
            approval: {
              approvedAt: number | null;
              approvedBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              } | null;
              id: string;
              nextStep: string | null;
              requestedAt: number;
              requestedBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              };
              via: "app" | "mcp";
            } | null;
            createdAt: number;
            createdBy: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
            fileName: string;
            id: string;
            number: number;
            size: number;
            type: "html" | "markdown" | "text" | "image" | "other";
            via: "app" | "mcp";
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
    };
    schedules: {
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
          rule:
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "day" | "month" | "year";
              }
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              };
          taskId?: string;
          title: string;
        },
        string,
        Name
      >;
      end: FunctionReference<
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
          scheduleId: string;
        },
        null,
        Name
      >;
      ended: FunctionReference<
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
            id: string;
            labels: Array<string>;
            rule:
              | {
                  endDate: string | null;
                  interval: number;
                  startDate: string;
                  time: string;
                  unit: "day" | "month" | "year";
                }
              | {
                  endDate: string | null;
                  interval: number;
                  startDate: string;
                  time: string;
                  unit: "week";
                  weekdays: Array<
                    "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                  >;
                };
            status: "active" | "paused" | "ended";
            task: {
              archivedAt: number | null;
              assignee: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              } | null;
              awaitsApproval: boolean;
              createdAt: number;
              id: string;
              labels: Array<string>;
              number: number;
              scheduleId: string | null;
              startAt: number;
              status: "open" | "in_progress" | "needs_you" | "done";
              title: string;
            } | null;
            title: string;
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
      get: FunctionReference<
        "query",
        "internal",
        { scheduleId: string; userId: string },
        {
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
          isTaskUntouched: boolean;
          labels: Array<string>;
          rule:
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "day" | "month" | "year";
              }
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              };
          status: "active" | "paused" | "ended";
          takenDates: Array<string>;
          task: {
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          } | null;
          taskDate: string | null;
          title: string;
        } | null,
        Name
      >;
      list: FunctionReference<
        "query",
        "internal",
        { userId: string },
        Array<{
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
          id: string;
          labels: Array<string>;
          rule:
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "day" | "month" | "year";
              }
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              };
          status: "active" | "paused" | "ended";
          task: {
            archivedAt: number | null;
            assignee: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          } | null;
          title: string;
        }>,
        Name
      >;
      pause: FunctionReference<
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
          scheduleId: string;
        },
        null,
        Name
      >;
      resume: FunctionReference<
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
          scheduleId: string;
        },
        null,
        Name
      >;
      tasks: FunctionReference<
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
          scheduleId: string;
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
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
            status: "open" | "in_progress" | "needs_you" | "done";
            title: string;
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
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
          assigneeId?: string | null;
          description?: string;
          labels?: Array<string>;
          rule?:
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "day" | "month" | "year";
              }
            | {
                endDate: string | null;
                interval: number;
                startDate: string;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              };
          scheduleId: string;
          title?: string;
        },
        null,
        Name
      >;
    };
    settings: {
      get: FunctionReference<
        "query",
        "internal",
        { userId: string },
        { isTimeZoneSet: boolean; timeZone: string },
        Name
      >;
      setTimeZone: FunctionReference<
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
          timeZone: string;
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
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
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
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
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
            awaitsApproval: boolean;
            createdAt: number;
            id: string;
            labels: Array<string>;
            number: number;
            scheduleId: string | null;
            startAt: number;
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
          startAt?: number;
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
          awaitingApproval: {
            approvedVersion: number | null;
            canDelete: boolean;
            commentId: string | null;
            createdAt: number;
            createdBy: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
            id: string;
            name: string;
            task: { id: string; number: number; title: string } | null;
            version: {
              approval: {
                approvedAt: number | null;
                approvedBy: {
                  id: string;
                  image: string | null;
                  name: string;
                  removed: boolean;
                } | null;
                id: string;
                nextStep: string | null;
                requestedAt: number;
                requestedBy: {
                  id: string;
                  image: string | null;
                  name: string;
                  removed: boolean;
                };
                via: "app" | "mcp";
              } | null;
              createdAt: number;
              createdBy: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              };
              fileName: string;
              id: string;
              number: number;
              size: number;
              type: "html" | "markdown" | "text" | "image" | "other";
              via: "app" | "mcp";
            };
          } | null;
          awaitsApproval: boolean;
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
          scheduleId: string | null;
          startAt: number;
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
          awaitsApproval: boolean;
          createdAt: number;
          id: string;
          labels: Array<string>;
          number: number;
          scheduleId: string | null;
          startAt: number;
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
          startAt?: number;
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
                    files: Array<{
                      approvedVersion: number | null;
                      canDelete: boolean;
                      commentId: string | null;
                      createdAt: number;
                      createdBy: {
                        id: string;
                        image: string | null;
                        name: string;
                        removed: boolean;
                      };
                      id: string;
                      name: string;
                      task: {
                        id: string;
                        number: number;
                        title: string;
                      } | null;
                      version: {
                        approval: {
                          approvedAt: number | null;
                          approvedBy: {
                            id: string;
                            image: string | null;
                            name: string;
                            removed: boolean;
                          } | null;
                          id: string;
                          nextStep: string | null;
                          requestedAt: number;
                          requestedBy: {
                            id: string;
                            image: string | null;
                            name: string;
                            removed: boolean;
                          };
                          via: "app" | "mcp";
                        } | null;
                        createdAt: number;
                        createdBy: {
                          id: string;
                          image: string | null;
                          name: string;
                          removed: boolean;
                        };
                        fileName: string;
                        id: string;
                        number: number;
                        size: number;
                        type: "html" | "markdown" | "text" | "image" | "other";
                        via: "app" | "mcp";
                      };
                    }>;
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
              | { from: number; to: number; type: "rescheduled" }
              | { type: "archived" }
              | { type: "restored" }
              | {
                  file: { id: string | null; name: string };
                  type: "file_added";
                }
              | {
                  file: { id: string | null; name: string };
                  type: "file_removed";
                }
              | {
                  file: { id: string | null; name: string };
                  type: "file_deleted";
                }
              | {
                  file: { id: string | null; name: string };
                  from: string;
                  type: "file_renamed";
                }
              | {
                  file: { id: string | null; name: string };
                  type: "version_added";
                  version: number;
                }
              | {
                  file: { id: string | null; name: string };
                  nextStep: string | null;
                  type: "approval_requested";
                  version: number;
                }
              | {
                  file: { id: string | null; name: string };
                  reason: "withdrawn" | "new_version" | "moved";
                  type: "approval_ended";
                  version: number;
                }
              | {
                  file: { id: string | null; name: string };
                  type: "approved";
                  version: number;
                };
            fromSchedule: boolean;
            id: string;
            via: "app" | "mcp";
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
    };
    uploads: {
      finish: FunctionReference<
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
          fileName: string;
          storageId: string;
          uploadId: string;
        },
        {
          size: number;
          type: "html" | "markdown" | "text" | "image" | "other";
        },
        Name
      >;
      start: FunctionReference<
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
        },
        { contentType: string; uploadId: string; url: string },
        Name
      >;
    };
  };

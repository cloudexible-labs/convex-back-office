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
    agents: {
      markRead: FunctionReference<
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
          upTo: number;
        },
        null,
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
          taskId: string;
        },
        null,
        Name
      >;
      todo: FunctionReference<
        "query",
        "internal",
        { now: number; userId: string },
        {
          hasMore: { inProgress: boolean; tasks: boolean; waiting: boolean };
          inProgress: Array<{
            news: {
              at: number;
              by: {
                id: string;
                image: string | null;
                name: string;
                removed: boolean;
              };
              change: string;
              commentId: string | null;
            } | null;
            startedAt: number;
            startedBy: {
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            };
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
            };
            via: "app" | "mcp";
          }>;
          tasks: Array<{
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
            };
            why:
              | { type: "ready" }
              | {
                  news: {
                    at: number;
                    by: {
                      id: string;
                      image: string | null;
                      name: string;
                      removed: boolean;
                    };
                    change: string;
                    commentId: string | null;
                  } | null;
                  nextStep: string;
                  type: "approved";
                }
              | {
                  news: {
                    at: number;
                    by: {
                      id: string;
                      image: string | null;
                      name: string;
                      removed: boolean;
                    };
                    change: string;
                    commentId: string | null;
                  };
                  type: "news";
                };
          }>;
          waiting: Array<{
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
      unread: FunctionReference<
        "query",
        "internal",
        { taskId: string; userId: string },
        {
          at: number;
          by: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          change: string;
          commentId: string | null;
        } | null,
        Name
      >;
    };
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
      get: FunctionReference<
        "query",
        "internal",
        { commentId: string; userId: string },
        {
          body: string;
          by: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          taskId: string;
        } | null,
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
    connections: {
      list: FunctionReference<
        "query",
        "internal",
        { everyone?: boolean; userId: string },
        Array<{
          createdAt: number;
          endsAt: number | null;
          id: string;
          kind: "sign_in" | "key";
          lastUsedAt: number | null;
          name: string;
          person: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
        }>,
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
          connectionId: string;
          staffId?: string;
        },
        null,
        Name
      >;
      request: FunctionReference<
        "query",
        "internal",
        { requestId: string; userId: string },
        {
          clientName: string | null;
          redirectUri: string | null;
          status: "pending" | "approved" | "denied";
          userCode: string | null;
        } | null,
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
          templateId?: string;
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
          template: { id: string; title: string } | null;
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
            template: { id: string; title: string } | null;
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
          taskId?: string | null;
          templateId?: string;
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
      version: FunctionReference<
        "query",
        "internal",
        { fileId: string; number: number; userId: string },
        {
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
        } | null,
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
    mcp: {
      clients: {
        get: FunctionReference<
          "query",
          "internal",
          { clientId: string },
          null | {
            clientId: string;
            clientName?: string;
            clientUri?: string;
            logoUri?: string;
            redirectUris: Array<string>;
          },
          Name
        >;
        register: FunctionReference<
          "mutation",
          "internal",
          {
            clientId: string;
            clientName?: string;
            clientUri?: string;
            logoUri?: string;
            redirectUris: Array<string>;
          },
          { ok: true } | { ok: false; retryAfterMs: number },
          Name
        >;
        upsertMetadataDocument: FunctionReference<
          "mutation",
          "internal",
          {
            clientId: string;
            clientName?: string;
            clientUri?: string;
            logoUri?: string;
            redirectUris: Array<string>;
          },
          null,
          Name
        >;
      };
      grants: {
        createApiKey: FunctionReference<
          "mutation",
          "internal",
          {
            hash: string;
            name: string;
            resource: string;
            scopes: Array<string>;
            userId: string;
          },
          string,
          Name
        >;
        list: FunctionReference<
          "query",
          "internal",
          { userId: string },
          Array<{
            _creationTime: number;
            _id: string;
            clientId?: string;
            kind: "oauth" | "apiKey";
            lastUsedAt?: number;
            name: string;
            resource: string;
            scopes: Array<string>;
            userId: string;
          }>,
          Name
        >;
        revoke: FunctionReference<
          "mutation",
          "internal",
          { grantId: string; userId: string },
          boolean,
          Name
        >;
      };
      oauth: {
        createAuthRequest: FunctionReference<
          "mutation",
          "internal",
          {
            clientId: string;
            codeChallenge: string;
            redirectUri: string;
            requestId: string;
            resource: string;
            scopes: Array<string>;
            state?: string;
            ttlMs: number;
          },
          { ok: true } | { ok: false; retryAfterMs: number },
          Name
        >;
        createDeviceRequest: FunctionReference<
          "mutation",
          "internal",
          {
            clientId: string;
            clientName?: string;
            deviceCodeHash: string;
            intervalMs: number;
            requestId: string;
            resource: string;
            scopes: Array<string>;
            ttlMs: number;
            userCode: string;
          },
          { ok: true } | { ok: false; retryAfterMs: number },
          Name
        >;
        decideAuthRequest: FunctionReference<
          "mutation",
          "internal",
          {
            approved: boolean;
            codeHash?: string;
            codeTtlMs: number;
            confirmedUserCode?: string;
            requestId: string;
            userId: string;
          },
          | null
          | { kind: "redirect"; redirectUri: string; state?: string }
          | { confirmed: boolean; kind: "device" },
          Name
        >;
        exchangeCode: FunctionReference<
          "mutation",
          "internal",
          {
            accessHash: string;
            accessTtlMs: number;
            clientId: string;
            codeHash: string;
            redirectUri: string;
            refreshHash: string;
            refreshTtlMs: number;
            resource?: string;
            verifierChallenge: string;
          },
          { ok: true; scopes: Array<string> } | { error: string; ok: false },
          Name
        >;
        findByUserCode: FunctionReference<
          "mutation",
          "internal",
          { limitKey: string; userCode: string },
          | { ok: true; requestId: string | null }
          | { ok: false; retryAfterMs: number },
          Name
        >;
        getAuthRequest: FunctionReference<
          "query",
          "internal",
          { requestId: string },
          {
            clientId: string;
            clientName?: string;
            clientUri?: string;
            kind: "redirect" | "device";
            logoUri?: string;
            redirectUri?: string;
            scopes: Array<string>;
            status: "pending" | "approved" | "denied";
            userCode?: string;
          } | null,
          Name
        >;
        pollDevice: FunctionReference<
          "mutation",
          "internal",
          {
            accessHash: string;
            accessTtlMs: number;
            clientId: string;
            deviceCodeHash: string;
          },
          { ok: true; scopes: Array<string> } | { error: string; ok: false },
          Name
        >;
        refresh: FunctionReference<
          "mutation",
          "internal",
          {
            accessHash: string;
            accessTtlMs: number;
            clientId: string;
            newRefreshHash: string;
            refreshHash: string;
            refreshTtlMs: number;
            resource?: string;
          },
          { ok: true; scopes: Array<string> } | { error: string; ok: false },
          Name
        >;
        revokeToken: FunctionReference<
          "mutation",
          "internal",
          { clientId?: string; hash: string },
          null,
          Name
        >;
      };
      tokens: {
        touch: FunctionReference<
          "mutation",
          "internal",
          { grantId: string },
          null,
          Name
        >;
        verify: FunctionReference<
          "query",
          "internal",
          { hash: string; now: number },
          null | {
            clientId?: string;
            grantId: string;
            kind: "access" | "apiKey";
            resource: string;
            scopes: Array<string>;
            stale: boolean;
            userId: string;
          },
          Name
        >;
      };
    };
    publicTemplates: {
      copy: FunctionReference<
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
          id: string;
          repository: string | null;
          sha256: string;
        },
        string,
        Name
      >;
      get: FunctionReference<
        "query",
        "internal",
        { id: string; repository: string | null; userId: string },
        {
          description: string;
          files: Array<{
            content: string;
            name: string;
            size: number;
            type: "html" | "markdown" | "text" | "image" | "other";
          }>;
          id: string;
          labels: Array<string>;
          needs: Array<string>;
          schedule:
            | { interval: number; time: string; unit: "day" }
            | {
                interval: number;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              }
            | { day: number; interval: number; time: string; unit: "month" }
            | {
                day: number;
                interval: number;
                month: number;
                time: string;
                unit: "year";
              }
            | null;
          sha256: string;
          summary: string;
          title: string;
          url: string;
        } | null,
        Name
      >;
      list: FunctionReference<
        "query",
        "internal",
        { repository: string | null; userId: string },
        {
          leftOut: number;
          loadedAt: number | null;
          problem: string | null;
          repository: string | null;
          templates: Array<{
            files: Array<{
              name: string;
              size: number;
              type: "html" | "markdown" | "text" | "image" | "other";
            }>;
            id: string;
            labels: Array<string>;
            needs: Array<string>;
            schedule:
              | { interval: number; time: string; unit: "day" }
              | {
                  interval: number;
                  time: string;
                  unit: "week";
                  weekdays: Array<
                    "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                  >;
                }
              | { day: number; interval: number; time: string; unit: "month" }
              | {
                  day: number;
                  interval: number;
                  month: number;
                  time: string;
                  unit: "year";
                }
              | null;
            sha256: string;
            summary: string;
            title: string;
            url: string;
          }>;
          triedAt: number | null;
        },
        Name
      >;
      refresh: FunctionReference<
        "action",
        "internal",
        { repository: string | null; userId: string },
        null,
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
          templateId?: string;
          title?: string;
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
            template: { id: string; title: string } | null;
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
          startingFiles: Array<{
            fileId: string;
            name: string;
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
          template: { id: string; title: string } | null;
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
          template: { id: string; title: string } | null;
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
          templateId?: null;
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
      changes: FunctionReference<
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
            at: number;
            by: {
              email: string | null;
              id: string;
              image: string | null;
              name: string;
              removed: boolean;
            } | null;
            email: string | null;
            id: string;
            name: string | null;
            role: "owner" | "member";
            type:
              "invited" | "joined" | "role_changed" | "removed" | "withdrawn";
          }>;
          pageStatus?: "SplitRecommended" | "SplitRequired" | null;
          splitCursor?: string | null;
        },
        Name
      >;
      endAccess: FunctionReference<
        "mutation",
        "internal",
        { email?: string; forgetName?: boolean; userId: string },
        { emailStillListed: boolean; found: boolean },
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
      self: FunctionReference<
        "query",
        "internal",
        { userId: string },
        {
          email: string;
          id: string;
          image: string | null;
          name: string | null;
          role: "owner" | "member";
          status: "invited" | "active";
        },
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
          templateId?: string;
          title?: string;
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
            template: { id: string; title: string } | null;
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
          changedAt: number;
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
          startingFiles: Array<{
            fileId: string;
            name: string;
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
          status: "open" | "in_progress" | "needs_you" | "done";
          template: { id: string | null; title: string } | null;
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
    templates: {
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
          description?: string;
          labels?: Array<string>;
          needs?: Array<string>;
          schedule?:
            | { interval: number; time: string; unit: "day" }
            | {
                interval: number;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              }
            | { day: number; interval: number; time: string; unit: "month" }
            | {
                day: number;
                interval: number;
                month: number;
                time: string;
                unit: "year";
              }
            | null;
          summary?: string;
          taskId?: string;
          title?: string;
          uploadIds?: Array<string>;
          versionIds?: Array<string>;
        },
        string,
        Name
      >;
      get: FunctionReference<
        "query",
        "internal",
        { templateId: string; userId: string },
        {
          createdAt: number;
          createdBy: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          description: string;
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
            task: { id: string; number: number; title: string } | null;
            template: { id: string; title: string } | null;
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
          labels: Array<string>;
          needs: Array<string>;
          schedule:
            | { interval: number; time: string; unit: "day" }
            | {
                interval: number;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              }
            | { day: number; interval: number; time: string; unit: "month" }
            | {
                day: number;
                interval: number;
                month: number;
                time: string;
                unit: "year";
              }
            | null;
          schedules: Array<{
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
            template: { id: string; title: string } | null;
            title: string;
          }>;
          source: { repository: string; url: string } | null;
          summary: string;
          title: string;
        } | null,
        Name
      >;
      list: FunctionReference<
        "query",
        "internal",
        { userId: string },
        Array<{
          createdAt: number;
          createdBy: {
            id: string;
            image: string | null;
            name: string;
            removed: boolean;
          };
          id: string;
          labels: Array<string>;
          needs: Array<string>;
          schedule:
            | { interval: number; time: string; unit: "day" }
            | {
                interval: number;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              }
            | { day: number; interval: number; time: string; unit: "month" }
            | {
                day: number;
                interval: number;
                month: number;
                time: string;
                unit: "year";
              }
            | null;
          source: { repository: string; url: string } | null;
          summary: string;
          title: string;
        }>,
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
          templateId: string;
        },
        null,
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
          description?: string;
          labels?: Array<string>;
          needs?: Array<string>;
          schedule?:
            | { interval: number; time: string; unit: "day" }
            | {
                interval: number;
                time: string;
                unit: "week";
                weekdays: Array<
                  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"
                >;
              }
            | { day: number; interval: number; time: string; unit: "month" }
            | {
                day: number;
                interval: number;
                month: number;
                time: string;
                unit: "year";
              }
            | null;
          summary?: string;
          templateId: string;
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
              | {
                  template?: { id: string | null; title: string };
                  type: "created";
                }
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
                      template: { id: string; title: string } | null;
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
              | { type: "starting_files_changed" }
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
              | { type: "repeated" }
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
      fromText: FunctionReference<
        "action",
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
          text: string;
        },
        string,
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

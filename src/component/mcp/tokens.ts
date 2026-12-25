// The functions in this folder pass everything on to `@convex-dev/mcp`, because
// an app can't call the components inside of this one. Together they have the
// shape its `McpServer` takes, which TypeScript checks in src/client/mcp.ts.
// What Back Office adds is that only active staff can have a connection.
import { v } from "convex/values";
import { components } from "../_generated/api.js";
import { mutation, query } from "../_generated/server.js";

const { tokens } = components.mcp;

export const verify = query({
  args: { hash: v.string(), now: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      userId: v.string(),
      grantId: v.string(),
      kind: v.union(v.literal("access"), v.literal("apiKey")),
      scopes: v.array(v.string()),
      resource: v.string(),
      clientId: v.optional(v.string()),
      stale: v.boolean(),
    }),
  ),
  handler: (ctx, args) => ctx.runQuery(tokens.verify, args),
});

export const touch = mutation({
  args: { grantId: v.string() },
  returns: v.null(),
  handler: (ctx, args) => ctx.runMutation(tokens.touch, args),
});

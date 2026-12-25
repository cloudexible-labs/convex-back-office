import { v } from "convex/values";
import { components } from "../_generated/api.js";
import { mutation, query } from "../_generated/server.js";
import { checkRoomForConnection } from "../helpers/connections.js";
import { requireStaff } from "../helpers/staff.js";

const { grants } = components.mcp;

export const list = query({
  args: { userId: v.string() },
  returns: v.array(
    v.object({
      _id: v.string(),
      _creationTime: v.number(),
      userId: v.string(),
      kind: v.union(v.literal("oauth"), v.literal("apiKey")),
      clientId: v.optional(v.string()),
      name: v.string(),
      scopes: v.array(v.string()),
      resource: v.string(),
      lastUsedAt: v.optional(v.number()),
    }),
  ),
  handler: (ctx, args) => ctx.runQuery(grants.list, args),
});

export const revoke = mutation({
  args: { userId: v.string(), grantId: v.string() },
  returns: v.boolean(),
  handler: (ctx, args) => ctx.runMutation(grants.revoke, args),
});

export const createApiKey = mutation({
  args: {
    userId: v.string(),
    name: v.string(),
    scopes: v.array(v.string()),
    resource: v.string(),
    hash: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    await checkRoomForConnection(ctx, args.userId);
    return await ctx.runMutation(grants.createApiKey, args);
  },
});

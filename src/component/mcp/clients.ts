import { v } from "convex/values";
import { components } from "../_generated/api.js";
import { mutation, query } from "../_generated/server.js";
import { vLimited } from "../helpers/mcp.js";

const { clients } = components.mcp;
const client = {
  clientId: v.string(),
  redirectUris: v.array(v.string()),
  clientName: v.optional(v.string()),
  clientUri: v.optional(v.string()),
  logoUri: v.optional(v.string()),
};

export const get = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), v.object(client)),
  handler: (ctx, args) => ctx.runQuery(clients.get, args),
});

export const register = mutation({
  args: client,
  returns: vLimited,
  handler: (ctx, args) => ctx.runMutation(clients.register, args),
});

export const upsertMetadataDocument = mutation({
  args: client,
  returns: v.null(),
  handler: (ctx, args) => ctx.runMutation(clients.upsertMetadataDocument, args),
});

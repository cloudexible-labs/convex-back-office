import { v } from "convex/values";
import { components } from "../_generated/api.js";
import { mutation, query } from "../_generated/server.js";
import {
  checkRoomForConnection,
  hidesWebsite,
  keepIfAllowed,
  wasJustRemoved,
} from "../helpers/connections.js";
import { fail } from "../helpers/errors.js";
import { vLimited, vTokens } from "../helpers/mcp.js";
import { requireStaff } from "../helpers/staff.js";

const { oauth } = components.mcp;
const ttls = { accessTtlMs: v.number(), refreshTtlMs: v.number() };

export const createAuthRequest = mutation({
  args: {
    requestId: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    codeChallenge: v.string(),
    state: v.optional(v.string()),
    scopes: v.array(v.string()),
    resource: v.string(),
    ttlMs: v.number(),
  },
  returns: vLimited,
  handler: async (ctx, args) => {
    if (hidesWebsite(args.redirectUri)) {
      fail("invalid", "An AI app can't send people to a website this way.");
    }
    return await ctx.runMutation(oauth.createAuthRequest, args);
  },
});

export const createDeviceRequest = mutation({
  args: {
    requestId: v.string(),
    clientId: v.string(),
    clientName: v.optional(v.string()),
    deviceCodeHash: v.string(),
    userCode: v.string(),
    scopes: v.array(v.string()),
    resource: v.string(),
    ttlMs: v.number(),
    intervalMs: v.number(),
  },
  returns: vLimited,
  handler: (ctx, args) => ctx.runMutation(oauth.createDeviceRequest, args),
});

export const findByUserCode = mutation({
  args: { userCode: v.string(), limitKey: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), requestId: v.nullable(v.string()) }),
    v.object({ ok: v.literal(false), retryAfterMs: v.number() }),
  ),
  handler: async (ctx, args) => {
    // The limit is for each person, so this is their user id.
    await requireStaff(ctx, args.limitKey);
    const found = await ctx.runMutation(oauth.findByUserCode, args);
    if (!found.ok) {
      const minutes = Math.ceil(found.retryAfterMs / 60_000);
      fail(
        "conflict",
        `That was too many tries. Try again in ${minutes === 1 ? "a minute" : `${minutes} minutes`}.`,
      );
    }
    return found;
  },
});

export const getAuthRequest = query({
  args: { requestId: v.string() },
  returns: v.nullable(
    v.object({
      kind: v.union(v.literal("redirect"), v.literal("device")),
      clientId: v.string(),
      clientName: v.optional(v.string()),
      clientUri: v.optional(v.string()),
      logoUri: v.optional(v.string()),
      redirectUri: v.optional(v.string()),
      userCode: v.optional(v.string()),
      scopes: v.array(v.string()),
      status: v.union(
        v.literal("pending"),
        v.literal("approved"),
        v.literal("denied"),
      ),
    }),
  ),
  handler: (ctx, args) => ctx.runQuery(oauth.getAuthRequest, args),
});

export const decideAuthRequest = mutation({
  args: {
    requestId: v.string(),
    userId: v.string(),
    approved: v.boolean(),
    codeHash: v.optional(v.string()),
    codeTtlMs: v.number(),
    confirmedUserCode: v.optional(v.string()),
  },
  returns: v.union(
    v.null(),
    v.object({
      kind: v.literal("redirect"),
      redirectUri: v.string(),
      state: v.optional(v.string()),
    }),
    v.object({ kind: v.literal("device"), confirmed: v.boolean() }),
  ),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx, args.userId);
    if (args.approved) {
      if (wasJustRemoved(staff)) {
        fail(
          "conflict",
          "You were off the staff list a moment ago. Connect again in ten minutes.",
        );
      }
      await checkRoomForConnection(ctx, args.userId);
    }
    const decided = await ctx.runMutation(oauth.decideAuthRequest, args);
    if (!decided) {
      fail(
        "conflict",
        "This request was answered already, or is too old. Connect again from your AI app.",
      );
    }
    if (decided.kind === "device" && !decided.confirmed) {
      fail("invalid", "First check that your AI app shows the same code.");
    }
    return decided;
  },
});

export const pollDevice = mutation({
  args: {
    deviceCodeHash: v.string(),
    clientId: v.string(),
    accessHash: v.string(),
    accessTtlMs: v.number(),
  },
  returns: vTokens,
  handler: async (ctx, args) => {
    const result = await ctx.runMutation(oauth.pollDevice, args);
    if (!result.ok) return result;
    if (await keepIfAllowed(ctx, args.accessHash)) return result;
    return { ok: false as const, error: "invalid_grant" };
  },
});

export const exchangeCode = mutation({
  args: {
    codeHash: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    verifierChallenge: v.string(),
    resource: v.optional(v.string()),
    accessHash: v.string(),
    refreshHash: v.string(),
    ...ttls,
  },
  returns: vTokens,
  handler: async (ctx, args) => {
    const result = await ctx.runMutation(oauth.exchangeCode, args);
    if (!result.ok) return result;
    if (await keepIfAllowed(ctx, args.accessHash)) return result;
    return { ok: false as const, error: "invalid_grant" };
  },
});

export const refresh = mutation({
  args: {
    refreshHash: v.string(),
    clientId: v.string(),
    resource: v.optional(v.string()),
    accessHash: v.string(),
    newRefreshHash: v.string(),
    ...ttls,
  },
  returns: vTokens,
  handler: (ctx, args) => ctx.runMutation(oauth.refresh, args),
});

export const revokeToken = mutation({
  args: { hash: v.string(), clientId: v.optional(v.string()) },
  returns: v.null(),
  handler: (ctx, args) => ctx.runMutation(oauth.revokeToken, args),
});

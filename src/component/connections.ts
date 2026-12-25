import { v } from "convex/values";
import { LIMITS, vActor, vConnection, vConnectionRequest } from "../shared.js";
import { components } from "./_generated/api.js";
import { internalMutation, mutation, query } from "./_generated/server.js";
import { connectionsOf, endConnections, endOf } from "./helpers/connections.js";
import {
  checkOwner,
  currentStaff,
  requireActor,
  requirePerson,
  requireStaff,
  toPerson,
} from "./helpers/staff.js";

// Which AI apps people have connected. `@convex-dev/mcp` keeps them, and does
// everything about signing in. See mcp/.

/** The reader's own, newest first. Owners can ask for those of everyone. */
export const list = query({
  args: { userId: v.string(), everyone: v.optional(v.boolean()) },
  returns: v.array(vConnection),
  handler: async (ctx, args) => {
    const reader = await requireStaff(ctx, args.userId);
    if (args.everyone) checkOwner(reader);
    const people = args.everyone
      ? await ctx.db
          .query("staff")
          .withIndex("by_status", (q) => q.eq("status", "active"))
          .take(LIMITS.staff)
      : [reader];
    const connections = await Promise.all(
      people.map(async (staff) => {
        if (!staff.userId) return [];
        const theirs = await connectionsOf(ctx, staff.userId);
        return theirs.map((connection) => ({
          id: connection._id,
          kind:
            connection.kind === "apiKey"
              ? ("key" as const)
              : ("sign_in" as const),
          name: connection.name,
          person: toPerson(staff),
          createdAt: connection._creationTime,
          lastUsedAt: connection.lastUsedAt ?? null,
          endsAt: endOf(connection),
        }));
      }),
    );
    return connections.flat().sort((a, b) => b.createdAt - a.createdAt);
  },
});

/** Ends a connection at once. Only owners can do that to someone else's. */
export const remove = mutation({
  args: {
    actor: vActor,
    connectionId: v.string(),
    /** Whose it is, when it isn't the actor's own. */
    staffId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    requirePerson(args.actor);
    let staff = await requireActor(ctx, args.actor);
    if (args.staffId !== undefined && args.staffId !== staff._id) {
      checkOwner(staff);
      staff = await currentStaff(ctx, args.staffId);
    }
    // False when it is gone already, which is what they wanted.
    if (staff.userId) {
      await ctx.runMutation(components.mcp.grants.revoke, {
        userId: staff.userId,
        grantId: args.connectionId,
      });
    }
    return null;
  },
});

/**
 * What an AI app that wants to connect says about itself, for the page where
 * someone allows it. Null when there is no such request, or no longer.
 */
export const request = query({
  args: { userId: v.string(), requestId: v.string() },
  returns: v.nullable(vConnectionRequest),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    const { requestId } = args;
    const found = await ctx.runQuery(components.mcp.oauth.getAuthRequest, {
      requestId,
    });
    if (!found) return null;
    return {
      clientName: found.clientName ?? null,
      redirectUri: found.redirectUri ?? null,
      userCode: found.userCode ?? null,
      status: found.status,
    };
  },
});

/** Goes on where `endConnections` ran out of room. */
export const end = internalMutation({
  args: { userId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await endConnections(ctx, args.userId);
    return null;
  },
});

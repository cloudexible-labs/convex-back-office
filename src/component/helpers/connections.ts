import { CODE_ACCESS_MS, LIMITS } from "../../shared.js";
import { components, internal } from "../_generated/api.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";
import { staffByUserId } from "./staff.js";

const { grants } = components.mcp;

/** What `@convex-dev/mcp` keeps of someone's connections, newest first. */
export async function connectionsOf(ctx: QueryCtx, userId: string) {
  return await ctx.runQuery(grants.list, { userId });
}

/** The name that `@convex-dev/mcp` gives to all agents without a browser. */
const CODE_CLIENT = "mcp-agent";

/** When a connection stops by itself, or null. It stays on the list then. */
export function endOf(connection: {
  clientId?: string;
  _creationTime: number;
}) {
  return connection.clientId === CODE_CLIENT
    ? connection._creationTime + CODE_ACCESS_MS
    : null;
}

export async function checkRoomForConnection(ctx: MutationCtx, userId: string) {
  let count = 0;
  for (const connection of await connectionsOf(ctx, userId)) {
    const end = endOf(connection);
    if (end === null || end > Date.now()) count++;
    // Or an agent that asks again every day would fill the list.
    else {
      await ctx.runMutation(grants.revoke, {
        userId,
        grantId: connection._id,
      });
    }
  }
  if (count >= LIMITS.connections) {
    fail(
      "conflict",
      `You can have at most ${LIMITS.connections} connections and keys. Remove one first.`,
    );
  }
}

/**
 * Takes a connection that was just made away again when its person isn't active
 * staff. They may have been removed since they allowed it, a moment ago.
 */
export async function keepIfStaff(ctx: MutationCtx, accessHash: string) {
  const made = await ctx.runQuery(components.mcp.tokens.verify, {
    hash: accessHash,
    now: Date.now(),
  });
  if (!made) return false;
  const { userId, grantId } = made;
  if ((await staffByUserId(ctx, userId))?.status === "active") return true;
  await ctx.runMutation(grants.revoke, { userId, grantId });
  return false;
}

/** The most rows that `grants.revoke` writes, with some to spare. */
const WRITES_PER_CONNECTION = 2_500;

/**
 * Ends every connection of someone who leaves, so that none of them works
 * again if they come back.
 */
export async function endConnections(ctx: MutationCtx, userId: string) {
  for (const { _id } of await connectionsOf(ctx, userId)) {
    // A busy connection has a row for each time it was renewed. However many
    // there are, that must never keep an owner from removing someone.
    const { documentsWritten } = await ctx.meta.getTransactionMetrics();
    if (documentsWritten.remaining < WRITES_PER_CONNECTION) {
      await ctx.scheduler.runAfter(0, internal.connections.end, { userId });
      return;
    }
    await ctx.runMutation(grants.revoke, { userId, grantId: _id });
  }
}

import { LIMITS } from "../../shared.js";
import { components, internal } from "../_generated/api.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";

const { grants } = components.mcp;

/** What `@convex-dev/mcp` keeps of someone's connections, newest first. */
export async function connectionsOf(ctx: QueryCtx, userId: string) {
  return await ctx.runQuery(grants.list, { userId });
}

export async function checkRoomForConnection(ctx: MutationCtx, userId: string) {
  const connections = await connectionsOf(ctx, userId);
  if (connections.length >= LIMITS.connections) {
    fail(
      "conflict",
      `You can have at most ${LIMITS.connections} connections and keys. Remove one first.`,
    );
  }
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

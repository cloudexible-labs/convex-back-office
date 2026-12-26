import { CODE_ACCESS_MS, LIMITS } from "../../shared.js";
import { components, internal } from "../_generated/api.js";
import type { Doc } from "../_generated/dataModel.js";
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

/** How many someone has. Takes the ones that ended off their list. */
async function countConnections(ctx: MutationCtx, userId: string) {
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
  return count;
}

export async function checkRoomForConnection(ctx: MutationCtx, userId: string) {
  if ((await countConnections(ctx, userId)) >= LIMITS.connections) {
    fail(
      "conflict",
      `You can have at most ${LIMITS.connections} connections and keys. Remove one first.`,
    );
  }
}

/** How long an app can wait after it asked, before nothing comes of it. */
const REQUEST_MS = 10 * 60 * 1000;

/**
 * Whether something that this person allowed before they were removed could
 * still be waiting for its app to collect it. `@convex-dev/mcp` has no way to
 * take that back, so while it could, no app gets in for them.
 */
export function wasJustRemoved({ removedAt }: Doc<"staff">) {
  return removedAt !== undefined && Date.now() < removedAt + REQUEST_MS;
}

/**
 * An app collects its connection some time after someone allowed it. They may
 * have left or have collected too many others since, and then this takes it
 * away again.
 */
export async function keepIfAllowed(ctx: MutationCtx, accessHash: string) {
  const made = await ctx.runQuery(components.mcp.tokens.verify, {
    hash: accessHash,
    now: Date.now(),
  });
  if (!made) return false;
  const { userId, grantId } = made;
  const staff = await staffByUserId(ctx, userId);
  if (
    staff?.status === "active" &&
    !wasJustRemoved(staff) &&
    (await countConnections(ctx, userId)) <= LIMITS.connections
  ) {
    return true;
  }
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
  let connections = await connectionsOf(ctx, userId);
  while (connections.length > 0) {
    for (const { _id } of connections) {
      // A busy connection has a row for each time it was renewed. However many
      // there are, that must never keep an owner from removing someone.
      const { documentsWritten } = await ctx.meta.getTransactionMetrics();
      if (documentsWritten.remaining < WRITES_PER_CONNECTION) {
        await ctx.scheduler.runAfter(0, internal.connections.end, { userId });
        return;
      }
      await ctx.runMutation(grants.revoke, { userId, grantId: _id });
    }
    // The list only has the newest ones.
    connections = await connectionsOf(ctx, userId);
  }
}

/** Programs that open a website for others, by how their addresses start. */
const BROWSERS =
  /^(brave|firefox|googlechromes?|intent|microsoft-edge|opera|view-source|x-safari)[-:]/;

/**
 * Whether an address without https still ends up at a website, such as
 * `microsoft-edge:https://…`. No app comes back to itself that way. It would
 * only hide from the person which site they send their sign-in to.
 */
export function hidesWebsite(address: string) {
  // As a browser reads it, whatever the case and spaces.
  const { href } = new URL(address);
  if (/^https?:/.test(href)) return false;
  return BROWSERS.test(href) || /https?(:|%3a)/i.test(href);
}

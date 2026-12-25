import type { QueryCtx } from "../_generated/server.js";

/** Null until an owner sets something. */
export async function settingsRow(ctx: QueryCtx) {
  return await ctx.db.query("settings").first();
}

export async function currentTimeZone(ctx: QueryCtx) {
  return (await settingsRow(ctx))?.timeZone ?? "UTC";
}

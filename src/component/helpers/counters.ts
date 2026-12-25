import type { Doc } from "../_generated/dataModel.js";
import type { MutationCtx } from "../_generated/server.js";

type Name = Doc<"counters">["name"];

/** 0 until it is set. */
export async function readCounter(ctx: MutationCtx, name: Name) {
  return (await counterRow(ctx, name))?.value ?? 0;
}

export async function setCounter(ctx: MutationCtx, name: Name, value: number) {
  const row = await counterRow(ctx, name);
  if (row) await ctx.db.patch("counters", row._id, { value });
  else await ctx.db.insert("counters", { name, value });
}

async function counterRow(ctx: MutationCtx, name: Name) {
  return await ctx.db
    .query("counters")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
}

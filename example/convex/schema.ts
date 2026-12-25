import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // The key that signs demo sessions. See demo.ts.
  demoKeys: defineTable({ privateJwk: v.string(), publicJwk: v.string() }),
});

import mcp from "@convex-dev/mcp/convex.config.js";
import { defineApp } from "convex/server";
import { v } from "convex/values";
import backOffice from "convex-back-office/convex.config.js";

// Optional only here, so that the example runs without setting anything.
const app = defineApp({
  env: {
    APP_URL: v.optional(v.string()),
    PUBLIC_TEMPLATES: v.optional(v.string()),
  },
});
app.use(backOffice);
// For the server in mcp.ts. Back Office doesn't need it.
app.use(mcp);

export default app;

import mcp from "@convex-dev/mcp/convex.config.js";
import { defineApp } from "convex/server";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp();
app.use(backOffice);
// For the server in mcp.ts. Back Office doesn't need it.
app.use(mcp);

export default app;

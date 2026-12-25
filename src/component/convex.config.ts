import mcp from "@convex-dev/mcp/convex.config.js";
import { defineComponent } from "convex/server";

const component = defineComponent("backOffice");
// A component of its own, with its own tables, so it never meets the one that
// an app may have for its own MCP server.
component.use(mcp);

export default component;

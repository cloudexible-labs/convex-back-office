// The example app's own MCP server, for its own users. It has nothing to do with
// the Back Office, and is here because many apps have one: both work next to
// each other.
import { McpServer, tool } from "@convex-dev/mcp";
import { v } from "convex/values";
import { components } from "./_generated/api.js";

export const mcp = new McpServer(components.mcp, {
  name: "example-shop",
  title: "Example Shop",
  version: "1.0.0",
  consentUrl: "http://localhost:5173/connect",
  deviceFlow: false,
  scopes: { "orders:read": "See your orders" },
  tools: {
    list_orders: tool({
      description: "The orders of the person who is signed in.",
      args: {},
      returns: v.object({ orders: v.array(v.string()) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
      scope: "orders:read",
      handler: async () => ({ orders: ["A blue mug"] }),
    }),
  },
});

// What a page in the app would use to let someone connect.
export const { getAuthRequest, authorize, createApiKey } = mcp.api({
  getUserId: async (ctx) =>
    (await ctx.auth.getUserIdentity())?.tokenIdentifier ?? null,
});

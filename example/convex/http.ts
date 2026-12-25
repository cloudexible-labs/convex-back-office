import { httpRouter } from "convex/server";
import { internal } from "./_generated/api.js";
import { httpAction } from "./_generated/server.js";

const http = httpRouter();

http.route({
  path: "/.well-known/jwks.json",
  method: "GET",
  handler: httpAction(async (ctx) => {
    const key = await ctx.runQuery(internal.demo.getKey, {});
    return Response.json({ keys: key ? [JSON.parse(key.publicJwk)] : [] });
  }),
});

export default http;

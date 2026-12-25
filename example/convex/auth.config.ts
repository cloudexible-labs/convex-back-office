import type { AuthConfig } from "convex/server";

// The example is its own sign-in service. See demo.ts.
export default {
  providers: [
    {
      type: "customJwt",
      applicationID: "back-office-demo",
      issuer: process.env.CONVEX_SITE_URL!,
      jwks: `${process.env.CONVEX_SITE_URL}/.well-known/jwks.json`,
      algorithm: "RS256",
    },
  ],
} satisfies AuthConfig;

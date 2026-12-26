import type { ActionMeta } from "convex/server";
import { cleanBasePath, type AppUrlProblem } from "../shared.js";

type Ctx = { meta: Pick<ActionMeta, "getDeploymentMetadata"> };

/** Where the interface is, for everything that sends someone there. */
export type Address = {
  /** Without a slash at the end, or null while the app's address isn't known. */
  url: string | null;
  /** What to do when it is null. */
  problem: (ctx: Ctx) => Promise<AppUrlProblem | null>;
};

/**
 * It never throws, as this runs while the app is being deployed, and never
 * takes an address from a request: whoever sends that could then have people
 * sign in on a site of their own.
 */
export function makeAddress(options: {
  appUrl: string | undefined;
  basePath: string;
  appUrlVariable?: string;
}): Address {
  const { appUrl, appUrlVariable: variable = "APP_URL" } = options;
  const origin = appUrl ? originOf(appUrl) : null;
  return {
    url: origin && origin + cleanBasePath(options.basePath),
    problem: async (ctx) => {
      if (origin) return null;
      const { name, region } = await ctx.meta.getDeploymentMetadata();
      // Only those in the cloud have a region, and can be told apart by name.
      const deployment = region ? ` --deployment ${name}` : "";
      return {
        variable,
        isMissing: !appUrl,
        command: `npx convex env set${deployment} ${variable} https://acme.com`,
      };
    },
  };
}

function originOf(appUrl: string) {
  try {
    const { protocol, origin } = new URL(appUrl);
    return /^https?:$/.test(protocol) ? origin : null;
  } catch {
    return null;
  }
}

/** For a person or an agent, who can pass it on to someone who can fix it. */
export function explain(problem: AppUrlProblem) {
  const { variable, isMissing, command } = problem;
  return `${variable} ${isMissing ? "isn't set" : "isn't a full address"} on this deployment. Someone who can deploy the app has to run \`${command}\`, with the app's own address in it.`;
}

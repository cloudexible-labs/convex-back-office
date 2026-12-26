import { defineTestApp } from "convex-test";
import {
  defineSchema,
  httpRouter,
  type ActionMeta,
  type GenericQueryCtx,
} from "convex/server";
import { describe, expect, test } from "vitest";
import type { internal } from "../component/_generated/api.js";
import componentTest from "../test.js";
import { makeAddress } from "./address.js";
import { createBackOffice } from "./index.js";

const PATH = "/back-office/mcp";

test("is the app's site and the path of the page", () => {
  const url = (appUrl: string | undefined, basePath = "/backoffice") =>
    makeAddress({ appUrl, basePath }).url;
  expect(url("https://acme.com")).toBe("https://acme.com/backoffice");
  expect(url("https://acme.com/", "backoffice/")).toBe(
    "https://acme.com/backoffice",
  );
  expect(url("http://localhost:3000", "/")).toBe("http://localhost:3000");
  // `basePath` is all of the path, as it is in React.
  expect(url("https://acme.com/shop", "/shop/backoffice")).toBe(
    "https://acme.com/shop/backoffice",
  );
  for (const wrong of [
    undefined,
    "",
    "undefined",
    "acme.com",
    "localhost:3000",
    "/backoffice",
    "https://",
    '"https://acme.com"',
    "javascript:alert(1)",
  ]) {
    expect([wrong, url(wrong)]).toEqual([wrong, null]);
  }
});

test("says what to run, for the deployment that it is about", async () => {
  const problem = (appUrl: string | undefined, region: string | null) =>
    makeAddress({
      appUrl,
      basePath: "/backoffice",
      appUrlVariable: "SITE_URL",
    }).problem({
      meta: {
        getDeploymentMetadata: async () => ({
          name: "tall-tiger-123",
          region,
          class: "s16",
        }),
      } satisfies Partial<ActionMeta>,
    });
  expect(await problem(undefined, "aws-us-east-1")).toEqual({
    variable: "SITE_URL",
    isMissing: true,
    command:
      "npx convex env set --deployment tall-tiger-123 SITE_URL https://acme.com",
  });
  expect(await problem("acme.com", null)).toEqual({
    variable: "SITE_URL",
    isMissing: false,
    command: "npx convex env set SITE_URL https://acme.com",
  });
  expect(await problem("https://acme.com", null)).toBeNull();
});

describe.each([
  ["missing", undefined, "APP_URL isn't set"],
  ["wrong", "localhost:3000", "APP_URL isn't a full address"],
])("with an address that is %s", (_, appUrl, reason) => {
  const COMMAND = "npx convex env set APP_URL https://acme.com";
  const app = defineTestApp({
    schema: defineSchema({}),
    components: { backOffice: componentTest },
  });
  const backOffice = createBackOffice(app.components.backOffice, {
    name: "Acme Back Office",
    appUrl,
    basePath: "/backoffice",
    mcp: { siteUrl: "https://api.acme.example" },
    getUser: async (ctx: GenericQueryCtx<any>) => {
      const identity = await ctx.auth.getUserIdentity();
      return (
        identity && {
          id: identity.subject,
          name: identity.subject,
          email: `${identity.subject}@example.com`,
          emailVerified: true,
        }
      );
    },
  });
  const http = httpRouter();
  backOffice.registerRoutes(http);
  const { api, createTest } = app.defineModules({
    backOffice,
    http: { default: http },
  });

  async function start() {
    const t = createTest();
    const { addOwner } = (
      app.components.backOffice as unknown as typeof internal
    ).staff;
    await t.mutation(addOwner, { email: "olivia@example.com" });
    const olivia = t.withIdentity({ subject: "olivia" });
    await olivia.mutation(api.backOffice.join, {});
    return { t, olivia };
  }

  test("the interface works, and says what to do", async () => {
    const { olivia } = await start();
    await olivia.mutation(api.backOffice.createTask, { title: "Hello" });
    expect(
      await olivia.query(api.backOffice.getTask, { number: 1 }),
    ).toMatchObject({ title: "Hello" });
    const { appUrlProblem } = await olivia.query(
      api.backOffice.getSettings,
      {},
    );
    expect(appUrlProblem).toEqual({
      variable: "APP_URL",
      isMissing: appUrl === undefined,
      command: COMMAND,
    });
  });

  test("nobody is sent to sign in, and hears why", async () => {
    const { t } = await start();
    const page = await t.fetch(`${PATH}/oauth/authorize?client_id=x`, {
      // Not to be believed, as anyone can send it.
      headers: { Origin: "https://evil.example", Host: "evil.example" },
    });
    expect(page.status).toBe(503);
    expect(page.headers.get("Content-Type")).toContain("text/plain");
    const text = await page.text();
    expect(text).toContain(reason);
    expect(text).toContain(COMMAND);
    expect(text).not.toContain("evil");

    const device = await t.fetch(`${PATH}/oauth/device`, {
      method: "POST",
      body: new URLSearchParams({ client_id: "mcp-agent" }),
    });
    expect(device.status).toBe(503);
    expect(await device.json()).toEqual({
      error: "temporarily_unavailable",
      error_description: expect.stringContaining(COMMAND),
    });
    const refused = await t.fetch(PATH, { method: "POST", body: "{}" });
    expect(refused.status).toBe(401);
  });

  test("a key works, and says once why there are no links", async () => {
    const { t, olivia } = await start();
    const { apiKey } = await olivia.action(api.backOffice.createKey, {
      name: "Laptop",
    });
    async function call(name: string, args: object = {}) {
      const response = await t.fetch(PATH, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      });
      const { content } = (await response.json()).result;
      return JSON.parse(content[0].text);
    }
    const task = await call("create_task", { title: "Hello" });
    expect(task).toMatchObject({ task: 1, title: "Hello" });
    expect(task).not.toHaveProperty("link");
    expect(task.noLinks).toContain(reason);
    expect(task.noLinks).toContain(COMMAND);
    const staff = await call("get_link_for_person", { to: "change_staff" });
    expect(staff.answer).toContain("on the page Staff");
    expect(staff.noLinks).toContain(COMMAND);
    // It has no links otherwise either.
    expect(await call("start_upload")).not.toHaveProperty("noLinks");
  });
});

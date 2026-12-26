import type { BackOfficeApi } from "convex-back-office";
import {
  httpRouter,
  type FunctionReference,
  type GenericActionCtx,
  type HttpRouter,
} from "convex/server";
import { afterEach, expect, expectTypeOf, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import { registerRoutes } from "./backOffice";
import { mcp } from "./mcp";
import { initConvexTest } from "./setup.test";

// What the guide's `convex run --component` command calls. It is internal, so
// the component's typed API doesn't have it.
const { addOwner } = components.backOffice.staff as unknown as {
  addOwner: FunctionReference<"mutation", "internal", { email: string }>;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("the example's sign-in decides who gets in", async () => {
  const t = initConvexTest();
  await t.mutation(addOwner, { email: "olivia@example.com" });
  expect(await t.query(api.backOffice.me, {})).toEqual({
    status: "signed_out",
    backOfficeName: "Example Back Office",
  });
  const claims = { subject: "olivia", email: "olivia@example.com" };
  const unverified = t.withIdentity({ ...claims, email_verified: false });
  await expect(unverified.mutation(api.backOffice.join, {})).rejects.toThrow();
  const olivia = t.withIdentity({ ...claims, email_verified: true });
  await olivia.mutation(api.backOffice.join, {});
  expect(await olivia.query(api.backOffice.getBoard, {})).toHaveLength(4);
});

test("sample tasks are added once", async () => {
  const issuer = "https://example.convex.site";
  vi.stubEnv("CONVEX_SITE_URL", issuer);
  const t = initConvexTest();
  await t.mutation(addOwner, { email: "olivia@example.com" });
  vi.stubGlobal("fetch", async (_url: string, request: RequestInit) => {
    // Where the component's upload address leads. convex-test leaves this
    // function out of its types.
    const { runInComponent } = t as unknown as {
      runInComponent: (
        name: string,
        handler: (ctx: GenericActionCtx<any>) => Promise<string>,
      ) => Promise<string>;
    };
    const type = new Headers(request.headers).get("Content-Type")!;
    const blob = new Blob([request.body as BlobPart], { type });
    const storageId = await runInComponent("backOffice", (ctx) =>
      ctx.storage.store(blob),
    );
    return Response.json({ storageId });
  });
  await t.action(internal.demo.seed, {});
  await t.action(internal.demo.seed, {});
  // Signed in the way the demo does it, to check that the seed uses the same id.
  const olivia = t.withIdentity({ subject: "olivia", issuer });
  const board = await olivia.query(api.backOffice.getBoard, {});
  expect(board.map((column) => column.tasks.length)).toEqual([12, 2, 2, 3]);
  const { page } = await olivia.query(api.backOffice.listFiles, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(page.map((file) => [file.name, file.version.type])).toEqual([
    ["product update.html", "html"],
    ["newsletter.html", "html"],
    ["replies.md", "markdown"],
    ["report.md", "markdown"],
    ["late receipts.csv", "text"],
    ["queue length.png", "image"],
    ["prices.csv", "text"],
  ]);
  // One that is approved, and one with a newer version that isn't.
  expect(
    page.slice(2, 4).map((file) => [file.version.number, file.approvedVersion]),
  ).toEqual([
    [2, 1],
    [1, 1],
  ]);
  const { content } = await olivia.action(api.backOffice.readFile, {
    versionId: page[1].version.id,
  });
  expect(new TextDecoder().decode(content)).toContain("Spring is here");

  // A template, with a task that repeats and one that doesn't.
  const [{ id: templateId }] = await olivia.query(
    api.backOffice.listTemplates,
    {},
  );
  const template = await olivia.query(api.backOffice.getTemplate, {
    templateId,
  });
  expect(template).toMatchObject({
    title: "Send the product update",
    files: [{ name: "product update.html" }],
    schedules: [{ task: { title: "Send the product update" } }],
  });
  const { number } = board[0].tasks.find(
    ({ title }) => title === "Tell customers about the new receipts",
  )!;
  expect(await olivia.query(api.backOffice.getTask, { number })).toMatchObject({
    startingFiles: [{ name: "product update.html" }],
  });
});

test("the exported functions are what the interface expects", () => {
  expectTypeOf(api.backOffice).toExtend<BackOfficeApi>();
});

test("the app's own MCP server works next to the Back Office's", async () => {
  const site = "https://some.convex.site";
  vi.stubEnv("CONVEX_SITE_URL", site);
  const t = initConvexTest();
  await t.mutation(addOwner, { email: "olivia@example.com" });
  const olivia = t.withIdentity({
    subject: "olivia",
    email: "olivia@example.com",
    email_verified: true,
  });
  await olivia.mutation(api.backOffice.join, {});

  // Each says who signs people in for it.
  const issuer = async (path: string) => {
    const response = await t.fetch(
      `/.well-known/oauth-authorization-server${path}`,
    );
    return (await response.json()).issuer;
  };
  expect(await issuer("")).toBe(site);
  expect(await issuer("/back-office/mcp")).toBe(`${site}/back-office/mcp`);
  const { url } = await olivia.query(api.backOffice.listConnections, {});
  expect(url).toBe(`${site}/back-office/mcp`);

  // Each has its own tools, and takes its own keys only.
  const tools = async (path: string, key: string) => {
    const response = await t.fetch(path, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    if (!response.ok) return response.status;
    const { result } = await response.json();
    return result.tools.map((tool: { name: string }) => tool.name);
  };
  const shop = await olivia.action(api.mcp.createApiKey, { name: "Laptop" });
  const office = await olivia.action(api.backOffice.createKey, {
    name: "Laptop",
  });
  expect(await tools("/mcp", shop.apiKey)).toEqual(["list_orders"]);
  expect(await tools("/back-office/mcp", office.apiKey)).toContain("my_tasks");
  expect(await tools("/mcp", office.apiKey)).toBe(401);
  expect(await tools("/back-office/mcp", shop.apiKey)).toBe(401);
});

test("the order in which an app adds its routes doesn't matter", () => {
  const paths = (...register: ((http: HttpRouter) => void)[]) => {
    const http = httpRouter();
    for (const add of register) add(http);
    return http
      .getRoutes()
      .map(([path, method]) => `${method} ${path}`)
      .sort();
  };
  const shop = (http: HttpRouter) => mcp.registerRoutes(http);
  const both = paths(shop, registerRoutes);
  expect(both).toEqual(paths(registerRoutes, shop));
  expect(new Set(both).size).toBe(both.length);
});

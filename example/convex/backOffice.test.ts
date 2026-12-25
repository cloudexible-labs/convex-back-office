import type { BackOfficeApi } from "convex-back-office";
import type { FunctionReference, GenericActionCtx } from "convex/server";
import { afterEach, expect, expectTypeOf, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import { initConvexTest } from "./setup.test";

// What the README's `convex run --component` command calls. It is internal, so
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
  expect(board.map((column) => column.tasks.length)).toEqual([10, 2, 2, 3]);
  const { page } = await olivia.query(api.backOffice.listFiles, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(page.map((file) => [file.name, file.version.type])).toEqual([
    ["newsletter.html", "html"],
    ["replies.md", "markdown"],
    ["report.md", "markdown"],
    ["late receipts.csv", "text"],
    ["queue length.png", "image"],
    ["prices.csv", "text"],
  ]);
  // One that is approved, and one with a newer version that isn't.
  expect(
    page.slice(1, 3).map((file) => [file.version.number, file.approvedVersion]),
  ).toEqual([
    [2, 1],
    [1, 1],
  ]);
  const { content } = await olivia.action(api.backOffice.readFile, {
    versionId: page[0].version.id,
  });
  expect(new TextDecoder().decode(content)).toContain("Spring is here");
});

test("the exported functions are what the interface expects", () => {
  expectTypeOf(api.backOffice).toExtend<BackOfficeApi>();
});

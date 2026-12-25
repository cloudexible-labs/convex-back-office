import type { BackOfficeApi } from "convex-back-office";
import type { FunctionReference } from "convex/server";
import { expect, expectTypeOf, test, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import { initConvexTest } from "./setup.test";

// What the README's `convex run --component` command calls. It is internal, so
// the component's typed API doesn't have it.
const { addOwner } = components.backOffice.staff as unknown as {
  addOwner: FunctionReference<"mutation", "internal", { email: string }>;
};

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
  await t.mutation(internal.demo.seed, {});
  await t.mutation(internal.demo.seed, {});
  // Signed in the way the demo does it, to check that the seed uses the same id.
  const olivia = t.withIdentity({ subject: "olivia", issuer });
  const board = await olivia.query(api.backOffice.getBoard, {});
  expect(board.map((column) => column.tasks.length)).toEqual([8, 2, 2, 3]);
});

test("the exported functions are what the interface expects", () => {
  expectTypeOf(api.backOffice).toExtend<BackOfficeApi>();
});

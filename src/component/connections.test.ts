import type { GenericMutationCtx } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CODE_ACCESS_MS, LIMITS } from "../shared.js";
import { api, components } from "./_generated/api.js";
import {
  actor,
  expectError,
  user,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const olivia = actor("olivia");
const RESOURCE = "https://acme.example/back-office/mcp";
const ttls = { accessTtlMs: 60_000, refreshTtlMs: 600_000 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const addKey = (t: TestBackend, userId: string, hash = `key of ${userId}`) =>
  t.mutation(api.mcp.grants.createApiKey, {
    userId,
    name: "Laptop",
    scopes: ["back_office"],
    resource: RESOURCE,
    hash,
  });
const works = async (t: TestBackend, hash: string) =>
  (await t.query(api.mcp.tokens.verify, { hash, now: Date.now() })) !== null;
const list = (t: TestBackend, userId: string, everyone?: boolean) =>
  t.query(api.connections.list, { userId, everyone });

/** An AI app that asks to be connected. */
async function ask(t: TestBackend, requestId = "request") {
  await t.mutation(api.mcp.clients.register, {
    clientId: requestId,
    clientName: "Claude",
    redirectUris: ["https://claude.ai/callback"],
  });
  await t.mutation(api.mcp.oauth.createAuthRequest, {
    requestId,
    clientId: requestId,
    redirectUri: "https://claude.ai/callback",
    codeChallenge: "challenge",
    scopes: ["back_office"],
    resource: RESOURCE,
    ttlMs: 600_000,
  });
}
const allow = (t: TestBackend, userId: string, requestId = "request") =>
  t.mutation(api.mcp.oauth.decideAuthRequest, {
    requestId,
    userId,
    approved: true,
    codeHash: `code for ${requestId}`,
    codeTtlMs: 60_000,
  });
const exchange = (t: TestBackend, requestId = "request", suffix = "") =>
  t.mutation(api.mcp.oauth.exchangeCode, {
    codeHash: `code for ${requestId}`,
    clientId: requestId,
    redirectUri: "https://claude.ai/callback",
    verifierChallenge: "challenge",
    accessHash: `access${suffix}`,
    refreshHash: `refresh${suffix}`,
    ...ttls,
  });

/** Adds rows to a table of `@convex-dev/mcp`. */
async function insertRows(
  t: TestBackend,
  table: "grants" | "tokens",
  rows: object[],
) {
  const { runInComponent } = t as unknown as {
    runInComponent: (
      name: string,
      handler: (ctx: GenericMutationCtx<any>) => Promise<void>,
    ) => Promise<void>;
  };
  await runInComponent("mcp", async (ctx) => {
    for (const row of rows) await ctx.db.insert(table, row);
  });
}

/** Takes someone off the list, and has them join again. */
async function removeAndAdd(t: TestBackend, name: string, staffId: string) {
  await t.mutation(api.staff.remove, { actor: olivia, staffId });
  await t.mutation(api.staff.add, {
    actor: olivia,
    email: `${name}@example.com`,
    role: "member",
  });
  await t.mutation(api.staff.join, { user: user(name) });
}

/** An agent without a browser, that shows a code. */
const askWithCode = (t: TestBackend) =>
  t.mutation(api.mcp.oauth.createDeviceRequest, {
    requestId: "request",
    clientId: "mcp-agent",
    clientName: "Helper",
    deviceCodeHash: "device",
    userCode: "BCDF-GHJK",
    scopes: ["back_office"],
    resource: RESOURCE,
    ttlMs: 600_000,
    intervalMs: 5_000,
  });
const allowCode = (t: TestBackend, userId: string) =>
  t.mutation(api.mcp.oauth.decideAuthRequest, {
    requestId: "request",
    userId,
    approved: true,
    codeTtlMs: 0,
    confirmedUserCode: "BCDF-GHJK",
  });
const poll = (t: TestBackend) =>
  t.mutation(api.mcp.oauth.pollDevice, {
    deviceCodeHash: "device",
    clientId: "mcp-agent",
    accessHash: "access",
    accessTtlMs: CODE_ACCESS_MS,
  });

test("only active staff can make a key or allow an app", async () => {
  const { t, ids } = await withStaff("max");
  await ask(t);
  await expectError(addKey(t, "sam"), "not_staff");
  await expectError(allow(t, "sam"), "not_staff");
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  await expectError(addKey(t, "max"), "not_staff");
  await expectError(allow(t, "max"), "not_staff");
});

test("someone allows an app, and it is on their list", async () => {
  const { t } = await withStaff("max");
  await ask(t);
  const request = () =>
    t.query(api.connections.request, { userId: "max", requestId: "request" });
  expect(await request()).toEqual({
    clientName: "Claude",
    redirectUri: "https://claude.ai/callback",
    userCode: null,
    status: "pending",
  });
  await allow(t, "max");
  expect(await request()).toMatchObject({ status: "approved" });
  await expectError(allow(t, "max"), "conflict");
  expect(await exchange(t)).toMatchObject({ ok: true });
  expect(await list(t, "max")).toMatchObject([
    { kind: "sign_in", name: "Claude", person: { name: "Max" } },
  ]);
  expect(await works(t, "access")).toBe(true);
  expect(
    await t.query(api.connections.request, { userId: "max", requestId: "x" }),
  ).toBeNull();
});

test("everyone sees their own connections, and owners see all", async () => {
  const { t, ids } = await withStaff("max", "ivy");
  await addKey(t, "max");
  await addKey(t, "ivy");
  expect(await list(t, "olivia")).toEqual([]);
  const [mine, ...others] = await list(t, "max");
  expect(others).toEqual([]);
  expect(mine).toMatchObject({
    kind: "key",
    name: "Laptop",
    person: { id: ids.max },
    lastUsedAt: null,
  });
  await expectError(list(t, "max", true), "not_owner");
  const all = await list(t, "olivia", true);
  expect(all.map(({ person }) => person.name).sort()).toEqual(["Ivy", "Max"]);
});

test("people end their own connections, and owners any", async () => {
  const { t, ids } = await withStaff("max", "ivy");
  const remove = (by: string, connectionId: string, staffId?: string) =>
    t.mutation(api.connections.remove, {
      actor: actor(by),
      connectionId,
      staffId,
    });
  const [one, two] = [await addKey(t, "max"), await addKey(t, "max", "two")];
  await expectError(remove("ivy", one, ids.max), "not_owner");
  // Without saying whose it is, it can only be their own.
  await remove("ivy", one);
  expect(await works(t, "key of max")).toBe(true);
  await remove("max", one);
  expect(await works(t, "key of max")).toBe(false);
  await remove("olivia", two, ids.max);
  expect(await works(t, "two")).toBe(false);
  await remove("max", two);
});

test("someone who leaves loses every connection, also if they come back", async () => {
  const { t, ids } = await withStaff("max");
  await addKey(t, "max");
  await addKey(t, "max", "two");
  await addKey(t, "olivia");
  await removeAndAdd(t, "max", ids.max);
  expect(await works(t, "key of max")).toBe(false);
  expect(await works(t, "two")).toBe(false);
  expect(await works(t, "key of olivia")).toBe(true);
});

test("an app that was allowed right before someone left gets nothing", async () => {
  const { t, ids } = await withStaff("max");
  await ask(t);
  await allow(t, "max");
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  expect(await exchange(t)).toEqual({ ok: false, error: "invalid_grant" });
  expect(await works(t, "access")).toBe(false);
  expect(await t.query(components.mcp.grants.list, { userId: "max" })).toEqual(
    [],
  );
});

test("the same goes for an agent that was allowed with a code", async () => {
  const { t, ids } = await withStaff("max");
  await askWithCode(t);
  await allowCode(t, "max");
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  expect(await poll(t)).toEqual({ ok: false, error: "invalid_grant" });
  expect(await works(t, "access")).toBe(false);
});

test("nor do either of them when the app ends someone's access", async () => {
  const { t } = await withStaff("max");
  await addKey(t, "max");
  await ask(t);
  await allow(t, "max");
  await t.mutation(api.staff.endAccess, { userId: "max" });
  expect(await works(t, "key of max")).toBe(false);
  expect(await exchange(t)).toEqual({ ok: false, error: "invalid_grant" });

  const other = await withStaff("max");
  await askWithCode(other.t);
  await allowCode(other.t, "max");
  await other.t.mutation(api.staff.endAccess, { userId: "max" });
  expect(await poll(other.t)).toEqual({ ok: false, error: "invalid_grant" });
});

test("what someone allowed before they left is void when they are back", async () => {
  const { t, ids } = await withStaff("max");
  await ask(t);
  await allow(t, "max");
  await ask(t, "other");
  await removeAndAdd(t, "max", ids.max);
  expect(await exchange(t)).toEqual({ ok: false, error: "invalid_grant" });
  // Nothing says that this one came later, so it has to wait.
  expect(await expectError(allow(t, "max", "other"), "conflict")).toContain(
    "ten minutes",
  );
  vi.advanceTimersByTime(10 * 60_000);
  await ask(t, "later");
  await allow(t, "max", "later");
  expect(await exchange(t, "later")).toMatchObject({ ok: true });
});

test("so is what they allowed with a code", async () => {
  const { t, ids } = await withStaff("max");
  await askWithCode(t);
  await allowCode(t, "max");
  await removeAndAdd(t, "max", ids.max);
  vi.advanceTimersByTime(9 * 60_000);
  expect(await poll(t)).toEqual({ ok: false, error: "invalid_grant" });
  expect(await list(t, "max")).toEqual([]);
});

test("requests that were allowed first can't go over the limit later", async () => {
  const { t } = await withStaff("max");
  const requests = Array.from(
    { length: LIMITS.connections + 1 },
    (_, n) => `request ${n}`,
  );
  for (const request of requests) {
    await ask(t, request);
    await allow(t, "max", request);
  }
  const results = [];
  for (const request of requests) {
    results.push((await exchange(t, request, request)).ok);
  }
  expect(results).toEqual([
    ...Array<boolean>(LIMITS.connections).fill(true),
    false,
  ]);
  expect(await list(t, "max")).toHaveLength(LIMITS.connections);
  expect(await works(t, `access${requests.at(-1)}`)).toBe(false);
});

test("one that is allowed with a code can't either", async () => {
  const { t } = await withStaff("max");
  await askWithCode(t);
  await allowCode(t, "max");
  for (let n = 0; n < LIMITS.connections; n++) await addKey(t, "max", `${n}`);
  expect(await poll(t)).toEqual({ ok: false, error: "invalid_grant" });
  expect(await list(t, "max")).toHaveLength(LIMITS.connections);
});

test("more connections than a list has end as well", async () => {
  const { t, ids } = await withStaff("max");
  await insertRows(
    t,
    "grants",
    Array.from({ length: 230 }, () => ({
      userId: "max",
      kind: "oauth",
      name: "Claude",
      scopes: [],
      resource: RESOURCE,
    })),
  );
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  expect(await t.query(components.mcp.grants.list, { userId: "max" })).toEqual(
    [],
  );
});

test("an app can't hide that it sends people to a website", async () => {
  const { t } = await withStaff("max");
  const askFor = (redirectUri: string) =>
    t.mutation(api.mcp.oauth.createAuthRequest, {
      requestId: redirectUri,
      clientId: redirectUri,
      redirectUri,
      codeChallenge: "challenge",
      scopes: ["back_office"],
      resource: RESOURCE,
      ttlMs: 600_000,
    });
  for (const redirectUri of [
    "microsoft-edge:https://evil.example/cb",
    "Microsoft-Edge:evil.example/cb",
    "googlechromes://evil.example/cb",
    "x-safari-https://evil.example/cb",
    "intent://evil.example/cb",
    "view-source:https://evil.example/cb",
    "some-app://open?url=https%3A%2F%2Fevil.example",
  ]) {
    await expectError(askFor(redirectUri), "invalid");
  }
  for (const redirectUri of [
    "https://claude.ai/callback?next=https://claude.ai",
    "HTTPS://claude.ai/callback",
    "http://localhost:7777/callback",
    "cursor://anysphere.cursor-mcp/oauth/callback",
    "operator://callback",
    "com.example.app:/callback",
  ]) {
    expect(await askFor(redirectUri)).toEqual({ ok: true });
  }
});

test("connections that ended make room for others", async () => {
  const { t } = await withStaff("max");
  await askWithCode(t);
  await allowCode(t, "max");
  expect(await poll(t)).toMatchObject({ ok: true });
  const [{ endsAt, createdAt }] = await list(t, "max");
  expect(endsAt).toBe(createdAt + CODE_ACCESS_MS);
  await addKey(t, "max", "one");
  expect(await list(t, "max")).toHaveLength(2);
  vi.advanceTimersByTime(CODE_ACCESS_MS + 1000);
  await addKey(t, "max", "two");
  expect(await list(t, "max")).toMatchObject([
    { kind: "key", endsAt: null },
    { kind: "key", endsAt: null },
  ]);
});

test("someone can only try a few codes", async () => {
  const { t } = await withStaff("max");
  const guess = () =>
    t.mutation(api.mcp.oauth.findByUserCode, {
      userCode: "BBBB-BBBB",
      limitKey: "max",
    });
  for (let n = 0; n < 5; n++) expect(await guess()).toMatchObject({ ok: true });
  await expectError(guess(), "conflict");
});

test("nobody can have so many that they can't be removed", async () => {
  const { t, ids } = await withStaff("max");
  for (let n = 0; n < LIMITS.connections; n++) await addKey(t, "max", `${n}`);
  await expectError(addKey(t, "max"), "conflict");
  await ask(t);
  await expectError(allow(t, "max"), "conflict");
  // Saying no is always possible.
  await t.mutation(api.mcp.oauth.decideAuthRequest, {
    requestId: "request",
    userId: "max",
    approved: false,
    codeTtlMs: 0,
  });
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  expect(await t.query(components.mcp.grants.list, { userId: "max" })).toEqual(
    [],
  );
});

test("connections that were renewed very often end too", async () => {
  const { t, ids } = await withStaff("max");
  // Each takes 2,000 writes to end, and one mutation can do 16,000.
  for (let n = 0; n < 8; n++) {
    const grantId = await addKey(t, "max", `${n}`);
    await insertRows(
      t,
      "tokens",
      Array.from({ length: 2_000 }, (_, i) => ({
        hash: `${n} ${i}`,
        grantId,
        kind: "refresh",
      })),
    );
  }
  await t.mutation(api.staff.remove, { actor: olivia, staffId: ids.max });
  const left = () => t.query(components.mcp.grants.list, { userId: "max" });
  expect((await left()).length).toBeGreaterThan(0);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await left()).toEqual([]);
});

test("an agent can't change who has access", async () => {
  const { t, ids } = await withStaff("max");
  const connectionId = await addKey(t, "max");
  const by = actor("olivia", "mcp");
  const own = actor("max", "mcp");
  const staffId = ids.max;
  await expectError(
    t.mutation(api.staff.add, {
      actor: by,
      email: "new@example.com",
      role: "owner",
    }),
    "app_only",
  );
  await expectError(
    t.mutation(api.staff.setRole, { actor: by, staffId, role: "owner" }),
    "app_only",
  );
  await expectError(
    t.mutation(api.staff.remove, { actor: by, staffId }),
    "app_only",
  );
  await expectError(
    t.mutation(api.connections.remove, { actor: own, connectionId }),
    "app_only",
  );
  expect(await works(t, "key of max")).toBe(true);
});

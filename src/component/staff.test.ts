import { describe, expect, test } from "vitest";
import { LIMITS } from "../shared.js";
import { api, internal } from "./_generated/api.js";
import {
  actor,
  expectError,
  initConvexTest,
  user,
  withStaff,
} from "./setup.test.js";

const asOlivia = { actor: actor("olivia") };

describe("the first owner", () => {
  test("is added by email, and running it again is harmless", async () => {
    const t = initConvexTest();
    await t.mutation(internal.staff.addOwner, {
      email: " Olivia@Example.com ",
    });
    await t.mutation(internal.staff.addOwner, { email: "olivia@example.com" });
    expect(await t.query(api.staff.me, { user: user("olivia") })).toEqual({
      status: "invited",
      email: "olivia@example.com",
      role: "owner",
    });
    await t.mutation(api.staff.join, { user: user("olivia") });
    await t.mutation(internal.staff.addOwner, { email: "olivia@example.com" });
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff).toMatchObject([
      { status: "active", role: "owner", name: "Olivia" },
    ]);
  });

  test("can be someone who is a member already", async () => {
    const { t } = await withStaff("max");
    await t.mutation(internal.staff.addOwner, { email: "max@example.com" });
    expect(await t.query(api.staff.me, { user: user("max") })).toMatchObject({
      status: "active",
      staff: { role: "owner" },
    });
  });

  test("needs a real email address", async () => {
    const t = initConvexTest();
    await expectError(
      t.mutation(internal.staff.addOwner, { email: "olivia" }),
      "invalid",
    );
  });
});

describe("joining", () => {
  test("claims an invitation once, whoever else has the email", async () => {
    const { t } = await withStaff();
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "member",
    });
    const claims = await Promise.allSettled(
      ["first", "second"].map((id) =>
        t.mutation(api.staff.join, {
          user: user(id, { email: "Max@example.com" }),
        }),
      ),
    );
    expect(claims.map((claim) => claim.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(2);
  });

  test("twice at once leaves one staff row", async () => {
    const t = initConvexTest();
    await t.mutation(internal.staff.addOwner, { email: "olivia@example.com" });
    await Promise.all([
      t.mutation(api.staff.join, { user: user("olivia") }),
      t.mutation(api.staff.join, { user: user("olivia") }),
    ]);
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(1);
  });

  test("never works with an unverified email", async () => {
    const { t } = await withStaff();
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "owner",
    });
    const max = user("max", { emailVerified: false });
    expect(await t.query(api.staff.me, { user: max })).toEqual({
      status: "not_staff",
      email: "max@example.com",
      emailVerified: false,
    });
    const message = await expectError(
      t.mutation(api.staff.join, { user: max }),
      "not_staff",
    );
    expect(message).toMatch(/verify your email/i);
    await expectError(t.query(api.tasks.board, { userId: "max" }), "not_staff");
  });

  test("needs an invitation", async () => {
    const { t } = await withStaff();
    await expectError(
      t.mutation(api.staff.join, { user: user("sam") }),
      "not_staff",
    );
  });
});

describe("changing email after joining", () => {
  test("keeps access, and shows the new address once it is verified", async () => {
    const { t, ids } = await withStaff("max");
    const unverified = user("max", {
      email: "new@example.com",
      emailVerified: false,
    });
    const create = (max: typeof unverified) =>
      t.mutation(api.tasks.create, {
        actor: { ...actor("max"), user: max },
        title: "Still here",
      });
    const listed = async () =>
      (await t.query(api.staff.list, { userId: "olivia" })).find(
        (staff) => staff.id === ids.max,
      );

    await create(unverified);
    expect(await listed()).toMatchObject({ email: "max@example.com" });
    await create({ ...unverified, emailVerified: true, name: "Maxine" });
    expect(await listed()).toMatchObject({
      email: "new@example.com",
      name: "Maxine",
    });
  });

  test("gives nothing to whoever gets the old address", async () => {
    const { t } = await withStaff("max");
    await t.mutation(api.staff.join, {
      user: user("max", { email: "new@example.com" }),
    });
    const successor = user("successor", { email: "max@example.com" });
    expect(await t.query(api.staff.me, { user: successor })).toMatchObject({
      status: "not_staff",
    });
    await expectError(
      t.mutation(api.staff.join, { user: successor }),
      "not_staff",
    );
    // The address is free again, so they can be invited like anyone else.
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "member",
    });
    await t.mutation(api.staff.join, { user: successor });
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(3);
  });

  test("doesn't pick up another person's profile", async () => {
    const { t, ids } = await withStaff("max");
    await t.mutation(api.tasks.create, {
      actor: { ...actor("max"), user: user("olivia") },
      title: "Mixed up",
    });
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff.find((one) => one.id === ids.max)?.name).toBe("Max");
  });
});

describe("managing staff", () => {
  test("is for owners", async () => {
    const { t, ids } = await withStaff("max");
    const asMax = { actor: actor("max") };
    await expectError(
      t.mutation(api.staff.add, {
        ...asMax,
        email: "ivy@example.com",
        role: "owner",
      }),
      "not_owner",
    );
    await expectError(
      t.mutation(api.staff.setRole, {
        ...asMax,
        staffId: ids.max,
        role: "owner",
      }),
      "not_owner",
    );
    await expectError(
      t.mutation(api.staff.remove, { ...asMax, staffId: ids.olivia }),
      "not_owner",
    );
  });

  test("refuses an email that is on the list", async () => {
    const { t } = await withStaff("max");
    const add = (email: string) =>
      t.mutation(api.staff.add, { ...asOlivia, email, role: "member" });
    await expectError(add("MAX@example.com"), "conflict");
    await add("ivy@example.com");
    await expectError(add("ivy@example.com"), "conflict");
    await expectError(add("not an email"), "invalid");
  });

  test("changes roles, also of open invitations", async () => {
    const { t, ids } = await withStaff("max");
    const ivy = await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "ivy@example.com",
      role: "member",
    });
    for (const staffId of [ids.max, ivy]) {
      await t.mutation(api.staff.setRole, {
        ...asOlivia,
        staffId,
        role: "owner",
      });
    }
    const staff = await t.query(api.staff.list, { userId: "max" });
    expect(staff.map((one) => [one.name, one.role, one.status])).toEqual([
      ["Max", "owner", "active"],
      ["Olivia", "owner", "active"],
      [null, "owner", "invited"],
    ]);
  });

  test("never leaves the list without an active owner", async () => {
    const { t, ids } = await withStaff("max");
    const demote = (userId: string, staffId: string) =>
      t.mutation(api.staff.setRole, {
        actor: actor(userId),
        staffId,
        role: "member",
      });
    const remove = (userId: string, staffId: string) =>
      t.mutation(api.staff.remove, { actor: actor(userId), staffId });

    // An owner who hasn't joined yet doesn't count.
    await t.mutation(internal.staff.addOwner, { email: "ivy@example.com" });
    await expectError(demote("olivia", ids.olivia), "conflict");
    await expectError(remove("olivia", ids.olivia), "conflict");

    await t.mutation(api.staff.setRole, {
      ...asOlivia,
      staffId: ids.max,
      role: "owner",
    });
    // Two owners removing each other at the same moment.
    const results = await Promise.allSettled([
      remove("olivia", ids.max),
      remove("max", ids.olivia),
    ]);
    expect(results.filter((one) => one.status === "fulfilled")).toHaveLength(1);
  });

  test("withdraws an invitation", async () => {
    const { t } = await withStaff();
    const staffId = await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "member",
    });
    await t.mutation(api.staff.remove, { ...asOlivia, staffId });
    await expectError(
      t.mutation(api.staff.join, { user: user("max") }),
      "not_staff",
    );
  });

  test("gives a clean error for ids that don't belong to staff", async () => {
    const { t, ids } = await withStaff("max");
    const { id: taskId } = await t.mutation(api.tasks.create, {
      ...asOlivia,
      title: "A task",
    });
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
    for (const staffId of ["nonsense", "", taskId, ids.max]) {
      await expectError(
        t.mutation(api.staff.remove, { ...asOlivia, staffId }),
        "not_found",
      );
    }
  });

  test("stops at the limit", async () => {
    const { t } = await withStaff();
    await t.run(async (ctx) => {
      for (let i = 1; i < LIMITS.staff; i++) {
        await ctx.db.insert("staff", {
          status: "invited",
          email: `${i}@example.com`,
          role: "member",
        });
      }
    });
    await expectError(
      t.mutation(api.staff.add, {
        ...asOlivia,
        email: "one-more@example.com",
        role: "member",
      }),
      "conflict",
    );
  });
});

describe("someone who was removed", () => {
  test("loses access at once, and their name stays on their work", async () => {
    const { t, ids } = await withStaff("max");
    const { id: taskId } = await t.mutation(api.tasks.create, {
      actor: actor("max"),
      title: "Max's task",
      assigneeId: ids.max,
    });
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });

    await expectError(t.query(api.tasks.board, { userId: "max" }), "not_staff");
    await expectError(
      t.mutation(api.comments.add, { actor: actor("max"), taskId, body: "Hi" }),
      "not_staff",
    );
    expect(await t.query(api.staff.me, { user: user("max") })).toMatchObject({
      status: "not_staff",
    });
    // The old invitation can't be used a second time.
    await expectError(
      t.mutation(api.staff.join, { user: user("max") }),
      "not_staff",
    );
    expect(
      await t.query(api.tasks.get, { userId: "olivia", number: 1 }),
    ).toMatchObject({
      createdBy: { name: "Max", removed: true },
      assignee: { name: "Max", removed: true },
    });
  });

  test("gets their old work back when invited again", async () => {
    const { t, ids } = await withStaff("max");
    const { id: taskId } = await t.mutation(api.tasks.create, {
      actor: actor("max"),
      title: "Max's task",
    });
    const commentId = await t.mutation(api.comments.add, {
      actor: actor("max"),
      taskId,
      body: "Mine",
    });
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "owner",
    });
    await t.mutation(api.staff.join, { user: user("max") });

    const staff = await t.query(api.staff.list, { userId: "max" });
    expect(staff).toHaveLength(2);
    expect(staff[0]).toMatchObject({ id: ids.max, role: "owner" });
    await t.mutation(api.comments.edit, {
      actor: actor("max"),
      commentId,
      body: "Still mine",
    });
  });
});

import { afterEach, describe, expect, test, vi } from "vitest";
import { LIMITS } from "../shared.js";
import { api, internal } from "./_generated/api.js";
import schema from "./schema.js";
import {
  actor,
  expectError,
  initConvexTest,
  user,
  withStaff,
} from "./setup.test.js";

const asOlivia = { actor: actor("olivia") };

afterEach(() => {
  vi.useRealTimers();
});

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
    expect(await t.query(api.staff.me, { user: user("olivia") })).toMatchObject(
      { status: "active" },
    );
    // Her next change clears up the invitation she has no use for.
    await t.mutation(api.tasks.create, {
      actor: { ...actor("olivia"), user: user("olivia") },
      title: "Still here",
    });
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff).toMatchObject([
      { status: "active", role: "owner", name: "Olivia" },
    ]);
  });

  test("can be someone who is a member already, once they accept", async () => {
    const { t, ids } = await withStaff("max");
    const message = await t.mutation(internal.staff.addOwner, {
      email: "max@example.com",
    });
    expect(message).toMatch(/already on the staff list as a member/);
    expect(await t.query(api.staff.me, { user: user("max") })).toMatchObject({
      status: "invited",
      role: "owner",
    });
    await t.mutation(api.staff.join, { user: user("max") });
    expect(await t.query(api.staff.me, { user: user("max") })).toMatchObject({
      status: "active",
      staff: { id: ids.max, role: "owner" },
    });
    expect(await t.query(api.staff.list, { userId: "max" })).toHaveLength(2);
  });

  test("gets back in with the same email and a new user id", async () => {
    const { t, ids } = await withStaff();
    const recreated = user("new-olivia", { email: "olivia@example.com" });
    const message = await t.mutation(internal.staff.addOwner, {
      email: "olivia@example.com",
    });
    expect(message).toMatch(/is invited as an owner.*already on the staff/);
    await t.mutation(api.staff.join, { user: recreated });
    const staff = await t.query(api.staff.list, { userId: "new-olivia" });
    expect(staff).toMatchObject([
      { status: "active", role: "owner", email: "olivia@example.com" },
      { status: "active", role: "owner", email: "olivia@example.com" },
    ]);
    // The old entry can go, now that there is another owner.
    await t.mutation(api.staff.remove, {
      actor: actor("new-olivia"),
      staffId: ids.olivia,
    });
    expect(await t.query(api.staff.me, { user: recreated })).toMatchObject({
      status: "active",
      staff: { role: "owner" },
    });
  });

  test("is whoever has the address now, not who had it before", async () => {
    const { t, ids } = await withStaff("max");
    // Max moved to another address, and the staff list hasn't heard yet.
    const max = user("max", { email: "new@example.com" });
    await t.mutation(internal.staff.addOwner, { email: "max@example.com" });
    expect(await t.query(api.staff.me, { user: max })).toMatchObject({
      status: "active",
      staff: { id: ids.max, role: "member" },
    });
    const successor = user("successor", { email: "max@example.com" });
    await t.mutation(api.staff.join, { user: successor });
    expect(await t.query(api.staff.me, { user: successor })).toMatchObject({
      status: "active",
      staff: { role: "owner" },
    });
    expect(await t.query(api.staff.me, { user: max })).toMatchObject({
      status: "active",
      staff: { id: ids.max, role: "member" },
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

  test("never shows an unverified address, not even as a name", async () => {
    const { t, ids } = await withStaff("max");
    const save = (changes: Parameters<typeof user>[1]) =>
      t.mutation(api.tasks.create, {
        actor: {
          ...actor("max"),
          user: user("max", { name: " ", ...changes }),
        },
        title: "By Max",
      });
    const listed = async () =>
      (await t.query(api.staff.list, { userId: "olivia" })).find(
        (staff) => staff.id === ids.max,
      );
    const unverified = { email: "olivia@example.com", emailVerified: false };
    await save(unverified);
    expect(await listed()).toMatchObject({
      name: "Max",
      email: "max@example.com",
    });
    await save({ email: "Max2@example.com" });
    expect(await listed()).toMatchObject({ name: "max2@example.com" });
    await save(unverified);
    expect(await listed()).toMatchObject({ name: "max2@example.com" });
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

describe("names and pictures", () => {
  test("that are too big never stop anyone, and never reach a card", async () => {
    const { t } = await withStaff();
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "max@example.com",
      role: "member",
    });
    const max = (image: string, name = "Max") => user("max", { image, name });
    const saved = async (person: ReturnType<typeof user>) => {
      const { number } = await t.mutation(api.tasks.create, {
        actor: { ...actor("max"), user: person },
        title: "By Max",
      });
      const task = await t.query(api.tasks.get, { userId: "max", number });
      return task!.createdBy;
    };
    await t.mutation(api.staff.join, {
      user: max(`data:image/png;base64,${"A".repeat(100_000)}`),
    });
    expect((await t.query(api.staff.list, { userId: "max" }))[0].image).toBe(
      null,
    );

    const picture = "https://example.com/max.png";
    expect(await saved(max(picture))).toMatchObject({ image: picture });
    expect(await saved(max(" DATA:image/png;base64,AAAA"))).toMatchObject({
      image: null,
    });
    const long = `https://example.com/${"x".repeat(LIMITS.image)}`;
    const person = await saved(max(long, "\u{1F98A}".repeat(LIMITS.name + 1)));
    expect(person.image).toBeNull();
    expect(person.name).toBe("\u{1F98A}".repeat(LIMITS.name));
  });
});

describe("someone who was removed", () => {
  test("can't come back through an invitation from before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const inviteAndRemove = async (accountIsListed: boolean) => {
      const { t, ids } = await withStaff("max");
      // Max has a new address, which Olivia invites without knowing it's his.
      const max = user("max", { email: "new@example.com" });
      await t.mutation(api.staff.add, {
        ...asOlivia,
        email: "new@example.com",
        role: "owner",
      });
      if (accountIsListed) {
        await t.mutation(api.tasks.create, {
          actor: { ...actor("max"), user: max },
          title: "Now listed as new@",
        });
      }
      vi.advanceTimersByTime(1000);
      await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
      expect(await t.query(api.staff.me, { user: max })).toMatchObject({
        status: "not_staff",
      });
      await expectError(t.mutation(api.staff.join, { user: max }), "not_staff");
      return { t, max };
    };
    const { t } = await inviteAndRemove(true);
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(1);

    // With the address unlisted, the invitation stays for anyone else.
    const unlisted = await inviteAndRemove(false);
    await unlisted.t.mutation(api.staff.join, {
      user: user("ivy", { email: "new@example.com" }),
    });
  });

  test("leaves no invitation behind for an address in use", async () => {
    const { t } = await withStaff("max");
    const max = user("max", { email: "new@example.com" });
    await t.mutation(api.staff.add, {
      ...asOlivia,
      email: "new@example.com",
      role: "member",
    });
    await t.mutation(api.tasks.create, {
      actor: { ...actor("max"), user: max },
      title: "Now listed as new@",
    });
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff.map((one) => [one.email, one.status])).toEqual([
      ["new@example.com", "active"],
      ["olivia@example.com", "active"],
    ]);
  });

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

describe("the app ending someone's access", () => {
  test("takes them off the list, and does nothing for others", async () => {
    const { t } = await withStaff("max");
    await t.mutation(api.staff.endAccess, { userId: "max" });
    // Again, and someone who never was on staff.
    await t.mutation(api.staff.endAccess, { userId: "max" });
    await t.mutation(api.staff.endAccess, { userId: "sam" });
    await expectError(t.query(api.tasks.board, { userId: "max" }), "not_staff");
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff.map((one) => one.name)).toEqual(["Olivia"]);
  });

  test("goes for the last owner too, who can be invited again", async () => {
    const { t } = await withStaff("max");
    await t.mutation(api.staff.endAccess, { userId: "olivia" });
    const staff = await t.query(api.staff.list, { userId: "max" });
    expect(staff.map((one) => one.name)).toEqual(["Max"]);
    await t.mutation(internal.staff.addOwner, { email: "olivia@example.com" });
    await t.mutation(api.staff.join, { user: user("olivia") });
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(2);
  });

  test("leaves the last owner a way back in, also by an address invited before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { t } = await withStaff();
    // She has a new address, which the staff list hasn't heard of.
    const olivia = user("olivia", { email: "new@example.com" });
    const addOwner = () =>
      t.mutation(internal.staff.addOwner, { email: "new@example.com" });
    await addOwner();
    vi.advanceTimersByTime(1000);
    await t.mutation(api.staff.endAccess, { userId: "olivia" });
    await expectError(
      t.mutation(api.staff.join, { user: olivia }),
      "not_staff",
    );
    vi.advanceTimersByTime(1000);
    await addOwner();
    await t.mutation(api.staff.join, { user: olivia });
    expect(await t.query(api.staff.list, { userId: "olivia" })).toMatchObject([
      { status: "active", role: "owner", email: "new@example.com" },
    ]);
  });

  test("says when the id is unknown, and when their address is still listed", async () => {
    const { t } = await withStaff("max");
    const end = (userId: string, email?: string) =>
      t.mutation(api.staff.endAccess, { userId, email });
    // The app got the id wrong, so Max can still get in.
    expect(await end("provider|max", "Max@Example.com")).toEqual({
      found: false,
      emailStillListed: true,
    });
    await t.query(api.tasks.board, { userId: "max" });
    expect(await end("provider|max")).toEqual({
      found: false,
      emailStillListed: false,
    });
    const ended = { found: true, emailStillListed: false };
    expect(await end("max", "max@example.com")).toEqual(ended);
    expect(await end("max", "max@example.com")).toEqual(ended);
  });

  const picture = "https://example.com/max.png";
  /** Max, with a picture and a task, and whatever his account says else. */
  async function withMax(changes: Parameters<typeof user>[1] = {}) {
    const { t, ids } = await withStaff("max");
    const max = user("max", { image: picture, ...changes });
    await t.mutation(api.tasks.create, {
      actor: { ...actor("max"), user: max },
      title: "By Max",
    });
    return { t, ids, max };
  }
  type T = Awaited<ReturnType<typeof withStaff>>["t"];
  /** Everything that any table of the component has. */
  const everything = (t: T) =>
    t.run(async (ctx) => {
      const tables = Object.keys(
        schema.tables,
      ) as (keyof typeof schema.tables)[];
      const rows = await Promise.all(
        tables.map((table) => ctx.db.query(table).take(1000)),
      );
      const scheduled = await ctx.db.system
        .query("_scheduled_functions")
        .take(100);
      return JSON.stringify([rows, scheduled]);
    });
  const invite = (t: T, email: string) =>
    t.mutation(api.staff.add, { ...asOlivia, email, role: "member" });
  const history = async (t: T) => {
    const { page } = await t.query(api.staff.changes, {
      userId: "olivia",
      paginationOpts: { numItems: 50, cursor: null },
    });
    return page.map(({ type, by, name, email }) => [
      by?.name,
      type,
      name,
      email,
    ]);
  };
  const authorOfTask = async (t: T) =>
    (await t.query(api.tasks.get, { userId: "olivia", number: 1 }))!.createdBy;

  test("leaves their address and picture nowhere, and their name on their work", async () => {
    const { t, ids } = await withMax();
    expect(await everything(t)).toContain("max@example.com");
    expect(await everything(t)).toContain(picture);
    await t.mutation(api.staff.setRole, {
      ...asOlivia,
      staffId: ids.max,
      role: "owner",
    });
    await t.mutation(api.staff.endAccess, { userId: "max" });
    const left = await everything(t);
    expect(left).not.toContain("max@");
    expect(left).not.toContain(picture);
    expect(await authorOfTask(t)).toMatchObject({
      name: "Max",
      image: null,
      removed: true,
    });
    expect((await history(t)).slice(0, 4)).toEqual([
      [undefined, "removed", "Max", null],
      ["Olivia", "role_changed", "Max", null],
      ["Max", "joined", "Max", null],
      ["Olivia", "invited", "Max", null],
    ]);
  });

  test("does the same for someone an owner removed before", async () => {
    const { t, ids } = await withMax();
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
    // Invited since, and one that was taken back before that.
    const withdrawn = await invite(t, "max@example.com");
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: withdrawn });
    await invite(t, "max@example.com");
    expect(await everything(t)).toContain("max@example.com");

    await t.mutation(api.staff.endAccess, { userId: "max" });
    const left = await everything(t);
    expect(left).not.toContain("max@");
    expect(left).not.toContain(picture);
    expect((await history(t)).slice(0, 5)).toEqual([
      [undefined, "withdrawn", "Max", null],
      ["Olivia", "invited", "Max", null],
      ["Olivia", "withdrawn", null, null],
      ["Olivia", "invited", null, null],
      ["Olivia", "removed", "Max", null],
    ]);
    expect(await t.query(api.staff.list, { userId: "olivia" })).toHaveLength(1);
    await expectError(
      t.mutation(api.staff.join, { user: user("max") }),
      "not_staff",
    );
  });

  test("finds what else has their address, when the app gives it", async () => {
    const { t } = await withMax();
    // An invitation they never accepted, and Sam who they aren't.
    await invite(t, "ivy@example.com");
    await invite(t, "sam@example.com");
    await t.mutation(api.staff.endAccess, { userId: "ivy" });
    expect(await everything(t)).toContain("ivy@example.com");
    await t.mutation(api.staff.endAccess, {
      userId: "ivy",
      email: "Ivy@Example.com",
    });
    expect(await everything(t)).not.toContain("ivy@");
    expect((await history(t))[0]).toEqual([undefined, "withdrawn", null, null]);

    // Max has a new address since, that the staff list hasn't heard of.
    await invite(t, "new@example.com");
    await t.mutation(api.staff.endAccess, {
      userId: "max",
      email: "new@example.com",
    });
    const left = await everything(t);
    expect(left).not.toContain("max@");
    expect(left).not.toContain("new@");
    const staff = await t.query(api.staff.list, { userId: "olivia" });
    expect(staff.map((one) => one.email)).toEqual([
      "olivia@example.com",
      "sam@example.com",
    ]);
  });

  test("goes for older accounts with the address, not for one in use", async () => {
    const { t, ids } = await withMax();
    const second = user("second", { email: "max@example.com", name: "Max 2" });
    await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
    await invite(t, "max@example.com");
    await t.mutation(api.staff.join, { user: second });
    // The app deletes the old account first.
    await t.mutation(api.staff.endAccess, { userId: "max" });
    expect(await t.query(api.staff.me, { user: second })).toMatchObject({
      status: "active",
      staff: { email: "max@example.com" },
    });
    await t.mutation(api.staff.endAccess, { userId: "second" });
    expect(await everything(t)).not.toContain("max@");

    const other = await withMax();
    await other.t.mutation(api.staff.remove, {
      ...asOlivia,
      staffId: other.ids.max,
    });
    await invite(other.t, "max@example.com");
    await other.t.mutation(api.staff.join, { user: second });
    await other.t.mutation(api.staff.endAccess, { userId: "second" });
    const left = await everything(other.t);
    expect(left).not.toContain("max@");
    expect(left).not.toContain(picture);
  });

  test.each(["", "Max@Example.com", "Max <max@example.com>"])(
    "replaces a name that has an address in it: %j",
    async (name) => {
      const { t } = await withMax({ name });
      await t.mutation(api.staff.endAccess, { userId: "max" });
      expect((await everything(t)).toLowerCase()).not.toContain("max@");
      expect((await authorOfTask(t)).name).toBe("Former staff member");
    },
  );

  test("takes the name too, when the app says so, also later", async () => {
    const { t } = await withMax({ name: "Maximilian" });
    await t.mutation(api.staff.endAccess, { userId: "max" });
    expect((await authorOfTask(t)).name).toBe("Maximilian");
    await t.mutation(api.staff.endAccess, { userId: "max", forgetName: true });
    expect(await everything(t)).not.toContain("Maximilian");
    expect((await authorOfTask(t)).name).toBe("Former staff member");
    expect((await history(t))[0]).toEqual([undefined, "removed", null, null]);
  });

  test("lets someone who was blocked come back to their work", async () => {
    const { t, ids, max } = await withMax();
    await t.mutation(api.staff.endAccess, { userId: "max", forgetName: true });
    await expectError(t.mutation(api.staff.join, { user: max }), "not_staff");
    await invite(t, "max@example.com");
    await t.mutation(api.staff.join, { user: max });
    expect(await t.query(api.staff.me, { user: max })).toEqual({
      status: "active",
      staff: {
        id: ids.max,
        status: "active",
        role: "member",
        email: "max@example.com",
        name: "Max",
        image: picture,
      },
    });
    expect(await authorOfTask(t)).toMatchObject({
      name: "Max",
      image: picture,
    });
  });

  test("goes on when an address is in very many places", async () => {
    vi.useFakeTimers();
    const { t } = await withMax();
    await t.run(async (ctx) => {
      for (let n = 0; n < 250; n++) {
        await ctx.db.insert("staff", {
          status: "removed",
          email: "max@example.com",
          role: "member",
        });
      }
    });
    await t.mutation(api.staff.endAccess, { userId: "max" });
    expect(await everything(t)).toContain("max@");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await everything(t)).not.toContain("max@");
  });
});

test("owners can see who gave and took away access", async () => {
  const { t, ids } = await withStaff("max", "sam");
  const setRole = (role: "owner" | "member") =>
    t.mutation(api.staff.setRole, { ...asOlivia, staffId: ids.max, role });
  await setRole("owner");
  await setRole("owner"); // changes nothing
  const staffId = await t.mutation(api.staff.add, {
    ...asOlivia,
    email: "ivy@example.com",
    role: "member",
  });
  await t.mutation(api.staff.remove, { actor: actor("max"), staffId });
  await t.mutation(api.staff.remove, { ...asOlivia, staffId: ids.max });
  await t.mutation(api.staff.endAccess, { userId: "sam" });

  const list = (userId: string) =>
    t.query(api.staff.changes, {
      userId,
      paginationOpts: { numItems: 50, cursor: null },
    });
  const { page } = await list("olivia");
  // Max can call himself Olivia, but not have her address.
  expect(
    page.map((one) => one.by && [one.by.name, one.by.email]).slice(0, 4),
  ).toEqual([
    null,
    ["Olivia", "olivia@example.com"],
    ["Max", "max@example.com"],
    ["Olivia", "olivia@example.com"],
  ]);
  expect(
    page.map((one) => [one.by?.name, one.type, one.name, one.email, one.role]),
  ).toEqual([
    [undefined, "removed", "Sam", null, "member"],
    ["Olivia", "removed", "Max", "max@example.com", "owner"],
    ["Max", "withdrawn", null, "ivy@example.com", "member"],
    ["Olivia", "invited", null, "ivy@example.com", "member"],
    ["Olivia", "role_changed", "Max", "max@example.com", "owner"],
    ["Sam", "joined", "Sam", null, "member"],
    ["Olivia", "invited", "Sam", null, "member"],
    ["Max", "joined", "Max", "max@example.com", "member"],
    ["Olivia", "invited", "Max", "max@example.com", "member"],
    ["Olivia", "joined", "Olivia", "olivia@example.com", "owner"],
    [undefined, "invited", "Olivia", "olivia@example.com", "owner"],
  ]);

  const member = await withStaff("max");
  await expectError(
    member.t.query(api.staff.changes, {
      userId: "max",
      paginationOpts: { numItems: 50, cursor: null },
    }),
    "not_owner",
  );
});

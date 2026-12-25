import { defineTestApp } from "convex-test";
import {
  defineSchema,
  defineTable,
  type DataModelFromSchemaDefinition,
  type GenericQueryCtx,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import { describe, expect, expectTypeOf, test } from "vitest";
import type { internal } from "../component/_generated/api.js";
import type { ComponentApi } from "../component/_generated/component.js";
import componentTest from "../test.js";
import {
  createBackOffice,
  type BackOfficeApi,
  type ErrorCode,
  type Me,
  type Rule,
  type Schedule,
  type Task,
  type TimelineEntry,
} from "./index.js";

const schema = defineSchema({
  people: defineTable({
    login: v.string(),
    name: v.string(),
    email: v.string(),
    emailVerified: v.boolean(),
  }).index("by_login", ["login"]),
});
type AppQueryCtx = GenericQueryCtx<
  DataModelFromSchemaDefinition<typeof schema>
>;

// An app that keeps its people in a table of its own, to check that `getUser`
// gets the app's database in queries and in mutations.
const app = defineTestApp({
  schema,
  components: { backOffice: componentTest },
});

const backOffice = createBackOffice(app.components.backOffice, {
  getUser: async (ctx: AppQueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const person = await ctx.db
      .query("people")
      .withIndex("by_login", (q) => q.eq("login", identity.subject))
      .unique();
    // The whole document, extra fields and all, as many apps would do.
    return person && { ...person, id: person._id };
  },
});

const { api, createTest } = app.defineModules({ backOffice });

// Internal, so it isn't in the component's typed API. A real deployment only
// lets the command line call it.
const { addOwner } = (app.components.backOffice as unknown as typeof internal)
  .staff;

const VERIFIED = ["olivia", "max", "ivy", "sam"];

/** Olivia owns the Back Office, Max is a member and Ivy is invited. */
async function start() {
  const t = createTest();
  await t.run(async (ctx) => {
    for (const login of [...VERIFIED, "uma"]) {
      await ctx.db.insert("people", {
        login,
        name: login,
        email: `${login}@example.com`,
        emailVerified: VERIFIED.includes(login),
      });
    }
  });
  const as = (subject: string) => t.withIdentity({ subject });
  await t.mutation(addOwner, { email: "olivia@example.com" });
  await as("olivia").mutation(api.backOffice.join, {});
  for (const login of ["max", "ivy", "uma"]) {
    await as("olivia").mutation(api.backOffice.addStaff, {
      email: `${login}@example.com`,
      role: "member",
    });
  }
  await as("max").mutation(api.backOffice.join, {});
  return { t, as };
}

async function errorCode(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  if (!(error instanceof ConvexError)) return error;
  return (error.data as { code: ErrorCode }).code;
}

type Caller = Pick<ReturnType<typeof createTest>, "query" | "mutation">;
const paginationOpts = { numItems: 5, cursor: null };
const id = "any";
const rule: Rule = {
  unit: "day",
  interval: 1,
  time: "09:00",
  startDate: "2027-01-04",
  endDate: null,
};

// Every staff function, with arguments that pass validation.
const staffFunctions: Record<string, (t: Caller) => Promise<unknown>> = {
  listStaff: (t) => t.query(api.backOffice.listStaff, {}),
  addStaff: (t) =>
    t.mutation(api.backOffice.addStaff, {
      email: "new@example.com",
      role: "owner",
    }),
  setStaffRole: (t) =>
    t.mutation(api.backOffice.setStaffRole, { staffId: id, role: "owner" }),
  removeStaff: (t) => t.mutation(api.backOffice.removeStaff, { staffId: id }),
  getSettings: (t) => t.query(api.backOffice.getSettings, {}),
  setTimeZone: (t) =>
    t.mutation(api.backOffice.setTimeZone, { timeZone: "Europe/Paris" }),
  getBoard: (t) => t.query(api.backOffice.getBoard, {}),
  listColumn: (t) =>
    t.query(api.backOffice.listColumn, { status: "done", paginationOpts }),
  listArchived: (t) => t.query(api.backOffice.listArchived, { paginationOpts }),
  searchTasks: (t) => t.query(api.backOffice.searchTasks, { text: "x" }),
  getTask: (t) => t.query(api.backOffice.getTask, { number: 1 }),
  listTimeline: (t) =>
    t.query(api.backOffice.listTimeline, { taskId: id, paginationOpts }),
  createTask: (t) => t.mutation(api.backOffice.createTask, { title: "x" }),
  updateTask: (t) => t.mutation(api.backOffice.updateTask, { taskId: id }),
  moveTask: (t) =>
    t.mutation(api.backOffice.moveTask, { taskId: id, status: "done" }),
  archiveTask: (t) => t.mutation(api.backOffice.archiveTask, { taskId: id }),
  restoreTask: (t) => t.mutation(api.backOffice.restoreTask, { taskId: id }),
  listSchedules: (t) => t.query(api.backOffice.listSchedules, {}),
  listEndedSchedules: (t) =>
    t.query(api.backOffice.listEndedSchedules, { paginationOpts }),
  getSchedule: (t) => t.query(api.backOffice.getSchedule, { scheduleId: id }),
  listScheduleTasks: (t) =>
    t.query(api.backOffice.listScheduleTasks, {
      scheduleId: id,
      paginationOpts,
    }),
  createSchedule: (t) =>
    t.mutation(api.backOffice.createSchedule, { title: "x", rule }),
  updateSchedule: (t) =>
    t.mutation(api.backOffice.updateSchedule, { scheduleId: id }),
  pauseSchedule: (t) =>
    t.mutation(api.backOffice.pauseSchedule, { scheduleId: id }),
  resumeSchedule: (t) =>
    t.mutation(api.backOffice.resumeSchedule, { scheduleId: id }),
  endSchedule: (t) =>
    t.mutation(api.backOffice.endSchedule, { scheduleId: id }),
  getCalendar: (t) =>
    t.query(api.backOffice.getCalendar, { from: 0, to: 1, now: 0 }),
  addComment: (t) =>
    t.mutation(api.backOffice.addComment, { taskId: id, body: "x" }),
  editComment: (t) =>
    t.mutation(api.backOffice.editComment, { commentId: id, body: "x" }),
  deleteComment: (t) =>
    t.mutation(api.backOffice.deleteComment, { commentId: id }),
};

describe("access", () => {
  test("the list above has every function except me and join", () => {
    expect(["me", "join", ...Object.keys(staffFunctions)].sort()).toEqual(
      Object.keys(backOffice).sort(),
    );
  });

  test.each(Object.entries(staffFunctions))(
    "%s refuses everyone who isn't active staff",
    async (_name, call) => {
      const { t, as } = await start();
      expect(await errorCode(call(t))).toBe("signed_out");
      for (const stranger of ["sam", "ivy", "uma"]) {
        expect(await errorCode(call(as(stranger)))).toBe("not_staff");
      }

      const staff = await as("olivia").query(api.backOffice.listStaff, {});
      const max = staff.find((one) => one.name === "max")!;
      expect(await errorCode(call(as("max")))).not.toBe("not_staff");
      await as("olivia").mutation(api.backOffice.removeStaff, {
        staffId: max.id,
      });
      expect(await errorCode(call(as("max")))).toBe("not_staff");
    },
  );

  test("only owners manage staff and settings", async () => {
    const { as } = await start();
    for (const name of [
      "addStaff",
      "setStaffRole",
      "removeStaff",
      "setTimeZone",
    ]) {
      expect(await errorCode(staffFunctions[name](as("max")))).toBe(
        "not_owner",
      );
    }
  });

  test("a browser can't choose who is acting, or how", async () => {
    const { as } = await start();
    const forged = [
      { via: "mcp" },
      { userId: "olivia" },
      { actor: { userId: "olivia", via: "mcp" } },
    ];
    for (const extra of forged) {
      await expect(
        as("max").mutation(api.backOffice.createTask, {
          title: "Forged",
          ...extra,
        } as { title: string }),
      ).rejects.toThrow();
    }
    const { id: taskId } = await as("max").mutation(api.backOffice.createTask, {
      title: "Honest",
    });
    const { page } = await as("max").query(api.backOffice.listTimeline, {
      taskId,
      paginationOpts,
    });
    expect(page).toMatchObject([{ by: { name: "max" }, via: "app" }]);
  });
});

describe("me and join", () => {
  test("me tells the four situations apart", async () => {
    const { t, as } = await start();
    const me = (who: Caller) => who.query(api.backOffice.me, {});
    expect(await me(t)).toEqual({ status: "signed_out" });
    expect(await me(as("sam"))).toEqual({
      status: "not_staff",
      email: "sam@example.com",
      emailVerified: true,
    });
    // Uma is invited, but only finds out once her email is verified.
    expect(await me(as("uma"))).toEqual({
      status: "not_staff",
      email: "uma@example.com",
      emailVerified: false,
    });
    expect(await me(as("ivy"))).toEqual({
      status: "invited",
      email: "ivy@example.com",
      role: "member",
    });
    expect(await me(as("max"))).toMatchObject({
      status: "active",
      staff: { name: "max", role: "member", image: null },
    });
  });

  test("join needs a session, a verified email and an invitation", async () => {
    const { t, as } = await start();
    const join = (who: Caller) => who.mutation(api.backOffice.join, {});
    expect(await errorCode(join(t))).toBe("signed_out");
    expect(await errorCode(join(as("sam")))).toBe("not_staff");
    expect(await errorCode(join(as("uma")))).toBe("not_staff");
    await join(as("ivy"));
    await join(as("ivy"));
    expect(await as("ivy").query(api.backOffice.getBoard, {})).toHaveLength(4);
  });

  test("an email change after joining changes nothing about access", async () => {
    const { t, as } = await start();
    await t.run(async (ctx) => {
      const byLogin = (login: string) =>
        ctx.db
          .query("people")
          .withIndex("by_login", (q) => q.eq("login", login))
          .unique();
      await ctx.db.patch("people", (await byLogin("max"))!._id, {
        email: "elsewhere@example.com",
      });
      await ctx.db.patch("people", (await byLogin("sam"))!._id, {
        email: "max@example.com",
      });
    });
    expect(await as("max").query(api.backOffice.getBoard, {})).toHaveLength(4);
    expect(await errorCode(as("sam").mutation(api.backOffice.join, {}))).toBe(
      "not_staff",
    );
    // Max's next change brings the staff list up to date.
    await as("max").mutation(api.backOffice.createTask, { title: "Hello" });
    const staff = await as("max").query(api.backOffice.listStaff, {});
    expect(staff.find((one) => one.name === "max")?.email).toBe(
      "elsewhere@example.com",
    );
  });
});

test("a task from start to finish", async () => {
  const { as } = await start();
  const max = as("max");
  const { id: taskId, number } = await max.mutation(api.backOffice.createTask, {
    title: "Ship it",
    labels: ["launch"],
  });
  const commentId = await as("olivia").mutation(api.backOffice.addComment, {
    taskId,
    body: "Go ahead",
  });
  expect(
    await errorCode(
      max.mutation(api.backOffice.editComment, { commentId, body: "No" }),
    ),
  ).toBe("not_author");
  await max.mutation(api.backOffice.moveTask, { taskId, status: "done" });
  await max.mutation(api.backOffice.archiveTask, { taskId });
  const archive = await max.query(api.backOffice.listArchived, {
    paginationOpts,
  });
  expect(archive.page.map((task) => task.number)).toEqual([number]);
  expect(
    (await max.query(api.backOffice.getBoard, {})).flatMap(
      (column) => column.tasks,
    ),
  ).toEqual([]);
});

test("a schedule from start to finish", async () => {
  const { as } = await start();
  const max = as("max");
  await as("olivia").mutation(api.backOffice.setTimeZone, {
    timeZone: "Europe/Paris",
  });
  expect(await max.query(api.backOffice.getSettings, {})).toEqual({
    timeZone: "Europe/Paris",
    isTimeZoneSet: true,
  });
  const scheduleId = await max.mutation(api.backOffice.createSchedule, {
    title: "Water the plants",
    rule,
  });
  const [{ task }] = await max.query(api.backOffice.listSchedules, {});
  const now = Date.now();
  const calendar = await max.query(api.backOffice.getCalendar, {
    from: task!.startAt,
    to: task!.startAt + 3 * 24 * 60 * 60 * 1000,
    now,
  });
  expect(calendar.tasks.map((one) => one.id)).toEqual([task!.id]);
  expect(calendar.occurrences).toHaveLength(2);
  await max.mutation(api.backOffice.endSchedule, { scheduleId });
  const { page } = await max.query(api.backOffice.listEndedSchedules, {
    paginationOpts,
  });
  expect(page).toMatchObject([{ id: scheduleId, status: "ended", task: null }]);
});

test("apps get full types", () => {
  expectTypeOf(app.components.backOffice).toEqualTypeOf<
    ComponentApi<"backOffice">
  >();
  expectTypeOf(api.backOffice).toExtend<BackOfficeApi>();
  type Functions = typeof api.backOffice;
  expectTypeOf<Functions["me"]["_returnType"]>().toEqualTypeOf<Me>();
  expectTypeOf<
    Functions["getTask"]["_returnType"]
  >().toEqualTypeOf<Task | null>();
  expectTypeOf<
    Functions["getSchedule"]["_returnType"]
  >().toEqualTypeOf<Schedule | null>();
  expectTypeOf<
    Functions["createSchedule"]["_args"]["rule"]
  >().toEqualTypeOf<Rule>();
  expectTypeOf<Functions["getTask"]["_args"]>().toEqualTypeOf<{
    number: number;
  }>();
  expectTypeOf<
    Functions["listTimeline"]["_returnType"]["page"][number]
  >().toEqualTypeOf<TimelineEntry>();
  expectTypeOf<Functions["moveTask"]["_args"]>().toEqualTypeOf<{
    taskId: string;
    status: "open" | "in_progress" | "needs_you" | "done";
    afterTaskId?: string | null;
  }>();
});

/// <reference types="vite/client" />
import { defineTestApp } from "convex-test";
import {
  defineSchema,
  defineTable,
  type DataModelFromSchemaDefinition,
  type GenericActionCtx,
  type GenericQueryCtx,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  test,
  vi,
} from "vitest";
import guide from "../../docs/install.md?raw";
import type { internal } from "../component/_generated/api.js";
import type { ComponentApi } from "../component/_generated/component.js";
import componentTest from "../test.js";
import {
  createBackOffice,
  type BackOfficeApi,
  type ErrorCode,
  type FileContent,
  type LibraryFile,
  type Me,
  type Rule,
  type Schedule,
  type Task,
  type Template,
  type TimelineEntry,
} from "./index.js";

const schema = defineSchema({
  people: defineTable({
    login: v.string(),
    name: v.string(),
    email: v.string(),
    emailVerified: v.boolean(),
    signedInLongAgo: v.optional(v.boolean()),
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

async function signedInPerson(ctx: AppQueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("people")
    .withIndex("by_login", (q) => q.eq("login", identity.subject))
    .unique();
}

/** What `beforeGivingAccess` throws below. */
let refusal: unknown = new ConvexError("Sign in again.");

const backOffice = createBackOffice(app.components.backOffice, {
  name: "Acme Back Office",
  appUrl: "https://acme.example/",
  basePath: "/backoffice/",
  mcp: { siteUrl: "https://api.acme.example" },
  beforeGivingAccess: async (ctx: AppQueryCtx) => {
    const person = await signedInPerson(ctx);
    if (person?.signedInLongAgo) throw refusal;
  },
  getUser: async (ctx: AppQueryCtx) => {
    const person = await signedInPerson(ctx);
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

// GitHub isn't asked anything here.
const fetched = vi.fn<(url: string) => Promise<Response>>();
beforeEach(() => {
  fetched.mockReset().mockResolvedValue(new Response("", { status: 404 }));
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function errorCode(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (error: unknown) => error,
  );
  if (!(error instanceof ConvexError)) return error;
  return (error.data as { code: ErrorCode }).code;
}

type Caller = Pick<
  ReturnType<typeof createTest>,
  "query" | "mutation" | "action"
>;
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
  listStaffChanges: (t) =>
    t.query(api.backOffice.listStaffChanges, { paginationOpts }),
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
  listTemplates: (t) => t.query(api.backOffice.listTemplates, {}),
  getTemplate: (t) => t.query(api.backOffice.getTemplate, { templateId: id }),
  createTemplate: (t) =>
    t.mutation(api.backOffice.createTemplate, { title: "x" }),
  updateTemplate: (t) =>
    t.mutation(api.backOffice.updateTemplate, { templateId: id }),
  deleteTemplate: (t) =>
    t.mutation(api.backOffice.deleteTemplate, { templateId: id }),
  listPublicTemplates: (t) => t.query(api.backOffice.listPublicTemplates, {}),
  getPublicTemplate: (t) => t.query(api.backOffice.getPublicTemplate, { id }),
  refreshPublicTemplates: (t) =>
    t.action(api.backOffice.refreshPublicTemplates, {}),
  copyPublicTemplate: (t) =>
    t.mutation(api.backOffice.copyPublicTemplate, { id, sha256: "x" }),
  addComment: (t) =>
    t.mutation(api.backOffice.addComment, { taskId: id, body: "x" }),
  editComment: (t) =>
    t.mutation(api.backOffice.editComment, { commentId: id, body: "x" }),
  deleteComment: (t) =>
    t.mutation(api.backOffice.deleteComment, { commentId: id }),
  startUpload: (t) => t.mutation(api.backOffice.startUpload, {}),
  finishUpload: (t) =>
    t.mutation(api.backOffice.finishUpload, {
      uploadId: id,
      storageId: id,
      fileName: "x",
    }),
  listFiles: (t) => t.query(api.backOffice.listFiles, { paginationOpts }),
  getFile: (t) => t.query(api.backOffice.getFile, { fileId: id }),
  listFileVersions: (t) =>
    t.query(api.backOffice.listFileVersions, { fileId: id, paginationOpts }),
  readFile: (t) => t.action(api.backOffice.readFile, { versionId: id }),
  addFile: (t) => t.mutation(api.backOffice.addFile, { uploadId: id }),
  addFileVersion: (t) =>
    t.mutation(api.backOffice.addFileVersion, { fileId: id, uploadId: id }),
  renameFile: (t) =>
    t.mutation(api.backOffice.renameFile, { fileId: id, name: "x" }),
  moveFile: (t) =>
    t.mutation(api.backOffice.moveFile, { fileId: id, taskId: null }),
  deleteFile: (t) => t.mutation(api.backOffice.deleteFile, { fileId: id }),
  requestApproval: (t) =>
    t.mutation(api.backOffice.requestApproval, { taskId: id, versionId: id }),
  withdrawApproval: (t) =>
    t.mutation(api.backOffice.withdrawApproval, { approvalId: id }),
  approveVersion: (t) =>
    t.mutation(api.backOffice.approveVersion, {
      approvalId: id,
      versionId: id,
    }),
  listConnections: (t) => t.query(api.backOffice.listConnections, {}),
  removeConnection: (t) =>
    t.mutation(api.backOffice.removeConnection, { connectionId: id }),
  getConnectionRequest: (t) =>
    t.query(api.backOffice.getConnectionRequest, { requestId: id }),
  findConnectionRequest: (t) =>
    t.mutation(api.backOffice.findConnectionRequest, { userCode: "BCDF-GHJK" }),
  answerConnectionRequest: (t) =>
    t.action(api.backOffice.answerConnectionRequest, {
      requestId: id,
      approve: true,
    }),
  refuseConnectionRequest: (t) =>
    t.mutation(api.backOffice.refuseConnectionRequest, { requestId: id }),
  createKey: (t) => t.action(api.backOffice.createKey, { name: "x" }),
};

describe("access", () => {
  test("the list above has every function a browser can call", () => {
    // For convex/http.ts, and not one of Convex's functions.
    const { caller, registerRoutes: _, ...rest } = backOffice;
    expect(caller).toHaveProperty("isInternal", true);
    // These two are for people who aren't staff yet.
    expect(["me", "join", ...Object.keys(staffFunctions)].sort()).toEqual(
      Object.keys(rest).sort(),
    );
    for (const exported of Object.values(rest)) {
      expect(exported).toHaveProperty("isPublic", true);
    }
  });

  // People copy that list, and most missing names only show when something
  // tries to use them.
  test("the install guide exports every function", () => {
    const [, list] = guide.match(
      /export const \{([^}]*)\} = createBackOffice\(/,
    )!;
    expect(list.match(/\w+/g)!.sort()).toEqual(Object.keys(backOffice).sort());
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
      "listStaffChanges",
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

describe("what the app can do about access", () => {
  test("refuse to give any, but not to take it away", async () => {
    const { t, as } = await start();
    const olivia = as("olivia");
    const { oauth, clients } = app.components.backOffice.mcp;
    const redirectUri = "https://claude.ai/callback";
    await t.mutation(clients.register, {
      clientId: "claude",
      redirectUris: [redirectUri],
    });
    for (const requestId of ["request", "other"]) {
      await t.mutation(oauth.createAuthRequest, {
        requestId,
        clientId: "claude",
        redirectUri,
        codeChallenge: "challenge",
        state: "a b&c",
        scopes: [],
        resource: "https://api.acme.example/back-office/mcp",
        ttlMs: 600_000,
      });
    }
    const setSignedInLongAgo = (signedInLongAgo: boolean) =>
      t.run(async (ctx) => {
        const people = await ctx.db.query("people").take(10);
        const { _id } = people.find((one) => one.login === "olivia")!;
        await ctx.db.patch("people", _id, { signedInLongAgo });
      });
    const staff = await olivia.query(api.backOffice.listStaff, {});
    const max = staff.find((one) => one.name === "max")!;
    const makeKey = () =>
      olivia.action(api.backOffice.createKey, { name: "Laptop" });
    const allow = () =>
      olivia.action(api.backOffice.answerConnectionRequest, {
        requestId: "request",
        approve: true,
      });
    const refuse = (requestId: string) =>
      olivia.mutation(api.backOffice.refuseConnectionRequest, { requestId });
    const setRole = (role: "owner" | "member") =>
      olivia.mutation(api.backOffice.setStaffRole, { staffId: max.id, role });

    await setSignedInLongAgo(true);
    for (const attempt of [
      makeKey,
      allow,
      () => staffFunctions.addStaff(olivia),
      () => setRole("owner"),
    ]) {
      await expect(attempt()).rejects.toMatchObject({
        data: { code: "refused", message: "Sign in again." },
      });
    }
    expect(
      await olivia.query(api.backOffice.listConnections, {}),
    ).toMatchObject({ connections: [] });
    const refused = new URL((await refuse("request")).redirectUrl!);
    expect(refused.origin + refused.pathname).toBe(redirectUri);
    expect(Object.fromEntries(refused.searchParams)).toEqual({
      error: "access_denied",
      state: "a b&c",
      iss: "https://api.acme.example/back-office/mcp",
    });
    expect(await errorCode(refuse("request"))).toBe("conflict");
    await setRole("member");
    await olivia.mutation(api.backOffice.removeStaff, { staffId: max.id });

    await setSignedInLongAgo(false);
    expect(await errorCode(allow())).toBe("conflict");
    // What `@convex-dev/mcp` answers to a no has nothing else that matters.
    const { redirectUrl } = await olivia.action(
      api.backOffice.answerConnectionRequest,
      { requestId: "other", approve: false },
    );
    const theirs = new URL(redirectUrl!);
    theirs.searchParams.delete("error_description");
    expect(theirs.href).toBe(refused.href);
    await makeKey();
  });

  test("say no in other ways, and be wrong", async () => {
    const { t, as } = await start();
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query("people").take(10)) {
        await ctx.db.patch("people", _id, { signedInLongAgo: true });
      }
    });
    const thrown = async (reason: unknown) => {
      refusal = reason;
      const error = await staffFunctions.createKey(as("max")).then(
        () => null,
        (error: Error & { data?: unknown }) => error,
      );
      return error?.data ?? error?.message;
    };
    const before = refusal;
    expect(
      await thrown(new ConvexError({ code: "old", message: "Too long ago." })),
    ).toEqual({ code: "refused", message: "Too long ago." });
    expect(await thrown(new ConvexError({ minutes: 5 }))).toEqual({
      code: "refused",
      message: expect.stringContaining("right now"),
    });
    // A mistake isn't a no, but doesn't let anyone in either.
    expect(await thrown(new TypeError("Oops"))).toContain("Oops");
    refusal = before;
  });

  test("can't mean to refuse it by returning false", () => {
    const options = {
      name: "Acme Back Office",
      appUrl: undefined,
      basePath: "/backoffice",
      getUser: () => null,
    };
    // Only what it throws refuses, so these would let everyone through.
    createBackOffice(app.components.backOffice, {
      ...options,
      // @ts-expect-error a boolean
      beforeGivingAccess: () => false,
    });
    createBackOffice(app.components.backOffice, {
      ...options,
      // @ts-expect-error a promise of one
      beforeGivingAccess: async () => false,
    });
  });

  test("end someone's, with the id that it gave them", async () => {
    const { t, as } = await start();
    await as("max").action(api.backOffice.createKey, { name: "Laptop" });
    const people = await t.run((ctx) => ctx.db.query("people").take(10));
    const { _id: userId, email } = people.find((one) => one.login === "max")!;
    // As the app would, in a mutation of its own.
    await t.run(async (ctx) => {
      await ctx.runMutation(app.components.backOffice.staff.endAccess, {
        userId,
        email,
      });
      await ctx.db.delete("people", userId);
    });
    const olivia = as("olivia");
    const staff = await olivia.query(api.backOffice.listStaff, {});
    expect(staff.map((one) => one.name)).not.toContain("max");
    expect(
      await olivia.query(api.backOffice.listConnections, { everyone: true }),
    ).toMatchObject({ connections: [] });
  });
});

describe("public templates", () => {
  const make = (publicTemplates?: string | false) =>
    createBackOffice(app.components.backOffice, {
      name: "Acme Back Office",
      appUrl: undefined,
      basePath: "/backoffice",
      publicTemplates,
      getUser: () => null,
    });

  test("come from ours, unless an app says otherwise", async () => {
    const { as } = await start();
    const max = as("max");
    await max.action(api.backOffice.refreshPublicTemplates, {});
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([
      "https://raw.githubusercontent.com/cloudexible-labs/back-office-templates/HEAD/index.json",
    ]);
    expect(
      await max.query(api.backOffice.listPublicTemplates, {}),
    ).toMatchObject({
      repository: "cloudexible-labs/back-office-templates",
      problem: expect.stringContaining("isn't public"),
    });
  });

  test("a browser can't choose where they come from", async () => {
    const { as } = await start();
    await expect(
      as("max").query(api.backOffice.getPublicTemplate, {
        id,
        repository: "evil/templates",
      } as { id: string }),
    ).rejects.toThrow("repository");
    await expect(
      as("max").action(api.backOffice.refreshPublicTemplates, {
        repository: "evil/templates",
      } as object as Record<string, never>),
    ).rejects.toThrow("repository");
    expect(fetched).not.toHaveBeenCalled();
  });

  test("a wrong repository is found out at once", () => {
    for (const wrong of [
      "",
      "templates",
      "acme/../other",
      "acme/..",
      "acme/a/b",
      "acme/templates?x",
      "https://github.com/acme/templates",
      "http://localhost.example.com",
      "http://localhost:8080/folder",
    ]) {
      expect(() => make(wrong)).toThrow("publicTemplates");
    }
    for (const right of [
      undefined,
      false as const,
      "acme/templates",
      "a-b/c.d_e",
      "http://localhost:8080",
      "http://127.0.0.1",
    ]) {
      expect(() => make(right)).not.toThrow();
    }
  });
});

test("a template from start to finish", async () => {
  const { as } = await start();
  const max = as("max");
  const templateId = await max.mutation(api.backOffice.createTemplate, {
    title: "Check the numbers",
    schedule: { unit: "day", interval: 1, time: "09:00" },
  });
  await max.mutation(api.backOffice.createTask, { templateId });
  const scheduleId = await max.mutation(api.backOffice.createSchedule, {
    templateId,
    rule,
  });
  await max.mutation(api.backOffice.updateTemplate, {
    templateId,
    description: "All of them",
  });
  const [{ schedules }, made, repeated] = [
    (await max.query(api.backOffice.getTemplate, { templateId }))!,
    await max.query(api.backOffice.getTask, { number: 1 }),
    await max.query(api.backOffice.getTask, { number: 2 }),
  ];
  expect(schedules.map((one) => one.id)).toEqual([scheduleId]);
  expect([made?.title, made?.description]).toEqual(["Check the numbers", ""]);
  expect(repeated).toMatchObject({ scheduleId, description: "All of them" });
  await max.mutation(api.backOffice.updateSchedule, {
    scheduleId,
    templateId: null,
  });
  await max.mutation(api.backOffice.deleteTemplate, { templateId });
  expect(await max.query(api.backOffice.listTemplates, {})).toEqual([]);
});

describe("me and join", () => {
  test("me tells the four situations apart", async () => {
    const { t, as } = await start();
    const me = async (who: Caller) => {
      const { backOfficeName, ...rest } = await who.query(
        api.backOffice.me,
        {},
      );
      expect(backOfficeName).toBe("Acme Back Office");
      return rest;
    };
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
    appUrlProblem: null,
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

test("a file from upload to approval", async () => {
  const { t, as } = await start();
  const max = as("max");
  const { id: taskId } = await max.mutation(api.backOffice.createTask, {
    title: "Newsletter",
  });
  const { uploadId, contentType } = await max.mutation(
    api.backOffice.startUpload,
    {},
  );
  const storageId = await sendToComponent(t, "<h1>Hello</h1>", contentType);
  await max.mutation(api.backOffice.finishUpload, {
    uploadId,
    storageId,
    fileName: "letter.html",
  });
  await max.mutation(api.backOffice.addFile, { uploadId, taskId });
  const { page } = await max.query(api.backOffice.listFiles, {
    type: "html",
    paginationOpts,
  });
  const { version } = page[0];
  const versionId = version.id;
  const content = await as("olivia").action(api.backOffice.readFile, {
    versionId,
  });
  expect(new TextDecoder().decode(content.content)).toBe("<h1>Hello</h1>");

  const approvalId = await max.mutation(api.backOffice.requestApproval, {
    taskId,
    versionId,
  });
  await as("olivia").mutation(api.backOffice.approveVersion, {
    approvalId,
    versionId,
  });
  expect(await max.query(api.backOffice.getTask, { number: 1 })).toMatchObject({
    status: "done",
  });
});

/** What a browser does with the address from `startUpload`. */
async function sendToComponent(
  t: ReturnType<typeof createTest>,
  content: string,
  contentType: string,
) {
  // Each component has its own storage. convex-test can write to it, but
  // leaves that out of its types.
  const { runInComponent } = t as unknown as {
    runInComponent: (
      name: string,
      handler: (ctx: GenericActionCtx<any>) => Promise<string>,
    ) => Promise<string>;
  };
  return await runInComponent("backOffice", (ctx) =>
    ctx.storage.store(new Blob([content], { type: contentType })),
  );
}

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
  expectTypeOf<
    Functions["getTemplate"]["_returnType"]
  >().toEqualTypeOf<Template | null>();
  // What the app decides isn't something to pass.
  expectTypeOf<Functions["getPublicTemplate"]["_args"]>().toEqualTypeOf<{
    id: string;
  }>();
  expectTypeOf<
    Functions["getFile"]["_returnType"]
  >().toEqualTypeOf<LibraryFile | null>();
  expectTypeOf<
    Functions["readFile"]["_returnType"]
  >().toEqualTypeOf<FileContent>();
  expectTypeOf<
    "caller" extends keyof BackOfficeApi ? true : false
  >().toEqualTypeOf<false>();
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

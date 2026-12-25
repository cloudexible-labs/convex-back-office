// A stand-in for real sign-in, so the example runs without an account or any
// keys: anyone can sign in as any of these people. Never copy it into an app.
import { v } from "convex/values";
import { components, internal } from "./_generated/api.js";
import {
  action,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server.js";

const PEOPLE = {
  olivia: { name: "Olivia Owner", email: "olivia@example.com", verified: true },
  max: { name: "Max Member", email: "max@example.com", verified: true },
  ivy: { name: "Ivy Invited", email: "ivy@example.com", verified: true },
  uma: { name: "Uma Unverified", email: "uma@example.com", verified: false },
  sam: { name: "Sam Stranger", email: "sam@example.com", verified: true },
};

const ALGORITHM = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

/** Returns a session token for one of the demo people. */
export const signIn = action({
  args: {
    person: v.union(
      v.literal("olivia"),
      v.literal("max"),
      v.literal("ivy"),
      v.literal("uma"),
      v.literal("sam"),
    ),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const { name, email, verified } = PEOPLE[args.person];
    const now = Math.floor(Date.now() / 1000);
    const unsigned = [
      { alg: "RS256", typ: "JWT", kid: "demo" },
      {
        iss: process.env.CONVEX_SITE_URL,
        aud: "back-office-demo",
        sub: args.person,
        iat: now,
        exp: now + 60 * 60 * 24,
        name,
        email,
        email_verified: verified,
      },
    ]
      .map((part) => base64url(new TextEncoder().encode(JSON.stringify(part))))
      .join(".");
    const signature = await crypto.subtle.sign(
      ALGORITHM,
      await signingKey(ctx),
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${base64url(new Uint8Array(signature))}`;
  },
});

async function signingKey(ctx: ActionCtx) {
  let stored: { privateJwk: string } | null = await ctx.runQuery(
    internal.demo.getKey,
    {},
  );
  if (!stored) {
    const pair = await crypto.subtle.generateKey(
      {
        ...ALGORITHM,
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
      },
      true,
      ["sign", "verify"],
    );
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    stored = await ctx.runMutation(internal.demo.saveKey, {
      privateJwk: JSON.stringify(
        await crypto.subtle.exportKey("jwk", pair.privateKey),
      ),
      publicJwk: JSON.stringify({ ...publicJwk, kid: "demo", use: "sig" }),
    });
  }
  return await crypto.subtle.importKey(
    "jwk",
    JSON.parse(stored.privateJwk),
    ALGORITHM,
    false,
    ["sign"],
  );
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

const vKey = v.object({ privateJwk: v.string(), publicJwk: v.string() });

export const getKey = internalQuery({
  args: {},
  returns: v.nullable(vKey),
  handler: async (ctx) => {
    const key = await ctx.db.query("demoKeys").first();
    return key && { privateJwk: key.privateJwk, publicJwk: key.publicJwk };
  },
});

/** Keeps the first key when two sign-ins race to make one. */
export const saveKey = internalMutation({
  args: vKey.fields,
  returns: vKey,
  handler: async (ctx, args) => {
    const key = await ctx.db.query("demoKeys").first();
    if (key) return { privateJwk: key.privateJwk, publicJwk: key.publicJwk };
    await ctx.db.insert("demoKeys", args);
    return args;
  },
});

type Sample = {
  title: string;
  description?: string;
  status: "open" | "in_progress" | "needs_you" | "done";
  labels: string[];
  assignee?: "olivia" | "max";
  /** From now. Without it, now. Before now makes an open task overdue. */
  startsInDays?: number;
  comments?: { by: "olivia" | "max"; via: "app" | "mcp"; body: string }[];
};

/** The last one ends up on top of its column, except in Open. */
const SAMPLES: Sample[] = [
  {
    title: "Write the welcome guide for new customers",
    description: "Cover:\n\n- signing in\n- inviting a colleague\n- billing",
    status: "done",
    startsInDays: -8,
    labels: ["docs"],
    assignee: "olivia",
  },
  {
    title: "Renew the domain name",
    status: "done",
    startsInDays: -4,
    labels: ["admin"],
    assignee: "olivia",
  },
  {
    title: "Fix the broken link in the footer",
    status: "done",
    startsInDays: -1,
    labels: ["website"],
    assignee: "max",
  },
  {
    title: "Update the photos on the about page",
    status: "open",
    startsInDays: -3,
    labels: ["website", "marketing"],
  },
  {
    title: "Ask five customers what made them sign up",
    description:
      "Short calls, fifteen minutes each. Write down their own words rather than a summary.",
    status: "open",
    startsInDays: 1,
    labels: ["research"],
  },
  {
    title:
      "Collect every question customers asked this spring and turn the ten most common ones into help articles",
    status: "open",
    labels: ["docs", "support"],
    assignee: "olivia",
  },
  {
    title: "Tidy up old discount codes",
    status: "open",
    startsInDays: 9,
    labels: ["billing", "admin"],
  },
  {
    title: "Compare two translation services",
    description: "We need French first, then Spanish.",
    status: "open",
    labels: ["research"],
    assignee: "max",
  },
  {
    title: "Reply to the three oldest support emails",
    status: "in_progress",
    labels: ["support"],
    assignee: "max",
  },
  {
    title: "Check why some receipts arrive late",
    description: `Two customers wrote in about this last week. Both paid **after 10 pm**.

## What we know

1. The payment itself is instant
2. The receipt arrives 4 to 6 hours later
3. It only happens on some days

| Customer | Paid | Receipt |
| --- | --- | --- |
| A | 22:14 | 03:02 |
| B | 23:40 | 04:31 |

## To do

- [x] Find both payments
- [ ] Compare them with the \`receipts\` log
- [ ] Write back to both customers

> Is there a way to get my receipt sooner? I need it for my expenses.

Log line from the first one:

\`\`\`
22:14:07 payment ok, receipt queued (queue length 1840, worker "night" is paused until 03:00)
\`\`\``,
    status: "in_progress",
    labels: ["billing", "support"],
    assignee: "max",
    comments: [
      {
        by: "olivia",
        via: "app",
        body: "Both of them are on the yearly plan, in case that matters.",
      },
      {
        by: "max",
        via: "mcp",
        body: "The receipts wait in a queue that **stops between 22:00 and 03:00**. That matches both cases.\n\nI can either:\n\n- keep the queue running at night, or\n- send receipts right after the payment\n\nThe second one is a small change. See [how the queue works](https://example.com/queue).",
      },
      {
        by: "olivia",
        via: "app",
        body: "Send them right after the payment, please.",
      },
    ],
  },
  {
    title: "Draft the spring newsletter",
    status: "needs_you",
    labels: ["marketing"],
    assignee: "olivia",
    comments: [
      {
        by: "max",
        via: "mcp",
        body: "The draft is ready. Please check the part about prices.",
      },
    ],
  },
  {
    title: "Choose a date for the summer sale",
    status: "needs_you",
    labels: ["marketing"],
    assignee: "olivia",
    comments: [
      {
        by: "max",
        via: "mcp",
        body: "The first two weeks of June are free. **Which one do you want?**",
      },
    ],
  },
];

const DAY = 24 * 60 * 60 * 1000;

type Repeating = {
  title: string;
  description?: string;
  labels: string[];
  assignee?: "olivia" | "max";
  /** All of them start today. */
  rule:
    | { unit: "week"; weekdays: ("mon" | "thu")[]; interval: number }
    | { unit: "day" | "month" | "year"; interval: number };
  time: string;
  paused?: true;
};

const SCHEDULES: Repeating[] = [
  {
    title: "Send the weekly numbers",
    description: "Sign-ups, sales and open support emails, to everyone.",
    labels: ["reports"],
    assignee: "olivia",
    rule: { unit: "week", weekdays: ["mon"], interval: 1 },
    time: "09:00",
  },
  {
    title: "Check that a backup can be restored",
    labels: ["admin"],
    assignee: "max",
    rule: { unit: "day", interval: 10 },
    time: "14:30",
  },
  {
    title: "Pay the office rent",
    labels: ["billing"],
    rule: { unit: "month", interval: 1 },
    time: "10:00",
  },
  {
    title: "Post something new on social media",
    labels: ["marketing"],
    rule: { unit: "week", weekdays: ["mon", "thu"], interval: 2 },
    time: "12:00",
    paused: true,
  },
];

/** Fills an empty Back Office. Run `npm run seed`, which adds Olivia first. */
export const seed = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const { staff, tasks, comments, schedules } = components.backOffice;
    // The same id that backOffice.ts gets once this person signs in.
    const idOf = (person: "olivia" | "max") =>
      `${process.env.CONVEX_SITE_URL}|${person}`;
    const user = (person: "olivia" | "max") => ({
      id: idOf(person),
      name: PEOPLE[person].name,
      email: PEOPLE[person].email,
      emailVerified: true,
    });
    await ctx.runMutation(staff.join, { user: user("olivia") });
    const [{ id: oliviaId }] = await ctx.runQuery(staff.list, {
      userId: idOf("olivia"),
    });
    const olivia = { userId: idOf("olivia"), via: "app" as const };
    const board = await ctx.runQuery(tasks.board, { userId: idOf("olivia") });
    if (board.some((column) => column.tasks.length > 0)) {
      return "There are tasks already, so nothing was added.";
    }

    const maxId = await ctx.runMutation(staff.add, {
      actor: olivia,
      email: PEOPLE.max.email,
      role: "member",
    });
    await ctx.runMutation(staff.join, { user: user("max") });
    for (const email of [PEOPLE.ivy.email, PEOPLE.uma.email]) {
      await ctx.runMutation(staff.add, {
        actor: olivia,
        email,
        role: "member",
      });
    }

    const assigneeIds = { olivia: oliviaId, max: maxId };
    for (const sample of SAMPLES) {
      const { assignee, startsInDays = 0, comments: replies, ...task } = sample;
      const { id } = await ctx.runMutation(tasks.create, {
        actor: olivia,
        ...task,
        status: "open",
        startAt: Date.now() + startsInDays * DAY,
        assigneeId: assignee && assigneeIds[assignee],
      });
      for (const { by, via, body } of replies ?? []) {
        await ctx.runMutation(comments.add, {
          actor: { userId: idOf(by), via },
          taskId: id,
          body,
        });
      }
      if (task.status !== "open") {
        await ctx.runMutation(tasks.move, {
          actor: { userId: idOf(assignee ?? "olivia"), via: "app" },
          taskId: id,
          status: task.status,
        });
      }
    }

    // The time zone stays unset, as it is for a new Back Office.
    const startDate = new Date().toISOString().slice(0, 10);
    for (const { assignee, rule, time, paused, ...fields } of SCHEDULES) {
      const scheduleId = await ctx.runMutation(schedules.create, {
        actor: olivia,
        ...fields,
        assigneeId: assignee && assigneeIds[assignee],
        rule: { ...rule, time, startDate, endDate: null },
      });
      if (paused) {
        await ctx.runMutation(schedules.pause, { actor: olivia, scheduleId });
      }
    }
    return "Added sample staff, tasks and schedules.";
  },
});

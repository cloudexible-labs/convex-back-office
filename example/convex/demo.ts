// A stand-in for real sign-in, so the example runs without an account or any
// keys: anyone can sign in as any of these people. Never copy it into an app.
import { v } from "convex/values";
import { components, internal } from "./_generated/api.js";
import {
  action,
  internalAction,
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
    title: "Plan the photos for the autumn catalogue",
    status: "open",
    startsInDays: 24,
    labels: ["marketing"],
    assignee: "olivia",
  },
  {
    title: "Renew the office insurance",
    status: "open",
    startsInDays: 45,
    labels: ["admin"],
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

type SampleFile = {
  /** The title of the task it is on. Without it, only in the library. */
  task?: string;
  by: "olivia" | "max";
  via: "app" | "mcp";
  versions: { fileName: string; content: string | Uint8Array<ArrayBuffer> }[];
  /** Adds the first version with a comment that says this. */
  comment?: string;
  /** Asks for approval of the last version. */
  approval?: { nextStep: string; isApproved?: true };
  /** Added last, so nobody has approved this one. */
  afterApproval?: SampleFile["versions"][number];
};

const newsletter = (title: string, offer: string) => `<!doctype html>
<html>
  <body style="margin: 0; padding: 24px; background: #f4efe6; font: 16px/1.5 Georgia, serif; color: #2b2630">
    <div style="max-width: 560px; margin: auto; padding: 32px; background: white; border-radius: 12px">
      <h1 style="margin-top: 0; color: #7a3fb8">${title}</h1>
      <img src="https://picsum.photos/id/152/1000/400" alt="Purple flowers" style="width: 100%; border-radius: 8px">
      <p>Hello,</p>
      <p>The days are getting longer, and we have been busy. Here is what is new.</p>
      <ul>
        <li>Receipts now arrive right after you pay</li>
        <li>Invite a colleague in two clicks</li>
      </ul>
      <p style="padding: 16px; background: #f1e7fb; border-radius: 8px">${offer}</p>
      <p>See you soon,<br>Everyone here</p>
    </div>
  </body>
</html>
`;

/** A small picture of a chart. */
const CHART =
  "iVBORw0KGgoAAAANSUhEUgAAAeAAAAEOAgMAAAAs9Cz0AAAADFBMVEX69/B6P7jNpPUoJDB5G9IzAAAAoklEQVR42u3NIQ7AIBBFQUxNT1fT+1VzSapAoEg3IaHMcyv2T0qSJEmSJEn/6rhrFxgMBoPBYDAYDAaDwWBwuDPXHjAYDAaDwWDwJLidGQwGg8FgMBj8uW4ZDAaDwWAwGAwGg8FgMDgEd69gMBgMBoNHl8FgMBgMBoPBI3BsGQwGg8FgMBgMBoPBYDAYDAaDwWAwGAwG7wGXqW0NS5IkSdISvS+Ht3Ak+QLzAAAAAElFTkSuQmCC";

const REPORT = `# Why some receipts arrive late

Receipts wait in a queue, and its night worker is paused **from 22:00 to 03:00**. Whoever pays in those hours gets the receipt after 03:00.

| Month | Payments | Late receipts |
| --- | ---: | ---: |
| January | 1,204 | 31 |
| February | 1,187 | 28 |
| March | 1,342 | 44 |

## What to do

1. Send each receipt right after the payment
2. Keep the queue for monthly invoices only

This takes about a day, and nothing changes for customers who pay by invoice.
`;

const REPLIES = `# Three replies

## 1. Changing a password

Hello! Choose **Forgot password** on the sign-in page and we will email you a link.

## 2. An invoice with a company name

Hello! Add the name in *Settings*, and the next invoice has it.

## 3. Moving to the yearly plan

Hello! You can switch at any time, and we take off what you have paid already.
`;

/** A template that Olivia made, with a file to start from. */
const TEMPLATE = {
  title: "Send the product update",
  summary: "An email to all customers about what is new.",
  description: `Write one email about what customers will notice since the last update.

1. Read the release notes since then. Leave out what isn't live for everyone.
2. Start from \`product update.html\`. Replace all of its words, and keep its layout.
3. Put the finished email on this task and ask for approval of it.

If nothing is worth an email, say so in a comment and move the task to Done.`,
  labels: ["marketing"],
  needs: ["Release notes (read access)"],
  schedule: { unit: "month" as const, interval: 1, day: 3, time: "09:00" },
};

/** In the order they are added, so the last one is on top of the library. */
const FILES: SampleFile[] = [
  {
    by: "olivia",
    via: "app",
    versions: [
      {
        fileName: "prices.csv",
        content:
          "plan,monthly,yearly\nSmall,9,90\nMedium,29,290\nLarge,99,990\n",
      },
    ],
  },
  {
    task: "Check why some receipts arrive late",
    by: "max",
    via: "app",
    comment: "How long the queue got, by day of the week.",
    versions: [
      {
        fileName: "queue length.png",
        content: Uint8Array.from(atob(CHART), (one) => one.charCodeAt(0)),
      },
    ],
  },
  {
    task: "Check why some receipts arrive late",
    by: "max",
    via: "app",
    versions: [
      {
        fileName: "late receipts.csv",
        content:
          "customer,paid,receipt,minutes\nA,22:14,03:02,288\nB,23:40,04:31,291\nC,22:51,03:06,255\nD,00:20,03:11,171\n",
      },
    ],
  },
  {
    task: "Check why some receipts arrive late",
    by: "max",
    via: "mcp",
    versions: [{ fileName: "report.md", content: REPORT }],
    approval: {
      nextStep: "I'll make the change and tell both customers",
      isApproved: true,
    },
  },
  {
    task: "Reply to the three oldest support emails",
    by: "max",
    via: "mcp",
    versions: [{ fileName: "replies.md", content: REPLIES }],
    approval: { nextStep: "I'll send all three", isApproved: true },
    afterApproval: {
      fileName: "replies.md",
      content: REPLIES.replace(
        "the next invoice has it.",
        "the next invoice has it. Would you like us to make the last one again?",
      ),
    },
  },
  {
    task: "Draft the spring newsletter",
    by: "max",
    via: "mcp",
    versions: [
      {
        fileName: "newsletter.html",
        content: newsletter("Spring news", "Everything is 50% off in April."),
      },
      {
        fileName: "newsletter.html",
        content: newsletter(
          "Spring is here",
          "The yearly plan is 20% off until the end of April.",
        ),
      },
    ],
    approval: { nextStep: "I'll send it to all customers" },
  },
];

/** The same id that backOffice.ts gets once this person signs in. */
const idOf = (person: "olivia" | "max") =>
  `${process.env.CONVEX_SITE_URL}|${person}`;

/** Fills an empty Back Office. Run `npm run seed`, which adds Olivia first. */
export const seed = internalAction({
  args: {},
  returns: v.string(),
  handler: async (ctx): Promise<string> => {
    const added: { id: string; title: string }[] | null = await ctx.runMutation(
      internal.demo.seedTasks,
      {},
    );
    if (!added) return "There are tasks already, so nothing was added.";
    for (const file of FILES) {
      const taskId = added.find((task) => task.title === file.task)?.id;
      await addSampleFile(ctx, file, taskId);
    }
    await addSampleTemplate(ctx);
    return "Added sample staff, tasks, schedules, templates and files.";
  },
});

/** With a task that repeats and follows it, and one that is done once. */
async function addSampleTemplate(ctx: ActionCtx) {
  const { templates, schedules, tasks } = components.backOffice;
  const actor = { userId: idOf("olivia"), via: "app" as const };
  const fileName = "product update.html";
  const content = newsletter("What is new", "One thing to try this month.");
  const templateId = await ctx.runMutation(templates.create, {
    ...TEMPLATE,
    actor,
    uploadIds: [await upload(ctx, actor, { fileName, content })],
  });
  const { day, ...rule } = TEMPLATE.schedule;
  const month = new Date().toISOString().slice(0, 7);
  await ctx.runMutation(schedules.create, {
    actor,
    templateId,
    rule: { ...rule, startDate: `${month}-0${day}`, endDate: null },
  });
  await ctx.runMutation(tasks.create, {
    actor,
    templateId,
    title: "Tell customers about the new receipts",
    startAt: Date.now() + 2 * DAY,
  });
}

async function addSampleFile(
  ctx: ActionCtx,
  { by, via, versions, comment, approval, afterApproval }: SampleFile,
  taskId: string | undefined,
) {
  const { comments, files, approvals } = components.backOffice;
  const actor = { userId: idOf(by), via };
  const [first, ...later] = versions;
  const uploadId = await upload(ctx, actor, first);
  if (comment !== undefined && taskId) {
    await ctx.runMutation(comments.add, {
      actor,
      taskId,
      body: comment,
      uploadIds: [uploadId],
    });
    return;
  }
  const fileId = await ctx.runMutation(files.add, { actor, uploadId, taskId });
  for (const version of later) {
    await ctx.runMutation(files.addVersion, {
      actor,
      fileId,
      uploadId: await upload(ctx, actor, version),
    });
  }
  if (!approval || !taskId) return;
  const file = await ctx.runQuery(files.get, { userId: idOf(by), fileId });
  const versionId = file!.version.id;
  const approvalId = await ctx.runMutation(approvals.request, {
    actor,
    taskId,
    versionId,
    nextStep: approval.nextStep,
  });
  if (approval.isApproved) {
    await ctx.runMutation(approvals.approve, {
      actor: { userId: idOf("olivia"), via: "app" },
      approvalId,
      versionId,
    });
  }
  if (afterApproval) {
    await ctx.runMutation(files.addVersion, {
      actor,
      fileId,
      uploadId: await upload(ctx, actor, afterApproval),
    });
  }
}

/** The same steps as a browser takes. */
async function upload(
  ctx: ActionCtx,
  actor: { userId: string; via: "app" | "mcp" },
  { fileName, content }: SampleFile["versions"][number],
) {
  const { uploads } = components.backOffice;
  const { uploadId, url, contentType } = await ctx.runMutation(uploads.start, {
    actor,
  });
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": contentType },
    body: content,
  });
  if (!response.ok) throw new Error(`Upload failed: ${await response.text()}`);
  const { storageId } = (await response.json()) as { storageId: string };
  await ctx.runMutation(uploads.finish, {
    actor,
    uploadId,
    storageId,
    fileName,
  });
  return uploadId;
}

/** Everything but the files. Returns the tasks, or null if there were any. */
export const seedTasks = internalMutation({
  args: {},
  returns: v.nullable(v.array(v.object({ id: v.string(), title: v.string() }))),
  handler: async (ctx) => {
    const { staff, tasks, comments, schedules } = components.backOffice;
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
      return null;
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

    const added: { id: string; title: string }[] = [];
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
      added.push({ id, title: task.title });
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
    return added;
  },
});

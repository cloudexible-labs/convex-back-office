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

/** Fills an empty Back Office. Run `npm run seed`, which adds Olivia first. */
export const seed = internalMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const { staff, tasks, comments } = components.backOffice;
    const user = (person: "olivia" | "max") => ({
      id: person,
      name: PEOPLE[person].name,
      email: PEOPLE[person].email,
      emailVerified: true,
    });
    await ctx.runMutation(staff.join, { user: user("olivia") });
    const olivia = { userId: "olivia", via: "app" as const };
    const board = await ctx.runQuery(tasks.board, { userId: "olivia" });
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

    const samples = [
      {
        title: "Write the welcome guide for new customers",
        description:
          "Cover:\n\n- signing in\n- inviting a colleague\n- billing",
        status: "done",
        labels: ["docs"],
      },
      {
        title: "Choose a date for the summer sale",
        status: "needs_you",
        labels: ["marketing"],
      },
      {
        title: "Reply to the three oldest support emails",
        status: "in_progress",
        labels: ["support"],
        assigneeId: maxId,
      },
      {
        title: "Check why some receipts arrive late",
        description: "Two customers wrote in about this last week.",
        labels: ["support", "billing"],
        assigneeId: maxId,
      },
      { title: "Update the photos on the about page", labels: ["marketing"] },
    ] as const;
    for (const { labels, ...sample } of samples) {
      const { id } = await ctx.runMutation(tasks.create, {
        actor: olivia,
        ...sample,
        labels: [...labels],
      });
      if (sample.title.startsWith("Choose")) {
        await ctx.runMutation(comments.add, {
          actor: { userId: "max", via: "mcp" },
          taskId: id,
          body: "The first two weeks of June are free. **Which one do you want?**",
        });
      }
    }
    return "Added sample staff and tasks.";
  },
});

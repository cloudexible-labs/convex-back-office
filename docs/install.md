# Installing Back Office

**Agents: you need the exact text of this page, to copy its code.** If your
fetch tool summarizes pages, run this instead:

```sh
curl -fsSL https://raw.githubusercontent.com/cloudexible-labs/convex-back-office/main/docs/install.md
```

Once the package is installed, this guide and the reference are also in
`node_modules/convex-back-office/docs/`. Follow those, as they belong to the
version you have.

## What this does

Back Office is a task board for the people who run a Convex app, and their AI
agents: a Convex component with its own tables and staff list, and a React
interface. Installing it:

- adds the package `convex-back-office`, and updates an older `convex` to 1.52
- adds the file `convex/backOffice.ts`, and a few lines to
  `convex/convex.config.ts` and `convex/http.ts`
- adds one page, such as `/backoffice`, and its route to the router
- changes the sign-in page, if that can't send people back to where they were
- adds a call where the app deletes or blocks accounts, if it does that
- uses one environment variable, with the app's address, for connecting AI apps
- needs a stable id and a verified email address from the sign-in, which may
  have to change for that

Otherwise it leaves the app's tables and functions alone.

**Agents: install on a development deployment only.** Production is for the
person, see [Hand over](#4-hand-over).

## 1. Look up first

- **The Convex functions:** the folder with `_generated` in it, usually
  `convex/`. Run every `npx convex` command in the folder above it.
- **The deployment:** `CONVEX_DEPLOYMENT` in `.env.local` there. If it doesn't
  start with `dev:`, `local:` or `anonymous:`, or if `CONVEX_DEPLOY_KEY` is set,
  stop and ask. If it isn't there yet, start the app's backend first. If a
  script does that, run the `npx convex` commands below with the environment
  variables that it sets, except those with `--prod`.
- **The versions:** `convex` 1.52 or later, and `react` 18.3.1 or later. Does
  the app have `@convex-dev/mcp` itself? Does the project hold back packages
  that were just released? pnpm 11 and later do, for a day.
- **The sign-in:** `convex/auth.config.ts`, and the provider around the app. Its
  recipe is under [Who is signed in](#who-is-signed-in). Without a sign-in that
  Convex knows about, [add that](https://docs.convex.dev/auth) first.
- **Does the sign-in verify email addresses?** Without that, nobody can join.
  Passwords in Convex Auth 0.x and in Better Auth only do it when the app has
  set that up. If it is a field in the app's own table, find what sets it, or
  ask.
- **The sign-in page:** its path, and how it knows where to go afterwards. Can
  people sign up, or where do accounts come from?
- **What is there already:** the framework and its router,
  `convex/convex.config.ts`, `convex/http.ts`, a `Content-Security-Policy`,
  middleware that guards pages, and something at `/backoffice`.
- **Where the app deletes or blocks accounts,** if it does, also in a webhook of
  the sign-in provider.
- **The address of the app that gets the page,** in development and in
  production. Does a variable such as `SITE_URL` have it already? And do the
  HTTP actions have a domain of their own in production?

## 2. Ask once

Ask all of this in one message, with your suggestions filled in:

1. Only if the sign-in doesn't verify email addresses: should it? It takes a
   service that sends email, and changes the sign-in for everyone. Suggest to do
   it separately, before production, and to mark only the owner as verified in
   development.
2. Where should it live? Suggest `/backoffice`.
3. What is it called? Suggest "<Product> Back Office". The header and AI apps
   show it.
4. Who is the first owner? Suggest the email address they sign in to the app
   with. They need an account in development too, with a row in the app's users
   table if `getUser` reads that. Without a sign-up, say how you would add it.
5. What is the production address? Only if you couldn't find it.
6. Only if `convex-back-office`, `convex` 1.52 or `@convex-dev/mcp` 0.1.0 is
   held back as too new (see `npm view <package> time`): make an exception, or
   wait?
7. Only if a `Content-Security-Policy` is stricter than
   [what Back Office needs](#if-the-app-has-a-content-security-policy): may
   `/backoffice` have a looser one?

Say it too if the sign-in needs a setting that only they can change, such as the
claims in Clerk or WorkOS.

## 3. Install

Put their answers where the code has `/backoffice`, "Acme Back Office" and
`http://localhost:3000`.

### Package

```sh
npm install convex-back-office
```

Use the app's own package manager. In a monorepo, install it both in the package
with the Convex functions and in the web app. Add to the same command:

- `convex@^1.52.0`, if the app has an older one. If that comes from a catalog,
  change it there instead.
- `@convex-dev/mcp@<the version it has>`, if the app has that itself. Otherwise
  it can change along. Back Office brings its own.

**Check.** `npm view convex-back-office version` gives the newest version. pnpm
may have installed an older one without saying so. Unless they want to wait, add
`convex-back-office@^<newest>`. If that is less than a day old, pnpm adds an
exception to `pnpm-workspace.yaml`, which can go later.

### Component

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import { v } from "convex/values";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp({ env: { APP_URL: v.optional(v.string()) } });
app.use(backOffice);

export default app;
```

If the file exists, add the import, `APP_URL` in `env`, and `app.use`. Other
variables of the app don't have to be listed.

**If a variable such as `SITE_URL` has that address already,** use that one
instead of `APP_URL` everywhere in this guide, and add
`appUrlVariable: "SITE_URL"` to the options below. Not one with a list of
addresses: where people sign in would then depend on the order of that list.

### Functions

Copy the whole list of names. **Take the `getUser` for your sign-in from
[Who is signed in](#who-is-signed-in).** This one is for Clerk, and others whose
token has the email address.

```ts
// convex/backOffice.ts
import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api";
import { env, type QueryCtx } from "./_generated/server";

async function getUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null; // signed out
  // The second names are for providers with type: "customJwt".
  const isVerified = identity.emailVerified ?? identity.email_verified;
  const picture = identity.pictureUrl ?? identity.picture;
  return {
    id: identity.tokenIdentifier,
    name: identity.name ?? "",
    email: identity.email ?? "",
    emailVerified: isVerified === true,
    image: typeof picture === "string" ? picture : undefined,
  };
}

export const {
  me,
  join,
  caller,
  listStaff,
  addStaff,
  setStaffRole,
  removeStaff,
  listStaffChanges,
  getSettings,
  setTimeZone,
  getBoard,
  listColumn,
  listArchived,
  searchTasks,
  getTask,
  listTimeline,
  createTask,
  updateTask,
  moveTask,
  archiveTask,
  restoreTask,
  listSchedules,
  listEndedSchedules,
  getSchedule,
  listScheduleTasks,
  createSchedule,
  updateSchedule,
  pauseSchedule,
  resumeSchedule,
  endSchedule,
  getCalendar,
  listTemplates,
  getTemplate,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  listPublicTemplates,
  getPublicTemplate,
  refreshPublicTemplates,
  copyPublicTemplate,
  addComment,
  editComment,
  deleteComment,
  startUpload,
  finishUpload,
  listFiles,
  getFile,
  listFileVersions,
  readFile,
  addFile,
  addFileVersion,
  renameFile,
  moveFile,
  deleteFile,
  requestApproval,
  withdrawApproval,
  approveVersion,
  registerRoutes,
  listConnections,
  removeConnection,
  getConnectionRequest,
  findConnectionRequest,
  answerConnectionRequest,
  refuseConnectionRequest,
  createKey,
} = createBackOffice(components.backOffice, {
  name: "Acme Back Office",
  appUrl: env.APP_URL, // works without it too, see "Address"
  basePath: "/backoffice", // the path of the page
  getUser,
});
```

If the app has a file of that name already, use another one for both this file
and `api.backOffice` on the page.

### Routes for AI apps

```ts
// convex/http.ts
import { httpRouter } from "convex/server";
import { registerRoutes } from "./backOffice";

const http = httpRouter();
registerRoutes(http);

export default http;
```

If the file exists, add only the import and the `registerRoutes(http)` line,
anywhere before the export. An MCP server of the app itself keeps working next
to this one.

**If the HTTP actions have a domain of their own in production,** decide now
that AI apps use it, as everyone has to connect again when their address
changes. With `CONVEX_SITE_URL`
[set to that domain](https://docs.convex.dev/production/custom-domains) in the
Convex dashboard, they do. Otherwise add `mcp: { siteUrl: env.API_URL }` to the
options, with a variable that is set only where there is such a domain, and
declared next to `APP_URL`.

**Check.** Start `npx convex dev`, or restart it if you updated `convex`. After
up to a minute it says "Installed component backOffice" and "Convex functions
ready!". Then, in another terminal:

```sh
npx convex run backOffice:me
npx convex env get CONVEX_SITE_URL
curl -i -X POST <CONVEX_SITE_URL>/back-office/mcp
```

The first gives `"status": "signed_out"`. The last gives a 401 with a
`www-authenticate` header.

### Address

AI apps send people to the page to sign in, and agents give links to it. For
that, set the address of the app that has the page, without a path:

```sh
npx convex env set APP_URL http://localhost:3000
```

Each deployment has its own, so add it wherever the project sets those up. Until
then all the rest works, and Settings tells owners what to run.

### Page

```tsx
// BackOfficePage.tsx
import { BackOffice } from "convex-back-office/react";
import "convex-back-office/styles.css";
import { api } from "../convex/_generated/api";
import { SignOutButton } from "./SignOutButton";

export default function BackOfficePage() {
  return (
    <div style={{ display: "grid", minHeight: "100dvh" }}>
      <BackOffice
        api={api.backOffice}
        basePath="/backoffice"
        signIn={(returnTo) => (
          <a href={`/sign-in?return_to=${encodeURIComponent(returnTo)}`}>
            Sign in
          </a>
        )}
        signOut={<SignOutButton />}
      />
    </div>
  );
}
```

- **`api`:** import it the way the rest of the app does.
- **`signIn`** is for people who are signed out. See
  [Coming back after signing in](#coming-back-after-signing-in).
- **`signOut`** shows in Settings, and to people whose account can't come in.
  Give it the app's own button. It doesn't matter where that goes afterwards,
  unless the app [asks for a recent sign-in](./reference.md#who-can-do-what).

It has the font of the page, and follows its light or dark theme. Give it the
app's main color too, in a stylesheet that the page loads. There are
[more of these](./reference.md#making-it-look-like-yours):

```css
.back-office {
  --back-office-accent: light-dark(#7a3fb8, #cda4f5); /* light, dark */
  --back-office-on-accent: light-dark(white, black); /* text on it */
}
```

Render the page under the app's Convex provider, without the app's own header
and menu, at `/backoffice` **and every path below it,** such as
`/backoffice/tasks/12`. It sets the page titles itself, and server rendering can
stay on. The `<div>` makes it fill the screen.

**Vite with React Router.** Loaded only when it is needed:

```tsx
const BackOfficePage = lazy(() => import("./BackOfficePage"));

<Route
  path="/backoffice/*"
  element={
    <Suspense>
      <BackOfficePage />
    </Suspense>
  }
/>;
```

**TanStack Router and TanStack Start.** Keep `BackOfficePage.tsx` out of
`src/routes`, and add `src/routes/backoffice.$.tsx`. The type check knows the
route once the dev server or a build has run:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import BackOfficePage from "../BackOfficePage";

export const Route = createFileRoute("/backoffice/$")({
  component: BackOfficePage,
});
```

**Next.js, App Router.** Make `BackOfficePage.tsx` the file
`app/backoffice/[[...path]]/page.tsx`, with `"use client"` as its first line.
The import of the styles stays in it.

If the root layout has the app's header, move the other pages into a
[route group](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups)
such as `app/(site)`, and the header into its layout. Move `not-found.tsx` too,
and add `app/(site)/[...missing]/page.tsx` that only calls `notFound()`, or 404
pages lose the header. If `/backoffice` needs a
[policy of its own](#if-the-app-has-a-content-security-policy), give it a group
as well, and both groups a root layout with `<html>` and `<body>`, instead of
`app/layout.tsx`. Next.js then loads the whole page on the way between them.

**No router.** Render it when
`/^\/backoffice(\/|$)/.test(window.location.pathname)`. The host has to serve
the app at all of those addresses too.

### Coming back after signing in

`returnTo` is where they were. Someone who connects an AI app comes from
`/backoffice/connect?request=…`, and has to come back to exactly that.

**If the sign-in page takes an address to return to already,** use its parameter
in the link above, and leave its own check as it is. Otherwise, if the sign-in
library can do it, let it:

- **Clerk:**
  `<SignInButton forceRedirectUrl={returnTo} signUpForceRedirectUrl={returnTo} />`
- **Convex Auth 0.x,** except for passwords: a button with
  `signIn("google", { redirectTo: returnTo })`
- **Convex Auth 2,** with OAuth: its button comes back to the same page
- **Better Auth:** a button with
  `authClient.signIn.social({ provider: "google", callbackURL: returnTo })`
- **WorkOS in Next.js:** a link to a route that redirects to
  `await getSignInUrl({ returnTo })`
- **WorkOS in the browser:** a button with `signIn({ state: { returnTo } })`,
  and an
  [`onRedirectCallback`](https://github.com/workos/authkit-react#passing-data-through-auth-flows)
  that goes there
- **A form that stays on the page:** `signIn={<SignInForm />}`

For the rest, call this on the sign-in page, where it sends people once they are
in:

```ts
function goBack() {
  const returnTo = new URLSearchParams(window.location.search).get("return_to");
  const path = returnTo?.startsWith("/") ? returnTo : "/"; // or where they usually go
  window.location.replace(window.location.origin + path);
}
```

If it redirects while it renders, such as with `<Navigate to="/" />`, render
this instead:

```tsx
function GoBack() {
  useEffect(goBack, []);
  return null;
}
```

Don't give `returnTo` to the router. Anyone can write such a link, and
`//evil.example` leads to another site. With the origin in front, people stay on
yours.

Middleware that sends signed-out people to the sign-in page has to keep the
whole address too, with what is after the `?`. Or let it skip `/backoffice`,
which shows them nothing.

### If the app has a Content-Security-Policy

Loosening it is up to the person, so ask first. Add these where it has such a
part, and check it with a production build if development has another policy. An
error in the console about `base-uri` and `about:srcdoc` is harmless.

- `connect-src`: both `https://<deployment>.convex.cloud` and
  `wss://<deployment>.convex.cloud`. Files need the first.
- `img-src`: `blob:` for pictures on tasks, where profile pictures come from,
  and `https:` for people who choose to see the pictures in an HTML file.
- `style-src`: `'unsafe-inline'`, or HTML files on tasks lose their looks. A
  nonce or a hash in it switches that off, so `/backoffice` then needs a policy
  of its own, without one in this part. A browser keeps the policy of the page
  it loaded first, so people have to get there by a full page load, also after
  signing in.

### Accounts that are deleted or blocked

An AI app or a key works for as long as its person is on the staff list, and
Back Office doesn't see what happens to their account. So wherever the app
deletes or blocks one, in a mutation or an action, add:

```ts
const { found, emailStillListed } = await ctx.runMutation(
  components.backOffice.staff.endAccess,
  { userId, email },
);
if (!found && emailStillListed) {
  console.error("Someone with this email still has access to the Back Office.");
}
```

- **`userId`** is the `id` that `getUser` returns for them. For a
  `tokenIdentifier` that is `<issuer>|<their id at the provider>`.
- **`email`** is their address, for an invitation that they never accepted. Pass
  it only if it is verified, or it could be another person's.

It takes them off the staff list, ends their AI apps and keys, and removes their
address and picture, all at once. It does nothing for people Back Office doesn't
know, and then `found` is false. That is normal for people who aren't on staff,
but **with a wrong `userId` it is all you see,** and their access goes on. Never
let a browser choose what is passed. Their name stays on their work, unless you
add `forgetName: true`. The
[reference](./reference.md#when-an-account-is-deleted-or-blocked) says what else
stays, and how someone comes back.

**Check,** once the [first owner](#first-owner) is in: have a test account join
as well, and delete or block it the way the app does that. Then
`npx convex data --component backOffice staff` shows it with `status` "removed".
If it is still "active", compare its `userId` there with the one you pass. In
production the part before the `|` can be another one.

**It removes the last owner too,** as the app has to be able to delete any
account. [Invite one](#first-owner) from the command line then.

If the app has tests with `convex-test` that run this, or call Back Office, add
[the component](./reference.md#testing-your-app) to them.

### Check the page

Run the app's type check, which also finds names missing from the list. Open
`/backoffice`, and `/backoffice/tasks/1` directly: both show "Sign in to
continue".

### First owner

```sh
npx convex run --component backOffice staff:addOwner '{"email":"you@example.com"}'
```

This invites them. It is safe to run again, and also the way back in when no
owner can get in any more.

**Check.** Ask the person to do this, in order:

1. Sign up in the app with that address, or sign in.
2. Only if the sign-in doesn't verify addresses: wait until you have marked this
   one account where `getUser` looks, such as
   [for Convex Auth](#passwords-without-verification).
3. Open `/backoffice` and press Join.
4. **Sign out under Settings, sign in again and open it once more.** They should
   still be in. If they aren't, the `id` changes with every sign-in.

`npx convex data --component backOffice staff` shows who has joined, with
`status` "active". If you added a call for
[accounts that are deleted or blocked](#accounts-that-are-deleted-or-blocked),
check that now too. Look at the board, also at the width of a phone, and whether
its font and colors go with the app.

## 4. Hand over

Tell the person what you added, what you checked and what you couldn't. Offer to
add a link to the page for staff, as nothing in the app has one yet. Then give
them these steps, with their own addresses and the variable you used.

**To put it in production:**

1. Change the sign-in there too, such as the claims in Clerk or WorkOS, or
   verifying email addresses.
2. Deploy the way you always do.
3. Set the address, for connecting AI apps:
   `npx convex env set --prod APP_URL https://acme.com`. Preview deployments can
   get one as a default, in the project's settings in the Convex dashboard.
4. Invite yourself:
   `npx convex run --prod --component backOffice staff:addOwner '{"email":"you@example.com"}'`
5. Sign in, open `https://acme.com/backoffice` and press Join.

**Then, in the Back Office:**

1. Choose the time zone when the board asks for it, before you plan any tasks.
2. Add people under Staff. They don't get an email, so tell them to sign in with
   that address and open the page.
3. Connect your AI app, with the steps in Settings. Everyone on staff can do it
   for themselves.

**Remember:** someone who is blocked anywhere else than
[in the app](#accounts-that-are-deleted-or-blocked), such as in the dashboard of
the sign-in provider, keeps the AI apps they connected. Remove them under Staff
too. The [reference](./reference.md) has the rest, such as how to
[ask for a recent sign-in](./reference.md#who-can-do-what) before someone gives
access.

## Who is signed in

`getUser` runs in queries and mutations with the app's own `ctx`. Back Office
trusts what it returns:

- **`id`** must stay the same for a person forever, and never go to someone
  else. Another one later locks everybody out. `identity.subject` alone is only
  safe with a single provider in `convex/auth.config.ts`.
- **`emailVerified`** must be true only if the person proved that the address is
  theirs. With `false`, they can't join. **Never return `true` for everyone,**
  or anyone could sign up with an owner's address and get in.
- **`email`** must not come from a field that people can edit themselves, unless
  an edit also ends the verification.
- **`name`** can be `""`. **`image`**, the address of a picture, is optional.

This needs no admin check, as signing in alone gives access to nothing. To see
what a token really has in it, put `console.log(identity)` in `getUser` for a
moment, open the page and look at `npx convex logs`.

### Clerk

Keep the `getUser` from [Functions](#functions). The token has no name or email
by default, so the person has to add them in the Clerk dashboard, on the page
[Sessions](https://dashboard.clerk.com/~/sessions), under
[Customize session token](https://clerk.com/docs/guides/sessions/customize-session-tokens).
What is there already, such as `aud`, has to stay:

```json
{
  "name": "{{user.full_name}}",
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}",
  "picture": "{{user.image_url}}"
}
```

Development and production are separate instances in Clerk, and both need it. If
the app uses a
[JWT template](https://clerk.com/docs/guides/sessions/jwt-templates) called
`convex`, add the claims there instead. All of this is only safe while Clerk
verifies email addresses at sign-up, as `email_verified` doesn't say which
address it is about.

### Convex Auth, versions 0.x

```ts
import { getAuthUserId } from "@convex-dev/auth/server";

async function getUser(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  const user = userId && (await ctx.db.get("users", userId));
  if (!user) return null;
  return {
    id: user._id,
    name: user.name ?? "",
    email: user.email ?? "",
    emailVerified: user.emailVerificationTime !== undefined,
    image: user.image,
  };
}
```

Never use `tokenIdentifier` or `subject` as the `id` here, as they change with
every sign-in.

- **Email codes and magic links** verify the address.
- **Passwords** do it only
  [with `verify`](https://labs.convex.dev/auth/config/passwords#email-verification-setup).
  Those with an account then enter a code at their next sign-in. Without it, see
  [below](#passwords-without-verification).
- **A `createOrUpdateUser` of the app's own** has to set `emailVerificationTime`
  itself, and only for a verified address.
- **OAuth** counts
  [every address from the provider](https://labs.convex.dev/auth/advanced) as
  verified. That is right for Google. GitHub and Discord also give out addresses
  that aren't. Change those in `convex/auth.ts` to return only verified ones.
  For Discord, that is a `profile` with
  `email: profile.verified ? profile.email : undefined`. For GitHub:

```ts
import GitHub, { type GitHubEmail } from "@auth/core/providers/github";

// Instead of GitHub in `providers`
const VerifiedGitHub = GitHub({
  async profile(profile, tokens) {
    const response = await fetch("https://api.github.com/user/emails", {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        "User-Agent": "convex-auth",
      },
    });
    const emails: GitHubEmail[] = response.ok ? await response.json() : [];
    return {
      id: String(profile.id),
      name: profile.name ?? profile.login,
      email: emails.find((one) => one.primary && one.verified)?.email,
      image: profile.avatar_url,
    };
  },
});
```

This counts from the next sign-in on. An address that was stored before still
passes for a verified one. If another provider doesn't say whether an address is
verified, don't pass it on.

#### Passwords without verification

People can't join. To go on in development, have the owner sign up, and mark
that **one** account:

```ts
// convex/markVerified.ts
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

export default internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new Error("Nobody has signed up with this address.");
    const now = Date.now();
    await ctx.db.patch("users", user._id, { emailVerificationTime: now });
  },
});
```

Run `npx convex run markVerified '{"email":"you@example.com"}'`. Then they can
open `/backoffice` and press Join. **Delete the file afterwards.**

### Convex Auth, version 2

With
[email and password](https://docs.convex.dev/auth/convex-auth/methods/email-password)
or [magic links](https://docs.convex.dev/auth/convex-auth/methods/magic-link),
the component `authEmail` has the verified addresses:

```ts
import { getAuthUserId } from "@convex-dev/auth/server";

async function getUser(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  const user = userId && (await ctx.db.get("users", userId));
  if (!user) return null;
  const email = await ctx.runQuery(
    components.authEmail.verifiedEmails.getPrimaryEmail,
    { userId: user._id },
  );
  return {
    id: user._id,
    name: user.name ?? "",
    email: email ?? "",
    emailVerified: email !== null,
  };
}
```

[OAuth](https://docs.convex.dev/auth/convex-auth/methods/oauth) keeps no address
by itself. Store `profile.email` and `profile.emailVerified` on the user, in the
app's `createUser` and `onSignIn`. Then return `email: user.email ?? ""` and
`emailVerified: user.emailVerified === true`. With both kinds of sign-in, use
those only if the query finds no address.

Here too, `tokenIdentifier` and `subject` change with every sign-in. People with
only a username can't join.

### WorkOS AuthKit

Keep the `getUser` from [Functions](#functions), but with `identity.subject` as
the `id`, as `tokenIdentifier` can differ for the same person. If the app also
has a sign-in besides WorkOS, put `workos:` in front of the id.

The token has no name or email by default, so the person has to add them in the
WorkOS dashboard, under Authentication and Features, in the
[JWT template](https://workos.com/docs/authkit/jwt-templates). Each WorkOS
environment has its own. Copy the quotes exactly: with some around
`email_verified`, nobody could join.

```
{
  "name": "{{ user.first_name }} {{ user.last_name }}",
  "email": {{ user.email }},
  "email_verified": {{ user.email_verified }},
  "picture": {{ user.profile_picture_url }}
}
```

An app with the component
[`@convex-dev/workos-authkit`](https://github.com/convex/workos-authkit) needs
no template. There, `await authKit.getAuthUser(ctx)` is null or has `id`,
`firstName`, `lastName`, `email`, `emailVerified` and `profilePictureUrl`.

### Better Auth

```ts
import { authComponent } from "./auth";

async function getUser(ctx: QueryCtx) {
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user) return null;
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.image,
  };
}
```

`authComponent` is what the app made with
[`createClient`](https://labs.convex.dev/better-auth/basic-usage). People with a
password can't join until the app has
[verified their address](https://better-auth.com/docs/concepts/email).

### Another sign-in

If the token has the email address, and says whether it is verified, keep the
`getUser` from [Functions](#functions). It knows the
[standard OpenID claims](https://docs.convex.dev/auth/functions-auth) of a
provider with a `domain`, such as Auth0, and the same claims
[under their own names](https://docs.convex.dev/auth/advanced/custom-jwt) with
`type: "customJwt"`. Check in a real token that `sub` is the person and not the
session, and that `email_verified` is `true` and not `"true"`.

**If the app keeps that in its own users table,** look the person up there, with
the app's own names for the table, index and fields:

```ts
async function getUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const user = await ctx.db
    .query("users")
    .withIndex("by_authId", (q) => q.eq("authId", identity.subject))
    .unique();
  return {
    id: identity.tokenIdentifier,
    name: user?.name ?? "",
    email: user?.email ?? "",
    emailVerified: Boolean(user?.emailVerifiedAt),
  };
}
```

Make sure that the app sets the field only after the person proved the address,
and clears it when the address changes. **If neither knows whether an address is
verified,** add an email check to the app first.

## Troubleshooting

- **"AI apps can’t sign in here yet", or an agent without links:** `APP_URL`
  isn't set, or has no `https://` in front. Settings has the command.
- **`Property '…' is missing in type`, or
  `Could not find public function for 'backOffice:…'`:** export that name in
  `convex/backOffice.ts`.
- **`Couldn't resolve api.backOffice.caller`:** export `caller` there too. The
  type check doesn't find this one.
- **`Could not find Convex client!`:** the page isn't under the app's Convex
  provider, or there are two copies of `convex`.
- **"Sign in to continue", though they are signed in:** Convex doesn't know
  them. Look at `convex/auth.config.ts` and the provider around the app.
- **"You can’t come in with this account" or "This account can’t join":**
  `emailVerified` is false, or `email` is empty, such as without a row in the
  app's users table. See [Who is signed in](#who-is-signed-in).
- **"You’re not on the staff list":** they signed in with another address than
  you invited. If they were in before, their `id` has changed.
- **A 404 for `/backoffice/tasks/1` only:** the route isn't a catch-all, or the
  host doesn't serve the app for other paths.
- **An AI app can't connect:** compare the address with the one in Settings, and
  look for `registerRoutes(http)`. With an `httpPrefix` in `defineApp`, only
  keys work.

## Upgrading and removing

Install the new version, read its
[changelog](https://github.com/cloudexible-labs/convex-back-office/blob/main/CHANGELOG.md),
copy the list of names again from the guide in the package, and repeat the
checks.

To remove it, take out the page and its route, the lines in `convex/http.ts` and
`convex/convex.config.ts`, and `convex/backOffice.ts`. Run
`npx convex dev --once`, which says "Unmounted component backOffice". Uninstall
the package, and remove `APP_URL` if nothing else uses it.

The tasks and files stay, and are there again when you add it back.

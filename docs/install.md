# Installing Back Office

**Agents: you need the exact text of this page, because its code has to be
copied as it is.** If your fetch tool summarizes pages, run this instead:

```sh
curl -fsSL https://raw.githubusercontent.com/cloudexible-labs/convex-back-office/main/docs/install.md
```

Once the package is installed, this guide is also at
`node_modules/convex-back-office/docs/install.md`. Follow that one if they
differ, as it belongs to the version you have.

## What this does

Back Office is a task board for the people who run a Convex app, and their AI
agents. It is a Convex component with its own tables and staff list, and a React
interface. Installing it:

- adds the package `convex-back-office`, and updates `convex` to 1.52 if it is
  older
- adds the file `convex/backOffice.ts`, and a few lines to
  `convex/convex.config.ts` and `convex/http.ts`
- adds one page, such as `/backoffice`
- needs one environment variable on every deployment, with the app's address
- needs a stable id and a verified email address from the sign-in, which may
  take a change there

It leaves the app's tables, functions and other pages alone.

**Agents: install on a development deployment only.** Production is for the
person to do, with the steps under [Handing over](#4-hand-over).

## 1. Look up first

- **The Convex functions:** the folder with `_generated` in it, usually
  `convex/`. Run every `npx convex` command in the folder above it.
- **The deployment:** `CONVEX_DEPLOYMENT` in `.env.local` there. It has to start
  with `dev:`, `local:` or `anonymous:`. If it doesn't, or if
  `CONVEX_DEPLOY_KEY` is set, stop and ask. If it isn't there yet, start the
  app's backend first. If a script of the app does that, run the commands below
  with the environment variables that it sets.
- **The versions:** `convex` 1.52 or later, and `react` 18.3.1 or later. Does
  the project have a rule about packages that were just released?
- **The sign-in:** `convex/auth.config.ts`, and the provider around the app. Is
  there a recipe for it under [Who is signed in](#who-is-signed-in)? Without a
  sign-in that Convex knows about, [add that](https://docs.convex.dev/auth)
  first.
- **Does the sign-in verify email addresses?** Without that, nobody can join.
  Passwords in Convex Auth 0.x and in Better Auth only do it when the app has
  set that up. The recipes say how to tell.
- **The sign-in page:** its path, and how it knows where to go afterwards.
- **The framework** and its router.
- **What is there already:** `convex/convex.config.ts`, `convex/http.ts`, a
  `Content-Security-Policy`, middleware that guards pages, and something at
  `/backoffice`.
- **The address of the app:** in development, what the dev server prints. In
  production, look in the README and the settings for hosting.

## 2. Ask once

Ask all of this in one message, with your suggestions filled in:

1. Only if the sign-in doesn't verify email addresses: should it? It takes a
   service that sends email, and changes the sign-in for everyone. Suggest to do
   it separately, and until then mark only the owner as verified, in
   development. In production nobody can join without it.
2. Where should it live? Suggest `/backoffice`.
3. What is it called? Suggest "<Product> Back Office". AI apps show this name.
4. Who is the first owner? Suggest the email address they sign in to the app
   with. They need an account in development too.
5. What is the production address? Only if you couldn't find it.

Say it in the same message if the sign-in needs a setting that only they can
change, such as the claims in Clerk or WorkOS.

## 3. Install

The code has `/backoffice`, "Acme Back Office" and `http://localhost:3000` in
it. Put their answers there.

### Package

```sh
npm install convex-back-office
```

Use the app's own package manager. If `convex` is older than 1.52, add
`convex@^1.52.0` to the same command. In a monorepo, install it both in the
package with the Convex functions and in the web app.

If the app has `@convex-dev/mcp` itself, check that its version is still the one
it had. Back Office brings its own, and they can differ.

### Address

Set the address of the app that gets the page, without a path. This comes first,
because the functions don't deploy without it:

```sh
npx convex env set APP_URL http://localhost:3000
```

If a variable such as `SITE_URL` has this address already, use that one instead
of `APP_URL` everywhere below. In a monorepo it can be the address of another
app.

**Every new deployment needs it before its first push.** So add it wherever the
project sets up others, such as start scripts, CI and the README.

### Component

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import { v } from "convex/values";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp({ env: { APP_URL: v.string() } });
app.use(backOffice);

export default app;
```

If the file exists, add the import, `APP_URL` in `env`, and `app.use`. Variables
that the app reads with `process.env` don't have to be listed.

### Functions

Copy the whole list of names. This `getUser` is for Clerk, and for other
providers whose token has the email address in it. **First read
[Who is signed in](#who-is-signed-in),** and take what it has for your sign-in:
[Clerk](#clerk), [Convex Auth 0.x](#convex-auth-versions-0x),
[Convex Auth 2](#convex-auth-version-2), [WorkOS AuthKit](#workos-authkit),
[Better Auth](#better-auth) or [another one](#another-sign-in).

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
  createKey,
} = createBackOffice(components.backOffice, {
  name: "Acme Back Office",
  url: `${env.APP_URL}/backoffice`, // the full address of the page
  getUser,
});
```

If the app has a `convex/backOffice.ts` already, use another file name, and
`api.<that name>` on the page.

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
anywhere before the export. An MCP server that the app has already keeps working
next to this one, which is at `/back-office/mcp`.

**Check.** Run `npx convex dev` and leave it running, unless it is already. It
says "Installed component backOffice" and "Convex functions ready!", which can
take a minute the first time. Then, in another terminal:

```sh
npx convex run backOffice:me
curl -i -X POST <CONVEX_SITE_URL>/back-office/mcp
```

The first gives `"status": "signed_out"`. The second gives a 401 with a
`www-authenticate` header. `npx convex env get CONVEX_SITE_URL` has the address
for it.

### Page

```tsx
// BackOfficePage.tsx
import { BackOffice } from "convex-back-office/react";
import "convex-back-office/styles.css";
import { api } from "../convex/_generated/api";
import { SignOutButton } from "./SignOutButton";

export default function BackOfficePage() {
  return (
    // Back Office is as tall as its content, and grows to fill a column.
    <div
      style={{ display: "flex", flexDirection: "column", minHeight: "100dvh" }}
    >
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
- **`signIn`** is for people who are signed out. Change it to what fits under
  [Coming back after signing in](#coming-back-after-signing-in).
- **`signOut`** is for people whose account can't come in, so that they can use
  another. Give it the app's own button.

Render the page under the app's Convex provider, without the app's own header
and menu, at `/backoffice` **and every path below it.** It has pages such as
`/backoffice/tasks/12`.

**Vite with React Router.** Loading it only when it is needed keeps about 100 KB
out of the rest of the app:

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

**TanStack Router and TanStack Start.** Server rendering can stay on:

```tsx
// src/routes/backoffice.$.tsx
import { createFileRoute } from "@tanstack/react-router";
import BackOfficePage from "../BackOfficePage";

export const Route = createFileRoute("/backoffice/$")({
  component: BackOfficePage,
});
```

**Next.js, App Router.** Make `BackOfficePage.tsx` the file
`app/backoffice/[[...path]]/page.tsx`, with `"use client"` as its first line.
The import of the styles stays in it, and server rendering can stay on. With
single brackets, `/backoffice` itself would be missing. If the root layout has
the app's header, move that into the layout of a
[route group](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups)
with the other pages.

**No router.** Choose by the address, where the app chooses what to render:

```tsx
const isBackOffice = /^\/backoffice(\/|$)/.test(window.location.pathname);
```

**Another framework.** Any route that catches `/backoffice` and all below it
will do. The host has to serve the app at those addresses too.

### Coming back after signing in

`returnTo` is where they were, such as `/backoffice/tasks/12`. Someone who
connects an AI app comes with `/backoffice/connect?request=…`, and has to come
back to exactly that.

**If the sign-in page takes an address to return to already,** use its parameter
in the link above, and leave its own check as it is. Otherwise, if the sign-in
library can do it, let it:

- **Clerk:**
  `<SignInButton forceRedirectUrl={returnTo} signUpForceRedirectUrl={returnTo} />`
- **Convex Auth 0.x,** except for passwords: a button with
  `signIn("google", { redirectTo: returnTo })`
- **Convex Auth 2,** with OAuth: its button comes back to the page that it is on
- **Better Auth:** a button with
  `authClient.signIn.social({ provider: "google", callbackURL: returnTo })`
- **WorkOS in Next.js:** a link to a route that redirects to
  `await getSignInUrl({ returnTo })`
- **WorkOS in the browser:** a button with `signIn({ state: { returnTo } })`,
  and an
  [`onRedirectCallback`](https://github.com/workos/authkit-react#passing-data-through-auth-flows)
  that goes there
- **A form that stays on the page:** `signIn={<SignInForm />}`

For the rest, do this on the sign-in page, where it sends people once they are
in. Anyone can write such a link, so the origin in front keeps them on the app's
own site:

```ts
const returnTo = new URLSearchParams(window.location.search).get("return_to");
const path = returnTo?.startsWith("/") ? returnTo : "/"; // or where they usually go
window.location.assign(window.location.origin + path);
```

If middleware sends signed-out people to the sign-in page, it has to keep the
whole address too, with what is after the `?`. Or let it skip `/backoffice`,
which shows nothing to people who are signed out.

### If the app has a Content-Security-Policy

Add these where it has such a part:

- `connect-src`: both `https://<deployment>.convex.cloud` and
  `wss://<deployment>.convex.cloud`. Files need the first.
- `img-src`: `blob:` for pictures on tasks, and where profile pictures come
  from. HTML files can have pictures from any site, which people can choose to
  see. That takes `https:`.
- `style-src`: `'unsafe-inline'`, or HTML files on tasks lose their looks. A
  nonce or a hash in it switches that off, so `/backoffice` then needs a policy
  of its own, without one in this part. A browser keeps the policy of the page
  it loaded first. So people have to get there by a full page load, also after
  signing in, and not through the app's router.

### Check the page

Run the app's type check, which also finds names that are missing from the list.
Open `/backoffice`, and `/backoffice/tasks/1` directly: both show "Sign in to
continue".

### First owner

```sh
npx convex run --component backOffice staff:addOwner '{"email":"you@example.com"}'
```

This invites them. It is safe to run again, and also the way back in when no
owner can get in any more.

**Check.** Ask the person to sign in with that address, open `/backoffice` and
press Join. Then ask them to **sign out, sign in again and open it once more.**
They should still be in. If they aren't, the `id` changes with every sign-in.
This shows who has joined, with `status` "active":

```sh
npx convex data --component backOffice staff
```

Look at the board, on a wide screen and on a phone's. For the app's own font and
colors, see
[Making it look like yours](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md#making-it-look-like-yours).

## 4. Hand over

Tell the person what you added, what you checked and what you couldn't check.
Nothing in the app links to the page yet, so offer to add a link for staff. Then
give them these steps, with their own addresses filled in.

**To put it in production:**

1. Change the sign-in there too, such as the claims in Clerk or WorkOS, or
   verifying email addresses.
2. Set the address before you deploy, because the deploy fails without it:
   `npx convex env set --prod APP_URL https://acme.com`
3. If you use preview deployments, give them an `APP_URL` too, as a default in
   the project's settings in the Convex dashboard.
4. Deploy the way you always do.
5. Invite yourself:
   `npx convex run --prod --component backOffice staff:addOwner '{"email":"you@example.com"}'`
6. Sign in, open `https://acme.com/backoffice` and press Join.

**Then, in the Back Office:**

1. Choose the time zone when the board asks for it, before you plan any tasks.
2. Add people under Staff. They don't get an email, so tell them to sign in with
   that address and open the page.
3. Connect your AI app. Settings has the address and the steps, and everyone on
   staff can do it for themselves. Claude on the web, on phones and on the
   desktop can't reach a Convex backend that runs on your own machine. Claude
   Code can.

**Remember:** blocking someone in the app doesn't stop an AI app they connected.
Remove them under Staff too.

Limits, functions, templates and what agents can do are in the
[reference](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md).

## Who is signed in

`getUser` runs in queries and mutations with the app's own `ctx`. Back Office
trusts what it returns:

- **`id`** must stay the same for a person forever, and never go to someone
  else. Choose it before anyone joins: another one later locks everybody out.
  `identity.subject` alone is only safe with a single provider in
  `convex/auth.config.ts`, as two of them can use the same one.
- **`emailVerified`** must be true only if the person proved that the address is
  theirs. With `false`, they can't join. **Never return `true` for everyone.**
  Anyone could then sign up with an owner's address and get in.
- **`email`** must not come from a field that people can edit themselves, unless
  an edit also ends the verification.
- **`name`** can be `""`. **`image`** is the address of a picture, and optional.

An admin check in the app isn't needed for this. Back Office has its own staff
list, and signing in alone gives access to nothing.

To see what a token really has in it, put `console.log(identity)` in `getUser`
for a moment, open the page and look at `npx convex logs`.

### Clerk

Keep the `getUser` from [Functions](#functions). The token has
[no name or email by default](https://clerk.com/docs/guides/sessions/session-tokens),
so the person has to add them in the Clerk dashboard, on the page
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
`convex`, add the claims there instead.

`email_verified` says that the person has a verified address, and not which one.
So this is only safe while Clerk verifies email addresses at sign-up.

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

Never use `tokenIdentifier` or `subject` as the `id` here. They have the session
in them, so they change with every sign-in.

- **Email codes and magic links** verify the address.
- **Passwords** do it only
  [with `verify`](https://labs.convex.dev/auth/config/passwords#email-verification-setup).
  Without it, people can't join. With it, they enter a code from an email when
  they sign up, and those with an account at their next sign-in. To go on
  without it, set `emailVerificationTime` to `Date.now()` on one person's row in
  `users`, once you know that the account is theirs. Use the Convex dashboard,
  or an `internalMutation` that you delete afterwards.
- **A `createOrUpdateUser` of the app's own** has to set `emailVerificationTime`
  itself, and only for a verified address.
- **OAuth** counts
  [every address from the provider](https://labs.convex.dev/auth/advanced) as
  verified. That is right for Google. GitHub and Discord also give out addresses
  that aren't. Change those in the app's `convex/auth.ts`, so that they return
  only verified ones, and keep its other settings. For Discord, that is a
  `profile` with `email: profile.verified ? profile.email : undefined`. For
  GitHub:

```ts
// convex/auth.ts
import GitHub, { type GitHubEmail } from "@auth/core/providers/github";
import { convexAuth } from "@convex-dev/auth/server";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    GitHub({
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
    }),
  ],
});
```

This counts from the next sign-in on. An unverified address that was stored
before still passes for a verified one.

If another provider doesn't say whether an address is verified, don't pass it
on. Its people can't join then, and there is no safe way around that.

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
app's `createUser` and `onSignIn`. Then leave out the query, and return
`email: user.email ?? ""` and `emailVerified: user.emailVerified === true`. With
both kinds of sign-in, use the address from the query if there is one, and
otherwise the user's.

Here too, `tokenIdentifier` and `subject` change with every sign-in. A sign-in
with only a username has no address, so those people can't join.

### WorkOS AuthKit

Keep the `getUser` from [Functions](#functions), but with `identity.subject` as
the `id`. `tokenIdentifier` has the issuer in it, and AuthKit has two of those
for the same person. If the app also has a sign-in besides WorkOS, put `workos:`
in front of the id.

The token has
[no name or email by default](https://workos.com/docs/reference/authkit/session-tokens/access-token),
so the person has to add them in the WorkOS dashboard, under Authentication and
Features, in the [JWT template](https://workos.com/docs/authkit/jwt-templates).
Each WorkOS environment has its own. Copy the quotes exactly: with quotes around
`email_verified` it would be a text, and nobody could join.

```
{
  "name": "{{ user.first_name }} {{ user.last_name }}",
  "email": {{ user.email }},
  "email_verified": {{ user.email_verified }},
  "picture": {{ user.profile_picture_url }}
}
```

If the app uses the component
[`@convex-dev/workos-authkit`](https://github.com/convex/workos-authkit), it
needs no template:

```ts
import { authKit } from "./auth";

async function getUser(ctx: QueryCtx) {
  const user = await authKit.getAuthUser(ctx);
  if (!user) return null;
  return {
    id: user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(" "),
    email: user.email,
    emailVerified: user.emailVerified,
    image: user.profilePictureUrl,
  };
}
```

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

**If the app keeps that in its own users table,** look the person up by what the
token says. With other names for the table, index and fields:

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

The address and its verification have to come from the same row. Make sure that
the app sets the field only after the person proved the address, and clears it
when the address changes. Someone without a row then hears that their account
can't join. With null, they would be asked to sign in again.

**If neither knows whether an address is verified,** this can't be made safe.
Add an email check to the app first.

## Troubleshooting

- **`createBackOffice needs the full address of <BackOffice /> as url`:** set
  `APP_URL`, with `http://` or `https://` in front.
- **`Property '…' is missing in type`, or
  `Could not find public function for 'backOffice:…'`:** export that name in
  `convex/backOffice.ts`.
- **`Couldn't resolve api.backOffice.caller`:** export `caller` too, in the same
  file and under this name. The type check doesn't find this one.
- **``Could not find Convex client! `useQuery` must be used``:** the page isn't
  under the app's Convex provider, or there are two copies of `convex`.
- **"Sign in to continue", though they are signed in:** Convex doesn't know
  them. Look at `convex/auth.config.ts` and the provider around the app.
- **"Verify your email address first" or "This account can’t join":**
  `emailVerified` is false, or `email` is empty. See
  [Who is signed in](#who-is-signed-in). To go on in development, mark one
  account as verified in the sign-in's dashboard or table, and not in `getUser`.
- **"You’re not on the staff list":** they signed in with another address than
  the one you invited. If they were in before, their `id` has changed.
- **A 404 for `/backoffice/tasks/1`, but not for `/backoffice`:** the route
  isn't a catch-all, or the host doesn't serve the app for other paths.
- **An AI app can't connect:** compare the address with the one in Settings, and
  look for `registerRoutes(http)`. With an `httpPrefix` in `defineApp`, only
  keys work.

## Upgrading

Install the new version, read its
[changelog](https://github.com/cloudexible-labs/convex-back-office/blob/main/CHANGELOG.md),
and copy the list of names again from the guide in the new package. Then do the
checks under [Install](#3-install) again.

## Removing

Take out the page and its route, the lines in `convex/http.ts` and
`convex/convex.config.ts`, and `convex/backOffice.ts`. Run
`npx convex dev --once`, which says "Unmounted component backOffice", and
uninstall the package. Remove `APP_URL` too, if nothing else uses it.

The tasks and files stay in the deployment, and are there again when you add it
back.

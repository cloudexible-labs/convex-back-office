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

- adds the package `convex-back-office` and the file `convex/backOffice.ts`
- adds a few lines to `convex/convex.config.ts` and `convex/http.ts`
- adds one page, such as `/backoffice`, and a header against framing it
- sets one environment variable on the development deployment
- needs a stable id and a verified email address from the sign-in, which may
  take a setting there

It leaves the app's tables, functions and other pages alone.

**Agents: install on a development deployment only.** Production is for the
person to do, with the steps under [Handing over](#4-hand-over).

## 1. Look up first

- **The Convex functions:** the folder with `_generated` in it, usually
  `convex/`. Run every `npx convex` command in the folder above it.
- **The deployment:** `CONVEX_DEPLOYMENT` in `.env.local` there. It has to start
  with `dev:`, `local:` or `anonymous:`. If it doesn't, or if
  `CONVEX_DEPLOY_KEY` is set, stop and ask.
- **The versions:** `convex` 1.52 or later, and `react` 18.3.1 or later. Update
  an older `convex` first.
- **The sign-in:** `convex/auth.config.ts`, and the provider around the app. Is
  there a recipe for it under [Who is signed in](#who-is-signed-in)? Without a
  sign-in that Convex knows about, [add that](https://docs.convex.dev/auth)
  first.
- **The sign-in page:** its path, and how it knows where to go afterwards.
- **The framework,** its router and where the host is configured.
- **What is there already:** `convex/convex.config.ts`, `convex/http.ts`, a
  `Content-Security-Policy`, middleware that guards pages, and something at
  `/backoffice`.
- **The address of the app:** in development, what the dev server prints. In
  production, look in the README and the settings for hosting. A variable in
  `npx convex env list`, such as `SITE_URL`, may have it already.

## 2. Ask once

Ask all of this in one message, with your suggestions filled in:

1. Where should it live? Suggest `/backoffice`.
2. What is it called? Suggest "<Product> Back Office". AI apps show this name.
3. Who is the first owner? Suggest the email address they sign in to the app
   with.
4. What is the production address? Only if you couldn't find it.

Say it in the same message if the sign-in needs a setting that only they can
change, such as the claims in Clerk or WorkOS.

## 3. Install

The code has `/backoffice`, "Acme Back Office" and `http://localhost:3000` in
it. Put their answers there.

### Package

```sh
npm install convex-back-office
```

Use the app's own package manager. In a monorepo, install it both in the package
with the Convex functions and in the web app.

### Address

Set the address of the app, without a path. This comes first, because the
functions don't deploy without it:

```sh
npx convex env set APP_URL http://localhost:3000
```

If a variable such as `SITE_URL` has this address already, use that one instead
of `APP_URL` everywhere below.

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

Copy the whole list of names. **Replace `getUser` with the one for your
sign-in,** from [Who is signed in](#who-is-signed-in).

```ts
// convex/backOffice.ts
import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api";
import { env, type QueryCtx } from "./_generated/server";

async function getUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null; // signed out
  return {
    id: identity.tokenIdentifier,
    name: identity.name ?? "",
    email: identity.email ?? "",
    emailVerified: identity.emailVerified === true,
    image: identity.pictureUrl,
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

**Check.** Run `npx convex dev --once`, unless `npx convex dev` is running. It
says "Installed component backOffice" and "Convex functions ready!". Then:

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

export default function BackOfficePage() {
  return (
    <BackOffice
      api={api.backOffice}
      basePath="/backoffice"
      signIn={(returnTo) => (
        <a href={`/sign-in?return_to=${encodeURIComponent(returnTo)}`}>
          Sign in
        </a>
      )}
    />
  );
}
```

Import `api` the way the rest of the app does. Then:

1. Render the page under the app's Convex provider, at `/backoffice` **and every
   path below it,** because it has pages such as `/backoffice/tasks/12`. See
   [Where to show it](#where-to-show-it). Leave out the app's own header and
   menu.
2. Have the sign-in come back to where people were. See
   [Coming back after signing in](#coming-back-after-signing-in).
3. Keep other sites from showing it in a frame. See
   [The frame header](#the-frame-header).

**Check.** Run the app's type check, which also finds names that are missing
from the list. Open `/backoffice`, and `/backoffice/tasks/1` directly: both show
"Sign in to continue". `curl -I <address>/backoffice` shows the header, if the
dev server sends it.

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

## 4. Hand over

Tell the person what you added, what you checked and what you couldn't check.
Then give them these steps, with their own addresses filled in.

**To put it in production:**

1. Change the sign-in there too, such as the claims in Clerk or WorkOS.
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

Colors, limits, functions, templates and what agents can do are in the
[reference](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md).

## Who is signed in

`getUser` runs in queries and mutations with the app's own `ctx`. Back Office
trusts what it returns:

- **`id`** must stay the same for a person forever, and never go to someone
  else. Choose it before anyone joins: another one later locks everybody out.
- **`emailVerified`** must be true only if the person proved that the address is
  theirs. With `false`, they can't join. **Never return `true` for everyone.**
  Anyone could then sign up with an owner's address and get in.
- **`email`** must not come from a field that people can edit themselves, unless
  an edit also ends the verification.
- **`name`** can be `""`. **`image`** is the address of a picture, and optional.

**If the app has an admin check,** you can ignore it. Back Office has its own
staff list, and signing in alone gives access to nothing. If you want both,
return null for people who aren't admins. That keeps them out of the interface,
but doesn't stop an AI app they connected before.

**If the app has a users table,** use it only where a recipe does.

To see what a token really has in it, put `console.log(identity)` in `getUser`
for a moment, open the page and look at `npx convex logs`.

### Clerk

Keep the `getUser` from the file above. The token has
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
  Without it, people can't join.
- **A `createOrUpdateUser` of the app's own** has to set `emailVerificationTime`
  itself, and only for a verified address.
- **OAuth** counts
  [every address from the provider](https://labs.convex.dev/auth/advanced) as
  verified. That is right for Google. GitHub and Discord also give out addresses
  that aren't. Change those in the app's `convex/auth.ts`, so that they return
  only verified ones, and keep its other settings:

```ts
// convex/auth.ts
import Discord from "@auth/core/providers/discord";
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
    Discord({
      profile: (profile) => ({
        id: profile.id,
        name: profile.global_name ?? profile.username,
        email: profile.verified ? profile.email : undefined,
      }),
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

```ts
async function getUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const { picture } = identity;
  return {
    id: identity.subject,
    name: identity.name ?? "",
    email: identity.email ?? "",
    emailVerified: identity.email_verified === true,
    image: typeof picture === "string" ? picture : undefined,
  };
}
```

The `id` isn't `tokenIdentifier`, as that has the issuer in it, and AuthKit has
two of those for the same person. If the app also has a sign-in besides WorkOS,
put `workos:` in front of the id.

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

Look at the provider in `convex/auth.config.ts`:

- **With a `domain`,** such as Auth0, Convex reads the
  [standard OpenID claims](https://docs.convex.dev/auth/functions-auth). Keep
  the `getUser` from the file above.
- **With `type: "customJwt"`,**
  [claims keep the names they have in the token](https://docs.convex.dev/auth/advanced/custom-jwt),
  so `emailVerified` and `pictureUrl` are always missing. Use the first
  `getUser` under [WorkOS](#workos-authkit), with `identity.tokenIdentifier` as
  the `id`.

Check in a real token that `sub` is the person and not the session, and that
`email_verified` is `true` and not `"true"`. If neither the token nor the app
knows whether an address is verified, this can't be made safe. Add an email
check to the app first.

## Where to show it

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
single brackets, `/backoffice` itself would be missing.

**No router.** Choose by the address, where the app chooses what to render:

```tsx
const isBackOffice = /^\/backoffice(\/|$)/.test(window.location.pathname);
```

**Another framework.** Any route that catches `/backoffice` and all below it
will do. The host has to serve the app at those addresses too.

**A monorepo.** The page goes in the web app, and imports `api` from the package
with the Convex functions, like other pages there.

**A domain of its own.** Use `basePath="/"`, and a `url` without a path. Other
paths on that domain, such as a sign-in page, have to be matched before it. The
sign-in library has to allow the domain as well.

### Coming back after signing in

`returnTo` is where they were, such as `/backoffice/tasks/12`. Someone who
connects an AI app comes with `/backoffice/connect?request=…`, and has to come
back to exactly that. If the sign-in library can do it, let it:

- **Clerk:**
  `<SignInButton forceRedirectUrl={returnTo} signUpForceRedirectUrl={returnTo} />`
- **Convex Auth 0.x:** a button with
  `signIn("google", { redirectTo: returnTo })`
- **Better Auth:** a button with
  `authClient.signIn.social({ provider: "google", callbackURL: returnTo })`
- **WorkOS in Next.js:** a link to a route that redirects to
  `await getSignInUrl({ returnTo })`
- **WorkOS in the browser:** a button with `signIn({ state: { returnTo } })`,
  and an
  [`onRedirectCallback`](https://github.com/workos/authkit-react#passing-data-through-auth-flows)
  that goes there
- **A form that stays on the page:** `signIn={<SignInForm />}`

Otherwise, link to the sign-in page as above, and go back from there once they
are in. Anyone can write such a link, so never leave the app's own site:

```ts
const returnTo = new URLSearchParams(window.location.search).get("return_to");
const path = returnTo?.startsWith("/") ? returnTo : "/";
window.location.assign(window.location.origin + path);
```

If middleware sends signed-out people to the sign-in page, it has to keep the
whole address too, with what is after the `?`. Or let it skip `/backoffice`,
which shows nothing to people who are signed out.

### The frame header

Without this header, another site could show Back Office inside of its own page,
cover it, and have people press buttons they can't see:

```
Content-Security-Policy: frame-ancestors 'none'
```

If people get to Back Office by a link inside the app, without a reload, the
header of the page they opened first counts. So send it with every page if the
app is never meant to be in a frame.

**Next.js:**

```ts
// next.config.ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/backoffice/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

export default nextConfig;
```

**Vercel,** for anything but Next.js:

```json
{
  "headers": [
    {
      "source": "/backoffice(.*)",
      "headers": [
        { "key": "Content-Security-Policy", "value": "frame-ancestors 'none'" }
      ]
    }
  ]
}
```

That is `vercel.json`. **Netlify and Cloudflare** read a file `_headers` in the
folder that is published. Vite puts it there from `public/_headers`:

```
/backoffice
  Content-Security-Policy: frame-ancestors 'none'
/backoffice/*
  Content-Security-Policy: frame-ancestors 'none'
```

This is for static files only, on
[Netlify](https://docs.netlify.com/manage/routing/headers/) and on
[Cloudflare](https://developers.cloudflare.com/workers/static-assets/headers/).
A page that is made by a function or a Worker has to set the header itself.

**If the app has a `Content-Security-Policy` already,** add
`frame-ancestors 'none'` to that one instead of sending two. Also add these
where it has such a part:

- `connect-src`: both `https://<deployment>.convex.cloud` and
  `wss://<deployment>.convex.cloud`. Files need the first.
- `img-src`: `blob:` for pictures on tasks, and where profile pictures come
  from.
- `style-src`: `'unsafe-inline'`, or HTML files on tasks lose their looks. A
  nonce or a hash in it switches that off.

## Troubleshooting

- **`ERESOLVE` with `peer convex@"^1.52.0" from convex-back-office`:** update
  `convex` first.
- **`createBackOffice needs the full address of <BackOffice /> as url`:** set
  `APP_URL`, with `http://` or `https://` in front.
- **`Property '…' is missing in type`, or
  `Could not find public function for 'backOffice:…'`:** export that name in
  `convex/backOffice.ts`.
- **`Couldn't resolve api.backOffice.caller`:** export `caller` too, in the same
  file and under this name. The type check doesn't find this one.
- **`InternalServerError` from `staff:addOwner`:** the name after `--component`
  is `backOffice`, with a capital O.
- **``Could not find Convex client! `useQuery` must be used``:** the page isn't
  under the app's Convex provider, or there are two copies of `convex`.
- **"Sign in to continue", though they are signed in:** Convex doesn't know
  them. Look at `convex/auth.config.ts` and the provider around the app.
- **"Verify your email address first":** `emailVerified` is false. See
  [Who is signed in](#who-is-signed-in). To go on in development, mark your own
  account as verified in the sign-in's dashboard or table, and not in the code.
- **"You’re not on the staff list":** they signed in with another address than
  the one you invited. If they were in before, their `id` has changed.
- **"This page didn’t load":** look at the browser's console and
  `npx convex logs`.
- **"Open this page by itself":** an AI app can't be allowed inside of a frame.
- **"The file didn’t get through":** the `https://` address of the deployment is
  missing from `connect-src`.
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

Take out the page, its route and header, the lines in `convex/http.ts` and
`convex/convex.config.ts`, and `convex/backOffice.ts`. Run
`npx convex dev --once`, which says "Unmounted component backOffice", and
uninstall the package. Remove `APP_URL` too, if nothing else uses it.

The tasks and files stay in the deployment, and are there again when you add it
back. `npx convex export --path backup.zip --include-file-storage` makes a copy.

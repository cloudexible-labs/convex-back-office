# Convex Back Office

[![npm version](https://badge.fury.io/js/convex-back-office.svg)](https://badge.fury.io/js/convex-back-office)

<!-- START: Include on https://convex.dev/components -->

A task board for the people who run your Convex app, and their AI agents. Think
of GitHub Issues, installed inside your product. It keeps its own staff list and
its own tables, and works with any sign-in.

[How it is designed](./docs/design.md) ·
[Report a bug or ask for a feature](https://github.com/cloudexible-labs/convex-back-office/issues)

## Installation

```sh
npm install convex-back-office
```

**1. Add the component.**

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp();
app.use(backOffice);

export default app;
```

**2. Export its functions, and say who is signed in.**

```ts
// convex/backOffice.ts
import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api";
import type { QueryCtx } from "./_generated/server";

export const {
  me,
  join,
  listStaff,
  addStaff,
  setStaffRole,
  removeStaff,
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
  addComment,
  editComment,
  deleteComment,
} = createBackOffice(components.backOffice, {
  getUser: async (ctx: QueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null; // signed out
    return {
      id: identity.subject,
      name: identity.name ?? "",
      email: identity.email ?? "",
      emailVerified: identity.emailVerified ?? false,
      image: identity.pictureUrl,
    };
  },
});
```

`getUser` runs in queries and mutations with your app's own `ctx`, so it can
also read your users table. Back Office trusts what it returns:

- `id` must never change for a person, and never be given to someone else.
- `emailVerified` must only be true when the person has proved the address is
  theirs. An invitation can't be claimed without it. Check what your sign-in
  provider sends: custom JWT providers pass claims on under the names they have
  in the token, such as `email_verified`.

**3. Add yourself as the first owner.** With `npx convex dev` running, or after
deploying:

```sh
npx convex run --component backOffice staff:addOwner '{"email":"you@example.com"}'
```

Add `--prod` for your production deployment. Then sign in to your app with that
email address and join. It is safe to run again, and also the way back in if the
owners lose their accounts.

## Who can do what

|                                                           | Signed in | Member    | Owner     |
| --------------------------------------------------------- | --------- | --------- | --------- |
| See where they stand (`me`), claim an invitation (`join`) | yes       | yes       | yes       |
| See and change every task, comment, see the staff list    | no        | yes       | yes       |
| Edit or delete a comment                                  | no        | their own | their own |
| Add and remove staff, change roles                        | no        | no        | yes       |

All of this is checked on the server, on every call.

An invitation is claimed once, by a signed-in person whose verified email
matches. After that they are known by their user id, so changing their email
later neither gives nor takes away access.

## Errors

Expected errors are `ConvexError`s whose `data` is `{ code, message }`. The
message is written for the person using the app.

| Code         | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `signed_out` | `getUser` returned null                                         |
| `not_staff`  | They aren't active staff, or there is no invitation to claim    |
| `not_owner`  | Only owners can do this                                         |
| `not_author` | Only the person who wrote the comment can do this               |
| `not_found`  | There is no such task, comment or staff member                  |
| `invalid`    | The input breaks a rule. The message says which                 |
| `conflict`   | Not possible as things are now, such as removing the last owner |

## Testing your app

```ts
import { convexTest } from "convex-test";
import backOfficeTest from "convex-back-office/test";

const t = convexTest(schema, modules);
backOfficeTest.register(t);
```

<!-- END: Include on https://convex.dev/components -->

## Developing

```sh
npm ci
npm run dev
```

This runs the example app's backend on your machine, without a Convex account.
In a second terminal, `npm run seed` adds sample staff and tasks, and
`npm run dev:frontend` starts the example app. See
[CONTRIBUTING.md](./CONTRIBUTING.md).

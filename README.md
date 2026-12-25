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
} = createBackOffice(components.backOffice, {
  getUser: async (ctx: QueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null; // signed out
    return {
      id: identity.tokenIdentifier,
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

- `id` must never change for a person, and never be given to someone else. The
  id of a document in your own users table works too. `identity.subject` alone
  is only safe with a single sign-in provider, as two of them can use the same
  one. Choose before people join: a different id later locks everyone out.
- `emailVerified` must only be true when the person has proved the address is
  theirs. An invitation can't be claimed without it. Check what your sign-in
  provider sends: custom JWT providers pass claims on under the names they have
  in the token, such as `email_verified`.
- `image` is the address of a picture. A `data:` URL is ignored, because every
  card on the board carries it.

**3. Show it.** Render `<BackOffice />` under your app's Convex provider, at
every path that starts with `basePath`:

```tsx
import { BackOffice } from "convex-back-office/react";
import "convex-back-office/styles.css";
import { api } from "../convex/_generated/api";

export function BackOfficePage() {
  return (
    <BackOffice
      api={api.backOffice}
      basePath="/backoffice"
      signIn={<a href="/sign-in">Sign in</a>}
    />
  );
}
```

It has its own addresses, such as `/backoffice/tasks/12`, so the route has to be
a catch-all: `/backoffice/*` in React Router, or
`app/backoffice/[[...path]]/page.tsx` in Next.js, with `"use client"` at the
top. To give it a whole domain, use `basePath="/"`.

Under `ConvexProviderWithAuth`, or a provider made with it such as
`ConvexProviderWithClerk`, it waits for your sign-in library before it calls
anyone signed out.

| Prop       |                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `api`      | The functions from step 2                                                                          |
| `basePath` | Where it is in your app                                                                            |
| `signIn`   | Optional. Shown to people who are signed out                                                       |
| `theme`    | Optional. `"light"`, `"dark"` or `"system"`. Without it, it follows your page's CSS `color-scheme` |

**4. Add yourself as the first owner.** With `npx convex dev` running, or after
deploying:

```sh
npx convex run --component backOffice staff:addOwner '{"email":"you@example.com"}'
```

Add `--prod` for your production deployment. Then sign in to your app with that
email address, open `/backoffice` and join. It is safe to run again.

It is also the way back in when no owner can get in any more, even with an email
address that is on the staff list already. The entry of the old account stays,
in case someone still uses it, so remove it once you have joined. To let other
people in with a new account, remove their old entry and add them again.

## Making it look like yours

Everything in the stylesheet is under one class, so it changes nothing else in
your app, and it doesn't need a CSS reset. Set any of these on `:root`, or on an
element around `<BackOffice />`:

| Variable                                          | What it changes                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------ |
| `--back-office-font`                              | Font family. `inherit` uses your app's                             |
| `--back-office-accent`, `--back-office-on-accent` | Main buttons, links and focus rings, and the text on those buttons |
| `--back-office-background`                        | Behind everything                                                  |
| `--back-office-surface`                           | Cards, fields and dialogs                                          |
| `--back-office-text`, `--back-office-muted`       | Text, and less important text                                      |
| `--back-office-border`                            | Lines between things                                               |
| `--back-office-radius`                            | Corners                                                            |

Give a color for each theme with `light-dark()`:

```css
:root {
  --back-office-accent: light-dark(#7a3fb8, #cda4f5);
  --back-office-on-accent: light-dark(white, black);
}
```

It is as tall as what's in it. To fill the page, put it in a flex column that
does. It needs a browser from mid-2024 or later.

## Who can do what

|                                                           | Signed in | Member    | Owner     |
| --------------------------------------------------------- | --------- | --------- | --------- |
| See where they stand (`me`), claim an invitation (`join`) | yes       | yes       | yes       |
| See and change every task, comment, see the staff list    | no        | yes       | yes       |
| Edit or delete a comment                                  | no        | their own | their own |
| Create, change, pause, resume and end schedules           | no        | yes       | yes       |
| Add files and versions, rename and move files             | no        | yes       | yes       |
| Delete a file                                             | no        | their own | yes       |
| Ask for approval, approve, and withdraw a request         | no        | yes       | yes       |
| Add and remove staff, change roles, set the time zone     | no        | no        | yes       |

All of this is checked on the server, on every call.

An invitation is claimed once, by a signed-in person whose verified email
matches. After that they are known by their user id, so changing their email
later neither gives nor takes away access.

## Start times and schedules

Moments, such as a task's `startAt`, are in milliseconds since 1970. The rule of
a schedule has clock times and dates instead, in the Back Office's time zone:

```ts
await createSchedule({
  title: "Send the weekly numbers",
  rule: {
    unit: "week", // or "day", "month" or "year"
    interval: 1, // 2 is every other week
    weekdays: ["mon", "thu"], // only for weeks
    time: "09:00",
    startDate: "2027-01-04",
    endDate: null,
  },
});
```

A schedule has one unfinished task at a time, and the next is made when that is
done. To make a task that is there already the first one, pass its id as
`taskId`.

The time zone is UTC until an owner chooses one. The board asks them to, and it
can be changed in Settings, or with `setTimeZone` and an IANA name such as
`"Europe/Paris"`. Best do that before anything else, because tasks that have a
start time by then keep the moment and not the clock time.

The calendar's address has what it shows, so
`/backoffice/calendar?view=week&date=2027-01-04` is a link to that week.

## Files and approvals

Files are added on a task, in a comment or in the library, with a button, by
dropping them or by pasting them. Cards on the board say when a task waits for
an approval.

If your app has a content security policy, it needs `blob:` in `img-src` to show
pictures. HTML files are shown in a frame that your policy applies to as well,
so without `'unsafe-inline'` in `style-src` they lose their looks.

`<BackOffice />` does the work. In your own code, adding a file takes three
steps, because the content goes straight to Convex:

```ts
const { uploadId, url, contentType } = await startUpload({});
const response = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": contentType }, // this one, not the file's own
  body: file,
});
const { storageId } = await response.json();
await finishUpload({ uploadId, storageId, fileName: file.name });
await addFile({ uploadId, taskId });
```

`addFileVersion` and `addComment` take an `uploadId` too. Each can be used once,
within a day, and only by the person who started it. A cron job in the component
deletes the rest every six hours.

| Function                               |                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `listFiles`                            | The library, page by page. Takes `text`, `type` and `taskId`                          |
| `getFile`, `listFileVersions`          | One file, and its versions                                                            |
| `readFile`                             | An action that returns the content of a version                                       |
| `addFile`, `addFileVersion`            | Use an upload. Without a `taskId`, a file is only in the library                      |
| `renameFile`, `moveFile`, `deleteFile` | A `taskId` of null takes a file off its task                                          |
| `requestApproval`                      | Moves the task to Needs you. Give a `nextStep` if there is something to do afterwards |
| `approveVersion`                       | Takes the version the person saw, and fails if the request has changed or ended since |
| `withdrawApproval`                     | Ends a request. So does a newer version, or moving the task out of Needs you by hand  |
| `caller`                               | Internal, for `readFile`. Keep it in the same file, and under this name               |

**Who can open a file.** Only active staff, checked on every call. A Convex
storage URL would open for anyone who has it, until the file is deleted, so Back
Office never gives those out. It returns the bytes instead.

**Showing a file yourself.** The `contentType` from `readFile` is safe for a
`Blob`: a picture's own type, plain text for all text, or a download. For text
it has the `charset` to read it with, which isn't always UTF-8. Never make a
`Blob` with the type `text/html`, as that runs as a page of your app. Show HTML
with `srcdoc` in an `<iframe sandbox="">`. That alone still lets it load things
from other sites, and so tell them that someone opened it.

**From a server,** such as one for people's agents, call the component's own
functions with an `actor` of `{ userId, via: "mcp" }`. It works for everything
except `approvals.approve`, which refuses it. Only ever say `"app"` for what the
person did themselves.

## Limits

|                                   |                             |
| --------------------------------- | --------------------------- |
| One version of a file             | 10 MB                       |
| Versions of a file                | 100                         |
| Files in a comment                | 10                          |
| File names, and task titles       | 200 characters              |
| What happens after an approval    | 500 characters              |
| Descriptions and comments         | 50,000 characters           |
| Labels                            | 20 on a task, 50 characters |
| Active staff and open invitations | 200                         |
| Schedules that haven't ended      | 100                         |

A file that turns out too large is refused after it has arrived, and deleted
about a day later.

## Errors

Expected errors are `ConvexError`s whose `data` is `{ code, message }`. The
message is written for the person using the app.

| Code         | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `signed_out` | `getUser` returned null                                         |
| `not_staff`  | They aren't active staff, or there is no invitation to claim    |
| `not_owner`  | Only owners can do this                                         |
| `not_author` | Only who wrote the comment, or who added the file and owners    |
| `app_only`   | Only a person in the interface can do this, and not their agent |
| `not_found`  | There is no such task, schedule, comment, file or staff member  |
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
In a second terminal, `npm run seed` adds sample staff, tasks, schedules and
files, and `npm run dev:frontend` starts the example app at
<http://localhost:5173/backoffice>. Its sign-in is pretend and only for trying
things out: you pick a made-up person from a list, without a password. See
[CONTRIBUTING.md](./CONTRIBUTING.md).

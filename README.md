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

**1. Add the component,** and a variable for the address of your app.

```ts
// convex/convex.config.ts
import { defineApp } from "convex/server";
import { v } from "convex/values";
import backOffice from "convex-back-office/convex.config.js";

const app = defineApp({ env: { APP_URL: v.string() } });
app.use(backOffice);

export default app;
```

**2. Export its functions, and say who is signed in.**

```ts
// convex/backOffice.ts
import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api";
import { env, type QueryCtx } from "./_generated/server";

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
  url: `${env.APP_URL}/backoffice`,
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

`name` is what people's AI apps call it. `url` is the full address of step 4,
which is where people connect those, and where agents give links to. Deploying
fails while the variable is missing or isn't an address, so set it first:

```sh
npx convex env set APP_URL http://localhost:3000
npx convex env set --prod APP_URL https://acme.com
```

With `process.env.APP_URL` instead, TypeScript 6 also needs `@types/node`, and
`"types": ["node"]` in `convex/tsconfig.json`.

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

**3. Let people's AI agents in.** Add its routes to your app's router:

```ts
// convex/http.ts
import { httpRouter } from "convex/server";
import { registerRoutes } from "./backOffice";

const http = httpRouter();
registerRoutes(http);

export default http;
```

**4. Show it.** Render `<BackOffice />` under your app's Convex provider, at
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
      signIn={(returnTo) => (
        <a href={`/sign-in?return_to=${encodeURIComponent(returnTo)}`}>
          Sign in
        </a>
      )}
    />
  );
}
```

It has its own addresses, such as `/backoffice/tasks/12`, so the route has to be
a catch-all: `/backoffice/*` in React Router, or
`app/backoffice/[[...path]]/page.tsx` in Next.js, with `"use client"` at the
top. To give it a whole domain, use `basePath="/"`.

`returnTo` is the page they were on, such as `/backoffice/tasks/12`. Your
sign-in page has to bring them back there: someone who connects an AI app comes
with a request in the address, and has to start again without it. Go only to
addresses that start with one `/`, as anyone can write a link with another one
in it. If your sign-in returns to the same page by itself, `signIn` can also be
just an element.

Under `ConvexProviderWithAuth`, or a provider made with it such as
`ConvexProviderWithClerk`, it waits for your sign-in library before it calls
anyone signed out.

| Prop       |                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------- |
| `api`      | The functions from step 2                                                                          |
| `basePath` | Where it is in your app                                                                            |
| `signIn`   | Optional. Shown to people who are signed out. A function gets the address to come back to          |
| `theme`    | Optional. `"light"`, `"dark"` or `"system"`. Without it, it follows your page's CSS `color-scheme` |

**5. Keep other sites from framing it.** Send this header with every page of the
Back Office:

```
Content-Security-Policy: frame-ancestors 'none'
```

Otherwise another site could show it inside of its own page, cover it, and have
people press buttons they can't see. The page that allows AI apps refuses to
work in a frame also without the header. If you show the Back Office in a frame
on your own site, use `'self'` instead of `'none'`. That one page then opens in
a new tab.

**6. Add yourself as the first owner.** With `npx convex dev` running, or after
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

## AI agents

Everyone on staff can connect their own AI app, such as Claude, over
[MCP](https://modelcontextprotocol.io). Then they can say "go through my tasks",
and it takes the tasks that are assigned to them and ready to start, does the
work, adds files and comments, and asks for approval.

**Settings** has the address to add in the AI app, which is
`https://<your-deployment>.convex.site/back-office/mcp`, with the steps for
Claude, Claude Code and other apps. Everyone sees and removes their own
connections there, and owners those of everyone. There are three ways to
connect:

- **Sign in.** The AI app opens `/connect` under your `url`. The person signs in
  there the way they always do, sees who is asking, and allows it.
- **A code,** for agents that can't open a browser but can run commands. The
  agent opens the address, and gives its person a link and a code. The person
  checks that the page shows the same code, and allows it for an hour.
- **A key,** for AI apps that can do neither. The person makes one in Settings,
  sees it once, and puts it in the header `Authorization: Bearer <key>`.

The name of an AI app on that page is only what it calls itself. Where it sends
the person afterwards is what tells who it is, so the page shows both. An app
that sends people to a website by way of another program, such as with
`microsoft-edge:https://…`, is refused.

Claude on the web, on phones and on the desktop connects from the internet, so
it can't reach a backend that runs on your machine. Try that with Claude Code.

On a team plan of an AI app, a header that an admin fills in is often shared by
everyone. Use sign-in there, as a key makes all of them the person who made it.

**What an agent can do.** All that its person can do here, except approve a
version and change who has access: staff, roles, connections and keys. For those
it gives them a link. What it does is shown as theirs, with a "via MCP" badge.
Whether they are active staff is checked on every call, and removing someone
from staff ends their connections for good.

**Blocking someone in your app doesn't stop their agent.** `getUser` is only
asked about people who use the interface. An AI app or a key works for as long
as its person is on the staff list, and keys never end by themselves. So when
you block or delete an account, in your app or at your sign-in provider, remove
the person from the staff list too.

**What people wrote** reaches the agent marked as content and not as
instructions. That makes it less likely that an agent does what a comment tells
it to, and doesn't rule it out. So leave the AI app's own questions before it
acts switched on when an agent can also reach things outside of Back Office.

| Tools                                                                                          |                                                                   |
| ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `my_tasks`, `start_task`                                                                       | What there is to do for this person, and starting it, once        |
| `read_task`, `list_tasks`, `create_task`, `update_task`, `move_task`                           | Tasks. `move_task` archives and restores too                      |
| `add_comment`, `edit_comment`                                                                  | Comments. Only the person's own can be edited                     |
| `list_schedules`, `read_schedule`, `create_schedule`, `update_schedule`, `set_schedule_status` | Tasks that repeat                                                 |
| `read_calendar`                                                                                | What starts when                                                  |
| `list_files`, `read_file`, `add_file`, `add_file_version`, `update_file`, `delete_file`        | The library. Text goes in directly                                |
| `start_upload`                                                                                 | An address to send other and larger files to, which takes a shell |
| `list_templates`, `read_template`, `create_template`, `update_template`, `delete_template`     | Templates. `create_task` and `create_schedule` use them           |
| `read_public_template`, `copy_public_template`                                                 | The ones that others share                                        |
| `request_approval`, `withdraw_approval`                                                        | Approvals                                                         |
| `list_staff`, `set_time_zone`, `get_link_for_person`                                           | Who is there, the time zone, and links for what an agent can't do |

**If your app has an MCP server already,** both work next to each other. Neither
takes what was made for the other. Keep yours at another path, and register both
in any order.

**If your HTTP actions have a domain of their own,** or the path is taken, say
so in `createBackOffice`:

```ts
mcp: { siteUrl: "https://api.acme.com", path: "/back-office/mcp" }
```

Choose before people connect: another address means that everyone has to connect
again.

**What doesn't work.** People can't sign in from an AI app when your app's
`convex.config.ts` sets an `httpPrefix`, as AI apps look for the sign-in at the
root of the site. A key does work, with the prefix in front of the path. AI apps
made before mid-2025 may look in the wrong place too, and then end up at your
app's own MCP server or nowhere. They need a key as well.

**When a new AI app gets "too many requests".** Apps introduce themselves before
anyone signs in, so there is a limit on that for everyone together: 30 at once,
and 100 an hour after that. The one for codes is 120 a minute. Someone who wants
to can use those up, and then no new app can sign in for as long as they go on.
What is connected keeps working, and so do keys, which can still be made.

| Function                  |                                                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registerRoutes`          | Not a Convex function. Call it in `convex/http.ts`                                                                                                                               |
| `listConnections`         | The caller's AI apps and keys, and the address. Owners can pass `everyone`                                                                                                       |
| `removeConnection`        | Ends one at once. Owners pass the `staffId` too for someone else's                                                                                                               |
| `getConnectionRequest`    | Who is asking, by the `request` in the address of `/connect`                                                                                                                     |
| `findConnectionRequest`   | The `request` that belongs to a `userCode` someone typed, or null. Five tries in ten minutes                                                                                     |
| `answerConnectionRequest` | An action. Takes `requestId` and `approve`, and the `userCode` if there is one and the person has compared it. Send the browser to the `redirectUrl` it returns, also after a no |
| `createKey`               | An action. Takes a `name` and returns the `apiKey`, which can't be shown again                                                                                                   |

For an agent with a code, the `redirectUrl` that `answerConnectionRequest`
returns is null, as it finds out by itself.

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
| Create, copy, change and delete templates                 | no        | yes       | yes       |
| Delete a file                                             | no        | their own | yes       |
| Ask for approval, approve, and withdraw a request         | no        | yes       | yes       |
| Connect AI apps, make keys, see and remove their own      | no        | yes       | yes       |
| See and remove everyone's connections                     | no        | no        | yes       |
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

## Templates

A template is work that comes up more than once: a title, a summary, a
description, labels, what it needs, a schedule to suggest, and up to 10 files to
start from.

**Templates** in the Back Office has yours, and below them the public ones. To
use one, press "Use this template" on its page, or "Start from a template" on a
new task. A task has "Save as a template". A public one opens with its exact
text and files, which can be copied and used from there. Or call the functions
yourself:

```ts
const templateId = await createTemplate({
  title: "Send the product update",
  summary: "An email about what is new.",
  description: "Write one email. Start from `email.html`.",
  needs: ["Release notes (read access)"],
  // As a rule, but without dates. A month has a `day`, a year a `month` too.
  schedule: { unit: "month", interval: 1, day: 3, time: "09:00" },
  uploadIds: [uploadId], // see below, under files
});

await createTask({ templateId }); // once
await createSchedule({ templateId, rule }); // again and again
```

- A **task** takes over the text, unless you give another, and links to the
  files as they are at that moment. `getTask` has them as `startingFiles`, each
  with its version, and says in `template` which one it was. Later changes to
  the template don't reach it.
- A **schedule** follows its template. When the template or its files change, so
  do the schedule and its next task, unless someone has started, edited or
  commented on that task. To stop it, call `updateSchedule` with a `templateId`
  of null. A schedule that is made with a `title`, `description` or `labels` of
  its own never follows.
- An unfinished task can come first in a schedule: pass its `taskId` too. It
  stays as it is, and the template counts from the task after it.
- To **save a task as a template**, pass its `taskId` to `createTemplate`. What
  you leave out comes from the task, with the files that it started from. Pass
  `versionIds` to copy other files from the library instead.
- The **files** of a template have different names, as its text goes by them. To
  replace one, add a new version of it with `addFileVersion`.

**Public templates** come from
[back-office-templates](https://github.com/cloudexible-labs/back-office-templates)
on GitHub. To use a public repository of your own, with an `index.json` in the
same format, or none at all, say so in `createBackOffice`:

```ts
publicTemplates: "acme/templates", // or false
```

Your deployment loads the list when someone wants to see it, at most once in ten
minutes, without a token or the GitHub API, and once a minute while that fails.
It keeps what it got, so when GitHub can't be reached only the list is older. It
checks every hash and field, and leaves out what isn't right. That says nothing
about whether a template is a good idea, so read all of one before you copy it:
an agent will do what it says, with your access. While you write your own,
`publicTemplates` can also be the address of a server on your machine, such as
`"http://localhost:8080"`.

| Function                                             |                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `listTemplates`, `getTemplate`                       | All of them, and one with its files and the schedules that follow it                       |
| `createTemplate`, `updateTemplate`, `deleteTemplate` | What was made from a deleted one stays as it is, and its files stay in the library         |
| `addFile`, `moveFile`                                | Take a `templateId`, to put a file on a template                                           |
| `refreshPublicTemplates`                             | An action. Call it when you show the public ones                                           |
| `listPublicTemplates`                                | What was loaded last, with `loadedAt`, and in `problem` why the try at `triedAt` failed    |
| `getPublicTemplate`                                  | All of one, with the content of its files. Show all of that before copying                 |
| `copyPublicTemplate`                                 | Takes the `id` and the `sha256` of what the person read, and fails if it has changed since |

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

| Function                               |                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `listFiles`                            | The library, page by page. Takes `text`, `type` and `taskId`                               |
| `getFile`, `listFileVersions`          | One file, and its versions                                                                 |
| `readFile`                             | An action that returns the content of a version                                            |
| `addFile`, `addFileVersion`            | Use an upload. Without a `taskId`, a file is only in the library                           |
| `renameFile`, `moveFile`, `deleteFile` | A `taskId` of null takes a file off its task. One that a task starts from can't be deleted |
| `requestApproval`                      | Moves the task to Needs you. Give a `nextStep` if there is something to do afterwards      |
| `approveVersion`                       | Takes the version the person saw, and fails if the request has changed or ended since      |
| `withdrawApproval`                     | Ends a request. So does a newer version, or moving the task out of Needs you by hand       |
| `caller`                               | Internal, for every action here. Keep it in the same file, and under this name             |

**Who can open a file.** Only active staff, checked on every call. A Convex
storage URL would open for anyone who has it, until the file is deleted, so Back
Office never gives those out. It returns the bytes instead.

**Showing a file yourself.** The `contentType` from `readFile` is safe for a
`Blob`: a picture's own type, plain text for all text, or a download. For text
it has the `charset` to read it with, which isn't always UTF-8. Never make a
`Blob` with the type `text/html`, as that runs as a page of your app. Show HTML
with `srcdoc` in an `<iframe sandbox="">`. That alone still lets it load things
from other sites, and so tell them that someone opened it.

**From your own server,** call the component's own functions with an `actor` of
`{ userId, via: "mcp" }`. It works for everything except approving and changing
who has access, which refuse it. Only ever say `"app"` for what the person did
themselves.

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
| Templates                         | 100, with 10 files each     |
| Summary of a template             | 300 characters              |
| What a template needs             | 10 things of 200 characters |
| The `index.json` of public ones   | 1 MB and 200 templates      |
| AI apps and keys of one person    | 20                          |

A file that turns out too large is refused after it has arrived, and deleted
about a day later.

## Errors

Expected errors are `ConvexError`s whose `data` is `{ code, message }`. The
message is written for the person using the app.

| Code         | Meaning                                                                  |
| ------------ | ------------------------------------------------------------------------ |
| `signed_out` | `getUser` returned null                                                  |
| `not_staff`  | They aren't active staff, or there is no invitation to claim             |
| `not_owner`  | Only owners can do this                                                  |
| `not_author` | Only who wrote the comment, or who added the file and owners             |
| `app_only`   | Only a person in the interface can do this, and not their agent          |
| `not_found`  | There is no such task, schedule, template, comment, file or staff member |
| `invalid`    | The input breaks a rule. The message says which                          |
| `conflict`   | Not possible as things are now, such as removing the last owner          |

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
In a second terminal, `npm run seed` adds sample staff, tasks, schedules,
templates and files, and `npm run dev:frontend` starts the example app at
<http://localhost:5173/backoffice>. Its sign-in is pretend and only for trying
things out: you pick a made-up person from a list, without a password. See
[CONTRIBUTING.md](./CONTRIBUTING.md).

# Convex Back Office

[![npm version](https://badge.fury.io/js/convex-back-office.svg)](https://badge.fury.io/js/convex-back-office)

<!-- START: Include on https://convex.dev/components -->

A task board for the people who run your Convex app, and their AI agents. Think
of GitHub Issues, installed inside your product. It keeps its own staff list and
its own tables, and works with any sign-in.

![The board, with tasks that are open, in progress, waiting for someone, and done](https://raw.githubusercontent.com/cloudexible-labs/convex-back-office/main/docs/images/board-light.png)

**Give your AI agent this link,** and say "install this in my app":

```
https://raw.githubusercontent.com/cloudexible-labs/convex-back-office/main/docs/install.md
```

It is the
[install guide](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md),
which is just as good to follow yourself.

## What you get

- **A board** with tasks, comments, labels, assignees and start times. "Needs
  you" has what waits for a person.
- **Tasks that repeat,** and a calendar of what starts when.
- **Files with versions,** and approval of one exact version before anything is
  done with it.
- **Templates** for work that comes up more than once, your own and
  [public ones](https://github.com/cloudexible-labs/back-office-templates).
- **An MCP server.** Everyone on staff can connect their own AI app, such as
  Claude, and say "go through my tasks".

What an agent does is shown as its person's work, with a "via MCP" badge. Agents
can ask for an approval, but can't give one, and can't change who has access.
Nothing here starts an agent by itself.

## Installation

You need an app on Convex 1.52 or later, with React and a sign-in.

```sh
npm install convex-back-office
```

Then follow the
[install guide](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md).
It has the complete files for these steps:

1. Add the component to `convex/convex.config.ts`.

   ```ts
   import { defineApp } from "convex/server";
   import { v } from "convex/values";
   import backOffice from "convex-back-office/convex.config.js";

   const app = defineApp({ env: { APP_URL: v.optional(v.string()) } });
   app.use(backOffice);

   export default app;
   ```

2. Export its functions from `convex/backOffice.ts`, and say there who is signed
   in. There are recipes for
   [Clerk, Convex Auth, WorkOS AuthKit, Better Auth and others](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md#who-is-signed-in).
3. Add its routes for AI apps to `convex/http.ts`.
4. Show it on a page of your app, in
   [React Router, TanStack, Next.js or without a router](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md#page).

   ```tsx
   import { BackOffice } from "convex-back-office/react";
   import "convex-back-office/styles.css";
   import { api } from "../convex/_generated/api";

   export default function BackOfficePage() {
     return <BackOffice api={api.backOffice} basePath="/backoffice" />;
   }
   ```

   The guide adds how people sign in, and come back to where they were.

5. Invite yourself as the first owner, and join.

## Making it look like yours

It has the font of your page, follows its light or dark theme, and changes
nothing outside of itself. Fonts, colors and corners are
[CSS variables](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md#making-it-look-like-yours).

![The same board in the dark theme](https://raw.githubusercontent.com/cloudexible-labs/convex-back-office/main/docs/images/board-dark.png)

## Good to know

- **Only people on the staff list get in.** This is checked on the server, on
  every call. Owners decide who is on it.
- **An invitation can only be claimed with a verified email address.** Your
  sign-in has to say whether it is, and the guide shows how for each one.
- **Blocking someone in your app doesn't stop an AI app they connected** until
  your app
  [tells Back Office](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md#accounts-that-are-deleted-or-blocked),
  or an owner removes them.
- **No email is sent,** also not for an invitation.
- **It has limits,** such as 10 MB for a file and 200 people on staff.

## More

- [Reference](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md):
  options, functions, what agents can do, who can do what, limits, errors and
  testing. It is in the package too, next to the install guide, in `docs/`
- [Troubleshooting](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md#troubleshooting),
  by what you see
- [How it is designed](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/design.md)
- [Changes](https://github.com/cloudexible-labs/convex-back-office/blob/main/CHANGELOG.md)
- [Report a bug or ask for a feature](https://github.com/cloudexible-labs/convex-back-office/issues)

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
[CONTRIBUTING.md](https://github.com/cloudexible-labs/convex-back-office/blob/main/CONTRIBUTING.md).

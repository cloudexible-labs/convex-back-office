# Changelog

## 0.1.0

The first release. Back Office is a task board for the people who run a Convex
app, and their AI agents: a Convex component with its own tables and staff list,
and a React interface that you put on a page of your app.

- **A board** with four columns: Open, In progress, Needs you and Done. Tasks
  have a description, labels, an assignee, a start time, comments and a history
  of what changed.
- **Tasks that repeat,** by day, week, month or year, and a calendar of what
  starts when. A schedule has one unfinished task at a time.
- **Files with versions,** on a task or in the library. HTML, Markdown, text and
  pictures show on the page. Someone approves one exact version before anything
  is done with it.
- **Templates** for work that comes up more than once, with files to start from.
  A repeating task follows its template. There are public ones to copy, from
  [GitHub](https://github.com/cloudexible-labs/back-office-templates) or a
  repository of your own.
- **An MCP server,** next to one your app may have. Everyone on staff can
  connect their own AI app, by signing in, with a code or with a key, and say
  "go through my tasks". What it does is shown as theirs, with a "via MCP"
  badge. It can ask for an approval, but can't give one or change who has
  access.
- **A staff list of its own,** with owners and members. People join with a
  verified email address, and owners see who changed the list. Your app can end
  someone's access when it blocks or deletes their account, which also removes
  their address and picture. It can ask for a recent sign-in before someone
  gives access.
- **Any sign-in.** Your app says who is signed in, in one function. There are
  recipes for Clerk, Convex Auth, WorkOS AuthKit and Better Auth.
- **Your looks.** It has the font and the light or dark theme of your page, and
  takes your colors from CSS variables.

It needs Convex 1.52 or later, React 18.3.1 or later, and a sign-in that knows
which email addresses are verified. It sends no email.

To install it, give your AI agent the
[install guide](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/install.md),
or follow it yourself. The
[reference](https://github.com/cloudexible-labs/convex-back-office/blob/main/docs/reference.md)
has all options, functions and limits. Both are in the package too.

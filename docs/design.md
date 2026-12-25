# Design

Back Office is a task board for the people who run a Convex app. Think of GitHub
Issues, installed inside your product: staff create tasks, and each person's own
AI agent can do the ones assigned to them.

## Principles

1. **The core knows nothing about the product.** No product users, email or
   analytics in the core. Those are plugins, or simply work an agent does.
2. **Everything has a person as its author.** Work done through someone's agent
   is theirs, shown with a "via MCP" badge. There is no agent identity.
3. **Agents pull.** A person asks their agent to go through their tasks. Nothing
   here wakes an agent.
4. **Every rule is enforced on the server.** The interface is a convenience.
5. **Any sign-in works.** The app says who is signed in; Back Office never
   imports an auth library.

## One package, three parts

| Import                                       | What it is                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `convex-back-office/convex.config`           | The component: its own tables and functions                                             |
| `convex-back-office`                         | `createBackOffice(component, { getUser })`, which returns the functions the app exports |
| `convex-back-office/react` and `/styles.css` | `<BackOffice />`, the whole interface                                                   |

A component cannot see who is signed in, and browsers cannot call a component's
functions. So the app re-exports them from one file:

```ts
// convex/backOffice.ts
export const { me, join /* … */ } = createBackOffice(components.backOffice, {
  // null when signed out
  getUser: async (ctx) => ({ id, name, email, emailVerified, image }),
});
```

`<BackOffice api={api.backOffice} basePath="/backoffice" />` renders under the
app's existing Convex provider, so it uses the app's sign-in. A path in the app
or a domain of its own is only a choice of where it is rendered.

## Staff

Back Office keeps its own staff list. The product's users table is not touched.

- The first owner is added from the command line, by email.
- Owners add staff by email, and can change roles or remove people. The last
  active owner cannot be removed or demoted.
- An invitation is claimed once, by a signed-in person whose **verified** email
  matches. From then on they are known by user id only, so changing an email
  later neither gives nor takes away access.
- Removed staff lose access at once. Their name stays on what they wrote.

## Tasks

- A number (`#12`), title, Markdown description, labels, one optional assignee,
  comments and an append-only timeline.
- Columns, in order: **Open**, **In progress**, **Needs you**, **Done**. They
  are fixed, because agents rely on them.
- Any staff member can see and edit any task, whoever it is assigned to.
  Comments are edited or deleted by their author only.
- Old finished tasks can be archived out of the board and restored.

## Start times

- Every task has a start time. It is "now" unless someone picks a later one.
- The Open column is in start order, soonest first, so what is next is on top.
  The other columns keep the order people drag them into.
- An open task is **Scheduled** before its start time, **Ready** once it comes,
  and **Overdue** a full day after that. Nothing is overdue once it is started.
- Back Office has one time zone, set by an owner, so "Monday at 9:00" means the
  same moment to everyone. Times are always shown in it.

## Repeating tasks

- A schedule holds a title, description, labels, a default assignee and a rule:
  every N days, weeks (on chosen weekdays), months or years, at a time of day,
  with an optional end date. Clock times survive daylight saving changes.
- Only the next occurrence is a real task. Later ones are worked out when they
  are shown, not stored.
- One open task per schedule. If it is missed it stays, overdue, and the next
  one does not pile up behind it. Once it is finished, the next is the first
  occurrence still in the future.
- Changing a schedule changes its next task only if nobody has started or edited
  that task. A schedule can be paused, resumed and ended.
- Any staff member can manage schedules.

## Calendar

Month and week views of tasks by start time, with the coming occurrences of each
schedule shown as not yet created. On a phone it is a list by day.

## Later

- **Library and approvals.** Every file attached to a task is in the library.
  HTML and images also show on the task, HTML in a sandboxed frame without
  scripts. Approval is for one exact version.
- **MCP.** One connection per product, named in the setup file, such as "Acme
  Back Office". It can do anything the person can do in the interface, except
  two things, where it gives a link instead: approving an action, and changing
  who has access. "Go through my tasks" covers tasks assigned to that person
  whose start time has come, and ones waiting on them that have new comments.
- **Task templates.** From `cloudexible-labs/back-office-templates`. Using one
  copies it, files included, into Back Office, where people or their agents can
  change it. Later changes to the public one never reach the copy.
- **Plugins**, only for what Back Office does itself after an approval. Email is
  the first: an email is a task output with "Send me a test" and "Approve and
  send".
- **Install guide for agents.** Someone gives their agent only the link, and the
  agent can install Back Office in their app.

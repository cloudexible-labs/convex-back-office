# Design

Back Office is a task board for the people who run a Convex app. Think of
GitHub Issues, installed inside your product: staff create tasks, and each
person's own AI agent can do the ones assigned to them.

## Principles

1. **The core knows nothing about the product.** No product users, email or
   analytics in the core. Those are plugins, or simply work an agent does.
2. **Everything has a person as its author.** Work done through someone's agent
   is theirs, shown with a "via MCP" badge. There is no agent identity.
3. **Agents pull.** A person asks their agent to go through their tasks.
   Nothing here wakes an agent.
4. **Every rule is enforced on the server.** The interface is a convenience.
5. **Any sign-in works.** The app says who is signed in; Back Office never
   imports an auth library.

## One package, three parts

| Import | What it is |
| --- | --- |
| `convex-back-office/convex.config` | The component: its own tables and functions |
| `convex-back-office` | `createBackOffice(component, { getUser })`, which returns the functions the app exports |
| `convex-back-office/react` and `/styles.css` | `<BackOffice />`, the whole interface |

A component cannot see who is signed in, and browsers cannot call a component's
functions. So the app re-exports them from one file:

```ts
// convex/backOffice.ts
export const { me, join, /* … */ } = createBackOffice(components.backOffice, {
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
- Any staff member can see and edit any task. Comments are edited or deleted by
  their author only.
- Old finished tasks can be archived out of the board and restored.

## Later

Task templates (from `cloudexible-labs/back-office-templates`), scheduled tasks
and the calendar, the library, approvals, the MCP server, then plugins, with
email first.

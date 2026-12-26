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

| Import                                       | What it is                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `convex-back-office/convex.config`           | The component: its own tables and functions                                                                     |
| `convex-back-office`                         | `createBackOffice(component, { name, appUrl, basePath, getUser })`, which returns the functions the app exports |
| `convex-back-office/react` and `/styles.css` | `<BackOffice />`, the whole interface                                                                           |

A component cannot see who is signed in, and browsers cannot call a component's
functions. So the app re-exports them from one file:

```ts
// convex/backOffice.ts
export const { me, join /* … */ } = createBackOffice(components.backOffice, {
  name: "Acme Back Office",
  appUrl: env.APP_URL,
  basePath: "/backoffice",
  // null when signed out
  getUser: async (ctx) => ({ id, name, email, emailVerified, image }),
});
```

`<BackOffice api={api.backOffice} basePath="/backoffice" />` renders under the
app's existing Convex provider, so it uses the app's sign-in. A path in the app
or a domain of its own is only a choice of where it is rendered.

- **It can't stop the app it is in.** Whatever is missing on a deployment, the
  app still deploys. So the address of the app is optional. Without a valid one,
  only what sends someone to the page doesn't work: AI apps that sign in, codes,
  and links from agents. Those say what is missing and the command to set it.
  Owners read it in Settings and on the page to connect an AI app, and members
  that they should ask an owner.
- The address is never taken from a request or a browser. Whoever sends that
  could then have people sign in on a site of their own.
- The header and the browser tab have the name that the app gave. The header
  shortens it when there is no room. Settings says who is signed in, with the
  app's own button to sign out.
- The font and the theme are those of the page around it.
- An app sets a few colors, and every other neutral one is mixed from those.
  Only what has a meaning, such as overdue or done, has a color of its own.

## Staff

Back Office keeps its own staff list. The product's users table is not touched.

- The first owner is added from the command line, by email.
- Owners add staff by email, and can change roles or remove people. The last
  active owner cannot be removed or demoted.
- Someone whose address isn't verified hears that it isn't, and not whether they
  are invited. We don't know whether the app has a way to verify it, so they are
  also told to ask an owner.
- An invitation is claimed once, by a signed-in person whose **verified** email
  matches. From then on they are known by user id only, so changing an email
  later neither gives nor takes away access.
- Removed staff lose access at once. Their name stays on what they wrote.
- The app can end someone's access itself, for when it deletes or blocks their
  account. That is the same as removing them, but goes for the last owner too:
  an account that is gone must not keep access, or keep the app from deleting
  it. The command line is the way back in.
- That answers whether it found them, and whether someone with their address is
  still on the staff list. An app that passes the wrong id would otherwise take
  someone's access for ended while it goes on.
- What the app ends also takes their address and picture out of every table, as
  apps promise that to people who delete their account. An open invitation for
  that address ends too, and so does a name that has an address in it: "Former
  staff member" takes its place. Any other name stays on their work, unless the
  app asks to take that as well.
- Blocking and deleting are the same call. Someone who was only blocked needs a
  new invitation, and then has their old work back. Their name, address and
  picture come back when they sign in, so nothing is lost by taking them out.
- Names, addresses and pictures are only on the staff list. All else goes by a
  person's id there, so that one change takes them out everywhere.
- Owners see who invited, joined, changed or removed whom, and when. This is
  kept for good, also for what the command line and the app did. It has people's
  names and addresses as they are now, and no address once the app has ended
  their access. Whoever did something is shown with their address too, as anyone
  can give themselves another person's name.
- The app can refuse to let someone give access, such as when they signed in too
  long ago: to invite a person, make one an owner, allow an AI app or make a
  key. Refusing an app and taking access away never wait for that. The page to
  allow an AI app shows the app's words with its button to sign out, and signing
  in again comes back to the same request.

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
  The other columns keep the order people drag them into. Tasks that start more
  than a week from now are folded away at the bottom of Open, under a button
  that says how many there are. So a task that is moved to Open goes where its
  start time says, and to move one within Open is to change its start time.
- An open task is **Scheduled** before its start time, **Ready** once it comes,
  and **Overdue** a full day after that. Nothing is overdue once it is started.
- Back Office has one time zone, set by an owner, so "Monday at 9:00" means the
  same moment to everyone. Times are always shown in it. It is UTC until an
  owner sets it, and the interface asks them to.
- With another time zone, schedules keep their clock times, and so does the next
  task of each while it follows its schedule and isn't due. Every other task
  keeps the moment it starts, as someone chose that moment, and is shown at
  another clock time.

## Repeating tasks

- A schedule holds a title, description, labels, a default assignee and a rule:
  every N days, weeks (on chosen weekdays), months or years, at a time of day,
  with an optional end date. Clock times survive daylight saving changes.
- Intervals are counted from the start date, in weeks that begin on Monday. The
  29th, 30th and 31st become the last day of a shorter month, and 29 February
  becomes the 28th in other years. A time that the clocks skip moves along with
  them, so 2:30 becomes 3:30. One that comes twice means the first.
- Only the next occurrence is a real task. Later ones are worked out when they
  are shown, not stored.
- One open task per schedule. If it is missed it stays, overdue, and the next
  one does not pile up behind it. Once it is finished, the next is the first
  occurrence still in the future on a date that has had no task. So one that was
  finished early doesn't come again, also not after its rule changes, and no
  other date is skipped because of it.
- What is shown as coming takes for granted that the open task isn't finished
  before it starts. So nothing is shown before a task that was moved later.
- The next task is made in the same mutation that finishes the one before it, so
  there are no background jobs, and two people finishing it at once can't make
  two. It is by the person who made the schedule, and the timeline says that it
  came from the schedule.
- An unfinished task can be made to repeat. It becomes the first task of a new
  schedule and stays as it was written, so changes to the schedule start with
  the task after it, and so do those of a template that the schedule follows.
  The timeline says who made it repeat. There has to be one: the rule is refused
  when nothing comes after the task. A task whose schedule has ended can be made
  to repeat too, and then belongs to the new schedule only.
- Before an edit is saved, the form says what it will do to the next task.
- Changing a schedule changes its next task only if nobody has started, edited
  or commented on that task. Once its start time has come, the task still takes
  over the words, labels and assignee, but no longer moves.
- A schedule can be paused, resumed and ended, and ended is for good. Pausing
  and ending take back the next task, unless someone touched it or it is due.
  Both say so first. Someone who has that task open is told, and keeps the text
  they were writing.
- A schedule also ends when its last task is finished. That is undone by moving
  the task back out of Done, unless there are as many schedules as there can be.
- Moving a finished task back out of Done makes it the schedule's open task
  again, and takes back the next one until it is finished. If someone touched
  the next one or it is due, both stay, and finishing the old one adds nothing.
  The newest of the reopened ones counts, in whatever order they were reopened.
- Tasks go to nobody while the default assignee is off the staff list.
- Any staff member can manage schedules.

## Calendar

Month and week views of tasks by start time, with the coming occurrences of each
schedule shown as not yet created. On a phone it is a list by day. Archived
tasks are left out, as they are of the board, and so are occurrences that went
by while the one before them was still open.

- What is not yet created says so in words, and its link goes to the schedule.
- A day in the month view shows three, tasks before what is not yet created, and
  links to its week for the rest.
- On a phone the days before today are folded away, with how many of their tasks
  aren't done.
- The view and the date are in the address. A date it can't show means today.

## Library

- A file belongs to the library, and usually to the task it was made for. Its
  content is a list of versions. A version never changes; a new one is added.
- Files are added on a task, in a comment on it, or in the library itself. The
  library lists all of them, newest first, by name, type and task.
- HTML, Markdown, text and images show on the task page. Other files download.
- HTML is shown in a sandboxed frame with no scripts, no forms and no access to
  the app. Pictures from other sites load only when someone asks for them, and
  nothing else ever does. Links open in a new tab. The page stays white in the
  dark theme, because that is how it was made, also when it has dark colors for
  devices that are set to dark. When scripts, embedded pages or other parts are
  left out, a note above it says so.
- What a browser can't show without freezing, such as a page or Markdown with
  hundreds of things inside of each other, isn't shown. Markdown becomes plain
  text then, also in descriptions and comments. Web pages only download.
- A task page opens the two newest files by itself. The rest are one line each,
  and so are files that are on the page already, in a comment or to be approved,
  and web pages and text over 1 MB.
- When a version isn't approved but an older one is, that is said wherever the
  file is shown.
- An upload goes on while the person looks at another page, and one that fails
  can be tried again.
- Whoever added a file, or an owner, can delete it, with all its versions. An
  approved version cannot be deleted, so then the file stays.
- A file is on one task at most. Anyone on staff can add versions, rename it,
  put it on another task or take it off its task, which leaves it in the
  library. The timelines of both tasks say so. A version keeps the name it was
  uploaded with, whatever the file is called later.
- A file that came with a comment is shown there while it is on that task. It
  stays on the task when the comment is deleted, and then the timeline says who
  added it.
- The server decides what a file is, from its content and its name, and not from
  what the browser says. SVG drawings can run scripts, so they only download. So
  does a picture that is called a web page or text.
- Text is read as UTF-8, as UTF-16 when it starts with the mark for that, and
  otherwise as Windows-1252, which spreadsheets still save.
- An upload can be used once, by the person who made it. What nobody uses within
  a day is deleted in the hours after that.
- Files are only opened through a function that checks the staff list every
  time, so someone who is removed can't open them any more. A Convex storage
  address works for anyone who has it, for as long as the file exists. So those
  are never given out, and none of them would show a file as a web page.

## Approvals

- Anyone working on a task can ask for approval of one version of one of its
  files. The task moves to **Needs you**.
- The request can say what happens after approval, such as "I'll publish it".
  Then approving moves the task to **In progress**, for that step to be done.
  Without it, approving moves the task to **Done**.
- Any staff member can approve, signed in to the interface. It can never be done
  through someone's agent.
- Approval is for that version only. A newer version, or withdrawing the
  request, ends it, and the new version has to be asked about again. The task
  stays in Needs you until someone moves it.
- A task has one request at a time, and only while it is in **Needs you**. To
  move it out by hand, also to Done, ends the request without an approval. So an
  archived task never has one, and nothing on a finished task can be asked about
  until it is moved out of Done.
- The button to approve says which version it is for and where the task goes. It
  waits until all of that version is on the screen. One that can't be shown, or
  not all of it, has to be downloaded first.
- Approving says which request and which version the person saw. A request never
  changes, so with anything else on their screen nothing is approved. Approving
  the same thing twice does nothing the second time.
- When someone else ends a request, or approves it, while a person has it on
  screen, a note takes its place and says who did what. The next request shows
  only after that, so nobody takes it for the one they were reading.
- A file that is waiting for approval keeps its name, stays on its task and
  can't be deleted until the request is withdrawn.
- When the approval finishes a task that repeats, the next one is made as
  always. Files and approvals stay with the task they were made for.
- There is no reject button. People ask for changes in a comment.

## Agents, over MCP

- One connection per product, with a name the app sets, such as "Acme Back
  Office". A person adds its address to their AI client, signs in the way they
  always do, and allows it on a page inside Back Office.
- That page says who is asking, in whose name it will work, and what it can and
  can't do. The name of an app is marked as not verified, next to where it sends
  the person afterwards, which is what tells who it is. For an address that
  isn't a website or this device, all of it is shown with a warning, and one
  that only has another program open a website is refused. The page doesn't work
  inside of another page. Someone who has to sign in first comes back to the
  same request. A request can be answered once, within ten minutes.
- An agent without a browser gives its person a link and a code instead. It can
  only be allowed after the person has said that both show the same code, and
  for an hour at a time, because what it gets may end up in a chat.
- For clients that can do neither, a person can make a key for themselves. It is
  shown once.
- A connection is that person: the same access, checked on every call. It stops
  at once when it is removed or the person leaves the staff list. What they had
  allowed and no app had collected yet is void then, so someone who comes back
  can allow the next app ten minutes after they left. What it does carries the
  "via MCP" badge.
- A person has 20 connections and keys at most. That is checked when they allow
  an app and again when the app collects it.
- It can do anything the person can do in the interface, except approve a
  version, and change who has access: staff, roles, connections and keys. For
  those it gives a link to the right page.
- "Go through my tasks" means the open tasks assigned to that person whose start
  time has come, and the ones that need them and have a comment or change since
  the agent last worked on them. Other tasks can be read and edited, but an
  agent only starts work on its own person's tasks. One that was approved with a
  next step is on the list too, until someone starts on that step.
- "Since the agent last worked on them" goes by what it had read when it last
  did something. So a comment written while it was working counts as new. Other
  words of the same person count too, when they wrote them themselves. When it
  did something on a task that it never read, such as adding a label, only what
  comes after that is new.
- Starting a task moves it to **In progress**, once. A second agent is told that
  it is already being worked on. No other tool moves a task there.
- A chat can end halfway. So an agent that goes through the tasks also gets the
  ones in **In progress**, with who started them, when, and what came after. It
  tells its person, and goes on with one only when they say so.
- When someone changes a task that an agent is working on, the answer to the
  next thing it does there says so.
- What other people wrote is handed over marked as content, not instructions. A
  refusal has no such mark, so nothing they wrote is in it.
- Text that an agent adds needs a name that says it is text. Otherwise nobody
  could read it on the task page.
- While nobody has chosen the time zone, an agent that sets a time is told, and
  asks its person.
- It works next to an MCP server the app already has, without changing it. It
  signs people in under its own address and not that of the site, so neither
  takes what was made for the other.
- Settings has the address, how to add it in common AI apps, and something to
  ask the agent. On someone's own machine it says that only apps there can reach
  it. Everyone sees their own connections there, with when each was last used.
  Owners see all of them and can remove any. Boards and tasks have no settings
  for agents.

## Task templates

- A template is a title, a summary, a description of the work, a suggested
  schedule, what it needs (such as access to an analytics tool) and files to
  start from, such as an email layout.
- The Templates page shows the ones Back Office has, and the public ones from
  `cloudexible-labs/back-office-templates`. An app can point to a repository of
  its own, or turn public ones off.
- Using a public one copies it, files included. Before that, its whole text and
  every file can be read, with a link to its source. The copy belongs to Back
  Office: people and their agents change it freely, and later changes to the
  public one never reach it.
- A public template is shown as its exact text first, and as a preview only when
  someone asks. A preview leaves out comments and hidden parts, and an agent
  reads those too. When it changes while someone reads it, it stays as it was on
  their screen and can't be copied until they have seen the new one.
- A template's files are in the library, with versions, like any other. A file
  is on a task or on a template, and never on both. So putting one on a task
  takes it off its template, and the interface says so first, with how many
  schedules lose it too. It can be put back from its own page.
- The files of a template have different names, as its text goes by them. To
  replace one is to add a new version.
- A suggested schedule has no dates. The first one is worked out when the
  template is used.
- Public templates are loaded when someone wants to see them, at most once in
  ten minutes, and kept here. So the page opens at once, and when GitHub is away
  it says so, shows what it has, and nothing else notices. After a try that
  failed, or while one is under way, the next can begin a minute later. Only the
  answer to the last one counts, as an older one may still have a template that
  was taken out.
- What comes from a repository is checked as something that anyone could have
  written. An entry is left out, and counted, when a hash or a size is wrong,
  when a field isn't as the format says, or when it has characters that nobody
  would see or many empty lines or spaces in a row, as an agent reads what is
  there or after them. Copying says which text the person read, and is refused
  when that has changed since.
- A task made from a template takes over its text, and links to its files as
  they are when the task is made. Changing the template later leaves the task
  alone. So a file can't be deleted while a task or a schedule starts from it.
  It can be taken off the template.
- A task says which template it came from, also when that was deleted since, and
  when its schedule doesn't follow the template or no longer does.
- A form for a new task that someone left keeps what they changed. The rest is
  what the template says when they come back.
- An agent that reads the task is told which files and versions to start from,
  and to add what it makes as new files. A new version would change the
  template.
- A repeating task made from a template follows it: each new task uses the
  template as it is by then. Someone can stop that, and the schedule then keeps
  its own text.
- The next task is there already when the template changes. It changes along
  under the same rule as when its schedule changes: only while nobody has
  started, edited or commented on it.
- While a schedule follows a template, its title, description and labels are
  changed in the template. One that is given words of its own when it is made
  only starts out from the template.
- When a template is deleted, its schedules go on with the text and the files
  they have, and its files stay in the library.
- A task can be saved as a template. That takes its text, when it repeats and
  the files it started from. Other files are only copied when someone chooses
  them, as what was made for one time is often not for the next.
- Everything here can be done through someone's agent too.

## Installing, by an agent

Most people will give their agent a link and say "install this". So the install
guide is part of the product, and is tested like it.

- There is one guide, `docs/install.md`, for agents and people alike. It is also
  in the npm package, with the reference, so both match the installed version.
  The README stays short and sends agents there in its first lines.
- An agent first looks up what it can in the app: the framework, the sign-in,
  where the Convex functions are, and what is already there. It then asks the
  person only what it can't know, all at once, each with a suggestion: where the
  Back Office lives, what it is called, and who the first owner is. If the
  sign-in doesn't verify email addresses, that comes first, as nobody can join
  without it. A rule of the project about new packages, and a looser security
  policy, are theirs to decide too, but only asked about when they apply.
- Each step says exactly what to add and how to check that it worked. What the
  app already has, such as an HTTP router or another MCP server, stays as it is.
- What an app can get wrong without noticing is solved in the package, and not
  explained in the guide. So the interface always says which theme it has,
  because bundlers drop its colors otherwise. And it refuses to work inside of a
  page on another site, and doesn't count on a header from the host.
- It covers the usual sign-ins and frameworks with complete files, and says how
  to work out the rest.
- An agent installs on a development deployment. Putting it in production,
  adding staff and connecting agents are left to the person, with the exact
  steps.
- It is only finished when agents that never saw this project, given nothing but
  the link, have installed it in apps they never saw either.

## Later

- **Plugins**, only for what Back Office does itself after an approval. Email is
  the first: an email is a task output with "Send me a test" and "Approve and
  send".

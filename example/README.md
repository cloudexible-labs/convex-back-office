# Example app

A small app with Back Office installed. It shows how an app uses the component,
and is needed to generate the component's code.

Run it from the root of the repo:

```sh
npm run dev           # the backend, on this machine
npm run seed          # in a second terminal: sample staff, tasks, schedules, templates and files
npm run dev:frontend  # the app
```

The second one also sets `APP_URL`, the address of the app. Without it, all but
signing in from AI apps works, and Settings says what to run.

Then open <http://localhost:5173/backoffice> and pick a person in the yellow
bar.

The Back Office's MCP server is at `http://127.0.0.1:3211/back-office/mcp`, and
Settings says how to connect an AI app on this machine to it. The example has a
tiny one of its own as well, in `convex/mcp.ts`, to show and test that both work
next to each other.

To try public templates that you are writing, serve the folder with their
`index.json` on this machine and say where that is:

```sh
npx convex env set PUBLIC_TEMPLATES http://localhost:8080
```

It also takes the name of a GitHub repository, or `off` for no public templates.

**The sign-in is for this demo only.** `convex/demo.ts` and `src/demoAuth.ts`
let anyone be any of a few made-up people, without a password: an owner, a
member, someone invited, someone whose email isn't verified and a stranger.
Never copy those files into a real app, and never deploy this one.

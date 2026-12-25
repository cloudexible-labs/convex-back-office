# Example app

A small app with Back Office installed. It shows how an app uses the component,
and is needed to generate the component's code.

Run it from the root of the repo:

```sh
npm run dev           # the backend, on this machine
npm run seed          # in a second terminal: sample staff, tasks, schedules and files
npm run dev:frontend  # the app
```

Then open <http://localhost:5173/backoffice> and pick a person in the yellow
bar.

The Back Office's MCP server is at `http://127.0.0.1:3211/back-office/mcp`, and
Settings says how to connect an AI app on this machine to it. The example has a
tiny one of its own as well, in `convex/mcp.ts`, to show and test that both work
next to each other.

**The sign-in is for this demo only.** `convex/demo.ts` and `src/demoAuth.ts`
let anyone be any of a few made-up people, without a password: an owner, a
member, someone invited, someone whose email isn't verified and a stranger.
Never copy those files into a real app, and never deploy this one.

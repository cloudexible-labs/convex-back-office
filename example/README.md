# Example app

A small app with Back Office installed. It shows how an app uses the component,
and is needed to generate the component's code.

Run it from the root of the repo:

```sh
npm run dev           # the backend, on this machine
npm run seed          # in a second terminal: sample staff and tasks
npm run dev:frontend  # the app
```

Its sign-in is pretend: `convex/demo.ts` lets anyone sign in as any of a few
made-up people, including someone invited, someone with an unverified email and
a stranger. Don't copy that part.

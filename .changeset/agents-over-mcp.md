---
"convex-back-office": minor
---

People can connect their own AI agent over MCP. It goes through their tasks,
does the work and asks for approval, but can't approve or change who has access.
Settings has the steps, their connections and keys, and a new page asks before
an AI app gets in. `signIn` can be a function that gets the address to come back
to. `createBackOffice` now needs a `name`, an `appUrl` and a `basePath`, returns
a few more functions, and has `registerRoutes` for `convex/http.ts`.

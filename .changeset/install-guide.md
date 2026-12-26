---
"convex-back-office": patch
---

An install guide for people and their AI agents, which is also in the package as
`docs/install.md`. It has complete steps for the usual sign-ins and frameworks.
The stylesheet has types, so importing it no longer fails under TypeScript 6. An
address of your app that ends in a slash works, and the error for a missing one
says how to set it. Colors no longer go missing in production builds of apps
without a `color-scheme`. The Back Office refuses to work inside of a page on
another site. `signOut` is shown to people whose account can't come in. Set the
CSS variables on `.back-office` now, and not on `:root`.

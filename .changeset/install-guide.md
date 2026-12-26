---
"convex-back-office": patch
---

An install guide for people and their AI agents, which is also in the package as
`docs/install.md`, next to the reference. It has complete steps for the usual
sign-ins and frameworks. The stylesheet has types, so importing it no longer
fails under TypeScript 6. A missing or wrong address of your app never stops a
deploy: only signing in from AI apps and links from agents wait for it, and
Settings tells owners how to set it. Colors no longer go missing in production
builds of apps without a `color-scheme`. The Back Office refuses to work inside
of a page on another site. `signOut` is shown in Settings, with who is signed
in, and to people whose account can't come in. The header and the browser tab
have the name you gave. The theme changes along when your page's `color-scheme`
comes from a media query. On a backend on your own machine, Settings says which
AI apps can reach it. Set the CSS variables on `.back-office` now, and not on
`:root`. All other neutral colors follow them.

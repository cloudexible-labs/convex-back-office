// @vitest-environment happy-dom
import { expect, test } from "vitest";
import { SANDBOX, toSafePage } from "./sandbox.js";

const show = (html: string, showPictures = false) =>
  toSafePage(html, { showPictures });
const read = (html: string) =>
  new DOMParser().parseFromString(show(html).html, "text/html");

test("the frame allows nothing but opening links", () => {
  expect(SANDBOX.split(" ")).toEqual([
    "allow-popups",
    "allow-popups-to-escape-sandbox",
  ]);
});

test("the policy comes first, and pictures only load when asked for", () => {
  const html = '<img src="https://example.com/a.png">';
  const policy = (page: string) =>
    /<head><meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(
      page,
    )?.[1];
  expect(policy(show(html).html)).toContain("default-src 'none'");
  expect(policy(show(html).html)).toMatch(/img-src data:$/);
  expect(policy(show(html, true).html)).toMatch(/img-src data: https: http:$/);
});

test.each([
  '<img src="https://example.com/a.png">',
  '<img srcset="https://example.com/a.png 2x">',
  '<table background="http://example.com/a.png"></table>',
  '<p style="background: url(https://example.com/a.png)">Hi</p>',
  "<style>p { background: url(https://example.com/a.png) }</style>",
])("%s has a picture from another site", (html) => {
  expect(show(html).hasPictures).toBe(true);
});

test("links and pictures inside of the page don't count as such", () => {
  const html =
    '<a href="https://example.com">Hi</a><img src="data:image/gif;base64,R0lG">';
  expect(show(html).hasPictures).toBe(false);
});

test("what the frame and the policy don't stop is taken out", () => {
  const { head, body } = read(`
    <base href="https://example.com/">
    <meta http-equiv="refresh" content="0;url=https://example.com">
    <link rel="preconnect" href="https://example.com">
    <template shadowrootmode="open"><link rel="preconnect" href="x"></template>
    <iframe srcdoc="<link rel=preconnect href=x>"></iframe>
    <script>alert(1)</script>
    <p>Hello</p>`);
  expect(head.querySelectorAll("base, meta")).toHaveLength(4);
  expect(head.querySelector("base")?.getAttribute("href")).toBe("about:srcdoc");
  expect(head.innerHTML + body.innerHTML).not.toMatch(
    /<(link|template|iframe|script)|refresh/,
  );
  expect(body.textContent).toContain("Hello");
});

test("links open in a new tab, without the app or its address", () => {
  const { body } = read(`
    <a href="https://example.com" target="_top" ping="https://example.com" download>Out</a>
    <a href="#prices">In</a>
    <a href="javascript:alert(1)">Script</a>
    <a href="/logout">App</a>`);
  const [out, inside, script, app] = body.querySelectorAll("a");
  expect(out.getAttribute("target")).toBe("_blank");
  expect(out.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  expect(out.hasAttribute("ping") || out.hasAttribute("download")).toBe(false);
  expect(inside.getAttribute("target")).toBe("_self");
  expect(script.hasAttribute("href")).toBe(false);
  expect(app.hasAttribute("href")).toBe(false);
});

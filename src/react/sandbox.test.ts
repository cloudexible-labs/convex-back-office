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
  // Also works where the app's own policy switches off the <base>.
  expect(inside.getAttribute("href")).toBe("about:srcdoc#prices");
  expect(script.hasAttribute("href")).toBe(false);
  expect(app.hasAttribute("href")).toBe(false);
});

test.each([
  "<script>document.body.textContent = 'Free'</script>",
  '<p onclick="alert(1)">Hi</p>',
  '<iframe srcdoc="Hi"></iframe>',
  "<object></object>",
  "<template></template>",
  '<meta http-equiv="refresh" content="0;url=https://example.com">',
  '<link rel="Stylesheet">',
])("%s is missed", (html) => {
  expect(show("<p>Fine</p>").isPartial).toBe(false);
  expect(show(`<p>Fine</p>${html}`).isPartial).toBe(true);
  expect(show(html).html).not.toMatch(/alert|refresh/i);
});

test("addresses that start with // lead somewhere", () => {
  const html = `
    <style>p { background: url( "//example.com/b.png") }</style>
    <img src="//example.com/a.png" srcset="//example.com/a 1x, //example.com/b 2x">
    <a href="//example.com/offer">Offer</a>`;
  const { head, body } = read(html);
  expect(show(html).hasPictures).toBe(true);
  expect(head.innerHTML + body.innerHTML).not.toMatch(/[^:]\/\//);
  expect(body.querySelector("a")!.getAttribute("href")).toBe(
    "https://example.com/offer",
  );
});

test("a page looks the same whatever the device is set to", () => {
  const { html } = show(`<style>
    :root { color-scheme: light dark }
    @media (prefers-color-scheme: dark) { body { background: black } }
    @media (prefers-color-scheme:light) { body { background: white } }
  </style>`);
  expect(html).not.toContain("prefers-color-scheme");
  expect(html).toMatch(/<html style="color-scheme: ?(only light|light only)/);
});

test("line breaks at the start of preformatted text don't make it broken", () => {
  const { body } = read(`<pre title="a>b">${"\n".repeat(30)}Hi\n</pre>`);
  expect(body.querySelector("pre")!.textContent).toBe("Hi\n");
});

test("a page that would freeze the browser isn't read", () => {
  expect(() => show("<div>".repeat(1000))).toThrow();
});

import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Markdown } from "./Markdown.js";

const render = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

test("HTML is shown as text", () => {
  const html = render(
    '<script>alert(1)</script>\n\nHi <b onclick="x()">you</b>',
  );
  expect(html).not.toMatch(/<script|<b[ >]/);
  expect(html).toContain("&lt;script&gt;");
});

test.each([
  "[x](javascript:alert(1))",
  "[x](JaVaScRiPt:alert(1))",
  "[x](java&#10;script:alert(1))",
  "[x](data:text/html,<script>1</script>)",
  "[x](vbscript:x)",
  "<javascript:alert(1)>",
  "![x](javascript:alert(1))",
])("%s links nowhere", (text) => {
  const html = render(text);
  expect(html).not.toMatch(/<a |<img|href=|src=/);
});

test("links open in a new tab, without telling the site much", () => {
  expect(render("[docs](https://example.com)")).toContain(
    '<a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">docs</a>',
  );
});

test("images only load when someone opens them", () => {
  const html = render("![A chart](https://example.com/a.png)");
  expect(html).not.toContain("<img");
  expect(html).toContain('href="https://example.com/a.png"');
  expect(html).toContain("Image: A chart");
  // Never a link inside a link.
  const linked = render(
    "[![A chart](https://example.com/a.png)](https://b.co)",
  );
  expect(linked.match(/<a /g)).toHaveLength(1);
});

test("keeps line breaks, tables and task lists", () => {
  expect(render("one\ntwo")).toContain("one<br/>");
  expect(render("| a |\n| - |\n| b |")).toContain("<td>b</td>");
  expect(render("- [x] sent")).toContain('aria-label="Done"');
});

test("a few levels are fine, and thousands are shown as plain text", () => {
  const nested = `${"> ".repeat(20)}- - - **bold _and [more](https://b.co)_**`;
  expect(render(nested).match(/<blockquote/g)).toHaveLength(20);
  const parts: [string, string][] = [
    [">", ""],
    ["- ", ""],
    ["1. ", ""],
    ["*", "*"],
    ["*a _b ", "c_ d*"],
    ["![", "](x)"],
    ["www.a_", ""],
    ["a*b_", ""],
    ["[", ""],
  ];
  for (const [open, close] of parts) {
    const text = `${open.repeat(20_000)}hi${close.repeat(20_000)}`;
    expect(render(text)).toContain("so this is the plain text");
  }
  // This shows only once it is read.
  const footnotes = "[^a]: ".repeat(5000);
  expect(render(footnotes)).toContain("so this is the plain text");
}, 20_000);

test("ordinary text with many marks keeps its formatting", () => {
  const texts = [
    `${"*".repeat(200)}\n\n`,
    "a_long_name ".repeat(2000),
    "[a](https://b.co) **c** _d_ `e` ~~f~~\n".repeat(1000),
    `|a|b|\n|-|-|\n${"| **c** | [d](https://e.co) |\n".repeat(1000)}`,
    "char *a;\n".repeat(200),
  ];
  for (const text of texts) {
    expect(render(text)).not.toContain("so this is the plain text");
  }
}, 20_000);

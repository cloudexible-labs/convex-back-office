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

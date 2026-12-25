import { expect, test } from "vitest";
import { detectType } from "./fileType.js";

const text = (content: string) => new TextEncoder().encode(content);
const binary = (content: string) =>
  Uint8Array.from(content, (character) => character.charCodeAt(0));
const PNG = binary("\x89PNG\r\n\x1a\n\0\0\0\rIHDR");

test("pictures are known by their content, whatever they are called", () => {
  const pictures = {
    "image/png": PNG,
    "image/jpeg": binary("\xff\xd8\xff\xe0\0\x10JFIF"),
    "image/gif": binary("GIF89a\x01\0\x01\0"),
    "image/webp": binary("RIFF\n\0\0\0WEBPVP8 "),
    "image/avif": binary("\0\0\0\x20ftypavif\0\0"),
  };
  for (const [contentType, bytes] of Object.entries(pictures)) {
    const image = { type: "image", contentType };
    expect(detectType("photo.png", bytes)).toEqual(image);
    expect(detectType("page.html", bytes)).toEqual(image);
  }
});

test("text is known by its name, and never opens as HTML by itself", () => {
  const contentType = "text/plain; charset=utf-8";
  const bytes = text("<h1>Café ✓</h1>");
  for (const [name, type] of [
    ["page.html", "html"],
    ["PAGE.HTM", "html"],
    ["notes.v2.md", "markdown"],
    ["data.csv", "text"],
  ]) {
    expect(detectType(name, bytes)).toEqual({ type, contentType });
  }
});

test("anything else is only for downloading", () => {
  const other = { type: "other", contentType: "application/octet-stream" };
  // Not what the name says.
  expect(detectType("page.html", binary("\xff\xfe<\0h\0"))).toEqual(other);
  expect(detectType("page.html", binary("caf\xe9"))).toEqual(other);
  expect(detectType("photo.png", text("<script>"))).toEqual(other);
  // A drawing that can run scripts.
  expect(detectType("logo.svg", text("<svg onload='x()'/>"))).toEqual(other);
  for (const name of ["html", "a.html.exe", "a.constructor", "a.", "report"]) {
    expect(detectType(name, text("<h1>Hi</h1>"))).toEqual(other);
  }
});

import type { FileType } from "../../shared.js";

const TEXT_TYPES: Record<string, FileType> = {
  html: "html",
  htm: "html",
  md: "markdown",
  markdown: "markdown",
  txt: "text",
  csv: "text",
  tsv: "text",
  json: "text",
  log: "text",
  yaml: "text",
  yml: "text",
  xml: "text",
};

/**
 * What an uploaded file really is. Pictures are known by their first bytes. All
 * text looks the same, so there the name decides, once the content is found to
 * be text.
 *
 * `contentType` is safe for a browser to open, also from the app's own address:
 * it never says HTML, or SVG, which can run scripts too.
 */
export function detectType(
  fileName: string,
  bytes: Uint8Array,
): { type: FileType; contentType: string } {
  const picture = pictureType(bytes);
  if (picture) return { type: "image", contentType: picture };
  const extension = /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase() ?? "";
  if (Object.hasOwn(TEXT_TYPES, extension) && isText(bytes)) {
    return {
      type: TEXT_TYPES[extension],
      contentType: "text/plain; charset=utf-8",
    };
  }
  return { type: "other", contentType: "application/octet-stream" };
}

function pictureType(bytes: Uint8Array) {
  const start = String.fromCharCode(...bytes.subarray(0, 12));
  if (start.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (/^GIF8[79]a/.test(start)) return "image/gif";
  if (/^RIFF[^]{4}WEBP/.test(start)) return "image/webp";
  if (/^[^]{4}ftypavi[fs]/.test(start)) return "image/avif";
  return null;
}

function isText(bytes: Uint8Array) {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

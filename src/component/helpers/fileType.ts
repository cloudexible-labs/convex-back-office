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
 * be text. A file that starts like a picture and is called a page could be seen
 * as the one and used as the other, so it only downloads.
 *
 * `contentType` is safe for a browser to open, also from the app's own address:
 * it never says HTML, or SVG, which can run scripts too. For text it says how to
 * read the bytes.
 */
export function detectType(
  fileName: string,
  bytes: Uint8Array,
): { type: FileType; contentType: string } {
  const extension = extensionOf(fileName);
  const isCalledText = hasTextName(fileName);
  const picture = pictureType(bytes);
  if (picture && !isCalledText) return { type: "image", contentType: picture };
  const charset = !picture && isCalledText && charsetOf(bytes);
  if (charset) {
    return {
      type: TEXT_TYPES[extension],
      contentType: `text/plain; charset=${charset}`,
    };
  }
  return { type: "other", contentType: "application/octet-stream" };
}

/** Whether a file with this name can be shown as text. */
export function hasTextName(fileName: string) {
  return Object.hasOwn(TEXT_TYPES, extensionOf(fileName));
}

function extensionOf(fileName: string) {
  return /\.([^.]+)$/.exec(fileName)?.[1].toLowerCase() ?? "";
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

/** Null when it isn't text. */
function charsetOf(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return utf16(bytes, "utf-16le");
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return utf16(bytes, "utf-16be");
  if (bytes.includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "utf-8";
  } catch {
    // Older programs save this way, and spreadsheets still do. It has a letter
    // for every byte, so the control characters give away what isn't text.
    return bytes.some(isControl) ? null : "windows-1252";
  }
}

function utf16(bytes: Uint8Array, charset: string) {
  if (bytes.length % 2 === 1) return null;
  for (let i = 0; i < bytes.length; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) return null;
  }
  return charset;
}

/** Not the ones for a tab, a new line and a new page. */
const isControl = (byte: number) => byte < 0x20 && (byte < 0x09 || byte > 0x0d);

// HTML files are shown in a frame, and there three things keep them in check:
//
// 1. `sandbox` stops scripts and forms, and getting at the app or its address.
// 2. A content security policy inside of the page stops it from loading things.
// 3. What neither of those covers is taken out of the page.

/** Without scripts, all that these two allow is a click on a link. */
export const SANDBOX = "allow-popups allow-popups-to-escape-sandbox";

/**
 * `link` can connect to a site before any policy is asked. `template` can hide
 * a part of the page from us that a browser does show. `set` and `animate` can
 * change where a link goes.
 */
const TAKEN_OUT =
  "base, meta, link, template, script, iframe, frame, frameset, object, embed, set, animate";

/** What makes a page look or say something else where all of it does show. */
const MISSED =
  'script:not([type*="json"]), noscript, iframe, frame, object, embed, template, video, audio, link[rel~="stylesheet" i], meta[http-equiv="refresh" i]';

const MAY_HAVE_PICTURES =
  "[src], [srcset], [background], [poster], [style], style, image";

/** Some browsers stop at 200, and then put the rest next to each other. */
const DEEPEST = 150;
/** In characters. */
const PIECE = 2000;

export type SafePage = {
  /** For the `srcdoc` of a frame with SANDBOX. */
  html: string;
  /** Whether it has any that come from other sites. */
  hasPictures: boolean;
  /** Whether it has scripts, embedded pages or the like, which never show. */
  isPartial: boolean;
};

export function toSafePage(
  html: string,
  options: { showPictures: boolean },
): SafePage {
  if (isTooMuch(html)) throw new Error("This page is too much to show.");
  // Broken HTML can turn into something else when it's written out and read
  // again, as the frame will. So this goes on until that changes nothing.
  let page = clean(html, options.showPictures);
  let { isPartial } = page;
  for (let round = 0; round < 10; round++) {
    const next = clean(page.html, options.showPictures);
    if (next.html === page.html) return { ...page, isPartial };
    page = next;
    isPartial ||= page.isPartial;
  }
  throw new Error("This page is too broken to show safely.");
}

/**
 * Reading a page takes longer and longer the more elements are open at once. A
 * browser also repeats some of what was never closed, and that can explode. So
 * a small file can take minutes. This reads it bit by bit, and stops in time.
 */
function isTooMuch(html: string) {
  const doc = document.implementation.createHTMLDocument();
  doc.open();
  const elements = doc.createTreeWalker(doc, NodeFilter.SHOW_ELEMENT);
  for (let at = 0; at < html.length; at += PIECE) {
    doc.write(html.slice(at, at + PIECE));
    let depth = 0;
    let last = doc.lastElementChild;
    for (; last; last = last.lastElementChild) depth++;
    let added = 0;
    // No tag is that short, so with more than this it repeats a lot.
    while (added <= PIECE && elements.nextNode()) added++;
    if (depth > DEEPEST || added > PIECE) return true;
  }
  return false;
}

function clean(html: string, showPictures: boolean): SafePage {
  // Nothing runs or loads in a document made like this.
  const doc = new DOMParser().parseFromString(html, "text/html");
  let isPartial = doc.querySelector(MISSED) !== null;
  for (const element of doc.querySelectorAll(TAKEN_OUT)) element.remove();
  for (const element of doc.querySelectorAll("*")) {
    for (const { name } of [...element.attributes]) {
      if (/^on/i.test(name)) {
        element.removeAttribute(name);
        isPartial = true;
      }
    }
    completeAddresses(element);
  }
  for (const link of doc.querySelectorAll("a, area")) makeSafe(link);
  for (const element of doc.querySelectorAll("[referrerpolicy]")) {
    element.removeAttribute("referrerpolicy");
  }
  for (const element of doc.querySelectorAll("pre, textarea, listing")) {
    dropFirstLineBreaks(element);
  }
  makeLight(doc);
  const hasPictures = [...doc.querySelectorAll(MAY_HAVE_PICTURES)].some(
    (element) => /https?:/i.test(loadedBy(element)),
  );

  const pictures = showPictures ? "data: https: http:" : "data:";
  doc.head.prepend(
    meta(doc, {
      "http-equiv": "Content-Security-Policy",
      content: `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src ${pictures}`,
    }),
    // Otherwise a browser may look up the sites that links go to.
    meta(doc, { "http-equiv": "x-dns-prefetch-control", content: "off" }),
    meta(doc, { name: "referrer", content: "no-referrer" }),
    // Without this, addresses such as "/logout" would be those of the app.
    create(doc, "base", { href: "about:srcdoc", target: "_blank" }),
  );
  return {
    html: `<!doctype html>${doc.documentElement.outerHTML}`,
    hasPictures,
    isPartial,
  };
}

/** Links open in a new tab, except the ones to another part of the page. */
function makeSafe(link: Element) {
  const address = (
    link.getAttribute("href") ??
    link.getAttribute("xlink:href") ??
    ""
  )
    .trim()
    // What it is after the first round, see below.
    .replace(/^about:srcdoc(?=#)/, "");
  for (const name of ["href", "xlink:href", "download", "ping"]) {
    link.removeAttribute(name);
  }
  const isInside = address.startsWith("#");
  if (!isInside && !/^(https?|mailto|tel):/i.test(address)) return;
  // In full, as the app's own policy can switch off the <base> of this page.
  // Then "#prices" would open the app in here.
  link.setAttribute("href", isInside ? `about:srcdoc${address}` : address);
  link.setAttribute("target", isInside ? "_self" : "_blank");
  link.setAttribute("rel", "noopener noreferrer nofollow");
}

/** Before // it takes https: or the like from the page it is on. Ours has none. */
function completeAddresses(element: Element) {
  const change = (name: string, pattern: RegExp) => {
    const value = element.getAttribute(name);
    if (value?.includes("//")) {
      element.setAttribute(name, value.replace(pattern, "$1https://"));
    }
  };
  for (const name of ["src", "background", "poster", "href", "xlink:href"]) {
    change(name, /^(\s*)\/\//);
  }
  change("srcset", /(^\s*|,\s*)\/\//g);
  change("style", CSS_ADDRESS);
  if (element.localName === "style" && element.textContent) {
    changeText(element, (css) => css.replace(CSS_ADDRESS, "$1https://"));
  }
}

const CSS_ADDRESS = /(url\(\s*["']?)\/\//gi;

/** Reading drops one line break at the start of these, every time. */
function dropFirstLineBreaks(element: Element) {
  for (let first = element.firstChild; first; first = element.firstChild) {
    if (first.nodeType !== Node.TEXT_NODE) return;
    const text = first.nodeValue!.replace(/^[\r\n]+/, "");
    if (text) {
      if (text !== first.nodeValue) first.nodeValue = text;
      return;
    }
    first.remove();
  }
}

/**
 * Everyone sees the same page, whatever their device is set to. Otherwise two
 * people could judge one version and mean something different.
 */
function makeLight(doc: Document) {
  // Conditions that never and always hold.
  const settle = (css: string) =>
    css
      .replace(/prefers-color-scheme\s*:\s*dark/gi, "max-width: 0px")
      .replace(/prefers-color-scheme\s*:\s*light/gi, "min-width: 0px");
  for (const element of doc.querySelectorAll("style")) {
    changeText(element, settle);
  }
  for (const element of doc.querySelectorAll("[media]")) {
    element.setAttribute("media", settle(element.getAttribute("media")!));
  }
  doc.documentElement.style.setProperty(
    "color-scheme",
    "only light",
    "important",
  );
}

function changeText(element: Element, change: (text: string) => string) {
  const before = element.textContent ?? "";
  const after = change(before);
  if (after !== before) element.textContent = after;
}

/** Everything in an element that can hold the address of a picture. */
function loadedBy(element: Element) {
  const addresses = [
    "src",
    "srcset",
    "background",
    "poster",
    "style",
    "href",
    "xlink:href",
  ].map((name) => element.getAttribute(name) ?? "");
  if (element.localName === "style") addresses.push(element.textContent ?? "");
  return addresses.join(" ");
}

const meta = (doc: Document, attributes: Record<string, string>) =>
  create(doc, "meta", attributes);

function create(
  doc: Document,
  name: string,
  attributes: Record<string, string>,
) {
  const element = doc.createElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  return element;
}

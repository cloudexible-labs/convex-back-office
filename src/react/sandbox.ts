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

const MAY_HAVE_PICTURES =
  "[src], [srcset], [background], [poster], [style], style, image";

export type SafePage = {
  /** For the `srcdoc` of a frame with SANDBOX. */
  html: string;
  /** Whether it has any that come from other sites. */
  hasPictures: boolean;
};

export function toSafePage(
  html: string,
  options: { showPictures: boolean },
): SafePage {
  // Broken HTML can turn into something else when it's written out and read
  // again, as the frame will. So this goes on until that changes nothing.
  let page = clean(html, options.showPictures);
  for (let round = 0; round < 10; round++) {
    const next = clean(page.html, options.showPictures);
    if (next.html === page.html) return page;
    page = next;
  }
  throw new Error("This page is too broken to show safely.");
}

function clean(input: string, showPictures: boolean): SafePage {
  // Reading drops one line break at the start of these, every time.
  const html = input.replace(
    /(<(?:pre|textarea|listing)[^>]*>)[\r\n]+/gi,
    "$1",
  );
  // Nothing runs or loads in a document made like this.
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const element of doc.querySelectorAll(TAKEN_OUT)) element.remove();
  for (const link of doc.querySelectorAll("a, area")) makeSafe(link);
  for (const element of doc.querySelectorAll("[referrerpolicy]")) {
    element.removeAttribute("referrerpolicy");
  }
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
  };
}

/** Links open in a new tab, except the ones to another part of the page. */
function makeSafe(link: Element) {
  const address = (
    link.getAttribute("href") ??
    link.getAttribute("xlink:href") ??
    ""
  ).trim();
  for (const name of ["href", "xlink:href", "download", "ping"]) {
    link.removeAttribute(name);
  }
  const isInside = address.startsWith("#");
  if (!isInside && !/^(https?|mailto|tel):/i.test(address)) return;
  link.setAttribute("href", address);
  link.setAttribute("target", isInside ? "_self" : "_blank");
  link.setAttribute("rel", "noopener noreferrer nofollow");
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

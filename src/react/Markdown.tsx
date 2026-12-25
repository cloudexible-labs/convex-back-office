import { createContext, memo, useContext, useId, useMemo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { goesTooDeep, stopIfTooDeep } from "./nesting.js";

const InLink = createContext(false);

const components: Components = {
  a: ({ node: _node, children, href, ...props }) => {
    // Unsafe addresses arrive here empty.
    if (!href) return <span>{children}</span>;
    // Links within the text are footnotes. Everything else leaves the page.
    const outside = href.startsWith("#")
      ? {}
      : { target: "_blank", rel: "noopener noreferrer nofollow" };
    return (
      <a {...props} href={href} {...outside}>
        <InLink.Provider value={true}>{children}</InLink.Provider>
      </a>
    );
  },
  // Loading an image tells its server who is reading and when, so it waits for
  // a click.
  img: ({ src, alt }) => <ImageLink src={src} alt={alt} />,
  // The page and its sections have the two levels above these. Most people
  // start at either # or ##, so both begin right below.
  h1: ({ children }) => <h3>{children}</h3>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
  // Focusable, so the arrow keys can scroll long lines.
  pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
  // The boxes of a task list.
  input: ({ checked }) => (
    <input
      type="checkbox"
      checked={checked ?? false}
      disabled
      readOnly
      aria-label={checked ? "Done" : "Not done"}
    />
  ),
  table: ({ children }) => (
    <div className="bo-table-scroll">
      <table>{children}</table>
    </div>
  ),
};

function ImageLink({ src, alt }: { src?: unknown; alt?: string }) {
  const inLink = useContext(InLink);
  const url = typeof src === "string" ? src : "";
  const text = `Image: ${alt || url || "no address"}`;
  if (inLink || !url) return <span>{text}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow">
      {text}
    </a>
  );
}

/**
 * Text people and agents wrote. HTML in it is shown as text and never run, and
 * react-markdown drops links with an unsafe protocol, such as `javascript:`.
 */
export const Markdown = memo(function Markdown({ text }: { text: string }) {
  // Keeps the footnotes of one comment apart from the next one's.
  const id = useId();
  const content = useMemo(() => format(text, `${id}-`), [text, id]);
  if (content) return <div className="bo-markdown">{content}</div>;
  return (
    <>
      <p className="bo-warning">
        Too much in this text is inside of something else to show it with its
        formatting, so this is the plain text.
      </p>
      <pre className="bo-plain-text">{text}</pre>
    </>
  );
});

/** Null when it is too deeply nested. */
function format(text: string, clobberPrefix: string) {
  if (goesTooDeep(text)) return null;
  try {
    // Called and not rendered, so that what it can't handle ends up here.
    return ReactMarkdown({
      children: text,
      remarkPlugins: [stopIfTooDeep, remarkGfm, remarkBreaks],
      remarkRehypeOptions: { clobberPrefix },
      components,
    });
  } catch {
    return null;
  }
}

import { createContext, memo, useContext, useId } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";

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
  return (
    <div className="bo-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        remarkRehypeOptions={{ clobberPrefix: `${id}-` }}
        components={components}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

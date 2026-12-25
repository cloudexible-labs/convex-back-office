import { useAction } from "convex/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FileContent, FileVersion } from "../shared.js";
import { useStaff } from "./context.js";
import type { Content } from "./fileData.js";
import { formatSize } from "./fileWords.js";
import { useSubmit } from "./forms.js";
import { Markdown } from "./Markdown.js";
import { SANDBOX, toSafePage } from "./sandbox.js";
import { Button, Dialog, ErrorNote, Loading } from "./ui.js";

/** More than this in one go makes a page slow. */
const SHOWN_CHARACTERS = 200_000;

/** A version as it looks, with buttons to see it larger and to save it. */
export function FilePreview(props: {
  name: string;
  version: FileVersion;
  content: Content;
  /** More buttons. */
  children?: ReactNode;
}) {
  const { name, version, content } = props;
  const [showPictures, setShowPictures] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const title = `${name}, version ${version.number}`;
  const view = (full: boolean) => (
    <Shown
      title={title}
      content={content}
      isFull={full}
      showPictures={showPictures}
      onShowPictures={() => setShowPictures(true)}
    />
  );
  return (
    <div className="bo-preview-box">
      {view(false)}
      <div className="bo-actions">
        {content.file && (
          <button
            type="button"
            className="bo-button"
            aria-label={`Full size: ${name}`}
            onClick={() => setIsFull(true)}
          >
            Full size
          </button>
        )}
        <DownloadButton name={name} version={version} loaded={content.file} />
        {props.children}
      </div>
      {isFull && (
        <Dialog title={title} isFull onClose={() => setIsFull(false)}>
          {view(true)}
        </Dialog>
      )}
    </div>
  );
}

function Shown(props: {
  title: string;
  content: Content;
  isFull: boolean;
  showPictures: boolean;
  onShowPictures: () => void;
}) {
  const { title, content, isFull } = props;
  const { file } = content;
  if (!content.canShow) {
    return (
      <p className="bo-muted">
        This kind of file can’t be shown here. Download it to open it.
      </p>
    );
  }
  if (content.error !== null) {
    return (
      <div className="bo-actions bo-file-failed">
        <ErrorNote>{content.error}</ErrorNote>
        <button type="button" className="bo-button" onClick={content.retry}>
          Load it again
        </button>
      </div>
    );
  }
  if (!file) return <Loading />;
  const className = isFull ? "bo-file-view bo-file-view-full" : "bo-file-view";
  if (file.type === "html") return <HtmlPage {...props} file={file} />;
  if (file.type === "image") {
    return (
      // Focusable, so the arrow keys can scroll it.
      <div className={className} tabIndex={0} role="group" aria-label={title}>
        <Picture file={file} title={title} />
      </div>
    );
  }
  return (
    <div className={className} tabIndex={0} role="group" aria-label={title}>
      <TextFile file={file} />
    </div>
  );
}

function HtmlPage(props: {
  title: string;
  file: FileContent;
  isFull: boolean;
  showPictures: boolean;
  onShowPictures: () => void;
}) {
  const { file, isFull, showPictures } = props;
  const page = useMemo(() => {
    try {
      return toSafePage(textOf(file), { showPictures });
    } catch {
      return null;
    }
  }, [file, showPictures]);
  if (!page) {
    return (
      <p className="bo-warning">
        The HTML in this file is too broken to show it safely. Download it to
        see what is in it.
      </p>
    );
  }
  return (
    <div className="bo-page-frame" data-full={isFull || undefined}>
      {page.hasPictures && !showPictures && (
        <div className="bo-banner">
          <p>
            Pictures from other sites are left out, as loading them tells those
            sites that someone opened this.
          </p>
          <button
            type="button"
            className="bo-button"
            onClick={props.onShowPictures}
          >
            Show pictures
          </button>
        </div>
      )}
      <iframe
        // A new frame for new content. In the old one, it would be one more
        // page that the Back button goes through.
        key={String(showPictures)}
        className="bo-frame"
        title={props.title}
        sandbox={SANDBOX}
        referrerPolicy="no-referrer"
        srcDoc={page.html}
      />
    </div>
  );
}

function Picture({ file, title }: { file: FileContent; title: string }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // The server only says it is a picture when the bytes are one.
    const url = URL.createObjectURL(toBlob(file));
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // Dragging it would look like adding a file.
  return (
    <img ref={image} className="bo-picture" alt={title} draggable={false} />
  );
}

function TextFile({ file }: { file: FileContent }) {
  const text = useMemo(() => textOf(file), [file]);
  const shown = text.slice(0, SHOWN_CHARACTERS);
  return (
    <>
      {shown.length < text.length && (
        <p className="bo-warning">
          This is only the first part. Download the file to see all of it.
        </p>
      )}
      {file.type === "markdown" ? (
        <Markdown text={shown} />
      ) : (
        <pre className="bo-plain-text">{shown}</pre>
      )}
    </>
  );
}

function DownloadButton(props: {
  name: string;
  version: FileVersion;
  /** When it is on screen already. */
  loaded: FileContent | null;
}) {
  const { version } = props;
  const { api } = useStaff();
  const read = useAction(api.readFile);
  const { pending, error, submit } = useSubmit();
  return (
    <>
      <Button
        className="bo-button"
        aria-label={`Download ${props.name}`}
        inactive={pending}
        onClick={() =>
          void submit(async () =>
            save(props.loaded ?? (await read({ versionId: version.id }))),
          )
        }
      >
        {pending ? "Downloading…" : `Download, ${formatSize(version.size)}`}
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

function save(file: FileContent) {
  const url = URL.createObjectURL(toBlob(file));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.fileName;
  link.click();
  // Some browsers only start reading it a while after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The type is one the server chose. It is never one that can run scripts. */
const toBlob = (file: FileContent) =>
  new Blob([file.content], { type: file.contentType });

const textOf = (file: FileContent) => new TextDecoder().decode(file.content);

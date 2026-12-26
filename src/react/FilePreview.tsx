import { useAction } from "convex/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { FileContent, FileVersion } from "../shared.js";
import { useStaff } from "./context.js";
import type { Content } from "./fileData.js";
import { formatSize } from "./fileWords.js";
import { useFocusNext } from "./focus.js";
import { useSubmit } from "./forms.js";
import { Markdown } from "./Markdown.js";
import { SANDBOX, toSafePage } from "./sandbox.js";
import { Button, Dialog, ErrorBoundary, ErrorNote, Loading } from "./ui.js";

/** More than this in one go makes a page slow. */
const SHOWN_CHARACTERS = 200_000;

/** A version as it looks, with buttons to see it larger and to save it. */
export function FilePreview(props: {
  name: string;
  version: FileVersion;
  content: Content;
  /**
   * Called once the person could see all of this version, here or by
   * downloading it.
   */
  onSeen?: () => void;
  /** More buttons. */
  children?: ReactNode;
}) {
  const { name, version, content, onSeen } = props;
  // The version whose pictures may load. The next one has others.
  const [picturesOf, setPicturesOf] = useState<string | null>(null);
  // Stays on the version it was opened with.
  const [full, setFull] = useState<{
    version: FileVersion;
    content: Content;
  } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  const view = (shown: FileVersion, of: Content, isFull: boolean) => (
    <ErrorBoundary
      key={shown.id}
      fallback={<p className="bo-warning">{CANT_SHOW}</p>}
    >
      <FileView
        title={titleOf(name, shown)}
        content={of}
        isFull={isFull}
        showPictures={picturesOf === shown.id}
        onShowPictures={() => setPicturesOf(shown.id)}
        onSeen={isFull ? undefined : onSeen}
      />
    </ErrorBoundary>
  );
  return (
    <div ref={container} className="bo-preview-box">
      {view(version, content, false)}
      <div className="bo-actions">
        {content.canShow && (
          <Button
            className="bo-button"
            aria-label={`Full size: ${name}`}
            inactive={!content.file}
            onClick={() => setFull({ version, content })}
          >
            Full size
          </Button>
        )}
        <DownloadButton
          name={name}
          version={version}
          loaded={content.file}
          onSaved={onSeen}
        />
        {props.children}
      </div>
      {full && (
        <Dialog
          title={titleOf(name, full.version)}
          isFull
          onClose={() => {
            // For when the next version can't be shown, and has no such button.
            focusNext(".bo-actions button");
            setFull(null);
          }}
        >
          {full.version.id !== version.id && (
            <p className="bo-hint" role="status">
              There is a newer one now, version {version.number}.
            </p>
          )}
          {view(full.version, full.content, true)}
        </Dialog>
      )}
    </div>
  );
}

const titleOf = (name: string, version: FileVersion) =>
  `${name}, version ${version.number}`;

const CANT_SHOW =
  "This file can’t be shown here. Download it to see what is in it.";

type ViewProps = {
  title: string;
  isFull: boolean;
  showPictures: boolean;
  onShowPictures: () => void;
  onSeen?: () => void;
};

/** What is in a file, as far as it can be shown. */
export function FileView(props: ViewProps & { content: Content }) {
  const { title, content, isFull, onSeen } = props;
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
  return (
    // Focusable, so the arrow keys can scroll it.
    <div className={className} tabIndex={0} role="group" aria-label={title}>
      {file.type === "image" ? (
        <Picture file={file} title={title} onSeen={onSeen} />
      ) : (
        <TextFile file={file} onSeen={onSeen} />
      )}
    </div>
  );
}

function HtmlPage(props: ViewProps & { file: FileContent }) {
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
        The HTML in this file is too broken or too deeply nested to show it
        safely. Download it to see what is in it.
      </p>
    );
  }
  return (
    <div className="bo-page-frame" data-full={isFull || undefined}>
      {page.isPartial && (
        <p className="bo-warning">
          Some of this page is left out here, such as scripts, videos, embedded
          pages or styles from other sites. Download it to see all of it.
        </p>
      )}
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
        onLoad={props.onSeen}
      />
    </div>
  );
}

function Picture(props: {
  file: FileContent;
  title: string;
  onSeen?: () => void;
}) {
  const { file } = props;
  const image = useRef<HTMLImageElement>(null);
  const [isBroken, setIsBroken] = useState(false);
  useEffect(() => {
    if (isBroken) return;
    // The server only says it is a picture when the bytes are one.
    const url = URL.createObjectURL(toBlob(file));
    image.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, isBroken]);
  if (isBroken) {
    return (
      <p>
        This picture can’t be shown, so it may be damaged. Download it to check.
      </p>
    );
  }
  return (
    <img
      ref={image}
      className="bo-picture"
      alt={props.title}
      // Dragging it would look like adding a file.
      draggable={false}
      onLoad={props.onSeen}
      onError={() => setIsBroken(true)}
    />
  );
}

function TextFile(props: { file: FileContent; onSeen?: () => void }) {
  const { file, onSeen } = props;
  const text = useMemo(() => textOf(file), [file]);
  const shown = text.slice(0, SHOWN_CHARACTERS);
  const isWhole = shown.length === text.length;
  useEffect(() => {
    if (isWhole) onSeen?.();
  }, [isWhole, onSeen]);
  return (
    <>
      {!isWhole && (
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
  onSaved?: () => void;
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
          void submit(async () => {
            save(props.loaded ?? (await read({ versionId: version.id })));
            props.onSaved?.();
          })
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

function textOf({ content, contentType }: FileContent) {
  const charset = contentType.split("charset=")[1];
  return new TextDecoder(charset).decode(content);
}

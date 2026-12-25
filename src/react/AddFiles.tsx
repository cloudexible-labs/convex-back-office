import { useRef } from "react";
import { formatSize } from "./fileWords.js";
import { ErrorNote } from "./ui.js";
import type { Upload, Uploads } from "./uploads.js";

/** A button that opens the browser's own window to choose files. */
export function FilePicker(props: {
  children: string;
  multiple?: boolean;
  className?: string;
  onPick: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        multiple={props.multiple}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // Lets the same file be chosen again.
          event.target.value = "";
          if (files.length > 0) props.onPick(files);
        }}
      />
      <button
        type="button"
        className={props.className ?? "bo-button"}
        onClick={() => input.current?.click()}
      >
        {props.children}
      </button>
    </>
  );
}

/** How far each file is, and what went wrong with it. */
export function UploadList({ uploads }: { uploads: Uploads }) {
  if (uploads.list.length === 0) return null;
  return (
    <ul className="bo-uploads" aria-label="Files being added">
      {uploads.list.map((upload) => (
        <li key={upload.key} className="bo-upload">
          <span className="bo-upload-name">{upload.file.name}</span>
          <UploadState upload={upload} />
          {upload.state === "failed" && upload.canRetry && (
            <button
              type="button"
              className="bo-text-button"
              aria-label={`Try again with ${upload.file.name}`}
              onClick={(event) => {
                focusOn(event.currentTarget.nextElementSibling);
                uploads.retry(upload);
              }}
            >
              Try again
            </button>
          )}
          <button
            type="button"
            className="bo-text-button"
            aria-label={`${upload.state === "sending" ? "Cancel" : "Remove"} ${upload.file.name}`}
            onClick={(event) => {
              const row = event.currentTarget.closest("li");
              const near =
                row?.nextElementSibling ?? row?.previousElementSibling;
              const around = near ?? row?.parentElement?.parentElement;
              focusOn(around?.querySelector("button"));
              uploads.remove(upload);
            }}
          >
            {upload.state === "sending" ? "Cancel" : "Remove"}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** For a button that is about to go, as its focus would go with it. */
function focusOn(element: Element | null | undefined) {
  if (element instanceof HTMLElement) element.focus();
}

function UploadState({ upload }: { upload: Upload }) {
  switch (upload.state) {
    case "failed":
      return <ErrorNote>{upload.error}</ErrorNote>;
    case "ready":
      return (
        <span className="bo-muted">{formatSize(upload.file.size)}, ready</span>
      );
    case "sending":
      return upload.progress < 1 ? (
        <span className="bo-upload-progress">
          <progress
            value={upload.progress}
            aria-label={`Uploading ${upload.file.name}`}
          />
          {Math.floor(upload.progress * 100)}%
        </span>
      ) : (
        <span className="bo-muted">Checking…</span>
      );
  }
}

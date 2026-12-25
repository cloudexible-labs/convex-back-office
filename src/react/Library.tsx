import { useMutation, usePaginatedQuery } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import {
  LIMITS,
  vFileType,
  type FileType,
  type LibraryFile,
} from "../shared.js";
import { FilePicker, UploadList } from "./AddFiles.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { ApprovalMark } from "./FileBox.js";
import { TYPE_NAMES } from "./fileWords.js";
import { useFileDrop, usePaste } from "./drops.js";
import { useFocusNext } from "./focus.js";
import { Link } from "./router.js";
import { changeSearch, navigate, useRouter } from "./routes.js";
import { Button, Loading, PageHeading, TimeAgo, ViaAgent } from "./ui.js";
import { useUploads } from "./uploads.js";

const TYPES = vFileType.members.map((member) => member.value);

/** Every file there is, on a task or not. What is asked for is in the address. */
export function Library() {
  const { api, announce } = useStaff();
  const { search } = useRouter();
  const params = new URLSearchParams(search);
  const text = params.get("name") ?? "";
  const type = TYPES.find((one) => one === params.get("type"));
  const { results, status, loadMore } = usePaginatedQuery(
    api.listFiles,
    { text: text || undefined, type },
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  const addFile = useMutation(api.addFile);
  const uploads = useUploads("library", async (uploadId, file) => {
    await addFile({ uploadId });
    announce(`Added ${file.name}.`);
  });
  const { isOver, dropProps } = useFileDrop(uploads.add);
  usePaste(container, uploads.add);
  useDocumentTitle("Library");
  const isFiltered = Boolean(text || type);

  return (
    <div
      ref={container}
      className="bo-page bo-page-wide bo-drop"
      data-drop={isOver || undefined}
      {...dropProps}
    >
      <div className="bo-page-head">
        <PageHeading>Library</PageHeading>
        <FilePicker multiple onPick={uploads.add}>
          Add files
        </FilePicker>
      </div>
      <p className="bo-muted">
        Every file, also the ones on tasks. To add some, you can also drop them
        here or paste them.
      </p>
      <Filters text={text} type={type} />
      <UploadList uploads={uploads} />
      {status === "LoadingFirstPage" && <Loading />}
      {status === "Exhausted" && results.length === 0 && (
        <p>
          {isFiltered
            ? "No files match."
            : "There are no files yet. Files that are added to a task show up here too."}
        </p>
      )}
      {results.length > 0 && (
        <ul className="bo-rows">
          {results.map((file) => (
            <FileRow key={file.id} file={file} />
          ))}
        </ul>
      )}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-file="${last.id}"] + li a`, "h1");
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </Button>
      )}
      {isOver && <p className="bo-floating">Drop to add to the library</p>}
    </div>
  );
}

function Filters(props: { text: string; type: FileType | undefined }) {
  const { href, search } = useRouter();
  const [text, setText] = useState(props.text);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  // Leaving the page first would otherwise bring the person back to it.
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(changes: Record<string, string | null>) {
    clearTimeout(timer.current);
    // Replaced, so Back leaves the library and doesn't undo letters one by one.
    navigate(href(`/library${changeSearch(search, changes)}`), {
      replace: true,
    });
  }

  return (
    <div className="bo-filters" role="search" aria-label="Files">
      <div className="bo-filter">
        <label htmlFor={`${id}-name`}>Name</label>
        <input
          ref={input}
          id={`${id}-name`}
          type="search"
          className="bo-input"
          value={text}
          autoComplete="off"
          onChange={(event) => {
            const name = event.target.value;
            setText(name);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => change({ name }), 250);
          }}
        />
      </div>
      <div className="bo-filter">
        <label htmlFor={`${id}-type`}>Type</label>
        <select
          id={`${id}-type`}
          className="bo-input"
          value={props.type ?? ""}
          onChange={(event) => change({ name: text, type: event.target.value })}
        >
          <option value="">Any</option>
          {TYPES.map((type) => (
            <option key={type} value={type}>
              {TYPE_NAMES[type]}
            </option>
          ))}
        </select>
      </div>
      {(text || props.type) && (
        <button
          type="button"
          className="bo-text-button"
          onClick={() => {
            // This button is about to go, and its focus would go with it.
            input.current?.focus();
            setText("");
            change({ name: null, type: null });
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}

function FileRow({ file }: { file: LibraryFile }) {
  const { version, task } = file;
  return (
    <li className="bo-row bo-file-row" data-file={file.id}>
      <div className="bo-row-main">
        <Link to={`/library/${file.id}`} className="bo-row-title">
          {file.name}
        </Link>
        <p className="bo-row-meta">
          <span>{TYPE_NAMES[version.type]}</span>
          <span>Version {version.number}</span>
          <span>
            {version.createdBy.name}, <TimeAgo at={version.createdAt} />
            {version.via === "mcp" && <ViaAgent />}
          </span>
        </p>
      </div>
      <div className="bo-file-row-mark">
        {version.approval || file.approvedVersion !== null ? (
          <ApprovalMark file={file} />
        ) : (
          <span className="bo-muted">Not approved</span>
        )}
      </div>
      <div className="bo-file-row-task">
        {task ? (
          <Link to={`/tasks/${task.number}`}>
            #{task.number} {task.title}
          </Link>
        ) : (
          <span className="bo-muted">On no task</span>
        )}
      </div>
    </li>
  );
}

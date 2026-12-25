import { usePaginatedQuery } from "convex/react";
import { useRef } from "react";
import { LIMITS, type LibraryFile, type Task } from "../shared.js";
import { FilePicker, UploadList } from "./AddFiles.js";
import { useStaff } from "./context.js";
import { FileBox } from "./FileBox.js";
import { useFocusNext } from "./focus.js";
import { Button, Loading } from "./ui.js";
import type { Uploads } from "./uploads.js";

/** Opens this many by itself, so a page with many files stays short. */
const STARTS_OPEN = 2;
/** In bytes. A larger web page or text can hold the task up for seconds. */
const LARGE = 1024 * 1024;

/** Every file on a task, also the ones in comments, newest first. */
export function TaskFiles(props: { task: Task; uploads: Uploads }) {
  const { task, uploads } = props;
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listFiles,
    { taskId: task.id },
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  const open = results
    .filter((file) => startsOpen(file, task))
    .slice(0, STARTS_OPEN);

  return (
    <section ref={container} className="bo-files">
      <div className="bo-page-head">
        <h2 className="bo-subheading">Files</h2>
        <FilePicker multiple onPick={uploads.add}>
          Add files
        </FilePicker>
      </div>
      <UploadList uploads={uploads} />
      {status === "LoadingFirstPage" && <Loading />}
      {status === "Exhausted" &&
        results.length === 0 &&
        uploads.list.length === 0 && (
          <p className="bo-hint">
            You can also drop files on this page, or paste them.
          </p>
        )}
      {results.length > 0 && (
        <ul className="bo-file-list">
          {results.map((file) => (
            <FileBox
              key={file.id}
              file={file}
              startsOpen={open.includes(file)}
            />
          ))}
        </ul>
      )}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-file="${last.id}"] + li button`);
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more files"}
        </Button>
      )}
    </section>
  );
}

/** Not what is on the page already: to be approved, or in a comment. */
function startsOpen(file: LibraryFile, task: Task) {
  const { type, size } = file.version;
  return (
    type !== "other" &&
    (type === "image" || size <= LARGE) &&
    file.commentId === null &&
    file.id !== task.awaitingApproval?.id
  );
}

import { useMutation, usePaginatedQuery } from "convex/react";
import { useRef } from "react";
import { LIMITS, type TaskCard } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { Link } from "./router.js";
import { useFocusNext } from "./focus.js";
import { useSubmit } from "./forms.js";
import {
  Button,
  ErrorNote,
  Labels,
  Loading,
  PageHeading,
  TimeAgo,
} from "./ui.js";

export function Archived() {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listArchived,
    {},
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  useDocumentTitle("Archived");
  return (
    <div ref={container} className="bo-page">
      <PageHeading>Archived</PageHeading>
      {status === "LoadingFirstPage" && <Loading />}
      {status === "Exhausted" && results.length === 0 && (
        <p className="bo-muted">
          Nothing is archived. You can archive a task once it is done, from its
          own page or from Move on the board.
        </p>
      )}
      {results.length > 0 && (
        <ul className="bo-rows">
          {results.map((task, index) => {
            const near = results[index + 1] ?? results[index - 1];
            return (
              <ArchivedRow
                key={task.id}
                task={task}
                onRestore={() =>
                  focusNext(near ? `[data-task="${near.id}"] a` : "h1", "h1")
                }
              />
            );
          })}
        </ul>
      )}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-task="${last.id}"] + li a`, "h1");
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </Button>
      )}
    </div>
  );
}

function ArchivedRow(props: { task: TaskCard; onRestore: () => void }) {
  const { task } = props;
  const { api, announce } = useStaff();
  const restore = useMutation(api.restoreTask);
  const { pending, error, submit } = useSubmit();
  return (
    <li className="bo-row" data-task={task.id}>
      <div className="bo-row-main">
        <Link to={`/tasks/${task.number}`} className="bo-row-title">
          {task.title}
        </Link>
        <div className="bo-row-meta">
          <span className="bo-number">#{task.number}</span>
          {task.archivedAt !== null && (
            <span>
              archived <TimeAgo at={task.archivedAt} />
            </span>
          )}
          <Labels labels={task.labels} />
        </div>
        <ErrorNote>{error}</ErrorNote>
      </div>
      <Button
        className="bo-button"
        aria-label={`Restore #${task.number}`}
        inactive={pending}
        onClick={() => {
          props.onRestore();
          void submit(async () => {
            await restore({ taskId: task.id });
            announce(`Restored #${task.number} to ${STATUS_NAMES.done}.`);
          });
        }}
      >
        Restore
      </Button>
    </li>
  );
}

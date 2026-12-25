import { useMutation, usePaginatedQuery } from "convex/react";
import { LIMITS, type TaskCard } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { Link } from "./router.js";
import { useSubmit } from "./forms.js";
import { ErrorNote, Labels, Loading, PageHeading, TimeAgo } from "./ui.js";

export function Archived() {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listArchived,
    {},
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  useDocumentTitle("Archived");
  return (
    <div className="bo-page">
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
          {results.map((task) => (
            <ArchivedRow key={task.id} task={task} />
          ))}
        </ul>
      )}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <button
          type="button"
          className="bo-button"
          disabled={isLoadingMore}
          onClick={() => loadMore(LIMITS.page)}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </button>
      )}
    </div>
  );
}

function ArchivedRow({ task }: { task: TaskCard }) {
  const { api, announce } = useStaff();
  const restore = useMutation(api.restoreTask);
  const { pending, error, submit } = useSubmit();
  return (
    <li className="bo-row">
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
      <button
        type="button"
        className="bo-button"
        aria-label={`Restore #${task.number}`}
        disabled={pending}
        onClick={() =>
          void submit(async () => {
            await restore({ taskId: task.id });
            announce(`Restored #${task.number} to ${STATUS_NAMES.done}.`);
          })
        }
      >
        Restore
      </button>
    </li>
  );
}

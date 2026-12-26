import { usePaginatedQuery, useQuery } from "convex/react";
import { useRef } from "react";
import { LIMITS, type ScheduleCard } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useFocusNext } from "./focus.js";
import { Link } from "./router.js";
import { ruleWords } from "./rules.js";
import { ZoneHint } from "./StartFields.js";
import { Button, Loading, PageHeading, PersonName, TaskState } from "./ui.js";

export function Schedules() {
  const { api } = useStaff();
  const schedules = useQuery(api.listSchedules, {});
  useDocumentTitle("Schedules");
  return (
    <div className="bo-page bo-page-wide">
      <div className="bo-page-head">
        <PageHeading>Schedules</PageHeading>
        <Link to="/schedules/new" className="bo-button">
          New repeating task
        </Link>
      </div>
      <p className="bo-muted">
        A schedule makes one task at a time. Once that is finished, the next one
        is made.
      </p>
      {!schedules && <Loading />}
      {schedules?.length === 0 && (
        <p>
          Nothing repeats yet. A good first one is something you do every week.
        </p>
      )}
      {schedules && schedules.length > 0 && (
        <>
          <ScheduleRows schedules={schedules} />
          <ZoneHint />
        </>
      )}
      <Ended />
    </div>
  );
}

export function ScheduleRows(props: {
  schedules: ScheduleCard[];
  /** Where all of them follow the same one, that goes without saying. */
  hidesTemplate?: boolean;
}) {
  return (
    <ul className="bo-rows">
      {props.schedules.map((schedule) => (
        <li
          key={schedule.id}
          className="bo-row bo-schedule-row"
          data-schedule={schedule.id}
        >
          <div className="bo-row-main">
            <Link to={`/schedules/${schedule.id}`} className="bo-row-title">
              {schedule.title}
            </Link>
            <p className="bo-row-meta">
              <span>{ruleWords(schedule.rule)}</span>
              {schedule.template && !props.hidesTemplate && (
                <span>Follows a template</span>
              )}
            </p>
          </div>
          <div className="bo-schedule-next">
            {schedule.status !== "active" && (
              <strong>
                {schedule.status === "paused" ? "Paused" : "Ended"}
              </strong>
            )}
            {schedule.task && (
              <span>
                <Link to={`/tasks/${schedule.task.number}`}>
                  #{schedule.task.number}
                </Link>{" "}
                <TaskState task={schedule.task} />
              </span>
            )}
          </div>
          <div className="bo-schedule-person">
            {schedule.assignee ? (
              <PersonName person={schedule.assignee} />
            ) : (
              <span className="bo-muted">Nobody</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ended() {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listEndedSchedules,
    {},
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  if (results.length === 0) return null;
  return (
    <section ref={container} className="bo-section">
      <h2 className="bo-subheading">Ended</h2>
      <ScheduleRows schedules={results} />
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-schedule="${last.id}"] + li a`);
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </Button>
      )}
    </section>
  );
}

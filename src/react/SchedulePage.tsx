import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useId, useRef, useState, type FormEvent } from "react";
import { LIMITS, type Schedule } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { ChangedMeanwhile, EditButton, FormActions } from "./editing.js";
import { StartingFiles } from "./FileBox.js";
import { useFocusNext } from "./focus.js";
import { changedFields, labelsIn, useEditing, useSubmit } from "./forms.js";
import { Markdown } from "./Markdown.js";
import { NotFound } from "./NotFound.js";
import { Link } from "./router.js";
import { RuleFields } from "./RuleFields.js";
import {
  editEffects,
  hasWaitingTask,
  pastOf,
  pastOfEdit,
  ruleWords,
  toDraft,
  toRule,
  upcoming,
  type RuleDraft,
} from "./rules.js";
import { ZoneHint } from "./StartFields.js";
import { AssigneeField, TaskFields, type TaskContent } from "./TaskFields.js";
import { useNow } from "./time.js";
import {
  Button,
  ConfirmDialog,
  ErrorNote,
  Labels,
  Loading,
  Moment,
  PageHeading,
  PersonName,
  TaskState,
} from "./ui.js";

export function SchedulePage({ id }: { id: string }) {
  const { api } = useStaff();
  const schedule = useQuery(api.getSchedule, { scheduleId: id });
  if (schedule === undefined) return <Loading />;
  if (schedule === null) {
    return (
      <NotFound title="There is no such schedule">
        The link may be old or mistyped.
      </NotFound>
    );
  }
  return <LoadedSchedule schedule={schedule} />;
}

function LoadedSchedule({ schedule }: { schedule: Schedule }) {
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  const draftName = `schedule ${schedule.id}`;
  const { isEditing, isResumed, setIsEditing, button } = useEditing(draftName);
  useDocumentTitle(schedule.title);
  // The buttons to pause, resume and end go away once pressed.
  const focusTitle = () => focusNext("h1");

  if (isEditing && schedule.status !== "ended") {
    return (
      <EditSchedule
        schedule={schedule}
        draftName={draftName}
        autoFocus={!isResumed}
        onDone={() => setIsEditing(false)}
      />
    );
  }
  return (
    <article ref={container} className="bo-task">
      <header className="bo-task-head">
        <PageHeading>{schedule.title}</PageHeading>
        {schedule.status !== "ended" && (
          <EditButton
            ref={button}
            label="Edit schedule"
            onClick={() => setIsEditing(true)}
          />
        )}
      </header>
      {schedule.status === "paused" && (
        <PausedNote schedule={schedule} onResume={focusTitle} />
      )}
      {schedule.status === "ended" && (
        <p className="bo-banner">
          Ended, so it makes no more tasks. To start again, create a new one.
        </p>
      )}
      <div className="bo-task-body">
        <Details schedule={schedule} onChange={focusTitle} />
        <div className="bo-task-main">
          <section className="bo-box">
            <div className="bo-box-head">
              <h2 className="bo-box-title">Description</h2>
            </div>
            <div className="bo-box-body">
              {schedule.description.trim() ? (
                <Markdown text={schedule.description} />
              ) : (
                <p className="bo-muted">No description.</p>
              )}
            </div>
          </section>
          <StartingFiles files={schedule.startingFiles}>
            Each new task starts from these.
          </StartingFiles>
          <Tasks schedule={schedule} />
        </div>
      </div>
    </article>
  );
}

function Details(props: { schedule: Schedule; onChange: () => void }) {
  const { schedule } = props;
  const { api, announce } = useStaff();
  const pause = useMutation(api.pauseSchedule);
  const end = useMutation(api.endSchedule);
  const pausing = useSubmit();
  const ending = useSubmit();
  const [isEnding, setIsEnding] = useState(false);
  const now = useNow();
  const scheduleId = schedule.id;
  const { task } = schedule;

  return (
    <section className="bo-details" aria-label="Details">
      <div className="bo-field">
        <h2 className="bo-field-label">Repeats</h2>
        <p>{ruleWords(schedule.rule)}</p>
        <ZoneHint />
      </div>
      {task && (
        <div className="bo-field">
          <h2 className="bo-field-label">
            {task.status === "open" && task.startAt > now
              ? "Next task"
              : "Task to finish"}
          </h2>
          <p>
            <Link to={`/tasks/${task.number}`}>#{task.number}</Link>{" "}
            <TaskState task={task} />
          </p>
        </div>
      )}
      {schedule.status === "active" && <ComingAfter schedule={schedule} />}
      <div className="bo-field">
        <h2 className="bo-field-label">Assignee</h2>
        {schedule.assignee ? (
          <PersonName person={schedule.assignee} />
        ) : (
          <p className="bo-muted">Nobody</p>
        )}
        {schedule.assignee?.removed && (
          <p className="bo-hint">They can’t come in, so tasks go to nobody.</p>
        )}
      </div>
      {schedule.labels.length > 0 && (
        <div className="bo-field">
          <h2 className="bo-field-label">Labels</h2>
          <Labels labels={schedule.labels} />
        </div>
      )}
      {schedule.template && (
        <Follows
          scheduleId={scheduleId}
          template={schedule.template}
          onStop={props.onChange}
        />
      )}
      {schedule.status !== "ended" && (
        <div className="bo-field bo-field-wide">
          <div className="bo-actions">
            {schedule.status === "active" && (
              <Button
                className="bo-button"
                inactive={pausing.pending}
                onClick={() => {
                  props.onChange();
                  void pausing.submit(async () => {
                    await pause({ scheduleId });
                    announce("Paused the schedule.");
                  });
                }}
              >
                Pause
              </Button>
            )}
            <button
              type="button"
              className="bo-button"
              onClick={() => setIsEnding(true)}
            >
              End
            </button>
          </div>
          {schedule.status === "active" &&
            task &&
            hasWaitingTask(schedule, now) && (
              <p className="bo-hint">
                Pausing removes #{task.number}, as nobody has started on it.
                Resuming makes a new one.
              </p>
            )}
          <ErrorNote>{pausing.error}</ErrorNote>
        </div>
      )}
      {isEnding && (
        <ConfirmDialog
          title="End this schedule?"
          action="End it"
          pending={ending.pending}
          error={ending.error}
          onConfirm={() => {
            props.onChange();
            void ending.submit(async () => {
              await end({ scheduleId });
              setIsEnding(false);
              announce("Ended the schedule.");
            });
          }}
          onClose={() => setIsEnding(false)}
        >
          {task &&
            (hasWaitingTask(schedule, now)
              ? `#${task.number} is removed, as nobody has started on it. `
              : `#${task.number} stays until someone finishes it. `)}
          No more tasks are made, and it can’t be started again. To stop for a
          while, pause it.
        </ConfirmDialog>
      )}
    </section>
  );
}

/** The template a schedule follows, and a way to stop that. */
function Follows(props: {
  scheduleId: string;
  template: { id: string; title: string };
  /** Called right before this goes away. */
  onStop: () => void;
}) {
  const { scheduleId, template } = props;
  const { api, announce } = useStaff();
  const update = useMutation(api.updateSchedule);
  const { pending, error, submit } = useSubmit();
  const [isStopping, setIsStopping] = useState(false);
  return (
    <div className="bo-field">
      <div className="bo-field-head">
        <h2 className="bo-field-label">Follows a template</h2>
        <button
          type="button"
          className="bo-text-button"
          aria-label="Stop following the template"
          onClick={() => setIsStopping(true)}
        >
          Stop
        </button>
      </div>
      <Link to={`/templates/${template.id}`}>{template.title}</Link>
      <p className="bo-hint">New tasks use it as it is by then.</p>
      {isStopping && (
        <ConfirmDialog
          title="Stop following the template?"
          action="Stop following"
          pending={pending}
          error={error}
          onConfirm={() => {
            props.onStop();
            void submit(async () => {
              await update({ scheduleId, templateId: null });
              announce("The schedule no longer follows its template.");
            });
          }}
          onClose={() => setIsStopping(false)}
        >
          The schedule keeps the text and files it has now, and you can then
          change its text here. Later changes to the template don’t reach it. It
          can’t follow the template again.
        </ConfirmDialog>
      )}
    </div>
  );
}

/** What the schedule will make later, as far as that is known now. */
function ComingAfter({ schedule }: { schedule: Schedule }) {
  const { timeZone } = useStaff().settings;
  const now = useNow();
  const next = upcoming(schedule.rule, timeZone, now, 3, pastOf(schedule));
  return (
    <div className="bo-field">
      <h2 className="bo-field-label">After that</h2>
      {next.length === 0 ? (
        <p>Nothing, as it ends then.</p>
      ) : (
        <ul>
          {next.map(({ at }) => (
            <li key={at}>
              <Moment at={at} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PausedNote(props: { schedule: Schedule; onResume: () => void }) {
  const { schedule } = props;
  const { api, announce } = useStaff();
  const resume = useMutation(api.resumeSchedule);
  const { pending, error, submit } = useSubmit();
  return (
    <div className="bo-banner">
      <p>Paused. It makes no tasks until someone resumes it.</p>
      <Button
        className="bo-button"
        inactive={pending}
        onClick={() => {
          props.onResume();
          void submit(async () => {
            await resume({ scheduleId: schedule.id });
            announce("Resumed the schedule.");
          });
        }}
      >
        Resume
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function Tasks({ schedule }: { schedule: Schedule }) {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listScheduleTasks,
    { scheduleId: schedule.id },
    { initialNumItems: LIMITS.page },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  return (
    <section ref={container} className="bo-activity">
      <h2 className="bo-subheading">Its tasks</h2>
      {status === "LoadingFirstPage" && <Loading />}
      {status === "Exhausted" && results.length === 0 && (
        <p className="bo-muted">None yet.</p>
      )}
      {results.length > 0 && (
        <ul className="bo-rows">
          {results.map((task) => (
            <li key={task.id} className="bo-row" data-task={task.id}>
              <div className="bo-row-main">
                <Link to={`/tasks/${task.number}`} className="bo-row-title">
                  {task.title}
                </Link>
                <div className="bo-row-meta">
                  <span className="bo-number">#{task.number}</span>
                  <TaskState task={task} />
                  {task.archivedAt !== null && <span>Archived</span>}
                </div>
              </div>
              {task.assignee && <PersonName person={task.assignee} />}
            </li>
          ))}
        </ul>
      )}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-task="${last.id}"] + li a`);
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </Button>
      )}
    </section>
  );
}

type Edit = TaskContent & { rule: RuleDraft };

function toEdit(schedule: Schedule): Edit {
  const { title, description, labels, assignee, rule } = schedule;
  return {
    title,
    description,
    labels,
    assigneeId: assignee?.id ?? null,
    rule: toDraft(rule),
  };
}

/** With the rule it makes, since a draft also has what the form remembers. */
const toSaved = (edit: Edit) => ({ ...edit, rule: toRule(edit.rule) });

function EditSchedule(props: {
  schedule: Schedule;
  draftName: string;
  autoFocus: boolean;
  onDone: () => void;
}) {
  const { schedule } = props;
  const { api, settings, announce } = useStaff();
  const now = useNow();
  const update = useMutation(api.updateSchedule);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft(props.draftName, {
    original: toEdit(schedule),
    edit: toEdit(schedule),
  });
  const { original, edit } = draft.value;
  const change = (fields: Partial<Edit>) =>
    draft.change({ original, edit: { ...edit, ...fields } });
  const id = useId();
  const changes = (to: Edit) => changedFields(toSaved(original), toSaved(to));
  const mine = changes(edit);
  const { rule = null, ...content } = mine;
  const theirs = Object.keys(changes(toEdit(schedule)));
  const effects = editEffects(
    schedule,
    {
      content: Object.keys(content).length > 0,
      rule,
    },
    now,
    settings.timeZone,
  );

  function close() {
    draft.discard();
    props.onDone();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = labelsIn(event.currentTarget, edit.labels);
    const changed = changes({ ...edit, labels });
    if (Object.keys(changed).length === 0) return close();
    const change = { scheduleId: schedule.id, ...changed };
    if (!(await submit(() => update(change)))) return;
    announce("Saved the schedule.");
    close();
  }

  return (
    <form
      className="bo-new-task bo-form"
      onSubmit={(event) => void onSubmit(event)}
    >
      <h1 className="bo-heading">Edit schedule</h1>
      {schedule.template ? (
        <>
          <p className="bo-banner">
            <span>
              The title, description, labels and files come from the template{" "}
              <Link to={`/templates/${schedule.template.id}`}>
                {schedule.template.title}
              </Link>
              . Change them there.
            </span>
          </p>
          <div className="bo-field-row">
            <AssigneeField
              id={id}
              value={edit.assigneeId}
              current={schedule.assignee}
              onChange={(assigneeId) => change({ assigneeId })}
            />
          </div>
        </>
      ) : (
        <TaskFields
          autoFocus={props.autoFocus}
          id={id}
          value={edit}
          currentAssignee={schedule.assignee}
          onChange={change}
        />
      )}
      <RuleFields
        id={`${id}-rule`}
        value={edit.rule}
        past={pastOfEdit(schedule, now)}
        whenNone={
          // One under way may be the last, but one that waits has to be moved.
          schedule.task && !hasWaitingTask(schedule, now)
            ? `No task comes after #${schedule.task.number}.`
            : undefined
        }
        onChange={(rule) => change({ rule })}
      />
      <section className="bo-effects" aria-label="What saving does">
        <h2 className="bo-field-label">What saving does</h2>
        <ul role="status">
          {effects.map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
      </section>
      {!pending && Object.keys(mine).some((name) => theirs.includes(name)) && (
        <ChangedMeanwhile what="schedule" />
      )}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={close} />
    </form>
  );
}

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { toInstant, toLocal } from "../recurrence.js";
import { LIMITS, type Task } from "../shared.js";
import { Approval } from "./ApprovalBox.js";
import { STATUS_NAMES, changeLabels } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { ChangedMeanwhile, EditButton, FormActions } from "./editing.js";
import {
  AssigneeSelect,
  Field,
  LabelsField,
  MarkdownField,
  StatusSelect,
} from "./fields.js";
import { StartingFiles } from "./FileBox.js";
import { FileTaskContext } from "./fileData.js";
import { useFileDrop, usePaste } from "./drops.js";
import { useFocusNext } from "./focus.js";
import { Markdown } from "./Markdown.js";
import { NotFound } from "./NotFound.js";
import { useEditing, useSavedValue, useSaves, useSubmit } from "./forms.js";
import { Repeats } from "./Repeats.js";
import { Link } from "./router.js";
import { SaveAsTemplate } from "./SaveAsTemplate.js";
import { StartFields, ZoneHint } from "./StartFields.js";
import { TaskFiles } from "./TaskFiles.js";
import { TemplateName, Timeline } from "./Timeline.js";
import {
  Button,
  ErrorNote,
  Loading,
  Moment,
  Notice,
  PageHeading,
  SaveNote,
  TaskState,
  TimeAgo,
} from "./ui.js";
import { useUploads } from "./uploads.js";

export function TaskPage({ number }: { number: number }) {
  const { api } = useStaff();
  const task = useQuery(api.getTask, { number });
  // While it was on screen, its schedule may take it back.
  const [last, setLast] = useState<Task | null>(null);
  if (task && task !== last) setLast(task);
  if (task === undefined) return <Loading />;
  if (task === null) {
    if (last) return <TakenBack task={last} />;
    return (
      <NotFound title={`There is no task #${number}`}>
        Check the number, or look for it on the board.
      </NotFound>
    );
  }
  return <LoadedTask task={task} />;
}

/** Only a schedule ever removes a task, and only one that nobody worked on. */
function TakenBack({ task }: { task: Task }) {
  const comment = useDraft(`comment ${task.id}`, "");
  const description = useDraft(`description ${task.id}`, {
    text: "",
    original: "",
  });
  const unsaved = [
    { label: "Your comment", text: comment.value },
    { label: "Your description", text: description.value.text },
  ].filter(({ text }) => text.trim());
  const id = useId();
  useDocumentTitle(`#${task.number} was removed`);
  return (
    <Notice title={`#${task.number} was removed`} autoFocus>
      <p>
        Its schedule took this task back. That happens when the schedule is
        paused or ended, or when the task before this one is moved out of Done.
        The next task it makes has a new number.
      </p>
      {unsaved.map(({ label, text }, index) => (
        <Field
          key={label}
          id={`${id}-${index}`}
          label={`${label}, which wasn’t saved`}
        >
          <textarea
            id={`${id}-${index}`}
            className="bo-input bo-textarea"
            readOnly
            rows={5}
            value={text}
          />
        </Field>
      ))}
      {unsaved.length > 0 && <p>Copy your text before you leave this page.</p>}
      <Link to={`/schedules/${task.scheduleId}`} className="bo-button">
        Go to its schedule
      </Link>
    </Notice>
  );
}

function LoadedTask({ task }: { task: Task }) {
  const { api, announce } = useStaff();
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  const addFile = useMutation(api.addFile);
  const uploads = useUploads(`task ${task.id}`, async (uploadId, file) => {
    await addFile({ uploadId, taskId: task.id });
    announce(`Added ${file.name} to #${task.number}.`);
  });
  const { isOver, dropProps } = useFileDrop(uploads.add);
  usePaste(container, uploads.add);
  const surroundings = useMemo(
    () => ({ task, onAsk: () => focusNext(".bo-approval h2", "h1") }),
    [task, focusNext],
  );
  const history = usePaginatedQuery(
    api.listTimeline,
    { taskId: task.id },
    { initialNumItems: LIMITS.page },
  );
  useDocumentTitle(`#${task.number} ${task.title}`);
  // The buttons to archive and to restore both go away once pressed.
  const focusTitle = () => focusNext("h1");
  return (
    <article
      ref={container}
      className="bo-task bo-drop"
      data-drop={isOver || undefined}
      {...dropProps}
    >
      <Title task={task} />
      {task.archivedAt !== null && (
        <ArchivedNote task={task} onRestore={focusTitle} />
      )}
      <div className="bo-task-body">
        <Approval
          task={task}
          entries={history.results}
          onDone={(next) => focusNext(next, "h1")}
        />
        <Details task={task} onArchive={focusTitle} />
        <FileTaskContext.Provider value={surroundings}>
          <div className="bo-task-main">
            <Description task={task} />
            <StartingFiles files={task.startingFiles}>
              These stay as they are. Add what you make from them as new files.
            </StartingFiles>
            <TaskFiles task={task} uploads={uploads} />
            <Timeline taskId={task.id} history={history} />
          </div>
        </FileTaskContext.Provider>
      </div>
      {isOver && <p className="bo-floating">Drop to add to this task</p>}
    </article>
  );
}

function Title({ task }: { task: Task }) {
  const { isEditing, setIsEditing, button } = useEditing();
  if (isEditing) {
    return <TitleForm task={task} onDone={() => setIsEditing(false)} />;
  }
  return (
    <header className="bo-task-head">
      <PageHeading>
        {task.title} <span className="bo-number">#{task.number}</span>
      </PageHeading>
      <EditButton
        ref={button}
        label="Edit title"
        onClick={() => setIsEditing(true)}
      />
    </header>
  );
}

function TitleForm({ task, onDone }: { task: Task; onDone: () => void }) {
  const { api } = useStaff();
  const update = useMutation(api.updateTask);
  const { pending, error, submit } = useSubmit();
  const [title, setTitle] = useState(task.title);
  const [original] = useState(task.title);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Saving would undo a change that someone else made in the meantime.
    if (title === original) return onDone();
    if (await submit(() => update({ taskId: task.id, title }))) onDone();
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <h1 className="bo-visually-hidden">
        {task.title} #{task.number}
      </h1>
      <input
        className="bo-input bo-title-input"
        aria-label="Title"
        value={title}
        required
        autoFocus
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onDone()}
      />
      {task.title !== original && !pending && <ChangedMeanwhile what="title" />}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

function Description({ task }: { task: Task }) {
  const draftName = `description ${task.id}`;
  const { isEditing, isResumed, setIsEditing, button } = useEditing(draftName);
  if (isEditing) {
    return (
      <DescriptionForm
        task={task}
        draftName={draftName}
        autoFocus={!isResumed}
        onDone={() => setIsEditing(false)}
      />
    );
  }
  return (
    <section className="bo-box">
      <div className="bo-box-head">
        <h2 className="bo-box-title">Description</h2>
        <EditButton
          ref={button}
          label="Edit description"
          onClick={() => setIsEditing(true)}
        />
      </div>
      <div className="bo-box-body">
        {task.description.trim() ? (
          <Markdown text={task.description} />
        ) : (
          <p className="bo-muted">No description.</p>
        )}
      </div>
    </section>
  );
}

function DescriptionForm(props: {
  task: Task;
  draftName: string;
  autoFocus: boolean;
  onDone: () => void;
}) {
  const { task } = props;
  const { api } = useStaff();
  const update = useMutation(api.updateTask);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft(props.draftName, {
    text: task.description,
    original: task.description,
  });
  const { text, original } = draft.value;
  const id = useId();

  function close() {
    draft.discard();
    props.onDone();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Saving would undo a change that someone else made in the meantime.
    if (text === original) return close();
    const change = { taskId: task.id, description: text };
    if (await submit(() => update(change))) close();
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <MarkdownField
        id={id}
        label="Description"
        rows={12}
        value={text}
        autoFocus={props.autoFocus}
        onChange={(next) => draft.change({ text: next, original })}
      />
      {task.description !== original && !pending && (
        <ChangedMeanwhile what="description" />
      )}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={close} />
    </form>
  );
}

/** Each field saves as soon as it changes. */
function Details(props: { task: Task; onArchive: () => void }) {
  const { task } = props;
  const { api, announce } = useStaff();
  const id = useId();
  const taskId = task.id;
  const move = useMutation(api.moveTask);
  const update = useMutation(api.updateTask).withOptimisticUpdate(
    (store, { addLabels: add = [], removeLabels: remove = [] }) => {
      const key = { number: task.number };
      const current = store.getQuery(api.getTask, key);
      if (!current) return;
      const labels = changeLabels(current.labels, { add, remove });
      store.setQuery(api.getTask, key, { ...current, labels });
    },
  );
  const archive = useMutation(api.archiveTask);
  const archiving = useSubmit();
  const status = useSavedValue(task.status, (value) =>
    move({ taskId, status: value }),
  );
  const assigneeId = useSavedValue(task.assignee?.id ?? null, (value) =>
    update({ taskId, assigneeId: value }),
  );
  const labels = useSaves();

  return (
    <section className="bo-details" aria-label="Details">
      <Field id={`${id}-status`} label="Status">
        <StatusSelect
          id={`${id}-status`}
          value={status.value}
          saves
          disabled={task.archivedAt !== null}
          onChange={(value) => void status.change(value)}
        />
        <SaveNote {...status} />
      </Field>
      <Field id={`${id}-assignee`} label="Assignee">
        <AssigneeSelect
          id={`${id}-assignee`}
          value={assigneeId.value}
          current={task.assignee}
          saves
          onChange={(value) => void assigneeId.change(value)}
        />
        <SaveNote {...assigneeId} />
      </Field>
      <StartTime task={task} />
      <Repeats task={task} />
      <Field id={`${id}-labels`} label="Labels" wide>
        <LabelsField
          id={`${id}-labels`}
          labels={task.labels}
          onChange={({ add, remove }) =>
            labels.save(() =>
              update({ taskId, addLabels: add, removeLabels: remove }),
            )
          }
        />
        <SaveNote {...labels} />
      </Field>
      {task.template && (
        <div className="bo-field bo-field-wide">
          <h2 className="bo-field-label">Made from the template</h2>
          <p>
            <TemplateName template={task.template} />
          </p>
        </div>
      )}
      <div className="bo-field bo-field-wide">
        <div className="bo-actions">
          <SaveAsTemplate task={task} />
          {task.status === "done" && task.archivedAt === null && (
            <Button
              className="bo-button"
              inactive={archiving.pending}
              onClick={() => {
                props.onArchive();
                void archiving.submit(async () => {
                  await archive({ taskId });
                  announce(`Archived #${task.number}.`);
                });
              }}
            >
              Archive
            </Button>
          )}
        </div>
        <ErrorNote>{archiving.error}</ErrorNote>
      </div>
    </section>
  );
}

function StartTime({ task }: { task: Task }) {
  const { isEditing, setIsEditing, button } = useEditing();
  if (isEditing) {
    return <StartForm task={task} onDone={() => setIsEditing(false)} />;
  }
  return (
    <div className="bo-field">
      <div className="bo-field-head">
        <h2 className="bo-field-label">Start time</h2>
        <EditButton
          ref={button}
          label="Edit start time"
          onClick={() => setIsEditing(true)}
        />
      </div>
      {task.status === "open" ? (
        <TaskState task={task} />
      ) : (
        <Moment at={task.startAt} />
      )}
    </div>
  );
}

function StartForm({ task, onDone }: { task: Task; onDone: () => void }) {
  const { api, settings } = useStaff();
  const { timeZone } = settings;
  const update = useMutation(api.updateTask);
  const { pending, error, submit } = useSubmit();
  const [openedAt] = useState(task.startAt);
  const original = toLocal(openedAt, timeZone);
  const [{ date, time }, setStart] = useState(original);
  const id = useId();

  async function save(startAt: number) {
    if (await submit(() => update({ taskId: task.id, startAt }))) onDone();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // It also has seconds, which saving the same minute would take away.
    if (date === original.date && time === original.time) return onDone();
    void save(toInstant(date, time, timeZone));
  }

  return (
    <form
      className="bo-form bo-field-wide"
      aria-label="Start time"
      onSubmit={onSubmit}
      onKeyDown={(event) => event.key === "Escape" && onDone()}
    >
      <div className="bo-start-fields">
        <StartFields
          id={id}
          date={date}
          time={time}
          autoFocus
          onChange={(change) => setStart({ date, time, ...change })}
        />
      </div>
      <ZoneHint />
      {task.scheduleId && (
        <p className="bo-hint">
          Only this task moves. To move the ones after it too, edit its
          schedule.
        </p>
      )}
      {task.startAt !== openedAt && !pending && (
        <ChangedMeanwhile what="start time" />
      )}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={onDone}>
        <Button
          className="bo-text-button"
          inactive={pending}
          onClick={() => void save(Date.now())}
        >
          Start now
        </Button>
      </FormActions>
    </form>
  );
}

function ArchivedNote(props: { task: Task; onRestore: () => void }) {
  const { task } = props;
  const { api, announce } = useStaff();
  const restore = useMutation(api.restoreTask);
  const { pending, error, submit } = useSubmit();
  return (
    <div className="bo-banner">
      <p>
        Archived {task.archivedAt !== null && <TimeAgo at={task.archivedAt} />},
        so it isn’t on the board.
      </p>
      <Button
        className="bo-button"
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
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

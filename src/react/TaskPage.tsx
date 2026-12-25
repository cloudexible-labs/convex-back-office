import { useMutation, useQuery } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import type { Task } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { EditButton, FormActions } from "./editing.js";
import {
  AssigneeSelect,
  Field,
  LabelsField,
  MarkdownField,
  StatusSelect,
} from "./fields.js";
import { Markdown } from "./Markdown.js";
import { NotFound } from "./NotFound.js";
import { useEditing, useSavedValue, useSubmit } from "./forms.js";
import { Timeline } from "./Timeline.js";
import { ErrorNote, Loading, PageHeading, TimeAgo } from "./ui.js";

export function TaskPage({ number }: { number: number }) {
  const { api } = useStaff();
  const task = useQuery(api.getTask, { number });
  if (task === undefined) return <Loading />;
  if (task === null) {
    return (
      <NotFound title={`There is no task #${number}`}>
        Check the number, or look for it on the board.
      </NotFound>
    );
  }
  return <LoadedTask task={task} />;
}

function LoadedTask({ task }: { task: Task }) {
  useDocumentTitle(`#${task.number} ${task.title}`);
  return (
    <article className="bo-task">
      <Title task={task} />
      {task.archivedAt !== null && <ArchivedNote task={task} />}
      <div className="bo-task-body">
        <Details task={task} />
        <div className="bo-task-main">
          <Description task={task} />
          <Timeline taskId={task.id} />
        </div>
      </div>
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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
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
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

function Description({ task }: { task: Task }) {
  const { isEditing, setIsEditing, button } = useEditing();
  if (isEditing) {
    return <DescriptionForm task={task} onDone={() => setIsEditing(false)} />;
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

function DescriptionForm({ task, onDone }: { task: Task; onDone: () => void }) {
  const { api } = useStaff();
  const update = useMutation(api.updateTask);
  const { pending, error, submit } = useSubmit();
  const [description, setDescription] = useState(task.description);
  const [original] = useState(task.description);
  const id = useId();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (await submit(() => update({ taskId: task.id, description }))) onDone();
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <MarkdownField
        id={id}
        label="Description"
        rows={12}
        value={description}
        autoFocus
        onChange={setDescription}
      />
      {task.description !== original && !pending && (
        <p className="bo-warning" role="status">
          Someone changed the description while you were editing. Saving
          replaces their version with yours.
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

/** Each field saves as soon as it changes. */
function Details({ task }: { task: Task }) {
  const { api, announce } = useStaff();
  const id = useId();
  const taskId = task.id;
  const move = useMutation(api.moveTask);
  const update = useMutation(api.updateTask);
  const archive = useMutation(api.archiveTask);
  const archiving = useSubmit();
  const status = useSavedValue(task.status, (value) =>
    move({ taskId, status: value }),
  );
  const assigneeId = useSavedValue(task.assignee?.id ?? null, (value) =>
    update({ taskId, assigneeId: value }),
  );
  const labels = useSavedValue(task.labels, (value) =>
    update({ taskId, labels: value }),
  );

  return (
    <section className="bo-details" aria-label="Details">
      <Field id={`${id}-status`} label="Status">
        <StatusSelect
          id={`${id}-status`}
          value={status.value}
          disabled={task.archivedAt !== null}
          onChange={(value) => void status.change(value)}
        />
        <ErrorNote>{status.error}</ErrorNote>
      </Field>
      <Field id={`${id}-assignee`} label="Assignee">
        <AssigneeSelect
          id={`${id}-assignee`}
          value={assigneeId.value}
          current={task.assignee}
          onChange={(value) => void assigneeId.change(value)}
        />
        <ErrorNote>{assigneeId.error}</ErrorNote>
      </Field>
      <Field id={`${id}-labels`} label="Labels">
        <LabelsField
          id={`${id}-labels`}
          labels={labels.value}
          onChange={labels.change}
        />
        <ErrorNote>{labels.error}</ErrorNote>
      </Field>
      {task.status === "done" && task.archivedAt === null && (
        <div className="bo-field">
          <button
            type="button"
            className="bo-button"
            disabled={archiving.pending}
            onClick={() =>
              void archiving.submit(async () => {
                await archive({ taskId });
                announce(`Archived #${task.number}.`);
              })
            }
          >
            Archive
          </button>
          <ErrorNote>{archiving.error}</ErrorNote>
        </div>
      )}
    </section>
  );
}

function ArchivedNote({ task }: { task: Task }) {
  const { api, announce } = useStaff();
  const restore = useMutation(api.restoreTask);
  const { pending, error, submit } = useSubmit();
  return (
    <div className="bo-banner">
      <p>
        Archived {task.archivedAt !== null && <TimeAgo at={task.archivedAt} />},
        so it isn’t on the board.
      </p>
      <button
        type="button"
        className="bo-button"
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
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

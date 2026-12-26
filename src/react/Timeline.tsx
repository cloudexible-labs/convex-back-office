import { useMutation, type UsePaginatedQueryReturnType } from "convex/react";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { BackOfficeApi } from "../client/index.js";
import {
  LIMITS,
  type Comment,
  type Person,
  type TimelineEntry,
} from "../shared.js";
import { FilePicker, UploadList } from "./AddFiles.js";
import { STATUS_NAMES } from "./columns.js";
import { useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { EditButton, FormActions } from "./editing.js";
import { MarkdownField } from "./fields.js";
import { FileBox } from "./FileBox.js";
import { pastedFiles, useFileDrop } from "./drops.js";
import { useFocusNext } from "./focus.js";
import { Markdown } from "./Markdown.js";
import { useEditing, useSubmit } from "./forms.js";
import { Link } from "./router.js";
import {
  Avatar,
  Button,
  ConfirmDialog,
  ErrorNote,
  Loading,
  Moment,
  TimeAgo,
  ViaAgent,
} from "./ui.js";
import { useUploads } from "./uploads.js";

/** Comments and changes in the order they happened, then a box to reply. */
export function Timeline(props: {
  taskId: string;
  /** Newest first. */
  history: UsePaginatedQueryReturnType<BackOfficeApi["listTimeline"]>;
}) {
  const { results, status, loadMore } = props.history;
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  // A comment shows its files, for as long as they are on this task.
  const inComments = new Set(
    results.flatMap(({ change }) =>
      change.type === "commented"
        ? (change.comment?.files.map((file) => file.id) ?? [])
        : [],
    ),
  );
  const entries = results.filter(
    ({ change }) =>
      change.type !== "file_added" ||
      change.file.id === null ||
      !inComments.has(change.file.id),
  );
  return (
    <section ref={container} className="bo-activity">
      <h2 className="bo-subheading">Activity</h2>
      {status === "LoadingFirstPage" && <Loading />}
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            focusNext("[data-entry]");
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show earlier activity"}
        </Button>
      )}
      <ol className="bo-timeline">
        {entries.reverse().map((entry) => (
          <Entry
            key={entry.id}
            entry={entry}
            onDelete={() => focusNext(`[data-entry="${entry.id}"]`)}
          />
        ))}
      </ol>
      <NewComment taskId={props.taskId} />
    </section>
  );
}

function Entry(props: { entry: TimelineEntry; onDelete: () => void }) {
  const { entry } = props;
  const { by, change } = entry;
  if (change.type === "commented" && change.comment) {
    return <CommentEntry {...props} comment={change.comment} />;
  }
  return (
    <li className="bo-event" data-entry={entry.id} tabIndex={-1}>
      <Avatar name={by.name} image={by.image} />
      <p>
        <strong>{by.name}</strong> {describe(change, by)} <When entry={entry} />
      </p>
    </li>
  );
}

function When({ entry }: { entry: TimelineEntry }) {
  return (
    <span className="bo-when">
      <TimeAgo at={entry.at} />
      {entry.via === "mcp" && <ViaAgent />}
      {entry.fromSchedule && <span className="bo-via">from its schedule</span>}
    </span>
  );
}

const APPROVAL_ENDS = {
  withdrawn: "withdrew the request to approve",
  new_version: "added a newer version, which ended the request to approve",
  moved: "moved the task, which ended the request to approve",
};

function describe(change: TimelineEntry["change"], by: Person): ReactNode {
  switch (change.type) {
    case "created":
      return change.template ? (
        <>
          created this task from the template{" "}
          <TemplateName template={change.template} />
        </>
      ) : (
        "created this task"
      );
    case "commented":
      return "wrote a comment and later deleted it";
    case "moved":
      return (
        <>
          moved this from <strong>{STATUS_NAMES[change.from]}</strong> to{" "}
          <strong>{STATUS_NAMES[change.to]}</strong>
        </>
      );
    case "renamed":
      return (
        <>
          changed the title from <q>{change.from}</q> to <q>{change.to}</q>
        </>
      );
    case "described":
      return "edited the description";
    case "starting_files_changed":
      return "changed the files to start from";
    case "labeled": {
      const added = change.added.length > 0 && (
        <>added {labelList(change.added)}</>
      );
      const removed = change.removed.length > 0 && (
        <>removed {labelList(change.removed)}</>
      );
      return (
        <>
          {added}
          {added && removed && " and "}
          {removed}
        </>
      );
    }
    case "assigned": {
      const { from, to } = change;
      if (!to) {
        return from?.id === by.id ? (
          "unassigned themselves"
        ) : (
          <>
            unassigned <strong>{from?.name}</strong>
          </>
        );
      }
      return to.id === by.id ? (
        "took this task"
      ) : (
        <>
          assigned this to <strong>{to.name}</strong>
        </>
      );
    }
    case "rescheduled":
      return (
        <>
          moved the start from <Moment at={change.from} /> to{" "}
          <Moment at={change.to} />
        </>
      );
    case "repeated":
      return "made this repeat";
    case "archived":
      return "archived this";
    case "restored":
      return "put this back on the board";
    case "file_added":
      return (
        <>
          added the file <FileName file={change.file} />
        </>
      );
    case "file_removed":
      return (
        <>
          took the file <FileName file={change.file} /> off this task
        </>
      );
    case "file_deleted":
      return (
        <>
          deleted the file <FileName file={change.file} />
        </>
      );
    case "file_renamed":
      return (
        <>
          renamed the file <q>{change.from}</q> to{" "}
          <FileName file={change.file} />
        </>
      );
    case "version_added":
      return (
        <>
          added version {change.version} of <FileName file={change.file} />
        </>
      );
    case "approval_requested":
      return (
        <>
          asked for approval of version {change.version} of{" "}
          <FileName file={change.file} />
          {change.nextStep !== null && (
            <>
              . Next step: <q>{change.nextStep}</q>
            </>
          )}
        </>
      );
    case "approval_ended":
      return (
        <>
          {APPROVAL_ENDS[change.reason]} version {change.version} of{" "}
          <FileName file={change.file} />
        </>
      );
    case "approved":
      return (
        <>
          approved version {change.version} of <FileName file={change.file} />
        </>
      );
  }
}

/** As it was called then. It links to the file while there is one. */
function FileName({ file }: { file: { id: string | null; name: string } }) {
  if (file.id === null) return <q>{file.name}</q>;
  return <Link to={`/library/${file.id}`}>{file.name}</Link>;
}

/** The same for a template. */
export function TemplateName(props: {
  template: { id: string | null; title: string };
}) {
  const { id, title } = props.template;
  if (id === null) return <q>{title}</q>;
  return <Link to={`/templates/${id}`}>{title}</Link>;
}

function labelList(labels: string[]) {
  return (
    <>
      {labels.map((label) => (
        <span key={label} className="bo-label">
          {label}
        </span>
      ))}{" "}
      {labels.length === 1 ? "label" : "labels"}
    </>
  );
}

function CommentEntry(props: {
  entry: TimelineEntry;
  comment: Comment;
  onDelete: () => void;
}) {
  const { entry, comment } = props;
  const { api, announce } = useStaff();
  const remove = useMutation(api.deleteComment);
  const removing = useSubmit();
  const [isDeleting, setIsDeleting] = useState(false);
  const draftName = `edit ${comment.id}`;
  const { isEditing, isResumed, setIsEditing, button } = useEditing(draftName);
  return (
    <li className="bo-box" data-entry={entry.id} tabIndex={-1}>
      <div className="bo-box-head">
        <Avatar name={entry.by.name} image={entry.by.image} />
        <p>
          <strong>{entry.by.name}</strong> <When entry={entry} />
          {comment.editedAt !== null && (
            <span className="bo-muted">
              {" · edited "}
              <TimeAgo at={comment.editedAt} />
            </span>
          )}
        </p>
        {comment.mine && !isEditing && (
          <div className="bo-box-actions">
            <EditButton
              ref={button}
              label="Edit comment"
              onClick={() => setIsEditing(true)}
            />
            <button
              type="button"
              className="bo-text-button"
              aria-label="Delete comment"
              onClick={() => setIsDeleting(true)}
            >
              Delete
            </button>
          </div>
        )}
      </div>
      <div className="bo-box-body">
        {isEditing ? (
          <EditComment
            comment={comment}
            draftName={draftName}
            autoFocus={!isResumed}
            onDone={() => setIsEditing(false)}
          />
        ) : (
          comment.body.trim() && <Markdown text={comment.body} />
        )}
        {comment.files.length > 0 && (
          <ul className="bo-file-list" aria-label="Files in this comment">
            {comment.files.map((file) => (
              <FileBox
                key={file.id}
                file={file}
                startsOpen={file.version.type === "image"}
              />
            ))}
          </ul>
        )}
      </div>
      {isDeleting && (
        <ConfirmDialog
          title="Delete this comment?"
          action="Delete"
          pending={removing.pending}
          error={removing.error}
          onConfirm={() => {
            props.onDelete();
            void removing.submit(async () => {
              await remove({ commentId: comment.id });
              announce("Comment deleted.");
            });
          }}
          onClose={() => setIsDeleting(false)}
        >
          The text can’t be brought back.
          {comment.files.length > 0 && " Its files stay on the task."}
        </ConfirmDialog>
      )}
    </li>
  );
}

function EditComment(props: {
  comment: Comment;
  draftName: string;
  autoFocus: boolean;
  onDone: () => void;
}) {
  const { comment } = props;
  const { api } = useStaff();
  const edit = useMutation(api.editComment);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft(props.draftName, comment.body);
  const body = draft.value;
  const id = useId();

  function close() {
    draft.discard();
    props.onDone();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (await submit(() => edit({ commentId: comment.id, body }))) close();
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <MarkdownField
        id={id}
        label="Edit comment"
        value={body}
        autoFocus={props.autoFocus}
        onChange={draft.change}
      />
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={close} />
    </form>
  );
}

function NewComment({ taskId }: { taskId: string }) {
  const { api, announce } = useStaff();
  const add = useMutation(api.addComment);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft(`comment ${taskId}`, "");
  const body = draft.value;
  const uploads = useUploads(`comment ${taskId}`);
  const { isOver, dropProps } = useFileDrop(uploads.add);
  const ready = uploads.list.flatMap(({ uploadId }) => uploadId ?? []);
  const isWaiting = ready.length < uploads.list.length;
  const isEmpty = !body.trim() && uploads.list.length === 0;
  const id = useId();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Also reached with Ctrl and Enter.
    if (isEmpty || isWaiting) return;
    if (await submit(() => add({ taskId, body, uploadIds: ready }))) {
      draft.discard(body);
      for (const upload of uploads.list) uploads.remove(upload);
      announce("Comment added.");
    }
  }

  return (
    <form
      className="bo-form bo-drop"
      data-drop={isOver || undefined}
      onSubmit={(event) => void onSubmit(event)}
      onPaste={(event) => {
        const files = pastedFiles(event.clipboardData);
        if (files.length === 0) return;
        event.preventDefault();
        uploads.add(files);
      }}
      {...dropProps}
    >
      <MarkdownField
        id={id}
        label="Add a comment"
        value={body}
        onChange={draft.change}
      />
      <UploadList uploads={uploads} />
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <Button
          type="submit"
          className="bo-button bo-button-primary"
          inactive={pending || isEmpty || isWaiting}
        >
          {pending ? "Adding…" : "Comment"}
        </Button>
        <FilePicker multiple onPick={uploads.add}>
          Attach files
        </FilePicker>
        {isOver && <p className="bo-hint">Drop to add to your comment</p>}
      </div>
    </form>
  );
}

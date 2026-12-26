import { useMutation, useQuery } from "convex/react";
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { LIMITS, type LibraryFile } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { ChangedMeanwhile, EditButton, FormActions } from "./editing.js";
import { Field } from "./fields.js";
import { FileTaskContext, useVersions } from "./fileData.js";
import { ApprovalMark, FileVersions } from "./FileBox.js";
import { TYPE_NAMES, formatSize } from "./fileWords.js";
import { useFocusNext } from "./focus.js";
import { useEditing, useSubmit } from "./forms.js";
import { NotFound } from "./NotFound.js";
import { Link } from "./router.js";
import { changeSearch, navigate, useRouter } from "./routes.js";
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorNote,
  Loading,
  PageHeading,
  StatusName,
  TimeAgo,
  ViaAgent,
} from "./ui.js";

export function FilePage({ id }: { id: string }) {
  const { api } = useStaff();
  const file = useQuery(api.getFile, { fileId: id });
  if (file === undefined) return <Loading />;
  if (file === null) {
    return (
      <NotFound title="There is no such file">
        It may have been deleted. The library has all the others.
      </NotFound>
    );
  }
  return <LoadedFile file={file} />;
}

function LoadedFile({ file }: { file: LibraryFile }) {
  const { api, me } = useStaff();
  const { href, search } = useRouter();
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  // To know whether anything can be asked about it now.
  const task = useQuery(
    api.getTask,
    file.task ? { number: file.task.number } : "skip",
  );
  const surroundings = useMemo(
    () => ({ task: task ?? null, onAsk: () => focusNext("h1") }),
    [task, focusNext],
  );
  const chosen = Number(new URLSearchParams(search).get("version")) || null;
  const versionPath = useCallback(
    (number: number | null) =>
      `/library/${file.id}${changeSearch("", { version: number === null ? null : String(number) })}`,
    [file.id],
  );
  useDocumentTitle(file.name);
  const { approval } = file.version;
  const isWaiting = approval !== null && approval.approvedAt === null;

  return (
    <article ref={container} className="bo-page bo-page-wide">
      <FileName file={file} canEdit={!isWaiting} />
      <div className="bo-file-place">
        <ApprovalMark file={file} />
        <TaskOfFile
          file={file}
          canMove={!isWaiting}
          onTakeOff={() => focusNext(".bo-file-place button")}
        />
      </div>
      {isWaiting && file.task && (
        <div className="bo-banner">
          <p>
            It can be approved on{" "}
            <Link to={`/tasks/${file.task.number}`}>#{file.task.number}</Link>.
            Until then it keeps its name, stays on that task and can’t be
            deleted.
          </p>
        </div>
      )}
      <FileTaskContext.Provider value={surroundings}>
        <div className="bo-box">
          <div className="bo-box-body">
            <FileVersions
              file={file}
              chosen={chosen}
              onChoose={(number) =>
                navigate(href(versionPath(number)), { replace: true })
              }
            />
          </div>
        </div>
      </FileTaskContext.Provider>
      <VersionList file={file} chosen={chosen} pathOf={versionPath} />
      {file.canDelete && <DeleteFile file={file} />}
      {file.approvedVersion !== null ? (
        <p className="bo-hint">
          Someone approved a version of this file, so it can’t be deleted.
        </p>
      ) : (
        !file.canDelete &&
        !isWaiting &&
        (me.role === "owner" || me.id === file.createdBy.id) && (
          <p className="bo-hint">
            Tasks or schedules start from this file, so it can’t be deleted.
          </p>
        )
      )}
    </article>
  );
}

function FileName({ file, canEdit }: { file: LibraryFile; canEdit: boolean }) {
  const { isEditing, setIsEditing, button } = useEditing();
  if (isEditing) {
    return <NameForm file={file} onDone={() => setIsEditing(false)} />;
  }
  return (
    <header className="bo-task-head">
      <PageHeading>{file.name}</PageHeading>
      {canEdit && (
        <EditButton
          ref={button}
          label="Edit name"
          onClick={() => setIsEditing(true)}
        />
      )}
    </header>
  );
}

function NameForm(props: { file: LibraryFile; onDone: () => void }) {
  const { file, onDone } = props;
  const { api } = useStaff();
  const rename = useMutation(api.renameFile);
  const { pending, error, submit } = useSubmit();
  const [name, setName] = useState(file.name);
  const [original] = useState(file.name);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Saving would undo a change that someone else made in the meantime.
    if (name === original) return onDone();
    if (await submit(() => rename({ fileId: file.id, name }))) onDone();
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <h1 className="bo-visually-hidden">{file.name}</h1>
      <input
        className="bo-input bo-title-input"
        aria-label="Name"
        value={name}
        required
        maxLength={LIMITS.fileName}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onDone()}
      />
      {file.name !== original && !pending && <ChangedMeanwhile what="name" />}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={onDone} />
    </form>
  );
}

/** Which task or template it is on, and a way to change that. */
function TaskOfFile(props: {
  file: LibraryFile;
  canMove: boolean;
  /** Called right before that button goes away. */
  onTakeOff: () => void;
}) {
  const { file, canMove } = props;
  const { api, announce } = useStaff();
  const move = useMutation(api.moveFile);
  const { pending, error, submit } = useSubmit();
  const [isChoosing, setIsChoosing] = useState(false);
  return (
    <>
      <p>
        {TYPE_NAMES[file.version.type]}
        {file.task ? (
          <>
            {" on "}
            <Link to={`/tasks/${file.task.number}`}>
              #{file.task.number} {file.task.title}
            </Link>
          </>
        ) : file.template ? (
          <>
            {" to start from, in the template "}
            <Link to={`/templates/${file.template.id}`}>
              {file.template.title}
            </Link>
          </>
        ) : (
          ", on no task"
        )}
      </p>
      {canMove && (
        <span>
          <button
            type="button"
            className="bo-text-button"
            onClick={() => setIsChoosing(true)}
          >
            {file.task ? "Move to another task" : "Put it on a task"}
          </button>
          {(file.task || file.template) && (
            <Button
              className="bo-text-button"
              inactive={pending}
              onClick={() => {
                props.onTakeOff();
                void submit(async () => {
                  await move({ fileId: file.id, taskId: null });
                  announce(
                    `Took ${file.name} off its ${file.task ? "task" : "template"}.`,
                  );
                });
              }}
            >
              Take it off
            </Button>
          )}
        </span>
      )}
      <ErrorNote>{error}</ErrorNote>
      {isChoosing && (
        <TaskDialog file={file} onClose={() => setIsChoosing(false)} />
      )}
    </>
  );
}

function TaskDialog(props: { file: LibraryFile; onClose: () => void }) {
  const { file, onClose } = props;
  const { api, announce } = useStaff();
  const move = useMutation(api.moveFile);
  const { pending, error, submit } = useSubmit();
  const [text, setText] = useState("");
  const found = useQuery(
    api.searchTasks,
    text.trim() ? { text } : "skip",
  )?.filter((task) => task.id !== file.task?.id);
  const id = useId();
  return (
    <Dialog title="Put it on a task" onClose={onClose}>
      <p className="bo-muted">{file.name}</p>
      <Field id={id} label="Find a task by its title or number">
        <input
          id={id}
          type="search"
          className="bo-input"
          value={text}
          autoComplete="off"
          autoFocus
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <div role="status">
        {found?.length === 0 && <p className="bo-hint">No tasks match.</p>}
      </div>
      {found && found.length > 0 && (
        <ul className="bo-rows bo-choices">
          {found.map((task) => (
            <li key={task.id}>
              <Button
                className="bo-choice"
                inactive={pending}
                onClick={() =>
                  void submit(async () => {
                    await move({ fileId: file.id, taskId: task.id });
                    announce(`Put ${file.name} on #${task.number}.`);
                    onClose();
                  })
                }
              >
                <span>
                  <span className="bo-number">#{task.number}</span> {task.title}
                </span>
                <span className="bo-hint">
                  <StatusName status={task.status} />
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <button type="button" className="bo-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

function VersionList(props: {
  file: LibraryFile;
  chosen: number | null;
  pathOf: (number: number | null) => string;
}) {
  const { file } = props;
  const { versions } = useVersions(file);
  const latest = file.version.number;
  const shown = props.chosen ?? latest;
  return (
    <section className="bo-section">
      <h2 className="bo-subheading">Versions</h2>
      <ul className="bo-rows">
        {versions.map((version) => (
          <li key={version.id} className="bo-row bo-file-row">
            <div className="bo-row-main">
              <Link
                to={props.pathOf(
                  version.number === latest ? null : version.number,
                )}
                className="bo-row-title"
                aria-current={version.number === shown || undefined}
              >
                Version {version.number}
                {version.number === latest && ", latest"}
              </Link>
              <p className="bo-row-meta">
                <span>{version.fileName}</span>
                <span>{formatSize(version.size)}</span>
                <span>
                  {version.createdBy.name}, <TimeAgo at={version.createdAt} />
                  {version.via === "mcp" && <ViaAgent />}
                </span>
              </p>
            </div>
            <div className="bo-file-row-mark">
              {version.approval ? (
                <ApprovalMark file={file} version={version} />
              ) : (
                <span className="bo-muted">Not approved</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DeleteFile({ file }: { file: LibraryFile }) {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const remove = useMutation(api.deleteFile);
  const { pending, error, submit } = useSubmit();
  const [isDeleting, setIsDeleting] = useState(false);
  return (
    <>
      <button
        type="button"
        className="bo-button bo-button-danger"
        onClick={() => setIsDeleting(true)}
      >
        Delete file
      </button>
      {isDeleting && (
        <ConfirmDialog
          title="Delete this file?"
          action="Delete"
          pending={pending}
          error={error}
          onConfirm={() =>
            void submit(async () => {
              await remove({ fileId: file.id });
              announce(`Deleted ${file.name}.`);
              navigate(href("/library"), { replace: true });
            })
          }
          onClose={() => setIsDeleting(false)}
        >
          {file.name} goes for good, with all its versions.
        </ConfirmDialog>
      )}
    </>
  );
}

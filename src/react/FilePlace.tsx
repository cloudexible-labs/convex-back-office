import { useMutation, useQuery } from "convex/react";
import { useId, useState, type ReactNode } from "react";
import type { LibraryFile } from "../shared.js";
import { TemplateChoices } from "./ChooseTemplate.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { TYPE_NAMES } from "./fileWords.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { takeOffEffects } from "./templateWords.js";
import { Button, ConfirmDialog, Dialog, ErrorNote, StatusName } from "./ui.js";

/** Which task or template a file is on, and ways to change that. */
export function FilePlace(props: {
  file: LibraryFile;
  canMove: boolean;
  /** Called right before the button to take it off goes away. */
  onTakeOff: () => void;
}) {
  const { file, canMove, onTakeOff } = props;
  const { api } = useStaff();
  const [choosing, setChoosing] = useState<"task" | "template" | null>(null);
  // For how many schedules lose the file along with the template.
  const template = useQuery(
    api.getTemplate,
    file.template ? { templateId: file.template.id } : "skip",
  );
  const followers = template?.schedules.length;
  const close = () => setChoosing(null);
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
        <>
          <button
            type="button"
            className="bo-text-button"
            onClick={() => setChoosing("task")}
          >
            {file.task ? "Move to another task" : "Put it on a task"}
          </button>
          <button
            type="button"
            className="bo-text-button"
            onClick={() => setChoosing("template")}
          >
            {file.template
              ? "Move to another template"
              : "Put it on a template"}
          </button>
          {file.task && <TakeOffTask file={file} onTakeOff={onTakeOff} />}
          {file.template && (
            <TakeOffTemplate
              file={file}
              followers={followers}
              onTakeOff={onTakeOff}
            />
          )}
        </>
      )}
      {choosing === "task" && (
        <TaskDialog file={file} followers={followers} onClose={close} />
      )}
      {choosing === "template" && (
        <TemplateDialog file={file} followers={followers} onClose={close} />
      )}
    </>
  );
}

function useMove() {
  const { api, announce } = useStaff();
  const move = useMutation(api.moveFile);
  const { pending, error, submit } = useSubmit();
  return {
    pending,
    error,
    /** Says it once that is done. */
    move: (to: Parameters<typeof move>[0], said: string, onDone?: () => void) =>
      void submit(async () => {
        await move(to);
        announce(said);
        onDone?.();
      }),
  };
}

function TakeOffTask(props: { file: LibraryFile; onTakeOff: () => void }) {
  const { file, onTakeOff } = props;
  const { pending, error, move } = useMove();
  return (
    <>
      <Button
        className="bo-text-button"
        inactive={pending}
        onClick={() => {
          onTakeOff();
          move(
            { fileId: file.id, taskId: null },
            `Took ${file.name} off its task.`,
          );
        }}
      >
        Take it off
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

/** Asks first when schedules would lose the file too. */
export function TakeOffTemplate(props: {
  file: LibraryFile;
  /** How many schedules follow the template. Absent while that loads. */
  followers: number | undefined;
  /** Called right before this goes away. */
  onTakeOff: () => void;
}) {
  const { file, followers } = props;
  const { pending, error, move } = useMove();
  const [isAsking, setIsAsking] = useState(false);

  function takeOff() {
    props.onTakeOff();
    move(
      { fileId: file.id, taskId: null },
      `Took ${file.name} off the template. It is still in the library.`,
      () => setIsAsking(false),
    );
  }

  return (
    <>
      <Button
        className="bo-text-button"
        aria-label={`Take it off: ${file.name}`}
        inactive={pending}
        onClick={() => (followers === 0 ? takeOff() : setIsAsking(true))}
      >
        Take it off
      </Button>
      {isAsking ? (
        <ConfirmDialog
          title="Take it off the template?"
          action="Take it off"
          pending={pending}
          error={error}
          onConfirm={takeOff}
          onClose={() => setIsAsking(false)}
        >
          {file.name} stays in the library. {takeOffEffects(followers)}
        </ConfirmDialog>
      ) : (
        <ErrorNote>{error}</ErrorNote>
      )}
    </>
  );
}

type DialogProps = {
  file: LibraryFile;
  followers: number | undefined;
  onClose: () => void;
};

function TaskDialog({ file, followers, onClose }: DialogProps) {
  const { api } = useStaff();
  const { pending, error, move } = useMove();
  const [text, setText] = useState("");
  const found = useQuery(
    api.searchTasks,
    text.trim() ? { text } : "skip",
  )?.filter((task) => task.id !== file.task?.id);
  const id = useId();
  return (
    <PlaceDialog
      title="Put it on a task"
      file={file}
      followers={followers}
      error={error}
      onClose={onClose}
    >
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
                  move(
                    { fileId: file.id, taskId: task.id },
                    `Put ${file.name} on #${task.number}.`,
                    onClose,
                  )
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
    </PlaceDialog>
  );
}

function TemplateDialog({ file, followers, onClose }: DialogProps) {
  const { pending, error, move } = useMove();
  return (
    <PlaceDialog
      title="Put it on a template"
      file={file}
      followers={followers}
      error={error}
      onClose={onClose}
    >
      <p className="bo-hint">
        New tasks from that template start from it, and so do the next tasks of
        schedules that follow it, unless someone has touched those.
      </p>
      <TemplateChoices
        exceptId={file.template?.id}
        inactive={pending}
        onChoose={(template) =>
          move(
            { fileId: file.id, templateId: template.id },
            `Put ${file.name} on the template ${template.title}.`,
            onClose,
          )
        }
      />
    </PlaceDialog>
  );
}

/** Says what the file leaves, as it is in one place at a time. */
function PlaceDialog(
  props: DialogProps & {
    title: string;
    error: string | null;
    children: ReactNode;
  },
) {
  const { file, followers, onClose } = props;
  return (
    <Dialog title={props.title} onClose={onClose}>
      <p className="bo-muted">{file.name}</p>
      {file.task && <p>It leaves #{file.task.number}.</p>}
      {file.template && (
        <p className="bo-warning">
          It leaves the template {file.template.title}.{" "}
          {takeOffEffects(followers)}
        </p>
      )}
      {props.children}
      <ErrorNote>{props.error}</ErrorNote>
      <div className="bo-actions">
        <button type="button" className="bo-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

import { useMutation } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import type { BoardColumn, Status, TaskCard } from "../shared.js";
import type { Move } from "./columns.js";
import { useStaff } from "./context.js";
import { Field, StatusSelect } from "./fields.js";
import { useSubmit } from "./forms.js";
import { Dialog, ErrorNote } from "./ui.js";

/** Everything dragging does, for keyboards, screen readers and touch. */
export function MoveDialog(props: {
  task: TaskCard;
  board: BoardColumn[];
  onMove: (move: Move) => Promise<void>;
  onClose: () => void;
}) {
  const { task, board } = props;
  const { api, announce } = useStaff();
  const archive = useMutation(api.archiveTask);
  const { pending, error, submit } = useSubmit();
  const id = useId();
  const tasksIn = (status: Status) =>
    board.find((column) => column.status === status)?.tasks ?? [];
  const [status, setStatus] = useState(task.status);
  const [afterTaskId, setAfterTaskId] = useState<string | null>(() => {
    const column = tasksIn(task.status);
    const index = column.findIndex((other) => other.id === task.id);
    return column[index - 1]?.id ?? null;
  });
  const others = tasksIn(status).filter((other) => other.id !== task.id);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The task it goes below may have left the column since.
    const after = others.some((other) => other.id === afterTaskId);
    void submit(() =>
      props.onMove({
        taskId: task.id,
        status,
        afterTaskId: after ? afterTaskId : null,
      }),
    );
  }

  return (
    <Dialog title={`Move #${task.number}`} onClose={props.onClose}>
      <p className="bo-muted">{task.title}</p>
      <form className="bo-form" onSubmit={onSubmit}>
        <Field id={`${id}-status`} label="Column">
          <StatusSelect
            id={`${id}-status`}
            value={status}
            onChange={(next) => {
              setStatus(next);
              setAfterTaskId(null);
            }}
          />
        </Field>
        <Field id={`${id}-place`} label="Place">
          <select
            id={`${id}-place`}
            className="bo-input"
            value={afterTaskId ?? ""}
            onChange={(event) => setAfterTaskId(event.target.value || null)}
          >
            <option value="">At the top</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                Below #{other.number} {other.title}
              </option>
            ))}
          </select>
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <div className="bo-actions">
          <button
            type="submit"
            className="bo-button bo-button-primary"
            disabled={pending}
          >
            Move
          </button>
          <button type="button" className="bo-button" onClick={props.onClose}>
            Cancel
          </button>
          {task.status === "done" && (
            <button
              type="button"
              className="bo-button bo-push-right"
              disabled={pending}
              onClick={() =>
                void submit(async () => {
                  await archive({ taskId: task.id });
                  props.onClose();
                  announce(`Archived #${task.number}.`);
                })
              }
            >
              Archive
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

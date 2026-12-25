import { useId, useState, type FormEvent } from "react";
import type { TaskCard } from "../shared.js";
import type { WholeColumn } from "./Board.js";
import type { Move } from "./columns.js";
import { Field, StatusSelect } from "./fields.js";
import { useSubmit } from "./forms.js";
import { Button, Dialog, ErrorNote } from "./ui.js";

const TOP = "top";
const HERE = "here";

/** Everything dragging does, for keyboards, screen readers and touch. */
export function MoveDialog(props: {
  task: TaskCard;
  columns: WholeColumn[];
  onMove: (move: Move) => Promise<void>;
  onArchive: () => Promise<void>;
  onClose: () => void;
}) {
  const { task, columns } = props;
  const { pending, error, submit } = useSubmit();
  const id = useId();
  const [status, setStatus] = useState(task.status);
  // TOP, HERE or the id of the task it goes below.
  const [chosen, setChosen] = useState<string | null>(null);
  const column = columns.find((other) => other.status === status);
  const others = (column?.tasks ?? []).filter((other) => other.id !== task.id);
  const isSameColumn = status === task.status;
  // The chosen task may have left the column since.
  const isThere =
    chosen === TOP ||
    (chosen === HERE && isSameColumn) ||
    others.some((other) => other.id === chosen);
  const place = chosen && isThere ? chosen : isSameColumn ? HERE : TOP;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (place === HERE) return props.onClose();
    const afterTaskId = place === TOP ? null : place;
    void submit(() => props.onMove({ taskId: task.id, status, afterTaskId }));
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
              setChosen(null);
            }}
          />
        </Field>
        {status === "open" ? (
          <p className="bo-hint">Open is in order of start time.</p>
        ) : (
          <Field id={`${id}-place`} label="Place">
            <select
              id={`${id}-place`}
              className="bo-input"
              value={place}
              onChange={(event) => setChosen(event.target.value)}
            >
              {isSameColumn && <option value={HERE}>Where it is now</option>}
              <option value={TOP}>At the top</option>
              {others.map((other) => (
                <option key={other.id} value={other.id}>
                  Below #{other.number} {other.title}
                </option>
              ))}
            </select>
            {column?.hasMore && (
              <p className="bo-hint">
                For a place further down, choose Show more under the column
                first.
              </p>
            )}
          </Field>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="bo-actions">
          <Button
            type="submit"
            className="bo-button bo-button-primary"
            inactive={pending}
          >
            Move
          </Button>
          <button type="button" className="bo-button" onClick={props.onClose}>
            Cancel
          </button>
          {task.status === "done" && (
            <Button
              className="bo-button bo-push-right"
              inactive={pending}
              onClick={() => void submit(props.onArchive)}
            >
              Archive
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

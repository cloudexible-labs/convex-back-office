import { useQuery } from "convex/react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { STATUSES, type Person, type Status } from "../shared.js";
import { STATUS_NAMES, labelsOn, sameLabel } from "./columns.js";
import { useStaff } from "./context.js";
import { Markdown } from "./Markdown.js";

export function StatusSelect(props: {
  id: string;
  value: Status;
  disabled?: boolean;
  onChange: (status: Status) => void;
}) {
  return (
    <select
      id={props.id}
      className="bo-input"
      value={props.value}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.target.value as Status)}
    >
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_NAMES[status]}
        </option>
      ))}
    </select>
  );
}

export function AssigneeSelect(props: {
  id: string;
  /** A staff id, or null for nobody. */
  value: string | null;
  /** Who it is now, who may no longer be on the staff list. */
  current?: Person | null;
  onChange: (assigneeId: string | null) => void;
}) {
  const { api, me } = useStaff();
  const staff = useQuery(api.listStaff, {});
  const people = (staff ?? [me])
    .filter((member) => member.status === "active")
    .map((member) => ({ id: member.id, name: member.name || member.email }));
  const { current } = props;
  if (current && !people.some((person) => person.id === current.id)) {
    const name = current.removed ? `${current.name} (removed)` : current.name;
    people.push({ id: current.id, name });
  }
  return (
    <select
      id={props.id}
      className="bo-input"
      value={props.value ?? ""}
      onChange={(event) => props.onChange(event.target.value || null)}
    >
      <option value="">Nobody</option>
      {people.map((person) => (
        <option key={person.id} value={person.id}>
          {person.id === me.id ? `${person.name} (you)` : person.name}
        </option>
      ))}
    </select>
  );
}

export function LabelsField(props: {
  id: string;
  labels: string[];
  /** For a form to find a label that was typed but not added yet. */
  name?: string;
  /** Resolves to false when it didn't work, which keeps what was typed. */
  onChange: (labels: string[]) => Promise<boolean>;
}) {
  const { api } = useStaff();
  const { id, labels, onChange } = props;
  const [text, setText] = useState("");
  const [used, setUsed] = useState(false);
  // The suggestions are the labels on the board, loaded once they're needed.
  const board = useQuery(api.getBoard, used ? {} : "skip");
  const known = board ? labelsOn(board) : [];
  const listId = useId();

  async function add() {
    const typed = text.trim();
    if (!typed) return;
    const label = known.find((other) => sameLabel(other, typed)) ?? typed;
    const isNew = !labels.some((other) => sameLabel(other, label));
    setText("");
    if (isNew && !(await onChange([...labels, label]))) setText(typed);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      void add();
    }
  }

  return (
    <div className="bo-labels-field">
      {labels.length > 0 && (
        <ul className="bo-labels" aria-label="Chosen labels">
          {labels.map((label) => (
            <li key={label} className="bo-label">
              {label}
              <button
                type="button"
                className="bo-label-remove"
                aria-label={`Remove label ${label}`}
                onClick={() =>
                  void onChange(labels.filter((other) => other !== label))
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        name={props.name}
        className="bo-input"
        value={text}
        enterKeyHint="done"
        list={listId}
        autoComplete="off"
        placeholder="Type a label, then Enter"
        onChange={(event) => setText(event.target.value)}
        onFocus={() => setUsed(true)}
        onKeyDown={onKeyDown}
      />
      <datalist id={listId}>
        {known
          .filter((label) => !labels.some((other) => sameLabel(other, label)))
          .map((label) => (
            <option key={label} value={label} />
          ))}
      </datalist>
    </div>
  );
}

export function Field(props: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="bo-field">
      <label className="bo-field-label" htmlFor={props.id}>
        {props.label}
      </label>
      {props.children}
    </div>
  );
}

/** A Markdown text box with a preview. Ctrl or Cmd with Enter submits it. */
export function MarkdownField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  autoFocus?: boolean;
}) {
  const [previewing, setPreviewing] = useState(false);
  return (
    <div className="bo-field">
      <div className="bo-field-head">
        <label className="bo-field-label" htmlFor={props.id}>
          {props.label}
        </label>
        <button
          type="button"
          className="bo-text-button"
          aria-pressed={previewing}
          onClick={() => setPreviewing(!previewing)}
        >
          Preview
        </button>
      </div>
      {/* Hidden rather than removed, which keeps its undo history. */}
      <textarea
        id={props.id}
        className="bo-input bo-textarea"
        hidden={previewing}
        rows={props.rows ?? 5}
        value={props.value}
        autoFocus={props.autoFocus}
        placeholder="You can use Markdown"
        onChange={(event) => props.onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {previewing && (
        <div className="bo-preview">
          {props.value.trim() ? (
            <Markdown text={props.value} />
          ) : (
            <p className="bo-muted">Nothing to preview yet.</p>
          )}
        </div>
      )}
    </div>
  );
}

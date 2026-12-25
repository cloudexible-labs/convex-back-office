import { useQuery } from "convex/react";
import {
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { STATUSES, type Person, type Status } from "../shared.js";
import {
  STATUS_NAMES,
  labelsOn,
  sameLabel,
  splitLabels,
  type LabelChange,
} from "./columns.js";
import { useStaff } from "./context.js";
import { Markdown } from "./Markdown.js";

/**
 * With `saves`, every change is saved right away. The arrow keys and typing go
 * through other options on the way to the one that's meant, so what they choose
 * waits for Enter, or for leaving the field.
 */
export function Select(props: {
  id?: string;
  label?: string;
  value: string;
  saves?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const { value, saves = false, onChange } = props;
  const [waiting, setWaiting] = useState<string | null>(null);
  const isStepping = useRef(false);
  const hintId = useId();
  const isWaiting = waiting !== null && waiting !== value;

  function settle() {
    setWaiting(null);
    if (isWaiting) onChange(waiting);
  }

  function onKeyDown(event: KeyboardEvent) {
    // Enter, Space and Alt with an arrow open the list. Choosing from that is one
    // clear step, like with a mouse.
    isStepping.current =
      !event.altKey && !["Enter", " ", "Escape", "Tab"].includes(event.key);
    if (!isWaiting) return;
    if (event.key === "Enter") {
      event.preventDefault();
      settle();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setWaiting(null);
    }
  }

  return (
    <>
      <select
        id={props.id}
        className="bo-input"
        aria-label={props.label}
        aria-describedby={isWaiting ? hintId : undefined}
        value={waiting ?? value}
        disabled={props.disabled}
        onChange={(event) => {
          if (saves && isStepping.current) setWaiting(event.target.value);
          else {
            setWaiting(null);
            onChange(event.target.value);
          }
        }}
        onKeyDown={onKeyDown}
        onKeyUp={() => (isStepping.current = false)}
        onPointerDown={() => (isStepping.current = false)}
        onBlur={settle}
      >
        {props.children}
      </select>
      {isWaiting && (
        <p id={hintId} className="bo-hint" role="status">
          Press Enter to save
        </p>
      )}
    </>
  );
}

export function StatusSelect(props: {
  id: string;
  value: Status;
  saves?: boolean;
  disabled?: boolean;
  onChange: (status: Status) => void;
}) {
  return (
    <Select {...props} onChange={(value) => props.onChange(value as Status)}>
      {STATUSES.map((status) => (
        <option key={status} value={status}>
          {STATUS_NAMES[status]}
        </option>
      ))}
    </Select>
  );
}

export function AssigneeSelect(props: {
  id: string;
  /** A staff id, or null for nobody. */
  value: string | null;
  /** Who it is now, who may no longer be on the staff list. */
  current?: Person | null;
  saves?: boolean;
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
    <Select
      id={props.id}
      value={props.value ?? ""}
      saves={props.saves}
      onChange={(value) => props.onChange(value || null)}
    >
      <option value="">Nobody</option>
      {people.map((person) => (
        <option key={person.id} value={person.id}>
          {person.id === me.id ? `${person.name} (you)` : person.name}
        </option>
      ))}
    </Select>
  );
}

export function LabelsField(props: {
  id: string;
  labels: string[];
  /** For a form to find a label that was typed but not added yet. */
  name?: string;
  /** Resolves to false when it didn't work, which keeps what was typed. */
  onChange: (change: LabelChange) => Promise<boolean>;
}) {
  const { api, announce } = useStaff();
  const { id, labels, onChange } = props;
  const [text, setText] = useState("");
  const [used, setUsed] = useState(false);
  // The suggestions are the labels on the board, loaded once they're needed.
  const board = useQuery(api.getBoard, used ? {} : "skip");
  const known = board ? labelsOn(board) : [];
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);

  async function add() {
    const added = splitLabels(text)
      .map((typed) => known.find((other) => sameLabel(other, typed)) ?? typed)
      .filter((label) => !labels.some((other) => sameLabel(other, label)));
    setText("");
    if (added.length === 0) return;
    if (await onChange({ add: added, remove: [] })) {
      announce(`Added ${labelWord(added)} ${added.join(", ")}.`);
    } else {
      // Unless something else was typed since.
      setText((current) => current || text);
    }
  }

  async function remove(label: string, event: MouseEvent<HTMLButtonElement>) {
    // The button is about to go, and its focus would go with it.
    if (document.activeElement === event.currentTarget) {
      const item = event.currentTarget.closest("li");
      const near = item?.nextElementSibling ?? item?.previousElementSibling;
      (near?.querySelector("button") ?? input.current)?.focus();
    }
    if (await onChange({ add: [], remove: [label] })) {
      announce(`Removed label ${label}.`);
    }
  }

  function onBlur(event: FocusEvent) {
    // It is still the active element when only the window lost focus, and then
    // the person may not be done typing.
    if (document.activeElement !== event.currentTarget) void add();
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
                onClick={(event) => void remove(label, event)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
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
        onBlur={onBlur}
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

function labelWord(labels: string[]) {
  return labels.length === 1 ? "label" : "labels";
}

export function Field(props: {
  id: string;
  label: string;
  /** Takes the whole row where fields are side by side. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={props.wide ? "bo-field bo-field-wide" : "bo-field"}>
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

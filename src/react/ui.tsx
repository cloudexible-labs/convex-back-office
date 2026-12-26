import {
  Component,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { Person, Status, TaskCard } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useStaff } from "./context.js";
import { expectNewPage, hasNavigated } from "./routes.js";
import { errorMessage } from "./forms.js";
import {
  START_NAMES,
  formatFull,
  formatMoment,
  startState,
  timeAgo,
  useNow,
} from "./time.js";

export function Loading() {
  return (
    <p className="bo-loading" role="status">
      Loading…
    </p>
  );
}

/**
 * The title of a page. Moving to a page focuses it, so that keyboard and
 * screen reader users start there and not where the last page left them.
 */
export function PageHeading(props: {
  children: ReactNode;
  hidden?: boolean;
  /** For a page that takes the place of another one by itself. */
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const { autoFocus = false } = props;
  useEffect(() => {
    if (autoFocus || hasNavigated()) {
      ref.current?.focus({ preventScroll: true });
    }
  }, [autoFocus]);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={props.hidden ? "bo-visually-hidden" : "bo-heading"}
    >
      {props.children}
    </h1>
  );
}

/** A page with nothing on it but a message. */
export function Notice(props: {
  title: string;
  autoFocus?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="bo-notice">
      <PageHeading autoFocus={props.autoFocus}>{props.title}</PageHeading>
      {props.children}
    </section>
  );
}

/**
 * While it's inactive a button does nothing, but it keeps the keyboard focus.
 * A `disabled` one drops it to the top of the page.
 */
export function Button({
  inactive = false,
  type = "button",
  onClick,
  ...props
}: Omit<ComponentPropsWithoutRef<"button">, "disabled"> & {
  inactive?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      aria-disabled={inactive || undefined}
      onClick={(event) => {
        // Also stops a submit button from sending its form.
        if (inactive) event.preventDefault();
        else onClick?.(event);
      }}
    />
  );
}

export function ErrorNote({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p className="bo-error" role="alert">
      {children}
    </p>
  );
}

/** Shows its content only once it has been there for a second. */
export function Slow({ children }: { children: ReactNode }) {
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), 1000);
    return () => clearTimeout(timer);
  }, []);
  return isSlow ? children : null;
}

/** Under a field that saves by itself. */
export function SaveNote(props: { pending: boolean; error: string | null }) {
  if (!props.pending) return <ErrorNote>{props.error}</ErrorNote>;
  return (
    <Slow>
      <p className="bo-hint" role="status">
        Saving…
      </p>
    </Slow>
  );
}

/**
 * Shows what went wrong when a page can't be shown, with a way to retry. Or
 * else `fallback`, for a part of a page.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { error: unknown }
> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  render() {
    const { children, fallback } = this.props;
    if (this.state.error === null) return children;
    if (fallback) return fallback;
    return (
      <section className="bo-notice" role="alert">
        <h1 className="bo-heading">This page didn’t load</h1>
        <p>{errorMessage(this.state.error)}</p>
        <button
          type="button"
          className="bo-button"
          onClick={() => {
            expectNewPage();
            this.setState({ error: null });
          }}
        >
          Try again
        </button>
      </section>
    );
  }
}

/**
 * A modal. The browser's own dialog keeps focus inside, closes on Escape and
 * gives focus back afterwards. Render it to open it.
 */
export function Dialog(props: {
  title: string;
  /**
   * Takes the whole window, with a button to close it. So does a press next to
   * it, as Escape doesn't reach us while a frame in it has the keyboard focus.
   */
  isFull?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Closing it before it's removed is what gives focus back.
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={props.isFull ? "bo-dialog bo-dialog-full" : "bo-dialog"}
      aria-labelledby={titleId}
      // Skipped when it is open again, as in React's strict mode.
      onClose={() => !ref.current?.open && props.onClose()}
      onMouseDown={(event) => {
        if (!props.isFull || !isNextTo(event)) return;
        // Or the focus would go where the press is, once it was given back.
        event.preventDefault();
        props.onClose();
      }}
    >
      <div className="bo-dialog-head">
        <h2 id={titleId} className="bo-dialog-title">
          {props.title}
        </h2>
        {props.isFull && (
          <button type="button" className="bo-button" onClick={props.onClose}>
            Close
          </button>
        )}
      </div>
      {props.children}
    </dialog>
  );
}

/** For the browser, what is around a dialog belongs to it. */
function isNextTo(event: MouseEvent) {
  const { left, right, top, bottom } =
    event.currentTarget.getBoundingClientRect();
  const { clientX: x, clientY: y } = event;
  return x < left || x > right || y < top || y > bottom;
}

/** Asks before something that can't be undone. */
export function ConfirmDialog(props: {
  title: string;
  children: ReactNode;
  action: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={props.title} onClose={props.onClose}>
      <p>{props.children}</p>
      <ErrorNote>{props.error}</ErrorNote>
      <div className="bo-actions">
        <Button
          className="bo-button bo-button-danger"
          inactive={props.pending}
          onClick={props.onConfirm}
        >
          {props.action}
        </Button>
        <button type="button" className="bo-button" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

/** Something to paste elsewhere, with a button that copies it. */
export function CopyText({ label, text }: { label: string; text: string }) {
  const code = useRef<HTMLElement>(null);
  const [isCopied, setIsCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setIsCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [isCopied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setIsCopied(true);
    } catch {
      // Not every page may use the clipboard. Selected, it is one press away.
      if (code.current) getSelection()?.selectAllChildren(code.current);
    }
  }

  return (
    <div className="bo-copy">
      <code ref={code}>{text}</code>
      <button
        type="button"
        className="bo-button"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => void copy()}
      >
        {isCopied ? "Copied" : "Copy"}
      </button>
      <span className="bo-visually-hidden" role="status">
        {isCopied && "Copied"}
      </span>
    </div>
  );
}

/** To a page that isn't ours, in a new tab. */
export function OutLink(props: { href: string; children: ReactNode }) {
  return (
    <a href={props.href} target="_blank" rel="noopener noreferrer nofollow">
      {props.children}
    </a>
  );
}

/** Always shows the word. The mark next to it differs in shape, not only color. */
export function StatusName({ status }: { status: Status }) {
  return (
    <span className="bo-status" data-status={status}>
      {STATUS_NAMES[status]}
    </span>
  );
}

export function Labels({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  return (
    <ul className="bo-labels" aria-label="Labels">
      {labels.map((label) => (
        <li key={label} className="bo-label">
          {label}
        </li>
      ))}
    </ul>
  );
}

export function Avatar(props: { name: string; image: string | null }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (props.image && props.image !== broken) {
    return (
      <img
        className="bo-avatar"
        src={props.image}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(props.image)}
      />
    );
  }
  const words = props.name.split(/\s+/).filter(Boolean);
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : ""]
    .map((word) => [...(word ?? "")][0] ?? "")
    .join("");
  return (
    <span className="bo-avatar" aria-hidden="true">
      {initials.toUpperCase()}
    </span>
  );
}

export function PersonName({ person }: { person: Person }) {
  return (
    <span className="bo-person">
      <Avatar name={person.name} image={person.image} />
      <span className="bo-person-name">
        {person.name}
        {person.removed && " (removed)"}
      </span>
    </span>
  );
}

export function TimeAgo({ at }: { at: number }) {
  const now = useNow();
  const { timeZone } = useStaff().settings;
  return (
    <time
      dateTime={new Date(at).toISOString()}
      title={formatFull(at, timeZone)}
    >
      {timeAgo(at, now, timeZone)}
    </time>
  );
}

/** Marks what someone did through their AI agent. */
export function ViaAgent() {
  return (
    <span className="bo-via" title="Done by this person’s AI agent">
      via MCP
    </span>
  );
}

/** "Tomorrow, 9:00 AM", in the Back Office's time zone. */
export function Moment({ at }: { at: number }) {
  const now = useNow();
  const { timeZone } = useStaff().settings;
  return (
    <time
      dateTime={new Date(at).toISOString()}
      title={formatFull(at, timeZone)}
    >
      {formatMoment(at, now, timeZone)}
    </time>
  );
}

/**
 * Where a task stands and when it starts, such as "Overdue Mon, Jan 4". Past
 * Open that would read as when it was done, so then it's "Done · for Mon, Jan 4".
 */
export function TaskState({ task }: { task: TaskCard }) {
  const now = useNow();
  if (task.status !== "open") {
    return (
      <span className="bo-start">
        <StatusName status={task.status} /> · for <Moment at={task.startAt} />
      </span>
    );
  }
  const state = startState(task.startAt, now);
  return (
    <span className="bo-start" data-state={state}>
      <strong>{START_NAMES[state]}</strong> <Moment at={task.startAt} />
    </span>
  );
}

/** A small mark for a task that has a schedule. */
export function RepeatMark() {
  return (
    <span className="bo-repeats" title="Repeats">
      <span aria-hidden="true">↻</span>
      <span className="bo-visually-hidden">Repeats</span>
    </span>
  );
}

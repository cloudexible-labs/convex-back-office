import {
  useConvex,
  useMutation,
  usePaginatedQuery,
  useQuery,
} from "convex/react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import {
  LIMITS,
  type BoardColumn,
  type Status,
  type TaskCard,
} from "../shared.js";
import {
  STATUS_NAMES,
  assigneesOn,
  dropTarget,
  labelsOn,
  matches,
  moveCard,
  readFilters,
  writeFilters,
  type Filters,
  type Move,
} from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { MoveDialog } from "./MoveDialog.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { useSubmit } from "./forms.js";
import {
  ErrorNote,
  Labels,
  Loading,
  PageHeading,
  PersonName,
  StatusName,
} from "./ui.js";

export function Board() {
  const { api, me, announce } = useStaff();
  const { search } = useRouter();
  const convex = useConvex();
  const board = useQuery(api.getBoard, {});
  const move = useMutation(api.moveTask).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.getBoard, {});
    if (current) store.setQuery(api.getBoard, {}, moveCard(current, args));
  });
  const { error, submit } = useSubmit();
  const [dragged, setDragged] = useState<TaskCard | null>(null);
  const [moving, setMoving] = useState<TaskCard | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const focusCard = useRef<string | null>(null);
  useDocumentTitle("Board");

  // Going back from a task shows the board at once, not after loading again.
  useEffect(
    () => () =>
      convex.prewarmQuery({
        query: api.getBoard,
        args: {},
        extendSubscriptionFor: 60_000,
      }),
    [convex, api],
  );

  // A card that moves to another column is a new element, so give it back the
  // focus its Move button had.
  useEffect(() => {
    if (moving || !focusCard.current) return;
    container.current
      ?.querySelector<HTMLElement>(`[data-task="${focusCard.current}"] a`)
      ?.focus();
    focusCard.current = null;
  }, [moving, board]);

  const filters = readFilters(search);
  const isFiltered = filters.assignee !== null || filters.label !== null;

  function drop(status: Status, tasks: TaskCard[], index: number) {
    const task = dragged;
    setDragged(null);
    if (!task) return;
    const afterTaskId = dropTarget(tasks, index, task.id);
    if (afterTaskId === undefined) return;
    void submit(async () => {
      await move({ taskId: task.id, status, afterTaskId });
      announce(`Moved #${task.number} to ${STATUS_NAMES[status]}.`);
    });
  }

  async function moveFromDialog(task: TaskCard, to: Move) {
    await move(to);
    focusCard.current = task.id;
    setMoving(null);
    announce(`Moved #${task.number} to ${STATUS_NAMES[to.status]}.`);
  }

  if (!board) {
    return (
      <>
        <PageHeading hidden>Board</PageHeading>
        <Loading />
      </>
    );
  }

  const isEmpty = board.every((column) => column.tasks.length === 0);
  return (
    <div ref={container} className="bo-board-page">
      <PageHeading hidden>Board</PageHeading>
      {isEmpty ? (
        <FirstRun isOwner={me.role === "owner"} />
      ) : (
        <FilterBar board={board} filters={filters} />
      )}
      <ErrorNote>{error}</ErrorNote>
      {/* Focusable, so the arrow keys can scroll it on a narrow screen. */}
      <div className="bo-board" role="group" aria-label="Columns" tabIndex={0}>
        {board.map((column) => (
          <Column
            key={column.status}
            column={column}
            filters={filters}
            isFiltered={isFiltered}
            dragged={dragged}
            onDrag={setDragged}
            onDrop={drop}
            onMove={setMoving}
          />
        ))}
      </div>
      {moving && (
        <MoveDialog
          task={moving}
          board={board}
          onMove={(to) => moveFromDialog(moving, to)}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

function FirstRun({ isOwner }: { isOwner: boolean }) {
  return (
    <section className="bo-first-run">
      <h2 className="bo-subheading">No tasks on the board</h2>
      <p>
        Add something that needs doing, give it to someone, and move it along as
        the work happens.
      </p>
      <div className="bo-actions">
        <Link to="/tasks/new" className="bo-button bo-button-primary">
          Create a task
        </Link>
        {isOwner && (
          <Link to="/staff" className="bo-button">
            Add staff
          </Link>
        )}
      </div>
    </section>
  );
}

function FilterBar(props: { board: BoardColumn[]; filters: Filters }) {
  const { board, filters } = props;
  const { me } = useStaff();
  const { href, search } = useRouter();
  const id = useId();
  const people = assigneesOn(board).filter((person) => person.id !== me.id);
  const labels = labelsOn(board);

  function change(next: Partial<Filters>) {
    // Replaced, so Back leaves the board and doesn't undo filters one by one.
    navigate(href(writeFilters(search, { ...filters, ...next })), {
      replace: true,
    });
  }

  const { assignee, label } = filters;
  const assigneeListed =
    !assignee ||
    ["me", "none"].includes(assignee) ||
    people.some((person) => person.id === assignee);
  const listedLabel = labels.find(
    (other) => other.toLowerCase() === label?.toLowerCase(),
  );

  return (
    <div className="bo-filters">
      <label htmlFor={`${id}-assignee`}>Assignee</label>
      <select
        id={`${id}-assignee`}
        className="bo-input"
        value={assignee ?? ""}
        onChange={(event) => change({ assignee: event.target.value || null })}
      >
        <option value="">Anyone</option>
        <option value="me">Mine</option>
        <option value="none">Nobody</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name}
            {person.removed && " (removed)"}
          </option>
        ))}
        {!assigneeListed && <option value={assignee}>Someone else</option>}
      </select>
      <label htmlFor={`${id}-label`}>Label</label>
      <select
        id={`${id}-label`}
        className="bo-input"
        value={listedLabel ?? label ?? ""}
        onChange={(event) => change({ label: event.target.value || null })}
      >
        <option value="">Any</option>
        {labels.map((other) => (
          <option key={other}>{other}</option>
        ))}
        {label && !listedLabel && <option>{label}</option>}
      </select>
      {(assignee || label) && (
        <button
          type="button"
          className="bo-text-button"
          onClick={() => change({ assignee: null, label: null })}
        >
          Clear
        </button>
      )}
    </div>
  );
}

/** The board loads the top of each column. This adds the rest on request. */
function useWholeColumn(column: BoardColumn) {
  const { api } = useStaff();
  const [wanted, setWanted] = useState(0);
  const rest = usePaginatedQuery(
    api.listColumn,
    wanted > 0 && column.hasMore ? { status: column.status } : "skip",
    { initialNumItems: LIMITS.page },
  );
  const { status, results, loadMore } = rest;
  // Its pages start at the top of the column too, so the first ones may hold
  // nothing new.
  useEffect(() => {
    if (status === "CanLoadMore" && results.length < wanted) {
      loadMore(LIMITS.page);
    }
  }, [status, results.length, wanted, loadMore]);

  const onBoard = new Set(column.tasks.map((task) => task.id));
  const isLoading =
    wanted > 0 && status !== "Exhausted" && results.length < wanted;
  return {
    tasks: [
      ...column.tasks,
      ...results.filter((task) => !onBoard.has(task.id)),
    ],
    hasMore: column.hasMore && (wanted === 0 || status !== "Exhausted"),
    isLoading,
    showMore: () =>
      setWanted(Math.max(results.length, column.tasks.length) + LIMITS.page),
  };
}

function Column(props: {
  column: BoardColumn;
  filters: Filters;
  isFiltered: boolean;
  dragged: TaskCard | null;
  onDrag: (task: TaskCard | null) => void;
  onDrop: (status: Status, tasks: TaskCard[], index: number) => void;
  onMove: (task: TaskCard) => void;
}) {
  const { column, dragged, filters, isFiltered } = props;
  const { me } = useStaff();
  const whole = useWholeColumn(column);
  const tasks = whole.tasks.filter((task) => matches(task, filters, me.id));
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const headingId = useId();
  // Where the dragged card would land. Nothing is shown for its own place.
  const showDropAt =
    dragged &&
    dropIndex !== null &&
    dropTarget(tasks, dropIndex, dragged.id) !== undefined
      ? dropIndex
      : null;

  function onDragOver(event: DragEvent) {
    if (!dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const cards = [...(list.current?.querySelectorAll("[data-task]") ?? [])];
    const below = cards.findIndex((card) => {
      const { top, height } = card.getBoundingClientRect();
      return event.clientY < top + height / 2;
    });
    setDropIndex(below === -1 ? cards.length : below);
  }

  function onDragLeave(event: DragEvent) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropIndex(null);
    }
  }

  function onDrop(event: DragEvent) {
    if (!dragged || dropIndex === null) return;
    event.preventDefault();
    setDropIndex(null);
    props.onDrop(column.status, tasks, dropIndex);
  }

  return (
    <section
      className="bo-column"
      aria-labelledby={headingId}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <h2 id={headingId} className="bo-column-heading">
        <StatusName status={column.status} />{" "}
        <span className="bo-count">
          {tasks.length}
          {whole.hasMore && "+"}
        </span>
      </h2>
      <ul
        ref={list}
        className="bo-cards"
        data-drop={showDropAt === tasks.length ? "end" : undefined}
      >
        {tasks.map((task, index) => (
          <Card
            key={task.id}
            task={task}
            isDragged={task.id === dragged?.id}
            dropsAbove={index === showDropAt}
            onDrag={props.onDrag}
            onMove={props.onMove}
          />
        ))}
      </ul>
      {tasks.length === 0 && (
        <p className="bo-column-empty">
          {isFiltered ? "No matching tasks" : "No tasks"}
        </p>
      )}
      {whole.hasMore && (
        <div className="bo-column-more">
          {isFiltered && (
            <p className="bo-muted">
              Only the first {whole.tasks.length} were checked.
            </p>
          )}
          <button
            type="button"
            className="bo-text-button"
            disabled={whole.isLoading}
            onClick={whole.showMore}
          >
            {whole.isLoading ? "Loading…" : "Show more"}
          </button>
        </div>
      )}
    </section>
  );
}

function Card(props: {
  task: TaskCard;
  isDragged: boolean;
  dropsAbove: boolean;
  onDrag: (task: TaskCard | null) => void;
  onMove: (task: TaskCard) => void;
}) {
  const { task } = props;
  const { href } = useRouter();
  const path = `/tasks/${task.number}`;

  function onDragStart(event: DragEvent) {
    event.dataTransfer.effectAllowed = "copyMove";
    // Lets the card still be dropped on the tab bar or into a message.
    const url = new URL(href(path), window.location.href).href;
    event.dataTransfer.setData("text/uri-list", url);
    event.dataTransfer.setData("text/plain", url);
    props.onDrag(task);
  }

  return (
    <li
      className="bo-card"
      data-task={task.id}
      data-dragged={props.isDragged || undefined}
      data-drop={props.dropsAbove ? "above" : undefined}
      draggable
      onDragStart={onDragStart}
      onDragEnd={() => props.onDrag(null)}
    >
      <Link to={path} className="bo-card-title" draggable={false}>
        {task.title}
      </Link>
      <Labels labels={task.labels} />
      <div className="bo-card-foot">
        <span className="bo-number">#{task.number}</span>
        {task.assignee && <PersonName person={task.assignee} />}
        <button
          type="button"
          className="bo-text-button bo-card-move"
          aria-label={`Move #${task.number}`}
          onClick={() => props.onMove(task)}
        >
          Move
        </button>
      </div>
    </li>
  );
}

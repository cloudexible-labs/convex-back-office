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
  placeInOpen,
  readFilters,
  type Filters,
  type Move,
} from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useFocusNext } from "./focus.js";
import { MoveDialog } from "./MoveDialog.js";
import { Link } from "./router.js";
import { changeSearch, navigate, useRouter } from "./routes.js";
import { useSaves } from "./forms.js";
import {
  Button,
  ErrorNote,
  Labels,
  Loading,
  PageHeading,
  PersonName,
  RepeatMark,
  Slow,
  StatusName,
  TaskState,
} from "./ui.js";
import { DAY, useNow } from "./time.js";
import { TimeZonePrompt } from "./TimeZone.js";

/** What starts after this is folded away at the bottom of Open. */
const SOON = 7 * DAY;

export function Board() {
  const { api, me, announce } = useStaff();
  const { search } = useRouter();
  const convex = useConvex();
  const board = useQuery(api.getBoard, {});
  const columns = useColumns(board);
  const move = useMutation(api.moveTask).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.getBoard, {});
    if (current) store.setQuery(api.getBoard, {}, moveCard(current, args));
  });
  const archive = useMutation(api.archiveTask);
  const moves = useSaves();
  const [dragged, setDragged] = useState<TaskCard | null>(null);
  const [moving, setMoving] = useState<TaskCard | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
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

  const filters = readFilters(search);
  const isFiltered = filters.assignee !== null || filters.label !== null;

  function drop(status: Status, tasks: TaskCard[], index: number) {
    const task = dragged;
    setDragged(null);
    if (!task) return;
    const above = dropTarget(tasks, index, task.id);
    if (above === undefined) return;
    void moves.save(async () => {
      const afterTaskId = status === "open" ? null : above;
      await move({ taskId: task.id, status, afterTaskId });
      announce(`Moved #${task.number} to ${STATUS_NAMES[status]}.`);
    });
  }

  async function moveFromDialog(task: TaskCard, to: Move) {
    // In another column it is a new element, without the focus it had here.
    // Without a card, it is one of those that start later.
    focusNext(`[data-task="${task.id}"] a`, ".bo-later", "h1");
    await move(to);
    setMoving(null);
    announce(`Moved #${task.number} to ${STATUS_NAMES[to.status]}.`);
  }

  async function archiveFromDialog(task: TaskCard) {
    const card = container.current?.querySelector(`[data-task="${task.id}"]`);
    const near = card?.nextElementSibling ?? card?.previousElementSibling;
    focusNext(`[data-task="${near?.getAttribute("data-task")}"] a`, "h1");
    await archive({ taskId: task.id });
    setMoving(null);
    announce(`Archived #${task.number}.`);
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
    <>
      <div ref={container} className="bo-board-page">
        <PageHeading hidden>Board</PageHeading>
        <TimeZonePrompt onAnswer={() => focusNext("h1")} />
        {isEmpty ? (
          <FirstRun isOwner={me.role === "owner"} />
        ) : (
          <FilterBar board={board} filters={filters} />
        )}
        {/* Focusable, so the arrow keys can scroll it on a narrow screen. */}
        <div
          className="bo-board"
          role="group"
          aria-label="Columns"
          tabIndex={0}
        >
          {columns.map((column) => (
            <Column
              key={column.status}
              column={column}
              filters={filters}
              isFiltered={isFiltered}
              dragged={dragged}
              onDrag={setDragged}
              onDrop={drop}
              onMove={setMoving}
              onShowMore={(last) =>
                focusNext(`[data-task="${last?.id}"] + li a`, "h1")
              }
            />
          ))}
        </div>
        {moving && (
          <MoveDialog
            task={moving}
            columns={columns}
            onMove={(to) => moveFromDialog(moving, to)}
            onArchive={() => archiveFromDialog(moving)}
            onClose={() => setMoving(null)}
          />
        )}
      </div>
      {/* Stays in view, as the card can be far down a long column. */}
      {moves.pending && (
        <Slow>
          <p className="bo-floating" role="status">
            Saving…
          </p>
        </Slow>
      )}
      {moves.error && (
        <div className="bo-floating">
          <ErrorNote>{moves.error}</ErrorNote>
          <Button
            className="bo-text-button"
            onClick={() => {
              focusNext("h1");
              moves.clearError();
            }}
          >
            Dismiss
          </Button>
        </div>
      )}
    </>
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
  const first = useRef<HTMLSelectElement>(null);
  const people = assigneesOn(board).filter((person) => person.id !== me.id);
  const labels = labelsOn(board);

  function change(next: Partial<Filters>) {
    // Replaced, so Back leaves the board and doesn't undo filters one by one.
    navigate(href(changeSearch(search, { ...filters, ...next })), {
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
      {/* Each name and its list stay together when the bar wraps. */}
      <div className="bo-filter">
        <label htmlFor={`${id}-assignee`}>Assignee</label>
        <select
          ref={first}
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
      </div>
      <div className="bo-filter">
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
      </div>
      {(assignee || label) && (
        <button
          type="button"
          className="bo-text-button"
          onClick={() => {
            // This button is about to go, and its focus would go with it.
            first.current?.focus();
            change({ assignee: null, label: null });
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}

/** The columns with everything that is loaded of them, none before the board. */
function useColumns(board: BoardColumn[] | undefined) {
  const find = (status: Status) =>
    board?.find((column) => column.status === status) ?? {
      status,
      tasks: [],
      hasMore: false,
    };
  return [
    useWholeColumn(find("open")),
    useWholeColumn(find("in_progress")),
    useWholeColumn(find("needs_you")),
    useWholeColumn(find("done")),
  ];
}

export type WholeColumn = ReturnType<typeof useWholeColumn>;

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
    status: column.status,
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
  column: WholeColumn;
  filters: Filters;
  isFiltered: boolean;
  dragged: TaskCard | null;
  onDrag: (task: TaskCard | null) => void;
  onDrop: (status: Status, tasks: TaskCard[], index: number) => void;
  onMove: (task: TaskCard) => void;
  onShowMore: (last: TaskCard | undefined) => void;
}) {
  const { column, dragged, filters, isFiltered } = props;
  const { me } = useStaff();
  const tasks = column.tasks.filter((task) => matches(task, filters, me.id));
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const { href, search } = useRouter();
  const now = useNow();
  const startsLater = (task: TaskCard) =>
    column.status === "open" && task.startAt > now + SOON;
  // Open is in start order, so all of these come after the others.
  const later = tasks.filter(startsLater);
  const soon = tasks.slice(0, tasks.length - later.length);
  const showsLater = new URLSearchParams(search).has("later");
  const laterId = useId();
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
    if (column.status === "open") {
      setDropIndex(placeInOpen(tasks, dragged));
      return;
    }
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

  // Between the two lists is the end of one and the start of the other.
  const dropsLater = dragged !== null && startsLater(dragged);
  const dropSoonAt = dropsLater ? null : showDropAt;
  const dropLaterAt = dropsLater ? showDropAt : null;
  const cards = (some: TaskCard[], first: number, dropAt: number | null) =>
    some.map((task, index) => (
      <Card
        key={task.id}
        task={task}
        isDragged={task.id === dragged?.id}
        dropsAbove={first + index === dropAt}
        onDrag={props.onDrag}
        onMove={props.onMove}
      />
    ));

  return (
    <section
      className="bo-column"
      aria-labelledby={headingId}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="bo-column-head">
        <h2 id={headingId} className="bo-column-heading">
          <StatusName status={column.status} />{" "}
          <span className="bo-count">
            {tasks.length}
            {column.hasMore && "+"}
          </span>
        </h2>
        {column.status === "done" && (
          <Link to="/archived" className="bo-text-button">
            Archived
          </Link>
        )}
      </div>
      <ul
        ref={list}
        className="bo-cards"
        data-drop={dropSoonAt === soon.length ? "end" : undefined}
      >
        {cards(soon, 0, dropSoonAt)}
      </ul>
      {soon.length === 0 && (
        <p className="bo-column-empty">
          {later.length > 0
            ? "Nothing starts within a week"
            : isFiltered
              ? "No matching tasks"
              : "No tasks"}
        </p>
      )}
      {later.length > 0 && (
        <>
          <button
            type="button"
            className="bo-later"
            aria-expanded={showsLater}
            aria-controls={laterId}
            data-drop={(dropLaterAt !== null && !showsLater) || undefined}
            // In the address, so they are still there after a look at one.
            onClick={() =>
              navigate(
                href(
                  changeSearch(search, { later: showsLater ? null : "show" }),
                ),
                { replace: true },
              )
            }
          >
            {later.length}
            {column.hasMore && "+"} starting in more than a week
          </button>
          <ul
            id={laterId}
            className="bo-cards"
            hidden={!showsLater}
            data-drop={dropLaterAt === tasks.length ? "end" : undefined}
          >
            {showsLater && cards(later, soon.length, dropLaterAt)}
          </ul>
        </>
      )}
      {column.hasMore && (later.length === 0 || showsLater) && (
        <div className="bo-column-more">
          {isFiltered && (
            <p className="bo-muted">
              Only the first {column.tasks.length} were checked.
            </p>
          )}
          <Button
            className="bo-text-button"
            inactive={column.isLoading}
            onClick={() => {
              props.onShowMore(tasks[tasks.length - 1]);
              column.showMore();
            }}
          >
            {column.isLoading ? "Loading…" : "Show more"}
          </Button>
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
      {task.status === "open" && (
        <p className="bo-card-start">
          <TaskState task={task} />
        </p>
      )}
      {task.awaitsApproval && (
        <p>
          <span className="bo-mark" data-mark="waiting">
            Waiting for approval
          </span>
        </p>
      )}
      <Labels labels={task.labels} />
      <div className="bo-card-foot">
        <span className="bo-number">#{task.number}</span>
        {task.scheduleId && <RepeatMark />}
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

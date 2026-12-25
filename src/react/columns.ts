import type { BoardColumn, Person, Status, TaskCard } from "../shared.js";

export const STATUS_NAMES: Record<Status, string> = {
  open: "Open",
  in_progress: "In progress",
  needs_you: "Needs you",
  done: "Done",
};

export type Move = {
  taskId: string;
  status: Status;
  afterTaskId?: string | null;
};

/** Where a card belongs in Open, which is in start order. */
export function placeInOpen(tasks: TaskCard[], card: TaskCard) {
  const later = tasks.findIndex(
    (task) =>
      task.startAt > card.startAt ||
      (task.startAt === card.startAt && task.createdAt > card.createdAt),
  );
  return later === -1 ? tasks.length : later;
}

/** The board as it will look once a move is saved. */
export function moveCard(columns: BoardColumn[], move: Move): BoardColumn[] {
  const card = columns
    .flatMap((column) => column.tasks)
    .find((task) => task.id === move.taskId);
  if (!card) return columns;
  return columns.map((column) => {
    const tasks = column.tasks.filter((task) => task.id !== card.id);
    if (column.status === move.status) {
      const above = tasks.findIndex((task) => task.id === move.afterTaskId);
      // Below a card that isn't loaded here means below all of these.
      const isFurtherDown = move.afterTaskId && above === -1;
      const index =
        move.status === "open"
          ? placeInOpen(tasks, card)
          : isFurtherDown
            ? tasks.length
            : above + 1;
      tasks.splice(index, 0, { ...card, status: move.status });
    }
    return { ...column, tasks };
  });
}

/**
 * Where a card dropped at `index` goes: below the returned task, or on top
 * for null. Undefined when it is dropped where it already is.
 */
export function dropTarget(
  tasks: TaskCard[],
  index: number,
  draggedId: string,
): string | null | undefined {
  const from = tasks.findIndex((task) => task.id === draggedId);
  if (from !== -1 && (index === from || index === from + 1)) return undefined;
  return tasks[index - 1]?.id ?? null;
}

/** What the board shows. Kept in the address, so a view can be shared. */
export type Filters = {
  /** "me", "none" or a staff id. Null for everyone. */
  assignee: string | null;
  label: string | null;
};

export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  return {
    assignee: params.get("assignee") || null,
    label: params.get("label") || null,
  };
}

export function writeFilters(search: string, filters: Filters) {
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function matches(task: TaskCard, filters: Filters, myId: string) {
  const { assignee, label } = filters;
  if (assignee === "none" && task.assignee) return false;
  if (assignee === "me" && task.assignee?.id !== myId) return false;
  if (
    assignee &&
    assignee !== "none" &&
    assignee !== "me" &&
    task.assignee?.id !== assignee
  ) {
    return false;
  }
  return !label || task.labels.some((other) => sameLabel(other, label));
}

export function sameLabel(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

export type LabelChange = { add: string[]; remove: string[] };

/** The labels as they will be once a change is saved. */
export function changeLabels(labels: string[], change: LabelChange) {
  const next = labels.filter(
    (label) => !change.remove.some((other) => sameLabel(other, label)),
  );
  for (const label of change.add) {
    if (!next.some((other) => sameLabel(other, label))) next.push(label);
  }
  return next;
}

/** "bug, urgent" is two labels, however it got into the field. */
export function splitLabels(text: string) {
  return text
    .split(",")
    .map((label) => label.trim())
    .filter(Boolean);
}

/** Every label on the board once, in alphabetical order. */
export function labelsOn(columns: BoardColumn[]) {
  const labels = new Map<string, string>();
  for (const task of columns.flatMap((column) => column.tasks)) {
    for (const label of task.labels) {
      const key = label.toLowerCase();
      if (!labels.has(key)) labels.set(key, label);
    }
  }
  return [...labels.values()].sort((a, b) => a.localeCompare(b));
}

/** Everyone with a task on the board, in alphabetical order. */
export function assigneesOn(columns: BoardColumn[]) {
  const people = new Map<string, Person>();
  for (const { assignee } of columns.flatMap((column) => column.tasks)) {
    if (assignee) people.set(assignee.id, assignee);
  }
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

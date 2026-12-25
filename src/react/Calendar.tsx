import { useQuery } from "convex/react";
import { useRef, useState } from "react";
import { toInstant, toLocal } from "../recurrence.js";
import type { Calendar as CalendarData, TaskCard } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { addDays, addMonths, monthOf, weekOf } from "./dates.js";
import { useFocusNext } from "./focus.js";
import { Link } from "./router.js";
import { useRouter } from "./routes.js";
import { readView, titleOf, viewPath, type View } from "./calendarView.js";
import { ZoneHint } from "./StartFields.js";
import {
  START_NAMES,
  formatClock,
  formatDate,
  formatFull,
  startState,
  useNow,
} from "./time.js";
import { Loading, PageHeading } from "./ui.js";

/** Cells of a month show this many. The week view and phones have them all. */
const PER_CELL = 3;

export function Calendar() {
  const { api, announce, settings } = useStaff();
  const { timeZone } = settings;
  const { search } = useRouter();
  const now = useNow();
  const today = toLocal(now, timeZone).date;
  const { view, date } = readView(search, today);
  const days = view === "month" ? monthOf(date) : weekOf(date);
  // A new time would load everything again. What has come since is left out
  // further down instead.
  const [openedAt] = useState(now);
  const calendar = useQuery(api.getCalendar, {
    from: toInstant(days[0], "00:00", timeZone),
    to: toInstant(addDays(days[days.length - 1], 1), "00:00", timeZone),
    now: openedAt,
  });
  const byDay = groupByDay(calendar, timeZone, now);
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  const title = titleOf(view, date);
  useDocumentTitle(title);

  const step = (direction: 1 | -1) =>
    view === "month"
      ? addMonths(date, direction)
      : addDays(date, 7 * direction);

  return (
    <div ref={container} className="bo-calendar-page">
      <div className="bo-calendar-head">
        <PageHeading>{title}</PageHeading>
        <nav className="bo-calendar-nav" aria-label="Dates">
          <Link
            to={viewPath(view, step(-1))}
            className="bo-button"
            aria-label={`Previous ${view}`}
            onClick={() => announce(titleOf(view, step(-1)))}
          >
            <span aria-hidden="true">←</span>
          </Link>
          <Link
            to={viewPath(view, today)}
            className="bo-button"
            onClick={() => announce(titleOf(view, today))}
          >
            Today
          </Link>
          <Link
            to={viewPath(view, step(1))}
            className="bo-button"
            aria-label={`Next ${view}`}
            onClick={() => announce(titleOf(view, step(1)))}
          >
            <span aria-hidden="true">→</span>
          </Link>
        </nav>
        <nav className="bo-calendar-nav" aria-label="View">
          {(["month", "week"] as const).map((other) => (
            <Link
              key={other}
              to={viewPath(other, date)}
              className="bo-nav-link"
              aria-current={other === view ? "true" : undefined}
            >
              {other === "month" ? "Month" : "Week"}
            </Link>
          ))}
        </nav>
        <ZoneHint />
      </div>
      {calendar?.hasMore && (
        <p className="bo-warning">
          There is more here than fits, and the last days are not complete.
          {view === "month" && " Look at one week at a time to see everything."}
        </p>
      )}
      <Days
        // The earlier days are folded away again in another month.
        key={days[0]}
        view={view}
        month={date.slice(0, 7)}
        days={days}
        today={today}
        byDay={byDay}
        isLoading={!calendar}
        onOpenWeek={(day) => {
          focusNext(`[data-day="${day}"] h2`);
          announce(titleOf("week", day));
        }}
      />
    </div>
  );
}

type Item = {
  key: string;
  startAt: number;
  title: string;
  who: string | null;
  to: string;
  /** Always in words. The looks only repeat it. */
  state: string;
  look: "overdue" | "done" | "coming" | null;
};

function groupByDay(
  calendar: CalendarData | undefined,
  timeZone: string,
  now: number,
) {
  const byDay = new Map<string, Item[]>();
  if (!calendar) return byDay;
  const items: Item[] = [
    ...calendar.tasks.map((task) => ({
      key: task.id,
      startAt: task.startAt,
      title: task.title,
      who: task.assignee?.name ?? null,
      to: `/tasks/${task.number}`,
      ...stateOf(task, now),
    })),
    ...calendar.occurrences
      .filter(({ startAt }) => startAt >= now)
      .map((occurrence) => ({
        key: `${occurrence.scheduleId} ${occurrence.startAt}`,
        startAt: occurrence.startAt,
        title: occurrence.title,
        who: occurrence.assignee?.name ?? null,
        to: `/schedules/${occurrence.scheduleId}`,
        state: "Not created yet",
        look: "coming" as const,
      })),
  ].sort((a, b) => a.startAt - b.startAt);
  for (const item of items) {
    const { date } = toLocal(item.startAt, timeZone);
    const others = byDay.get(date);
    if (others) others.push(item);
    else byDay.set(date, [item]);
  }
  return byDay;
}

function stateOf(task: TaskCard, now: number): Pick<Item, "state" | "look"> {
  if (task.status !== "open") {
    const look = task.status === "done" ? "done" : null;
    return { state: STATUS_NAMES[task.status], look };
  }
  const state = startState(task.startAt, now);
  return {
    state: START_NAMES[state],
    look: state === "overdue" ? "overdue" : null,
  };
}

/**
 * A list of days, each with a list of tasks. Where there is room the days are
 * laid out as a calendar, and on a phone it looks like the list it is.
 */
function Days(props: {
  view: View;
  /** Such as "2027-01". */
  month: string;
  days: string[];
  today: string;
  byDay: Map<string, Item[]>;
  isLoading: boolean;
  onOpenWeek: (day: string) => void;
}) {
  const { view, days, today, byDay } = props;
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  const [showsEarlier, setShowsEarlier] = useState(false);
  const isOutside = (day: string) =>
    view === "month" && !day.startsWith(props.month);
  const inside = days.filter((day) => !isOutside(day));
  const isEmpty = inside.every((day) => !byDay.has(day));
  // Only on a phone, where today would otherwise be far down.
  const earlier = inside.includes(today)
    ? inside
        .filter((day) => day < today)
        .flatMap((day) => byDay.get(day) ?? [])
        .filter((item) => item.look !== "done")
    : [];
  const folds = inside.includes(today) && inside[0] < today && !showsEarlier;

  return (
    <div
      ref={container}
      className="bo-calendar"
      data-view={view}
      data-folds={folds || undefined}
      aria-busy={props.isLoading}
    >
      {folds && (
        <button
          type="button"
          className="bo-button bo-earlier"
          onClick={() => {
            // The first one that the list doesn't hide.
            focusNext(".bo-day:not([data-empty], [data-outside]) h2");
            setShowsEarlier(true);
          }}
        >
          Show earlier days
          {earlier.length > 0 && ` (${earlier.length} not done)`}
        </button>
      )}
      <div className="bo-weekday-names" aria-hidden="true">
        {days.slice(0, 7).map((day) => (
          <span key={day}>{formatDate(day, { weekday: "short" })}</span>
        ))}
      </div>
      <ol className="bo-days">
        {days.map((day) => (
          <Day
            key={day}
            day={day}
            view={view}
            items={byDay.get(day) ?? []}
            isToday={day === today}
            isPast={day < today}
            isOutside={isOutside(day)}
            onOpenWeek={() => props.onOpenWeek(day)}
          />
        ))}
      </ol>
      {props.isLoading ? (
        <Loading />
      ) : (
        isEmpty && <p className="bo-muted">Nothing starts in this {view}.</p>
      )}
    </div>
  );
}

/** What doesn't fit in a cell. Tasks go before what isn't created yet. */
function leftOut(items: Item[]) {
  const isComing = (item: Item) => item.look === "coming";
  return [
    ...items.filter((item) => !isComing(item)),
    ...items.filter(isComing),
  ].slice(PER_CELL);
}

function Day(props: {
  day: string;
  view: View;
  items: Item[];
  isToday: boolean;
  isPast: boolean;
  isOutside: boolean;
  onOpenWeek: () => void;
}) {
  const { day, view, items, isToday } = props;
  const { timeZone } = useStaff().settings;
  const hidden = new Set(view === "month" ? leftOut(items) : []);
  return (
    <li
      className="bo-day"
      data-day={day}
      data-today={isToday || undefined}
      data-past={props.isPast || undefined}
      data-outside={props.isOutside || undefined}
      data-empty={(items.length === 0 && !isToday) || undefined}
    >
      <h2 className="bo-day-name" tabIndex={-1}>
        <span className="bo-day-long">
          {formatDate(day, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </span>
        <span className="bo-day-short" aria-hidden="true">
          {day.endsWith("-01")
            ? formatDate(day, { month: "short", day: "numeric" })
            : Number(day.slice(8))}
        </span>
        {isToday && <span className="bo-today">Today</span>}
      </h2>
      <ul className="bo-day-items">
        {items.map((item) => (
          <li key={item.key} data-left-out={hidden.has(item) || undefined}>
            <Link
              to={item.to}
              className="bo-day-item"
              data-look={item.look ?? undefined}
              title={`${item.title}\n${formatFull(item.startAt, timeZone)}\n${item.state}${item.who ? `\n${item.who}` : ""}`}
            >
              <span className="bo-day-item-title">{item.title}</span>
              <span className="bo-day-item-meta">
                {formatClock(toLocal(item.startAt, timeZone).time)} ·{" "}
                <span className="bo-day-item-state">{item.state}</span>
                {item.who && (
                  <span className="bo-day-item-who"> · {item.who}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length === 0 && isToday && (
        <p className="bo-muted bo-day-none">Nothing starts today.</p>
      )}
      {hidden.size > 0 && (
        <Link
          to={viewPath("week", day)}
          className="bo-day-more"
          onClick={props.onOpenWeek}
        >
          {hidden.size} more
          <span className="bo-visually-hidden">
            {" "}
            on {formatDate(day, { month: "long", day: "numeric" })}
          </span>
        </Link>
      )}
    </li>
  );
}

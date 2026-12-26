import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import { toLocal } from "../recurrence.js";
import type { Task } from "../shared.js";
import { useStaff } from "./context.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { RuleFields } from "./RuleFields.js";
import { ruleWords, toRule, weeklyFrom } from "./rules.js";
import { Button, Dialog, ErrorNote, TaskState } from "./ui.js";

/** On a task: how it repeats, or a way to make it. */
export function Repeats({ task }: { task: Task }) {
  if (task.scheduleId) {
    return <ScheduleLinks task={task} scheduleId={task.scheduleId} />;
  }
  if (task.status === "done") return null;
  return (
    <div className="bo-field">
      <div className="bo-field-head">
        <h2 className="bo-field-label">Repeats</h2>
        <RepeatButton task={task} />
      </div>
      <p className="bo-muted">No</p>
    </div>
  );
}

function RepeatButton({ task }: { task: Task }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="bo-text-button"
        onClick={() => setIsOpen(true)}
      >
        Make it repeat
      </button>
      {isOpen && <RepeatDialog task={task} onClose={() => setIsOpen(false)} />}
    </>
  );
}

const OTHERS = 3;

function ScheduleLinks(props: { task: Task; scheduleId: string }) {
  const { task, scheduleId } = props;
  const { api } = useStaff();
  const schedule = useQuery(api.getSchedule, { scheduleId });
  const { results } = usePaginatedQuery(
    api.listScheduleTasks,
    { scheduleId },
    // One of them can be this task, and one more says if there are others.
    { initialNumItems: OTHERS + 2 },
  );
  const others = results.filter((other) => other.id !== task.id);
  if (!schedule) return null;
  const to = `/schedules/${scheduleId}`;
  return (
    <div className="bo-field bo-field-wide">
      <div className="bo-field-head">
        <h2 className="bo-field-label">Repeats</h2>
        {schedule.status === "ended" && task.status !== "done" && (
          <RepeatButton task={task} />
        )}
      </div>
      <Link to={to}>{ruleWords(schedule.rule)}</Link>
      {schedule.status !== "active" && (
        <p className="bo-muted">
          {schedule.status === "paused"
            ? "Paused, so no task comes after this."
            : "Ended, so no task comes after this."}
        </p>
      )}
      {others.length > 0 && (
        <>
          <h3 className="bo-hint">Its other tasks</h3>
          <ul className="bo-other-tasks">
            {others.slice(0, OTHERS).map((other) => (
              <li key={other.id}>
                <Link to={`/tasks/${other.number}`}>#{other.number}</Link>{" "}
                <TaskState task={other} />
              </li>
            ))}
          </ul>
          {others.length > OTHERS && <Link to={to}>All of its tasks</Link>}
        </>
      )}
    </div>
  );
}

function RepeatDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { api, announce, settings } = useStaff();
  const { timeZone } = settings;
  const { href } = useRouter();
  const create = useMutation(api.createSchedule);
  const { pending, error, submit } = useSubmit();
  const [when, setWhen] = useState(() => weeklyFrom(task.startAt, timeZone));
  const id = useId();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const { title, description, labels, assignee } = task;
    void submit(async () => {
      const scheduleId = await create({
        title,
        description,
        labels,
        // Someone who was removed can't be given anything new.
        assigneeId: assignee && !assignee.removed ? assignee.id : null,
        rule: toRule(when),
        taskId: task.id,
      });
      announce(`#${task.number} repeats now.`);
      navigate(href(`/schedules/${scheduleId}`));
    });
  }

  return (
    <Dialog title={`Repeat #${task.number}`} onClose={onClose}>
      <p className="bo-muted">
        This task stays as it is. When it is finished, the next one is made with
        the same title, description, labels and assignee
        {task.startingFiles.length > 0 && ", and the same files to start from"}.
      </p>
      <form className="bo-form" onSubmit={onSubmit}>
        <RuleFields
          id={id}
          value={when}
          past={{
            startAt: task.startAt,
            taken: [toLocal(task.startAt, timeZone).date],
          }}
          onChange={setWhen}
        />
        <ErrorNote>{error}</ErrorNote>
        <div className="bo-actions">
          <Button
            type="submit"
            className="bo-button bo-button-primary"
            inactive={pending}
          >
            {pending ? "Saving…" : "Repeat"}
          </Button>
          <button type="button" className="bo-button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

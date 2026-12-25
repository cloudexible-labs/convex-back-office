import { useMutation } from "convex/react";
import { useId, useRef, type FormEvent } from "react";
import { toInstant } from "../recurrence.js";
import type { Status } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { Field, StatusSelect } from "./fields.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { labelsIn, useSubmit } from "./forms.js";
import { RuleFields } from "./RuleFields.js";
import { changeStartDate, suggestedStart, toRule } from "./rules.js";
import { StartFields, ZoneHint } from "./StartFields.js";
import { TaskFields } from "./TaskFields.js";
import { useNow } from "./time.js";
import { Button, ErrorNote, PageHeading } from "./ui.js";

type Starts = "now" | "later" | "repeats";

/** With `repeats` it is for a schedule, which makes its own tasks. */
export function NewTask({ repeats = false }: { repeats?: boolean }) {
  const { api, announce, settings } = useStaff();
  const { timeZone } = settings;
  const { href } = useRouter();
  const createTask = useMutation(api.createTask);
  const createSchedule = useMutation(api.createSchedule);
  const { pending, error, submit } = useSubmit();
  const now = useNow();
  const draft = useDraft(repeats ? "new schedule" : "new task", {
    title: "",
    description: "",
    status: "open" as Status,
    assigneeId: null as string | null,
    labels: [] as string[],
    starts: (repeats ? "repeats" : "now") as Starts,
    // For both a set time and a rule, so going from one to the other keeps it.
    when: suggestedStart(now, timeZone),
  });
  const { status, starts, when, ...content } = draft.value;
  const change = (fields: Partial<typeof draft.value>) =>
    draft.change({ ...draft.value, ...fields });
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const title = repeats ? "New repeating task" : "New task";
  useDocumentTitle(title);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = labelsIn(event.currentTarget, content.labels);
    const task = { ...content, labels };
    void submit(async () => {
      let page: string;
      if (starts === "repeats") {
        const id = await createSchedule({ ...task, rule: toRule(when) });
        page = `/schedules/${id}`;
        announce("Created the schedule and its first task.");
      } else {
        const { number } = await createTask({
          ...task,
          status,
          startAt:
            starts === "later"
              ? toInstant(when.startDate, when.time, timeZone)
              : undefined,
        });
        page = `/tasks/${number}`;
        announce(`Created #${number}.`);
      }
      draft.discard();
      // Not when they went to another page while it was being saved.
      if (!form.current) return;
      // Replaced, so Back goes to the board and not to an empty form.
      navigate(href(page), { replace: true });
    });
  }

  return (
    <form ref={form} className="bo-new-task bo-form" onSubmit={onSubmit}>
      <PageHeading>{title}</PageHeading>
      <TaskFields id={id} value={content} onChange={change}>
        {/* A schedule's tasks always begin in Open. */}
        {starts !== "repeats" && (
          <Field id={`${id}-status`} label="Status">
            <StatusSelect
              id={`${id}-status`}
              value={status}
              onChange={(status) => change({ status })}
            />
          </Field>
        )}
      </TaskFields>
      {!repeats && (
        <div className="bo-field-row">
          <Field id={`${id}-starts`} label="Starts">
            <select
              id={`${id}-starts`}
              className="bo-input"
              value={starts}
              onChange={(event) =>
                change({ starts: event.target.value as Starts })
              }
            >
              <option value="now">Now</option>
              <option value="later">At a set time</option>
              <option value="repeats">Again and again</option>
            </select>
          </Field>
          {starts === "later" && (
            <StartFields
              id={id}
              date={when.startDate}
              time={when.time}
              onChange={({ date = when.startDate, time = when.time }) =>
                change({ when: changeStartDate({ ...when, time }, date) })
              }
            />
          )}
        </div>
      )}
      {starts === "later" && <ZoneHint />}
      {starts === "repeats" && (
        <RuleFields
          id={`${id}-rule`}
          value={when}
          onChange={(when) => change({ when })}
        />
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <Button
          type="submit"
          className="bo-button bo-button-primary"
          inactive={pending}
        >
          {pending
            ? "Creating…"
            : starts === "repeats"
              ? "Create repeating task"
              : "Create task"}
        </Button>
        <Link
          to={repeats ? "/schedules" : ""}
          className="bo-button"
          onClick={() => draft.discard()}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

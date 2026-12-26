import { useMutation, useQuery } from "convex/react";
import { useId, useRef, useState, type FormEvent } from "react";
import { suggestedRule, toInstant } from "../recurrence.js";
import type { Status, Template } from "../shared.js";
import { ChooseTemplate } from "./ChooseTemplate.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { Field, StatusSelect } from "./fields.js";
import { Markdown } from "./Markdown.js";
import { NotFound } from "./NotFound.js";
import { Link } from "./router.js";
import { expectNewPage, navigate, useRouter } from "./routes.js";
import { labelsIn, useSubmit } from "./forms.js";
import { RuleFields } from "./RuleFields.js";
import {
  changeStartDate,
  suggestedStart,
  toDraft,
  toRule,
  type RuleDraft,
} from "./rules.js";
import { StartFields, ZoneHint } from "./StartFields.js";
import { AssigneeField, TaskFields, type TaskContent } from "./TaskFields.js";
import { useNow } from "./time.js";
import { Button, ErrorNote, Labels, Loading, PageHeading } from "./ui.js";

type Starts = "now" | "later" | "repeats";

/** Everything in the form. */
type TaskDraft = TaskContent & {
  status: Status;
  starts: Starts;
  /** For a set time and for a rule, so going from one to the other keeps it. */
  when: RuleDraft;
  /** Only for a task that repeats. Then it has no words of its own. */
  follows: boolean;
};

/**
 * With `repeats` it is for a schedule, which makes its own tasks. With a
 * template in the address, it starts out with what that says.
 */
export function NewTask({ repeats = false }: { repeats?: boolean }) {
  const { search } = useRouter();
  const templateId = new URLSearchParams(search).get("template");
  if (!templateId)
    return <TaskForm key="empty" repeats={repeats} template={null} />;
  return <FromTemplate key={templateId} id={templateId} repeats={repeats} />;
}

function FromTemplate({ id, repeats }: { id: string; repeats: boolean }) {
  const { api } = useStaff();
  const template = useQuery(api.getTemplate, { templateId: id });
  // Someone may delete it while the form is open.
  const [last, setLast] = useState<Template | null>(null);
  if (template && template !== last) setLast(template);
  const shown = template ?? last;
  if (shown) {
    return (
      <TaskForm repeats={repeats} template={shown} isGone={template === null} />
    );
  }
  if (template === undefined) return <Loading />;
  return (
    <NotFound
      title="There is no such template"
      link={
        <Link to={pathOf(repeats)} className="bo-button">
          Start without one
        </Link>
      }
    >
      It may have been deleted.
    </NotFound>
  );
}

const pathOf = (repeats: boolean) =>
  repeats ? "/schedules/new" : "/tasks/new";

function TaskForm(props: {
  repeats: boolean;
  template: Template | null;
  /** Whether the template was deleted since. */
  isGone?: boolean;
}) {
  const { repeats, template } = props;
  const { api, announce, settings } = useStaff();
  const { timeZone } = settings;
  const { href } = useRouter();
  const createTask = useMutation(api.createTask);
  const createSchedule = useMutation(api.createSchedule);
  const { pending, error, submit } = useSubmit();
  // As it was when the page was opened, so the suggested time stays put.
  const [now] = useState(useNow());
  const suggestion = template?.schedule ?? null;
  const name = repeats ? "new schedule" : "new task";
  const start: TaskDraft = {
    title: template?.title ?? "",
    description: template?.description ?? "",
    status: "open",
    assigneeId: null,
    labels: template?.labels ?? [],
    starts: repeats || suggestion ? "repeats" : "now",
    when: suggestion
      ? toDraft(suggestedRule(suggestion, now, timeZone))
      : suggestedStart(now, timeZone),
    follows: true,
  };
  // Only what the person changed. The rest comes from the template as it is now,
  // which they may have corrected since they were here.
  const draft = useDraft<Partial<TaskDraft>>(
    template ? `${name} ${template.id}` : name,
    {},
  );
  const { status, starts, when, follows, assigneeId, ...words } = {
    ...start,
    ...draft.value,
  };
  const isFollowing = template !== null && starts === "repeats" && follows;
  const change = (fields: Partial<TaskDraft>) =>
    draft.change({ ...draft.value, ...fields });
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const title = repeats ? "New repeating task" : "New task";
  useDocumentTitle(title);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = labelsIn(event.currentTarget, words.labels);
    const task = {
      ...(!isFollowing && { ...words, labels }),
      assigneeId,
      templateId: template?.id,
    };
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
      <div className="bo-page-head">
        <PageHeading>{title}</PageHeading>
        {!template && (
          <ChooseTemplate path={pathOf(repeats)} className="bo-button">
            Start from a template
          </ChooseTemplate>
        )}
      </div>
      {template && (
        <TemplateBox
          template={template}
          path={pathOf(repeats)}
          isGone={props.isGone ?? false}
          follows={starts === "repeats" ? follows : null}
          onFollow={(follows) => change({ follows })}
        />
      )}
      {isFollowing ? (
        <div className="bo-field-row">
          <AssigneeField
            id={id}
            value={assigneeId}
            onChange={(assigneeId) => change({ assigneeId })}
          />
        </div>
      ) : (
        <TaskFields id={id} value={{ ...words, assigneeId }} onChange={change}>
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
      )}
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

/** The template that a form starts from, and with a schedule whether it follows. */
function TemplateBox(props: {
  template: Template;
  path: string;
  isGone: boolean;
  /** Null for a task that is done once, which never does. */
  follows: boolean | null;
  onFollow: (follows: boolean) => void;
}) {
  const { template, path, follows } = props;
  const { description, labels, needs, files } = template;
  const id = useId();
  return (
    <section className="bo-box" aria-label="Template">
      <div className="bo-box-head bo-template-head">
        <h2 className="bo-box-title">
          From the template{" "}
          <Link to={`/templates/${template.id}`}>{template.title}</Link>
        </h2>
        <div className="bo-box-actions">
          <ChooseTemplate path={path} className="bo-text-button">
            Choose another
          </ChooseTemplate>
          <Link
            to={path}
            className="bo-text-button"
            onClick={() => expectNewPage()}
          >
            Start without
          </Link>
        </div>
      </div>
      <div className="bo-box-body bo-template-body">
        {props.isGone && (
          <p className="bo-warning" role="status">
            Someone just deleted this template, so nothing can be made from it.
          </p>
        )}
        {follows !== null && (
          <div>
            <label className="bo-check">
              <input
                type="checkbox"
                checked={follows}
                aria-describedby={id}
                onChange={(event) => props.onFollow(event.target.checked)}
              />
              Follow this template
            </label>
            <p id={id} className="bo-hint">
              {follows
                ? "Each new task uses the template as it is by then. To change what it says, change the template."
                : "It starts out with this text, for you to change, and with the files the template has now. Later changes to the template don’t reach it."}
            </p>
          </div>
        )}
        {follows && (
          <div
            className="bo-file-view"
            tabIndex={0}
            role="group"
            aria-label="What each task says"
          >
            {description.trim() ? (
              <Markdown text={description} />
            ) : (
              <p className="bo-muted">No description.</p>
            )}
          </div>
        )}
        {follows && <Labels labels={labels} />}
        {files.length > 0 && (
          <p className="bo-muted">
            Starts from {files.map((file) => file.name).join(", ")}
          </p>
        )}
        {needs.length > 0 && (
          <p className="bo-muted">Needs: {needs.join(" · ")}</p>
        )}
        {follows === null && (
          <p className="bo-muted">
            Change what you like. The template stays as it is.
          </p>
        )}
      </div>
    </section>
  );
}

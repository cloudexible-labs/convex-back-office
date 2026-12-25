import { useMutation } from "convex/react";
import { useId, useRef, type FormEvent } from "react";
import type { Status } from "../shared.js";
import { changeLabels, splitLabels } from "./columns.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import {
  AssigneeSelect,
  Field,
  LabelsField,
  MarkdownField,
  StatusSelect,
} from "./fields.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { useSubmit } from "./forms.js";
import { Button, ErrorNote, PageHeading } from "./ui.js";

const EMPTY = {
  title: "",
  description: "",
  status: "open" as Status,
  assigneeId: null as string | null,
  labels: [] as string[],
};

export function NewTask() {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const create = useMutation(api.createTask);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft("new task", EMPTY);
  const task = draft.value;
  const change = (fields: Partial<typeof EMPTY>) =>
    draft.change({ ...task, ...fields });
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useDocumentTitle("New task");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = new FormData(event.currentTarget).get("label");
    const add = splitLabels(String(typed ?? ""));
    const labels = changeLabels(task.labels, { add, remove: [] });
    void submit(async () => {
      const { number } = await create({ ...task, labels });
      draft.discard();
      announce(`Created #${number}.`);
      // Not when they went to another page while it was being saved.
      if (!form.current) return;
      // Replaced, so Back goes to the board and not to an empty form.
      navigate(href(`/tasks/${number}`), { replace: true });
    });
  }

  return (
    <form ref={form} className="bo-new-task bo-form" onSubmit={onSubmit}>
      <PageHeading>New task</PageHeading>
      <Field id={`${id}-title`} label="Title">
        <input
          id={`${id}-title`}
          className="bo-input"
          value={task.title}
          required
          autoComplete="off"
          onChange={(event) => change({ title: event.target.value })}
        />
      </Field>
      <MarkdownField
        id={`${id}-description`}
        label="Description"
        rows={8}
        value={task.description}
        onChange={(description) => change({ description })}
      />
      <div className="bo-field-row">
        <Field id={`${id}-status`} label="Status">
          <StatusSelect
            id={`${id}-status`}
            value={task.status}
            onChange={(status) => change({ status })}
          />
        </Field>
        <Field id={`${id}-assignee`} label="Assignee">
          <AssigneeSelect
            id={`${id}-assignee`}
            value={task.assigneeId}
            onChange={(assigneeId) => change({ assigneeId })}
          />
        </Field>
        <Field id={`${id}-labels`} label="Labels">
          <LabelsField
            id={`${id}-labels`}
            name="label"
            labels={task.labels}
            onChange={async (labels) => {
              change({ labels: changeLabels(task.labels, labels) });
              return true;
            }}
          />
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <Button
          type="submit"
          className="bo-button bo-button-primary"
          inactive={pending}
        >
          {pending ? "Creating…" : "Create task"}
        </Button>
        <Link to="" className="bo-button" onClick={() => draft.discard()}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

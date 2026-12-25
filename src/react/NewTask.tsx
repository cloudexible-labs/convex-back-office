import { useMutation } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import type { Status } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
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
import { ErrorNote, PageHeading } from "./ui.js";

export function NewTask() {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const create = useMutation(api.createTask);
  const { pending, error, submit } = useSubmit();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Status>("open");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [labels, setLabels] = useState<string[]>([]);
  const id = useId();
  useDocumentTitle("New task");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typedLabel = new FormData(event.currentTarget).get("label");
    void submit(async () => {
      const { number } = await create({
        title,
        description,
        status,
        assigneeId,
        // Blank and repeated labels are dropped when it's saved.
        labels: [...labels, String(typedLabel ?? "")],
      });
      announce(`Created #${number}.`);
      // Replaced, so Back goes to the board and not to an empty form.
      navigate(href(`/tasks/${number}`), { replace: true });
    });
  }

  return (
    <form className="bo-new-task bo-form" onSubmit={onSubmit}>
      <PageHeading>New task</PageHeading>
      <Field id={`${id}-title`} label="Title">
        <input
          id={`${id}-title`}
          className="bo-input"
          value={title}
          required
          autoComplete="off"
          onChange={(event) => setTitle(event.target.value)}
        />
      </Field>
      <MarkdownField
        id={`${id}-description`}
        label="Description"
        rows={8}
        value={description}
        onChange={setDescription}
      />
      <div className="bo-field-row">
        <Field id={`${id}-status`} label="Status">
          <StatusSelect
            id={`${id}-status`}
            value={status}
            onChange={setStatus}
          />
        </Field>
        <Field id={`${id}-assignee`} label="Assignee">
          <AssigneeSelect
            id={`${id}-assignee`}
            value={assigneeId}
            onChange={setAssigneeId}
          />
        </Field>
        <Field id={`${id}-labels`} label="Labels">
          <LabelsField
            id={`${id}-labels`}
            name="label"
            labels={labels}
            onChange={async (next) => {
              setLabels(next);
              return true;
            }}
          />
        </Field>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <button
          type="submit"
          className="bo-button bo-button-primary"
          disabled={pending}
        >
          {pending ? "Creating…" : "Create task"}
        </button>
        <Link to="" className="bo-button">
          Cancel
        </Link>
      </div>
    </form>
  );
}

import { useMutation, usePaginatedQuery } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import { LIMITS, type Task } from "../shared.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { useSubmit } from "./forms.js";
import { navigate, useRouter } from "./routes.js";
import { NeedsField, SummaryField } from "./TemplateFields.js";
import { linesOf } from "./templateWords.js";
import { Button, Dialog, ErrorNote } from "./ui.js";

/** On a task, to do the same kind of work again later. */
export function SaveAsTemplate({ task }: { task: Task }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="bo-button"
        onClick={() => setIsOpen(true)}
      >
        Save as a template
      </button>
      {isOpen && <SaveDialog task={task} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function SaveDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const create = useMutation(api.createTemplate);
  const { pending, error, submit } = useSubmit();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listFiles,
    { taskId: task.id },
    { initialNumItems: LIMITS.page },
  );
  const starting = task.startingFiles.map(({ name, version }) => ({
    id: version.id,
    name,
    about: "It started from this",
  }));
  const files = [
    ...starting,
    ...results
      .filter(({ version }) => !starting.some(({ id }) => id === version.id))
      .map(({ name, version }) => ({
        id: version.id,
        name,
        about: `On this task, version ${version.number}`,
      })),
  ];
  const [title, setTitle] = useState(task.title);
  const [summary, setSummary] = useState("");
  const [needs, setNeeds] = useState("");
  const [chosen, setChosen] = useState(starting.map((file) => file.id));
  const id = useId();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const versionIds = files
      .map((file) => file.id)
      .filter((versionId) => chosen.includes(versionId));
    const isUnchanged =
      versionIds.join() === starting.map((file) => file.id).join();
    void submit(async () => {
      const templateId = await create({
        taskId: task.id,
        title,
        summary,
        needs: linesOf(needs),
        // Left out, they keep the names they had, which the text may mention.
        versionIds: isUnchanged ? undefined : versionIds,
      });
      announce(`Saved #${task.number} as a template.`);
      navigate(href(`/templates/${templateId}`));
    });
  }

  return (
    <Dialog title={`Save #${task.number} as a template`} onClose={onClose}>
      <p className="bo-muted">
        It gets the description and labels of this task
        {task.scheduleId && ", and when it repeats"}. You can change all of it
        next. The task stays as it is.
      </p>
      <form className="bo-form" onSubmit={onSubmit}>
        <Field id={`${id}-title`} label="Title">
          <input
            id={`${id}-title`}
            className="bo-input"
            value={title}
            required
            maxLength={LIMITS.title}
            autoComplete="off"
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>
        <SummaryField id={id} value={summary} onChange={setSummary} />
        <NeedsField id={id} value={needs} onChange={setNeeds} />
        {files.length > 0 && (
          <fieldset className="bo-choose-files">
            <legend className="bo-field-label">Files to copy into it</legend>
            {files.map((file) => (
              <label key={file.id} className="bo-check">
                <input
                  type="checkbox"
                  checked={chosen.includes(file.id)}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, file.id]
                        : chosen.filter((other) => other !== file.id),
                    )
                  }
                />
                <span>
                  {file.name} <span className="bo-hint">{file.about}</span>
                </span>
              </label>
            ))}
            {status === "CanLoadMore" && (
              <button
                type="button"
                className="bo-text-button"
                onClick={() => loadMore(LIMITS.page)}
              >
                Show more files
              </button>
            )}
          </fieldset>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="bo-actions">
          <Button
            type="submit"
            className="bo-button bo-button-primary"
            inactive={pending}
          >
            {pending ? "Saving…" : "Save as a template"}
          </Button>
          <button type="button" className="bo-button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

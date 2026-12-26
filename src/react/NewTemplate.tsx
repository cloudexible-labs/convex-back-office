import { useMutation } from "convex/react";
import { useId, useRef, type FormEvent } from "react";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { labelsIn, useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { TemplateFields } from "./TemplateFields.js";
import { EMPTY, toContent, toTemplateDraft } from "./templateWords.js";
import { Button, ErrorNote, PageHeading } from "./ui.js";

export function NewTemplate() {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const create = useMutation(api.createTemplate);
  const { pending, error, submit } = useSubmit();
  const draft = useDraft("new template", toTemplateDraft(EMPTY));
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  useDocumentTitle("New template");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = labelsIn(event.currentTarget, draft.value.labels);
    void submit(async () => {
      const templateId = await create({
        ...toContent(draft.value),
        labels,
      });
      announce("Created the template.");
      draft.discard();
      // Not when they went to another page while it was being saved.
      if (!form.current) return;
      // Replaced, so Back doesn't go to an empty form.
      navigate(href(`/templates/${templateId}`), { replace: true });
    });
  }

  return (
    <form ref={form} className="bo-new-task bo-form" onSubmit={onSubmit}>
      <PageHeading>New template</PageHeading>
      <TemplateFields
        id={id}
        value={draft.value}
        onChange={(change) => draft.change({ ...draft.value, ...change })}
      />
      <p className="bo-hint">
        Files to start from, such as a layout, are added on its own page once it
        is created.
      </p>
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <Button
          type="submit"
          className="bo-button bo-button-primary"
          inactive={pending}
        >
          {pending ? "Creating…" : "Create template"}
        </Button>
        <Link
          to="/templates"
          className="bo-button"
          onClick={() => draft.discard()}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}

import { useMutation, useQuery } from "convex/react";
import { useId, useRef, useState, type FormEvent } from "react";
import type { LibraryFile, Template } from "../shared.js";
import { FilePicker, UploadList } from "./AddFiles.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useDraft } from "./drafts.js";
import { useFileDrop, usePaste } from "./drops.js";
import { ChangedMeanwhile, EditButton, FormActions } from "./editing.js";
import { FileBox } from "./FileBox.js";
import { useFocusNext } from "./focus.js";
import { changedFields, labelsIn, useEditing, useSubmit } from "./forms.js";
import { Markdown } from "./Markdown.js";
import { NotFound } from "./NotFound.js";
import { Link } from "./router.js";
import { navigate, useRouter } from "./routes.js";
import { ScheduleRows } from "./Schedules.js";
import { TemplateFields } from "./TemplateFields.js";
import {
  suggestionWords,
  templateEffects,
  toContent,
  toTemplateDraft,
  type TemplateContent,
} from "./templateWords.js";
import {
  Button,
  ConfirmDialog,
  ErrorNote,
  Labels,
  Loading,
  OutLink,
  PageHeading,
  PersonName,
  TimeAgo,
} from "./ui.js";
import { useUploads, type Uploads } from "./uploads.js";

export function TemplatePage({ id }: { id: string }) {
  const { api } = useStaff();
  const template = useQuery(api.getTemplate, { templateId: id });
  if (template === undefined) return <Loading />;
  if (template === null) {
    return (
      <NotFound
        title="There is no such template"
        link={
          <Link to="/templates" className="bo-button">
            Go to the templates
          </Link>
        }
      >
        It may have been deleted. Its files are still in the library.
      </NotFound>
    );
  }
  return <LoadedTemplate template={template} />;
}

function LoadedTemplate({ template }: { template: Template }) {
  const { api, announce } = useStaff();
  const container = useRef<HTMLElement>(null);
  const draftName = `template ${template.id}`;
  const { isEditing, isResumed, setIsEditing, button } = useEditing(draftName);
  const addFile = useMutation(api.addFile);
  const uploads = useUploads(draftName, async (uploadId, file) => {
    await addFile({ uploadId, templateId: template.id });
    announce(`Added ${file.name} to the template.`);
  });
  const { isOver, dropProps } = useFileDrop(uploads.add);
  usePaste(container, uploads.add);
  useDocumentTitle(template.title);

  if (isEditing) {
    return (
      <EditTemplate
        template={template}
        draftName={draftName}
        autoFocus={!isResumed}
        onDone={() => setIsEditing(false)}
      />
    );
  }
  return (
    <article
      ref={container}
      className="bo-task bo-drop"
      data-drop={isOver || undefined}
      {...dropProps}
    >
      <header className="bo-task-head">
        <PageHeading>{template.title}</PageHeading>
        <EditButton
          ref={button}
          label="Edit template"
          onClick={() => setIsEditing(true)}
        />
      </header>
      {template.summary && <p>{template.summary}</p>}
      <div className="bo-task-body">
        <Details template={template} />
        <div className="bo-task-main">
          <section className="bo-box">
            <div className="bo-box-head">
              <h2 className="bo-box-title">Description</h2>
            </div>
            <div className="bo-box-body">
              {template.description.trim() ? (
                <Markdown text={template.description} />
              ) : (
                <p className="bo-muted">No description.</p>
              )}
            </div>
          </section>
          <Files template={template} uploads={uploads} />
          <section className="bo-activity">
            <h2 className="bo-subheading">Schedules that follow it</h2>
            {template.schedules.length > 0 ? (
              <ScheduleRows schedules={template.schedules} hidesTemplate />
            ) : (
              <p className="bo-hint">
                None. A repeating task made from this template follows it, so it
                changes along.
              </p>
            )}
          </section>
        </div>
      </div>
      {isOver && <p className="bo-floating">Drop to add to this template</p>}
    </article>
  );
}

function Details({ template }: { template: Template }) {
  const { source } = template;
  return (
    <section className="bo-details" aria-label="Details">
      <div className="bo-field bo-field-wide">
        <div className="bo-actions">
          <Link
            to={`/tasks/new?template=${template.id}`}
            className="bo-button bo-button-primary"
          >
            Use this template
          </Link>
        </div>
        <p className="bo-hint">For one task, or one that repeats.</p>
      </div>
      <AboutTemplate template={template} />
      <div className="bo-field">
        <h2 className="bo-field-label">Added by</h2>
        <PersonName person={template.createdBy} />
        <p className="bo-hint">
          <TimeAgo at={template.createdAt} />
          {source && (
            <>
              , as a copy from{" "}
              <OutLink href={source.url}>{source.repository}</OutLink>
            </>
          )}
        </p>
      </div>
      <div className="bo-field bo-field-wide">
        <DeleteTemplate template={template} />
      </div>
    </section>
  );
}

/** What to know before using one, for public ones too. */
export function AboutTemplate(props: {
  template: Pick<Template, "schedule" | "needs" | "labels">;
}) {
  const { schedule, needs, labels } = props.template;
  return (
    <>
      <div className="bo-field">
        <h2 className="bo-field-label">Suggested schedule</h2>
        {schedule ? (
          <p>{suggestionWords(schedule)}</p>
        ) : (
          <p className="bo-muted">None</p>
        )}
      </div>
      <div className="bo-field">
        <h2 className="bo-field-label">Needs</h2>
        {needs.length > 0 ? (
          <ul className="bo-needs">
            {needs.map((need) => (
              <li key={need}>{need}</li>
            ))}
          </ul>
        ) : (
          <p className="bo-muted">Nothing special</p>
        )}
      </div>
      {labels.length > 0 && (
        <div className="bo-field">
          <h2 className="bo-field-label">Labels</h2>
          <Labels labels={labels} />
        </div>
      )}
    </>
  );
}

function Files(props: { template: Template; uploads: Uploads }) {
  const { template, uploads } = props;
  const { files, schedules } = template;
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  return (
    <section ref={container} className="bo-files">
      <div className="bo-page-head">
        <h2 className="bo-subheading">Files to start from</h2>
        <FilePicker multiple onPick={uploads.add}>
          Add files
        </FilePicker>
      </div>
      <UploadList uploads={uploads} />
      {files.length > 0 ? (
        <>
          <p className="bo-hint">
            {schedules.length > 0
              ? "New tasks get the latest versions, and so do the next tasks of the schedules below, until someone has touched those."
              : "New tasks get the latest versions."}
          </p>
          <ul className="bo-file-list">
            {files.map((file) => (
              <FileBox key={file.id} file={file} startsOpen={false}>
                <TakeOff
                  file={file}
                  onTakeOff={() => focusNext("[data-file-picker]")}
                />
              </FileBox>
            ))}
          </ul>
        </>
      ) : (
        uploads.list.length === 0 && (
          <p className="bo-hint">
            None yet. Add a layout or a document that each task starts from. You
            can also drop files on this page, or paste them.
          </p>
        )
      )}
    </section>
  );
}

function TakeOff(props: { file: LibraryFile; onTakeOff: () => void }) {
  const { file } = props;
  const { api, announce } = useStaff();
  const move = useMutation(api.moveFile);
  const { pending, error, submit } = useSubmit();
  return (
    <>
      <Button
        className="bo-text-button"
        aria-label={`Take ${file.name} off this template`}
        inactive={pending}
        onClick={() => {
          props.onTakeOff();
          void submit(async () => {
            await move({ fileId: file.id, taskId: null });
            announce(`Took ${file.name} off. It is still in the library.`);
          });
        }}
      >
        Take it off
      </Button>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

function DeleteTemplate({ template }: { template: Template }) {
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const remove = useMutation(api.deleteTemplate);
  const { pending, error, submit } = useSubmit();
  const [isDeleting, setIsDeleting] = useState(false);
  const { files, schedules } = template;
  return (
    <>
      <div className="bo-actions">
        <button
          type="button"
          className="bo-button bo-button-danger"
          onClick={() => setIsDeleting(true)}
        >
          Delete template
        </button>
      </div>
      {isDeleting && (
        <ConfirmDialog
          title="Delete this template?"
          action="Delete"
          pending={pending}
          error={error}
          onConfirm={() =>
            void submit(async () => {
              await remove({ templateId: template.id });
              announce(`Deleted ${template.title}.`);
              navigate(href("/templates"), { replace: true });
            })
          }
          onClose={() => setIsDeleting(false)}
        >
          It goes for good.
          {schedules.length > 0 &&
            (schedules.length === 1
              ? " The schedule that follows it goes on, with the text and files it has now."
              : ` The ${schedules.length} schedules that follow it go on, with the text and files they have now.`)}{" "}
          Tasks made from it stay as they are.
          {files.length > 0 &&
            (files.length === 1
              ? " Its file stays in the library."
              : ` Its ${files.length} files stay in the library.`)}
        </ConfirmDialog>
      )}
    </>
  );
}

function EditTemplate(props: {
  template: Template;
  draftName: string;
  autoFocus: boolean;
  onDone: () => void;
}) {
  const { template } = props;
  const { api, announce } = useStaff();
  const update = useMutation(api.updateTemplate);
  const { pending, error, submit } = useSubmit();
  const current = toTemplateDraft(template);
  const draft = useDraft(props.draftName, { original: current, edit: current });
  const { original, edit } = draft.value;
  const id = useId();
  const changes = (to: TemplateContent) =>
    changedFields(toContent(original), to);
  const mine = changes(toContent(edit));
  const theirs = Object.keys(changes(toContent(current)));

  function close() {
    draft.discard();
    props.onDone();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = labelsIn(event.currentTarget, edit.labels);
    const changed = changes({ ...toContent(edit), labels });
    if (Object.keys(changed).length === 0) return close();
    const change = { templateId: template.id, ...changed };
    if (!(await submit(() => update(change)))) return;
    announce("Saved the template.");
    close();
  }

  return (
    <form
      className="bo-new-task bo-form"
      onSubmit={(event) => void onSubmit(event)}
    >
      <h1 className="bo-heading">Edit template</h1>
      <TemplateFields
        id={id}
        value={edit}
        autoFocus={props.autoFocus}
        onChange={(change) =>
          draft.change({ original, edit: { ...edit, ...change } })
        }
      />
      <section className="bo-effects" aria-label="What saving does">
        <h2 className="bo-field-label">What saving does</h2>
        <ul role="status">
          {templateEffects(mine, template.schedules.length).map((effect) => (
            <li key={effect}>{effect}</li>
          ))}
        </ul>
      </section>
      {!pending && Object.keys(mine).some((name) => theirs.includes(name)) && (
        <ChangedMeanwhile what="template" />
      )}
      <ErrorNote>{error}</ErrorNote>
      <FormActions pending={pending} onCancel={close} />
    </form>
  );
}

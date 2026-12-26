import { useQuery } from "convex/react";
import { useId, useState } from "react";
import type { TemplateCard } from "../shared.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { Link } from "./router.js";
import { expectNewPage, navigate, useRouter } from "./routes.js";
import { matchesText, suggestionWords } from "./templateWords.js";
import { Button, Dialog, Loading } from "./ui.js";

/** A button on a form for a new task, to begin with what a template says. */
export function ChooseTemplate(props: {
  /** Of the form. It gets the template in its address. */
  path: string;
  className: string;
  children: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={props.className}
        onClick={() => setIsOpen(true)}
      >
        {props.children}
      </button>
      {isOpen && (
        <TemplateDialog path={props.path} onClose={() => setIsOpen(false)} />
      )}
    </>
  );
}

function TemplateDialog(props: { path: string; onClose: () => void }) {
  const { href } = useRouter();
  return (
    <Dialog title="Start from a template" onClose={props.onClose}>
      <TemplateChoices
        onChoose={(template) => {
          props.onClose();
          // The form starts again, at the same address.
          expectNewPage();
          navigate(href(`${props.path}?template=${template.id}`), {
            replace: true,
          });
        }}
      />
      <div className="bo-actions">
        <Link to="/templates" className="bo-button">
          See all, also public ones
        </Link>
        <button type="button" className="bo-button" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

/** Your templates in a dialog, to find one and press it. */
export function TemplateChoices(props: {
  /** One to leave out. */
  exceptId?: string;
  inactive?: boolean;
  onChoose: (template: TemplateCard) => void;
}) {
  const { api } = useStaff();
  const templates = useQuery(api.listTemplates, {})?.filter(
    (one) => one.id !== props.exceptId,
  );
  const [text, setText] = useState("");
  const found = templates?.filter((one) => matchesText(one, text));
  const id = useId();
  return (
    <>
      {!found && <Loading />}
      {templates?.length === 0 && (
        <p className="bo-muted">
          {props.exceptId
            ? "There are no other templates."
            : "There are no templates yet. You can copy a public one or write your own."}
        </p>
      )}
      {templates && templates.length > 0 && (
        <Field id={id} label="Find a template">
          <input
            id={id}
            type="search"
            className="bo-input"
            value={text}
            autoComplete="off"
            autoFocus
            onChange={(event) => setText(event.target.value)}
          />
          <div role="status">
            {found?.length === 0 && (
              <p className="bo-hint">No templates match.</p>
            )}
          </div>
        </Field>
      )}
      {found && found.length > 0 && (
        <ul className="bo-rows bo-choices">
          {found.map((template) => (
            <li key={template.id}>
              <Button
                className="bo-choice"
                inactive={props.inactive}
                onClick={() => props.onChoose(template)}
              >
                <span>{template.title}</span>
                <span className="bo-hint">
                  {template.summary ||
                    (template.schedule && suggestionWords(template.schedule))}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

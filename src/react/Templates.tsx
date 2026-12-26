import { useQuery } from "convex/react";
import { useId, useRef, type ReactNode } from "react";
import type { PublicTemplates, TemplateCard } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { useFocusNext } from "./focus.js";
import { addressOf, usePublicTemplates } from "./publicTemplates.js";
import { Link } from "./router.js";
import { useSearchText } from "./searchText.js";
import { matchesText, suggestedDays } from "./templateWords.js";
import {
  Button,
  Labels,
  Loading,
  OutLink,
  PageHeading,
  TimeAgo,
} from "./ui.js";

/** Those of this Back Office, and then the public ones to copy. */
export function Templates() {
  const { api } = useStaff();
  const templates = useQuery(api.listTemplates, {});
  const { text, type } = useSearchText("/templates", "find");
  const id = useId();
  useDocumentTitle("Templates");
  const found = templates?.filter((one) => matchesText(one, text));

  return (
    <div className="bo-page bo-page-wide">
      <div className="bo-page-head">
        <PageHeading>Templates</PageHeading>
        <Link to="/templates/new" className="bo-button">
          New template
        </Link>
      </div>
      <p className="bo-muted">
        Work that comes up more than once: what to do, what it takes, and files
        to start from.
      </p>
      <div className="bo-filters" role="search" aria-label="Templates">
        <div className="bo-filter">
          <label htmlFor={id}>Find</label>
          <input
            id={id}
            type="search"
            className="bo-input"
            value={text}
            autoComplete="off"
            onChange={(event) => type(event.target.value)}
          />
        </div>
      </div>
      <section className="bo-section">
        <h2 className="bo-subheading">Your templates</h2>
        {!found && <Loading />}
        {found?.length === 0 && (
          <p className="bo-muted">
            {templates?.length === 0
              ? "None yet. Copy a public one, write your own, or save a task as a template on its page."
              : "None of your templates match."}
          </p>
        )}
        {found && found.length > 0 && (
          <ul className="bo-rows">
            {found.map((template) => (
              <TemplateRow
                key={template.id}
                to={`/templates/${template.id}`}
                template={template}
              />
            ))}
          </ul>
        )}
      </section>
      <PublicSection text={text} own={templates ?? []} />
    </div>
  );
}

function PublicSection({ text, own }: { text: string; own: TemplateCard[] }) {
  const { list, problem, triedAt, isLoading, isRefreshing, load } =
    usePublicTemplates();
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  if (list?.repository === null) {
    return (
      <p className="bo-apart bo-hint">
        This app has public templates turned off.
      </p>
    );
  }
  const found = list?.templates.filter((one) => matchesText(one, text)) ?? [];
  const copied = new Set(own.map((template) => template.source?.url));
  return (
    <section ref={container} className="bo-section bo-apart">
      <h2 className="bo-subheading">Public templates</h2>
      {list?.repository && (
        <p className="bo-muted">
          From{" "}
          <OutLink href={addressOf(list.repository)}>{list.repository}</OutLink>
          . Using one makes a copy that is yours to change.
          {list.loadedAt !== null && (
            <>
              {" "}
              Loaded <TimeAgo at={list.loadedAt} />.
            </>
          )}
        </p>
      )}
      {isLoading && <Loading />}
      {!isLoading && problem && (
        <div className="bo-warning bo-actions" role="status">
          <p>
            {problem}
            {list &&
              list.templates.length > 0 &&
              " These are from before that."}
            <Tried at={triedAt} />
          </p>
          <Button
            className="bo-button"
            inactive={isRefreshing}
            onClick={() => {
              focusNext("a.bo-row-title");
              load();
            }}
          >
            {isRefreshing ? "Trying…" : "Try again"}
          </Button>
        </div>
      )}
      {list && found.length > 0 && (
        <ul className="bo-rows">
          {found.map((template) => (
            <TemplateRow
              key={template.id}
              to={`/templates/public/${template.id}`}
              template={template}
            >
              {copied.has(template.url) && <span>You have a copy</span>}
              {template.files.length > 0 && (
                <span>
                  {template.files.length === 1
                    ? "1 file"
                    : `${template.files.length} files`}
                </span>
              )}
            </TemplateRow>
          ))}
        </ul>
      )}
      {list && list.loadedAt !== null && found.length === 0 && (
        <p className="bo-muted">
          {list.templates.length === 0
            ? "There are none in this repository."
            : "No public templates match."}
        </p>
      )}
      {list && list.leftOut > 0 && (
        <p className="bo-hint">
          {list.leftOut === 1
            ? "One more is left out, because something about it isn’t right."
            : `${list.leftOut} more are left out, because something about them isn’t right.`}
        </p>
      )}
    </section>
  );
}

/** Why pressing "Try again" twice in a row changes nothing. */
export function Tried({ at }: { at: number | null }) {
  if (at === null) return null;
  return (
    <>
      {" "}
      Last tried <TimeAgo at={at} />, and once a minute at most.
    </>
  );
}

function TemplateRow(props: {
  to: string;
  template: TemplateCard | PublicTemplates["templates"][number];
  /** More about it, in small. */
  children?: ReactNode;
}) {
  const { title, summary, labels, needs, schedule } = props.template;
  return (
    <li className="bo-row bo-template-row">
      <div className="bo-row-main">
        <div className="bo-template-title">
          <Link to={props.to} className="bo-row-title">
            {title}
          </Link>
          <Labels labels={labels} />
          <span className="bo-row-meta">{props.children}</span>
        </div>
        {summary && <p>{summary}</p>}
      </div>
      <p className="bo-template-when">
        {schedule ? suggestedDays(schedule) : "When you need it"}
      </p>
      <p className="bo-template-needs">
        {needs.length > 0 && (
          <>
            <span className="bo-muted">Needs:</span> {needs.join(" · ")}
          </>
        )}
      </p>
    </li>
  );
}

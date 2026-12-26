import { useMutation, useQuery } from "convex/react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { FileType, PublicTemplate } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { FileView } from "./FilePreview.js";
import { TYPE_NAMES, formatSize } from "./fileWords.js";
import { useSubmit } from "./forms.js";
import { NotFound } from "./NotFound.js";
import { usePublicTemplates } from "./publicTemplates.js";
import { Link } from "./router.js";
import { expectNewPage, navigate, useRouter } from "./routes.js";
import { AboutTemplate } from "./TemplatePage.js";
import { Tried } from "./Templates.js";
import {
  Button,
  ErrorNote,
  Loading,
  OutLink,
  Notice,
  PageHeading,
} from "./ui.js";

/** All of a public template, to read before it is copied. */
export function PublicTemplatePage({ id }: { id: string }) {
  const { api } = useStaff();
  const latest = useQuery(api.getPublicTemplate, { id });
  const { list, problem, triedAt, isLoading, isRefreshing, load } =
    usePublicTemplates();
  // Stays the one they are reading when another comes. Only that can be copied.
  const [shown, setShown] = useState<PublicTemplate | null>(null);
  if (latest && !shown) setShown(latest);
  if (shown) {
    return (
      <Reading
        template={shown}
        latest={latest}
        repository={list?.repository}
        onShowLatest={() => latest && setShown(latest)}
      />
    );
  }
  if (latest === undefined || isLoading) return <Loading />;
  const link = (
    <Link to="/templates" className="bo-button">
      Go to the templates
    </Link>
  );
  if (list?.repository === null) {
    return (
      <NotFound title="Public templates are turned off" link={link}>
        Whoever set up this Back Office chose to leave them out.
      </NotFound>
    );
  }
  if (problem) {
    return (
      <Notice title="This template can’t be shown now">
        <p>
          {problem}
          <Tried at={triedAt} />
        </p>
        <div className="bo-actions">
          <Button
            className="bo-button"
            inactive={isRefreshing}
            onClick={() => {
              expectNewPage();
              load();
            }}
          >
            {isRefreshing ? "Trying…" : "Try again"}
          </Button>
          {link}
        </div>
      </Notice>
    );
  }
  return (
    <NotFound title="There is no such public template" link={link}>
      It may have been taken out, or the link is mistyped.
    </NotFound>
  );
}

function Reading(props: {
  template: PublicTemplate;
  latest: PublicTemplate | null | undefined;
  repository: string | null | undefined;
  onShowLatest: () => void;
}) {
  const { template, latest, repository } = props;
  const container = useRef<HTMLElement>(null);
  const isGone = latest === null;
  const isOld = isGone || (latest && latest.sha256 !== template.sha256);
  useDocumentTitle(template.title);
  return (
    <article ref={container} className="bo-task">
      <PageHeading>{template.title}</PageHeading>
      <p>{template.summary}</p>
      <p className="bo-banner">
        This is a public template
        {repository && ` from ${repository}`}. An agent does what it says, with
        your access, so read all of it before you use it.
      </p>
      {isOld && (
        <div className="bo-warning bo-actions" role="status">
          <p>
            {isGone
              ? "This template was just taken out, so it can’t be copied any more."
              : "This template has just changed. Read the new one before you use it."}
          </p>
          {!isGone && (
            <button
              type="button"
              className="bo-button"
              onClick={() => {
                // This button goes away.
                container.current?.querySelector("h1")?.focus();
                props.onShowLatest();
              }}
            >
              Show the new one
            </button>
          )}
        </div>
      )}
      <div className="bo-task-body">
        <section className="bo-details" aria-label="Details">
          <UseIt template={template} isOld={Boolean(isOld)} />
          <AboutTemplate template={template} />
          <div className="bo-field">
            <h2 className="bo-field-label">Source</h2>
            <p>
              <OutLink href={template.url}>
                {template.url.startsWith("https://github.com/")
                  ? "See it on GitHub"
                  : "See where it comes from"}
              </OutLink>
            </p>
          </div>
        </section>
        <div className="bo-task-main">
          <p className="bo-hint">
            This is the exact text. A preview looks better, but can leave things
            out.
          </p>
          <TextBox
            title="Description"
            type="markdown"
            text={template.description}
          />
          {template.files.length > 0 && (
            <section className="bo-files">
              <h2 className="bo-subheading">Files to start from</h2>
              {template.files.map((file) => (
                <TextBox
                  key={file.name}
                  title={file.name}
                  type={file.type}
                  text={file.content}
                  isFile
                >
                  <span className="bo-file-type">
                    {TYPE_NAMES[file.type]}, {formatSize(file.size)}
                  </span>
                </TextBox>
              ))}
            </section>
          )}
        </div>
      </div>
    </article>
  );
}

function UseIt(props: { template: PublicTemplate; isOld: boolean }) {
  const { template, isOld } = props;
  const { api, announce } = useStaff();
  const { href } = useRouter();
  const copy = useMutation(api.copyPublicTemplate);
  const { pending, error, submit } = useSubmit();
  const own = useQuery(api.listTemplates, {})?.find(
    ({ source }) => source?.url === template.url,
  );
  const container = useRef<HTMLDivElement>(null);

  const onCopy = (pathOf: (id: string) => string) =>
    void submit(async () => {
      const { id, sha256 } = template;
      const path = pathOf(await copy({ id, sha256 }));
      announce(`Copied ${template.title}.`);
      // Not when they went to another page while it was being copied.
      if (container.current) navigate(href(path));
    });

  return (
    <div ref={container} className="bo-field bo-field-wide">
      <div className="bo-actions">
        <Button
          className="bo-button bo-button-primary"
          inactive={pending || isOld}
          onClick={() => onCopy((id) => `/tasks/new?template=${id}`)}
        >
          Copy and use it
        </Button>
        <Button
          className="bo-button"
          inactive={pending || isOld}
          onClick={() => onCopy((id) => `/templates/${id}`)}
        >
          Only copy it
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <p className="bo-hint">
        The copy is yours to change. Later changes to this one don’t reach it.
      </p>
      {own && (
        <p className="bo-hint">
          You have a copy already:{" "}
          <Link to={`/templates/${own.id}`}>{own.title}</Link>
        </p>
      )}
    </div>
  );
}

/** The text itself, and on request how it looks. */
function TextBox(props: {
  title: string;
  type: FileType;
  text: string;
  /** Files can be long, so they scroll in place. */
  isFile?: boolean;
  /** More about it, next to its title. */
  children?: ReactNode;
}) {
  const { title, type, text, isFile = false } = props;
  const [isPreview, setIsPreview] = useState(false);
  const [showPictures, setShowPictures] = useState(false);
  const content = useMemo(
    () => ({
      canShow: true,
      isLoading: false,
      error: null,
      retry: () => {},
      file: {
        fileName: title,
        type,
        contentType: "text/plain; charset=utf-8",
        content: new TextEncoder().encode(text).buffer,
      },
    }),
    [title, type, text],
  );
  const canPreview = type === "html" || type === "markdown";
  const Title = isFile ? "h3" : "h2";
  return (
    <section className="bo-box">
      <div className="bo-box-head">
        <Title className="bo-box-title">{title}</Title>
        {props.children}
        {canPreview && (
          <button
            type="button"
            className="bo-text-button"
            aria-label={`Preview ${title}`}
            aria-pressed={isPreview}
            onClick={() => setIsPreview(!isPreview)}
          >
            Preview
          </button>
        )}
      </div>
      <div className="bo-box-body">
        {isPreview ? (
          <FileView
            title={title}
            content={content}
            isFull={false}
            showPictures={showPictures}
            onShowPictures={() => setShowPictures(true)}
          />
        ) : isFile ? (
          // Focusable, so the arrow keys can scroll it.
          <div
            className="bo-file-view"
            tabIndex={0}
            role="group"
            aria-label={title}
          >
            <pre className="bo-plain-text">{text}</pre>
          </div>
        ) : (
          <pre className="bo-plain-text">{text}</pre>
        )}
      </div>
    </section>
  );
}

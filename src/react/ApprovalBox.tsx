import { useMutation } from "convex/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { LibraryFile, Task, TimelineEntry } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useStaff } from "./context.js";
import { useContent } from "./fileData.js";
import { FilePreview } from "./FilePreview.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { Button, ErrorNote, TimeAgo, ViaAgent } from "./ui.js";

/**
 * The request to approve a file on this task, if there is one. When someone else
 * ends it while it is on screen, this says so first. So nobody takes another
 * request for the one they were reading, or thinks that they approved it.
 */
export function Approval(props: {
  task: Task;
  /** The latest of what happened to it, newest first. */
  entries: TimelineEntry[];
  /** Called right before it goes away, with a selector for what to focus. */
  onDone: (next: string) => void;
}) {
  const { task, entries, onDone } = props;
  const { me } = useStaff();
  const answering = useSubmit();
  const hadFocus = useRef(false);
  const onLeave = useCallback((hasFocus: boolean) => {
    hadFocus.current = hasFocus;
  }, []);

  const waiting = task.awaitingApproval;
  const [shown, setShown] = useState(waiting);
  const isSame = requestOf(waiting) === requestOf(shown);
  // An answer that is on its way may be what ended it.
  const hasEnded = shown !== null && !isSame && !answering.pending;
  const end = hasEnded ? endOf(shown, entries) : undefined;
  const isMine =
    end?.by.id === me.id && end.via === "app" && answering.error === null;
  if (waiting !== shown && (!shown || isSame || isMine)) setShown(waiting);

  if (!shown) return null;
  const fileBox = `[data-file="${shown.id}"] button`;
  if (hasEnded) {
    return (
      <Ended
        key={requestOf(shown)}
        file={shown}
        end={end}
        hadFocus={hadFocus}
        isNext={waiting !== null}
        onClose={() => {
          onDone(waiting ? ".bo-approval h2" : fileBox);
          answering.clearError();
          setShown(waiting);
        }}
      />
    );
  }
  return (
    <ApprovalBox
      key={requestOf(shown)}
      task={task}
      file={shown}
      answering={answering}
      onAnswer={() => onDone(fileBox)}
      onLeave={onLeave}
    />
  );
}

const requestOf = (file: LibraryFile | null) => file?.version.approval?.id;

/** What ended the request for this version. */
function endOf({ id, version }: LibraryFile, entries: TimelineEntry[]) {
  return entries.find(
    ({ change }) =>
      (change.type === "approved" || change.type === "approval_ended") &&
      change.file.id === id &&
      change.version === version.number,
  );
}

/** In the place of a request that someone else ended. */
function Ended(props: {
  file: LibraryFile;
  /** Undefined when it was too long ago to know. */
  end: TimelineEntry | undefined;
  /** Whether the keyboard focus was in the request. */
  hadFocus: RefObject<boolean>;
  isNext: boolean;
  onClose: () => void;
}) {
  const { file, end, hadFocus } = props;
  const { announce } = useStaff();
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const text = describeEnd(file, end);
  useEffect(() => {
    if (hadFocus.current) box.current?.focus();
    else announce(text);
  }, [hadFocus, announce, text]);
  return (
    <section
      ref={box}
      className="bo-box bo-approval"
      aria-labelledby={id}
      aria-describedby={`${id}-text`}
      tabIndex={-1}
    >
      <div className="bo-box-head">
        <h2 id={id} className="bo-box-title">
          {end?.change.type === "approved"
            ? "Approved by someone else"
            : "The request for approval ended"}
        </h2>
      </div>
      <div className="bo-box-body">
        <p id={`${id}-text`}>{text}</p>
        <div className="bo-actions">
          <button type="button" className="bo-button" onClick={props.onClose}>
            {props.isNext ? "Show the new request" : "Close"}
          </button>
        </div>
      </div>
    </section>
  );
}

function describeEnd(file: LibraryFile, end: TimelineEntry | undefined) {
  const what = `version ${file.version.number} of ${file.name}`;
  if (end?.change.type === "approved") {
    return `${end.by.name} approved ${what}.`;
  }
  if (end?.change.type !== "approval_ended") {
    return `The request to approve ${what} has ended. The activity below says why.`;
  }
  const { name } = end.by;
  const reason = {
    withdrawn: `${name} withdrew the request to approve ${what}.`,
    new_version: `${name} added a newer version, so the request to approve ${what} ended.`,
    moved: `${name} moved the task, so the request to approve ${what} ended.`,
  }[end.change.reason];
  return `${reason} Nothing was approved.`;
}

/** Asks whoever looks at the task to approve one version of a file. */
function ApprovalBox(props: {
  task: Task;
  /** Its latest version is the one that waits. */
  file: LibraryFile;
  answering: ReturnType<typeof useSubmit>;
  /** Called right before an answer is sent. */
  onAnswer: () => void;
  /** Called right before this goes, with whether it has the keyboard focus. */
  onLeave: (hasFocus: boolean) => void;
}) {
  const { task, file, onAnswer, onLeave } = props;
  const { api, announce } = useStaff();
  const approve = useMutation(api.approveVersion);
  const withdraw = useMutation(api.withdrawApproval);
  const { pending, error, submit } = props.answering;
  const { version } = file;
  const content = useContent(version);
  // Nobody can approve what they haven't been shown.
  const [isSeen, setIsSeen] = useState(false);
  const onSeen = useCallback(() => setIsSeen(true), []);
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    return () => onLeave(element?.contains(document.activeElement) ?? false);
  }, [onLeave]);
  const id = useId();
  const { approval } = version;
  if (!approval) return null;
  const { nextStep } = approval;
  const goesTo = STATUS_NAMES[nextStep === null ? "done" : "in_progress"];

  return (
    <section ref={box} className="bo-box bo-approval" aria-labelledby={id}>
      <div className="bo-box-head">
        <h2 id={id} className="bo-box-title" tabIndex={-1}>
          Waiting for approval
        </h2>
      </div>
      <div className="bo-box-body">
        <p>
          <strong>{approval.requestedBy.name}</strong> asks for approval of{" "}
          <strong>version {version.number}</strong> of{" "}
          <Link to={`/library/${file.id}`}>{file.name}</Link>{" "}
          <span className="bo-when">
            <TimeAgo at={approval.requestedAt} />
            {approval.via === "mcp" && <ViaAgent />}
          </span>
        </p>
        {file.approvedVersion !== null && (
          <p className="bo-warning">
            Version {file.approvedVersion} was approved before. Nobody has
            approved this one.
          </p>
        )}
        <FilePreview
          name={file.name}
          version={version}
          content={content}
          onSeen={onSeen}
        />
        <div className="bo-approval-answer">
          {nextStep === null ? (
            <p>
              There is no next step, so approving finishes{" "}
              <span className="bo-number">#{task.number}</span>.
            </p>
          ) : (
            <p>
              Next step once it is approved: <q>{nextStep}</q>
            </p>
          )}
          {!isSeen && !content.isLoading && (
            <p id={`${id}-first`} className="bo-hint">
              {content.canShow
                ? `You can approve version ${version.number} once all of it is shown here, or once you have downloaded it.`
                : `Download version ${version.number} to see what is in it. After that you can approve it.`}
            </p>
          )}
          <ErrorNote>{error}</ErrorNote>
          <div className="bo-actions">
            <Button
              className="bo-button bo-button-primary bo-button-long"
              inactive={pending || !isSeen}
              aria-describedby={isSeen ? undefined : `${id}-first`}
              onClick={() => {
                onAnswer();
                void submit(async () => {
                  await approve({
                    approvalId: approval.id,
                    versionId: version.id,
                  });
                  announce(
                    `Approved version ${version.number} of ${file.name}. #${task.number} is in ${goesTo} now.`,
                  );
                });
              }}
            >
              Approve version {version.number} and move to {goesTo}
            </Button>
            <Button
              className="bo-button"
              inactive={pending}
              onClick={() => {
                onAnswer();
                void submit(async () => {
                  await withdraw({ approvalId: approval.id });
                  announce("Withdrew the request for approval.");
                });
              }}
            >
              Withdraw request
            </Button>
          </div>
          <p className="bo-hint">
            To ask for changes, write a comment. A newer version ends this
            request.
          </p>
        </div>
      </div>
    </section>
  );
}

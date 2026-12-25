import { useMutation } from "convex/react";
import {
  useContext,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  LIMITS,
  type FileVersion,
  type LibraryFile,
  type Task,
} from "../shared.js";
import { FilePicker, UploadList } from "./AddFiles.js";
import { STATUS_NAMES } from "./columns.js";
import { useStaff } from "./context.js";
import { Field, Select } from "./fields.js";
import {
  FileTaskContext,
  useContent,
  useVersions,
  versionName,
} from "./fileData.js";
import { FilePreview } from "./FilePreview.js";
import { TYPE_NAMES } from "./fileWords.js";
import { useFocusNext } from "./focus.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorNote,
  Loading,
  TimeAgo,
  ViaAgent,
} from "./ui.js";
import { useUploads } from "./uploads.js";

/** Whether a version is approved, in words. Says nothing if nobody ever asked. */
export function ApprovalMark(props: {
  file: LibraryFile;
  version?: FileVersion;
}) {
  const { approvedVersion } = props.file;
  const { approval, number } = props.version ?? props.file.version;
  if (approval) {
    return approval.approvedAt === null ? (
      <span className="bo-mark" data-mark="waiting">
        Waiting for approval
      </span>
    ) : (
      <span className="bo-mark" data-mark="approved">
        Version {number} approved
      </span>
    );
  }
  if (approvedVersion === null) return null;
  return (
    <span className="bo-mark" data-mark="not_approved">
      Version {number} not approved
    </span>
  );
}

/** One file in a list. It opens in place. */
export function FileBox(props: { file: LibraryFile; startsOpen: boolean }) {
  const { file } = props;
  const [isOpen, setIsOpen] = useState(props.startsOpen);
  const [chosen, setChosen] = useState<number | null>(null);
  const id = useId();
  return (
    <li className="bo-box bo-file" data-file={file.id}>
      <div className="bo-box-head">
        <button
          type="button"
          className="bo-file-toggle"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => setIsOpen(!isOpen)}
        >
          {file.name}
        </button>
        <span className="bo-file-type">
          {TYPE_NAMES[file.version.type]}
          {file.version.number > 1 && `, ${file.version.number} versions`}
        </span>
        <ApprovalMark file={file} />
      </div>
      <div id={id} hidden={!isOpen}>
        {isOpen && (
          <div className="bo-box-body">
            <FileVersions file={file} chosen={chosen} onChoose={setChosen}>
              <Link to={`/library/${file.id}`} className="bo-text-button">
                File page
              </Link>
            </FileVersions>
          </div>
        )}
      </div>
    </li>
  );
}

/** A version of a file, with what can be done about it. */
export function FileVersions(props: {
  file: LibraryFile;
  /** The number of the version to show, or null for the latest. */
  chosen: number | null;
  onChoose: (number: number | null) => void;
  /** More to do, after the buttons. */
  children?: ReactNode;
}) {
  const { file, onChoose } = props;
  const { versions, isLoading } = useVersions(file);
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  const latest = file.version;
  // With `chosen` 1, this waits until it knows what version 1 was.
  if (props.chosen !== null && isLoading) return <Loading />;
  const version = versions.find((one) => one.number === props.chosen) ?? latest;
  const { approvedVersion } = file;
  const choose = (number: number) =>
    onChoose(number === latest.number ? null : number);

  return (
    <div ref={container} className="bo-file-body">
      <div className="bo-file-about">
        {versions.length > 1 && (
          <div className="bo-version-select">
            <Select
              label={`Version of ${file.name}`}
              value={String(version.number)}
              onChange={(value) => choose(Number(value))}
            >
              {versions.map((one) => (
                <option key={one.id} value={one.number}>
                  {versionName(one, latest)}
                </option>
              ))}
            </Select>
          </div>
        )}
        <p className="bo-hint">
          Added by {version.createdBy.name} <TimeAgo at={version.createdAt} />
          {version.via === "mcp" && <ViaAgent />}
        </p>
      </div>
      {version.approval ? (
        <Approved version={version} />
      ) : (
        approvedVersion !== null && (
          <div className="bo-warning bo-actions">
            <p>
              Nobody has approved version {version.number}. The approved one is
              version {approvedVersion}.
            </p>
            <button
              type="button"
              className="bo-text-button"
              onClick={() => {
                focusNext(".bo-version-select select", "button");
                choose(approvedVersion);
              }}
            >
              Show version {approvedVersion}
            </button>
          </div>
        )
      )}
      {version !== latest && approvedVersion !== latest.number && (
        <p className="bo-hint">
          There is a newer one, version {latest.number}.
        </p>
      )}
      {/* Not keyed by the version, as a new one can come while someone is
          writing in a dialog in here, or adding a version themselves. */}
      <Preview name={file.name} version={version}>
        <AskForApproval file={file} version={version} />
        <AddVersion file={file} onAdded={() => onChoose(null)} />
        {props.children}
      </Preview>
    </div>
  );
}

function Preview(props: {
  name: string;
  version: FileVersion;
  children: ReactNode;
}) {
  return <FilePreview {...props} content={useContent(props.version)} />;
}

function Approved({ version }: { version: FileVersion }) {
  const { approvedBy, approvedAt, nextStep } = version.approval!;
  if (approvedBy === null || approvedAt === null) return null;
  return (
    <p className="bo-approved">
      <strong>{approvedBy.name}</strong> approved version {version.number}{" "}
      <TimeAgo at={approvedAt} />.
      {nextStep !== null && (
        <>
          {" "}
          Next step: <q>{nextStep}</q>
        </>
      )}
    </p>
  );
}

/** Only for the latest version, and only while its task can take a request. */
function AskForApproval(props: { file: LibraryFile; version: FileVersion }) {
  const { file, version } = props;
  const { task } = useContext(FileTaskContext);
  // Stays open whatever changes meanwhile, as they may be writing in it.
  const [asking, setAsking] = useState<{
    task: Task;
    version: FileVersion;
  } | null>(null);
  const canAsk =
    task !== null &&
    task.id === file.task?.id &&
    task.status !== "done" &&
    !task.awaitingApproval &&
    version.id === file.version.id &&
    !version.approval;
  return (
    <>
      {canAsk && (
        <button
          type="button"
          className="bo-button"
          onClick={() => setAsking({ task, version })}
        >
          Ask for approval
        </button>
      )}
      {asking && (
        <AskDialog
          {...asking}
          name={file.name}
          latest={file.version}
          onChooseLatest={() => setAsking({ ...asking, version: file.version })}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

function AskDialog(props: {
  task: Task;
  name: string;
  /** The one they looked at. */
  version: FileVersion;
  latest: FileVersion;
  onChooseLatest: () => void;
  onClose: () => void;
}) {
  const { task, name, version, latest } = props;
  const { api, announce } = useStaff();
  const { onAsk } = useContext(FileTaskContext);
  const request = useMutation(api.requestApproval);
  const { pending, error, submit } = useSubmit();
  const isLatest = version.id === latest.id;
  const [nextStep, setNextStep] = useState("");
  const id = useId();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // Also reached with Enter.
    if (!isLatest) return;
    onAsk();
    void submit(async () => {
      await request({ taskId: task.id, versionId: version.id, nextStep });
      announce(`Asked for approval of ${name}, version ${version.number}.`);
      props.onClose();
    });
  }

  return (
    <Dialog
      title={`Ask for approval of version ${version.number}`}
      onClose={props.onClose}
    >
      <p className="bo-muted">{name}</p>
      <form className="bo-form" onSubmit={onSubmit}>
        <Field id={id} label="What happens once it is approved? (optional)">
          <input
            id={id}
            className="bo-input"
            value={nextStep}
            maxLength={LIMITS.nextStep}
            placeholder="I’ll publish it"
            onChange={(event) => setNextStep(event.target.value)}
          />
        </Field>
        <p className="bo-hint">
          {task.status !== "needs_you" && (
            <>
              #{task.number} moves to {STATUS_NAMES.needs_you} now.{" "}
            </>
          )}
          {nextStep.trim()
            ? `Approving moves it to ${STATUS_NAMES.in_progress}, for this next step.`
            : `Approving moves it to ${STATUS_NAMES.done}, as there is no next step.`}
        </p>
        {!isLatest && (
          <div className="bo-warning bo-actions" role="status">
            <p>
              There is a newer one now, version {latest.number}. Only that one
              can be approved.
            </p>
            <Button
              className="bo-text-button"
              inactive={pending}
              onClick={(event) => {
                // This button goes away.
                event.currentTarget.form?.querySelector("input")?.focus();
                props.onChooseLatest();
              }}
            >
              Ask about version {latest.number}
            </Button>
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="bo-actions">
          <Button
            type="submit"
            className="bo-button bo-button-primary"
            inactive={pending || !isLatest}
          >
            {pending ? "Asking…" : "Ask for approval"}
          </Button>
          <button type="button" className="bo-button" onClick={props.onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function AddVersion(props: { file: LibraryFile; onAdded: () => void }) {
  const { file } = props;
  const { api, announce } = useStaff();
  const addVersion = useMutation(api.addFileVersion);
  const [isWarning, setIsWarning] = useState(false);
  const uploads = useUploads(`version ${file.id}`, async (uploadId) => {
    await addVersion({ fileId: file.id, uploadId });
    announce(`Added a new version of ${file.name}.`);
    props.onAdded();
  });
  const { approval } = file.version;
  const isWaiting = approval !== null && approval.approvedAt === null;
  const [files, setFiles] = useState<File[]>([]);
  return (
    <>
      <FilePicker
        onPick={(picked) => {
          if (!isWaiting) return uploads.add(picked);
          setFiles(picked);
          setIsWarning(true);
        }}
      >
        Add a new version
      </FilePicker>
      <UploadList uploads={uploads} />
      {isWarning && (
        <ConfirmDialog
          title="End the request for approval?"
          action="Add the new version"
          pending={false}
          error={null}
          onConfirm={() => {
            uploads.add(files);
            setIsWarning(false);
          }}
          onClose={() => setIsWarning(false)}
        >
          Version {file.version.number} is waiting for approval. A new version
          ends that, and has to be asked about again.
        </ConfirmDialog>
      )}
    </>
  );
}

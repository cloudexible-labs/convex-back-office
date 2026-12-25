import { useMutation } from "convex/react";
import { useId } from "react";
import type { LibraryFile, Task } from "../shared.js";
import { STATUS_NAMES } from "./columns.js";
import { useStaff } from "./context.js";
import { useContent } from "./fileData.js";
import { FilePreview } from "./FilePreview.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { Button, ErrorNote, TimeAgo, ViaAgent } from "./ui.js";

/**
 * Asks whoever looks at the task to approve one version of a file. Give it the
 * request's id as its key: another request is another question.
 */
export function ApprovalBox(props: {
  task: Task;
  /** Its latest version is the one that waits. */
  file: LibraryFile;
  /** Called right before it goes away. */
  onAnswer: () => void;
}) {
  const { task, file, onAnswer } = props;
  const { api, announce } = useStaff();
  const approve = useMutation(api.approveVersion);
  const withdraw = useMutation(api.withdrawApproval);
  const { pending, error, submit } = useSubmit();
  const { version } = file;
  const content = useContent(version);
  const id = useId();
  const { approval } = version;
  if (!approval) return null;
  const { nextStep } = approval;
  const goesTo = STATUS_NAMES[nextStep === null ? "done" : "in_progress"];

  return (
    <section className="bo-box bo-approval" aria-labelledby={id}>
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
        <FilePreview name={file.name} version={version} content={content} />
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
          <ErrorNote>{error}</ErrorNote>
          <div className="bo-actions">
            <Button
              className="bo-button bo-button-primary bo-button-long"
              // Nobody can approve what they haven't been shown yet.
              inactive={pending || content.isLoading}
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

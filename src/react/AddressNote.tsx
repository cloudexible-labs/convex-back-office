import { useStaff } from "./context.js";
import { CopyText } from "./ui.js";

/** Where people connect AI apps, while those have no page to send them to. */
export function AddressNote() {
  const { me, settings } = useStaff();
  const problem = settings.appUrlProblem;
  if (!problem) return null;
  if (me.role !== "owner") {
    return (
      <p className="bo-warning">
        <strong>AI apps can’t sign in here yet.</strong> The Back Office doesn’t
        know its own address. Ask an owner, who can see in Settings what to do.
        Until then, your AI app needs a key.
      </p>
    );
  }
  return (
    <div className="bo-warning bo-with-copy">
      <p>
        <strong>AI apps can’t sign in here yet.</strong> They need the address
        of your app, and <code>{problem.variable}</code>{" "}
        {problem.isMissing
          ? "isn’t set"
          : "isn’t a full address, with https:// in front"}
        . Run this where you deploy from, with your app’s own address:
      </p>
      <CopyText label="Command to set it" text={problem.command} />
      <p>Until then, AI apps need a key, and can’t give you links.</p>
    </div>
  );
}

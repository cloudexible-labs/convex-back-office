import { forwardRef, type ReactNode } from "react";
import { Button } from "./ui.js";

export const EditButton = forwardRef<
  HTMLButtonElement,
  { label: string; onClick: () => void }
>(function EditButton({ label, onClick }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className="bo-text-button"
      aria-label={label}
      onClick={onClick}
    >
      Edit
    </button>
  );
});

export function FormActions(props: {
  pending: boolean;
  onCancel: () => void;
  /** Other buttons, at the end. */
  children?: ReactNode;
}) {
  return (
    <div className="bo-actions">
      <Button
        type="submit"
        className="bo-button bo-button-primary"
        inactive={props.pending}
      >
        {props.pending ? "Saving…" : "Save"}
      </Button>
      <button type="button" className="bo-button" onClick={props.onCancel}>
        Cancel
      </button>
      {props.children}
    </div>
  );
}

/** `what` is the name of the field, such as "title". */
export function ChangedMeanwhile({ what }: { what: string }) {
  return (
    <p className="bo-warning" role="status">
      Someone changed the {what} while you were editing. Saving replaces their
      version with yours.
    </p>
  );
}

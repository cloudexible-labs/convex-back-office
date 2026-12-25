import { forwardRef } from "react";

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

export function FormActions(props: { pending: boolean; onCancel: () => void }) {
  return (
    <div className="bo-actions">
      <button
        type="submit"
        className="bo-button bo-button-primary"
        disabled={props.pending}
      >
        {props.pending ? "Saving…" : "Save"}
      </button>
      <button type="button" className="bo-button" onClick={props.onCancel}>
        Cancel
      </button>
    </div>
  );
}

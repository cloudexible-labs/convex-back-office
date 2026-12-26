import type { ReactNode } from "react";
import type { Person } from "../shared.js";
import { changeLabels } from "./columns.js";
import { AssigneeSelect, Field, LabelsField, MarkdownField } from "./fields.js";

/** What a task says and who it's for, in a form that is sent as a whole. */
export type TaskContent = {
  title: string;
  description: string;
  assigneeId: string | null;
  labels: string[];
};

export function TaskFields(props: {
  id: string;
  value: TaskContent;
  /** Who it is now, who may no longer be on the staff list. */
  currentAssignee?: Person | null;
  /** Puts the cursor in the title. */
  autoFocus?: boolean;
  onChange: (change: Partial<TaskContent>) => void;
  /** More fields, in the row before the assignee. */
  children?: ReactNode;
}) {
  const { id, value, onChange } = props;
  return (
    <>
      <Field id={`${id}-title`} label="Title">
        <input
          id={`${id}-title`}
          className="bo-input"
          value={value.title}
          required
          autoComplete="off"
          autoFocus={props.autoFocus}
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </Field>
      <MarkdownField
        id={`${id}-description`}
        label="Description"
        rows={8}
        value={value.description}
        onChange={(description) => onChange({ description })}
      />
      <div className="bo-field-row">
        {props.children}
        <AssigneeField
          id={id}
          value={value.assigneeId}
          current={props.currentAssignee}
          onChange={(assigneeId) => onChange({ assigneeId })}
        />
        <Field id={`${id}-labels`} label="Labels">
          <LabelsField
            id={`${id}-labels`}
            name="label"
            labels={value.labels}
            onChange={async (labels) => {
              onChange({ labels: changeLabels(value.labels, labels) });
              return true;
            }}
          />
        </Field>
      </div>
    </>
  );
}

/** Alone for a schedule that follows a template, which has the rest. */
export function AssigneeField(props: {
  id: string;
  value: string | null;
  current?: Person | null;
  onChange: (assigneeId: string | null) => void;
}) {
  const id = `${props.id}-assignee`;
  return (
    <Field id={id} label="Assignee">
      <AssigneeSelect {...props} id={id} />
    </Field>
  );
}

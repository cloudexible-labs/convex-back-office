import { suggestionProblem } from "../recurrence.js";
import { LIMITS } from "../shared.js";
import { changeLabels } from "./columns.js";
import { Field, LabelsField, MarkdownField } from "./fields.js";
import { EveryFields, WeekdayFields } from "./RuleFields.js";
import {
  suggestionWords,
  toSuggested,
  type SuggestionDraft,
  type TemplateDraft,
} from "./templateWords.js";
import { formatDate } from "./time.js";

/** Everything about a template except its files. */
export function TemplateFields(props: {
  id: string;
  value: TemplateDraft;
  /** Puts the cursor in the title. */
  autoFocus?: boolean;
  onChange: (change: Partial<TemplateDraft>) => void;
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
          maxLength={LIMITS.title}
          autoComplete="off"
          autoFocus={props.autoFocus}
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </Field>
      <SummaryField
        id={id}
        value={value.summary}
        onChange={(summary) => onChange({ summary })}
      />
      <MarkdownField
        id={`${id}-description`}
        label="Description"
        rows={12}
        value={value.description}
        onChange={(description) => onChange({ description })}
      />
      <NeedsField
        id={id}
        value={value.needs}
        onChange={(needs) => onChange({ needs })}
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
      <SuggestionFields
        id={`${id}-schedule`}
        value={value.suggestion}
        onChange={(suggestion) => onChange({ suggestion })}
      />
    </>
  );
}

type TextProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
};

export function SummaryField({ id, value, onChange }: TextProps) {
  return (
    <Field id={`${id}-summary`} label="What it is for, in a sentence">
      <input
        id={`${id}-summary`}
        className="bo-input"
        value={value}
        maxLength={LIMITS.summary}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function NeedsField({ id, value, onChange }: TextProps) {
  return (
    <Field id={`${id}-needs`} label="What it needs, one on each line">
      <textarea
        id={`${id}-needs`}
        className="bo-input bo-textarea bo-textarea-low"
        rows={2}
        value={value}
        placeholder="Release notes (read access)"
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** When a task made from it could repeat. Dates come when it is used. */
function SuggestionFields(props: {
  id: string;
  value: SuggestionDraft;
  onChange: (value: SuggestionDraft) => void;
}) {
  const { id, value } = props;
  const change = (fields: Partial<SuggestionDraft>) =>
    props.onChange({ ...value, ...fields });
  const suggestion = toSuggested(value);
  return (
    <>
      <label className="bo-check">
        <input
          type="checkbox"
          checked={value.isOn}
          onChange={(event) => change({ isOn: event.target.checked })}
        />
        Suggest when to repeat it
      </label>
      {suggestion && (
        <>
          <div className="bo-rule-fields">
            <EveryFields id={id} value={value} onChange={change} />
            {value.unit === "year" && (
              <Field id={`${id}-month`} label="Month">
                <select
                  id={`${id}-month`}
                  className="bo-input"
                  value={value.month}
                  onChange={(event) => change({ month: event.target.value })}
                >
                  {MONTHS.map((month) => (
                    <option key={month} value={month}>
                      {monthName(month)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {(value.unit === "month" || value.unit === "year") && (
              <Field id={`${id}-day`} label="Day of the month">
                <input
                  id={`${id}-day`}
                  className="bo-input"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={value.day}
                  onChange={(event) => change({ day: event.target.value })}
                />
              </Field>
            )}
          </div>
          {value.unit === "week" && (
            <WeekdayFields
              value={value.weekdays}
              onChange={(weekdays) => change({ weekdays })}
            />
          )}
          <p className="bo-rule-preview">
            {suggestionProblem(suggestion) ?? suggestionWords(suggestion)}
          </p>
        </>
      )}
    </>
  );
}

const monthName = (month: number) =>
  formatDate(`2024-${String(month).padStart(2, "0")}-01`, { month: "long" });

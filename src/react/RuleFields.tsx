import { WEEKDAYS, ruleProblem } from "../recurrence.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import {
  WEEKDAY_NAMES,
  changeStartDate,
  changeWeekdays,
  ruleWords,
  toRule,
  upcoming,
  type Past,
  type RuleDraft,
} from "./rules.js";
import { ZoneHint } from "./StartFields.js";
import { useNow } from "./time.js";
import { Moment } from "./ui.js";

const UNITS = ["day", "week", "month", "year"] as const;

/** How often something repeats, with what that comes down to underneath. */
export function RuleFields(props: {
  id: string;
  value: RuleDraft;
  /** What is shown as next leaves this out. */
  past?: Past;
  /** What to say when the rule gives nothing more. */
  whenNone?: string;
  onChange: (value: RuleDraft) => void;
}) {
  const { id, value } = props;
  const change = (fields: Partial<RuleDraft>) =>
    props.onChange({ ...value, ...fields });

  return (
    <>
      <div className="bo-rule-fields">
        <Field id={`${id}-interval`} label="Repeat every">
          <div className="bo-joined">
            <input
              id={`${id}-interval`}
              className="bo-input bo-interval"
              type="number"
              min={1}
              max={365}
              required
              value={value.interval}
              onChange={(event) => change({ interval: event.target.value })}
            />
            <select
              className="bo-input"
              aria-label="Days, weeks, months or years"
              value={value.unit}
              onChange={(event) =>
                change({ unit: event.target.value as RuleDraft["unit"] })
              }
            >
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {value.interval === "1" ? unit : `${unit}s`}
                </option>
              ))}
            </select>
          </div>
        </Field>
        <Field id={`${id}-time`} label="Time">
          <input
            id={`${id}-time`}
            className="bo-input"
            type="time"
            required
            value={value.time}
            onChange={(event) => change({ time: event.target.value })}
          />
        </Field>
        <Field id={`${id}-start`} label="From">
          <input
            id={`${id}-start`}
            className="bo-input"
            type="date"
            min="1970-01-01"
            max="9999-12-31"
            required
            value={value.startDate}
            onChange={(event) =>
              props.onChange(changeStartDate(value, event.target.value))
            }
          />
        </Field>
        <Field id={`${id}-end`} label="Until (optional)">
          <input
            id={`${id}-end`}
            className="bo-input"
            type="date"
            min={value.startDate || "1970-01-01"}
            max="9999-12-31"
            value={value.endDate}
            onChange={(event) => change({ endDate: event.target.value })}
          />
        </Field>
      </div>
      {value.unit === "week" && (
        <fieldset className="bo-weekdays">
          <legend className="bo-field-label">On</legend>
          {WEEKDAYS.map((day) => (
            <label key={day} className="bo-weekday">
              <input
                type="checkbox"
                aria-label={WEEKDAY_NAMES[day]}
                checked={value.weekdays.includes(day)}
                onChange={(event) =>
                  props.onChange(
                    changeWeekdays(
                      value,
                      event.target.checked
                        ? [...value.weekdays, day]
                        : value.weekdays.filter((other) => other !== day),
                    ),
                  )
                }
              />
              {WEEKDAY_NAMES[day].slice(0, 3)}
            </label>
          ))}
        </fieldset>
      )}
      <RulePreview draft={value} past={props.past} whenNone={props.whenNone} />
      <ZoneHint />
    </>
  );
}

function RulePreview(props: {
  draft: RuleDraft;
  past?: Past;
  whenNone?: string;
}) {
  const { timeZone } = useStaff().settings;
  const now = useNow();
  const rule = toRule(props.draft);
  const problem = ruleProblem(rule);
  if (problem) return <p className="bo-rule-preview">{problem}</p>;
  const next = upcoming(rule, timeZone, now, 3, props.past);
  return (
    <div className="bo-rule-preview">
      <p>{ruleWords(rule)}</p>
      {next.length === 0 ? (
        <p>
          {props.whenNone ??
            "Nothing is left before the end date. Choose a later one."}
        </p>
      ) : (
        <p className="bo-muted">
          Next:{" "}
          {next.map(({ at }, index) => (
            <span key={at}>
              {index > 0 && " · "}
              <Moment at={at} />
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

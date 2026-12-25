import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { Link } from "./router.js";
import { zoneName } from "./time.js";

/** A date and a time, for `toInstant`. */
export function StartFields(props: {
  id: string;
  date: string;
  time: string;
  /** Puts the cursor in the date. */
  autoFocus?: boolean;
  onChange: (change: { date?: string; time?: string }) => void;
}) {
  const { id, date, time, onChange } = props;
  return (
    <>
      <Field id={`${id}-date`} label="Date">
        <input
          id={`${id}-date`}
          className="bo-input"
          type="date"
          min="1970-01-01"
          max="9999-12-31"
          required
          autoFocus={props.autoFocus}
          value={date}
          onChange={(event) => onChange({ date: event.target.value })}
        />
      </Field>
      <Field id={`${id}-time`} label="Time">
        <input
          id={`${id}-time`}
          className="bo-input"
          type="time"
          required
          value={time}
          onChange={(event) => onChange({ time: event.target.value })}
        />
      </Field>
    </>
  );
}

/** Goes with every field for a time, as the reader may be somewhere else. */
export function ZoneHint() {
  const { settings, me } = useStaff();
  if (settings.isTimeZoneSet) {
    return <p className="bo-hint">Time zone: {zoneName(settings.timeZone)}</p>;
  }
  return (
    <p className="bo-hint">
      Time zone: UTC, until{" "}
      {me.role === "owner" ? (
        <>
          you <Link to="/settings">set yours</Link>
        </>
      ) : (
        "an owner sets another"
      )}
    </p>
  );
}

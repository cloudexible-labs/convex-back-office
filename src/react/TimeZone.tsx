import { useMutation } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import { toLocal } from "../recurrence.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { formatClock, useNow, zoneName } from "./time.js";
import { Button, ErrorNote } from "./ui.js";

function deviceTimeZone() {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** By region, with the ones given in it even if the browser leaves them out. */
function zonesByRegion(...extra: string[]) {
  const zones = new Set([...Intl.supportedValuesOf("timeZone"), ...extra]);
  const regions = new Map<string, string[]>();
  for (const zone of [...zones].sort()) {
    const region = zone.includes("/") ? zone.split("/")[0] : "Other";
    regions.set(region, [...(regions.get(region) ?? []), zone]);
  }
  return [...regions];
}

export function TimeZoneForm() {
  const { api, settings, announce } = useStaff();
  const { timeZone, isTimeZoneSet } = settings;
  const save = useMutation(api.setTimeZone);
  const { pending, error, submit } = useSubmit();
  const now = useNow();
  const device = deviceTimeZone();
  const [regions] = useState(() => zonesByRegion(device, timeZone, "UTC"));
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = picked ?? (isTimeZoneSet ? timeZone : device);
  const isSaved = isTimeZoneSet && chosen === timeZone;
  const id = useId();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (await submit(() => save({ timeZone: chosen }))) {
      announce(`The time zone is ${zoneName(chosen)} now.`);
    }
  }

  return (
    <form className="bo-form" onSubmit={(event) => void onSubmit(event)}>
      <Field id={id} label="Time zone">
        <select
          id={id}
          className="bo-input bo-zone"
          value={chosen}
          onChange={(event) => setPicked(event.target.value)}
        >
          {regions.map(([region, zones]) => (
            <optgroup key={region} label={region}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zoneName(zone)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <p className="bo-hint">
        It is {formatClock(toLocal(now, chosen).time)} there now.
        {chosen === device && " This is the time zone of your device."}
      </p>
      {!isTimeZoneSet && <p>Not set yet, so times are in UTC.</p>}
      {!isSaved && (
        <ul className="bo-effects">
          <li>Schedules keep their clock times: 9:00 stays 9:00.</li>
          <li>
            Other tasks still start at the same moment, so they show another
            clock time.
          </li>
        </ul>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="bo-actions">
        <Button
          type="submit"
          className="bo-button bo-button-primary"
          inactive={pending || isSaved}
        >
          {pending ? "Saving…" : isSaved ? "Saved" : "Save"}
        </Button>
        {chosen !== device && (
          <button
            type="button"
            className="bo-button"
            onClick={() => setPicked(device)}
          >
            Choose {zoneName(device)}, as on this device
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * Asks owners once, in the place they come to first. "Not now" is remembered
 * on this device, and the settings page is there for later.
 */
export function TimeZonePrompt({ onAnswer }: { onAnswer: () => void }) {
  const { api, me, settings, announce } = useStaff();
  const save = useMutation(api.setTimeZone);
  const { pending, error, submit } = useSubmit();
  const key = `back-office time zone later ${me.id}`;
  const [isLater, setIsLater] = useState(() => readLater(key));
  if (settings.isTimeZoneSet || me.role !== "owner" || isLater) return null;
  const device = deviceTimeZone();

  return (
    <section className="bo-banner" aria-label="Time zone">
      <p>
        Times are in UTC until you choose. This device is in{" "}
        <strong>{zoneName(device)}</strong>.
      </p>
      <div className="bo-actions">
        <Button
          className="bo-button"
          inactive={pending}
          onClick={() => {
            onAnswer();
            void submit(async () => {
              await save({ timeZone: device });
              announce(`The time zone is ${zoneName(device)} now.`);
            });
          }}
        >
          Use {zoneName(device)}
        </Button>
        <Link to="/settings" className="bo-button">
          Choose another
        </Link>
        <button
          type="button"
          className="bo-text-button"
          onClick={() => {
            onAnswer();
            writeLater(key);
            setIsLater(true);
          }}
        >
          Not now
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}

// Some browsers refuse storage, and then it is asked again next time.
function readLater(key: string) {
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function writeLater(key: string) {
  try {
    localStorage.setItem(key, "yes");
  } catch {
    // See above.
  }
}

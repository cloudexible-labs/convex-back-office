import type { ReactNode } from "react";
import { Connections } from "./Connections.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { zoneName } from "./time.js";
import { TimeZoneForm } from "./TimeZone.js";
import { PageHeading } from "./ui.js";

export function Settings({ signOut }: { signOut?: ReactNode }) {
  const { me, settings } = useStaff();
  useDocumentTitle("Settings");
  return (
    <div className="bo-page">
      <PageHeading>Settings</PageHeading>
      <div className="bo-account">
        <p>
          You’re signed in as <strong>{me.name || me.email}</strong>
          {me.name && me.name !== me.email && `, ${me.email}`}.
        </p>
        {signOut && <div className="bo-host">{signOut}</div>}
      </div>
      <p className="bo-muted">
        Everyone here sees times in one time zone, so “Monday at 9:00” is the
        same moment for all.
      </p>
      {me.role === "owner" ? (
        <TimeZoneForm />
      ) : (
        <>
          <p>
            The time zone is <strong>{zoneName(settings.timeZone)}</strong>
            {settings.isTimeZoneSet ? "." : ", as no owner has set it yet."}
          </p>
          <p className="bo-muted">Ask an owner to change it.</p>
        </>
      )}
      <Connections />
    </div>
  );
}

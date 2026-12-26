import { useAction, useMutation, useQuery } from "convex/react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import type { ConnectionRequest } from "../shared.js";
import { AddressNote } from "./AddressNote.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { Field } from "./fields.js";
import { isRefusedByApp, useSubmit } from "./forms.js";
import { Link } from "./router.js";
import { expectNewPage, navigate, useRouter } from "./routes.js";
import { Button, ErrorNote, Loading, Notice, PageHeading } from "./ui.js";

/** Where someone allows an AI app that wants to work as them. */
export function Connect({ signOut }: { signOut?: ReactNode }) {
  const requestId = new URLSearchParams(useRouter().search).get("request");
  useDocumentTitle("Connect an AI app");
  return requestId ? (
    <Request key={requestId} requestId={requestId} signOut={signOut} />
  ) : (
    <EnterCode />
  );
}

function Request(props: { requestId: string; signOut?: ReactNode }) {
  const { requestId, signOut } = props;
  const { api } = useStaff();
  const request = useQuery(api.getConnectionRequest, { requestId });
  const [answer, setAnswer] = useState<"allowed" | "refused" | null>(null);

  // Before the request itself, which is gone once the app has heard of it.
  if (answer) {
    return (
      <Notice
        autoFocus
        title={answer === "allowed" ? "You allowed it" : "You didn’t allow it"}
      >
        <p>
          {answer === "allowed"
            ? "Go back to your AI app to use it. You can close this page."
            : "The app can’t do anything here. You can close this page."}
        </p>
        {answer === "allowed" && (
          <p className="bo-muted">
            If you didn’t mean to, remove it in{" "}
            <Link to="/settings">Settings</Link>. It can take up to ten minutes
            before it is listed there.
          </p>
        )}
      </Notice>
    );
  }
  if (request === undefined) return <Loading />;
  if (request?.status !== "pending") {
    return (
      <Notice title="This request is no longer open">
        <p>
          It was answered already, or it is more than 10 minutes old. If your AI
          app isn’t connected yet, start again from there.
        </p>
        <Link to="/settings" className="bo-button">
          See your connections
        </Link>
      </Notice>
    );
  }
  return (
    <Consent
      requestId={requestId}
      request={request}
      signOut={signOut}
      onAnswer={setAnswer}
    />
  );
}

function Consent(props: {
  requestId: string;
  request: ConnectionRequest & { name: string };
  signOut?: ReactNode;
  onAnswer: (answer: "allowed" | "refused") => void;
}) {
  const { requestId, request, signOut, onAnswer } = props;
  const { api, me } = useStaff();
  const allow = useAction(api.answerConnectionRequest);
  const refuse = useMutation(api.refuseConnectionRequest);
  const { pending, error, submit } = useSubmit();
  const [isSameCode, setIsSameCode] = useState(false);
  const [isRefused, setIsRefused] = useState(false);
  const { clientName, redirectUri, userCode } = request;

  function decide(approve: boolean) {
    void submit(async () => {
      setIsRefused(false);
      try {
        const { redirectUrl } = approve
          ? await allow({
              requestId,
              approve,
              userCode: userCode ?? undefined,
            })
          : await refuse({ requestId });
        onAnswer(approve ? "allowed" : "refused");
        if (redirectUrl) window.location.assign(redirectUrl);
      } catch (reason) {
        setIsRefused(isRefusedByApp(reason));
        throw reason;
      }
    });
  }

  return (
    <section className="bo-notice bo-connect">
      <PageHeading>Allow an AI app to work as you?</PageHeading>
      <dl className="bo-facts">
        <dt>App</dt>
        <dd>
          <strong>
            <bdi>{clientName ?? "It didn’t say its name"}</bdi>
          </strong>
          {clientName && (
            <p className="bo-hint">
              Not verified. This is only what it calls itself.
            </p>
          )}
        </dd>
        {redirectUri && (
          <>
            <dt>Sends you to</dt>
            <dd>
              <Destination address={redirectUri} />
            </dd>
          </>
        )}
        <dt>Works in</dt>
        <dd>{request.name}</dd>
        <dt>Works as</dt>
        <dd>
          {me.name && me.name !== me.email ? `${me.name}, ` : ""}
          {me.email}
        </dd>
      </dl>
      <div className="bo-can">
        <div>
          <h2 className="bo-subheading">It can</h2>
          <ul className="bo-effects">
            <li>Read everything here, also what other people wrote</li>
            <li>
              Add and change tasks, schedules, comments and files, and delete
              what you can delete
            </li>
            <li>Ask for approval of a file</li>
            {me.role === "owner" && <li>Change the time zone</li>}
          </ul>
        </div>
        <div>
          <h2 className="bo-subheading">It can’t</h2>
          <ul className="bo-effects">
            <li>Approve a file</li>
            <li>Add or remove staff, or change roles</li>
            <li>Connect other apps, or make keys</li>
          </ul>
        </div>
      </div>
      <p className="bo-muted">
        What it does is shown as yours, with “via MCP” next to it.{" "}
        {userCode
          ? "It has to ask again after an hour, and you can remove it before that in Settings."
          : "You can remove it at any time in Settings."}
      </p>
      {userCode ? (
        <div className="bo-warning bo-code-check">
          <p>
            Does your AI app show this same code? If you got the link or the
            code from another person, don’t allow it: they would get in as you.
          </p>
          <p className="bo-code">{userCode}</p>
          <label className="bo-check">
            <input
              type="checkbox"
              checked={isSameCode}
              onChange={(event) => setIsSameCode(event.target.checked)}
            />
            I asked my AI app to connect, and it shows this code
          </label>
        </div>
      ) : (
        <p className="bo-warning">
          Allow this only if you have just asked for it yourself, in your AI
          app. If you got the link to this page from another person, don’t.
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      {isRefused && signOut && (
        <>
          <p>
            If you have to sign in again for this, sign out here first. You then
            come back to this request, which is open for 10 minutes. If you end
            up anywhere else, connect again from your AI app.
          </p>
          <div className="bo-host">{signOut}</div>
        </>
      )}
      <div className="bo-actions">
        <Button
          className="bo-button bo-button-primary"
          inactive={pending || (userCode !== null && !isSameCode)}
          onClick={() => decide(true)}
        >
          Allow
        </Button>
        <Button
          className="bo-button"
          inactive={pending}
          onClick={() => decide(false)}
        >
          Don’t allow
        </Button>
      </div>
    </section>
  );
}

/** An app can take any name, but not the address its answer goes to. */
function Destination({ address }: { address: string }) {
  // As the browser will read it.
  const { protocol, host, href } = new URL(address);
  // Without https it is on this device, unless it is for some other program.
  // Nobody can say what that does with it, so then all of it is shown.
  if (protocol !== "https:" && protocol !== "http:") {
    return (
      <>
        <strong>{href}</strong>
        <p className="bo-hint">
          This opens another program. Don’t allow it unless you know that this
          is your AI app’s own address.
        </p>
      </>
    );
  }
  return (
    <>
      <strong>
        {protocol === "https:" ? host : `An app on this device (${host})`}
      </strong>
      {protocol === "https:" && (
        <p className="bo-hint">
          Don’t allow it if this isn’t your AI app’s own site.
        </p>
      )}
      <details className="bo-hint">
        <summary>The whole address</summary>
        {href}
      </details>
    </>
  );
}

/** For someone whose agent gave them the address of this page and a code. */
function EnterCode() {
  const { api } = useStaff();
  const { href } = useRouter();
  const find = useMutation(api.findConnectionRequest);
  const { pending, error, submit } = useSubmit();
  const [userCode, setUserCode] = useState("");
  const [isUnknown, setIsUnknown] = useState(false);
  const id = useId();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setIsUnknown(false);
    void submit(async () => {
      const requestId = await find({ userCode });
      if (!requestId) return setIsUnknown(true);
      expectNewPage();
      navigate(href(`/connect?request=${encodeURIComponent(requestId)}`), {
        replace: true,
      });
    });
  }

  return (
    <Notice title="Connect an AI app">
      <AddressNote />
      <p>
        Type the code that your AI app shows. It looks like{" "}
        <span className="bo-whole">BCDF-GHJK</span>.
      </p>
      <form className="bo-form" onSubmit={onSubmit}>
        <Field id={id} label="Code">
          <input
            id={id}
            className="bo-input"
            value={userCode}
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(event) => setUserCode(event.target.value)}
          />
        </Field>
        <ErrorNote>
          {isUnknown
            ? "No app is waiting with this code. Check it, or have your AI app ask again: a code works for 10 minutes."
            : error}
        </ErrorNote>
        <div className="bo-actions">
          <Button
            type="submit"
            className="bo-button bo-button-primary"
            inactive={pending}
          >
            {pending ? "Looking…" : "Continue"}
          </Button>
        </div>
      </form>
      <p className="bo-muted">
        No code? <Link to="/settings">Settings</Link> says how to connect.
      </p>
    </Notice>
  );
}

import { useAction, useMutation, useQuery } from "convex/react";
import {
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { toLocal } from "../recurrence.js";
import { serverName, type Connection } from "../shared.js";
import { AddressNote } from "./AddressNote.js";
import { useStaff } from "./context.js";
import { Field } from "./fields.js";
import { useFocusNext } from "./focus.js";
import { useSubmit } from "./forms.js";
import { formatClock, useNow } from "./time.js";
import {
  Button,
  ConfirmDialog,
  CopyText,
  ErrorNote,
  Loading,
  TimeAgo,
} from "./ui.js";

/** The part of Settings about AI apps. */
export function Connections() {
  const { api, me } = useStaff();
  const isOwner = me.role === "owner";
  const found = useQuery(
    api.listConnections,
    isOwner ? { everyone: true } : {},
  );
  const now = useNow();
  const container = useRef<HTMLDivElement>(null);
  if (!found) return <Loading />;

  const { name, url } = found;
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url);
  const connections = found.connections.filter(
    ({ endsAt }) => endsAt === null || endsAt > now,
  );
  const isMine = ({ person }: Connection) => person.id === me.id;
  const others = connections.filter((one) => !isMine(one));
  return (
    <div ref={container} className="bo-connections">
      <section className="bo-section">
        <h2 className="bo-subheading">Connect your agent</h2>
        <p className="bo-muted">
          Your own AI app can do your tasks here. It works as you, and can’t
          approve files or change who has access.
        </p>
        <AddressNote />
        <div className="bo-field">
          <span className="bo-field-label">Address</span>
          <CopyText label="Address" text={url} />
        </div>
        {isLocal && (
          <p>
            This address only works on the computer that the Back Office runs
            on. Claude Code can connect there. Claude on the web, on phones and
            on the desktop can’t.
          </p>
        )}
        <Steps name={serverName(name)} url={url} isLocal={isLocal} />
        <p>
          Then ask it something like <q>Go through my tasks in {name}.</q>
        </p>
      </section>
      <Keys />
      <section className="bo-section">
        <h2 className="bo-subheading">Your connections</h2>
        <ConnectionRows
          container={container}
          connections={connections.filter(isMine)}
          empty="You haven’t connected anything."
        />
      </section>
      {isOwner && (
        <section className="bo-section">
          <h2 className="bo-subheading">Other people’s connections</h2>
          <ConnectionRows
            container={container}
            connections={others}
            empty="Nobody else has connected anything."
          />
        </section>
      )}
    </div>
  );
}

function Steps(props: { name: string; url: string; isLocal: boolean }) {
  const { name, url, isLocal } = props;
  return (
    <div className="bo-steps">
      <Client name="Claude" isOpen={!isLocal}>
        <ol>
          <li>
            In Claude, go to{" "}
            <a
              href="https://claude.ai/customize/connectors"
              target="_blank"
              rel="noreferrer"
            >
              Connectors
            </a>
            , select <strong>Add</strong> and then{" "}
            <strong>Add custom connector</strong>.
          </li>
          <li>
            Paste the address, and select <strong>Continue</strong>.
          </li>
          <li>
            Leave the sign-in as it is, and select <strong>Add</strong>.
          </li>
          <li>
            Select <strong>Connect</strong>, and allow it on the page that opens
            here.
          </li>
        </ol>
        <p className="bo-hint">
          On a Team or Enterprise plan, an owner there adds it once, under
          Organization settings and Connectors. After that, everyone selects
          Connect for themselves.
        </p>
      </Client>
      <Client name="Claude Code" isOpen={isLocal}>
        <ol>
          <li>
            Run this in a terminal:
            <CopyText
              label="Command"
              text={`claude mcp add --transport http ${name} --scope user ${url}`}
            />
          </li>
          <li>
            In Claude Code, type <code>/mcp</code>, choose {name} and follow the
            steps to sign in.
          </li>
        </ol>
      </Client>
      <Client name="Another AI app">
        <ul>
          <li>
            Add the address as a remote MCP server. Some apps call that a
            connector, or “Streamable HTTP”. The app then opens a page here,
            where you allow it.
          </li>
          <li>
            If the app can’t sign in, make a key below. The app has to send it
            as the header <code>Authorization: Bearer</code>, followed by the
            key.
          </li>
          <li>
            If your agent can only run commands, ask it to open the address and
            connect. It gives you a link and a code, and can then work for an
            hour.
          </li>
        </ul>
      </Client>
    </div>
  );
}

function Client(props: {
  name: string;
  isOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="bo-client" open={props.isOpen}>
      <summary>{props.name}</summary>
      <div className="bo-client-steps">{props.children}</div>
    </details>
  );
}

function Keys() {
  const { api, announce } = useStaff();
  const create = useAction(api.createKey);
  const { pending, error, submit } = useSubmit();
  const [name, setName] = useState("");
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const id = useId();
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    focusNext(".bo-copy button");
    void submit(async () => {
      const { apiKey } = await create({ name });
      setMade({ name: name.trim(), key: apiKey });
      setName("");
      announce("The key is ready. Copy it now, as it is shown only once.");
    });
  }

  return (
    <section ref={container} className="bo-section">
      <h2 className="bo-subheading">Keys</h2>
      <p className="bo-muted">
        For an AI app that can’t sign in. Whoever has a key can work here as
        you, so keep it to yourself.
      </p>
      {made ? (
        <div className="bo-warning bo-with-copy">
          <p>
            <strong>Copy the key for {made.name} now.</strong> It is shown only
            this once.
          </p>
          <CopyText label="Key" text={made.key} />
          <button
            type="button"
            className="bo-button"
            onClick={() => {
              focusNext("input");
              setMade(null);
            }}
          >
            I have copied it
          </button>
        </div>
      ) : (
        <form className="bo-form" onSubmit={onSubmit}>
          <Field id={id} label="What is it for?">
            <div className="bo-joined">
              <input
                id={id}
                className="bo-input"
                value={name}
                required
                maxLength={100}
                autoComplete="off"
                placeholder="Script on my laptop"
                onChange={(event) => setName(event.target.value)}
              />
              <Button type="submit" className="bo-button" inactive={pending}>
                {pending ? "Making…" : "Make a key"}
              </Button>
            </div>
          </Field>
          <ErrorNote>{error}</ErrorNote>
        </form>
      )}
    </section>
  );
}

function ConnectionRows(props: {
  connections: Connection[];
  empty: string;
  container: RefObject<HTMLElement | null>;
}) {
  const { connections } = props;
  const focusNext = useFocusNext(props.container);
  if (connections.length === 0) return <p>{props.empty}</p>;
  return (
    <ul className="bo-rows">
      {connections.map((connection, index) => {
        const near = connections[index + 1] ?? connections[index - 1];
        return (
          <ConnectionRow
            key={connection.id}
            connection={connection}
            onRemove={() =>
              focusNext(`[data-connection="${near?.id}"] button`, "input")
            }
          />
        );
      })}
    </ul>
  );
}

function ConnectionRow(props: {
  connection: Connection;
  onRemove: () => void;
}) {
  const { id, kind, name, person, createdAt, lastUsedAt, endsAt } =
    props.connection;
  const { api, me, settings, announce } = useStaff();
  const remove = useMutation(api.removeConnection);
  const { pending, error, submit } = useSubmit();
  const [isRemoving, setIsRemoving] = useState(false);
  const isMine = person.id === me.id;
  return (
    <li className="bo-row" data-connection={id}>
      <div className="bo-row-main">
        <bdi className="bo-row-title">{name}</bdi>
        <div className="bo-row-meta">
          {!isMine && <span>{person.name}</span>}
          <span>
            {kind === "key" ? "Key, made" : "Connected"}{" "}
            <TimeAgo at={createdAt} />
          </span>
          <span>
            {lastUsedAt === null ? (
              "Not used yet"
            ) : (
              <>
                Last used <TimeAgo at={lastUsedAt} />
              </>
            )}
          </span>
          {endsAt !== null && (
            <span>
              Ends at {formatClock(toLocal(endsAt, settings.timeZone).time)}
            </span>
          )}
        </div>
      </div>
      <button
        type="button"
        className="bo-button"
        aria-label={`Remove ${name}`}
        onClick={() => setIsRemoving(true)}
      >
        Remove
      </button>
      {isRemoving && (
        <ConfirmDialog
          title={
            isMine ? `Remove ${name}?` : `Remove ${name} of ${person.name}?`
          }
          action="Remove"
          pending={pending}
          error={error}
          onConfirm={() => {
            props.onRemove();
            void submit(async () => {
              await remove({
                connectionId: id,
                staffId: isMine ? undefined : person.id,
              });
              announce(`Removed ${name}.`);
            });
          }}
          onClose={() => setIsRemoving(false)}
        >
          It loses access at once. What was done through it stays.
        </ConfirmDialog>
      )}
    </li>
  );
}

import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useId, useRef, useState, type FormEvent } from "react";
import {
  LIMITS,
  type Role,
  type StaffChange,
  type StaffMember,
} from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { Field, Select } from "./fields.js";
import { useFocusNext } from "./focus.js";
import { useSavedValue, useSubmit } from "./forms.js";
import { expectNewPage } from "./routes.js";
import {
  Avatar,
  Button,
  ConfirmDialog,
  ErrorNote,
  Loading,
  PageHeading,
  SaveNote,
  TimeAgo,
} from "./ui.js";

const ROLE_NAMES: Record<Role, string> = { owner: "Owner", member: "Member" };

export function Staff() {
  const { api, me } = useStaff();
  const staff = useQuery(api.listStaff, {});
  const isOwner = me.role === "owner";
  const container = useRef<HTMLDivElement>(null);
  const focusNext = useFocusNext(container);
  useDocumentTitle("Staff");
  return (
    <div ref={container} className="bo-page">
      <PageHeading>Staff</PageHeading>
      <p className="bo-muted">
        Everyone here can see and change every task.{" "}
        {isOwner
          ? "Owners can also add and remove people."
          : "Ask an owner to add or remove people."}
      </p>
      {isOwner && <AddStaff />}
      {!staff ? (
        <Loading />
      ) : (
        <ul className="bo-rows">
          {staff.map((member, index) => {
            const near = staff[index + 1] ?? staff[index - 1];
            return (
              <StaffRow
                key={member.id}
                member={member}
                canManage={isOwner}
                onRemove={() =>
                  focusNext(`[data-staff="${near?.id}"] button`, "h1")
                }
                onStepDown={() => focusNext("h1")}
              />
            );
          })}
        </ul>
      )}
      {isOwner && <Changes />}
    </div>
  );
}

function AddStaff() {
  const { api } = useStaff();
  const add = useMutation(api.addStaff);
  const { pending, error, submit } = useSubmit();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [added, setAdded] = useState<string | null>(null);
  const id = useId();

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAdded(null);
    if (await submit(() => add({ email, role }))) {
      setAdded(email.trim());
      setEmail("");
      setRole("member");
    }
  }

  return (
    <form className="bo-add-staff" onSubmit={(event) => void onSubmit(event)}>
      <Field id={`${id}-email`} label="Email address">
        <input
          id={`${id}-email`}
          className="bo-input"
          type="email"
          value={email}
          required
          autoComplete="off"
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field id={`${id}-role`} label="Role">
        <RoleSelect id={`${id}-role`} value={role} onChange={setRole} />
      </Field>
      <Button
        type="submit"
        className="bo-button bo-button-primary"
        inactive={pending}
      >
        {pending ? "Adding…" : "Add"}
      </Button>
      <ErrorNote>{error}</ErrorNote>
      <p className="bo-hint" role="status">
        {added
          ? `Added ${added}. No email was sent, so ask them to sign in with that address and open the Back Office.`
          : "No email is sent. They join by signing in with this address and opening the Back Office."}
      </p>
    </form>
  );
}

function RoleSelect(props: {
  id?: string;
  label?: string;
  value: Role;
  saves?: boolean;
  onChange: (role: Role) => void;
}) {
  return (
    <Select {...props} onChange={(value) => props.onChange(value as Role)}>
      <option value="member">{ROLE_NAMES.member}</option>
      <option value="owner">{ROLE_NAMES.owner}</option>
    </Select>
  );
}

function StaffRow(props: {
  member: StaffMember;
  canManage: boolean;
  onRemove: () => void;
  onStepDown: () => void;
}) {
  const { member, canManage } = props;
  const { api, me, announce } = useStaff();
  const setRole = useMutation(api.setStaffRole);
  const remove = useMutation(api.removeStaff);
  const role = useSavedValue(member.role, (value) =>
    setRole({ staffId: member.id, role: value }),
  );
  const removing = useSubmit();
  const [isRemoving, setIsRemoving] = useState(false);
  const [isSteppingDown, setIsSteppingDown] = useState(false);
  const isMe = member.id === me.id;
  const isInvited = member.status === "invited";
  const name = member.name || member.email;

  return (
    <li className="bo-row bo-staff-row" data-staff={member.id}>
      <Avatar name={name} image={member.image} />
      <div className="bo-row-main">
        <span className="bo-row-title">
          {name}
          {isMe && " (you)"}
        </span>
        <div className="bo-row-meta">
          {name !== member.email && <span>{member.email}</span>}
          {isInvited && <span>Invited, hasn’t joined yet</span>}
        </div>
        {!isSteppingDown && <SaveNote {...role} />}
      </div>
      {canManage ? (
        <>
          <div className="bo-role">
            <RoleSelect
              label={`Role of ${name}`}
              value={role.value}
              saves
              onChange={(value) => {
                if (isMe) setIsSteppingDown(true);
                else void role.change(value);
              }}
            />
          </div>
          <button
            type="button"
            className="bo-button"
            aria-label={`Remove ${name}`}
            onClick={() => setIsRemoving(true)}
          >
            Remove
          </button>
        </>
      ) : (
        <span className="bo-muted">{ROLE_NAMES[member.role]}</span>
      )}
      {isRemoving && (
        <ConfirmDialog
          title={
            isInvited
              ? "Withdraw this invitation?"
              : isMe
                ? "Remove yourself?"
                : `Remove ${name}?`
          }
          action={isInvited ? "Withdraw" : "Remove"}
          pending={removing.pending}
          error={removing.error}
          onConfirm={() => {
            if (isMe) expectNewPage();
            else props.onRemove();
            void removing.submit(async () => {
              await remove({ staffId: member.id });
              announce(`Removed ${name}.`);
            });
          }}
          onClose={() => setIsRemoving(false)}
        >
          {isInvited
            ? `${name} won’t be able to join.`
            : isMe
              ? "You lose access at once. Your comments stay, and so do the tasks assigned to you."
              : "They lose access at once. Their comments stay, and so do the tasks assigned to them."}
        </ConfirmDialog>
      )}
      {isSteppingDown && (
        <ConfirmDialog
          title="Stop being an owner?"
          action="Become a member"
          pending={role.pending}
          error={role.error}
          onConfirm={() => {
            props.onStepDown();
            void role.change("member").then((worked) => {
              if (worked) setIsSteppingDown(false);
            });
          }}
          onClose={() => setIsSteppingDown(false)}
        >
          You’ll no longer be able to add or remove people, and only another
          owner can make you one again.
        </ConfirmDialog>
      )}
    </li>
  );
}

/** Who gave and took away access. For owners. */
function Changes() {
  const { api } = useStaff();
  const { results, status, loadMore } = usePaginatedQuery(
    api.listStaffChanges,
    {},
    { initialNumItems: 10 },
  );
  const isLoadingMore = status === "LoadingMore";
  const container = useRef<HTMLElement>(null);
  const focusNext = useFocusNext(container);
  if (results.length === 0) return null;
  return (
    <section ref={container} className="bo-section">
      <h2 className="bo-subheading">Who changed this list</h2>
      <ul className="bo-rows">
        {results.map((change) => (
          <li
            key={change.id}
            className="bo-row"
            data-change={change.id}
            tabIndex={-1}
          >
            <div className="bo-row-main">
              <p>{describe(change)}</p>
              <div className="bo-row-meta">
                <TimeAgo at={change.at} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {(status === "CanLoadMore" || isLoadingMore) && (
        <Button
          className="bo-button"
          inactive={isLoadingMore}
          onClick={() => {
            const last = results[results.length - 1];
            focusNext(`[data-change="${last.id}"] + li`);
            loadMore(LIMITS.page);
          }}
        >
          {isLoadingMore ? "Loading…" : "Show more"}
        </Button>
      )}
    </section>
  );
}

function describe({ type, by, name, email, role }: StaffChange) {
  const who = withAddress(name, email);
  const actor = by && withAddress(by.name, by.email);
  const asRole = role === "owner" ? "an owner" : "a member";
  switch (type) {
    case "invited":
      return actor
        ? `${actor} invited ${who} as ${asRole}`
        : `${who} was invited as ${asRole} from the command line`;
    case "joined":
      return `${who} joined as ${asRole}`;
    case "role_changed":
      return `${actor} made ${who} ${asRole}`;
    case "removed":
      return actor
        ? `${actor} removed ${who}`
        : `The app ended the access of ${who}`;
    case "withdrawn":
      return `${actor ?? "The app"} withdrew the invitation of ${who}`;
  }
}

/** With the address if there is one, as anyone can take another person's name. */
function withAddress(name: string | null, email: string | null) {
  return name && email && name !== email
    ? `${name} (${email})`
    : (email ?? name ?? "someone who has left");
}

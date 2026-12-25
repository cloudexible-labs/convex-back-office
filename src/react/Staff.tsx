import { useMutation, useQuery } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import type { Role, StaffMember } from "../shared.js";
import { useDocumentTitle, useStaff } from "./context.js";
import { Field } from "./fields.js";
import { useSavedValue, useSubmit } from "./forms.js";
import {
  Avatar,
  ConfirmDialog,
  ErrorNote,
  Loading,
  PageHeading,
} from "./ui.js";

const ROLE_NAMES: Record<Role, string> = { owner: "Owner", member: "Member" };

export function Staff() {
  const { api, me } = useStaff();
  const staff = useQuery(api.listStaff, {});
  const isOwner = me.role === "owner";
  useDocumentTitle("Staff");
  return (
    <div className="bo-page">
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
          {staff.map((member) => (
            <StaffRow key={member.id} member={member} canManage={isOwner} />
          ))}
        </ul>
      )}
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
      <button
        type="submit"
        className="bo-button bo-button-primary"
        disabled={pending}
      >
        {pending ? "Adding…" : "Add"}
      </button>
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
  onChange: (role: Role) => void;
}) {
  return (
    <select
      id={props.id}
      className="bo-input"
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value as Role)}
    >
      <option value="member">{ROLE_NAMES.member}</option>
      <option value="owner">{ROLE_NAMES.owner}</option>
    </select>
  );
}

function StaffRow(props: { member: StaffMember; canManage: boolean }) {
  const { member, canManage } = props;
  const { api, me, announce } = useStaff();
  const setRole = useMutation(api.setStaffRole);
  const remove = useMutation(api.removeStaff);
  const role = useSavedValue(member.role, (value) =>
    setRole({ staffId: member.id, role: value }),
  );
  const removing = useSubmit();
  const [isRemoving, setIsRemoving] = useState(false);
  const isInvited = member.status === "invited";
  const name = member.name || member.email;

  return (
    <li className="bo-row bo-staff-row">
      <Avatar name={name} image={member.image} />
      <div className="bo-row-main">
        <span className="bo-row-title">
          {name}
          {member.id === me.id && " (you)"}
        </span>
        <div className="bo-row-meta">
          {name !== member.email && <span>{member.email}</span>}
          {isInvited && <span>Invited, hasn’t joined yet</span>}
        </div>
        <ErrorNote>{role.error}</ErrorNote>
      </div>
      {canManage ? (
        <>
          <RoleSelect
            label={`Role of ${name}`}
            value={role.value}
            onChange={(value) => void role.change(value)}
          />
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
              : member.id === me.id
                ? "Remove yourself?"
                : `Remove ${name}?`
          }
          action={isInvited ? "Withdraw" : "Remove"}
          pending={removing.pending}
          error={removing.error}
          onConfirm={() =>
            void removing.submit(async () => {
              await remove({ staffId: member.id });
              announce(`Removed ${name}.`);
            })
          }
          onClose={() => setIsRemoving(false)}
        >
          {isInvited
            ? `${name} won’t be able to join.`
            : `${
                member.id === me.id ? "You lose" : "They lose"
              } access at once. Their comments stay, and so do the tasks assigned to them.`}
        </ConfirmDialog>
      )}
    </li>
  );
}

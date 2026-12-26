import type { Infer } from "convex/values";
import {
  LIMITS,
  type BackOfficeUser,
  type Person,
  type Role,
  type StaffChange,
  type vActor,
} from "../../shared.js";
import type { Doc, Id } from "../_generated/dataModel.js";
import type { MutationCtx, QueryCtx } from "../_generated/server.js";
import { fail } from "./errors.js";

export async function staffByUserId(ctx: QueryCtx, userId: string) {
  return await ctx.db
    .query("staff")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
}

/** The active staff member behind a user id. Throws for everyone else. */
export async function requireStaff(ctx: QueryCtx, userId: string) {
  const staff = await staffByUserId(ctx, userId);
  if (staff?.status !== "active") {
    fail("not_staff", "You don't have access to this Back Office.");
  }
  return staff;
}

/** `requireStaff` for changes. */
export async function requireActor(
  ctx: MutationCtx,
  actor: Infer<typeof vActor>,
) {
  const staff = await requireStaff(ctx, actor.userId);
  if (actor.user?.id === actor.userId) {
    await updateProfile(ctx, staff, actor.user);
  }
  return staff;
}

/** Approvals, and who has access, are never up to someone's agent. */
export function requirePerson(actor: Infer<typeof vActor>) {
  if (actor.via !== "app") {
    fail("app_only", "Only a person can do this, in the Back Office itself.");
  }
}

export async function requireOwner(
  ctx: MutationCtx,
  actor: Infer<typeof vActor>,
) {
  const staff = await requireActor(ctx, actor);
  checkOwner(staff);
  return staff;
}

export function checkOwner(staff: Doc<"staff">) {
  if (staff.role !== "owner") fail("not_owner", "Only owners can do this.");
}

/** Someone on the staff list, or invited to it, by their id there. */
export async function currentStaff(ctx: QueryCtx, staffId: string) {
  const id = ctx.db.normalizeId("staff", staffId);
  const staff = id && (await ctx.db.get("staff", id));
  if (!staff || staff.status === "removed") {
    fail("not_found", "That person isn't on the staff list.");
  }
  return staff;
}

/** What the staff list keeps about someone. `current` is what it has now. */
export function profile(
  user: BackOfficeUser,
  current: { name?: string; email: string },
) {
  // An unverified address could be anyone's, so nobody gets to see it.
  const email = user.emailVerified ? normalizeEmail(user.email) : current.email;
  const ownName = user.name.trim();
  const name =
    ownName || (user.emailVerified ? email : (current.name ?? email));
  return { name: shorten(name), image: usableImage(user.image), email };
}

// Every card with this person on it carries both, hundreds to a board. Too much
// is cut rather than refused, so that a picture never stops anyone's work.
function shorten(name: string) {
  // By whole characters, as half an emoji can't be stored.
  return [...name].slice(0, LIMITS.name).join("");
}

function usableImage(image: string | null | undefined) {
  if (!image || image.length > LIMITS.image) return undefined;
  return /^\s*data:/i.test(image) ? undefined : image;
}

/** Brings the staff list up to date with someone who is active. */
export async function updateProfile(
  ctx: MutationCtx,
  staff: Doc<"staff">,
  user: BackOfficeUser,
) {
  const next = profile(user, staff);
  if (
    next.name !== staff.name ||
    next.image !== staff.image ||
    next.email !== staff.email
  ) {
    await ctx.db.patch("staff", staff._id, next);
  }
  const invitation = await claimableInvitation(ctx, user, staff);
  if (invitation && !isPromotion(staff, invitation)) {
    await endInvitation(ctx, invitation, staff._id);
  }
}

/**
 * An invitation that nobody can claim any more. `personId` is the row of the
 * person it was for, which then says who that is.
 */
export async function endInvitation(
  ctx: MutationCtx,
  invitation: Doc<"staff">,
  personId?: Id<"staff">,
) {
  await ctx.db.patch("staff", invitation._id, {
    status: "removed",
    ...(personId && { personId, email: "" }),
  });
}

/**
 * Takes away the address and the picture of someone the app says is gone. A name
 * that has an address in it goes as well: many apps only know people by that.
 */
export async function forgetDetails(
  ctx: MutationCtx,
  staff: Doc<"staff">,
  forgetName: boolean,
) {
  const isNameGone = forgetName || /\S@\S/.test(staff.name ?? "");
  await ctx.db.patch("staff", staff._id, {
    email: "",
    image: undefined,
    name: isNameGone ? undefined : staff.name,
  });
}

/** The invitation this person may claim. It takes a verified email. */
export async function claimableInvitation(
  ctx: QueryCtx,
  user: BackOfficeUser,
  staff: Doc<"staff"> | null,
) {
  if (!user.emailVerified) return null;
  const invitation = await staffByEmail(
    ctx,
    normalizeEmail(user.email),
    "invited",
  );
  if (!invitation) return null;
  // Removing someone also ends what they were invited to at the time.
  const removedAt = staff?.status === "removed" ? staff.removedAt : undefined;
  if (removedAt !== undefined && invitation._creationTime < removedAt) {
    return null;
  }
  return invitation;
}

/** The only invitation someone active has any use for. */
export function isPromotion(staff: Doc<"staff">, invitation: Doc<"staff">) {
  return staff.role !== "owner" && invitation.role === "owner";
}

/** Keeps who did what to someone's access. Without `by` it wasn't a person. */
export async function recordChange(
  ctx: MutationCtx,
  type: StaffChange["type"],
  staffId: Id<"staff">,
  role: Role,
  by?: Id<"staff">,
) {
  await ctx.db.insert("staffChanges", { type, actorId: by, staffId, role });
}

export async function staffByEmail(
  ctx: QueryCtx,
  email: string,
  status: "invited" | "active",
) {
  return await ctx.db
    .query("staff")
    .withIndex("by_email", (q) => q.eq("email", email).eq("status", status))
    .first();
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function toPerson(staff: Doc<"staff">): Person {
  return {
    id: staff._id,
    name: staff.name || staff.email || "Former staff member",
    image: staff.image ?? null,
    removed: staff.status === "removed",
  };
}

/** Looks people up by id, reading each of them once. */
export function peopleLoader(ctx: QueryCtx) {
  const loaded = new Map<Id<"staff">, Promise<Person>>();
  return (id: Id<"staff">) => {
    let person = loaded.get(id);
    if (!person) {
      person = ctx.db.get("staff", id).then((staff) => {
        // Rows of people who joined are never deleted.
        if (!staff) throw new Error(`Staff row ${id} is missing`);
        return toPerson(staff);
      });
      loaded.set(id, person);
    }
    return person;
  };
}

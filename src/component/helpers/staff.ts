import type { Infer } from "convex/values";
import type { BackOfficeUser, Person, vActor } from "../../shared.js";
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

export async function requireOwner(
  ctx: MutationCtx,
  actor: Infer<typeof vActor>,
) {
  const staff = await requireActor(ctx, actor);
  if (staff.role !== "owner") {
    fail("not_owner", "Only owners can manage staff.");
  }
  return staff;
}

export function profile(user: BackOfficeUser) {
  return {
    name: user.name.trim() || user.email,
    image: user.image ?? undefined,
    // An unverified address could be anyone's, so owners never get to see it.
    ...(user.emailVerified && { email: normalizeEmail(user.email) }),
  };
}

export async function updateProfile(
  ctx: MutationCtx,
  staff: Doc<"staff">,
  user: BackOfficeUser,
) {
  const next = { email: staff.email, ...profile(user) };
  if (
    next.name !== staff.name ||
    next.image !== staff.image ||
    next.email !== staff.email
  ) {
    await ctx.db.patch("staff", staff._id, next);
  }
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function toPerson(staff: Doc<"staff">): Person {
  return {
    id: staff._id,
    name: staff.name ?? staff.email,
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

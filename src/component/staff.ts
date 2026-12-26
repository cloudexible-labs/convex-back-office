import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import {
  LIMITS,
  vActor,
  vMe,
  vRole,
  vStaffChange,
  vStaffMember,
  vUser,
  type Role,
  type StaffMember,
} from "../shared.js";
import type { Doc, Id } from "./_generated/dataModel.js";
import { internal } from "./_generated/api.js";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { endConnections } from "./helpers/connections.js";
import { fail } from "./helpers/errors.js";
import {
  checkOwner,
  claimableInvitation,
  currentStaff,
  endInvitation,
  forgetDetails,
  isPromotion,
  normalizeEmail,
  profile,
  recordChange,
  requireOwner,
  requirePerson,
  requireStaff,
  staffByEmail,
  staffByUserId,
  toPerson,
  updateProfile,
} from "./helpers/staff.js";
import { limitPage } from "./helpers/tasks.js";

/** Where a signed-in person stands. Never throws, so an app can always ask. */
export const me = query({
  args: { user: vUser },
  returns: vMe,
  handler: async (ctx, { user }) => {
    const staff = await staffByUserId(ctx, user.id);
    const invitation = await claimableInvitation(ctx, user, staff);
    if (
      staff?.status === "active" &&
      !(invitation && isPromotion(staff, invitation))
    ) {
      return { status: "active" as const, staff: toMember(staff) };
    }
    if (invitation) {
      return {
        status: "invited" as const,
        email: invitation.email,
        role: invitation.role,
      };
    }
    return {
      status: "not_staff" as const,
      email: user.email,
      emailVerified: user.emailVerified,
    };
  },
});

/** Claims the caller's invitation. Joining again changes nothing. */
export const join = mutation({
  args: { user: vUser },
  returns: v.null(),
  handler: async (ctx, { user }) => {
    const staff = await staffByUserId(ctx, user.id);
    const invitation = await claimableInvitation(ctx, user, staff);
    if (staff?.status === "active") {
      if (invitation && isPromotion(staff, invitation)) {
        await ctx.db.patch("staff", staff._id, { role: "owner" });
        await endInvitation(ctx, invitation, staff._id);
        await recordChange(ctx, "joined", staff._id, "owner", staff._id);
      }
      await updateProfile(ctx, staff, user);
      return null;
    }
    if (!invitation) {
      fail(
        "not_staff",
        user.emailVerified
          ? `There is no invitation for ${user.email}.`
          : "Verify your email address first, then try again.",
      );
    }
    // Someone removed and invited again gets their old row back, so what they
    // wrote before is still theirs.
    if (staff) await endInvitation(ctx, invitation, staff._id);
    const row = staff ?? invitation;
    const { role } = invitation;
    await ctx.db.patch("staff", row._id, {
      status: "active",
      userId: user.id,
      role,
      ...profile(user, row),
    });
    await recordChange(ctx, "joined", row._id, role, row._id);
    return null;
  },
});

/** Everyone with access, by name, then open invitations. */
export const list = query({
  args: { userId: v.string() },
  returns: v.array(vStaffMember),
  handler: async (ctx, args) => {
    await requireStaff(ctx, args.userId);
    // Complete, because `add` and `join` keep both under the limit.
    const active = await withStatus(ctx, "active").take(LIMITS.staff);
    const invited = await withStatus(ctx, "invited").take(LIMITS.staff);
    const byName = (a: StaffMember, b: StaffMember) =>
      (a.name ?? a.email).localeCompare(b.name ?? b.email);
    return [
      ...active.map(toMember).sort(byName),
      ...invited.map(toMember).sort(byName),
    ];
  },
});

/** Who gave and took away access, newest first. For owners. */
export const changes = query({
  args: { userId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vStaffChange),
  handler: async (ctx, args) => {
    checkOwner(await requireStaff(ctx, args.userId));
    const result = await ctx.db
      .query("staffChanges")
      .order("desc")
      .paginate(limitPage(args.paginationOpts));
    return {
      ...result,
      page: await Promise.all(
        result.page.map(async (change) => ({
          id: change._id,
          at: change._creationTime,
          type: change.type,
          by: change.actorId ? await actorOf(ctx, change.actorId) : null,
          ...(await namesOf(ctx, change.staffId)),
          role: change.role,
        })),
      ),
    };
  },
});

export const add = mutation({
  args: { actor: vActor, email: v.string(), role: vRole },
  returns: v.string(),
  handler: async (ctx, args) => {
    requirePerson(args.actor);
    const owner = await requireOwner(ctx, args.actor);
    const email = validEmail(args.email);
    if (await staffByEmail(ctx, email, "active")) {
      fail(
        "conflict",
        `${email} is already on the staff list. If they have a new account and can’t get in, remove them first.`,
      );
    }
    if (await staffByEmail(ctx, email, "invited")) {
      fail("conflict", `${email} has already been invited.`);
    }
    await checkRoomForInvitation(ctx);
    const { role } = args;
    const staffId = await invite(ctx, email, role);
    await recordChange(ctx, "invited", staffId, role, owner._id);
    return staffId;
  },
});

export const setRole = mutation({
  args: { actor: vActor, staffId: v.string(), role: vRole },
  returns: v.null(),
  handler: async (ctx, args) => {
    requirePerson(args.actor);
    const owner = await requireOwner(ctx, args.actor);
    const staff = await currentStaff(ctx, args.staffId);
    const { role } = args;
    if (staff.role === role) return null;
    if (role !== "owner") await protectLastOwner(ctx, staff);
    await ctx.db.patch("staff", staff._id, { role });
    await recordChange(ctx, "role_changed", staff._id, role, owner._id);
    return null;
  },
});

/**
 * Takes away access at once, also for the AI apps they connected, or withdraws
 * an invitation.
 */
export const remove = mutation({
  args: { actor: vActor, staffId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    requirePerson(args.actor);
    const owner = await requireOwner(ctx, args.actor);
    const staff = await currentStaff(ctx, args.staffId);
    if (staff.status === "invited") {
      await endInvitation(ctx, staff);
      await recordChange(ctx, "withdrawn", staff._id, staff.role, owner._id);
      return null;
    }
    await protectLastOwner(ctx, staff);
    await ctx.db.patch("staff", staff._id, {
      status: "removed",
      removedAt: Date.now(),
    });
    const invitation = await staffByEmail(ctx, staff.email, "invited");
    if (invitation) await endInvitation(ctx, invitation, staff._id);
    if (staff.userId) await endConnections(ctx, staff.userId);
    await recordChange(ctx, "removed", staff._id, staff.role, owner._id);
    return null;
  },
});

/**
 * For the app itself, for when it deletes or blocks an account. It takes away
 * access like `remove`, and with it their address and picture, also of someone
 * who was removed before. Their row stays, so whoever is only blocked gets
 * their work back when they are invited again, and signing in brings the rest.
 *
 * It does nothing for anyone Back Office doesn't know, so an app can always call
 * it, and says so, as the app may have passed the wrong id. The last owner goes
 * too, as nobody should keep access that the app took away: `addOwner` is the
 * way back in.
 */
export const endAccess = mutation({
  args: {
    /** The `id` that the app's `getUser` returns for them. */
    userId: v.string(),
    /**
     * The verified address of their account. An invitation that they never
     * accepted can only be found with it. Leave out one that isn't verified, as
     * it can be another person's.
     */
    email: v.optional(v.string()),
    /** Takes their name off their work too. */
    forgetName: v.optional(v.boolean()),
  },
  returns: v.object({
    /** Whether `userId` is someone who is on the staff list, or was. */
    found: v.boolean(),
    /**
     * Whether someone with their address is still on the staff list, under
     * another id. If that is the same person, `userId` was wrong.
     */
    emailStillListed: v.boolean(),
  }),
  handler: async (ctx, { userId, email = "", forgetName = false }) => {
    const staff = await staffByUserId(ctx, userId);
    if (staff) {
      await ctx.db.patch("staff", staff._id, {
        status: "removed",
        removedAt: Date.now(),
      });
      await forgetDetails(ctx, staff, forgetName);
      if (staff.status === "active") {
        await recordChange(ctx, "removed", staff._id, staff.role);
      }
    }
    let emailStillListed = false;
    for (const address of new Set([staff?.email, normalizeEmail(email)])) {
      if (!address) continue;
      const invitation = await staffByEmail(ctx, address, "invited");
      if (invitation) {
        await endInvitation(ctx, invitation, staff?._id);
        await recordChange(ctx, "withdrawn", invitation._id, invitation.role);
      }
      await forgetAddress(ctx, address, forgetName);
      if (await staffByEmail(ctx, address, "active")) emailStillListed = true;
    }
    if (staff) await endConnections(ctx, userId);
    return { found: staff !== null, emailStillListed };
  },
});

/** Goes on where `forgetAddress` stopped, from the address of this row. */
export const forget = internalMutation({
  // Not the address itself, as Convex keeps arguments for days.
  args: { staffId: v.id("staff"), forgetName: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { staffId, forgetName }) => {
    const staff = await ctx.db.get("staff", staffId);
    if (staff?.email) await forgetAddress(ctx, staff.email, forgetName);
    return null;
  },
});

/** The reader's own entry in `list`. */
export const self = query({
  args: { userId: v.string() },
  returns: vStaffMember,
  handler: async (ctx, args) => toMember(await requireStaff(ctx, args.userId)),
});

/**
 * Invites an owner, from the command line. Internal, so an app can't expose it
 * by accident. For the first owner, and the way back in when no owner can get
 * in any more.
 */
export const addOwner = internalMutation({
  args: { email: v.string() },
  returns: v.string(),
  handler: async (ctx, args) => {
    const email = validEmail(args.email);
    // Always a new one, as someone who was removed can't claim an invitation
    // from before that.
    const invitation = await staffByEmail(ctx, email, "invited");
    if (invitation) await endInvitation(ctx, invitation);
    await checkRoomForInvitation(ctx);
    const staffId = await invite(ctx, email, "owner");
    await recordChange(ctx, "invited", staffId, "owner");
    const invited = `${email} is invited as an owner. Sign in with that email and open the Back Office to join.`;
    // Whoever is on the list with this address may have lost their account, or
    // have changed their address since. Only a sign-in shows who has it now, so
    // that row is left as it is.
    const active = await staffByEmail(ctx, email, "active");
    if (!active) return invited;
    const role = active.role === "owner" ? "an owner" : "a member";
    return `${invited} Someone with this address is already on the staff list as ${role}, and stays there. If that is an old account, remove it after joining.`;
  },
});

function withStatus(ctx: QueryCtx, status: "invited" | "active") {
  return ctx.db
    .query("staff")
    .withIndex("by_status", (q) => q.eq("status", status));
}

async function invite(ctx: MutationCtx, email: string, role: Role) {
  return await ctx.db.insert("staff", { status: "invited", email, role });
}

const FORGET_AT_ONCE = 100;

/**
 * Clears an address from everyone who is off the list: invitations that ended,
 * and earlier accounts of the same person. Another account that has it and is
 * still on the list keeps it.
 */
async function forgetAddress(
  ctx: MutationCtx,
  email: string,
  forgetName: boolean,
) {
  const rows = await ctx.db
    .query("staff")
    .withIndex("by_email", (q) => q.eq("email", email).eq("status", "removed"))
    .take(FORGET_AT_ONCE + 1);
  const next = rows.at(FORGET_AT_ONCE);
  for (const row of rows.slice(0, FORGET_AT_ONCE)) {
    await forgetDetails(ctx, row, forgetName);
  }
  if (next) {
    await ctx.scheduler.runAfter(0, internal.staff.forget, {
      staffId: next._id,
      forgetName,
    });
  }
}

/** Who made a change, with the address, as anyone can change their own name. */
async function actorOf(ctx: QueryCtx, staffId: Id<"staff">) {
  const staff = await ctx.db.get("staff", staffId);
  // Rows of people who joined are never deleted.
  if (!staff) throw new Error(`Staff row ${staffId} is missing`);
  return { ...toPerson(staff), email: staff.email || null };
}

/** Whom a change was about. Both are null when nothing is known any more. */
async function namesOf(ctx: QueryCtx, staffId: Id<"staff">) {
  const row = await ctx.db.get("staff", staffId);
  const staff = row?.personId ? await ctx.db.get("staff", row.personId) : row;
  return { name: staff?.name || null, email: staff?.email || null };
}

async function protectLastOwner(ctx: MutationCtx, staff: Doc<"staff">) {
  if (staff.status !== "active" || staff.role !== "owner") return;
  const owners = await ctx.db
    .query("staff")
    .withIndex("by_status", (q) => q.eq("status", "active").eq("role", "owner"))
    .take(2);
  if (owners.length < 2) {
    fail(
      "conflict",
      "This is the last owner. Make someone else an owner first.",
    );
  }
}

async function checkRoomForInvitation(ctx: MutationCtx) {
  const active = await withStatus(ctx, "active").take(LIMITS.staff);
  const invited = await withStatus(ctx, "invited").take(LIMITS.staff);
  if (active.length + invited.length >= LIMITS.staff) {
    fail("conflict", `There can be at most ${LIMITS.staff} people on staff.`);
  }
}

function validEmail(input: string) {
  const email = normalizeEmail(input);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    fail("invalid", "Enter a valid email address.");
  }
  return email;
}

function toMember(staff: Doc<"staff">): StaffMember {
  return {
    id: staff._id,
    // Callers only pass people who are on the list.
    status: staff.status === "invited" ? "invited" : "active",
    role: staff.role,
    email: staff.email,
    name: staff.name ?? null,
    image: staff.image ?? null,
  };
}

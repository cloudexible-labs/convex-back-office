import { v } from "convex/values";
import { LIMITS, vActor } from "../shared.js";
import type { Doc } from "./_generated/dataModel.js";
import {
  mutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server.js";
import { fail } from "./helpers/errors.js";
import {
  approvalsOf,
  endRequest,
  latestVersion,
  requested,
  requireFile,
  requireVersion,
} from "./helpers/files.js";
import { moveTask } from "./helpers/moves.js";
import { requireActor, requirePerson } from "./helpers/staff.js";
import {
  addEvent,
  openRequest,
  requireTask,
  type Author,
} from "./helpers/tasks.js";

/**
 * Asks for approval of the latest version of a file on a task, and moves the
 * task to Needs you. Asking the same again gives the same request.
 */
export const request = mutation({
  args: {
    actor: vActor,
    taskId: v.string(),
    versionId: v.string(),
    /** What happens after the approval. Without it, that finishes the task. */
    nextStep: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const task = await requireTask(ctx, args.taskId);
    const version = await requireVersion(ctx, args.versionId);
    const file = await requireFile(ctx, version.fileId);
    const nextStep = validNextStep(args.nextStep ?? "");

    if (file.taskId !== task._id) {
      fail("conflict", "This file isn't on this task. Add it first.");
    }
    if (task.archivedAt !== undefined || task.status === "done") {
      fail("conflict", "This task is done. Move it out of Done first.");
    }
    if ((await latestVersion(ctx, file._id))._id !== version._id) {
      fail("conflict", "There is a newer version. Ask for approval of that.");
    }
    const waiting = await openRequest(ctx, task._id);
    if (waiting) {
      if (waiting.versionId === version._id && waiting.nextStep === nextStep) {
        return waiting._id;
      }
      fail(
        "conflict",
        "This task is waiting for an approval already. Withdraw that request first.",
      );
    }
    const approvals = await approvalsOf(ctx, file._id);
    if (approvals.some((one) => one.versionId === version._id)) {
      fail("conflict", "This version is approved already.");
    }

    const id = await ctx.db.insert("approvals", {
      taskId: task._id,
      fileId: file._id,
      versionId: version._id,
      nextStep,
      requestedBy: staff._id,
      via: args.actor.via,
    });
    await addEvent(ctx, by, task._id, {
      type: "approval_requested",
      file: { id: file._id, name: file.name },
      version: version.number,
      nextStep: nextStep ?? null,
    });
    if (task.status !== "needs_you") {
      await moveTask(ctx, by, task, "needs_you");
    }
    return id;
  },
});

/** Ends a request. The task stays where it is. */
export const withdraw = mutation({
  args: { actor: vActor, approvalId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireActor(ctx, args.actor);
    const by = { staffId: staff._id, via: args.actor.via };
    const approval = await find(ctx, args.approvalId);
    if (!approval) return null;
    if (approval.approved) fail("conflict", "This is approved already.");
    await endRequest(ctx, by, approval, "withdrawn");
    return null;
  },
});

/**
 * Approves a version, only as the person saw it: `versionId` is the one that
 * was on their screen, and a request never changes once it is made.
 */
export const approve = mutation({
  args: { actor: vActor, approvalId: v.string(), versionId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    requirePerson(args.actor);
    const staff = await requireActor(ctx, args.actor);
    const approval = await find(ctx, args.approvalId);
    if (approval?.versionId !== args.versionId) {
      fail(
        "conflict",
        "This request has changed or ended, so nothing was approved. Look at the task again.",
      );
    }
    // Two people, or one who pressed twice.
    if (approval.approved) return null;
    await settle(ctx, { staffId: staff._id, via: args.actor.via }, approval);
    return null;
  },
});

/**
 * The only place where a request becomes an approval, so whatever is in here
 * happens once for each approved version, and not at all if any of it fails.
 * Something Back Office does itself after an approval belongs here.
 */
async function settle(
  ctx: MutationCtx,
  by: Author,
  approval: Doc<"approvals">,
) {
  await ctx.db.patch("approvals", approval._id, {
    approved: { by: by.staffId, at: Date.now() },
  });
  await addEvent(ctx, by, approval.taskId, {
    type: "approved",
    ...(await requested(ctx, approval)),
  });
  const task = await requireTask(ctx, approval.taskId);
  const { nextStep } = approval;
  await moveTask(ctx, by, task, nextStep ? "in_progress" : "done");
  // Until someone's agent starts on it, or the task is moved.
  if (nextStep) await ctx.db.patch("tasks", task._id, { nextStep });
}

/** Null once it has ended without an approval. */
async function find(ctx: QueryCtx, approvalId: string) {
  const id = ctx.db.normalizeId("approvals", approvalId);
  if (!id) fail("not_found", "That request doesn't exist.");
  return await ctx.db.get("approvals", id);
}

function validNextStep(input: string) {
  const nextStep = input.trim();
  if (nextStep.length > LIMITS.nextStep) {
    fail(
      "invalid",
      `The next step can be at most ${LIMITS.nextStep} characters.`,
    );
  }
  return nextStep || undefined;
}

import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api.js";
import type { QueryCtx } from "./_generated/server.js";

export const {
  me,
  join,
  listStaff,
  addStaff,
  setStaffRole,
  removeStaff,
  getBoard,
  listColumn,
  listArchived,
  searchTasks,
  getTask,
  listTimeline,
  createTask,
  updateTask,
  moveTask,
  archiveTask,
  restoreTask,
  addComment,
  editComment,
  deleteComment,
} = createBackOffice(components.backOffice, {
  getUser: async (ctx: QueryCtx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    return {
      id: identity.tokenIdentifier,
      name: identity.name ?? "",
      email: identity.email ?? "",
      // A custom JWT provider passes claims on as they are named in the token.
      // With an OpenID Connect provider this is `identity.emailVerified`.
      emailVerified: identity.email_verified === true,
      image: identity.pictureUrl,
    };
  },
});

import { createBackOffice } from "convex-back-office";
import { components } from "./_generated/api.js";
import type { QueryCtx } from "./_generated/server.js";

export const {
  me,
  join,
  caller,
  listStaff,
  addStaff,
  setStaffRole,
  removeStaff,
  getSettings,
  setTimeZone,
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
  listSchedules,
  listEndedSchedules,
  getSchedule,
  listScheduleTasks,
  createSchedule,
  updateSchedule,
  pauseSchedule,
  resumeSchedule,
  endSchedule,
  getCalendar,
  addComment,
  editComment,
  deleteComment,
  startUpload,
  finishUpload,
  listFiles,
  getFile,
  listFileVersions,
  readFile,
  addFile,
  addFileVersion,
  renameFile,
  moveFile,
  deleteFile,
  requestApproval,
  withdrawApproval,
  approveVersion,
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

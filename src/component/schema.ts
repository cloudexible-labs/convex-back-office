import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  vApprovalEnd,
  vFileType,
  vPublicTemplateData,
  vRole,
  vRule,
  vScheduleStatus,
  vStaffChangeType,
  vStatus,
  vSuggestedSchedule,
  vVia,
} from "../shared.js";

/** The content of a version, as the server found it. Never changes. */
const contentFields = {
  storageId: v.id("_storage"),
  fileName: v.string(),
  type: vFileType,
  contentType: v.string(),
  size: v.number(),
};

/** With its name, so the timeline still makes sense once a file is deleted. */
const file = v.object({ id: v.id("files"), name: v.string() });

/** The template of a task, with the title it had then. */
const madeFrom = v.object({ id: v.id("templates"), title: v.string() });

export default defineSchema({
  // The only table with names, addresses and pictures of people, so that all of
  // someone's can go at once. Others have the id of a row here.
  staff: defineTable({
    // Rows are never deleted: people's names stay on what they wrote, and the
    // record of changes says who was invited. "removed" is also an invitation
    // that ended.
    status: v.union(
      v.literal("invited"),
      v.literal("active"),
      v.literal("removed"),
    ),
    role: vRole,
    // Always lowercase. It only decides access while the row is an invitation.
    // Empty once the app has ended their access with `endAccess`.
    email: v.string(),
    // The app's id for this person. Set when they join, and never changed.
    userId: v.optional(v.string()),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    // The last time, if ever. Someone who was removed can't claim an invitation
    // from before then, and what they allowed to connect is void.
    removedAt: v.optional(v.number()),
    // On an invitation for someone who had a row already: that row.
    personId: v.optional(v.id("staff")),
  })
    .index("by_userId", ["userId"])
    .index("by_email", ["email", "status"])
    .index("by_status", ["status", "role"]),

  // Who gave and took away access. Append-only.
  staffChanges: defineTable({
    type: vStaffChangeType,
    // Absent when it was the command line, or the app with `endAccess`.
    actorId: v.optional(v.id("staff")),
    // Whom it was about. Their row says who that is, also after they changed
    // their name or address.
    staffId: v.id("staff"),
    role: vRole,
  }),

  // Small documents, because the board loads hundreds at a time. Descriptions
  // are kept apart for the same reason.
  tasks: defineTable({
    number: v.number(),
    title: v.string(),
    status: vStatus,
    // Position within the column, lowest first. See helpers/rank.ts. Absent in
    // Open, which is in start order.
    rank: v.optional(v.string()),
    startAt: v.number(),
    // Which turn of a schedule this is. The date is the one the schedule gave
    // it, also after someone picks another start time. Each date of a schedule
    // has one task at most.
    occurrence: v.optional(
      v.object({ scheduleId: v.id("schedules"), date: v.string() }),
    ),
    labels: v.array(v.string()),
    assigneeId: v.optional(v.id("staff")),
    // In In progress, what an approval left to do that nobody has started on.
    nextStep: v.optional(v.string()),
    createdBy: v.id("staff"),
    // Absent while the task is on the board.
    archivedAt: v.optional(v.number()),
  })
    .index("by_number", ["number"])
    // Both start with archivedAt so that archived tasks never slow the board
    // down. No open task has a rank, which leaves them in start order.
    .index("by_column", ["archivedAt", "status", "rank", "startAt"])
    .index("by_startAt", ["archivedAt", "startAt"])
    .index("by_assignee", ["assigneeId", "archivedAt", "status", "startAt"])
    // In the order they were made, which the one after it doesn't give.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_schedule", ["occurrence.scheduleId"])
    .index("by_occurrence", ["occurrence.scheduleId", "occurrence.date"])
    .searchIndex("search_title", { searchField: "title" }),

  descriptions: defineTable({
    ownerId: v.union(v.id("tasks"), v.id("schedules"), v.id("templates")),
    body: v.string(),
  }).index("by_ownerId", ["ownerId"]),

  // Work that comes up more than once. Its files are in the library.
  templates: defineTable({
    title: v.string(),
    summary: v.string(),
    labels: v.array(v.string()),
    needs: v.array(v.string()),
    schedule: v.optional(vSuggestedSchedule),
    // The public one it was copied from.
    source: v.optional(v.object({ repository: v.string(), id: v.string() })),
    createdBy: v.id("staff"),
  }),

  // What a task starts from, and the next tasks of a schedule. Each is a version
  // of a file from a template, which can't be deleted while it is used here.
  startingFiles: defineTable({
    ownerId: v.union(v.id("tasks"), v.id("schedules")),
    fileId: v.id("files"),
    versionId: v.id("versions"),
    // As it was called then, because the description may name it.
    name: v.string(),
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_fileId", ["fileId"]),

  // The public templates, as they were when they were last loaded. One row for
  // the repository, and one for each template in it.
  publicIndex: defineTable({
    repository: v.string(),
    // When the last try to load them began. Only what that one brings counts.
    startedAt: v.number(),
    // Absent until it has worked once.
    loadedAt: v.optional(v.number()),
    leftOut: v.number(),
    // Why the last try failed. What was loaded before that stays.
    problem: v.optional(v.string()),
  }),
  publicTemplates: defineTable(vPublicTemplateData).index("by_publicId", [
    "id",
  ]),

  // What a repeating task is made from, and when. Rows are never deleted.
  schedules: defineTable({
    status: vScheduleStatus,
    title: v.string(),
    labels: v.array(v.string()),
    // Kept when they are removed from staff, in case they come back.
    assigneeId: v.optional(v.id("staff")),
    rule: vRule,
    createdBy: v.id("staff"),
    // While it follows a template, the fields above, the description and the
    // starting files are kept the same as those of the template. So to stop
    // following is only to clear this. It is left behind when a schedule ends,
    // and when the template of one that has ended is deleted.
    templateId: v.optional(v.id("templates")),
    // What it was made from, also when it doesn't follow that, for its tasks to
    // say. With the title it had, for when it is deleted.
    madeFrom: v.optional(madeFrom),
    // The one unfinished occurrence, which is what keeps a second from being
    // made. An active schedule always has one.
    taskId: v.optional(v.id("tasks")),
    // Set when it ended because nothing was left before its end date, and not
    // because someone ended it. It goes on when its last task is reopened.
    ranOut: v.optional(v.literal(true)),
  })
    .index("by_status", ["status"])
    .index("by_templateId", ["templateId", "status"]),

  // One row, from the first time an owner changes something.
  settings: defineTable({ timeZone: v.string() }),

  comments: defineTable({
    taskId: v.id("tasks"),
    authorId: v.id("staff"),
    via: vVia,
    body: v.string(),
    // The last time. An edit isn't in the timeline.
    edited: v.optional(v.object({ at: v.number(), via: vVia })),
  }).index("by_edited", ["taskId", "edited.at"]),

  // The library. What is in a file is in its versions.
  files: defineTable({
    name: v.string(),
    // That of its latest version, so the library can be filtered by it.
    type: vFileType,
    // Absent while it is only in the library.
    taskId: v.optional(v.id("tasks")),
    // Set when a template has it to start from. Never together with a task.
    templateId: v.optional(v.id("templates")),
    // The comment it was added with. Only while it is on that task.
    commentId: v.optional(v.id("comments")),
    createdBy: v.id("staff"),
  })
    .index("by_type", ["type"])
    // In the order they were added, which the one after it doesn't give.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_taskId", ["taskId"])
    .index("by_taskId_and_type", ["taskId", "type"])
    .index("by_templateId", ["templateId"])
    .index("by_commentId", ["commentId"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["type", "taskId"],
    }),

  // Rows never change. A file always has one or more. Two of them can share what
  // is stored, when a file was copied.
  versions: defineTable({
    fileId: v.id("files"),
    number: v.number(),
    ...contentFields,
    createdBy: v.id("staff"),
    via: vVia,
  })
    .index("by_fileId", ["fileId", "number"])
    .index("by_storageId", ["storageId"]),

  // Requests that are waiting, and approvals. A request that ends without an
  // approval is deleted, and the timeline remembers it. So a task has at most
  // one row without `approved`, and a version at most one row.
  approvals: defineTable({
    taskId: v.id("tasks"),
    fileId: v.id("files"),
    versionId: v.id("versions"),
    nextStep: v.optional(v.string()),
    requestedBy: v.id("staff"),
    via: vVia,
    approved: v.optional(v.object({ by: v.id("staff"), at: v.number() })),
  })
    .index("by_taskId", ["taskId", "approved"])
    .index("by_fileId", ["fileId"]),

  // Files on their way in, from asking where to send one until it is used or
  // cleared away. See uploads.ts.
  uploads: defineTable({
    staffId: v.id("staff"),
    // Set once the file has arrived and is checked.
    content: v.optional(v.object(contentFields)),
  }),

  // The timeline. Append-only. A comment appears in it as an event that points
  // to the comment, so one index gives both in order.
  events: defineTable({
    taskId: v.id("tasks"),
    actorId: v.id("staff"),
    via: vVia,
    // Set when a schedule did this to its task. A task with nothing but these
    // still follows its schedule.
    fromSchedule: v.optional(v.literal(true)),
    change: v.union(
      v.object({
        type: v.literal("created"),
        // With its title, for when it is deleted.
        template: v.optional(madeFrom),
      }),
      v.object({ type: v.literal("commented"), commentId: v.id("comments") }),
      v.object({ type: v.literal("moved"), from: vStatus, to: vStatus }),
      v.object({
        type: v.literal("renamed"),
        from: v.string(),
        to: v.string(),
      }),
      v.object({ type: v.literal("described") }),
      v.object({ type: v.literal("starting_files_changed") }),
      v.object({
        type: v.literal("labeled"),
        added: v.array(v.string()),
        removed: v.array(v.string()),
      }),
      v.object({
        type: v.literal("assigned"),
        from: v.nullable(v.id("staff")),
        to: v.nullable(v.id("staff")),
      }),
      v.object({
        type: v.literal("rescheduled"),
        from: v.number(),
        to: v.number(),
      }),
      // Someone made it the first task of a schedule.
      v.object({ type: v.literal("repeated") }),
      v.object({ type: v.literal("archived") }),
      v.object({ type: v.literal("restored") }),
      v.object({ type: v.literal("file_added"), file }),
      v.object({ type: v.literal("file_removed"), file }),
      v.object({ type: v.literal("file_deleted"), file }),
      v.object({ type: v.literal("file_renamed"), file, from: v.string() }),
      v.object({
        type: v.literal("version_added"),
        file,
        version: v.number(),
      }),
      v.object({
        type: v.literal("approval_requested"),
        file,
        version: v.number(),
        nextStep: v.nullable(v.string()),
      }),
      v.object({
        type: v.literal("approval_ended"),
        file,
        version: v.number(),
        reason: vApprovalEnd,
      }),
      v.object({ type: v.literal("approved"), file, version: v.number() }),
    ),
  })
    // The timeline is in order of time, which the other index doesn't give.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_taskId", ["taskId"])
    .index("by_source", ["taskId", "fromSchedule"]),

  // How far someone's agents have followed a task, as moments in its timeline.
  // See helpers/news.ts.
  agentWork: defineTable({
    taskId: v.id("tasks"),
    staffId: v.id("staff"),
    // What an agent has read up to.
    read: v.number(),
    // What it had read when it last did something, so what it worked with.
    // Absent while it has only read.
    worked: v.optional(v.number()),
    // When one started on what was left after an approval, which isn't in the
    // timeline.
    startedStep: v.optional(v.number()),
  }).index("by_taskId", ["taskId", "staffId"]),

  // One row per name.
  counters: defineTable({
    name: v.union(
      // The last number given. Changing it makes two tasks created at once
      // conflict, so one of them is retried and gets the next number.
      v.literal("tasks"),
      // When the last stored file arrived that `uploads.sweep` has looked at.
      v.literal("swept"),
    ),
    value: v.number(),
  }).index("by_name", ["name"]),
});

import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { vRole, vRule, vScheduleStatus, vStatus, vVia } from "../shared.js";

export default defineSchema({
  staff: defineTable({
    // Removed people keep their row, so their name stays on what they wrote.
    status: v.union(
      v.literal("invited"),
      v.literal("active"),
      v.literal("removed"),
    ),
    role: vRole,
    // Always lowercase. It only decides access while the row is an invitation.
    email: v.string(),
    // The app's id for this person. Set when they join, and never changed.
    userId: v.optional(v.string()),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    // Someone who was removed can't claim an invitation from before then.
    removedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_email", ["email", "status"])
    .index("by_status", ["status", "role"]),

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
    createdBy: v.id("staff"),
    // Absent while the task is on the board.
    archivedAt: v.optional(v.number()),
  })
    .index("by_number", ["number"])
    // Both start with archivedAt so that archived tasks never slow the board
    // down. No open task has a rank, which leaves them in start order.
    .index("by_column", ["archivedAt", "status", "rank", "startAt"])
    .index("by_startAt", ["archivedAt", "startAt"])
    // In the order they were made, which the one after it doesn't give.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_schedule", ["occurrence.scheduleId"])
    .index("by_occurrence", ["occurrence.scheduleId", "occurrence.date"])
    .searchIndex("search_title", { searchField: "title" }),

  descriptions: defineTable({
    ownerId: v.union(v.id("tasks"), v.id("schedules")),
    body: v.string(),
  }).index("by_ownerId", ["ownerId"]),

  // What a repeating task is made from, and when. Rows are never deleted.
  schedules: defineTable({
    status: vScheduleStatus,
    title: v.string(),
    labels: v.array(v.string()),
    // Kept when they are removed from staff, in case they come back.
    assigneeId: v.optional(v.id("staff")),
    rule: vRule,
    createdBy: v.id("staff"),
    // The one unfinished occurrence, which is what keeps a second from being
    // made. An active schedule always has one.
    taskId: v.optional(v.id("tasks")),
    // Set when it ended because nothing was left before its end date, and not
    // because someone ended it. It goes on when its last task is reopened.
    ranOut: v.optional(v.literal(true)),
  }).index("by_status", ["status"]),

  // One row, from the first time an owner changes something.
  settings: defineTable({ timeZone: v.string() }),

  comments: defineTable({
    taskId: v.id("tasks"),
    authorId: v.id("staff"),
    via: vVia,
    body: v.string(),
    editedAt: v.optional(v.number()),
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
      v.object({ type: v.literal("created") }),
      v.object({ type: v.literal("commented"), commentId: v.id("comments") }),
      v.object({ type: v.literal("moved"), from: vStatus, to: vStatus }),
      v.object({
        type: v.literal("renamed"),
        from: v.string(),
        to: v.string(),
      }),
      v.object({ type: v.literal("described") }),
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
      v.object({ type: v.literal("archived") }),
      v.object({ type: v.literal("restored") }),
    ),
  })
    // The timeline is in order of time, which the other index doesn't give.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_taskId", ["taskId"])
    .index("by_source", ["taskId", "fromSchedule"]),

  // One row per name. Changing it makes two tasks created at once conflict, so
  // one of them is retried and gets the next number.
  counters: defineTable({
    name: v.literal("tasks"),
    value: v.number(),
  }).index("by_name", ["name"]),
});

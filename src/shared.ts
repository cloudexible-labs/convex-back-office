import { v, type Infer } from "convex/values";

// The words and shapes that the component, the server factory and the React
// interface agree on. Ids are plain strings here, because a component's ids
// mean nothing outside of it.

/** The board's columns, in order. Agents rely on them, so they are fixed. */
export const STATUSES = ["open", "in_progress", "needs_you", "done"] as const;
export const vStatus = v.union(
  v.literal("open"),
  v.literal("in_progress"),
  v.literal("needs_you"),
  v.literal("done"),
);
export type Status = Infer<typeof vStatus>;

export const vRole = v.union(v.literal("owner"), v.literal("member"));
export type Role = Infer<typeof vRole>;

/** How something was done: in the interface, or through the person's agent. */
export const vVia = v.union(v.literal("app"), v.literal("mcp"));
export type Via = Infer<typeof vVia>;

export const LIMITS = {
  /** A longer name is shortened, and a longer picture address left out. */
  name: 100,
  image: 2_000,
  title: 200,
  /** Task descriptions and comments, in characters. */
  text: 50_000,
  label: 50,
  labelsPerTask: 20,
  /** Active staff and open invitations together. */
  staff: 200,
  /** Cards the board loads per column. The rest come from `listColumn`. */
  boardColumn: 200,
  boardDone: 30,
  /** The most items one page of a paginated list returns. */
  page: 50,
  searchResults: 20,
  /** Schedules that haven't ended. */
  schedules: 100,
  /** The longest range the calendar shows: six weeks, with room to spare. */
  calendarDays: 45,
  /** The most tasks in one such range, and the most coming occurrences. */
  calendarItems: 1_000,
  /**
   * The most bytes in one version of a file. A Convex function can read and
   * return 16 MiB.
   */
  fileSize: 10 * 1024 * 1024,
  fileName: 200,
  versionsPerFile: 100,
  filesPerComment: 10,
  /** What happens after an approval, in characters. */
  nextStep: 500,
  templates: 100,
  filesPerTemplate: 10,
  /** What a template is for, in characters. */
  summary: 300,
  /** How many things a template needs, and the characters in one. */
  needs: 10,
  need: 200,
  /** Of one repository. */
  publicTemplates: 200,
  /** AI apps and keys of one person. */
  connections: 20,
  /** The most tasks in each part of what `agents.todo` returns. */
  agentTasks: 20,
} as const;

/** The signed-in person, as the app describes them. */
export const vUser = v.object({
  /** Must never change for a person, and never be given to someone else. */
  id: v.string(),
  name: v.string(),
  email: v.string(),
  emailVerified: v.boolean(),
  /** The address of a picture. The picture itself, as a data: URL, is ignored. */
  image: v.optional(v.union(v.string(), v.null())),
});
export type BackOfficeUser = Infer<typeof vUser>;

/** Who is making a change, and how. */
export const vActor = v.object({
  userId: v.string(),
  via: vVia,
  /** When given, the staff list picks up a changed name, picture or email. */
  user: v.optional(vUser),
});

export type ErrorCode =
  | "signed_out"
  | "not_staff"
  | "not_owner"
  /** Only for who wrote the comment, or for who added the file and owners. */
  | "not_author"
  /** Only a person in the interface can do this, and not their agent. */
  | "app_only"
  /** The app's own `beforeGivingAccess` said no, in these words. */
  | "refused"
  | "not_found"
  /** The input breaks a rule. The message says which. */
  | "invalid"
  /** The input was fine, but not for how things are now. */
  | "conflict";
/** The `data` of every ConvexError thrown by Back Office. */
export type BackOfficeError = { code: ErrorCode; message: string };

/** Someone as shown next to their work. */
export const vPerson = v.object({
  id: v.string(),
  name: v.string(),
  image: v.nullable(v.string()),
  /** True once they no longer have access. */
  removed: v.boolean(),
});
export type Person = Infer<typeof vPerson>;

export const vStaffMember = v.object({
  id: v.string(),
  status: v.union(v.literal("invited"), v.literal("active")),
  role: vRole,
  email: v.string(),
  /** Null until they join. */
  name: v.nullable(v.string()),
  image: v.nullable(v.string()),
});
export type StaffMember = Infer<typeof vStaffMember>;

export const vStaffChangeType = v.union(
  v.literal("invited"),
  v.literal("joined"),
  v.literal("role_changed"),
  v.literal("removed"),
  /** An invitation that was taken back. */
  v.literal("withdrawn"),
);

/** Something that changed who has access. */
export const vStaffChange = v.object({
  id: v.string(),
  at: v.number(),
  type: vStaffChangeType,
  /**
   * Who did it. Null for the command line, which can only invite, and for the
   * app itself, which can only remove people and withdraw invitations. The
   * address is null once the app has ended their access.
   */
  by: v.nullable(
    v.object({ ...vPerson.fields, email: v.nullable(v.string()) }),
  ),
  /**
   * Whom it was about, as they are listed now. The name is null for someone who
   * never joined, and the address once the app has ended their access.
   */
  name: v.nullable(v.string()),
  email: v.nullable(v.string()),
  /** The one they have since, or had until then. */
  role: vRole,
});
export type StaffChange = Infer<typeof vStaffChange>;

export const vMe = v.union(
  v.object({
    status: v.literal("not_staff"),
    email: v.string(),
    /** An invitation can't be seen or claimed until this is true. */
    emailVerified: v.boolean(),
  }),
  // Also for a member who is invited as an owner, until they accept.
  v.object({ status: v.literal("invited"), email: v.string(), role: vRole }),
  v.object({ status: v.literal("active"), staff: vStaffMember }),
);
export type Me = (Infer<typeof vMe> | { status: "signed_out" }) & {
  /** What the app calls this Back Office. */
  backOfficeName: string;
};

export const vSettings = v.object({
  /** An IANA time zone. UTC until an owner sets one. */
  timeZone: v.string(),
  /** False until an owner sets it, so the interface can ask for it. */
  isTimeZoneSet: v.boolean(),
});
export type Settings = Infer<typeof vSettings>;

/**
 * Why nobody can be sent to this Back Office: the app's address isn't set, or
 * isn't one. AI apps can't sign in then, and agents have no links to give.
 */
export type AppUrlProblem = {
  /** The environment variable it comes from. */
  variable: string;
  /** False when it has something in it that isn't an address. */
  isMissing: boolean;
  /** What to run, with an example for the address. */
  command: string;
};

/** What `getSettings` returns. */
export type AppSettings = Settings & { appUrlProblem: AppUrlProblem | null };

export const vWeekday = v.union(
  v.literal("mon"),
  v.literal("tue"),
  v.literal("wed"),
  v.literal("thu"),
  v.literal("fri"),
  v.literal("sat"),
  v.literal("sun"),
);
export type Weekday = Infer<typeof vWeekday>;

/** An AI app that works as someone, or a key they made for one. */
export const vConnection = v.object({
  id: v.string(),
  kind: v.union(v.literal("sign_in"), v.literal("key")),
  /** What the app calls itself, or what the person called the key. */
  name: v.string(),
  person: vPerson,
  createdAt: v.number(),
  /** To the minute, or null while it hasn't been used. */
  lastUsedAt: v.nullable(v.number()),
  /** When it stops working by itself. Null for most, which don't. */
  endsAt: v.nullable(v.number()),
});
export type Connection = Infer<typeof vConnection>;

/** An AI app that asks to be connected. */
export const vConnectionRequest = v.object({
  /** What it calls itself, which nobody has checked. */
  clientName: v.nullable(v.string()),
  /**
   * Where the person goes afterwards, which is what tells who is asking. Null
   * for an agent without a browser. It waits, and shows them `userCode`.
   */
  redirectUri: v.nullable(v.string()),
  /** To compare with the one that the agent shows. */
  userCode: v.nullable(v.string()),
  status: v.union(
    v.literal("pending"),
    v.literal("approved"),
    v.literal("denied"),
  ),
});
export type ConnectionRequest = Infer<typeof vConnectionRequest>;

/**
 * How long an agent without a browser can go on after someone allowed it. It
 * can't renew that, because what it was given may end up in a chat.
 */
export const CODE_ACCESS_MS = 60 * 60 * 1000;

/** "/backoffice/" and "backoffice" both become "/backoffice", and "/" "". */
export function cleanBasePath(basePath: string) {
  const path = basePath.replace(/^\/+|\/+$/g, "");
  // Written the way the address bar has it: "/é" is "/%C3%A9" there.
  return path ? new URL(`/${path}`, "http://localhost").pathname : "";
}

/** What AI apps list it under, made from its name: "acme-back-office". */
export function serverName(name: string) {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return words || "back-office";
}

const ruleFields = {
  /** 2 with the unit "week" is every other week. */
  interval: v.number(),
  /** On a 24-hour clock in the Back Office's time zone, such as "09:00". */
  time: v.string(),
  /**
   * As "2027-01-04". Intervals are counted from here, and it sets the day of
   * the month for months and years.
   */
  startDate: v.string(),
  /** The last day it can fall on, or null to go on. */
  endDate: v.nullable(v.string()),
};
/** When a schedule repeats. */
export const vRule = v.union(
  v.object({
    unit: v.union(v.literal("day"), v.literal("month"), v.literal("year")),
    ...ruleFields,
  }),
  v.object({
    unit: v.literal("week"),
    /** Weeks start on Monday. */
    weekdays: v.array(vWeekday),
    ...ruleFields,
  }),
);
export type Rule = Infer<typeof vRule>;

/**
 * When a template suggests to repeat. A rule without dates, as those depend on
 * when it is used. `suggestedRule` adds them.
 */
export const vSuggestedSchedule = v.union(
  v.object({
    unit: v.literal("day"),
    interval: v.number(),
    time: v.string(),
  }),
  v.object({
    unit: v.literal("week"),
    interval: v.number(),
    weekdays: v.array(vWeekday),
    time: v.string(),
  }),
  v.object({
    unit: v.literal("month"),
    interval: v.number(),
    /** Of the month, from 1. */
    day: v.number(),
    time: v.string(),
  }),
  v.object({
    unit: v.literal("year"),
    interval: v.number(),
    /** From 1. */
    month: v.number(),
    day: v.number(),
    time: v.string(),
  }),
);
export type SuggestedSchedule = Infer<typeof vSuggestedSchedule>;

/** A task as shown on the board and in lists. */
const cardFields = {
  id: v.string(),
  number: v.number(),
  title: v.string(),
  status: vStatus,
  labels: v.array(v.string()),
  assignee: v.nullable(vPerson),
  /** Once this has come, an open task is ready. A day later it is overdue. */
  startAt: v.number(),
  /** The schedule it is an occurrence of, or null. */
  scheduleId: v.nullable(v.string()),
  createdAt: v.number(),
  /** Null while the task is on the board. */
  archivedAt: v.nullable(v.number()),
  /** Whether someone has to approve a file before it can go on. */
  awaitsApproval: v.boolean(),
};
export const vTaskCard = v.object(cardFields);
export type TaskCard = Infer<typeof vTaskCard>;

/**
 * How the interface can show a file. The server decides it from the content and
 * the name, whatever the browser said. "other" is only for downloading.
 */
export const vFileType = v.union(
  v.literal("html"),
  v.literal("markdown"),
  v.literal("text"),
  v.literal("image"),
  v.literal("other"),
);
export type FileType = Infer<typeof vFileType>;

/** A request to approve one version, until it is approved and after. */
export const vApproval = v.object({
  id: v.string(),
  /** What happens once it is approved, or null when that finishes the task. */
  nextStep: v.nullable(v.string()),
  requestedBy: vPerson,
  via: vVia,
  requestedAt: v.number(),
  /** Both null while it is waiting. */
  approvedBy: v.nullable(vPerson),
  approvedAt: v.nullable(v.number()),
});
export type Approval = Infer<typeof vApproval>;

/** One version of a file. It never changes, except for its approval. */
export const vFileVersion = v.object({
  id: v.string(),
  /** 1 for the first. */
  number: v.number(),
  /** The name it was uploaded with, for downloading. */
  fileName: v.string(),
  type: vFileType,
  size: v.number(),
  createdBy: vPerson,
  via: vVia,
  createdAt: v.number(),
  approval: v.nullable(vApproval),
});
export type FileVersion = Infer<typeof vFileVersion>;

export const vFile = v.object({
  id: v.string(),
  name: v.string(),
  /** The task it is on, or null when it is only in the library. */
  task: v.nullable(
    v.object({ id: v.string(), number: v.number(), title: v.string() }),
  ),
  /** The template that has it to start from. Then it is on no task. */
  template: v.nullable(v.object({ id: v.string(), title: v.string() })),
  /** The comment it was added with, while it is on that task. */
  commentId: v.nullable(v.string()),
  createdBy: vPerson,
  createdAt: v.number(),
  /** The latest one. Only this one can be waiting for approval. */
  version: vFileVersion,
  /**
   * The number of the newest version that is approved, or null. When it isn't
   * that of `version`, a newer one came since, which nobody has approved.
   */
  approvedVersion: v.nullable(v.number()),
  /**
   * Whether the reader may delete it. Not when something about it is approved,
   * or when a task or a schedule starts from it.
   */
  canDelete: v.boolean(),
});
export type LibraryFile = Infer<typeof vFile>;

export const vFileContent = v.object({
  fileName: v.string(),
  type: vFileType,
  /**
   * Safe to give a browser for these bytes: a picture's own type, plain text
   * for all text including HTML, or a download. For text it ends with the
   * charset to read it with, such as "; charset=utf-8".
   */
  contentType: v.string(),
  content: v.bytes(),
});
export type FileContent = Infer<typeof vFileContent>;

/**
 * A file that a template gave a task to start from, as it was then. This name
 * and version stay, whatever happens to the file and the template later.
 */
export const vStartingFile = v.object({
  fileId: v.string(),
  name: v.string(),
  version: vFileVersion,
});
export type StartingFile = Infer<typeof vStartingFile>;

/** The template of a task, as it was called then. */
const vMadeFrom = v.object({ id: v.nullable(v.string()), title: v.string() });

/** Everything on the task page except its files and its timeline. */
export const vTask = v.object({
  ...cardFields,
  /** Markdown. */
  description: v.string(),
  createdBy: vPerson,
  /** What it was made from, or null. The id is null once that is deleted. */
  template: v.nullable(vMadeFrom),
  startingFiles: v.array(vStartingFile),
  /** The file whose latest version is waiting to be approved, or null. */
  awaitingApproval: v.nullable(vFile),
  /** When anything about it changed last, comments included. */
  changedAt: v.number(),
});
export type Task = Infer<typeof vTask>;

/** What changed on a task since an agent saw it. The last thing, if several. */
export const vNews = v.object({
  by: vPerson,
  at: v.number(),
  /** A `change` in the timeline, or an edited comment, which isn't in there. */
  change: v.string(),
  /** Of the comment that was written or edited. */
  commentId: v.nullable(v.string()),
});
export type News = Infer<typeof vNews>;

/** What there is to do when someone tells their agent to go through it all. */
export const vTodo = v.object({
  tasks: v.array(
    v.object({
      task: vTaskCard,
      why: v.union(
        /** Open, and its start time has come. */
        v.object({ type: v.literal("ready") }),
        /** Approved, with something left to do. */
        v.object({
          type: v.literal("approved"),
          nextStep: v.string(),
          /** What came after the approval, such as "wait until Friday". */
          news: v.nullable(vNews),
        }),
        /** In Needs you, and someone reacted. */
        v.object({ type: v.literal("news"), news: vNews }),
      ),
    }),
  ),
  /** Being worked on, by the person or an agent, or left by one that stopped. */
  inProgress: v.array(
    v.object({
      task: vTaskCard,
      startedAt: v.number(),
      startedBy: vPerson,
      via: vVia,
      /** Null too when no agent has worked on it. */
      news: v.nullable(vNews),
    }),
  ),
  /** In Needs you, with nothing new for the agent. */
  waiting: v.array(vTaskCard),
  /** Which of them have more than fits. */
  hasMore: v.object({
    tasks: v.boolean(),
    inProgress: v.boolean(),
    waiting: v.boolean(),
  }),
});
export type Todo = Infer<typeof vTodo>;

/** Ended is for good. */
export const vScheduleStatus = v.union(
  v.literal("active"),
  v.literal("paused"),
  v.literal("ended"),
);
export type ScheduleStatus = Infer<typeof vScheduleStatus>;

/** A schedule as shown in a list. */
const scheduleCardFields = {
  id: v.string(),
  title: v.string(),
  status: vScheduleStatus,
  labels: v.array(v.string()),
  /** Who its tasks go to. While they are `removed`, its tasks go to nobody. */
  assignee: v.nullable(vPerson),
  rule: vRule,
  /**
   * The template it follows, or null. Its title, description, labels and
   * starting files are then those of the template. Null once it has ended.
   */
  template: v.nullable(v.object({ id: v.string(), title: v.string() })),
  /** Its unfinished task. An active schedule always has one. */
  task: v.nullable(vTaskCard),
  createdBy: vPerson,
  createdAt: v.number(),
};
export const vScheduleCard = v.object(scheduleCardFields);
export type ScheduleCard = Infer<typeof vScheduleCard>;

export const vSchedule = v.object({
  ...scheduleCardFields,
  /** Markdown. */
  description: v.string(),
  /** What its next tasks start from. */
  startingFiles: v.array(vStartingFile),
  /** Whether nobody has touched its unfinished task, which then changes along. */
  isTaskUntouched: v.boolean(),
  /** The date its unfinished task is for, also if that starts at another time. */
  taskDate: v.nullable(v.string()),
  /**
   * The latest dates that have a task, newest first, finished or not. None of
   * them comes again.
   */
  takenDates: v.array(v.string()),
});
export type Schedule = Infer<typeof vSchedule>;

/** What templates have, their own and the public ones. */
const templateFields = {
  title: v.string(),
  /** What it is for, in a sentence. Can be empty. */
  summary: v.string(),
  labels: v.array(v.string()),
  /** What it takes, for people to read, such as "PostHog (read access)". */
  needs: v.array(v.string()),
  schedule: v.nullable(vSuggestedSchedule),
};

const templateCardFields = {
  id: v.string(),
  ...templateFields,
  /** The public template it was copied from. */
  source: v.nullable(v.object({ repository: v.string(), url: v.string() })),
  createdBy: vPerson,
  createdAt: v.number(),
};
export const vTemplateCard = v.object(templateCardFields);
export type TemplateCard = Infer<typeof vTemplateCard>;

export const vTemplate = v.object({
  ...templateCardFields,
  /** Markdown. */
  description: v.string(),
  /** Oldest first. Tasks link to their latest versions. */
  files: v.array(vFile),
  /** The ones that follow it, so that change along with it. */
  schedules: v.array(vScheduleCard),
});
export type Template = Infer<typeof vTemplate>;

const publicFileFields = {
  name: v.string(),
  type: vFileType,
  size: v.number(),
};
const publicCardFields = {
  /** Never changes, and is the name of its folder. */
  id: v.string(),
  ...templateFields,
  /** Of all of it, files included. Another one means that something changed. */
  sha256: v.string(),
};

/** All of a public template, as it is kept here. */
export const vPublicTemplateData = v.object({
  ...publicCardFields,
  description: v.string(),
  files: v.array(v.object({ ...publicFileFields, content: v.string() })),
});
export type PublicTemplateData = Infer<typeof vPublicTemplateData>;

export const vPublicTemplate = v.object({
  ...vPublicTemplateData.fields,
  /** Where it comes from, to read it there. */
  url: v.string(),
});
export type PublicTemplate = Infer<typeof vPublicTemplate>;

export const vPublicTemplates = v.object({
  /** Such as "acme/templates". Null when the app has turned them off. */
  repository: v.nullable(v.string()),
  /** By title. As they were at `loadedAt`. */
  templates: v.array(
    v.object({
      ...publicCardFields,
      files: v.array(v.object(publicFileFields)),
      url: v.string(),
    }),
  ),
  /** How many were left out, because they can't be used here. */
  leftOut: v.number(),
  /** Null until they have been loaded once. */
  loadedAt: v.nullable(v.number()),
  /** When the last try to load them began, or null. */
  triedAt: v.nullable(v.number()),
  /** Why the last try to load them failed, in words, or null. */
  problem: v.nullable(v.string()),
});
export type PublicTemplates = Infer<typeof vPublicTemplates>;

/** Where the public ones come from, unless an app says otherwise. */
export const PUBLIC_TEMPLATES = "cloudexible-labs/back-office-templates";

export const vCalendar = v.object({
  /** Tasks that start in the range, soonest first, without archived ones. */
  tasks: v.array(vTaskCard),
  /** What schedules will add in the range, soonest first. Not tasks yet. */
  occurrences: v.array(
    v.object({
      scheduleId: v.string(),
      startAt: v.number(),
      title: v.string(),
      labels: v.array(v.string()),
      assignee: v.nullable(vPerson),
    }),
  ),
  /** True when there is more than fits. What is missing is at the end. */
  hasMore: v.boolean(),
});
export type Calendar = Infer<typeof vCalendar>;

export const vBoardColumn = v.object({
  status: vStatus,
  tasks: v.array(vTaskCard),
  /** True when the column has more tasks than the board loads. */
  hasMore: v.boolean(),
});
export type BoardColumn = Infer<typeof vBoardColumn>;

export const vComment = v.object({
  id: v.string(),
  /** Markdown. */
  body: v.string(),
  editedAt: v.nullable(v.number()),
  /** Whether the reader wrote it, and so may edit or delete it. */
  mine: v.boolean(),
  /** Added with the comment, and still on its task. */
  files: v.array(vFile),
});
export type Comment = Infer<typeof vComment>;

/** Why a request ended without an approval. */
export const vApprovalEnd = v.union(
  v.literal("withdrawn"),
  v.literal("new_version"),
  /** Someone moved the task out of Needs you. */
  v.literal("moved"),
);

/** As the file was called at the time. The id is null once it is deleted. */
const file = v.object({ id: v.nullable(v.string()), name: v.string() });

export const vTimelineEntry = v.object({
  id: v.string(),
  at: v.number(),
  by: vPerson,
  via: vVia,
  /** True when it came from the task's schedule and not from the task itself. */
  fromSchedule: v.boolean(),
  change: v.union(
    v.object({
      type: v.literal("created"),
      /** What it was made from, if anything. Its id is null once deleted. */
      template: v.optional(vMadeFrom),
    }),
    // Null once its author deletes the comment.
    v.object({ type: v.literal("commented"), comment: v.nullable(vComment) }),
    v.object({ type: v.literal("moved"), from: vStatus, to: vStatus }),
    v.object({ type: v.literal("renamed"), from: v.string(), to: v.string() }),
    v.object({ type: v.literal("described") }),
    /** Its template has others now, or newer versions. */
    v.object({ type: v.literal("starting_files_changed") }),
    v.object({
      type: v.literal("labeled"),
      added: v.array(v.string()),
      removed: v.array(v.string()),
    }),
    v.object({
      type: v.literal("assigned"),
      from: v.nullable(vPerson),
      to: v.nullable(vPerson),
    }),
    v.object({
      type: v.literal("rescheduled"),
      from: v.number(),
      to: v.number(),
    }),
    // Made the first task of a schedule.
    v.object({ type: v.literal("repeated") }),
    v.object({ type: v.literal("archived") }),
    v.object({ type: v.literal("restored") }),
    // Also for each file that came with a comment, right after the comment.
    v.object({ type: v.literal("file_added"), file }),
    // Taken off the task. It is still in the library.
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
});
export type TimelineEntry = Infer<typeof vTimelineEntry>;

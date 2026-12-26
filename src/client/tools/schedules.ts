import { v } from "convex/values";
import { suggestedRule } from "../../recurrence.js";
import {
  LIMITS,
  vRule,
  type Schedule,
  type ScheduleCard,
} from "../../shared.js";
import {
  nameOf,
  refuse,
  startFrom,
  type Agent,
  type MakeTool,
} from "./agent.js";

const PAGE = 20;
/** Tasks, and coming ones, in one answer of the calendar. */
const CALENDAR = 100;
const DAY = 24 * 60 * 60 * 1000;

const ABOUT_RULE =
  '`rule` repeats every `interval` days, weeks, months or years, counted from `startDate`, at `time` in the Back Office\'s time zone: {"unit":"week","interval":1,"weekdays":["mon","thu"],"time":"09:00","startDate":"2027-01-04","endDate":null}. Only weeks have `weekdays`.';

export function scheduleTools(make: MakeTool) {
  return {
    list_schedules: make({
      description:
        "What makes tasks that repeat: every schedule that is active or paused, with its unfinished task. With `ended`, the ones that ended, page by page: pass on `next`.",
      args: { ended: v.optional(v.boolean()), next: v.optional(v.string()) },
      does: "read",
      handler: async (agent, args) => {
        const { ctx, component, userId } = agent;
        if (!args.ended) {
          const list = await ctx.runQuery(component.schedules.list, { userId });
          return { schedules: await cards(agent, list) };
        }
        const result = await ctx.runQuery(component.schedules.ended, {
          userId,
          paginationOpts: { numItems: PAGE, cursor: args.next ?? null },
        });
        return {
          schedules: await cards(agent, result.page),
          next: result.isDone ? undefined : result.continueCursor,
        };
      },
    }),

    read_schedule: make({
      description:
        "One schedule: its description, and the tasks it has made, newest first. Pass on `next` for older tasks.",
      args: { schedule: v.string(), next: v.optional(v.string()) },
      does: "read",
      handler: async (agent, args) => {
        const { ctx, component, userId } = agent;
        const schedule = await find(agent, args.schedule);
        const tasks = await ctx.runQuery(component.schedules.tasks, {
          userId,
          scheduleId: schedule.id,
          paginationOpts: { numItems: PAGE, cursor: args.next ?? null },
        });
        return {
          ...(await card(agent, schedule)),
          createdBy: nameOf(schedule.createdBy),
          description: { content: schedule.description },
          startFrom: startFrom(schedule.startingFiles),
          tasks: await Promise.all(tasks.page.map((task) => agent.card(task))),
          next: tasks.isDone ? undefined : tasks.continueCursor,
        };
      },
    }),

    create_schedule: make({
      description: `Makes a task that repeats. The next one is there once the one before it is done. ${ABOUT_RULE} \`assignee\` is "me", "nobody", a name or an email address. With \`task\`, that unfinished task comes first, and what you leave out comes from it. With \`template\`, it follows that one, and repeats as it suggests without a \`rule\`, but with a title, description or labels it's only a copy. With both, the task keeps its own words.`,
      args: {
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        labels: v.optional(v.array(v.string())),
        assignee: v.optional(v.string()),
        rule: v.optional(vRule),
        task: v.optional(v.number()),
        template: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { ctx, component, actor } = agent;
        const first =
          args.task === undefined ? undefined : await agent.task(args.task);
        const { assignee } = first ?? {};
        // A template has them all, and with others it wouldn't be followed.
        const words = args.template === undefined ? first : undefined;
        const scheduleId = await ctx.runMutation(component.schedules.create, {
          actor,
          title: args.title ?? words?.title,
          description: args.description ?? words?.description,
          labels: args.labels ?? words?.labels,
          templateId: args.template,
          assigneeId:
            args.assignee === undefined
              ? assignee && !assignee.removed
                ? assignee.id
                : undefined
              : await agent.staffId(args.assignee),
          rule: args.rule ?? (await ruleFrom(agent, args.template)),
          taskId: first?.id,
        });
        return {
          ...(await card(agent, await find(agent, scheduleId))),
          aboutTask:
            first && args.template !== undefined
              ? `#${first.number} stays as it was. It has nothing from the template, which counts from the task after it. To do this one by the template too, use read_template.`
              : undefined,
          aboutTimeZone: await agent.aboutTimeZone(),
        };
      },
    }),

    update_schedule: make({
      description: `Changes what you give and leaves the rest. Its unfinished task changes along while nobody has touched that. ${ABOUT_RULE} One that follows a template has its title, description and labels from there: use update_template, or null for \`template\` to stop following it.`,
      args: {
        schedule: v.string(),
        title: v.optional(v.string()),
        description: v.optional(v.string()),
        labels: v.optional(v.array(v.string())),
        assignee: v.optional(v.string()),
        rule: v.optional(vRule),
        template: v.optional(v.null()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { schedule: scheduleId, assignee, template, ...fields } = args;
        await agent.ctx.runMutation(agent.component.schedules.update, {
          ...fields,
          actor: agent.actor,
          scheduleId,
          templateId: template,
          assigneeId:
            assignee === undefined ? undefined : await agent.staffId(assignee),
        });
        return {
          ...(await card(agent, await find(agent, scheduleId))),
          aboutTimeZone: args.rule && (await agent.aboutTimeZone()),
        };
      },
    }),

    set_schedule_status: make({
      description:
        '"paused" makes no more tasks until it is "active" again. "ended" is for good, so only when your person asks for that. Both take back the next task when nobody has touched it and it isn\'t due.',
      args: {
        schedule: v.string(),
        status: v.union(
          v.literal("active"),
          v.literal("paused"),
          v.literal("ended"),
        ),
      },
      does: "destroy",
      handler: async (agent, args) => {
        const { schedules } = agent.component;
        const change = {
          active: schedules.resume,
          paused: schedules.pause,
          ended: schedules.end,
        }[args.status];
        await agent.ctx.runMutation(change, {
          actor: agent.actor,
          scheduleId: args.schedule,
        });
        return await card(agent, await find(agent, args.schedule));
      },
    }),

    read_calendar: make({
      description: `Tasks that start from the day \`from\` up to and including \`to\`, such as 2027-01-04, whoever they are for, and what schedules will still add. At most ${LIMITS.calendarDays} days.`,
      args: { from: v.string(), to: v.string() },
      does: "read",
      handler: async (agent, args) => {
        const lastDay = /^\d{4}-\d\d-\d\d$/.test(args.to)
          ? Date.parse(args.to)
          : NaN;
        if (isNaN(lastDay)) {
          refuse(`"${args.to}" isn't a day. Write it as 2027-01-04.`);
        }
        const dayAfter = new Date(lastDay + DAY).toISOString().slice(0, 10);
        const calendar = await agent.ctx.runQuery(
          agent.component.calendar.get,
          {
            userId: agent.userId,
            from: await agent.parseTime(args.from),
            to: await agent.parseTime(dayAfter),
            now: Date.now(),
          },
        );
        const { tasks, occurrences } = calendar;
        return {
          tasks: await Promise.all(
            tasks.slice(0, CALENDAR).map((task) => agent.card(task)),
          ),
          notMadeYet: await Promise.all(
            occurrences.slice(0, CALENDAR).map(async (one) => ({
              schedule: one.scheduleId,
              title: one.title,
              startsAt: await agent.time(one.startAt),
              assignee: one.assignee && nameOf(one.assignee),
              link: `${agent.url}/schedules/${one.scheduleId}`,
            })),
          ),
          more:
            tasks.length > CALENDAR ||
            occurrences.length > CALENDAR ||
            calendar.hasMore
              ? args.from === args.to
                ? "The latest ones are left out, as that day has too many. list_tasks goes through all tasks."
                : "The latest ones are left out. Ask for fewer days."
              : undefined,
        };
      },
    }),
  };
}

/** When a template suggests to repeat, from now on. */
async function ruleFrom(agent: Agent, templateId: string | undefined) {
  if (templateId === undefined) refuse("Give a `rule`.");
  const { schedule } = await agent.template(templateId);
  if (!schedule) {
    refuse("This template doesn't suggest when to repeat. Give a `rule`.");
  }
  return suggestedRule(schedule, Date.now(), await agent.timeZone());
}

async function find(agent: Agent, scheduleId: string): Promise<Schedule> {
  const schedule = await agent.ctx.runQuery(agent.component.schedules.get, {
    userId: agent.userId,
    scheduleId,
  });
  if (!schedule) {
    refuse(`There is no schedule "${scheduleId}". list_schedules has them.`);
  }
  return schedule;
}

async function card(agent: Agent, schedule: ScheduleCard) {
  const { task } = schedule;
  return {
    schedule: schedule.id,
    title: schedule.title,
    status: schedule.status,
    rule: schedule.rule,
    followsTemplate: schedule.template?.id,
    assignee: schedule.assignee && nameOf(schedule.assignee),
    labels: schedule.labels.length > 0 ? schedule.labels : undefined,
    task: task
      ? {
          task: task.number,
          status: task.status,
          startsAt: await agent.time(task.startAt),
        }
      : undefined,
    link: `${agent.url}/schedules/${schedule.id}`,
  };
}

function cards(agent: Agent, schedules: ScheduleCard[]) {
  return Promise.all(schedules.map((schedule) => card(agent, schedule)));
}

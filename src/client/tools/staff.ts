import { v } from "convex/values";
import { refuse, type MakeTool } from "./agent.js";

export function staffTools(make: MakeTool, name: string) {
  return {
    list_staff: make({
      description:
        "Everyone who works in this Back Office, with their role, and who is invited. `you` marks the person you work for.",
      args: {},
      does: "read",
      handler: async (agent) => {
        const { ctx, component, userId } = agent;
        const me = await ctx.runQuery(component.staff.self, { userId });
        const staff = await ctx.runQuery(component.staff.list, { userId });
        return {
          staff: staff.map((one) => ({
            name: one.name ?? undefined,
            email: one.email,
            role: one.role,
            status: one.status,
            you: one.id === me.id || undefined,
          })),
          link: agent.link("/staff"),
        };
      },
    }),

    set_time_zone: make({
      description:
        'Sets the time zone for everyone, such as "Europe/Paris". Only for owners, and only to the one they told you. Schedules keep their clock times. Other tasks keep the moment they start, which is then at another clock time.',
      args: { timeZone: v.string() },
      does: "change",
      handler: async (agent, { timeZone }) => {
        const { ctx, component, actor } = agent;
        await ctx.runMutation(component.settings.setTimeZone, {
          actor,
          timeZone,
        });
        return { link: agent.link("/settings") };
      },
    }),

    get_link_for_person: make({
      description:
        "Use this when you are asked to approve a version of a file (with `task`), to add or remove staff or change a role (`staff`), or to add or remove a connection or a key (`connections`). Agents can't do those. This changes nothing, and gives you the page where your person can do it.",
      args: {
        to: v.union(
          v.literal("approve"),
          v.literal("change_staff"),
          v.literal("change_connections"),
        ),
        task: v.optional(v.number()),
      },
      does: "read",
      handler: async (agent, args) => {
        let page = args.to === "change_staff" ? "Staff" : "Settings";
        let path = `/${page.toLowerCase()}`;
        if (args.to === "approve") {
          if (args.task === undefined) refuse("Say which `task` it is about.");
          const { awaitingApproval } = await agent.task(args.task);
          if (!awaitingApproval) {
            refuse(
              `Nothing on #${args.task} is waiting for approval. request_approval asks for it.`,
            );
          }
          page = `of task #${args.task}`;
          path = `/tasks/${args.task}`;
        }
        return {
          answer: `Nothing was changed: only a person can do this, signed in to ${name}, on the page ${page}. Give your person the link.`,
          link: agent.link(path),
        };
      },
    }),
  };
}

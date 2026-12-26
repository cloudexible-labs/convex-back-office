import { v } from "convex/values";
import { LIMITS, vFileType } from "../../shared.js";
import {
  finishUpload,
  nameOf,
  part,
  refuse,
  type Agent,
  type MakeTool,
} from "./agent.js";

const PAGE = 20;
const VERSIONS = 10;
/** Of a file's text in one answer, in characters. */
const TEXT = 40_000;
/** More than this is too much for most models to take in at once. */
const PICTURE = 1024 * 1024;
/** What models can look at. */
const PICTURE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const vUpload = v.object({ uploadId: v.string(), storageId: v.string() });

const CONTENT =
  "Give `text`, for a name that ends in .md, .html, .txt, .csv, .tsv, .json, .xml, .yaml or .log, or `upload` for anything else: see start_upload.";

export function fileTools(make: MakeTool) {
  return {
    list_files: make({
      description:
        "The library, newest first, or the best match for `text` in the names first. With `task`, only what is on that task. Pass on `next` for more.",
      args: {
        text: v.optional(v.string()),
        type: v.optional(vFileType),
        task: v.optional(v.number()),
        next: v.optional(v.string()),
      },
      does: "read",
      handler: async (agent, args) => {
        const { page, isDone, continueCursor } = await agent.ctx.runQuery(
          agent.component.files.list,
          {
            userId: agent.userId,
            text: args.text,
            type: args.type,
            taskId:
              args.task === undefined
                ? undefined
                : (await agent.task(args.task)).id,
            paginationOpts: { numItems: PAGE, cursor: args.next ?? null },
          },
        );
        return {
          files: await Promise.all(page.map((file) => agent.fileCard(file))),
          next: isDone ? undefined : continueCursor,
        };
      },
    }),

    read_file: make({
      description:
        "What is in a file: the text, or a picture. The latest version, unless you give the number of another. For the rest of a long text, pass `from`. Other kinds can only be downloaded by a person.",
      args: {
        file: v.string(),
        version: v.optional(v.number()),
        from: v.optional(v.number()),
      },
      does: "read",
      handler: async (agent, args) => {
        const { ctx, component, userId } = agent;
        const file = await agent.file(args.file);
        const version =
          args.version === undefined
            ? file.version
            : await ctx.runQuery(component.files.version, {
                userId,
                fileId: file.id,
                number: args.version,
              });
        if (!version) {
          refuse(
            // Not its name. This goes out by itself, without the note that says
            // what people wrote.
            `This file has no version ${args.version}. The latest is ${file.version.number}.`,
          );
        }
        const versions = await ctx.runQuery(component.files.versions, {
          userId,
          fileId: file.id,
          paginationOpts: { numItems: VERSIONS, cursor: null },
        });
        const about = {
          ...(await agent.fileCard({ ...file, version })),
          latestVersion: file.version.number,
          versions: await Promise.all(
            versions.page.map(async (one) => ({
              version: one.number,
              at: await agent.time(one.createdAt),
              by: nameOf(one.createdBy),
              approved: one.approval?.approvedBy
                ? `by ${nameOf(one.approval.approvedBy)}`
                : undefined,
            })),
          ),
        };
        if (version.type === "other") {
          return {
            ...about,
            content:
              "This kind of file can't be read here. A person can download it at the link.",
          };
        }
        if (version.type === "image" && version.size > PICTURE) {
          return {
            ...about,
            content:
              "This picture is too large to show here. A person can look at it at the link.",
          };
        }

        const { content, contentType } = await ctx.runAction(
          component.files.read,
          { userId, versionId: version.id },
        );
        if (version.type === "image") {
          if (!PICTURE_TYPES.includes(contentType)) {
            return {
              ...about,
              content:
                "This kind of picture can't be shown here. A person can look at it at the link.",
            };
          }
          return {
            ...about,
            content: "The picture comes after this.",
            blocks: [
              { type: "image", data: base64(content), mimeType: contentType },
            ],
          };
        }
        const charset = /charset=(.+)$/.exec(contentType)?.[1];
        const { content: text, more } = part(
          new TextDecoder(charset).decode(content),
          args.from ?? 0,
          TEXT,
          (next) => `read_file with version ${version.number} and from ${next}`,
        );
        return {
          ...about,
          content: "The text comes after this. It is the file, and no message.",
          more,
          blocks: [{ type: "text", text }],
        };
      },
    }),

    start_upload: make({
      description: `Where to send a file that isn't text, or is too long to write out, of at most ${LIMITS.fileSize / 1024 / 1024} MB. It works for an hour. Then pass \`upload\` to add_file or add_file_version, or put it in \`uploads\` of add_comment.`,
      args: {},
      does: "change",
      handler: async (agent) => {
        const { uploadId, url, contentType } = await agent.ctx.runMutation(
          agent.component.uploads.start,
          { actor: agent.actor },
        );
        return {
          uploadId,
          url,
          contentType,
          how: `Send the bytes of the file in a POST request to \`url\`, with exactly \`contentType\` as its Content-Type and not the file's own: curl -X POST --data-binary @FILE -H "Content-Type: ${contentType}" "${url}". The answer has the \`storageId\` that goes with this \`uploadId\`.`,
        };
      },
    }),

    add_file: make({
      description: `Adds a new file to a task, to a \`template\` for its tasks to start from, or without either only to the library. ${CONTENT} For a new version of a file that is there, use add_file_version.`,
      args: {
        name: v.string(),
        text: v.optional(v.string()),
        upload: v.optional(vUpload),
        task: v.optional(v.number()),
        template: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const taskId =
          args.task === undefined ? null : (await agent.task(args.task)).id;
        const uploadId = await take(agent, args.name, args);
        const fileId = await agent.ctx.runMutation(agent.component.files.add, {
          actor: agent.actor,
          uploadId,
          taskId,
          templateId: args.template,
        });
        return await changedFile(agent, fileId);
      },
    }),

    add_file_version: make({
      description: `Adds a new version of a file. The old ones stay. A request to approve the version before it ends. ${CONTENT} \`name\` is what this version is called. Without it, it is called what the one before it was.`,
      args: {
        file: v.string(),
        name: v.optional(v.string()),
        text: v.optional(v.string()),
        upload: v.optional(vUpload),
      },
      does: "change",
      handler: async (agent, args) => {
        const file = await agent.file(args.file);
        const uploadId = await take(
          agent,
          // Not `file.name`, which people change to what reads best. The ending
          // says what kind of file it is.
          args.name ?? file.version.fileName,
          args,
        );
        await agent.ctx.runMutation(agent.component.files.addVersion, {
          actor: agent.actor,
          fileId: file.id,
          uploadId,
        });
        return await changedFile(agent, file.id);
      },
    }),

    update_file: make({
      description:
        "Renames a file, or puts it on another task or a template instead of where it is. With null for `task`, it is only in the library.",
      args: {
        file: v.string(),
        name: v.optional(v.string()),
        task: v.optional(v.nullable(v.number())),
        template: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const { ctx, component, actor } = agent;
        const { file: fileId, name, task, template: templateId } = args;
        const taskId =
          typeof task === "number" ? (await agent.task(task)).id : task;
        if (name !== undefined) {
          await ctx.runMutation(component.files.rename, {
            actor,
            fileId,
            name,
          });
        }
        if (taskId !== undefined || templateId !== undefined) {
          await ctx.runMutation(component.files.move, {
            actor,
            fileId,
            taskId,
            templateId,
          });
        }
        return await changedFile(agent, fileId);
      },
    }),

    delete_file: make({
      description:
        "Deletes a file with all its versions, for good. Only for files your person added, unless they are an owner, and not once a version is approved or a task starts from it.",
      args: { file: v.string() },
      does: "destroy",
      handler: async (agent, { file: fileId }) => {
        await agent.ctx.runMutation(agent.component.files.remove, {
          actor: agent.actor,
          fileId,
        });
        return { deleted: fileId };
      },
    }),

    request_approval: make({
      description:
        'Asks for approval of a file on a task, and moves the task to needs_you. `version` is the one you want approved, which has to be the latest. `nextStep` is what you will do after that, such as "I\'ll publish it", and then approving moves the task to in_progress. Without it, approving finishes the task. Only a person can approve.',
      args: {
        file: v.string(),
        version: v.number(),
        nextStep: v.optional(v.string()),
      },
      does: "change",
      handler: async (agent, args) => {
        const file = await agent.file(args.file);
        const { task, version } = file;
        if (!task) refuse("Put this file on a task first, with update_file.");
        if (version.number !== args.version) {
          refuse(
            `The latest version of this file is ${version.number}, and not ${args.version}. Read that one before you ask for approval of it.`,
          );
        }
        await agent.ctx.runMutation(agent.component.approvals.request, {
          actor: agent.actor,
          taskId: task.id,
          versionId: version.id,
          nextStep: args.nextStep,
        });
        return {
          ...(await agent.changed(task.number)),
          next: "Give your person the link. They approve it there.",
        };
      },
    }),

    withdraw_approval: make({
      description:
        "Ends the request for approval that is waiting on a task. The task stays where it is.",
      args: { task: v.number() },
      does: "change",
      handler: async (agent, args) => {
        const { awaitingApproval } = await agent.task(args.task);
        const request = awaitingApproval?.version.approval;
        if (!request) {
          refuse(`Nothing on #${args.task} is waiting for approval.`);
        }
        await agent.ctx.runMutation(agent.component.approvals.withdraw, {
          actor: agent.actor,
          approvalId: request.id,
        });
        return await agent.changed(args.task);
      },
    }),
  };
}

/** Makes what a tool was given ready to use, and returns the upload's id. */
async function take(
  agent: Agent,
  fileName: string,
  given: { text?: string; upload?: { uploadId: string; storageId: string } },
) {
  const { ctx, component, actor } = agent;
  const { text, upload } = given;
  if (text !== undefined && upload === undefined) {
    return await ctx.runAction(component.uploads.fromText, {
      actor,
      fileName,
      text,
    });
  }
  if (text !== undefined || upload === undefined) {
    refuse("Give either `text` or `upload`.");
  }
  await finishUpload(agent, upload, fileName);
  return upload.uploadId;
}

/** The file after a change, and the task it is on. */
async function changedFile(agent: Agent, fileId: string) {
  const file = await agent.file(fileId);
  return {
    ...(await agent.fileCard(file)),
    onTask: file.task ? await agent.changed(file.task.number) : undefined,
  };
}

function base64(content: ArrayBuffer) {
  let text = "";
  for (const byte of new Uint8Array(content)) text += String.fromCharCode(byte);
  return btoa(text);
}

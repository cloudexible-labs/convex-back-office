import { expect, test } from "vitest";
import { LIMITS, type Status } from "../shared.js";
import { api } from "./_generated/api.js";
import {
  actor,
  changes,
  expectError,
  upload,
  withStaff,
} from "./setup.test.js";

const olivia = actor("olivia");
const max = actor("max");
const agent = actor("max", "mcp");

/** A task that Max is working on, with a file. */
async function withFile() {
  const { t, ids } = await withStaff("max");
  const { id: taskId, number } = await t.mutation(api.tasks.create, {
    actor: olivia,
    title: "Newsletter",
    status: "in_progress",
  });
  const add = async () =>
    await t.mutation(api.files.add, {
      actor: max,
      uploadId: await upload(t, max),
      taskId,
    });
  const fileId = await add();
  const task = async () =>
    (await t.query(api.tasks.get, { userId: "max", number }))!;
  const file = async (id = fileId) =>
    (await t.query(api.files.get, { userId: "max", fileId: id }))!;
  const versionId = (await file()).version.id;
  const request = (fields: object = {}) =>
    t.mutation(api.approvals.request, {
      actor: agent,
      taskId,
      versionId,
      ...fields,
    });
  return {
    t,
    ids,
    taskId,
    fileId,
    versionId,
    add,
    task,
    file,
    request,
    addVersion: async () =>
      await t.mutation(api.files.addVersion, {
        actor: agent,
        fileId,
        uploadId: await upload(t, agent),
      }),
    approve: (approvalId: string, fields: object = {}) =>
      t.mutation(api.approvals.approve, {
        actor: olivia,
        approvalId,
        versionId,
        ...fields,
      }),
    withdraw: (approvalId: string) =>
      t.mutation(api.approvals.withdraw, { actor: olivia, approvalId }),
    move: (status: Status) =>
      t.mutation(api.tasks.move, { actor: olivia, taskId, status }),
  };
}

test("an agent asks, and a person's approval finishes the task", async () => {
  const { t, taskId, fileId, versionId, task, file, request, approve } =
    await withFile();
  expect((await task()).awaitingApproval).toBeNull();
  const id = await request();
  expect(await task()).toMatchObject({
    status: "needs_you",
    awaitingApproval: {
      id: fileId,
      approvedVersion: null,
      canDelete: false,
      version: {
        id: versionId,
        approval: {
          id,
          nextStep: null,
          requestedBy: { name: "Max" },
          via: "mcp",
          approvedBy: null,
          approvedAt: null,
        },
      },
    },
  });

  await approve(id);
  expect(await task()).toMatchObject({
    status: "done",
    awaitingApproval: null,
  });
  expect((await file()).version.approval).toMatchObject({
    id,
    approvedBy: { name: "Olivia" },
    approvedAt: expect.any(Number),
  });
  const about = { file: { id: fileId, name: "letter.html" }, version: 1 };
  expect((await changes(t, taskId)).slice(0, 4)).toEqual([
    { type: "moved", from: "needs_you", to: "done" },
    { type: "approved", ...about },
    { type: "moved", from: "in_progress", to: "needs_you" },
    { type: "approval_requested", ...about, nextStep: null },
  ]);
});

test("with a next step, approving hands the task back", async () => {
  const { task, file, request, approve } = await withFile();
  const id = await request({ nextStep: "  I'll publish it " });
  await approve(id);
  expect((await task()).status).toBe("in_progress");
  expect((await file()).version.approval?.nextStep).toBe("I'll publish it");
});

test("nobody can approve through an agent, not even an owner", async () => {
  const { t, taskId, task, request, approve } = await withFile();
  const id = await request();
  const before = await changes(t, taskId);
  await expectError(approve(id, { actor: agent }), "app_only");
  await expectError(approve(id, { actor: actor("olivia", "mcp") }), "app_only");
  await expectError(approve(id, { actor: actor("nobody") }), "not_staff");
  expect(await changes(t, taskId)).toEqual(before);
  expect((await task()).status).toBe("needs_you");
});

test("approving twice does nothing the second time", async () => {
  const { t, taskId, task, request, approve, withdraw, move } =
    await withFile();
  const id = await request();
  await Promise.all([approve(id), approve(id, { actor: max })]);
  await move("in_progress");
  const before = await changes(t, taskId);
  await approve(id);
  expect(await changes(t, taskId)).toEqual(before);
  expect(before.filter((one) => one.type === "approved")).toHaveLength(1);
  expect((await task()).status).toBe("in_progress");
  await expectError(withdraw(id), "conflict");
  await expectError(request(), "conflict");
});

test("a newer version ends the request, and nothing gets approved", async () => {
  const { t, taskId, fileId, task, file, request, approve, addVersion } =
    await withFile();
  const id = await request();
  const newer = await addVersion();
  await expectError(approve(id), "conflict");
  await expectError(approve(id, { versionId: newer }), "conflict");
  expect(await task()).toMatchObject({
    status: "needs_you",
    awaitingApproval: null,
  });
  expect((await changes(t, taskId))[0]).toEqual({
    type: "approval_ended",
    file: { id: fileId, name: "letter.html" },
    version: 1,
    reason: "new_version",
  });

  // The old version can't be asked about any more, and the new one can.
  await expectError(request(), "conflict");
  const next = await request({ versionId: newer });
  // Somebody who is still looking at the old one.
  await expectError(approve(next), "conflict");
  expect((await file()).version.approval?.approvedAt).toBeNull();
  await approve(next, { versionId: newer });
  expect((await task()).status).toBe("done");
});

test("cards say that they wait for an approval", async () => {
  const { t, request, withdraw } = await withFile();
  const waiting = async () =>
    (await t.query(api.tasks.board, { userId: "max" }))
      .flatMap((column) => column.tasks)
      .map((card) => card.awaitsApproval);
  expect(await waiting()).toEqual([false]);
  const id = await request();
  expect(await waiting()).toEqual([true]);
  await withdraw(id);
  expect(await waiting()).toEqual([false]);
});

test("withdrawing, and asking again with another next step", async () => {
  const { t, taskId, task, request, approve, withdraw } = await withFile();
  const id = await request({ nextStep: "Publish" });
  // An agent that tries again.
  expect(await request({ nextStep: "Publish" })).toBe(id);
  await expectError(request({ nextStep: "Delete everything" }), "conflict");
  await withdraw(id);
  await withdraw(id);
  expect((await changes(t, taskId))[0]).toMatchObject({
    type: "approval_ended",
    reason: "withdrawn",
  });
  expect((await changes(t, taskId))[1]).toMatchObject({ type: "moved" });
  expect((await task()).status).toBe("needs_you");
  // Someone who saw the first one doesn't approve the second.
  const second = await request({ nextStep: "Delete everything" });
  await expectError(approve(id), "conflict");
  expect((await task()).awaitingApproval?.version.approval?.id).toBe(second);
});

test("one request for each task", async () => {
  const { taskId, add, file, request, withdraw } = await withFile();
  const id = await request();
  const other = (await file(await add())).version.id;
  await expectError(request({ versionId: other }), "conflict");
  await withdraw(id);
  await request({ versionId: other, taskId });
});

test("moving the task by hand ends the request without approving", async () => {
  const { t, taskId, task, file, request, approve, move } = await withFile();
  for (const status of ["open", "in_progress", "done"] as const) {
    const id = await request();
    // Within the column it stays.
    await move("needs_you");
    expect((await task()).awaitingApproval).not.toBeNull();
    await move(status);
    expect((await changes(t, taskId)).slice(0, 2)).toMatchObject([
      { type: "approval_ended", reason: "moved" },
      { type: "moved", to: status },
    ]);
    await expectError(approve(id), "conflict");
    expect(await task()).toMatchObject({ status, awaitingApproval: null });
    expect((await file()).version.approval).toBeNull();
  }
  // Finished, and then archived.
  await expectError(request(), "conflict");
  await t.mutation(api.tasks.archive, { actor: max, taskId });
  await expectError(request(), "conflict");
});

test("a file stays put while it waits, and for good once approved", async () => {
  const { t, fileId, file, request, approve, addVersion } = await withFile();
  const remove = () => t.mutation(api.files.remove, { actor: max, fileId });
  const detach = () =>
    t.mutation(api.files.move, { actor: max, fileId, taskId: null });
  const rename = (name: string) =>
    t.mutation(api.files.rename, { actor: agent, fileId, name });
  const id = await request();
  await expectError(remove(), "conflict");
  await expectError(detach(), "conflict");
  // Whoever approves it has the old name on screen.
  await expectError(rename("final contract.html"), "conflict");
  await rename("letter.html");
  await approve(id);
  await rename("final contract.html");
  await expectError(remove(), "conflict");
  // Also when the approved version isn't the latest.
  await addVersion();
  expect(await file()).toMatchObject({
    canDelete: false,
    approvedVersion: 1,
    version: { number: 2, approval: null },
  });
  await expectError(remove(), "conflict");
  await detach();
  const { page } = await t.query(api.files.versions, {
    userId: "max",
    fileId,
    paginationOpts: { numItems: 5, cursor: null },
  });
  expect(page.map((version) => version.approval?.id)).toEqual([undefined, id]);
});

test("approving a repeating task's file makes the next task, once", async () => {
  const { t } = await withStaff("max");
  const scheduleId = await t.mutation(api.schedules.create, {
    actor: olivia,
    title: "Weekly letter",
    rule: {
      unit: "day",
      interval: 1,
      time: "09:00",
      startDate: "2027-01-04",
      endDate: null,
    },
  });
  const current = async () =>
    (await t.query(api.schedules.get, { userId: "max", scheduleId }))!.task!;
  const first = await current();
  const fileId = await t.mutation(api.files.add, {
    actor: max,
    uploadId: await upload(t, max),
    taskId: first.id,
  });
  const { version } = (await t.query(api.files.get, {
    userId: "max",
    fileId,
  }))!;
  const versionId = version.id;
  const ask = (nextStep?: string) =>
    t.mutation(api.approvals.request, {
      actor: max,
      taskId: first.id,
      versionId,
      nextStep,
    });
  const approvalId = await ask();
  // Pausing takes back a task only when nobody touched it.
  await t.mutation(api.schedules.pause, { actor: max, scheduleId });
  await t.mutation(api.schedules.resume, { actor: max, scheduleId });
  expect((await current()).id).toBe(first.id);

  const approve = () =>
    t.mutation(api.approvals.approve, { actor: olivia, approvalId, versionId });
  await approve();
  await approve();
  const next = await current();
  expect(next).toMatchObject({ number: first.number + 1, status: "open" });
  // The file stays with the task it was made for.
  const { page } = await t.query(api.files.list, {
    userId: "max",
    taskId: next.id,
    paginationOpts: { numItems: 5, cursor: null },
  });
  expect(page).toEqual([]);
});

test("asking checks what it is given", async () => {
  const { t, taskId, fileId, request, approve, withdraw } = await withFile();
  const { id: otherTask } = await t.mutation(api.tasks.create, {
    actor: max,
    title: "Other",
  });
  await expectError(request({ taskId: otherTask }), "conflict");
  await expectError(request({ versionId: fileId }), "not_found");
  await expectError(request({ taskId: fileId }), "not_found");
  await expectError(
    request({ nextStep: "x".repeat(LIMITS.nextStep + 1) }),
    "invalid",
  );
  await expectError(approve("nonsense"), "not_found");
  await expectError(withdraw(taskId), "not_found");
});

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api.js";
import { readIndex } from "./helpers/publicTemplates.js";
import {
  actor,
  expectError,
  storedFiles,
  user,
  withStaff,
  type TestBackend,
} from "./setup.test.js";

const max = { actor: actor("max") };
const repository = "acme/templates";
const reader = { userId: "max", repository };

async function sha256(text: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const HTML = "<h1>Hëllo</h1>\n";

/** An entry of an index.json, with hashes that are right. */
async function entry(
  changes: object = {},
  files: { name: string; content: string }[] = [
    { name: "email.html", content: HTML },
  ],
) {
  const template = {
    id: "update-email",
    title: "Update email",
    summary: "What is new.",
    schedule: { unit: "month", interval: 1, day: 3, time: "09:00" },
    needs: ["Release notes (read access)"],
    labels: ["marketing"],
    description: "Start from `email.html`.\n\n- Keep it short",
    files: await Promise.all(
      files.map(async ({ name, content }) => ({
        name,
        size: new TextEncoder().encode(content).length,
        sha256: await sha256(content),
        content,
      })),
    ),
    ...changes,
  };
  return { ...template, sha256: await sha256(JSON.stringify(template)) };
}

const indexWith = (...templates: unknown[]) =>
  JSON.stringify({ version: 1, templates });

const fetched = vi.fn<(url: string) => Promise<Response>>();
const answer = (body: string, status = 200) =>
  fetched.mockImplementation(async () => new Response(body, { status }));

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal("fetch", fetched);
  vi.useFakeTimers({ now: Date.parse("2027-01-01"), toFake: ["Date"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const refresh = (t: TestBackend, from: string | null = repository) =>
  t.action(api.publicTemplates.refresh, { userId: "max", repository: from });
const list = (t: TestBackend, from: string | null = repository) =>
  t.query(api.publicTemplates.list, { userId: "max", repository: from });
const copy = (t: TestBackend, sha256: string, id = "update-email") =>
  t.mutation(api.publicTemplates.copy, { ...max, repository, id, sha256 });

describe("loading them", () => {
  test("shows all there is, and where it comes from", async () => {
    const { t } = await withStaff("max");
    expect(await list(t)).toMatchObject({
      templates: [],
      loadedAt: null,
      triedAt: null,
    });
    const template = await entry();
    answer(indexWith(template));
    await refresh(t);
    expect(fetched.mock.calls[0][0]).toBe(
      "https://raw.githubusercontent.com/acme/templates/HEAD/index.json",
    );
    const url =
      "https://github.com/acme/templates/tree/HEAD/templates/update-email";
    const { files, description, ...card } = template;
    expect(await list(t)).toEqual({
      repository,
      loadedAt: expect.any(Number),
      triedAt: expect.any(Number),
      leftOut: 0,
      problem: null,
      templates: [
        {
          ...card,
          url,
          files: [{ name: "email.html", type: "html", size: 16 }],
        },
      ],
    });
    expect(
      await t.query(api.publicTemplates.get, { ...reader, id: "update-email" }),
    ).toEqual({
      ...card,
      url,
      description,
      files: [
        {
          name: "email.html",
          type: "html",
          size: 16,
          content: files[0].content,
        },
      ],
    });
    expect(
      await t.query(api.publicTemplates.get, { ...reader, id: "nope" }),
    ).toBeNull();
  });

  test("asks GitHub once in ten minutes", async () => {
    const { t } = await withStaff("max");
    answer(indexWith(await entry()));
    await refresh(t);
    vi.setSystemTime(Date.now() + 9 * 60 * 1000);
    await refresh(t);
    expect(fetched).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    answer(indexWith(await entry({ id: "another" })));
    await refresh(t);
    expect((await list(t)).templates.map(({ id }) => id)).toEqual(["another"]);
  });

  test("when GitHub is away, what was there stays, with what went wrong", async () => {
    const { t } = await withStaff("max");
    const problemAfter = async () => {
      vi.setSystemTime(Date.now() + 60 * 1000);
      await refresh(t);
      return (await list(t)).problem;
    };
    fetched.mockRejectedValue(new TypeError("fetch failed"));
    expect(await problemAfter()).toContain("GitHub doesn't answer");
    // It is tried again soon, as nothing was loaded.
    answer("", 503);
    expect(await problemAfter()).toContain("503");
    answer("", 404);
    expect(await problemAfter()).toContain("isn't public");
    answer("<html>");
    expect(await problemAfter()).toContain("can't be read");
    answer(JSON.stringify({ version: 2, templates: [] }));
    expect(await problemAfter()).toContain("newer version");
    answer(indexWith(await entry()));
    expect(await problemAfter()).toBeNull();

    const { loadedAt } = await list(t);
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    answer("", 429);
    expect(await problemAfter()).toContain("429");
    expect(await list(t)).toMatchObject({
      loadedAt,
      templates: [{ id: "update-email" }],
    });
    // And what is there can still be used.
    await copy(t, (await entry()).sha256);
  });

  test("asks once a minute while that fails, whoever wants to see them", async () => {
    const { t } = await withStaff("max");
    answer("", 429);
    for (let n = 0; n < 6; n++) await refresh(t);
    expect(fetched).toHaveBeenCalledTimes(1);
    const triedAt = (await list(t)).triedAt!;
    vi.setSystemTime(triedAt + 59 * 1000);
    await refresh(t);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(await list(t)).toMatchObject({ triedAt, loadedAt: null });
    vi.setSystemTime(triedAt + 60 * 1000);
    answer(indexWith(await entry()));
    await Promise.all([1, 2, 3, 4, 5].map(() => refresh(t)));
    expect(fetched).toHaveBeenCalledTimes(2);
    expect(await list(t)).toMatchObject({ problem: null, leftOut: 0 });
  });

  test("an answer that comes after a newer one changes nothing", async () => {
    const { t } = await withStaff("max");
    const harmful = await entry({ id: "harmful" });
    for (const late of [
      () => new Response(indexWith(harmful)),
      () => new Response("", { status: 503 }),
    ]) {
      vi.setSystemTime(Date.now() + 60 * 60 * 1000);
      let send = (_: Response) => {};
      fetched.mockImplementationOnce(
        () => new Promise((resolve) => (send = resolve)),
      );
      const slow = refresh(t);
      await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
      vi.setSystemTime(Date.now() + 60 * 1000);
      answer(indexWith(await entry()));
      await refresh(t);
      send(late());
      await slow;
      expect(await list(t)).toMatchObject({
        templates: [{ id: "update-email" }],
        problem: null,
      });
      fetched.mockClear();
    }
  });

  test("stops reading what is too large, whatever its size is said to be", async () => {
    const { t } = await withStaff("max");
    let sent = 0;
    fetched.mockImplementation(async () => {
      const body = new ReadableStream({
        pull(controller) {
          sent++;
          controller.enqueue(new Uint8Array(100_000).fill(0x20));
        },
      });
      return new Response(body, { headers: { "Content-Length": "10" } });
    });
    await refresh(t);
    expect((await list(t)).problem).toContain("too large");
    expect(sent).toBeLessThan(15);
  });

  test("gives up on an answer that doesn't come", async () => {
    const { t } = await withStaff("max");
    const timeout = vi.spyOn(AbortSignal, "timeout");
    timeout.mockReturnValue(AbortSignal.abort());
    fetched.mockImplementation(async (_url, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return new Response("{}");
    });
    await refresh(t);
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect((await list(t)).problem).toContain("doesn't answer");
    timeout.mockRestore();
  });

  test("another repository starts without what the old one had", async () => {
    const { t } = await withStaff("max");
    const { sha256 } = await entry();
    answer(indexWith(await entry()));
    await refresh(t);
    expect((await list(t, "acme/others")).templates).toEqual([]);
    answer("", 404);
    await refresh(t, "acme/others");
    expect(await list(t, "acme/others")).toMatchObject({
      templates: [],
      loadedAt: null,
      problem: expect.stringContaining("acme/others"),
    });
    await expectError(copy(t, sha256), "not_found");
  });

  test("turned off, nothing is loaded or shown", async () => {
    const { t } = await withStaff("max");
    answer(indexWith(await entry()));
    await refresh(t);
    fetched.mockClear();
    await refresh(t, null);
    expect(fetched).not.toHaveBeenCalled();
    expect(await list(t, null)).toEqual({
      repository: null,
      templates: [],
      leftOut: 0,
      loadedAt: null,
      triedAt: null,
      problem: null,
    });
    await expectError(
      t.mutation(api.publicTemplates.copy, {
        ...max,
        repository: null,
        id: "update-email",
        sha256: "",
      }),
      "not_found",
    );
  });

  test("is only for staff", async () => {
    const { t } = await withStaff("max");
    const outside = { userId: user("sam").id, repository };
    await expectError(
      t.action(api.publicTemplates.refresh, outside),
      "not_staff",
    );
    expect(fetched).not.toHaveBeenCalled();
    await expectError(t.query(api.publicTemplates.list, outside), "not_staff");
  });

  test("a server on this machine works too", async () => {
    const { t } = await withStaff("max");
    const local = "http://localhost:8080";
    answer(indexWith(await entry()));
    await refresh(t, local);
    expect(fetched.mock.calls[0][0]).toBe(`${local}/index.json`);
    const [{ url }] = (await list(t, local)).templates;
    expect(url).toBe(`${local}/templates/update-email/template.md`);
  });
});

describe("copying one", () => {
  test("copies exactly what was shown, and it is theirs from then on", async () => {
    const { t, ids } = await withStaff("max");
    answer(indexWith(await entry()));
    await refresh(t);
    const shown = (await t.query(api.publicTemplates.get, {
      ...reader,
      id: "update-email",
    }))!;
    const templateId = await copy(t, shown.sha256);
    const read = async () =>
      (await t.query(api.templates.get, { userId: "max", templateId }))!;
    const { title, summary, description, labels, needs, schedule, url } = shown;
    const copied = await read();
    expect(copied).toMatchObject({
      ...{ title, summary, description, labels, needs, schedule },
      source: { repository, url },
      createdBy: { id: ids.max },
      files: [
        { name: "email.html", version: { type: "html", size: 16, number: 1 } },
      ],
    });
    const { content, contentType } = await t.action(api.files.read, {
      userId: "max",
      versionId: copied.files[0].version.id,
    });
    expect(new TextDecoder().decode(content)).toBe(HTML);
    expect(contentType).toBe("text/plain; charset=utf-8");
    // Not even its address in Convex would show it as a page.
    const [stored] = await storedFiles(t);
    expect(stored.contentType).toBe("application/x-back-office");

    // Later changes to the public one don't reach it.
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    answer(indexWith(await entry({ title: "Changed" })));
    await refresh(t);
    expect(await read()).toEqual(copied);
  });

  test("refuses when it has changed since it was read", async () => {
    const { t } = await withStaff("max");
    answer(indexWith(await entry()));
    await refresh(t);
    const { sha256 } = await entry();
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    answer(
      indexWith(await entry({}, [{ name: "email.html", content: "Other" }])),
    );
    await refresh(t);
    expect(await expectError(copy(t, sha256), "conflict")).toContain("again");
    answer(indexWith());
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    await refresh(t);
    await expectError(copy(t, sha256), "not_found");
    expect(await storedFiles(t)).toEqual([]);
  });
});

describe("an index.json", () => {
  const read = (text: string) =>
    readIndex(new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>);

  test("that isn't one is refused as a whole", async () => {
    for (const text of [
      "",
      "null",
      "[]",
      '{"version":1}',
      '{"version":"1","templates":[]}',
      '{"version":2,"templates":[]}',
      '{"version":1,"templates":{}}',
    ]) {
      expect(await read(text)).toBeNull();
    }
    const notUtf8 = new Uint8Array([0x7b, 0xff, 0x7d]);
    expect(await readIndex(notUtf8)).toBeNull();
  });

  test("can have any of these", async () => {
    const good = [
      { id: "a", schedule: null, needs: [], labels: [] },
      { id: "b", schedule: { unit: "day", interval: 2, time: "09:00" } },
      {
        id: "c",
        schedule: {
          unit: "week",
          interval: 1,
          weekdays: ["mon", "fri"],
          time: "09:00",
        },
      },
      // Something new that this version doesn't know, and doesn't show either.
      { id: "d", files: [], author: "Someone" },
      { id: "e", description: `x${"\n".repeat(4)}${" ".repeat(40)}y` },
    ];
    const entries = await Promise.all(good.map((one) => entry(one)));
    const result = (await read(indexWith(...entries)))!;
    expect(result.leftOut).toBe(0);
    expect(result.templates.map(({ id }) => id)).toEqual([
      ...["a", "b", "c", "d", "e"],
    ]);
    expect(result.templates[3]).not.toHaveProperty("author");
  });

  test("loses the entries that aren't right, and says how many", async () => {
    const good = await entry();
    const file = good.files[0];
    const wrong: unknown[] = [
      null,
      "text",
      [],
      {},
      { ...good, title: "Another" }, // The hash is of the old title.
      { ...good, sha256: undefined },
      good, // The same id a second time.
      ...(await Promise.all([
        entry({ id: "../up" }),
        entry({ id: "Upper" }),
        entry({ id: 7 }),
        entry({ title: "" }),
        entry({ title: "x".repeat(81) }),
        entry({ title: "Two\nlines" }),
        entry({ title: " Spaces" }),
        entry({ summary: undefined }),
        entry({ summary: "x".repeat(161) }),
        entry({ needs: "PostHog" }),
        entry({ needs: ["a", "a"] }),
        entry({ needs: [..."abcdefg"] }),
        entry({ labels: ["Not A Label"] }),
        entry({ labels: [..."abcdef"] }),
        entry({ description: " \n " }),
        entry({ description: "x".repeat(4_001) }),
        entry({ description: `x${"\n".repeat(5)}y` }),
        entry({ description: `x${"\n ".repeat(5)}y` }),
        entry({ description: `x${" ".repeat(41)}y` }),
        entry({ title: "Two  spaces" }),
        // Each has something that nobody would see.
        ...["\u200b", "\u202e", "\u00a0", "\u0007", "\t", "\u{e0041}", "\ufe0f"]
          .map((hidden) => `Do${hidden}this`)
          .map((description) => entry({ description })),
        entry({ schedule: undefined }),
        entry({ schedule: "weekly" }),
        entry({ schedule: { unit: "hour", interval: 1, time: "09:00" } }),
        entry({ schedule: { unit: "day", interval: 0, time: "09:00" } }),
        entry({ schedule: { unit: "day", interval: 1, time: "9" } }),
        entry({
          schedule: { unit: "week", interval: 1, weekdays: [], time: "09:00" },
        }),
        entry({
          schedule: {
            unit: "week",
            interval: 1,
            weekdays: ["mon", "someday"],
            time: "09:00",
          },
        }),
        entry({
          schedule: { unit: "month", interval: 1, day: 32, time: "09:00" },
        }),
        entry({ files: null }),
        entry({ files: [{ ...file, content: "Another" }] }),
        entry({ files: [{ ...file, size: 1 }] }),
        entry({ files: [{ ...file, sha256: "" }] }),
        entry({ files: [file, file] }),
        ...["run.sh", "a.svg", "../a.md", "a/b.md", ".md", "a.md.exe"].map(
          (name) => entry({}, [{ name, content: "x" }]),
        ),
        entry({}, [{ name: "a.md", content: "" }]),
        entry({}, [{ name: "a.md", content: "GIF89a is a picture" }]),
        entry({}, [{ name: "a.md", content: "x\u200by" }]),
        entry({}, [{ name: "a.txt", content: `x${"\n".repeat(40_000)}y` }]),
        entry({}, [{ name: "a.md", content: "é".repeat(25_001) }]),
        entry(
          {},
          [..."abcdef"].map((name) => ({ name: `${name}.md`, content: "x" })),
        ),
      ])),
    ];
    const result = (await read(indexWith(good, ...wrong)))!;
    expect(result.templates.map(({ id, title }) => [id, title])).toEqual([
      ["update-email", "Update email"],
    ]);
    expect(result.leftOut).toBe(wrong.length);
  });
});

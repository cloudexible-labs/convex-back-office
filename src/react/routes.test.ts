import { expect, test } from "vitest";
import { cleanBasePath, parseRoute } from "./routes.js";

test("base paths can be written with or without slashes", () => {
  expect(cleanBasePath("/backoffice")).toBe("/backoffice");
  expect(cleanBasePath("admin/tasks/")).toBe("/admin/tasks");
  expect(cleanBasePath("/")).toBe("");
  expect(cleanBasePath("/%C3%A9quipe/")).toBe("/%C3%A9quipe");
});

test.each(["/backoffice", ""])("finds each page under %o", (base) => {
  expect(parseRoute(base, base || "/")).toEqual({ page: "board" });
  expect(parseRoute(base, `${base}/`)).toEqual({ page: "board" });
  expect(parseRoute(base, `${base}/tasks/new`)).toEqual({ page: "new_task" });
  expect(parseRoute(base, `${base}/tasks/12`)).toEqual({
    page: "task",
    number: 12,
  });
  expect(parseRoute(base, `${base}/archived/`)).toEqual({ page: "archived" });
  expect(parseRoute(base, `${base}/staff`)).toEqual({ page: "staff" });
});

test.each([
  "/backoffice2",
  "/other",
  "/backoffice/tasks",
  "/backoffice/tasks/0",
  "/backoffice/tasks/12abc",
  "/backoffice/tasks/12/edit",
])("%s is not a page", (path) => {
  expect(parseRoute("/backoffice", path)).toEqual({ page: "not_found" });
});

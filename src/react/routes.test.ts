import { expect, test } from "vitest";
import { cleanBasePath } from "../shared.js";
import { parseRoute } from "./routes.js";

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
  expect(parseRoute(base, `${base}/settings`)).toEqual({ page: "settings" });
  expect(parseRoute(base, `${base}/connect`)).toEqual({ page: "connect" });
  expect(parseRoute(base, `${base}/calendar`)).toEqual({ page: "calendar" });
  expect(parseRoute(base, `${base}/schedules`)).toEqual({ page: "schedules" });
  expect(parseRoute(base, `${base}/schedules/new`)).toEqual({
    page: "new_schedule",
  });
  expect(parseRoute(base, `${base}/schedules/jh71`)).toEqual({
    page: "schedule",
    id: "jh71",
  });
  expect(parseRoute(base, `${base}/templates`)).toEqual({ page: "templates" });
  expect(parseRoute(base, `${base}/templates/new`)).toEqual({
    page: "new_template",
  });
  expect(parseRoute(base, `${base}/templates/mh73`)).toEqual({
    page: "template",
    id: "mh73",
  });
  expect(parseRoute(base, `${base}/templates/public/weekly-report`)).toEqual({
    page: "public_template",
    id: "weekly-report",
  });
  expect(parseRoute(base, `${base}/library`)).toEqual({ page: "library" });
  expect(parseRoute(base, `${base}/library/kh72`)).toEqual({
    page: "file",
    id: "kh72",
  });
});

test.each([
  "/backoffice2",
  "/other",
  "/backoffice/tasks",
  "/backoffice/tasks/0",
  "/backoffice/tasks/12abc",
  "/backoffice/tasks/12/edit",
  "/backoffice/schedules/a/b",
  "/backoffice/library/a/b",
  "/backoffice/templates/a/b",
  "/backoffice/templates/weekly-report",
])("%s is not a page", (path) => {
  expect(parseRoute("/backoffice", path)).toEqual({ page: "not_found" });
});

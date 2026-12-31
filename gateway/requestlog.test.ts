import { expect, test } from "nsh/test";
import { loggedRoute, requestLine } from "./requestlog";

test("a route is kept without its query, where a search's words go", () => {
  expect(loggedRoute("/api/sessions/search?q=my%20tax%20return&profile=work")).toBe("/api/sessions/search");
  expect(loggedRoute("/api/profiles")).toBe("/api/profiles");
});

test("a record's line is stamped with when it ended", () => {
  const line = requestLine({ via: "socket", method: "session.resume", profile: "work", bytes: 120, answerBytes: 4000, writtenMs: 1, ms: 3100, outcome: "ok", waiting: 1 }, new Date("2026-12-31T08:00:00Z"));
  expect(JSON.parse(line)).toEqual({ at: "2026-12-31T08:00:00.000Z", via: "socket", method: "session.resume", profile: "work", bytes: 120, answerBytes: 4000, writtenMs: 1, ms: 3100, outcome: "ok", waiting: 1 });
});

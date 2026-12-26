import { expect, test } from "nsh/test";
import type { SessionSummary } from "../gateway/protocol";
import { disconnect } from "./connection";
import { addSession, ageLabel, allSessions, appendPage, insertByActivity, interleave, mergeFirstPage, mergeSearchResults, profileFilter, searchQuery, setProfileFilter, setSearchQuery } from "./sessions";

test("a row's age reads like the Hermes sidebar's", () => {
  const now = Date.UTC(2026, 11, 24, 12);
  const ago = (ms: number) => ageLabel(now - ms, now);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  expect(ago(20_000)).toBe("now");
  expect(ago(5 * minute)).toBe("5m");
  expect(ago(14 * hour)).toBe("14h");
  expect(ago(day)).toBe("1d");
  expect(ago(6 * day)).toBe("6d");
  expect(ago(14 * day)).toBe("2w");
  expect(ago(45 * day)).toBe("1mo");
  expect(ago(400 * day)).toBe("1y");
  expect(ageLabel(now + minute, now)).toBe("now");
});

/** Conversations named by id, each one older than the one before. */
const rows = (...ids: string[]): SessionSummary[] => ids.map((id) => ({ id, title: id, last_active: 1000 - Number(id.slice(1)) }));
const ids = (list: readonly { id: string }[]) => list.map((s) => s.id);

test("refreshing the first page keeps the older pages already loaded", () => {
  const previous = rows("s1", "s2", "s3", "s4", "s5", "s6");
  // s4 became active again, s2 went away elsewhere: the page of three is now s4, s1, s3.
  const page = [{ ...previous[3], last_active: 2000 }, previous[0], previous[2]];
  expect(ids(mergeFirstPage(page, previous, 3))).toEqual(["s4", "s1", "s3", "s5", "s6"]);
});

test("a first page shorter than a page is the whole list", () => {
  expect(ids(mergeFirstPage(rows("s1"), rows("s1", "s2", "s3"), 3))).toEqual(["s1"]);
});

test("a later page skips rows already listed", () => {
  expect(ids(appendPage(rows("s1", "s2"), rows("s2", "s3")))).toEqual(["s1", "s2", "s3"]);
});

test("search shows the listed matches at once, then the gateway's ranked hits before them", () => {
  const listed = [
    { id: "a", title: "Deploy checklist", last_active: 3 },
    { id: "b", title: "Vacuum settings", preview: "how to deploy the db", last_active: 2 },
    { id: "c", title: "Other", last_active: 1 },
  ];
  expect(ids(mergeSearchResults(listed, "DEPLOY", null).map((r) => r.session))).toEqual(["a", "b"]);

  const ranked = [
    { session: { id: "z", title: "Old deploy runbook", archived: true }, snippet: "the deploy runbook" },
    { session: { id: "a", title: "stale title" }, snippet: "deploy" },
  ];
  const merged = mergeSearchResults(listed, "deploy", ranked);
  expect(ids(merged.map((r) => r.session))).toEqual(["z", "a", "b"]);
  // A listed conversation stands for its hit: its title is the one just renamed.
  expect(merged[1]).toEqual({ session: listed[0], snippet: "deploy" });
  expect(merged[2].snippet).toBeNull();
});

test("an unarchived or archived conversation takes its place by activity, unless a later page holds it", () => {
  const list = rows("s1", "s3", "s5");
  expect(ids(insertByActivity(list, rows("s4")[0], true))).toEqual(["s1", "s3", "s4", "s5"]);
  expect(ids(insertByActivity(list, rows("s9")[0], true))).toEqual(["s1", "s3", "s5", "s9"]);
  expect(ids(insertByActivity(list, rows("s9")[0], false))).toEqual(["s1", "s3", "s5"]);
  expect(ids(insertByActivity(list, { ...rows("s0")[0], id: "s5" }, true))).toEqual(["s5", "s1", "s3"]);
});

test("searches of several profiles interleave by rank, each conversation once", () => {
  const hit = (id: string, profile: string) => ({ session: { id, profile }, snippet: null });
  const work = [hit("w1", "work"), hit("w2", "work"), hit("w3", "work")];
  const home = [hit("h1", "default"), hit("w2", "default")];
  expect(interleave([work, home]).map((r) => r.session.id)).toEqual(["w1", "h1", "w2", "w3"]);
  expect(interleave([])).toEqual([]);
});

test("disconnecting forgets the gateway's conversations, the agent filter and the search", async () => {
  setProfileFilter("work");
  addSession({ id: "g1", title: "Kept from before", profile: "work" } as SessionSummary);
  setSearchQuery("deploy");
  expect(allSessions().map((session) => session.id)).toEqual(["g1"]);
  expect(profileFilter()).toBe("work");
  await disconnect();
  expect(allSessions()).toEqual([]);
  expect(profileFilter()).toBe(null);
  expect(searchQuery()).toBe("");
});

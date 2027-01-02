import { expect, test } from "nsh/test";
import { type Agent, agentAt } from "./agent";
import type { SessionSummary } from "./protocol";
import type { InboxRun } from "./inbox";
import { ageLabel, appendPage, gatewayScope, inScope, insertByActivity, interleave, type ListedSession, mergeFirstPage, mergeLists, mergeSearchResults, plainSnippet, scopeAgent, scopeGateway, searchResultOf, sessionGroup, type SidebarState, sessionTitle, settledRows, sidebarRows, unreadProfiles } from "./sessions";

const agent = (profile: string): Agent => agentAt("g", profile);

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
const rows = (...ids: string[]): ListedSession[] => ids.map((id) => ({ id, title: id, last_active: 1000 - Number(id.slice(1)), agent: agent("default") }));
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

test("an agent the list could not read keeps its conversations in their place", () => {
  const atlas = (id: string) => ({ ...rows(id)[0], profile: "atlas", agent: agent("atlas") });
  const previous = [rows("s1")[0], atlas("s2"), rows("s3")[0], atlas("s4")];
  const unread = unreadProfiles({ sessions: [], total: 2, errors: [{ profile: "atlas", error: "database is locked" }, { profile: "" }, null as never] });
  expect([...unread]).toEqual(["atlas", "default"]);
  expect(ids(mergeFirstPage(rows("s1", "s3"), previous, 3, new Set(["atlas"])))).toEqual(["s1", "s2", "s3", "s4"]);
  // A full page: its own older pages too.
  expect(ids(mergeFirstPage(rows("s1", "s3", "s5"), [...previous, rows("s6")[0], atlas("s7")], 3, new Set(["atlas"])))).toEqual(["s1", "s2", "s3", "s4", "s5", "s6", "s7"]);
  expect(ids(mergeFirstPage(rows("s1", "s3"), previous, 3))).toEqual(["s1", "s3"]);
});

test("a later page skips rows already listed", () => {
  expect(ids(appendPage(rows("s1", "s2"), rows("s2", "s3")))).toEqual(["s1", "s2", "s3"]);
});

test("search shows the listed matches at once, then the gateway's ranked hits before them", () => {
  const listed = [
    { id: "a", title: "Deploy checklist", last_active: 3, agent: agent("default") },
    { id: "b", title: "Vacuum settings", preview: "how to deploy the db", last_active: 2, agent: agent("default") },
    { id: "c", title: "Other", last_active: 1, agent: agent("default") },
  ];
  expect(ids(mergeSearchResults(listed, "DEPLOY", null).map((r) => r.session))).toEqual(["a", "b"]);

  const ranked = [
    { session: { id: "z", title: "Old deploy runbook", archived: true, agent: agent("default") }, snippet: "the deploy runbook" },
    { session: { id: "a", title: "stale title", agent: agent("default") }, snippet: "deploy" },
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
  const hit = (id: string, profile: string) => ({ session: { id, profile, agent: agent(profile) }, snippet: null });
  const work = [hit("w1", "work"), hit("w2", "work"), hit("w3", "work")];
  const home = [hit("h1", "default"), hit("w2", "default")];
  expect(interleave([work, home]).map((r) => r.session.id)).toEqual(["w1", "h1", "w2", "w3"]);
  expect(interleave([])).toEqual([]);
});

test("a conversation without a title goes by its first words, then by New conversation", () => {
  expect(sessionTitle({ id: "a", title: "  Backup timer  " } as SessionSummary)).toBe("Backup timer");
  expect(sessionTitle({ id: "b", title: null, preview: "Why is the backup timer failing on the server, since yesterday at noon?" } as SessionSummary)).toBe(
    "Why is the backup timer failing on the server, since yesterd",
  );
  expect(sessionTitle({ id: "c", title: "", preview: "" } as SessionSummary)).toBe("New conversation");
});

test("a conversation falls in today, yesterday, the previous 7 days or older, by its last activity", () => {
  const now = new Date(2026, 11, 24, 15).getTime();
  const at = (date: Date) => ({ id: "x", last_active: date.getTime() / 1000 }) as SessionSummary;
  expect(sessionGroup(at(new Date(2026, 11, 24, 0, 5)), now)).toBe("today");
  expect(sessionGroup(at(new Date(2026, 11, 23, 23, 55)), now)).toBe("yesterday");
  expect(sessionGroup(at(new Date(2026, 11, 18, 9)), now)).toBe("week");
  expect(sessionGroup(at(new Date(2026, 10, 30)), now)).toBe("older");
});

test("a search hit keeps its snippet, without the gateway's marks, only when it says more than the preview", () => {
  const hit = { session_id: "s1", title: "Backup", preview: "The timer fires", snippet: "the >>>timer<<< fires\n at 3am", last_active: 10 };
  expect(searchResultOf(hit, agent("work"))).toEqual({
    session: { id: "s1", profile: "work", agent: agent("work"), title: "Backup", preview: "The timer fires", last_active: 10, archived: undefined },
    snippet: "the timer fires at 3am",
  });
  expect(searchResultOf({ ...hit, snippet: ">>>The timer fires<<<" }, agent("work")).snippet).toBe(null);
});

test("a hit's text loses the match markers", () => {
  expect(plainSnippet("...we rotated the >>>deploy<<<\n key...")).toBe("...we rotated the deploy key...");
});

const sidebarNow = new Date(2026, 11, 24, 12).getTime();
const listed = (id: string, hoursAgo: number): ListedSession => ({ id, title: id, last_active: (sidebarNow - hoursAgo * 3_600_000) / 1000, agent: agent("default") });
const run = (sessionId: string, profile: string, unread = false): InboxRun =>
  ({ sessionId, agent: agent(profile), jobId: "j", jobName: "Brief", deliveredAt: 0, preview: "", unread, running: false });
const sidebar = (change: Partial<SidebarState> = {}): SidebarState => ({
  sessions: [listed("a", 1), listed("b", 2), listed("c", 30)],
  now: sidebarNow,
  pinned: [],
  inbox: { runs: [], only: null, open: true, all: false },
  archived: null,
  ...change,
});
const rowIds = (state: SidebarState) => sidebarRows(state).map((row) => row.id);

test("the sidebar groups its conversations by day, a header before each group", () => {
  expect(rowIds(sidebar())).toEqual(["group:today", "a", "b", "group:yesterday", "c"]);
});

test("the pinned conversations come under the Inbox, before the dated groups, and leave their date group", () => {
  const runs = [run("r1", "default")];
  const pinned = [listed("b", 2), listed("old", 24 * 90)];
  expect(rowIds(sidebar({ pinned, inbox: { runs, only: null, open: true, all: false } }))).toEqual([
    "section:inbox",
    "run:r1",
    "group:pinned",
    "b",
    "old",
    "group:today",
    "a",
    "group:yesterday",
    "c",
  ]);
  // Every listed conversation pinned: no date group is left.
  expect(rowIds(sidebar({ pinned: [listed("a", 1)], sessions: [listed("a", 1)] }))).toEqual(["group:pinned", "a"]);
});

test("the Inbox shows the filter's runs, the newest five until all are asked for, its header counting the unread", () => {
  const runs = ["r1", "r2", "r3", "r4", "r5", "r6"].map((id) => run(id, "work", id === "r2")).concat(run("x", "home", true));
  const rows = sidebarRows(sidebar({ inbox: { runs, only: agent("work"), open: true, all: false }, sessions: [] }));
  expect(rows[0]).toEqual({ kind: "inbox", id: "section:inbox", count: 6, unread: 1 });
  expect(rows.map((row) => row.id).slice(1)).toEqual(["run:r1", "run:r2", "run:r3", "run:r4", "run:r5", "section:inbox-more"]);
  expect(rowIds(sidebar({ inbox: { runs, only: agent("work"), open: true, all: true }, sessions: [] })).length).toBe(7);
  expect(rowIds(sidebar({ inbox: { runs, only: null, open: false, all: false }, sessions: [] }))).toEqual(["section:inbox"]);
  expect(rowIds(sidebar({ inbox: { runs, only: agent("travel"), open: true, all: false }, sessions: [] }))).toEqual([]);
});

test("a filter lists one agent, one gateway's agents or every agent, and the Inbox follows it", () => {
  const lab = agentAt("lab", "default");
  expect([scopeAgent(agent("work")), scopeGateway(agent("work"))]).toEqual([agent("work"), "g"]);
  expect([scopeAgent(gatewayScope("lab")), scopeGateway(gatewayScope("lab"))]).toEqual([null, "lab"]);
  expect([scopeAgent(null), scopeGateway(null)]).toEqual([null, null]);
  expect([inScope(gatewayScope("lab"), lab), inScope(gatewayScope("lab"), agent("work")), inScope(null, lab)]).toEqual([true, false, true]);
  expect(inScope(agent("work"), agent("home"))).toBe(false);
  const runs = [run("w", "work"), { ...run("l", "default"), agent: lab }];
  expect(rowIds(sidebar({ inbox: { runs, only: gatewayScope("lab"), open: true, all: false }, sessions: [] }))).toEqual(["section:inbox", "run:l"]);
});

test("the Archived section comes last, its rows once read and without the listed ones", () => {
  const archived = { open: true, state: "ready" as const, sessions: [listed("z", 50), listed("a", 1)] };
  expect(rowIds(sidebar({ archived })).slice(-2)).toEqual(["section:archived", "z"]);
  expect(rowIds(sidebar({ archived: { ...archived, open: false } })).at(-1)).toBe("section:archived");
  expect(sidebarRows(sidebar({ archived: { ...archived, state: "failed" } })).at(-1)).toEqual({ kind: "archived-status", id: "section:archived-status", failed: true });
});

const on = (gateway: string, id: string, at: number): ListedSession => ({ id, title: id, profile: "default", agent: agentAt(gateway, "default"), last_active: at });

test("gateways' lists merge most recent first, each keeping its own order, a conversation two list shown once", () => {
  const home = [on("home", "h1", 100), on("home", "h2", 60)];
  const lab = [on("lab", "l1", 80), on("lab", "h2", 70), on("lab", "l2", 20)];
  expect(ids(mergeLists([home]))).toEqual(["h1", "h2"]);
  expect(ids(mergeLists([home, lab]))).toEqual(["h1", "l1", "h2", "l2"]);
  expect(mergeLists([home, lab]).find((session) => session.id === "h2")?.agent).toBe(agentAt("lab", "default"));
  expect(mergeLists([[], []])).toEqual([]);
});

test("a gateway's rows older than another's last loaded row wait while that one has more pages", () => {
  const list = mergeLists([
    [on("home", "h1", 100), on("home", "h2", 80)],
    [on("lab", "l1", 90), on("lab", "l2", 50)],
  ]);
  expect(ids(settledRows(list, new Map()))).toEqual(["h1", "l1", "h2", "l2"]);
  expect(ids(settledRows(list, new Map([["home", 80_000]])))).toEqual(["h1", "l1", "h2"]);
  // A gateway's own rows are never held back by its own frontier.
  expect(ids(settledRows(list, new Map([["lab", 50_000]])))).toEqual(["h1", "l1", "h2", "l2"]);
});

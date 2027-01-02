import { expect, test } from "nsh/test";
import { GatewayError } from "./errors";
import type { RequestRecord } from "./requestlog";
import { GatewayRest } from "./rest";
import { scriptedRest as scripted } from "./scripted";

const snapshot = { session_id: "s1", exists: true, runtime_revision: 7, runtime_generation: 3, project_id: null };

test("a rename reads the revision first and names it, with a fresh request id", async () => {
  const gateway = scripted((_method, url) => (url.endsWith("/mutation-snapshot") ? [200, snapshot] : [200, { ok: true }]));
  await new GatewayRest("http://gw", "tok", null, gateway.fetch).rename("s1", "Release notes");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual([
    "GET http://gw/api/sessions/s1/mutation-snapshot",
    "PATCH http://gw/api/sessions/s1",
  ]);
  expect(gateway.sent[1].body).toMatchObject({ title: "Release notes", expected_revision: 7, expected_generation: 3 });
  expect(typeof (gateway.sent[1].body as { request_id: unknown }).request_id).toBe("string");
  expect(gateway.sent.every((r) => r.headers["X-Hermes-Session-Token"] === "tok")).toBe(true);
});

test("archiving unpins, unarchiving leaves the pin alone", async () => {
  const gateway = scripted((_, url) => (url.endsWith("/mutation-snapshot") ? [200, snapshot] : [200, { ok: true }]));
  const api = new GatewayRest("http://gw", "tok", null, gateway.fetch);
  await api.setArchived("s1", true);
  await api.setArchived("s1", false);
  expect(gateway.sent[1].body).toMatchObject({ archived: true, pinned: false });
  expect((gateway.sent[3].body as Record<string, unknown>).pinned).toBeUndefined();
});

test("a page keeps its window, and the pinned rows Hermes adds past it as the pins", async () => {
  const rows = [{ id: "a", pinned: true }, { id: "b" }, { id: "old", pinned: true }, { id: "shelved", pinned: true, archived: true }];
  const gateway = scripted((_, url) => (url.endsWith("/mutation-snapshot") ? [200, snapshot] : [200, { sessions: rows, total: 4 }]));
  const api = new GatewayRest("http://gw", "tok", null, gateway.fetch);
  const page = await api.list(0, "listed", 2);
  expect(page.sessions.map((row) => row.id)).toEqual(["a", "b"]);
  expect(page.pinned.map((row) => row.id)).toEqual(["a", "old"]);
  await api.setPinned("s1", true);
  expect(gateway.sent.at(-1)?.body).toMatchObject({ pinned: true, expected_revision: 7 });
});

test("a delete carries its fence in the query, having no body", async () => {
  const gateway = scripted((_, url) => (url.includes("/mutation-snapshot") ? [200, snapshot] : [200, { ok: true }]));
  await new GatewayRest("http://gw", "tok", null, gateway.fetch).remove("a b");
  const [read, write] = gateway.sent;
  expect(read.url).toBe("http://gw/api/sessions/a%20b/mutation-snapshot");
  expect(write.method).toBe("DELETE");
  expect(write.url).toMatch(/^http:\/\/gw\/api\/sessions\/a%20b\?request_id=[^&]+&expected_revision=7&expected_generation=3$/);
  expect(write.body).toBeUndefined();
});

test("a refusal surfaces the gateway's reason, and a missing session is not written to", async () => {
  const busy = scripted((_, url) => (url.includes("/mutation-snapshot") ? [200, snapshot] : [409, { detail: "session_busy" }]));
  const error = await new GatewayRest("http://gw", "tok", null, busy.fetch).remove("s1").catch((e: unknown) => e);
  expect(error instanceof GatewayError && error.code === 409 && error.reason === "session_busy").toBe(true);

  const gone = scripted(() => [200, { ...snapshot, exists: false, runtime_generation: null }]);
  const missing = await new GatewayRest("http://gw", "tok", null, gone.fetch).rename("s1", "x").catch((e: unknown) => e);
  expect(missing instanceof GatewayError && missing.reason === "not_found").toBe(true);
  expect(gone.sent).toHaveLength(1);
});

test("pages and searches ask for the sidebar's conversations only", async () => {
  const gateway = scripted(() => [200, { sessions: [], total: 0, results: [] }]);
  const api = new GatewayRest("http://gw", "tok", null, gateway.fetch);
  await api.list(100);
  await api.search("deploy key");
  await api.list(0, "archived", 1);
  expect(gateway.sent[0].url).toMatch(/[?&]offset=100&/);
  expect(gateway.sent[0].url).toMatch(/[?&]archived=exclude&/);
  expect(gateway.sent[1].url).toMatch(/^http:\/\/gw\/api\/sessions\/search\?q=deploy%20key&/);
  expect(gateway.sent[1].url).toMatch(/exclude_sources=acp,cron/);
  expect(gateway.sent[2].url).toMatch(/[?&]limit=1&offset=0&.*archived=only&/);
});

test("a profile's routes all name it, its fenced writes included", async () => {
  const gateway = scripted((_, url) => (url.includes("/mutation-snapshot") ? [200, snapshot] : [200, { sessions: [], total: 0 }]));
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  await api.list(0);
  await api.rename("s1", "x");
  expect(gateway.sent.map((r) => r.url.match(/profile=[^&]*/)?.[0])).toEqual(["profile=work", "profile=work", "profile=work"]);
  expect(gateway.sent[2].body).toMatchObject({ title: "x", profile: "work" });
});

test("an agent's usage asks for its period, scoped to it", async () => {
  const gateway = scripted(() => [200, { totals: {} }]);
  await new GatewayRest("http://gw", "tok", "research", gateway.fetch).usage(90);
  expect(gateway.sent.map((r) => [r.method, r.url])).toEqual([["GET", "http://gw/api/analytics/usage?days=90&profile=research"]]);
});

test("the list across profiles names its scope once, whatever profile the routes were made for", async () => {
  const gateway = scripted(() => [200, { sessions: [], total: 0 }]);
  await new GatewayRest("http://gw", "tok", null, gateway.fetch).listAcross(0, "listed", null);
  await new GatewayRest("http://gw", "tok", "work", gateway.fetch).listAcross(0, "archived", "work");
  expect(gateway.sent[0].url).toMatch(/^http:\/\/gw\/api\/profiles\/sessions\?.*&profile=all$/);
  expect(gateway.sent[1].url.match(/profile=/g)).toHaveLength(1);
  expect(gateway.sent[1].url).toMatch(/archived=only.*&profile=work$/);
});

test("a profile's name is encoded where it scopes a route", async () => {
  const gateway = scripted(() => [200, { sessions: [], total: 0 }]);
  await new GatewayRest("http://gw", "tok", "my bot", gateway.fetch).list(0);
  await new GatewayRest("http://gw", "tok", "my bot", gateway.fetch).listAcross(0, "listed", "my bot");
  expect(gateway.sent.map((r) => r.url.match(/profile=[^&]*/g))).toEqual([["profile=my%20bot"], ["profile=my%20bot"]]);
});

test("deleting a profile goes to its own route, unscoped, with the session token", async () => {
  const gateway = scripted(() => [200, { ok: true, path: "/root/.hermes/profiles/travel" }]);
  await new GatewayRest("http://gw", "tok", "work", gateway.fetch).removeProfile("travel");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual(["DELETE http://gw/api/profiles/travel"]);
  expect(gateway.sent[0]!.headers["X-Hermes-Session-Token"]).toBe("tok");
  const refusing = scripted(() => [400, { detail: "Cannot delete the default profile" }]);
  await expect(new GatewayRest("http://gw", "tok", null, refusing.fetch).removeProfile("default")).rejects.toMatchObject({ code: 400 });
});

test("a profile's skill is read, written new or written over, under its profile", async () => {
  const gateway = scripted((method, url) => {
    if (method === "GET") return url.includes("name=talari-skins") ? [200, { name: "talari-skins", content: "---\nversion: 1.0.0\n---\n" }] : [404, { detail: "Skill 'x' not found." }];
    return [200, { success: true }];
  });
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  expect(await api.skillContent("talari-skins")).toBe("---\nversion: 1.0.0\n---\n");
  expect(await api.skillContent("x")).toBeNull();
  await api.createSkill("talari-skins", "new");
  await api.writeSkill("talari-skins", "newer");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual([
    "GET http://gw/api/skills/content?name=talari-skins&profile=work",
    "GET http://gw/api/skills/content?name=x&profile=work",
    "POST http://gw/api/skills?profile=work",
    "PUT http://gw/api/skills/content?profile=work",
  ]);
  expect(gateway.sent[2].body).toEqual({ name: "talari-skins", content: "new" });
  expect(gateway.sent[3].body).toEqual({ name: "talari-skins", content: "newer" });
});

test("a skill Hermes' scan refuses says why", async () => {
  const gateway = scripted(() => [400, { detail: "Security scan blocked this skill (dangerous findings)" }]);
  const error = await new GatewayRest("http://gw", "tok", "default", gateway.fetch).createSkill("talari-skins", "x").catch((e: unknown) => e);
  expect(error instanceof GatewayError).toBe(true);
  expect((error as GatewayError).reason).toBe("Security scan blocked this skill (dangerous findings)");
});

test("the hub is read, searched and acted on under the agent, an action followed by its name", async () => {
  const gateway = scripted((method, url) => {
    if (method === "POST") return [200, { ok: true, pid: 4, name: url.includes("uninstall") ? "skills-uninstall-docker-1a" : "skills-install-docker-2b" }];
    return [200, {}];
  });
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  await api.hubSources();
  await api.hubOfficial();
  await api.hubSearch("pdf tools");
  await api.hubPreview("official/devops/docker");
  await api.hubScan("official/devops/docker");
  expect(await api.hubInstall("official/devops/docker")).toBe("skills-install-docker-2b");
  expect(await api.hubUninstall("docker")).toBe("skills-uninstall-docker-1a");
  await api.actionStatus("skills-install-docker-2b");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual([
    "GET http://gw/api/skills/hub/sources?profile=work",
    "GET http://gw/api/skills/hub/official?profile=work",
    "GET http://gw/api/skills/hub/search?q=pdf%20tools&limit=30&profile=work",
    "GET http://gw/api/skills/hub/preview?identifier=official%2Fdevops%2Fdocker&profile=work",
    "GET http://gw/api/skills/hub/scan?identifier=official%2Fdevops%2Fdocker&profile=work",
    "POST http://gw/api/skills/hub/install?profile=work",
    "POST http://gw/api/skills/hub/uninstall?profile=work",
    "GET http://gw/api/actions/skills-install-docker-2b/status?lines=200&profile=work",
  ]);
  expect(gateway.sent[5].body).toEqual({ identifier: "official/devops/docker" });
  expect(gateway.sent[6].body).toEqual({ name: "docker" });
  const silent = scripted(() => [200, { ok: true }]);
  await expect(new GatewayRest("http://gw", "tok", null, silent.fetch).hubInstall("x")).rejects.toMatchObject({ message: "The gateway did not start it." });
});

test("an agent's scheduled tasks are read and changed on its own routes", async () => {
  const gateway = scripted(() => [200, {}]);
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  await api.schedules();
  await api.createSchedule({ prompt: "Sum up the mail", schedule: "weekdays at 8am", deliver: "inbox" });
  await api.updateSchedule("digest 1", { updates: { name: "Digest" } });
  await api.setScheduleEnabled("digest 1", false);
  await api.setScheduleEnabled("digest 1", true);
  await api.runSchedule("digest 1");
  await api.removeSchedule("digest 1");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual([
    "GET http://gw/api/cron/jobs?profile=work",
    "POST http://gw/api/cron/jobs?profile=work",
    "PUT http://gw/api/cron/jobs/digest%201?exact_profile=true&profile=work",
    "POST http://gw/api/cron/jobs/digest%201/pause?exact_profile=true&profile=work",
    "POST http://gw/api/cron/jobs/digest%201/resume?exact_profile=true&profile=work",
    "POST http://gw/api/cron/jobs/digest%201/trigger?exact_profile=true&profile=work",
    "DELETE http://gw/api/cron/jobs/digest%201?exact_profile=true&profile=work",
  ]);
  expect(gateway.sent[1].body).toEqual({ prompt: "Sum up the mail", schedule: "weekdays at 8am", deliver: "inbox" });
});

test("a refused schedule keeps Hermes' reason", async () => {
  const gateway = scripted(() => [400, { detail: "Invalid schedule 'soon'. Use:\n  - Interval: '30m'" }]);
  const refused = await new GatewayRest("http://gw", "tok", null, gateway.fetch).createSchedule({}).catch((error: unknown) => error);
  expect(refused instanceof GatewayError).toBe(true);
  expect((refused as GatewayError).reason).toBe("Invalid schedule 'soon'. Use:\n  - Interval: '30m'");
});

test("an agent's memory is read and changed on its own routes, the entry named in the body", async () => {
  const gateway = scripted((method) => [200, method === "GET" ? { content: "Prefers short answers." } : {}]);
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  await api.learningGraph();
  await api.memoryStatus();
  expect(await api.memoryEntry("memory:profile:3:abc")).toBe("Prefers short answers.");
  await api.writeMemory("memory:profile:3:abc", "Prefers long answers.");
  await api.removeMemory("memory:profile:3:abc");
  await api.resetMemory();
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual([
    "GET http://gw/api/learning/graph?profile=work",
    "GET http://gw/api/memory?profile=work",
    "GET http://gw/api/learning/node?id=memory%3Aprofile%3A3%3Aabc&profile=work",
    "PUT http://gw/api/learning/node?profile=work",
    "DELETE http://gw/api/learning/node?profile=work",
    "POST http://gw/api/memory/reset?profile=work",
  ]);
  expect(gateway.sent[3].body).toEqual({ id: "memory:profile:3:abc", content: "Prefers long answers." });
  expect(gateway.sent[4].body).toEqual({ id: "memory:profile:3:abc" });
  expect(gateway.sent[5].body).toEqual({ target: "all" });
});

test("a text is read aloud by the agent's own voice", async () => {
  const gateway = scripted(() => [200, { ok: true, data_url: "data:audio/mpeg;base64,AAAA" }]);
  await new GatewayRest("http://gw", "tok", "work", gateway.fetch).speak("Hello.");
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual(["POST http://gw/api/audio/speak?profile=work"]);
  expect(gateway.sent[0].body).toEqual({ text: "Hello." });
});

test("an agent's config is read and its voice merged over it", async () => {
  const gateway = scripted(() => [200, { ok: true }]);
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  await api.config();
  await api.changeConfig({ config: { tts: { edge: { voice: "fr-FR-DeniseNeural" } } } });
  expect(gateway.sent.map((r) => `${r.method} ${r.url}`)).toEqual(["GET http://gw/api/config?profile=work", "PUT http://gw/api/config?profile=work"]);
  expect(gateway.sent[1].body).toEqual({ config: { tts: { edge: { voice: "fr-FR-DeniseNeural" } } } });
});

test("deleting a conversation already gone is done, with nothing sent after the snapshot", async () => {
  const gateway = scripted(() => [200, { ...snapshot, exists: false }]);
  expect(await new GatewayRest("http://gw", "tok", null, gateway.fetch).remove("s1")).toEqual({ already_absent: true });
  expect(gateway.sent.map((r) => r.method)).toEqual(["GET"]);
});

test("a page keeps its window: the pinned rows Hermes adds past it are left for their own page", async () => {
  const row = (id: string, extra = {}) => ({ id, title: id, ...extra });
  const page = [row("a", { archived: false }), row("b", { archived: false }), row("old-pin", { pinned: true, archived: true })];
  const gateway = scripted(() => [200, { sessions: page, total: 40 }]);
  const api = new GatewayRest("http://gw", "tok", null, gateway.fetch);
  expect((await api.listAcross(0, "listed", null, 2)).sessions.map((s) => s.id)).toEqual(["a", "b"]);
  expect((await api.list(0, "listed", 2)).sessions.map((s) => s.id)).toEqual(["a", "b"]);
  expect((await api.list(0, "listed", 5)).sessions.map((s) => s.id)).toEqual(["a", "b"]);
  expect((await api.list(0, "archived", 5)).sessions.map((s) => s.id)).toEqual(["old-pin"]);
});

test("a stored image is read in its agent's own home, through /api/media only on gateways without the files route", async () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const current = scripted((_, url) => (url.includes("/api/fs/read-data-url") ? [200, { dataUrl: png }] : [500, null]));
  expect(await new GatewayRest("http://gw", "tok", "atlas", current.fetch).media("/home/a b.png")).toBe(png);
  expect(current.sent.map((r) => r.url)).toEqual(["http://gw/api/fs/read-data-url?path=%2Fhome%2Fa%20b.png&profile=atlas"]);

  const older = scripted((_, url) => (url.includes("/api/fs/") ? [404, { detail: "Not Found" }] : [200, { data_url: png }]));
  expect(await new GatewayRest("http://gw", "tok", null, older.fetch).media("/i.png")).toBe(png);
  expect(older.sent.map((r) => r.url)).toEqual(["http://gw/api/fs/read-data-url?path=%2Fi.png", "http://gw/api/media?path=%2Fi.png"]);

  const gone = scripted(() => [404, { detail: "File not found" }]);
  const error = await new GatewayRest("http://gw", "tok", null, gone.fetch).media("/i.png").catch((e: unknown) => e);
  expect(error instanceof GatewayError && error.reason === "File not found").toBe(true);
  expect(gone.sent).toHaveLength(1);
});

test("a route that does not answer in time fails, a long one given longer", async () => {
  const hung = scripted((_, url) => new Promise((resolve) => (url.includes("/hub/search") ? setTimeout(() => resolve([200, { results: [] }]), 60) : undefined)));
  const api = new GatewayRest("http://gw", "tok", null, hung.fetch, 30);
  const error = await api.schedules().catch((e: unknown) => e);
  expect(error instanceof GatewayError && error.code === "timeout").toBe(true);
  expect(await api.hubSearch("deploy")).toEqual({ results: [] });
});

test("lists, searches and model options keep only the rows they can name, and a list without rows is refused", async () => {
  const gateway = scripted((_, url) => {
    if (url.includes("/api/sessions/search")) return [200, { results: [{ session_id: "s1" }, { title: "no id" }, "x"] }];
    if (url.includes("/api/model/options")) return [200, { providers: [{ slug: "anthropic", name: "Anthropic" }, { name: "no slug" }] }];
    if (url.includes("offset=50")) return [200, { error: "busy" }];
    return [200, { sessions: [{ id: "a" }, { id: "" }, null] }];
  });
  const api = new GatewayRest("http://gw", "tok", null, gateway.fetch);
  expect(await api.list(0)).toEqual({ sessions: [{ id: "a" }], total: 1, pinned: [] });
  expect((await api.search("x")).results).toEqual([{ session_id: "s1", snippet: "" }]);
  expect((await api.modelOptions()).providers.map((p) => p.slug)).toEqual(["anthropic"]);
  const refused = await api.list(50).catch((e: unknown) => e);
  expect(refused instanceof GatewayError && refused.reason === "malformed").toBe(true);
});

test("a refusal whose detail is Hermes' code and sentence, or FastAPI's list, reads as its sentence", async () => {
  const hermes = { detail: { error: "state_db_replaced", message: "state.db was replaced while Hermes was running" } };
  const failing = (body: unknown) => new GatewayRest("http://gw", "tok", null, scripted(() => [503, body]).fetch).runSchedule("j1").catch((error: unknown) => error);
  const replaced = await failing(hermes);
  expect(replaced instanceof GatewayError).toBe(true);
  expect(replaced).toMatchObject({ code: 503, reason: "state_db_replaced", message: "state.db was replaced while Hermes was running" });
  const invalid = await failing({ detail: [{ loc: ["body", "name"], msg: "Field required" }, { msg: "Too long" }] });
  expect(invalid).toMatchObject({ reason: null, message: "Field required; Too long" });
  expect(await failing(null)).toMatchObject({ message: "HTTP 503" });
});

test("each route is described as it ends, without its query, with its status when refused", async () => {
  const gateway = scripted((_, url) => (url.includes("/search") ? [500, { detail: "down" }] : [200, { sessions: [], total: 0 }]));
  const records: RequestRecord[] = [];
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch, undefined, (record) => records.push(record));
  await api.list(0);
  await api.search("my tax return").catch(() => null);
  expect(records.map(({ via, method, profile, outcome }) => ({ via, method, profile, outcome }))).toEqual([
    { via: "http", method: "GET /api/sessions", profile: "work", outcome: "ok" },
    { via: "http", method: "GET /api/sessions/search", profile: "work", outcome: "500" },
  ]);
});

test("an image goes up as a multipart file on the conversation's profile, and comes back as where the gateway keeps it", async () => {
  const gateway = scripted(() => [200, { ok: true, path: "/opt/data/cache/images/dashboard_1_photo.png", name: "dashboard_1_photo.png", bytes: 3, mime_type: "image/png" }]);
  const records: RequestRecord[] = [];
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch, undefined, (record) => records.push(record));
  expect(await api.uploadImage("photo.png", "image/png", new Uint8Array([1, 2, 3]))).toEqual({ path: "/opt/data/cache/images/dashboard_1_photo.png", mime: "image/png" });
  const [sent] = gateway.sent;
  expect(`${sent.method} ${sent.url}`).toBe("POST http://gw/api/chat/image-upload?profile=work");
  expect(sent.headers["Content-Type"]).toBeUndefined();
  const file = (sent.body as FormData).get("file") as File;
  expect([file.name, file.size]).toEqual(["photo.png", 3]);
  expect(records.map(({ method, bytes }) => ({ method, bytes }))).toEqual([{ method: "POST /api/chat/image-upload", bytes: 3 }]);

  const silent = scripted(() => [200, { ok: true }]);
  await expect(new GatewayRest("http://gw", "tok", null, silent.fetch).uploadImage("photo.png", "image/png", new Uint8Array([1]))).rejects.toThrow("The gateway did not say where the image is.");
});

test("a file goes up as a multipart file on the conversation's profile, and comes back as the receipt that stages it", async () => {
  const staged = { install_id: "i1", path: "/opt/data/uploads/web-0123456789abcdef-notes.md", profile_home: "/opt/data" };
  const gateway = scripted(() => [200, { ok: true, path: "/opt/data/uploads/web-0123456789abcdef-notes.md", size: 3, staged_upload: staged }]);
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  expect(await api.uploadFile("notes.md", "text/markdown", new Uint8Array([1, 2, 3]))).toEqual(staged);
  const [sent] = gateway.sent;
  expect(`${sent.method} ${sent.url}`).toBe("POST http://gw/api/chat/file-upload?profile=work");
  expect(((sent.body as FormData).get("file") as File).name).toBe("notes.md");

  const silent = scripted(() => [200, { ok: true }]);
  await expect(new GatewayRest("http://gw", "tok", null, silent.fetch).uploadFile("notes.md", "", new Uint8Array([1]))).rejects.toThrow("The gateway did not say where the file is.");
});

test("a folder, a file's preview and its bytes come from the files routes, on the conversation's profile", async () => {
  const gateway = scripted((_, url) => {
    if (url.includes("/api/fs/default-cwd")) return [200, { cwd: "/opt/data", branch: "" }];
    if (url.includes("/api/fs/list")) return [200, { entries: [{ name: "SOUL.md", path: "/opt/data/SOUL.md", isDirectory: false }] }];
    if (url.includes("/api/fs/read-text") && url.includes("big")) return [413, { detail: "File too large" }];
    if (url.includes("/api/fs/read-text")) return [200, { binary: false, byteSize: 2, text: "hi", truncated: false }];
    if (url.includes("/api/fs/read-data-url")) return [200, { dataUrl: "data:image/png;base64,AA==" }];
    if (url.includes("/api/fs/download")) return [200, new Uint8Array([1, 2, 3])];
    return [404, { detail: "Not Found" }];
  });
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  expect(await api.defaultFolder()).toEqual({ cwd: "/opt/data", branch: null });
  expect(await api.folder("/opt/data")).toEqual([{ name: "SOUL.md", path: "/opt/data/SOUL.md", folder: false }]);
  expect(await api.preview("/opt/data/SOUL.md")).toEqual({ kind: "text", text: "hi", truncated: false, size: 2 });
  expect(await api.preview("/opt/data/big.log")).toEqual({ kind: "large" });
  expect(await api.preview("/opt/data/shot.png")).toEqual({ kind: "image", url: "data:image/png;base64,AA==" });
  expect([...(await api.download("/opt/data/SOUL.md"))]).toEqual([1, 2, 3]);
  expect(gateway.sent[1]!.url).toBe("http://gw/api/fs/list?path=%2Fopt%2Fdata&profile=work");
});

test("a folder's repository, what it changed and a file's diff come from the git routes, on the conversation's profile", async () => {
  const gateway = scripted((_, url) => {
    if (url.includes("/api/fs/git-root") && url.includes("plain")) return [200, { root: null }];
    if (url.includes("/api/fs/git-root")) return [200, { root: "/opt/data/project" }];
    if (url.includes("/api/git/review/list")) return [200, { files: [{ path: "src/app.py", added: 2, removed: 1, status: "M", staged: false }], base: null }];
    if (url.includes("/api/git/file-diff")) return [200, { diff: "diff --git a/src/app.py b/src/app.py\n" }];
    return [404, { detail: "Not Found" }];
  });
  const api = new GatewayRest("http://gw", "tok", "work", gateway.fetch);
  expect(await api.repositoryOf("/opt/data/project/src")).toBe("/opt/data/project");
  expect(await api.repositoryOf("/opt/data/plain")).toBeNull();
  expect(await api.changes("/opt/data/project")).toEqual([{ path: "src/app.py", kind: "modified", added: 2, removed: 1 }]);
  expect(await api.fileDiff("/opt/data/project", "/opt/data/project/src/app.py")).toBe("diff --git a/src/app.py b/src/app.py\n");
  expect(gateway.sent.slice(2).map((r) => r.url)).toEqual([
    "http://gw/api/git/review/list?path=%2Fopt%2Fdata%2Fproject&scope=uncommitted&profile=work",
    "http://gw/api/git/file-diff?path=%2Fopt%2Fdata%2Fproject&file=%2Fopt%2Fdata%2Fproject%2Fsrc%2Fapp.py&profile=work",
  ]);
});

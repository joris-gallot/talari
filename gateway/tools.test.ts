import { expect, test } from "nsh/test";
import {
  agentToolsOf,
  matchingMcpServers,
  matchingSkills,
  matchingToolsets,
  mcpReach,
  setupNeed,
  skillsOff,
  skillStanding,
  skillVersion,
  switchedOn,
  toolModelsOf,
  toolsCommand,
  toolsetLabel,
  toolsetSetupOf,
} from "./tools";

test("an agent's tools keep their named entries, and one without a state reads as off", () => {
  const tools = agentToolsOf({
    name: "work",
    toolsets: [{ name: "web", label: "🔍 Web Search", enabled: true }, { name: "" } as never, { name: "memory" } as never],
    toolsets_pinned: true,
    mcp_servers: [{ name: "github", enabled: false, transport: "stdio" }, null as never],
  });
  expect(tools.toolsets.map((t) => [t.name, t.enabled])).toEqual([["web", true], ["memory", false]]);
  expect(tools.pinned).toBe(true);
  expect(tools.mcp.map((m) => m.name)).toEqual(["github"]);
  expect(tools.skills).toEqual([]);
  expect(agentToolsOf({ name: "x" })).toEqual({ toolsets: [], pinned: false, mcp: [], skills: [] });
});

test("a toolset's label drops Hermes' emoji, and falls back to its id", () => {
  expect(toolsetLabel({ name: "web", label: "🔍 Web Search & Scraping", enabled: true })).toBe("Web Search & Scraping");
  expect(toolsetLabel({ name: "vision", label: "👁️  Vision / Image Analysis", enabled: true })).toBe("Vision / Image Analysis");
  expect(toolsetLabel({ name: "todo", label: "Task Planning", enabled: true })).toBe("Task Planning");
  expect(toolsetLabel({ name: "a2a", label: "2FA codes", enabled: true })).toBe("2FA codes");
  expect(toolsetLabel({ name: "custom", enabled: true })).toBe("custom");
  expect(toolsetLabel({ name: "odd", label: "🧩", enabled: true })).toBe("odd");
});

test("an MCP server reads Local for a command, else its transport", () => {
  expect(mcpReach({ name: "a", enabled: true, transport: "stdio" })).toBe("Local");
  expect(mcpReach({ name: "b", enabled: true, transport: "http" })).toBe("HTTP");
  expect(mcpReach({ name: "c", enabled: true, transport: "sse" })).toBe("SSE");
  expect(mcpReach({ name: "d", enabled: true })).toBe("Local");
});

test("switching one entry gives the names on, in order", () => {
  const entries = [{ name: "web", enabled: true }, { name: "file", enabled: false }, { name: "memory", enabled: true }];
  expect(switchedOn(entries, "file", true)).toEqual(["web", "file", "memory"]);
  expect(switchedOn(entries, "web", false)).toEqual(["memory"]);
});

test("a skills search keeps the names holding the text, in order, case ignored", () => {
  const skills = [{ name: "github-pr", enabled: true }, { name: "Arxiv", enabled: false }, { name: "calendar", enabled: true }];
  expect(matchingSkills(skills, "").map((s) => s.name)).toEqual(["Arxiv", "calendar", "github-pr"]);
  expect(matchingSkills(skills, " AR ").map((s) => s.name)).toEqual(["Arxiv", "calendar"]);
  expect(matchingSkills(skills, "zzz")).toEqual([]);
});

test("switching a skill lists the ones off, never the essential one", () => {
  const skills = [{ name: "hermes-agent", enabled: true }, { name: "arxiv", enabled: false }, { name: "calendar", enabled: true }];
  expect(skillsOff(skills, "calendar", false)).toEqual(["arxiv", "calendar"]);
  expect(skillsOff(skills, "arxiv", true)).toEqual([]);
  expect(skillsOff(skills, "hermes-agent", false)).toEqual(["arxiv"]);
});

test("a tools search finds a toolset by its label, id or tools, and a server by its name", () => {
  const toolsets = [
    { name: "web", label: "🔍 Web Search & Scraping", description: "web_search, web_extract", enabled: true },
    { name: "browser", label: "🌐 Browser Automation", description: "browser_click, browser_type", enabled: false },
    { name: "todo", label: "📋 Task Planning", enabled: true },
  ];
  const names = (query: string) => matchingToolsets(toolsets, query).map((t) => t.name);
  expect(names("")).toEqual(["web", "browser", "todo"]);
  expect(names(" SCRAP ")).toEqual(["web"]);
  expect(names("extract")).toEqual(["web"]);
  expect(names("todo")).toEqual(["todo"]);
  expect(names("🔍")).toEqual([]);
  const servers = [{ name: "github", enabled: true }, { name: "linear", enabled: false }];
  expect(matchingMcpServers(servers, "LIN").map((m) => m.name)).toEqual(["linear"]);
  expect(matchingMcpServers(servers, "  ").map((m) => m.name)).toEqual(["github", "linear"]);
});

const skill = (version?: string) => `---\nname: talari-skins\ndescription: "Theme the Talari app."\n${version ? `version: ${version}\n` : ""}---\n\n# Talari skins\n`;

test("a skill's version is read from its front matter only", () => {
  expect(skillVersion(skill("1.2.0"))).toEqual([1, 2, 0]);
  expect(skillVersion(skill('"2.0"'))).toEqual([2, 0]);
  expect(skillVersion(skill())).toBeNull();
  expect(skillVersion("# No front matter\nversion: 3.0.0\n")).toBeNull();
});

test("an agent's copy of a skill is missing, older or as new as the app's", () => {
  expect(skillStanding(null, skill("1.0.0"))).toBe("missing");
  expect(skillStanding(skill("1.0.0"), skill("1.1.0"))).toBe("outdated");
  expect(skillStanding(skill("1.0"), skill("1.0.1"))).toBe("outdated");
  expect(skillStanding(skill("1.1.0"), skill("1.1.0"))).toBe("current");
  // The agent may have improved its copy since: a newer one is left alone.
  expect(skillStanding(skill("1.2.0"), skill("1.1.0"))).toBe("current");
  expect(skillStanding(skill(), skill("1.0.0"))).toBe("outdated");
  expect(skillStanding(skill("1.0.0"), skill())).toBe("current");
});

test("a toolset's providers keep their named rows, and the one in use is the gateway's pick", () => {
  const setup = toolsetSetupOf({
    has_category: true,
    active_provider: "FAL.ai",
    providers: [
      { name: "FAL.ai", badge: "paid", tag: "flux", env_vars: [{ key: "FAL_KEY", prompt: "FAL API key", url: "https://fal.ai/keys", is_set: false }, { key: "" }], status: "needs_keys", post_setup: null },
      { name: "Local", badge: "", tag: "on the machine", env_vars: [], status: "warming_up", post_setup: "local_diffusion", is_active: true },
      { name: "" },
      null,
    ],
  });
  expect(setup?.active).toBe("FAL.ai");
  expect(setup?.providers.map((p) => [p.name, p.price, p.status, p.active, p.setup])).toEqual([
    ["FAL.ai", "paid", "needs_keys", true, null],
    ["Local", null, "ready", false, "local_diffusion"],
  ]);
  expect(setup?.providers[0].keys).toEqual([{ key: "FAL_KEY", prompt: "FAL API key", url: "https://fal.ai/keys", set: false }]);
  expect(toolsetSetupOf({ has_category: false, providers: [] })).toBe(null);
  expect(toolsetSetupOf({ has_category: true, providers: [{ name: "A", is_active: true, env_vars: [{ key: "K", url: "javascript:x" }] }] })).toMatchObject({
    active: "A",
    providers: [{ keys: [{ key: "K", prompt: "K", url: null, set: false }] }],
  });
});

test("a toolset that is on lacks a provider only where Hermes has none of its own, else what its pick lacks", () => {
  const of = (active: string | null, status = "ready") => toolsetSetupOf({ has_category: true, active_provider: active, providers: [{ name: "A", status }] })!;
  expect(setupNeed("image_gen", of(null))).toBe("provider");
  expect(setupNeed("web", of(null))).toBe(null);
  expect(setupNeed("web", of("A", "needs_keys"))).toBe("keys");
  expect(setupNeed("image_gen", of("A", "needs_auth"))).toBe("sign-in");
  expect(setupNeed("tts", of("A", "needs_setup"))).toBe("setup");
  expect(setupNeed("image_gen", of("A"))).toBe(null);
});

test("a provider's models read with their speed and price, and the one in use falls back on the default", () => {
  const models = toolModelsOf({
    has_models: true,
    models: [{ id: "a", display: "Model A", speed: "~8s", price: "$0.03" }, { id: "b" }, { display: "no id" }],
    current: "gone",
    default: "b",
  });
  expect(models).toEqual({ models: [{ id: "a", title: "Model A (~8s, $0.03)" }, { id: "b", title: "b" }], current: "b" });
  expect(toolModelsOf({ has_models: true, models: [{ id: "a" }], current: null, default: "c" })?.current).toBe(null);
  expect(toolModelsOf({ has_models: false, models: [] })).toBe(null);
});

test("Hermes' tools picker runs for the agent it configures", () => {
  expect(toolsCommand("default")).toBe("hermes tools");
  expect(toolsCommand("sandbox")).toBe("hermes -p sandbox tools");
});

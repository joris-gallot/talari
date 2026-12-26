import { expect, test } from "nsh/test";
import { agentToolsOf, matchingMcpServers, matchingSkills, matchingToolsets, mcpReach, skillsOff, switchedOn, toolsetLabel } from "./tools";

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

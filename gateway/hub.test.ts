import { expect, test } from "nsh/test";
import {
  actionOutcome,
  actionStatusOf,
  byCategory,
  categoryTitle,
  hubOrigin,
  hubPreviewOf,
  hubScanOf,
  hubSearchOf,
  hubShelfOf,
  matchingHubSkills,
} from "./hub";

const docker = { name: "docker", description: "Run containers.", source: "official", identifier: "official/devops/docker", trust_level: "builtin", tags: ["containers"], category: "devops" };
const pdf = { name: "pdf-tools", description: "Read PDFs.", source: "github", identifier: "github:acme/skills/pdf-tools", trust_level: "community", tags: [] };

test("the hub's shelf keeps named skills, its installed map the names to remove them by", () => {
  const shelf = hubShelfOf(
    { featured: [pdf, { name: "no-id" }], installed: { "official/devops/docker": { name: "docker", trust_level: "builtin" }, "bad": {} } },
    { skills: [docker, "junk"] },
  );
  expect(shelf.featured.map((s) => s.name)).toEqual(["pdf-tools"]);
  expect(shelf.official.map((s) => [s.name, s.category, s.trust])).toEqual([["docker", "devops", "builtin"]]);
  expect(shelf.installed).toEqual({ "official/devops/docker": "docker" });
  expect(hubShelfOf(null, undefined)).toEqual({ featured: [], official: [], installed: {} });
});

test("a search leaves the official skills out and names the sources that ran out of time", () => {
  const search = hubSearchOf({ results: [docker, pdf], timed_out: ["lobehub", "someplace"], installed: {} });
  expect(search.results.map((s) => s.name)).toEqual(["pdf-tools"]);
  expect(search.timedOut).toEqual(["LobeHub", "someplace"]);
});

test("an official skill is found by its name, description, category or tags", () => {
  const official = hubShelfOf({}, { skills: [docker, { ...docker, name: "maps", identifier: "official/x/maps", description: "Directions.", tags: [], category: "productivity" }] }).official;
  expect(matchingHubSkills(official, "CONTAIN").map((s) => s.name)).toEqual(["docker"]);
  expect(matchingHubSkills(official, "product").map((s) => s.name)).toEqual(["maps"]);
  expect(matchingHubSkills(official, "  ").length).toBe(2);
  expect(byCategory(official).map((g) => [g.category, g.skills.length])).toEqual([["devops", 1], ["productivity", 1]]);
});

test("a row names the trust and source of a skill not from the official catalog", () => {
  const [official, found] = hubShelfOf({ featured: [docker, pdf] }, {}).featured;
  expect(hubOrigin(official)).toBeNull();
  expect(hubOrigin(found)).toBe("Community, GitHub");
  expect(categoryTitle("software-development")).toBe("Software Development");
  expect(categoryTitle("mlops")).toBe("MLOps");
  expect(categoryTitle("autonomous-ai-agents")).toBe("Autonomous AI Agents");
});

test("a preview's SKILL.md loses its front matter", () => {
  const preview = hubPreviewOf({ ...docker, skill_md: "---\nname: docker\n---\n\n# Docker\n\nRun it." });
  expect(preview?.markdown).toBe("# Docker\n\nRun it.");
  expect(hubPreviewOf({ skill_md: "x" })).toBeNull();
});

test("a scan gives its verdict, Hermes' policy and where each finding is", () => {
  const scan = hubScanOf({
    verdict: "dangerous",
    policy: "block",
    policy_reason: "Blocked (community source + dangerous verdict, 2 findings).",
    findings: [
      { severity: "high", category: "exfiltration", file: "scripts/run.sh", line: 12, description: "Sends env to a URL" },
      { severity: "medium", category: "x", file: "", line: 0, description: "Odd" },
    ],
  });
  expect(scan?.policy).toBe("block");
  expect(scan?.findings.map((f) => f.at)).toEqual(["scripts/run.sh:12", null]);
  expect(hubScanOf({ verdict: "?" })).toBeNull();
});

test("an action's outcome comes from its last run's log", () => {
  const log = (lines: string[], exit: number | null) => actionStatusOf({ running: exit === null, exit_code: exit, lines });
  expect(log([], null).running).toBe(true);
  expect(actionOutcome(log(["=== a started 1 ===", "Installed: devops/docker"], 0))).toEqual({ ok: true });
  const blocked = log(
    ["=== a started 1 ===", "Error: old failure", "", "=== a started 2 ===", "Not installed: the security scan found 2 high-risk", "pattern(s) in 'x'.", "", "done"],
    1,
  );
  expect(actionOutcome(blocked)).toEqual({ ok: false, message: "Hermes' security scan blocked it.", blocked: true });
  const refused = log(["=== b started 1 ===", "Error: 'docker' is not a hub-installed skill (may be a builtin)", ""], 1);
  expect(actionOutcome(refused)).toEqual({ ok: false, message: "'docker' is not a hub-installed skill (may be a builtin)", blocked: false });
  expect(actionOutcome(log(["=== c started 1 ===", "Traceback: boom"], 2))).toEqual({ ok: false, message: "Traceback: boom", blocked: false });
  expect(actionOutcome(log([], 1))).toEqual({ ok: false, message: "Hermes did not say why.", blocked: false });
});

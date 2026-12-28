// Hermes' skills hub as Agent Settings shows it (`hermes_cli/web_routers/skills.py`, `/api/skills/hub/*`): its skills,
// a search's answer, a skill's details and scan, and what a background install or removal ended with. Pure functions.

/** How far Hermes trusts a skill's source: its own catalog (`builtin`), vetted repositories, or anyone's. */
export type HubTrust = "builtin" | "trusted" | "community";

/** A skill the hub offers. */
export interface HubSkill {
  /** What installs it (`official/devops/docker`, `github:owner/repo/skill`...). */
  identifier: string;
  name: string;
  description: string;
  /** The source's id (`official`, `github`, `lobehub`...). */
  source: string;
  trust: HubTrust;
  tags: string[];
  /** The official catalog's category (`software-development`), `null` elsewhere. */
  category: string | null;
}

/** The agent's skills taken from the hub, by identifier: the name Hermes installed it under, which removes it. */
export type HubInstalled = Readonly<Record<string, string>>;

/** What the hub offers before any search: the Hermes Index's picks, the official catalog, and what the agent took. */
export interface HubShelf {
  featured: HubSkill[];
  official: HubSkill[];
  installed: HubInstalled;
}

export interface HubSearch {
  results: HubSkill[];
  /** The sources that did not answer in time, as named to the user. */
  timedOut: string[];
  installed: HubInstalled;
}

export interface HubPreview {
  skill: HubSkill;
  /** The SKILL.md without its front matter. */
  markdown: string;
}

export type HubVerdict = "safe" | "caution" | "dangerous";

export interface HubFinding {
  severity: string;
  /** Its file and line ("scripts/run.sh:12"), `null` when the scan does not say. */
  at: string | null;
  description: string;
}

/** What Hermes' scan makes of a skill, without installing it. */
export interface HubScan {
  verdict: HubVerdict;
  /** Hermes installs it, asks first, or refuses it. */
  policy: "allow" | "ask" | "block";
  reason: string;
  findings: HubFinding[];
}

/** A background action's state (`/api/actions/{name}/status`): running, or its exit code and its log. */
export interface ActionStatus {
  running: boolean;
  exitCode: number | null;
  lines: string[];
}

/** What an install or a removal ended with: done, or why not, `blocked` when Hermes' scan refused the skill. */
export type ActionOutcome = { ok: true } | { ok: false; message: string; blocked: boolean };

const trusts: Record<HubTrust, string> = { builtin: "Official", trusted: "Trusted", community: "Community" };

// Hermes' labels of its sources (`_SKILL_HUB_SOURCE_LABELS`).
const sourceLabels: Record<string, string> = {
  "official": "Official catalog",
  "hermes-index": "Hermes Index",
  "well-known": "Well-Known",
  "url": "Direct URL",
  "github": "GitHub",
  "lobehub": "LobeHub",
  "browse-sh": "browse.sh",
};

/** A source as named to the user: Hermes' label, else its id. */
export const sourceLabel = (source: string): string => sourceLabels[source] ?? source;

/** A skill's trust and source, as a row's muted line ("Community, GitHub"); `null` for the official catalog's. */
export function hubOrigin(skill: HubSkill): string | null {
  if (skill.source === "official") return null;
  return [trusts[skill.trust], sourceLabel(skill.source)].join(", ");
}

// Words a plain capital would misspell.
const categoryWords: Record<string, string> = { ai: "AI", mcp: "MCP", mlops: "MLOps", devops: "DevOps" };

/** An official category as a card's title: "software-development" reads "Software Development". */
export function categoryTitle(category: string): string {
  return category
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => categoryWords[word] ?? word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

function trustOf(value: unknown): HubTrust {
  return value === "builtin" || value === "trusted" ? value : "community";
}

/** One skill of the hub's answers; `null` without an identifier or a name. */
export function hubSkillOf(raw: unknown): HubSkill | null {
  const entry = record(raw);
  const identifier = text(entry.identifier);
  const name = text(entry.name);
  if (!identifier || !name) return null;
  const tags = Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [];
  return {
    identifier,
    name,
    description: text(entry.description),
    source: text(entry.source) || "community",
    trust: trustOf(entry.trust_level),
    tags,
    category: text(entry.category) || null,
  };
}

const skillsOf = (raw: unknown): HubSkill[] => (Array.isArray(raw) ? raw.map(hubSkillOf).filter((skill): skill is HubSkill => skill !== null) : []);

/** The `installed` map of the hub's answers: identifier to the name it was installed under. */
export function hubInstalledOf(raw: unknown): HubInstalled {
  const installed: Record<string, string> = {};
  for (const [identifier, entry] of Object.entries(record(raw))) {
    const name = text(record(entry).name);
    if (identifier && name) installed[identifier] = name;
  }
  return installed;
}

/** The hub before a search, from `GET sources` and `GET official`. */
export function hubShelfOf(sources: unknown, official: unknown): HubShelf {
  return {
    featured: skillsOf(record(sources).featured),
    official: skillsOf(record(official).skills),
    installed: hubInstalledOf(record(sources).installed),
  };
}

/** A search's answer (`GET search`): its skills without the official ones, shown apart. */
export function hubSearchOf(raw: unknown): HubSearch {
  const answer = record(raw);
  const timedOut = Array.isArray(answer.timed_out) ? answer.timed_out.filter((s): s is string => typeof s === "string").map(sourceLabel) : [];
  return {
    results: skillsOf(answer.results).filter((skill) => skill.source !== "official"),
    timedOut,
    installed: hubInstalledOf(answer.installed),
  };
}

/** The official skills whose name, description, category or tags hold `query` (case ignored), in the catalog's order. */
export function matchingHubSkills(skills: readonly HubSkill[], query: string): HubSkill[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...skills];
  return skills.filter((skill) =>
    [skill.name, skill.description, skill.category ?? "", ...skill.tags].some((field) => field.toLowerCase().includes(needle)),
  );
}

/** The official catalog's skills by category, the categories in the catalog's order. */
export function byCategory(skills: readonly HubSkill[]): { category: string; skills: HubSkill[] }[] {
  const groups = new Map<string, HubSkill[]>();
  for (const skill of skills) {
    const category = skill.category ?? "general";
    groups.set(category, [...(groups.get(category) ?? []), skill]);
  }
  return [...groups].map(([category, members]) => ({ category, skills: members }));
}

/** A skill's details (`GET preview`); `null` when the answer names no skill. */
export function hubPreviewOf(raw: unknown): HubPreview | null {
  const skill = hubSkillOf(raw);
  if (!skill) return null;
  const markdown = text(record(raw).skill_md).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
  return { skill, markdown };
}

/** Hermes' scan of a skill (`GET scan`); `null` when the answer has no verdict. */
export function hubScanOf(raw: unknown): HubScan | null {
  const answer = record(raw);
  const verdict = answer.verdict;
  if (verdict !== "safe" && verdict !== "caution" && verdict !== "dangerous") return null;
  const policy = answer.policy === "allow" || answer.policy === "ask" ? answer.policy : "block";
  const findings = (Array.isArray(answer.findings) ? answer.findings : []).map((raw): HubFinding => {
    const finding = record(raw);
    const file = text(finding.file);
    const line = typeof finding.line === "number" && finding.line > 0 ? `:${finding.line}` : "";
    return { severity: text(finding.severity) || "low", at: file ? `${file}${line}` : null, description: text(finding.description) };
  });
  return { verdict, policy, reason: text(answer.policy_reason), findings };
}

/** A background action's status; one that names no state reads as still running. */
export function actionStatusOf(raw: unknown): ActionStatus {
  const answer = record(raw);
  const exitCode = typeof answer.exit_code === "number" ? answer.exit_code : null;
  return {
    running: answer.running === true || (answer.running !== false && exitCode === null),
    exitCode,
    lines: Array.isArray(answer.lines) ? answer.lines.filter((line): line is string => typeof line === "string") : [],
  };
}

// Each run appends to the action's log under a header of its own: `=== <name> started <stamp> ===`.
const runHeader = /^=== .* started .* ===$/;
const labelled = /^(?:Not installed|Installation blocked|Error):\s*/;

/** What an action that ended says of itself: done on exit 0, else the reason its last run's log gives. */
export function actionOutcome(status: ActionStatus): ActionOutcome {
  if (status.exitCode === 0) return { ok: true };
  const start = status.lines.findLastIndex((line) => runHeader.test(line.trim()));
  const run = status.lines.slice(start + 1).map((line) => line.trim());
  const at = run.findLastIndex((line) => labelled.test(line));
  // Hermes' console wraps a long reason: it runs on to the next blank line.
  const end = at < 0 ? -1 : run.findIndex((line, i) => i > at && line === "");
  const reason = at < 0 ? "" : run.slice(at, end < 0 ? undefined : end).join(" ").replace(labelled, "").trim();
  if (/security scan/i.test(reason)) return { ok: false, message: "Hermes' security scan blocked it.", blocked: true };
  const last = run.filter(Boolean).at(-1) ?? "";
  const message = reason || last || "Hermes did not say why.";
  return { ok: false, message: message.length > 240 ? `${message.slice(0, 239)}…` : message, blocked: false };
}

// What the web demo's gateway holds and plays (demo/gateway.ts): its agents, their conversations and scheduled runs,
// the models, and the turns it streams. Data only: edit it to change the demo.
import { horizon } from "./horizon";

const hour = 3600;
const day = 86_400;

/** One of the demo's agents: a Hermes profile, its picture's two colors, and what Agent Settings reads of it. */
export interface DemoAgent {
  name: string;
  title: string;
  description: string;
  model: string;
  provider: string;
  /** Its picture's gradient, from its top left to its bottom right. */
  gradient: readonly [start: readonly [number, number, number], end: readonly [number, number, number]];
  /** A color picked in the Hermes app, else Talari's own for the agent. */
  color?: string;
  soul: string;
  skills: readonly string[];
  /** Its Hermes skin, as the handshake gives it. */
  skin: { name: string; colors: Record<string, string>; light_colors?: Record<string, string> };
}

export const agents: readonly DemoAgent[] = [
  {
    name: "default",
    title: "Atlas",
    description: "Servers, scripts and the day's plan",
    model: "claude-sonnet-5-5",
    provider: "anthropic",
    gradient: [[79, 124, 255], [155, 92, 255]],
    soul: "# Atlas\n\nYou are Atlas, a calm assistant on a home server. Answer plainly, in the user's language.\n\n- Ask before anything that deletes or sends.\n- Prefer short answers; expand when asked.\n",
    skills: ["hermes-agent", "calendar", "github-pr-workflow", "plan", "systematic-debugging", "weather"],
    skin: {
      name: "harbor",
      colors: { status_bar_bg: "#14202B", banner_text: "#D7E3EC", ui_accent: "#6FB3D9", banner_dim: "#7C8C99", ui_ok: "#6CC59A", ui_warn: "#E8B55B", ui_error: "#EF7D72" },
    },
  },
  {
    name: "work",
    title: "Juniper",
    description: "Mail and documents",
    model: "gpt-5.5",
    provider: "openai",
    gradient: [[43, 182, 115], [31, 162, 196]],
    soul: "You help with mail and documents. Keep a professional tone.\n",
    skills: ["hermes-agent", "google-workspace", "pdf-tools", "plan"],
    skin: {
      name: "linen",
      colors: { status_bar_bg: "#F4EFE6", banner_text: "#2E241B", ui_accent: "#9A4F1E", banner_dim: "#7D6A55", ui_ok: "#2E7D32", ui_warn: "#B45309", ui_error: "#C62828" },
    },
  },
  {
    name: "research",
    title: "Scout",
    description: "Reads papers and compares tools",
    model: "gemini-3.5-pro",
    provider: "gemini",
    gradient: [[255, 154, 60], [255, 79, 139]],
    color: "hsl(150 68% 58%)",
    soul: "",
    skills: ["hermes-agent", "arxiv"],
    skin: {
      name: "ember",
      colors: { status_bar_bg: "#1E1412", banner_text: "#F3E3D6", ui_accent: "#F08A4B", banner_dim: "#A08374" },
      light_colors: { status_bar_bg: "#FBF4EE", banner_text: "#3A2418", ui_accent: "#C2541A", banner_dim: "#8A6A58" },
    },
  },
];

/** A stored conversation: `ago` seconds since it was last active. */
export interface DemoConversation {
  id: string;
  profile: string;
  title: string;
  ago: number;
  archived?: boolean;
}

export const conversations: readonly DemoConversation[] = [
  { id: "s1", profile: "default", title: "Release checklist for the web app", ago: 600 },
  { id: "s2", profile: "default", title: "Why is the backup timer failing?", ago: 3 * hour },
  { id: "s3", profile: "default", title: "Summarize the open issues", ago: day + hour },
  { id: "s4", profile: "default", title: "Draft a Renovate config", ago: 4 * day },
  { id: "s5", profile: "default", title: "Postgres vacuum settings", ago: 9 * day },
  { id: "s6", profile: "default", title: "Nginx config review", ago: 70 * day, archived: true },
  { id: "w1", profile: "work", title: "Quarterly report outline", ago: 1800 },
  { id: "w2", profile: "work", title: "Reply to the vendor about the renewal", ago: day + 600 },
  { id: "w3", profile: "work", title: "Onboarding checklist for Sam", ago: 3 * day },
  { id: "r1", profile: "research", title: "Papers on retrieval for long contexts", ago: 2 * hour },
  { id: "r2", profile: "research", title: "Compare vector databases", ago: 6 * day },
];

/** The conversation the demo opens on, unless the page names another (`host.params.conversation`). */
export const openingConversation = "s2";

// Stored rows as recent gateways send them in session.resume: `content`, a call's arguments as JSON text.
type Row = Record<string, unknown>;

const call = (id: string, name: string, args: Record<string, unknown>) => ({ id, call_id: id, type: "function", function: { name, arguments: JSON.stringify(args) } });

/** A path on the agent's machine the demo answers with a picture (`/api/fs/read-data-url`). */
export const storedChart = "/home/hermes/.hermes/images/upload_k3f9.png";

/** Each conversation's rows, `at` being its last activity in Unix seconds; those not here read as one short exchange. */
export const histories: Record<string, (at: number, title: string) => Row[]> = {
  s2: (at) => [
    { role: "user", content: "Why is the backup timer failing on the server?", row_id: 1, timestamp: at - 380 },
    {
      role: "assistant",
      content: null,
      row_id: 2,
      finish_reason: "tool_calls",
      timestamp: at - 375,
      reasoning: "Check the unit first, then its log.",
      tool_calls: [call("toolu_1", "terminal", { command: "systemctl status backup.timer" })],
    },
    { role: "tool", content: "<untrusted_tool_result>active (waiting)</untrusted_tool_result>", tool_call_id: "toolu_1", tool_name: "terminal", row_id: 3, timestamp: at - 340 },
    { role: "assistant", content: "", row_id: 4, finish_reason: "tool_calls", timestamp: at - 320, tool_calls: [call("toolu_2", "read_file", { path: "/var/log/backup.log" })] },
    { role: "tool", content: "<untrusted_tool_result>exit status 1</untrusted_tool_result>", tool_call_id: "toolu_2", tool_name: "read_file", row_id: 5, timestamp: at - 280 },
    {
      role: "assistant",
      row_id: 6,
      finish_reason: "stop",
      timestamp: at - 215,
      reasoning: "The unit ran but exited 1. The log shows the S3 credentials expired yesterday.",
      content:
        "The timer fires, but the job **exits with status 1**: the storage credentials expired yesterday.\n\n" +
        "1. Rotate the key in the bucket's console.\n2. Update `/etc/backup/env`.\n3. Run it once by hand:\n\n" +
        "```sh\nsudo systemctl start backup.service\njournalctl -u backup.service -n 20\n```\n\n" +
        "Want me to plan the fix and run it?",
    },
  ],
  s3: (at) => [
    { role: "user", content: `Summarize the open issues in this export, and the chart.\n\n@image:${storedChart}`, row_id: 1, timestamp: at - 100 },
    {
      role: "assistant",
      content: "**12 open issues**, 4 of them labelled `bug`. The chart shows them piling up since the last release.",
      row_id: 2,
      finish_reason: "stop",
      timestamp: at,
    },
  ],
  s4: (at) => [
    { role: "user", content: "Draft a Renovate config for the monorepo.", row_id: 1, timestamp: at - 75 },
    {
      role: "assistant",
      content: 'Here it is:\n\n```json\n{ "extends": ["config:recommended"], "schedule": ["before 9am on monday"] }\n```',
      row_id: 2,
      finish_reason: "stop",
      timestamp: at,
    },
  ],
};

/** A conversation's rows when `histories` has none of its own. */
export const shortExchange = (at: number, title: string): Row[] => [
  { role: "user", content: `${title}.`, row_id: 1, timestamp: at - 60 },
  { role: "assistant", content: "Here is a first pass. Tell me what to change.", row_id: 2, finish_reason: "stop", timestamp: at },
];

/** Every session of the demo runs in this folder, on this branch. */
export const workdir = { cwd: "/home/hermes/backup-scripts", branch: "fix/timer" };

/** The runs of scheduled tasks in the sidebar's Inbox, by agent: `ago` seconds since each was delivered. */
export const inbox: Record<string, readonly { id: string; job: string; name: string; ago: number; prompt: string; answer: string; unread: boolean }[]> = {
  default: [
    {
      id: "c1",
      job: "brief",
      name: "Morning brief",
      ago: 2 * hour,
      unread: true,
      prompt: "Write my morning brief: calendar, open pull requests, anything that failed overnight.",
      answer: "Three things today: the 0.9 release goes out at noon, the vendor call moved to 15:00, and the backup timer failed twice overnight.",
    },
    {
      id: "c2",
      job: "disks",
      name: "Disk usage report",
      ago: day + 1800,
      unread: false,
      prompt: "Check the disk usage of every host and flag anything over 80%.",
      answer: "Every host is under 70%. host2's /var grew 6 GB this week, mostly journald.",
    },
  ],
  work: [
    {
      id: "c20",
      job: "digest",
      name: "Inbox digest",
      ago: 5 * hour,
      unread: true,
      prompt: "Summarize the mail that came in since yesterday and what needs a reply.",
      answer: "Two replies need you: the renewal quote from the vendor, and Sam's question about laptops.",
    },
  ],
};

/** Each agent's scheduled tasks: their schedule as Hermes shows it, and when they run next, in seconds from now. */
export const schedules: Record<string, readonly { id: string; name: string; prompt: string; display: string; next: number | null; paused?: boolean }[]> = {
  default: [
    { id: "brief", name: "Morning brief", prompt: inbox.default[0].prompt, display: "every day at 7am", next: 9 * hour },
    { id: "disks", name: "Disk usage report", prompt: inbox.default[1].prompt, display: "0 9 * * 1", next: 3 * day },
    { id: "certs", name: "Renew the TLS certificates", prompt: "Renew the certificates that expire within 30 days.", display: "every 1d", next: null, paused: true },
  ],
  work: [{ id: "digest", name: "Inbox digest", prompt: inbox.work[0].prompt, display: "weekdays at 8am", next: 11 * hour }],
  research: [],
};

/** Each agent's memory: notes it keeps (MEMORY.md) and what it knows of the user (USER.md). */
export const memories: Record<string, { memory: readonly string[]; user: readonly string[] }> = {
  default: {
    memory: [
      "The home server is `atlas` (Debian 13), reached over Tailscale; backups go to a storage box every night at 3am.",
      "Deploys go through Dokploy on the `ops` host. Never restart Postgres during office hours.",
    ],
    user: ["Sam, a developer in Lyon. Prefers short answers, code and commits in English."],
  },
  work: { memory: ["The team's standup is at 9:30 on weekdays; the digest should land before it."], user: [] },
  research: { memory: [], user: [] },
};

/** Each agent's daily use for Agent Settings' Usage: its models (with $ per 1k tokens) and a base of tokens a day. */
export const usageShape: Record<string, { models: readonly [string, number][]; tokens: number }> = {
  default: { models: [["anthropic/claude-sonnet-5-5", 0.009], ["anthropic/claude-haiku-5-5", 0.002]], tokens: 180_000 },
  work: { models: [["openai/gpt-5.5", 0.006]], tokens: 60_000 },
  research: { models: [["gemini-3.5-pro", 0]], tokens: 240_000 },
};

export const toolCalls: readonly [string, number][] = [
  ["terminal", 412],
  ["read_file", 268],
  ["patch", 141],
  ["web_search", 96],
  ["delegate_task", 31],
  ["todo", 14],
];

/** The toolsets `hermes tools` offers, and those on by default. */
export const toolsets: readonly { name: string; label: string; description: string; tools: number; on: boolean }[] = [
  { name: "web", label: "🔍 Web Search & Scraping", description: "web_search, web_extract", tools: 2, on: true },
  { name: "terminal", label: "💻 Terminal & Processes", description: "terminal, process", tools: 2, on: true },
  { name: "file", label: "📁 File Operations", description: "read, write, patch, search", tools: 4, on: true },
  { name: "image_gen", label: "🎨 Image Generation", description: "image_generate", tools: 1, on: true },
  { name: "todo", label: "📋 Task Planning", description: "todo_list", tools: 1, on: true },
  { name: "memory", label: "💾 Memory", description: "persistent memory across sessions", tools: 1, on: true },
  { name: "delegation", label: "👥 Task Delegation", description: "delegate_task", tools: 1, on: true },
];

const caps = (efforts: string[] | null, context: number) => ({ fast: false, reasoning: !!efforts, reasoning_efforts: efforts, context_window: context });

/** `/api/model/options`: the providers set up on the gateway and their models. */
export const modelProviders = [
  {
    slug: "anthropic",
    name: "Anthropic",
    authenticated: true,
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
    capabilities: {
      "claude-opus-5-5": { fast: false, reasoning: true, context_window: 1_000_000 },
      "claude-sonnet-5-5": { fast: false, reasoning: true, context_window: 1_000_000 },
      "claude-haiku-5-5": { fast: false, reasoning: true, context_window: 200_000 },
    },
  },
  {
    slug: "openai",
    name: "OpenAI",
    authenticated: true,
    models: ["gpt-5.5", "gpt-5.5-mini"],
    capabilities: { "gpt-5.5": caps(["low", "medium", "high", "xhigh"], 400_000), "gpt-5.5-mini": caps(["minimal", "low", "medium", "high"], 400_000) },
  },
  {
    slug: "gemini",
    name: "Google Gemini",
    authenticated: true,
    models: ["gemini-3.5-pro", "gemini-3.5-flash"],
    capabilities: { "gemini-3.5-pro": caps(["low", "medium", "high"], 1_000_000), "gemini-3.5-flash": caps(["minimal", "low", "medium", "high"], 1_000_000) },
  },
  { slug: "nous", name: "Nous Portal", authenticated: true, models: ["Hermes-5-405B"], capabilities: { "Hermes-5-405B": caps(["low", "medium", "high"], 256_000) } },
];

/** The slash commands the composer completes and runs, with what each says. */
export const slashCommands: readonly [name: string, meta: string][] = [
  ["usage", "Show token usage and cost for this session"],
  ["status", "Show the session's status"],
  ["model", "Switch the model"],
  ["title", "Set the session's title"],
  ["retry", "Retry the last message"],
  ["stop", "Stop the running turn"],
  ["undo", "Remove the last exchange"],
];

// A turn, as the gateway streams it: what the agent thinks, the tools it runs, its plan, what it says, pauses.

export type Task = { id: string; content: string; parent?: string };
export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled";

export type Step =
  | { kind: "think"; text: string }
  | { kind: "say"; text: string }
  | { kind: "tool"; name: string; args?: Record<string, unknown>; preview?: string; summary?: string; result?: unknown; seconds: number }
  | { kind: "plan"; statuses: Record<string, TaskStatus> }
  | { kind: "wait"; ms: number };

export interface Turn {
  /** The plan the `plan` steps update, whole each time. */
  tasks?: readonly Task[];
  steps: readonly Step[];
  /** The message Hermes expects next, offered in the empty composer once the turn ends. */
  suggestion?: string;
}

/** A conversation's title, from the message that started it. */
export const titleOf = (text: string) => {
  const line = text.trim().split("\n")[0].replace(/[.?!]+$/, "");
  return line.length > 48 ? `${line.slice(0, 47).trimEnd()}…` : line;
};

const skinReply = (text: string): Turn => {
  const block = JSON.stringify(horizon, null, 2);
  const night = /night|dark|moon|nuit/i.test(text);
  return {
    steps: [
      { kind: "think", text: "A Talari skin, then: a shader drawn through its dots, with the sky following the hour. " },
      { kind: "think", text: "Hills to the right of the text, a calm ground under the composer, and a palette for both appearances." },
      { kind: "wait", ms: 400 },
      {
        kind: "say",
        text: `Here is **Horizon**: hills under the sky of the hour, ${night ? "the moon over them by night" : "the sun crossing them by day and the moon by night"}, drawn in dots. The clouds drift faster while I work.\n\n`,
      },
      { kind: "say", text: "```talari-skin\n" + block + "\n```\n\n" },
      { kind: "say", text: "Apply it from the card, or Save it for later. Ask me to change its colors or its pace." },
    ],
    suggestion: "Make the hills warmer at dusk",
  };
};

const backupPlan: readonly Task[] = [
  { id: "1", content: "Read the timer's logs" },
  { id: "2", content: "Fix the unit file" },
  { id: "2a", content: "Set the right working directory", parent: "2" },
  { id: "2b", content: "Reload systemd", parent: "2" },
  { id: "3", content: "Run the backup once" },
];

const fixReply = (): Turn => ({
  tasks: backupPlan,
  steps: [
    { kind: "think", text: "Plan it first: logs, the unit, a reload, then one run to check." },
    { kind: "plan", statuses: { "1": "in_progress" } },
    {
      kind: "tool",
      name: "terminal",
      args: { command: "journalctl -u backup.service -n 3" },
      summary: "3 lines",
      result: {
        output:
          "Dec 28 02:30:01 vps systemd[1]: Starting backup.service...\nDec 28 02:30:01 vps backup[8812]: cd: /opt/backup/old: No such file or directory\nDec 28 02:30:01 vps systemd[1]: backup.service: Main process exited, code=exited, status=1/FAILURE",
        exit_code: 0,
      },
      seconds: 1.2,
    },
    { kind: "plan", statuses: { "1": "completed", "2": "in_progress", "2a": "in_progress" } },
    {
      kind: "tool",
      name: "patch",
      args: { path: "/etc/systemd/system/backup.service", old_string: "WorkingDirectory=/opt/backup/old", new_string: "WorkingDirectory=/opt/backup" },
      preview: "/etc/systemd/system/backup.service",
      summary: "1 change",
      result: { success: true, files_modified: ["/etc/systemd/system/backup.service"] },
      seconds: 1.4,
    },
    { kind: "plan", statuses: { "2a": "completed", "2b": "in_progress" } },
    { kind: "tool", name: "terminal", args: { command: "systemctl daemon-reload" }, summary: "ok", result: { output: "", exit_code: 0 }, seconds: 0.8 },
    { kind: "plan", statuses: { "2b": "completed", "2": "completed", "3": "in_progress" } },
    {
      kind: "tool",
      name: "terminal",
      args: { command: "systemctl start backup.service" },
      summary: "ok",
      result: { output: "Uploaded 3 archives (412 MB) to s3://backups-prod/2026-12-28/", exit_code: 0 },
      seconds: 1.6,
    },
    { kind: "plan", statuses: { "3": "completed" } },
    { kind: "say", text: "Fixed: the unit pointed at **/opt/backup/old**, which a cleanup removed. " },
    { kind: "say", text: "It now runs from `/opt/backup`, and a run by hand uploaded last night's three archives." },
  ],
  suggestion: "Watch the next run in the journal",
});

const greeting = (): Turn => ({
  steps: [
    { kind: "say", text: "Hello! I'm Atlas, running here as a demo in your browser. " },
    { kind: "say", text: "Ask me for a theme and I'll write a Talari skin you can apply, or ask me to fix the backup timer." },
  ],
  suggestion: "Make me a theme for the evening",
});

const anything = (text: string): Turn => ({
  steps: [
    { kind: "think", text: `They ask: "${titleOf(text)}". ` },
    { kind: "think", text: "This gateway is a demo: say what it can show." },
    { kind: "tool", name: "session_search", args: { query: titleOf(text) }, summary: "2 conversations", result: { count: 2 }, seconds: 0.6 },
    { kind: "say", text: "In this demo I'm a scripted agent running in your browser, so I can't reach a real machine. " },
    { kind: "say", text: "Talari connects to your own Hermes gateway, where I'd run this for real.\n\n" },
    { kind: "say", text: "Here you can ask me for a **theme**: I'll write a Talari skin, and its card lets you apply it." },
  ],
  suggestion: "Make me a theme for the evening",
});

/** The turns a message plays, by what it asks: the first that matches, else a short answer about the demo. */
export const scenes: readonly { when: RegExp; turn: (text: string) => Turn }[] = [
  { when: /\b(skins?|themes?|th[eè]mes?|looks?|colou?rs?|couleurs?|backgrounds?|wallpapers?|hills|sky|dusk|warmer)\b/i, turn: skinReply },
  { when: /\b(fix|plan|run|backups?|timer)\b|^\s*(yes|yeah|ok|sure|go ahead)\b/i, turn: fixReply },
  { when: /^\s*(hi|hello|hey|bonjour|salut)\b/i, turn: greeting },
];

export const fallbackScene = anything;

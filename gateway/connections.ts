// Hermes' manage_connections card (tools/connectors): an operation's targets, MCP servers to install, accounts to
// connect, plugins and skills, each approved or skipped by the user, with the credentials an install asks for. The
// tool's turn waits until every target is done, the user's Continue, or its deadline.
import { finite, integer, isRecord, record, records, strings, text } from "./decode";

export type ConnectionKind = "connector" | "mcp" | "plugin" | "skill";
export type ConnectionAction = "authorize" | "connect" | "disable" | "enable" | "install" | "reconnect" | "remove";
/** `not_connected`: left undone as the operation settled. */
export type ConnectionState = "pending" | "initiated" | "connected" | "skipped" | "failed" | "expired" | "not_connected";
export type ConnectionSettledBy = "all_resolved" | "continue" | "deadline" | "interrupt";

/** A credential an install asks for: a field on the card, its value sent with the approval only. */
export interface ConnectionField {
  name: string;
  required: boolean;
  secret: boolean;
  /** Sent when the field is left empty. */
  fallback: string;
  prompt: string;
}

export interface ConnectionTarget {
  name: string;
  /** What the card calls it: Hermes' display name, else its name. */
  title: string;
  kind: ConnectionKind;
  action: ConnectionAction;
  state: ConnectionState;
  description: string;
  /** Why it failed, or what the last step left to know. */
  detail: string;
  instructions: string;
  /** The sign-in page an account or an MCP server's OAuth waits on. */
  connectUrl: string;
  /** What an MCP server runs (its command line) or reaches (its address). */
  launch: string;
  fields: ConnectionField[];
  /** How many tools it brought, once connected. */
  tools: number | null;
}

export interface ConnectionOperation {
  opId: string;
  /** Each change counts up: an older snapshot never replaces a newer one. */
  seq: number;
  /** When it settles on its own, in Unix seconds. */
  deadlineAt: number;
  targets: ConnectionTarget[];
  settled: boolean;
  settledBy: ConnectionSettledBy | null;
}

const kinds: readonly ConnectionKind[] = ["connector", "mcp", "plugin", "skill"];
const actions: readonly ConnectionAction[] = ["authorize", "connect", "disable", "enable", "install", "reconnect", "remove"];
const states: readonly ConnectionState[] = ["pending", "initiated", "connected", "skipped", "failed", "expired", "not_connected"];
const settleReasons: readonly ConnectionSettledBy[] = ["all_resolved", "continue", "deadline", "interrupt"];

const oneOf = <T extends string>(values: readonly T[], raw: unknown): T | null => (values.includes(raw as T) ? (raw as T) : null);

function targetOf(raw: Record<string, unknown>): ConnectionTarget | null {
  const name = text(raw.name);
  const kind = oneOf(kinds, raw.kind);
  const action = oneOf(actions, raw.action);
  if (!name || !kind || !action) return null;
  const count = integer(raw.tool_count);
  return {
    name,
    title: text(raw.display).trim() || name,
    kind,
    action,
    state: oneOf(states, raw.state) ?? "pending",
    description: text(raw.description).trim(),
    detail: text(raw.detail).trim() || text(raw.discovery_error).trim(),
    instructions: text(raw.instructions).trim(),
    connectUrl: /^https?:\/\//.test(text(raw.connect_url)) ? text(raw.connect_url) : "",
    launch: text(record(raw.launch).target).trim(),
    fields: records(raw.required_env).flatMap((field): ConnectionField[] =>
      text(field.name)
        ? [{ name: text(field.name), required: field.required === true, secret: field.secret !== false, fallback: text(field.default), prompt: text(field.prompt).trim() }]
        : [],
    ),
    tools: count ?? (Array.isArray(raw.tools) ? strings(raw.tools).length : null),
  };
}

/** An operation as `connection.request`, `connection.update` and a resume's `pending_connection` carry it; `null` without its id. */
export function connectionOf(raw: unknown): ConnectionOperation | null {
  if (!isRecord(raw)) return null;
  const opId = text(raw.op_id);
  if (!opId) return null;
  return {
    opId,
    seq: integer(raw.seq) ?? 0,
    deadlineAt: finite(raw.deadline_at) ?? 0,
    targets: records(raw.targets).flatMap((target) => targetOf(target) ?? []),
    settled: raw.settled === true,
    settledBy: oneOf(settleReasons, raw.settled_by),
  };
}

/** Whether the user can still act on `target`: approve it, try it again, or skip it. */
export const awaitsUser = (target: ConnectionTarget) => target.state === "pending" || target.state === "failed" || target.state === "expired";

/** Whether an approval of `target` would go without a credential it needs (typed `values`, by field name). */
export const missingField = (target: ConnectionTarget, values: Readonly<Record<string, string>>) =>
  target.state === "pending" && target.fields.some((field) => field.required && !field.fallback && !values[field.name]?.trim());

/** One row's answer, as `connection.respond` takes it. */
export interface ConnectionAnswer {
  name: string;
  status: "approved" | "skipped";
  env?: Record<string, string>;
}

/** The answer approving `target` (a Try again once it failed), with the credentials typed, or skipping it. */
export function connectionAnswer(target: ConnectionTarget, approved: boolean, values: Readonly<Record<string, string>> = {}): ConnectionAnswer {
  if (!approved) return { name: target.name, status: "skipped" };
  const env: Record<string, string> = {};
  for (const field of target.fields) {
    const value = values[field.name]?.trim() || field.fallback;
    if (value) env[field.name] = value;
  }
  return Object.keys(env).length ? { name: target.name, status: "approved", env } : { name: target.name, status: "approved" };
}

// What a card asks to do, as its title and a row's button say it.
const asked: Record<ConnectionAction, { verb: string; button: string; done: string }> = {
  authorize: { verb: "sign in to", button: "Sign in", done: "Connected" },
  connect: { verb: "connect", button: "Connect", done: "Connected" },
  disable: { verb: "disable", button: "Disable", done: "Disabled" },
  enable: { verb: "enable", button: "Enable", done: "Enabled" },
  install: { verb: "install", button: "Install", done: "Installed" },
  reconnect: { verb: "reconnect", button: "Reconnect", done: "Connected" },
  remove: { verb: "remove", button: "Remove", done: "Removed" },
};

const kindNames: Record<ConnectionKind, { one: string; many: string }> = {
  connector: { one: "an app", many: "apps" },
  mcp: { one: "an MCP server", many: "MCP servers" },
  plugin: { one: "a plugin", many: "plugins" },
  skill: { one: "a skill", many: "skills" },
};

/** The card's title: what `agent` asks, for one kind of change ("Atlas asks to install 2 MCP servers"), or any. */
export function connectionAsk(agent: string, operation: ConnectionOperation): string {
  const [first, ...rest] = operation.targets;
  if (!first || rest.some((target) => target.action !== first.action || target.kind !== first.kind)) return `${agent} asks to change its connections`;
  const count = operation.targets.length;
  return `${agent} asks to ${asked[first.action].verb} ${count === 1 ? kindNames[first.kind].one : `${count} ${kindNames[first.kind].many}`}`;
}

/** The button that approves `target`: its action, or Try again once it failed. */
export const approveLabel = (target: ConnectionTarget) => (target.state === "pending" ? asked[target.action].button : "Try again");

/** Where `target` stands, as its row's end says it; empty while it waits on the user. */
export function targetStatus(target: ConnectionTarget): string {
  switch (target.state) {
    case "pending":
      return "";
    case "initiated":
      return target.connectUrl ? "Waiting for the sign-in" : "Working";
    case "connected": {
      const tools = target.tools ? `, ${target.tools} ${target.tools === 1 ? "tool" : "tools"}` : "";
      return `${asked[target.action].done}${tools}`;
    }
    case "skipped":
      return "Skipped";
    case "failed":
      return "Failed";
    case "expired":
      return "Expired";
    case "not_connected":
      return "Not done";
  }
}

/** How a settled card ended, when not with every target done. */
export const settledLine: Record<ConnectionSettledBy, string> = {
  all_resolved: "",
  continue: "Went on without the rest",
  deadline: "No answer in time",
  interrupt: "Stopped",
};

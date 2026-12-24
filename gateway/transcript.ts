// A conversation as the UI shows it, built from a snapshot and then from the turn's events.
// Pure functions: every change returns a new array, with unchanged items reused.
import type { ApprovalChoice, GatewayEvent, TranscriptRow } from "./protocol";

// `at`: when the row was last written, in Unix seconds (stored rows carry it; live ones take the event's time).
export type ChatItem =
  | { id: string; kind: "user"; text: string; pending: boolean; at?: number }
  | {
      id: string;
      kind: "assistant";
      text: string;
      reasoning: string;
      streaming: boolean;
      status: "complete" | "error" | "interrupted" | null;
      at?: number;
    }
  | {
      id: string;
      kind: "tool";
      toolId: string;
      name: string;
      detail: string;
      state: "running" | "done";
      durationS: number | null;
      at?: number;
    }
  | {
      id: string;
      kind: "approval";
      promptId: string;
      command: string;
      description: string;
      choices: ApprovalChoice[];
      settled: boolean;
    }
  | { id: string; kind: "notice"; text: string };

export type ChatItemKind = ChatItem["kind"];

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The items of a stored transcript, in either shape the gateway answers (`TranscriptRow`). */
export function fromRows(rows: readonly TranscriptRow[]): ChatItem[] {
  const items: ChatItem[] = [];
  const calls = new Map<string, { name: string; args: Record<string, unknown> }>();
  rows.forEach((row, index) => {
    const id = `row:${row.row_id ?? index}`;
    const at = typeof row.timestamp === "number" ? row.timestamp : undefined;
    if (row.role === "assistant") rememberCalls(row.tool_calls, calls);
    if (row.display_kind === "hidden") return;
    const body = rowText(row);
    switch (row.role) {
      case "user":
        // Gateway notices persist as `[System: …]` user rows; Hermes never shows them as the user's.
        if (body && !body.trimStart().startsWith("[System:")) items.push({ id, kind: "user", text: body, pending: false, at });
        break;
      case "assistant": {
        const reasoning = text(row.display_reasoning ?? row.reasoning ?? row.reasoning_content);
        if (body || reasoning) items.push({ id, kind: "assistant", text: body, reasoning, streaming: false, status: "complete", at });
        break;
      }
      case "tool": {
        const call = row.tool_call_id ? calls.get(row.tool_call_id) : undefined;
        const name = text(row.name) || call?.name || text(row.tool_name) || "tool";
        const detail = text(row.context) || toolPreview(name, row.args ?? call?.args ?? {});
        items.push({ id, kind: "tool", toolId: id, name, detail, state: "done", durationS: null, at });
        break;
      }
      default:
        break;
    }
  });
  return items;
}

/** A row's visible text: the projected text, else the stored content (a string, or text parts). */
function rowText(row: TranscriptRow): string {
  if (typeof row.display_content === "string") return row.display_content;
  if (typeof row.text === "string" && row.text) return row.text;
  const content = row.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
    .join("");
}

function rememberCalls(toolCalls: TranscriptRow["tool_calls"], calls: Map<string, { name: string; args: Record<string, unknown> }>) {
  for (const call of toolCalls ?? []) {
    const name = call.function?.name;
    if (!call.id || !name) continue;
    let args: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(call.function?.arguments || "{}");
      if (parsed && typeof parsed === "object") args = parsed as Record<string, unknown>;
    } catch {
      // Arguments that do not parse give the row no detail.
    }
    calls.set(call.id, { name, args });
  }
}

// The argument a tool row shows, as Hermes picks it (`agent/display.py`, `_PRIMARY_ARGS`).
const primaryArg: Record<string, string> = {
  terminal: "command",
  web_search: "query",
  web_extract: "urls",
  read_file: "path",
  write_file: "path",
  patch: "path",
  search_files: "pattern",
  browser_navigate: "url",
  browser_click: "ref",
  browser_type: "text",
  image_generate: "prompt",
  text_to_speech: "text",
  vision_analyze: "question",
  skill_view: "name",
  skills_list: "category",
  cronjob_manage: "action",
  execute_code: "code",
  browser_exec: "code",
  delegate_task: "goal",
  skill_manage: "name",
};
const fallbackArgs = ["query", "text", "command", "path", "name", "prompt", "code", "goal"];
const previewLength = 80;

/** A one-line preview of a stored call, for gateways that send the call rather than its preview. */
export function toolPreview(name: string, args: Record<string, unknown>): string {
  const code = typeof args.code === "string" ? args.code.trim() : "";
  // A browser step names itself in its code's leading comment.
  if (name === "browser_exec" && code.startsWith("#")) {
    const label = code.split("\n", 1)[0].replace(/^#+/, "").trim();
    if (label) return clip(label);
  }
  const key = primaryArg[name] ?? fallbackArgs.find((k) => k in args);
  if (!key || !(key in args)) return "";
  const value = args[key];
  const first = Array.isArray(value) ? (value[0] ?? "") : value;
  return clip(String(first ?? "").split(/\s+/).filter(Boolean).join(" "));
}

function clip(value: string): string {
  return value.length > previewLength ? `${value.slice(0, previewLength - 3)}...` : value;
}

/** The user's message, shown before the gateway confirms it. */
export function withPendingPrompt(items: readonly ChatItem[], id: string, prompt: string, at?: number): ChatItem[] {
  return [...items, { id, kind: "user", text: prompt, pending: true, at }];
}

function lastStreaming(items: readonly ChatItem[]): number {
  const index = items.length - 1;
  const last = items[index];
  return last?.kind === "assistant" && last.streaming ? index : -1;
}

function replaceAt(items: readonly ChatItem[], index: number, item: ChatItem): ChatItem[] {
  const next = items.slice();
  next[index] = item;
  return next;
}

/** Closes the reply being written, dropping it when nothing was written. */
function closeStreaming(items: readonly ChatItem[], status: "complete" | "error" | "interrupted", at?: number): ChatItem[] {
  const index = lastStreaming(items);
  if (index < 0) return items as ChatItem[];
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  if (!item.text && !item.reasoning) return items.filter((_, i) => i !== index);
  return replaceAt(items, index, { ...item, streaming: false, status, at: at ?? item.at });
}

/** Appends to the reply being written, opening one when the last item is something else. */
function appendToReply(items: readonly ChatItem[], seed: string, field: "text" | "reasoning", chunk: string, at?: number): ChatItem[] {
  const index = lastStreaming(items);
  if (index < 0) {
    return [
      ...items,
      {
        id: `${seed}:${items.length}`,
        kind: "assistant",
        text: field === "text" ? chunk : "",
        reasoning: field === "reasoning" ? chunk : "",
        streaming: true,
        status: null,
        at,
      },
    ];
  }
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  return replaceAt(items, index, { ...item, [field]: item[field] + chunk, at: at ?? item.at });
}

const approvalChoices: readonly ApprovalChoice[] = ["once", "session", "always", "deny"];

/** The conversation after one event of its session, which happened `at` (Unix seconds). */
export function applyEvent(items: readonly ChatItem[], event: GatewayEvent, at?: number): ChatItem[] {
  const p = event.payload ?? {};
  const turn = text(p.turn_id) || "turn";
  switch (event.type) {
    case "message.start": {
      const userText = text(p.user_text);
      const pending = items.findIndex((item) => item.kind === "user" && item.pending && item.text === userText);
      if (pending >= 0) return replaceAt(items, pending, { ...(items[pending] as Extract<ChatItem, { kind: "user" }>), pending: false });
      return userText ? [...items, { id: `user:${turn}`, kind: "user", text: userText, pending: false, at }] : (items as ChatItem[]);
    }
    case "message.delta": {
      const chunk = text(p.text);
      return chunk ? appendToReply(items, `reply:${turn}`, "text", chunk, at) : (items as ChatItem[]);
    }
    case "reasoning.delta":
    case "thinking.delta": {
      const chunk = text(p.text);
      return chunk ? appendToReply(items, `reply:${turn}`, "reasoning", chunk, at) : (items as ChatItem[]);
    }
    case "tool.start": {
      const toolId = text(p.tool_id) || `tool:${items.length}`;
      const detail = text(p.preview) || text(p.context);
      return [
        ...closeStreaming(items, "complete", at),
        { id: `tool:${toolId}`, kind: "tool", toolId, name: text(p.name) || "tool", detail, state: "running", durationS: null, at },
      ];
    }
    case "tool.complete": {
      const toolId = text(p.tool_id);
      const index = items.findIndex((item) => item.kind === "tool" && item.toolId === toolId);
      if (index < 0) return items as ChatItem[];
      const item = items[index] as Extract<ChatItem, { kind: "tool" }>;
      return replaceAt(items, index, {
        ...item,
        state: "done",
        detail: text(p.summary) || item.detail,
        durationS: typeof p.duration_s === "number" ? p.duration_s : null,
        at: at ?? item.at,
      });
    }
    case "approval.request": {
      const promptId = text(p.prompt_id);
      if (!promptId) return items as ChatItem[];
      const offered = Array.isArray(p.choices) ? p.choices.filter((c): c is ApprovalChoice => approvalChoices.includes(c as ApprovalChoice)) : [];
      return [
        ...closeStreaming(items, "complete"),
        {
          id: `approval:${promptId}`,
          kind: "approval",
          promptId,
          command: text(p.command),
          description: text(p.description),
          choices: offered.length ? offered : ["once", "deny"],
          settled: false,
        },
      ];
    }
    case "approval.settled": {
      const promptId = text(p.prompt_id);
      const index = items.findIndex((item) => item.kind === "approval" && item.promptId === promptId);
      if (index < 0) return items as ChatItem[];
      return replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "approval" }>), settled: true });
    }
    case "message.complete": {
      const status = p.status === "error" || p.status === "interrupted" ? p.status : "complete";
      const wrote = lastStreaming(items) >= 0;
      // Providers that do not stream send the whole reply here only.
      let next = !wrote && text(p.text) ? appendToReply(items, `reply:${turn}`, "text", text(p.text), at) : (items as ChatItem[]);
      next = closeStreaming(next, status, at);
      const error = text(p.error);
      return status === "error" && error ? [...next, { id: `notice:${turn}:${next.length}`, kind: "notice", text: error }] : next;
    }
    case "error": {
      const message = text(p.message);
      return message ? [...items, { id: `notice:${items.length}`, kind: "notice", text: message }] : (items as ChatItem[]);
    }
    default:
      return items as ChatItem[];
  }
}

/** The line a finished turn's work folds under: how long the turn took, and whether the reader opened it. */
export interface WorkItem {
  id: string;
  kind: "work";
  durationS: number | null;
  open: boolean;
}

/** A row of the conversation as shown: an item, or a turn's "Worked for" line. */
export type ShownItem = ChatItem | WorkItem;

/**
 * The conversation as shown, folded as the Hermes desktop folds it (`turn-work-fold.tsx`): once a turn that called
 * tools has ended, its thoughts, calls and the words between them fold under one line above the answer, the turn's
 * last text. Approvals and errors never fold. The running turn shows every step. `opened` tells which lines the reader
 * opened, by the line's id.
 */
export function foldTurns(items: readonly ChatItem[], running: boolean, opened: (id: string) => boolean): ShownItem[] {
  const out: ShownItem[] = [];
  let start = items.findIndex((item) => item.kind === "user");
  out.push(...items.slice(0, start < 0 ? items.length : start));
  while (start >= 0) {
    const next = items.findIndex((item, i) => i > start && item.kind === "user");
    const end = next < 0 ? items.length : next;
    const user = items[start] as Extract<ChatItem, { kind: "user" }>;
    const turn = items.slice(start + 1, end);
    const live = running && next < 0;
    out.push(user);
    if (live || !turn.some((item) => item.kind === "tool")) out.push(...turn);
    else out.push(...foldTurn(user, turn, opened));
    start = next;
  }
  return out;
}

function foldTurn(user: Extract<ChatItem, { kind: "user" }>, turn: readonly ChatItem[], opened: (id: string) => boolean): ShownItem[] {
  const answer = turn.findLastIndex((item) => item.kind === "assistant" && !!item.text);
  const id = `work:${user.id}`;
  const open = opened(id);
  const last = Math.max(...turn.map((item) => ("at" in item && item.at) || 0));
  const durationS = user.at && last >= user.at ? last - user.at : null;
  const out: ShownItem[] = [{ id, kind: "work", durationS, open }];
  turn.forEach((item, index) => {
    const isWork = item.kind === "tool" || (item.kind === "assistant" && index !== answer);
    if (isWork) {
      if (open) out.push(item);
    } else if (index === answer && !open && item.kind === "assistant" && item.reasoning) {
      // The answer's own thinking is work too: it shows with the steps.
      out.push({ ...item, reasoning: "" });
    } else {
      out.push(item);
    }
  });
  return out;
}

/** A turn's length as the Hermes desktop writes it: `45s`, `2m 45s`, `1h 5m`. */
export function workDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  if (total < 3600) {
    const s = total % 60;
    return s ? `${Math.floor(total / 60)}m ${s}s` : `${Math.floor(total / 60)}m`;
  }
  const m = Math.floor((total % 3600) / 60);
  return m ? `${Math.floor(total / 3600)}h ${m}m` : `${Math.floor(total / 3600)}h`;
}

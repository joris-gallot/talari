// A conversation as the UI shows it, built from a snapshot and then from the turn's events.
// Pure functions: every change returns a new array, with unchanged items reused.
import type { ApprovalChoice, GatewayEvent, TranscriptRow } from "./protocol";

export type ChatItem =
  | { id: string; kind: "user"; text: string; pending: boolean }
  | {
      id: string;
      kind: "assistant";
      text: string;
      reasoning: string;
      streaming: boolean;
      status: "complete" | "error" | "interrupted" | null;
    }
  | {
      id: string;
      kind: "tool";
      toolId: string;
      name: string;
      detail: string;
      state: "running" | "done";
      durationS: number | null;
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
    if (row.role === "assistant") rememberCalls(row.tool_calls, calls);
    if (row.display_kind === "hidden") return;
    const body = rowText(row);
    switch (row.role) {
      case "user":
        // Gateway notices persist as `[System: …]` user rows; Hermes never shows them as the user's.
        if (body && !body.trimStart().startsWith("[System:")) items.push({ id, kind: "user", text: body, pending: false });
        break;
      case "assistant": {
        const reasoning = text(row.display_reasoning ?? row.reasoning ?? row.reasoning_content);
        if (body || reasoning) items.push({ id, kind: "assistant", text: body, reasoning, streaming: false, status: "complete" });
        break;
      }
      case "tool": {
        const call = row.tool_call_id ? calls.get(row.tool_call_id) : undefined;
        const name = text(row.name) || call?.name || text(row.tool_name) || "tool";
        const detail = text(row.context) || toolPreview(name, row.args ?? call?.args ?? {});
        items.push({ id, kind: "tool", toolId: id, name, detail, state: "done", durationS: null });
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
export function withPendingPrompt(items: readonly ChatItem[], id: string, prompt: string): ChatItem[] {
  return [...items, { id, kind: "user", text: prompt, pending: true }];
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
function closeStreaming(items: readonly ChatItem[], status: "complete" | "error" | "interrupted"): ChatItem[] {
  const index = lastStreaming(items);
  if (index < 0) return items as ChatItem[];
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  if (!item.text && !item.reasoning) return items.filter((_, i) => i !== index);
  return replaceAt(items, index, { ...item, streaming: false, status });
}

/** Appends to the reply being written, opening one when the last item is something else. */
function appendToReply(items: readonly ChatItem[], seed: string, field: "text" | "reasoning", chunk: string): ChatItem[] {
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
      },
    ];
  }
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  return replaceAt(items, index, { ...item, [field]: item[field] + chunk });
}

const approvalChoices: readonly ApprovalChoice[] = ["once", "session", "always", "deny"];

/** The conversation after one event of its session. */
export function applyEvent(items: readonly ChatItem[], event: GatewayEvent): ChatItem[] {
  const p = event.payload ?? {};
  const turn = text(p.turn_id) || "turn";
  switch (event.type) {
    case "message.start": {
      const userText = text(p.user_text);
      const pending = items.findIndex((item) => item.kind === "user" && item.pending && item.text === userText);
      if (pending >= 0) return replaceAt(items, pending, { ...(items[pending] as Extract<ChatItem, { kind: "user" }>), pending: false });
      return userText ? [...items, { id: `user:${turn}`, kind: "user", text: userText, pending: false }] : (items as ChatItem[]);
    }
    case "message.delta": {
      const chunk = text(p.text);
      return chunk ? appendToReply(items, `reply:${turn}`, "text", chunk) : (items as ChatItem[]);
    }
    case "reasoning.delta":
    case "thinking.delta": {
      const chunk = text(p.text);
      return chunk ? appendToReply(items, `reply:${turn}`, "reasoning", chunk) : (items as ChatItem[]);
    }
    case "tool.start": {
      const toolId = text(p.tool_id) || `tool:${items.length}`;
      const detail = text(p.preview) || text(p.context);
      return [
        ...closeStreaming(items, "complete"),
        { id: `tool:${toolId}`, kind: "tool", toolId, name: text(p.name) || "tool", detail, state: "running", durationS: null },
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
      let next = !wrote && text(p.text) ? appendToReply(items, `reply:${turn}`, "text", text(p.text)) : (items as ChatItem[]);
      next = closeStreaming(next, status);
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

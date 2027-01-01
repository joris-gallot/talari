// A conversation as the UI shows it, built from a snapshot and then from the turn's events.
// Pure functions: every change returns a new array, with unchanged items reused.
import { type ShownAttachment, splitAttachments } from "./attachments";
import { unbridged } from "./bridge";
import { strings, text } from "./decode";
import type { ConnectionOperation } from "./connections";
import { decodeEvent, type GatewayEvent, type GatewayEventType, type TurnStatus } from "./events";
import { reviewLine } from "./notices";
import type { ApprovalChoice, ApprovalJob, PendingPrompt, SessionSnapshot, TranscriptRow } from "./protocol";
import { type Reaction, storedMetadata, storedReactions } from "./reactions";
import { delegateTool, sameDelegation, settleSubagents, type Subagent, subagentsOfCall, type SubagentUpdate, withSubagentUpdate } from "./subagents";
import { type Clipped, clipLines, type DiffLine, toolFailure, toolInput, toolOutput } from "./tool-output";

// `at`: when the row was last written, in Unix seconds (stored rows carry it; live ones take the event's time).
export type ChatItem =
  | {
      id: string;
      kind: "user";
      text: string;
      pending: boolean;
      at?: number;
      attachments?: ShownAttachment[];
      /** Sent during a turn and not read by Hermes yet: it stays at the end while the turn goes on above it. */
      steer?: boolean;
      /** The tools running when it was sent are done: Hermes reads it as it goes on, unless the turn stops there. */
      steerDue?: boolean;
      /** Read in the turn it was sent in: that turn goes on under it, still running. */
      steered?: boolean;
      /** The id it was sent with, which its turn's `message.start` names. */
      submission?: string;
      /** Its stored row: read back, or named by its turn's `message.complete`. */
      row?: number;
      reactions?: Reaction[];
    }
  | {
      id: string;
      kind: "assistant";
      text: string;
      reasoning: string;
      streaming: boolean;
      status: "complete" | "error" | "interrupted" | null;
      at?: number;
      /** Set by `foldTurns` on an ended turn's answer, which carries the reply's actions. */
      answer?: boolean;
      /** Its stored row, where a branch can end: read back, or named by its turn's `message.complete`. */
      row?: number;
      reactions?: Reaction[];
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
      /** Its arguments, as sent (a card shows them opened). */
      input?: string;
      /** What it gave back, cut to what the card shows. */
      output?: Clipped;
      /** Why it failed, as Hermes judges a result. */
      failure?: string | null;
      /** The change it made to files (live calls only: history keeps no diff). */
      diff?: DiffLine[];
      /** How far it is while it runs, as an MCP server reports it. */
      progress?: { percent: number | null; message: string };
      /** A delegate_task call's subagents, one per task. */
      subagents?: Subagent[];
      /** The delegation its result names, which its subagents' later events carry. */
      delegationId?: string;
    }
  | {
      id: string;
      kind: "approval";
      promptId: string;
      /** The turn it belongs to: its answer is fenced on it. */
      generation?: number;
      command: string;
      description: string;
      choices: ApprovalChoice[];
      settled: boolean;
      /** Closed without an answer: its turn ended, or Hermes dropped it. */
      unanswered?: boolean;
      /** What it asks, when not a command (`schedule`), and the tasks a schedule card lists, each kept or not. */
      approvalKind?: string | null;
      jobs?: ApprovalJob[];
    }
  | {
      id: string;
      kind: "clarify";
      /** `null` for a question read back from history: nothing to answer. */
      promptId: string | null;
      generation?: number;
      question: string;
      /** As offered, the recommended one first and labelled; none for an open question. */
      choices: string[];
      multiSelect: boolean;
      state: ClarifyState;
      /** The answer as the reader sees it (choices joined), once answered. */
      answer: string;
    }
  /** A manage_connections card: what the agent asks to install or connect, each target approved or skipped. */
  | { id: string; kind: "connection"; operation: ConnectionOperation }
  | { id: string; kind: "notice"; text: string }
  /** What Hermes' background review of a turn saved, said after it (live only: history keeps none). */
  | { id: string; kind: "review"; text: string }
  /** A slash command run from the composer, and what it printed: Talari's alone, the gateway keeps no row of it. */
  | {
      id: string;
      kind: "command";
      command: string;
      output: string;
      state: "running" | "done" | "failed";
      /** The side agent it started (`/background`, `/btw`), whose answer settles it. */
      task?: string;
    };

/** A question waiting, answered, skipped, or closed without an answer (timed out, or answered elsewhere). */
export type ClarifyState = "open" | "answered" | "skipped" | "closed";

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
    // A row a compression folded away is history only: a branch cannot end there, nor a reaction land.
    const stored = !row.archived && typeof row.row_id === "number" && Number.isInteger(row.row_id) ? { row: row.row_id } : {};
    const reactions = storedReactions(row.display_metadata);
    const reacted = reactions.length ? { reactions } : {};
    switch (row.role) {
      case "user":
        // Gateway notices persist as `[System: …]` user rows; Hermes never shows them as the user's.
        if (body && !body.trimStart().startsWith("[System:")) {
          const { text: said, attachments } = splitAttachments(body, id);
          if (said || attachments.length) items.push({ id, kind: "user", text: said, pending: false, at, ...(attachments.length ? { attachments } : {}), ...stored, ...reacted });
        }
        break;
      case "assistant": {
        // A failed turn is stored as a row saying so, why in its metadata: a notice, as its end showed it.
        if (row.display_kind === "failed_turn") {
          const why = text(storedMetadata(row.display_metadata).error).trim();
          if (body || why) items.push({ id, kind: "notice", text: why && body ? `${why}. ${body}` : why || body });
          break;
        }
        const reasoning = text(row.display_reasoning ?? row.reasoning ?? row.reasoning_content);
        if (body || reasoning) items.push({ id, kind: "assistant", text: body, reasoning, streaming: false, status: "complete", at, ...stored, ...reacted });
        break;
      }
      case "tool": {
        const call = row.tool_call_id ? calls.get(row.tool_call_id) : undefined;
        const { name, args } = unbridged(text(row.name) || call?.name || text(row.tool_name) || "tool", row.args ?? call?.args ?? {});
        if (planTools.has(name)) break;
        const asked = name === "clarify" ? storedQuestions(id, body) : null;
        if (asked) {
          items.push(...asked);
          break;
        }
        const detail = text(row.context) || toolPreview(name, args);
        const delegated = name === delegateTool ? subagentsOfCall(args, body) : null;
        items.push({
          id,
          kind: "tool",
          toolId: id,
          name,
          detail,
          state: "done",
          durationS: null,
          at,
          ...toolDetails(args, body, name),
          ...(delegated?.subagents.length ? { subagents: delegated.subagents } : {}),
          ...(delegated?.delegationId ? { delegationId: delegated.delegationId } : {}),
        });
        break;
      }
      default:
        break;
    }
  });
  return items;
}

// A stored call's arguments, output and failure, as its card shows them opened.
function toolDetails(args: Record<string, unknown>, result: string, name: string): Pick<Extract<ChatItem, { kind: "tool" }>, "input" | "output" | "failure"> {
  const input = toolInput(args);
  const output = toolOutput(result);
  return { ...(input ? { input } : {}), ...(output ? { output: clipLines(output) } : {}), failure: toolFailure(name, result) };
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

// The todo tool's names (`tools/todo_tool.py`, and its older alias).
const planTools = new Set(["todo_list", "todo"]);

/** A clarify call's result (`tools/clarify_tool.py`: `{responses: [{question, choices_offered, status, user_response}]}`) as answered cards. */
function storedQuestions(id: string, body: string): ChatItem[] | null {
  let result: unknown;
  try {
    result = JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
  const responses = (result as { responses?: unknown })?.responses;
  if (!Array.isArray(responses)) return null;
  return responses.flatMap((response: Record<string, unknown> | null, index): ChatItem[] => {
    const question = text(response?.question);
    if (!response || !question) return [];
    const value = response.user_response;
    const answer = Array.isArray(value) ? value.map(String).join(", ") : text(value);
    const state: ClarifyState = response.status === "answered" && answer ? "answered" : response.status === "skipped" ? "skipped" : "closed";
    const choices = strings(response.choices_offered);
    return [{ id: `${id}:${index}`, kind: "clarify", promptId: null, question, choices, multiSelect: Array.isArray(value), state, answer }];
  });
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

const sentPrefix = "pending:";

/** The id of the n-th message sent from this window, before the gateway names its turn. */
export function sentPromptId(n: number): string {
  return `${sentPrefix}${n}`;
}

/** A message sent during a turn that Hermes has not read yet. */
export const isWaitingSteer = (item: ChatItem) => item.kind === "user" && !!item.steer;

/** Where the messages waiting to be read start: the end of the list when there are none. */
function tailStart(items: readonly ChatItem[]): number {
  let index = items.length;
  while (index > 0 && isWaitingSteer(items[index - 1])) index--;
  return index;
}

/**
 * Where a review's line goes: under the turn it reviewed, which ended before it came, so above a message sent since
 * whose turn has not ended (not answered yet, or still moving).
 */
function reviewAt(items: readonly ChatItem[]): number {
  const start = items.findLastIndex((item) => item.kind === "user" && !item.steer);
  const message = items[start];
  if (start <= 0 || message?.kind !== "user") return tailStart(items);
  const turn = items.slice(start + 1);
  const moving = turn.some((item) => (item.kind === "assistant" && item.streaming) || (item.kind === "tool" && item.state === "running") || waitsOnUser(item));
  const answered = turn.some((item) => item.kind === "assistant" && !item.streaming);
  return message.pending || moving || !answered ? start : tailStart(items);
}

/** Adds the turn's next items above the messages waiting to be read. */
function insertAtTail(items: readonly ChatItem[], ...added: ChatItem[]): ChatItem[] {
  const at = tailStart(items);
  return [...items.slice(0, at), ...added, ...items.slice(at)];
}

/** The messages waiting to be read (only the due ones with `due`), read: they stay where they are and the turn goes on under them. */
function readSteers(items: readonly ChatItem[], due = false, startsTurn = false): ChatItem[] {
  const read = (item: ChatItem) => item.kind === "user" && !!item.steer && (!due || !!item.steerDue);
  return items.some(read)
    ? items.map((item) => (read(item) ? { ...item, steer: false, steerDue: false, pending: false, steered: !startsTurn } : item))
    : (items as ChatItem[]);
}

/** The tools running were done: the messages waiting are read with their results, as the turn goes on. */
function steersDue(items: readonly ChatItem[]): ChatItem[] {
  return items.some(isWaitingSteer) ? items.map((item) => (item.kind === "user" && item.steer ? { ...item, steerDue: true } : item)) : (items as ChatItem[]);
}

// What the agent does next, once its tools' results (and the messages read with them) are in.
const goesOn = new Set<GatewayEventType>(["message.delta", "reasoning.delta", "reasoning.available", "tool.start", "approval.request", "clarify.request", "connection.request"]);

/** The user's message, shown before the gateway confirms it. */
export function withPendingPrompt(
  items: readonly ChatItem[],
  id: string,
  prompt: string,
  at?: number,
  attachments: readonly ShownAttachment[] = [],
  submission?: string,
): ChatItem[] {
  return [...items, { id, kind: "user", text: prompt, pending: true, at, ...(attachments.length ? { attachments: [...attachments] } : {}), ...(submission ? { submission } : {}) }];
}

/** A message sent during a turn, shown at the end until Hermes reads it. */
export function withSteer(items: readonly ChatItem[], id: string, prompt: string, at?: number, attachments: readonly ShownAttachment[] = []): ChatItem[] {
  return [...items, { id, kind: "user", text: prompt, pending: true, steer: true, steered: true, at, ...(attachments.length ? { attachments: [...attachments] } : {}) }];
}

/**
 * A resumed conversation's running turn as its owner holds it (`inflight`): its message when not stored yet, and the
 * part of its reply after the stored rows, as a reply still streaming that the next deltas carry on. The stored rows
 * are followed through the reply in order; one not found in it leaves the reply out rather than show it twice.
 */
export function withInflight(items: readonly ChatItem[], inflight: SessionSnapshot["inflight"]): ChatItem[] {
  if (!inflight) return items as ChatItem[];
  let next = items as ChatItem[];
  const userAt = next.findLastIndex((item) => item.kind === "user");
  const said = splitAttachments(text(inflight.user).trim(), "user:inflight");
  const stored = userAt >= 0 && (next[userAt] as Extract<ChatItem, { kind: "user" }>).text === said.text;
  if (said.text && !stored) next = [...next, { id: "user:inflight", kind: "user", text: said.text, pending: false, ...(said.attachments.length ? { attachments: said.attachments } : {}) }];
  const reply = text(inflight.assistant);
  let cut = 0;
  for (const item of next.slice(stored ? userAt + 1 : next.length)) {
    const line = item.kind === "assistant" ? item.text.trim() : "";
    if (!line) continue;
    const at = reply.indexOf(line, cut);
    if (at < 0) return next;
    cut = at + line.length;
  }
  const rest = reply.slice(cut).trimStart();
  return rest ? [...next, { id: "reply:inflight", kind: "assistant", text: rest, reasoning: "", streaming: true, status: null }] : next;
}

/**
 * A resumed conversation's last turn that failed out of sight (`inflight` holding its error, the turn over): its
 * message when not stored, what it had written, and why it failed, as its end would have shown them.
 */
export function withFailedTurn(items: readonly ChatItem[], inflight: SessionSnapshot["inflight"]): ChatItem[] {
  const error = text(inflight?.error).trim();
  // A gateway that stored the failure as a row already shows it.
  if (!error || items.at(-1)?.kind === "notice") return items as ChatItem[];
  const next = closeStreaming(withInflight(items, inflight), "error");
  return insertAtTail(next, { id: "notice:inflight", kind: "notice", text: error });
}

// Whether each kind of item, last in a running turn, shows the turn moving or waiting on the user.
const showsLife: { [K in ChatItem["kind"]]: (item: Extract<ChatItem, { kind: K }>) => boolean } = {
  user: () => false,
  assistant: (item) => item.streaming && !!(item.text || item.reasoning),
  tool: (item) => item.state === "running",
  approval: (item) => !item.settled,
  clarify: (item) => item.state === "open",
  connection: (item) => !item.operation.settled,
  notice: () => false,
  review: () => false,
  command: (item) => item.state === "running",
};

/** Whether a running turn's end shows it moving (a reply or thought coming, a call running) or waiting on the user. */
export function turnShowsLife(items: readonly ChatItem[]): boolean {
  const last = items[tailStart(items) - 1];
  return !!last && (showsLife[last.kind] as (item: ChatItem) => boolean)(last);
}

function lastStreaming(items: readonly ChatItem[]): number {
  const index = tailStart(items) - 1;
  const last = items[index];
  return last?.kind === "assistant" && last.streaming ? index : -1;
}

function replaceAt(items: readonly ChatItem[], index: number, item: ChatItem): ChatItem[] {
  const next = items.slice();
  next[index] = item;
  return next;
}

/** Closes the reply being written, dropping it when nothing was written. */
function closeStreaming(items: readonly ChatItem[], status: TurnStatus, at?: number): ChatItem[] {
  const index = lastStreaming(items);
  if (index < 0) return items as ChatItem[];
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  if (!item.text && !item.reasoning) return items.filter((_, i) => i !== index);
  return replaceAt(items, index, { ...item, streaming: false, status, at: at ?? item.at });
}

/** The turn's final reply takes the stored row its `message.complete` names (`persisted_turn.final_assistant_row_id`). */
function withAnswerRow(items: ChatItem[], row: number | null): ChatItem[] {
  const index = row === null ? -1 : turnReply(items);
  return index < 0 ? items : replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "assistant" }>), row: row! });
}

/** The turn's own message takes the stored row its `message.complete` names (`persisted_turn.user_row_id`). */
function withMessageRow(items: ChatItem[], row: number | null): ChatItem[] {
  if (row === null) return items;
  const index = items.findLastIndex((item) => item.kind === "user" && !item.steer);
  const item = items[index];
  return item?.kind === "user" && item.row === undefined ? replaceAt(items, index, { ...item, row }) : items;
}

type Reactable = Extract<ChatItem, { kind: "user" | "assistant" }>;

/** Whether `item` is a message that can take a reaction once the gateway stored it: not one being sent or written. */
export const takesReactions = (item: ChatItem | undefined): item is Reactable =>
  (item?.kind === "user" && !item.pending && !item.steer) || (item?.kind === "assistant" && !item.streaming && !!item.text);

/**
 * Where `message.react` finds the message `id`: its stored row, else the newest of its kind (a message of this window
 * the gateway has not named yet, which Hermes reads as its newest row), else nowhere. `running`: a reply of a turn
 * still running may not be stored yet.
 */
export function reactionTarget(items: readonly ChatItem[], id: string, running: boolean): { row_id: number } | { newest_role: "user" | "assistant" } | null {
  const item = items.find((each) => each.id === id);
  if (!takesReactions(item)) return null;
  if (item.row !== undefined) return { row_id: item.row };
  if (item.kind === "assistant" && running) return null;
  const newest = items.findLast((each) => each.kind === item.kind && takesReactions(each));
  return newest?.id === id ? { newest_role: item.kind } : null;
}

/** The message `id` with these reactions, and the row the gateway named for it. */
export function withReactions(items: readonly ChatItem[], id: string, reactions: Reaction[], row?: number): ChatItem[] {
  const index = items.findIndex((item) => item.id === id);
  const item = items[index];
  if (item?.kind !== "user" && item?.kind !== "assistant") return items as ChatItem[];
  return replaceAt(items, index, { ...item, reactions, ...(row === undefined ? {} : { row }) });
}

/** A reaction the agent left: on the message of that row, else on the newest of its kind no row names yet. */
function withAgentReaction(items: readonly ChatItem[], row: number, role: "user" | "assistant", reactions: Reaction[]): ChatItem[] {
  const named = items.find((item) => (item.kind === "user" || item.kind === "assistant") && item.row === row);
  if (named) return withReactions(items, named.id, reactions);
  const newest = items.findLast((item): item is Reactable => item.kind === role && takesReactions(item));
  return newest && newest.row === undefined ? withReactions(items, newest.id, reactions, row) : (items as ChatItem[]);
}

/** The turn's last reply, after its own message; -1 when it wrote none. */
function turnReply(items: readonly ChatItem[]): number {
  for (let index = items.length - 1; index >= 0; index--) {
    const item = items[index];
    // A message sent during the turn can still wait at the end: the turn's own message bounds it.
    if (item.kind === "user" && !item.steer) break;
    if (item.kind === "assistant") return index;
  }
  return -1;
}

/** The turn's reply with the thought its end carries, when none came before. */
function withReasoning(items: ChatItem[], reasoning: string): ChatItem[] {
  const streaming = lastStreaming(items);
  const index = streaming >= 0 ? streaming : turnReply(items);
  const item = items[index];
  return reasoning && item?.kind === "assistant" && !item.reasoning ? replaceAt(items, index, { ...item, reasoning }) : items;
}

/** The reply as its turn's final text settles it, before it closes. */
function settleReply(items: readonly ChatItem[], event: Extract<GatewayEvent, { type: "message.complete" }>, at?: number): ChatItem[] {
  const { text: said, final } = event;
  const streaming = lastStreaming(items);
  if (final === "silent") return streaming < 0 ? (items as ChatItem[]) : items.filter((_, i) => i !== streaming);
  if (!said || final === "reused") return items as ChatItem[];
  const index = streaming >= 0 ? streaming : final === "new" ? -1 : turnReply(items);
  // Providers that do not stream send the whole reply here only.
  if (index < 0) return appendToReply(items, `reply:${event.turnId || "turn"}`, "text", said, at);
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  // A reply followed from its middle (resumed while it streamed), missing its last words, or that had only thought
  // so far ends up whole.
  const partial = said !== item.text && (!item.text || said.startsWith(item.text) || said.endsWith(item.text));
  return final !== "new" || partial ? replaceAt(items, index, { ...item, text: said }) : (items as ChatItem[]);
}

/** Appends to the reply being written, opening one when the last item is something else. */
function appendToReply(items: readonly ChatItem[], seed: string, field: "text" | "reasoning", chunk: string, at?: number): ChatItem[] {
  const index = lastStreaming(items);
  if (index < 0) {
    return insertAtTail(items, {
      id: `${seed}:${items.length}`,
      kind: "assistant",
      text: field === "text" ? chunk : "",
      reasoning: field === "reasoning" ? chunk : "",
      streaming: true,
      status: null,
      at,
    });
  }
  const item = items[index] as Extract<ChatItem, { kind: "assistant" }>;
  return replaceAt(items, index, { ...item, [field]: item[field] + chunk, at: at ?? item.at });
}

const hasPrompt = (items: readonly ChatItem[], kind: "approval" | "clarify", promptId: string) =>
  items.some((item) => item.kind === kind && item.promptId === promptId);

/** The label the gateway appends to the agent's preferred choice (`tools/clarify_tool.py::mark_recommended`). */
export const recommendedLabel = "(Recommended)";

/** A choice without its recommendation label: what an answer carries. */
export function bareChoice(choice: string): string {
  const trimmed = choice.trim();
  return trimmed.endsWith(recommendedLabel) ? trimmed.slice(0, -recommendedLabel.length).trim() : trimmed;
}

/**
 * What answering a question sends (`answer`) and shows (`shown`), from the rows picked and the text typed, or `null`
 * when that answers nothing. Typed text wins over a single pick; a multiple-choice answer is a JSON list of labels,
 * as the gateway reads it (`approval/clarify_gateway.py`).
 */
export function clarifyReply(
  question: { choices: readonly string[]; multiSelect: boolean },
  picked: readonly string[],
  typed: string,
): { answer: string; shown: string } | null {
  const own = typed.trim();
  if (question.multiSelect) {
    const values = [...question.choices.filter((c) => picked.includes(c)).map(bareChoice), ...(own ? [own] : [])];
    return values.length ? { answer: JSON.stringify(values), shown: values.join(", ") } : null;
  }
  const answer = own || (picked[0] ? bareChoice(picked[0]) : "");
  return answer ? { answer, shown: answer } : null;
}

/** The question `promptId` answered (or skipped, with an empty answer), or put back to open. */
export function withClarifyState(items: readonly ChatItem[], promptId: string, state: ClarifyState, answer = ""): ChatItem[] {
  const index = items.findIndex((item) => item.kind === "clarify" && item.promptId === promptId);
  if (index < 0) return items as ChatItem[];
  return replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "clarify" }>), state, answer });
}

/** The items with the open approvals and questions `which` picks closed, unanswered. */
function closePrompts(items: readonly ChatItem[], which: (item: ChatItem) => boolean): ChatItem[] {
  if (!items.some((item) => which(item) && waitsOnUser(item))) return items as ChatItem[];
  return items.map((item) => {
    if (!which(item)) return item;
    if (item.kind === "approval" && !item.settled) return { ...item, settled: true, unanswered: true };
    if (item.kind === "clarify" && item.state === "open") return { ...item, state: "closed" as const };
    if (item.kind === "connection" && !item.operation.settled) return { ...item, operation: { ...item.operation, settled: true, settledBy: item.operation.settledBy ?? "interrupt" } };
    return item;
  });
}

/** Whether `item` is a card the agent waits on: an approval, a question, a connection card. */
export const waitsOnUser = (item: ChatItem) =>
  (item.kind === "approval" && !item.settled) || (item.kind === "clarify" && item.state === "open") || (item.kind === "connection" && !item.operation.settled);

/** The approvals, questions and connection card a snapshot says are still waiting (`pending_connection`), after its history. */
export function withPrompts(items: readonly ChatItem[], prompts: readonly PendingPrompt[], generation?: number, connection?: unknown): ChatItem[] {
  const asked = prompts.reduce<ChatItem[]>(
    (list, prompt) =>
      applyEvent(list, decodeEvent({ type: `${prompt.kind}.request`, payload: prompt, execution_generation: generation })),
    items as ChatItem[],
  );
  return connection ? applyEvent(asked, decodeEvent({ type: "connection.request", payload: connection })) : asked;
}

/** The conversation once the gateway admitted the message sent as `id`: it no longer shows as waiting. */
export function settlePrompt(items: readonly ChatItem[], id: string): ChatItem[] {
  const index = items.findIndex((item) => item.kind === "user" && item.id === id && item.pending);
  return index < 0 ? (items as ChatItem[]) : replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "user" }>), pending: false });
}

/** The conversation after one event of its session, which happened `at` (Unix seconds). */
export function applyEvent(before: readonly ChatItem[], event: GatewayEvent, at?: number): ChatItem[] {
  const items = goesOn.has(event.type) ? readSteers(before, true) : before;
  switch (event.type) {
    case "message.start": {
      const turn = event.turnId || "turn";
      const sent = event.userText;
      const said = splitAttachments(sent, `user:${turn}`, event.attachmentRefs);
      // The turn of a message sent from here names it.
      const named = event.submissionId ? items.findIndex((item) => item.kind === "user" && item.submission === event.submissionId) : -1;
      if (named >= 0) return settlePrompt(items, items[named]!.id);
      // A turn no one's message started (an automation) reads none of the messages waiting.
      if (!sent && event.automation) return items as ChatItem[];
      // A message sent during the last turn that Hermes had not read starts this one (several come joined by lines).
      const waiting = items.filter((item): item is Extract<ChatItem, { kind: "user" }> => item.kind === "user" && !!item.steer);
      if (waiting.length && (!sent || waiting.map((item) => item.text).join("\n") === said.text || waiting.some((item) => item.text === said.text))) {
        return readSteers(items, false, true);
      }
      // The gateway leaves the text out at times (a long or quoted prompt): the oldest message sent is the one.
      const pending = items.findIndex((item) => item.kind === "user" && item.pending && (!sent || item.text === said.text));
      if (pending >= 0) return replaceAt(items, pending, { ...(items[pending] as Extract<ChatItem, { kind: "user" }>), pending: false });
      // A message sent from here may already be settled by its admission: it is then the last item.
      const last = items.at(-1);
      const sentHere = last?.kind === "user" && last.id.startsWith(sentPrefix) && last.text === said.text;
      if (!(said.text || said.attachments.length) || sentHere) return items as ChatItem[];
      return [
        ...items,
        { id: `user:${turn}`, kind: "user", text: said.text, pending: false, at, ...(said.attachments.length ? { attachments: said.attachments } : {}) },
      ];
    }
    case "message.delta":
      return event.text ? appendToReply(items, `reply:${event.turnId || "turn"}`, "text", event.text, at) : (items as ChatItem[]);
    case "reasoning.delta":
      return event.text ? appendToReply(items, `reply:${event.turnId || "turn"}`, "reasoning", event.text, at) : (items as ChatItem[]);
    case "reasoning.available": {
      // The whole thought: it stands for what streamed of it, unless the reply already started.
      const index = lastStreaming(items);
      const item = items[index] as Extract<ChatItem, { kind: "assistant" }> | undefined;
      if (!event.text || item?.text) return items as ChatItem[];
      return item ? replaceAt(items, index, { ...item, reasoning: event.text }) : appendToReply(items, `reply:${event.turnId || "turn"}`, "reasoning", event.text, at);
    }
    case "tool.start": {
      // A question shows as its own card (`clarify.request`), and the plan above the composer (`todo.updated`), not as calls.
      if (event.name === "clarify" || planTools.has(event.name)) return items as ChatItem[];
      const toolId = event.toolId || `tool:${items.length}`;
      return insertAtTail(closeStreaming(items, "complete", at), {
        id: `tool:${toolId}`,
        kind: "tool",
        toolId,
        name: event.name || "tool",
        detail: event.detail,
        state: "running",
        durationS: null,
        at,
        ...(event.input ? { input: event.input } : {}),
        ...(event.subagents.length ? { subagents: event.subagents } : {}),
      });
    }
    case "tool.complete": {
      const index = items.findIndex((item) => item.kind === "tool" && item.toolId === event.toolId);
      if (index < 0) return items as ChatItem[];
      const item = items[index] as Extract<ChatItem, { kind: "tool" }>;
      const next = replaceAt(items, index, {
        ...item,
        progress: undefined,
        state: "done",
        detail: event.summary || item.detail,
        durationS: event.durationS,
        at: at ?? item.at,
        input: item.input || event.input || undefined,
        ...(event.output ? { output: clipLines(event.output) } : {}),
        failure: event.failure,
        ...(event.diff.length ? { diff: event.diff } : {}),
        ...(event.subagents.length ? { subagents: settleSubagents(item.subagents ?? [], event.subagents) } : {}),
        ...(event.delegationId ? { delegationId: event.delegationId } : {}),
      });
      // Hermes reads the messages sent meanwhile with the results of its tools, once none is running.
      return next.some((other) => other.kind === "tool" && other.state === "running") ? next : steersDue(next);
    }
    case "tool.progress": {
      const index = items.findIndex((item) => item.kind === "tool" && item.toolId === event.toolId && item.state === "running");
      if (index < 0) return items as ChatItem[];
      const item = items[index] as Extract<ChatItem, { kind: "tool" }>;
      // A report without a message keeps the last one: the server says it once, then counts.
      return replaceAt(items, index, { ...item, progress: { percent: event.percent, message: event.message || item.progress?.message || "" } });
    }
    case "subagent": {
      const index = delegateCallOf(items, event.update);
      if (index < 0) return items as ChatItem[];
      const item = items[index] as Extract<ChatItem, { kind: "tool" }>;
      return replaceAt(items, index, { ...item, subagents: withSubagentUpdate(item.subagents ?? [], event.update) });
    }
    case "approval.request": {
      const { promptId } = event;
      if (!promptId || hasPrompt(items, "approval", promptId)) return items as ChatItem[];
      return insertAtTail(closeStreaming(items, "complete"), {
        id: `approval:${promptId}`,
        kind: "approval",
        promptId,
        generation: event.promptGeneration,
        command: event.command,
        description: event.description,
        choices: event.choices,
        settled: false,
        ...(event.approvalKind ? { approvalKind: event.approvalKind } : {}),
        ...(event.jobs.length ? { jobs: event.jobs } : {}),
      });
    }
    case "approval.settled": {
      const index = items.findIndex((item) => item.kind === "approval" && item.promptId === event.promptId);
      if (index < 0) return items as ChatItem[];
      return replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "approval" }>), settled: true });
    }
    case "clarify.request": {
      const { promptId, question } = event;
      if (!promptId || !question || hasPrompt(items, "clarify", promptId)) return items as ChatItem[];
      return insertAtTail(closeStreaming(items, "complete"), {
        id: `clarify:${promptId}`,
        kind: "clarify",
        promptId,
        generation: event.promptGeneration,
        question,
        choices: event.choices,
        multiSelect: event.multiSelect,
        state: "open",
        answer: "",
      });
    }
    case "side.complete": {
      const index = items.findIndex((item) => item.kind === "command" && !!item.task && item.task === event.taskId);
      if (index >= 0) return replaceAt(items, index, { ...(items[index] as Extract<ChatItem, { kind: "command" }>), output: event.text, state: "done" });
      const command = event.side === "btw" ? `/btw ${event.question}`.trim() : "/background";
      return [...items, { id: `command:${event.side}:${event.taskId || items.length}`, kind: "command", command, output: event.text, state: "done", task: event.taskId }];
    }
    case "connection.request":
    case "connection.update": {
      const { operation } = event;
      const index = items.findIndex((item) => item.kind === "connection" && item.operation.opId === operation.opId);
      if (index >= 0) {
        const shown = items[index] as Extract<ChatItem, { kind: "connection" }>;
        return operation.seq < shown.operation.seq ? (items as ChatItem[]) : replaceAt(items, index, { ...shown, operation });
      }
      // A card this window never saw open shows from any of its news, unless it is over.
      if (operation.settled) return items as ChatItem[];
      return insertAtTail(closeStreaming(items, "complete"), { id: `connection:${operation.opId}`, kind: "connection", operation });
    }
    case "review.summary": {
      const line = reviewLine(event.text);
      if (!line) return items as ChatItem[];
      const at = reviewAt(items);
      return [...items.slice(0, at), { id: `review:${items.filter((item) => item.kind === "review").length}`, kind: "review", text: line }, ...items.slice(at)];
    }
    case "approval.cancelled":
      return closePrompts(items, (item) => item.kind === "approval" && event.requestIds.includes(item.promptId));
    case "clarify.settled": {
      const item = items.find((i) => i.kind === "clarify" && i.promptId === event.promptId);
      // Settled without this window's answer: it timed out, or was answered elsewhere.
      return item?.kind === "clarify" && item.state === "open" ? withClarifyState(items, event.promptId, "closed") : (items as ChatItem[]);
    }
    case "message.interim": {
      // The reply so far is sealed and the turn goes on. Sealed empty with messages waiting, it is a late one being
      // answered in the same turn (gateway/run_turn.py's follow-up): read it, and the answer comes under it.
      const said = event.text;
      const shown = said && !event.alreadyStreamed && lastStreaming(items) < 0 ? appendToReply(items, `reply:${event.turnId || "turn"}`, "text", said, at) : items;
      const sealed = closeStreaming(shown, "complete", at);
      return said ? sealed : readSteers(sealed);
    }
    case "message.complete": {
      const turn = event.turnId || "turn";
      const { status } = event;
      let next = withReasoning(settleReply(items, event, at), event.reasoning);
      next = closeStreaming(next, status, at);
      next = withMessageRow(withAnswerRow(next, event.answerRow), event.messageRow);
      // Nothing waits on a prompt once its turn is over.
      next = closePrompts(next, () => true);
      // Stopped, the turn drops what it had not read; otherwise what was due was read, and the rest starts the next turn.
      next = status === "interrupted" ? next.filter((item) => !isWaitingSteer(item)) : readSteers(next, true);
      if (status === "error" && event.error) next = insertAtTail(next, { id: `notice:${turn}:${next.length}`, kind: "notice", text: event.error });
      return event.warning ? insertAtTail(next, { id: `notice:${turn}:warning`, kind: "notice", text: event.warning }) : next;
    }
    case "message.reaction":
      return event.row === null ? (items as ChatItem[]) : withAgentReaction(items, event.row, event.role, event.reactions);
    case "error":
      return event.message ? [...items, { id: `notice:${items.length}`, kind: "notice", text: event.message }] : (items as ChatItem[]);
    default:
      return items as ChatItem[];
  }
}

/**
 * The delegate_task call a subagent's event is about: the one whose result named its delegation, else a call still
 * running (the one that handed out its goal, when several are), else none. A subagent's own children are left out.
 */
function delegateCallOf(items: readonly ChatItem[], update: SubagentUpdate): number {
  if (update.nested) return -1;
  const calls = items.flatMap((item, index) => (item.kind === "tool" && item.name === delegateTool ? [{ item, index }] : []));
  const named = update.delegationId ? calls.findLast(({ item }) => !!item.delegationId && sameDelegation(update.delegationId, item.delegationId)) : undefined;
  if (named) return named.index;
  const running = calls.filter(({ item }) => item.state === "running" && !item.delegationId);
  const handedOut = running.findLast(({ item }) => !!update.goal && item.subagents?.[update.index]?.goal === update.goal);
  return (handedOut ?? running.at(-1))?.index ?? -1;
}

/** The last turn's ends, for Retry and Edit: the user's message, its answer, and whether it can go again as it was. */
export interface LastTurn {
  message: string;
  answer: string | null;
  /** Text alone: a message that attached files cannot be sent again as it was. */
  resendable: boolean;
}

/** The conversation's last turn, from its last message on; none before any. */
export function lastTurn(items: readonly ChatItem[]): LastTurn | null {
  const at = items.findLastIndex((item) => item.kind === "user" && !item.pending);
  if (at < 0) return null;
  const message = items[at] as Extract<ChatItem, { kind: "user" }>;
  const answer = items.findLastIndex((item, i) => i > at && item.kind === "assistant" && !!item.text);
  return { message: message.id, answer: answer < 0 ? null : items[answer].id, resendable: !message.attachments?.length && !!message.text.trim() };
}

/**
 * The stored id of the user's last message, as the gateway counts their turns (`hermes_cli/gateway_chat_commands.py`):
 * not a notice, a hidden row or one a compression archived. A rewind names it.
 */
export function lastUserRow(rows: readonly TranscriptRow[]): number | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.role !== "user" || row.archived || typeof row.row_id !== "number" || !Number.isInteger(row.row_id)) continue;
    if (row.display_kind && row.display_kind !== "steer") continue;
    if (rowText(row).trimStart().startsWith("[System:")) continue;
    return row.row_id;
  }
  return null;
}

/** A rewound message's text, to send again; null when it was not text alone (`session_rules/turns.py`'s rule). */
export function resendText(content: unknown): string | null {
  const parts = typeof content === "string" ? [content] : Array.isArray(content) ? content : null;
  if (!parts) return null;
  let said = "";
  for (const part of parts) {
    if (typeof part === "string") said += part;
    else if (part && typeof part === "object" && ["text", "input_text", "output_text"].includes((part as { type?: unknown }).type as string)
      && Object.keys(part).every((key) => key === "type" || key === "text") && typeof (part as { text?: unknown }).text === "string") {
      said += (part as { text: string }).text;
    } else return null;
  }
  return said.trim() ? said : null;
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
  // A message waiting to be read is part of the turn it was sent in, until Hermes reads it.
  const startsTurn = (item: ChatItem) => item.kind === "user" && !item.steer;
  // The running turn starts at its own message: those read in it since do not end its first steps.
  const runningFrom = running ? items.findLastIndex((item) => item.kind === "user" && !item.steered) : items.length;
  let start = -1;
  for (let end = 0; end <= items.length; end++) {
    if (end < items.length && !startsTurn(items[end]!)) continue;
    if (start < 0) out.push(...items.slice(0, end));
    else {
      const user = items[start] as Extract<ChatItem, { kind: "user" }>;
      const turn = items.slice(start + 1, end);
      out.push(user);
      if (running && start >= runningFrom) out.push(...turn);
      else if (!turn.some((item) => item.kind === "tool")) out.push(...markAnswer(turn));
      else out.push(...foldTurn(user, turn, opened));
    }
    start = end;
  }
  return out;
}

// A finished turn shows the same objects for as long as its items stay the same, so a list keeps its rows as they are
// while another turn streams: one copy per item, and one work line per turn while it reads the same.
const answers = new WeakMap<ChatItem, ChatItem>();
const thoughtless = new WeakMap<ChatItem, ChatItem>();
const workLines = new WeakMap<ChatItem, WorkItem>();

function copyOf(cache: WeakMap<ChatItem, ChatItem>, item: ChatItem, make: () => ChatItem): ChatItem {
  let copy = cache.get(item);
  if (!copy) cache.set(item, (copy = make()));
  return copy;
}

const asAnswer = (item: Extract<ChatItem, { kind: "assistant" }>) => copyOf(answers, item, () => ({ ...item, answer: true }));

const answerIndex = (turn: readonly ChatItem[]) => turn.findLastIndex((item) => item.kind === "assistant" && !!item.text);

function markAnswer(turn: readonly ChatItem[]): ChatItem[] {
  const answer = answerIndex(turn);
  return turn.map((item, index) => (index === answer && item.kind === "assistant" ? asAnswer(item) : item));
}

function workLine(user: ChatItem, durationS: number | null, open: boolean): WorkItem {
  const kept = workLines.get(user);
  if (kept && kept.durationS === durationS && kept.open === open) return kept;
  const line: WorkItem = { id: `work:${user.id}`, kind: "work", durationS, open };
  workLines.set(user, line);
  return line;
}

function foldTurn(user: Extract<ChatItem, { kind: "user" }>, turn: readonly ChatItem[], opened: (id: string) => boolean): ShownItem[] {
  const answer = answerIndex(turn);
  const open = opened(`work:${user.id}`);
  const last = Math.max(...turn.map((item) => ("at" in item && item.at) || 0));
  const durationS = user.at && last >= user.at ? last - user.at : null;
  const out: ShownItem[] = [workLine(user, durationS, open)];
  turn.forEach((item, index) => {
    const isWork = item.kind === "tool" || (item.kind === "assistant" && index !== answer);
    if (isWork) {
      if (open) out.push(item);
    } else if (index === answer && !open && item.kind === "assistant" && item.reasoning) {
      // The answer's own thinking is work too: it shows with the steps.
      out.push(copyOf(thoughtless, item, () => ({ ...item, reasoning: "", answer: true })));
    } else {
      out.push(index === answer && item.kind === "assistant" ? asAnswer(item) : item);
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

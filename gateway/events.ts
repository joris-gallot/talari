// The gateway's events, decoded once where they arrive: each type with the fields Talari reads, checked and defaulted.
// Shapes: hermes-agent's tui_gateway/contracts/events.py and apps/shared/src/json-rpc-gateway.ts.
import { unbridged } from "./bridge";
import type { HermesEventName } from "./hermes-contract";
import { type ConnectionOperation, connectionOf } from "./connections";
import { controlsOf, type SessionControls } from "./controls";
import { compact, integer, isRecord, record, strings, text } from "./decode";
import { type DesktopPane, paneOf } from "./desktop-ui";
import { type Notice, noticeOf } from "./notices";
import { type SignIn, signInOf } from "./provider-auth";
import type { ApprovalChoice, ApprovalJob, HermesSkin, ReadyPayload, SessionInfo, Usage } from "./protocol";
import { type Reaction, reactionsOf } from "./reactions";
import { readyOf, sessionInfoOf, skinOf, usageOf } from "./results";
import { delegateTool, type Subagent, subagentsOfCall, type SubagentUpdate, subagentUpdate } from "./subagents";
import { parseTaskPlan, type TaskPlan } from "./tasks";
import { type DiffLine, diffLines, toolFailure, toolInput, toolOutput } from "./tool-output";
import { waitLine } from "./wait";

/**
 * Events the session authority's stream sends outside Hermes' generated contract: its prompts' controls and a replay it
 * could not make, which Hermes' own apps declare by hand (`apps/shared/src/gateway-events.ts`), and `session.updated`,
 * which they read by casting its name.
 */
type AuthorityEvent = "approval.request" | "approval.settled" | "clarify.request" | "clarify.settled" | "session.replay_gap" | "session.updated";

/** A notification's envelope (`method: "event"`), as it comes. */
export interface RawEvent {
  type?: unknown;
  session_id?: unknown;
  payload?: unknown;
  execution_generation?: unknown;
  replay_epoch?: unknown;
  seq?: unknown;
}

export type TurnStatus = "complete" | "error" | "interrupted";

/**
 * What a turn's final text is to the reply shown: `new`, its words; `reused`, already delivered; `previewed`, shown
 * as an interim, which it settles; `transformed`, rewritten after it streamed; `silent`, a wake the agent left unanswered.
 */
/** The side agents a slash command starts, apart from the turn. */
export type SideAgent = "background" | "btw";

export type FinalReply = "new" | "reused" | "previewed" | "transformed" | "silent";

export type GatewayEvent = {
  sessionId?: string;
  /** The envelope's execution generation, when it names one. */
  generation?: number;
  /** Its place among the session's events, numbered within `replayEpoch` (`session.events.since` reads on from it). */
  seq?: number;
  replayEpoch?: string;
} & (
  | { type: "gateway.ready"; ready: ReadyPayload }
  /** `submissionId`: the sender's id for its message; `automation`: a turn no one's message started (a card shows it). */
  | { type: "message.start"; turnId: string; userText: string; attachmentRefs: string[]; submissionId: string; automation: boolean }
  | { type: "message.delta"; turnId: string; text: string }
  | { type: "reasoning.delta"; turnId: string; text: string }
  /** A whole thought, from a provider that does not stream it. */
  | { type: "reasoning.available"; turnId: string; text: string }
  | { type: "message.interim"; turnId: string; text: string; alreadyStreamed: boolean }
  | {
      type: "message.complete";
      turnId: string;
      status: TurnStatus;
      text: string;
      error: string;
      answerRow: number | null;
      /** The stored row of the turn's own message. */
      messageRow: number | null;
      final: FinalReply;
      /** The turn's last thought, which a provider that does not stream sends here only. */
      reasoning: string;
      /** What went wrong besides the reply (`unsaved`: the store did not take it). */
      warning: string;
    }
  /** A queued message's admission settled before its turn started (`cancelled`...): it never ran. */
  | { type: "message.cancelled"; admissionId: string; outcome: string }
  /** `subagents`: a delegate_task call's, from its goals (none for another tool). */
  | { type: "tool.start"; toolId: string; name: string; detail: string; input: string; subagents: Subagent[] }
  /** The model is writing a call's arguments: only the tool's name is known (the bridge's, `tool_call`, for another). */
  | { type: "tool.generating"; name: string }
  | {
      type: "tool.complete";
      toolId: string;
      summary: string;
      durationS: number | null;
      input: string;
      output: string;
      failure: string | null;
      diff: DiffLine[];
      /** A delegate_task call's, as its result settles them, and the delegation it names. */
      subagents: Subagent[];
      delegationId: string;
    }
  /** The agent reacted to a message (Hermes' react_to_message tool): that row's reactions now, and its role. */
  | { type: "message.reaction"; row: number | null; role: "user" | "assistant"; reactions: Reaction[] }
  /** A running call's progress, as an MCP server reports it: `percent` from 0 to 100 when it knows its total. */
  | { type: "tool.progress"; toolId: string; percent: number | null; message: string }
  /** subagent.spawn_requested, .start, .thinking, .tool and .complete. */
  | { type: "subagent"; update: SubagentUpdate }
  /** `approvalKind`: what it asks (`schedule`...), `null` for a command; `jobs`: the tasks a schedule card lists. */
  | {
      type: "approval.request";
      promptId: string;
      promptGeneration?: number;
      command: string;
      description: string;
      choices: ApprovalChoice[];
      approvalKind: string | null;
      jobs: ApprovalJob[];
    }
  | { type: "approval.settled"; promptId: string }
  /** A manage_connections card opened (`request`), or one of its targets moved or it settled (`update`): the whole operation. */
  | { type: "connection.request" | "connection.update"; operation: ConnectionOperation }
  /** Hermes dropped these approvals (the turn stopped, the session closed): their prompt ids. */
  | { type: "approval.cancelled"; requestIds: string[] }
  /** A side agent's answer (`/background`, `/btw`), for the row its `taskId` started. */
  | { type: "side.complete"; side: SideAgent; taskId: string; text: string; question: string }
  /** Hermes let the live session go (idle, evicted): its conversation is resumed to go on. */
  | { type: "session.reclaimed" }
  | { type: "clarify.request"; promptId: string; promptGeneration?: number; question: string; choices: string[]; multiSelect: boolean }
  | { type: "clarify.settled"; promptId: string }
  | { type: "prompt.suggestion"; turnId: string; text: string }
  | { type: "session.title"; title: string | null }
  | { type: "session.info"; info: SessionInfo }
  /**
   * What became of a model or level picked during a turn, settled as it ended (`gateway/session_deferred_pick.py`):
   * `refused` (why, and the model kept), or `confirmation_required` (a guarded model: `confirm` applies it, and nothing
   * changed meanwhile). Other statuses report a change made elsewhere, which `session.info` shows.
   */
  | {
      type: "session.updated";
      operation: string;
      status: string;
      reason: string;
      detail: string;
      targetModel: string;
      targetProvider: string;
      /** The model the conversation keeps, and its provider. */
      model: string;
      provider: string;
      confirm: string;
      confirmMessage: string;
    }
  | { type: "session.usage"; usage: Usage | null }
  | { type: "todo.updated"; plan: TaskPlan | null }
  | { type: "model_catalog.changed" }
  /** The gateway's stored conversations moved: `profiles` names whose, `null` when it does not say (all of them). */
  | { type: "sessions.changed"; profiles: string[] | null }
  /** A profile's scheduled tasks moved (its cron/jobs.json); the event does not say whose. */
  | { type: "cron.changed" }
  /** A skill was installed or removed elsewhere: the commands a window can run may have moved. */
  | { type: "skills.changed" }
  /** A passing status line: `kind` says what of (`compacting`: Hermes compacts the context). */
  | { type: "status.update"; kind: string; text: string }
  /** Hermes' live status line for the running turn: the wait on the model it explains, `null` when none (or over). */
  | { type: "thinking.delta"; wait: string | null }
  /** A profile's skin moved; `profile` is `null` when the event names none (the socket's own profile's). */
  | { type: "skin.changed"; profile: string | null; skin: HermesSkin }
  | { type: "error"; message: string }
  /** The gateway withdrew a request it sent (answered elsewhere, timed out, the turn ended). */
  | { type: "request.cancel"; requestId: string }
  /** Hermes Desktop's focus_pane asked the window to show a pane (the model was told it showed). */
  | { type: "pane.reveal"; pane: DesktopPane }
  /** desktop_preview opened a web address or a file beside the conversation, or closed one (`url` empty: all of them). */
  | { type: "preview.open"; url: string }
  | { type: "preview.close"; url: string }
  /** A notice Hermes shows outside the messages, replacing the one of its key. */
  | { type: "notification.show"; notice: Notice }
  /** Withdraws the notice of `key`: for the session that sent it (`session`), or everywhere. */
  | { type: "notification.clear"; key: string; scope: "session" | "all" }
  /** Hermes' background review of the last turn saved something (its memory, a skill): what, in its words. */
  | { type: "review.summary"; text: string }
  /** An agent's sign-in to a provider expired, could not be checked, or came back. */
  | { type: "provider.auth.changed"; signIn: SignIn }
  /** The session's goal, loop or heartbeat changed: all three as they are now. */
  | { type: "session.control.update"; controls: SessionControls }
  /** The gateway dropped this socket's subscription to the session (its backlog overflowed): nothing more comes of it. */
  | { type: "session.replay_gap" }
  /** Any other type: Talari reads none of its fields. */
  | { type: "other"; name: string }
);

export type GatewayEventType = GatewayEvent["type"];

const approvalChoices: readonly ApprovalChoice[] = ["once", "session", "always", "deny"];
const noSubagents = { subagents: [] as Subagent[], delegationId: "" };

// Hermes computes it when the server sent a total (`tools/context.py`, `tool_progress_payload`); older ones send the total only.
function percentOf(p: Record<string, unknown>): number | null {
  const finite = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
  const total = finite(p.total);
  const percent = finite(p.percent) ?? (total && total > 0 ? ((finite(p.progress) ?? 0) / total) * 100 : null);
  return percent === null ? null : Math.max(0, Math.min(100, percent));
}

const finalOf = (p: Record<string, unknown>): FinalReply =>
  p.silent === true ? "silent" : p.response_reused === true ? "reused" : p.response_transformed === true ? "transformed" : p.response_previewed === true ? "previewed" : "new";

/** The event `raw` carries, with what its type does not hold dropped. */
export function decodeEvent(raw: RawEvent): GatewayEvent {
  const p = record(raw.payload);
  const envelope = {
    ...(typeof raw.session_id === "string" && raw.session_id ? { sessionId: raw.session_id } : {}),
    ...(typeof raw.execution_generation === "number" ? { generation: raw.execution_generation } : {}),
    ...(typeof raw.seq === "number" && typeof raw.replay_epoch === "string" ? { seq: raw.seq, replayEpoch: raw.replay_epoch } : {}),
  };
  const turnId = text(p.turn_id);
  // A prompt names the generation it waits in; the envelope's otherwise.
  const promptGeneration = typeof p.execution_generation === "number" ? p.execution_generation : envelope.generation;
  const at = (generation: number | undefined) => (generation === undefined ? {} : { promptGeneration: generation });
  // Typed by Hermes' contract, so a case for an event it no longer sends does not compile.
  const type = text(raw.type) as HermesEventName | AuthorityEvent;
  // Broadcasts name their session in the payload.
  const named = envelope.sessionId ?? text(p.session_id);
  const broadcast = named ? { ...envelope, sessionId: named } : envelope;
  switch (type) {
    case "gateway.ready":
      return { ...envelope, type, ready: compact(readyOf(p)) };
    case "message.start":
      return {
        ...envelope,
        type,
        turnId,
        userText: text(p.user_text),
        attachmentRefs: strings(p.user_attachment_refs),
        submissionId: text(p.user_submission_id),
        automation: !!text(p.display_kind),
      };
    case "message.delta":
    case "reasoning.delta":
    case "reasoning.available":
      return { ...envelope, type, turnId, text: text(p.text) };
    case "message.interim":
      return { ...envelope, type, turnId, text: text(p.text), alreadyStreamed: !!p.already_streamed };
    case "message.complete":
      // A queued message settled before its turn: no turn ended, the one running goes on. A turn's own end, also named
      // by its admission when the session authority runs it, always says its status.
      if (!turnId && p.status === undefined && typeof p.admission_id === "string" && typeof p.outcome === "string") {
        return { ...envelope, type: "message.cancelled", admissionId: p.admission_id, outcome: p.outcome };
      }
      return {
        ...envelope,
        type,
        turnId,
        status: p.status === "error" || p.status === "interrupted" ? p.status : "complete",
        // A failed turn's text is why it failed (the session authority sends no `error`), unless a reply was cut short.
        text: p.status === "error" && p.partial !== true ? "" : text(p.text),
        error: p.status === "error" ? (p.partial === true ? text(p.error) : text(p.text) || text(p.error)) || "The turn failed." : text(p.error),
        answerRow: integer(record(p.persisted_turn).final_assistant_row_id),
        messageRow: integer(record(p.persisted_turn).user_row_id),
        final: finalOf(p),
        reasoning: text(p.reasoning),
        warning: text(p.warning),
      };
    case "message.reaction":
      return { ...envelope, type, row: integer(p.row_id), role: p.role === "assistant" ? "assistant" : "user", reactions: reactionsOf(p.reactions) };
    case "tool.start": {
      const call = unbridged(text(p.name), record(p.args));
      const { subagents } = call.name === delegateTool ? subagentsOfCall(call.args) : noSubagents;
      // The text Hermes wrote of the arguments is the bridge's, when it ran another tool.
      const argsText = call.name === text(p.name) ? text(p.args_text) : "";
      return { ...envelope, type, toolId: text(p.tool_id), name: call.name, detail: text(p.preview) || text(p.context), input: toolInput(call.args, argsText), subagents };
    }
    case "tool.generating":
      return { ...envelope, type, name: text(p.name) };
    case "tool.complete": {
      const call = unbridged(text(p.name), record(p.args));
      const { subagents, delegationId } = call.name === delegateTool ? subagentsOfCall(call.args, p.result) : noSubagents;
      return {
        ...envelope,
        type,
        toolId: text(p.tool_id),
        summary: text(p.summary),
        durationS: typeof p.duration_s === "number" ? p.duration_s : null,
        input: toolInput(call.args),
        output: toolOutput(p.result, text(p.result_text)),
        failure: toolFailure(call.name, p.result),
        diff: diffLines(text(p.inline_diff)),
        subagents,
        delegationId,
      };
    }
    case "tool.progress":
      return { ...envelope, type, toolId: text(p.tool_id), percent: percentOf(p), message: text(p.message).trim() };
    case "subagent.spawn_requested":
    case "subagent.start":
    case "subagent.thinking":
    case "subagent.tool":
    case "subagent.complete": {
      const update = subagentUpdate(type, p);
      return update ? { ...envelope, type: "subagent", update } : { ...envelope, type: "other", name: type };
    }
    case "approval.request": {
      const offered = strings(p.choices).filter((c): c is ApprovalChoice => approvalChoices.includes(c as ApprovalChoice));
      return {
        ...envelope,
        type,
        promptId: text(p.prompt_id),
        ...at(promptGeneration),
        command: text(p.command),
        description: text(p.description),
        choices: offered.length ? offered : ["once", "deny"],
        approvalKind: text(p.approval_kind) || null,
        jobs: (Array.isArray(p.jobs) ? p.jobs : []).flatMap((raw): ApprovalJob[] => {
          const job = record(raw);
          const index = integer(job.index);
          return index === null ? [] : [{ index, name: text(job.name), summary: text(job.summary) }];
        }),
      };
    }
    case "clarify.request": {
      const choices = strings(p.choices).filter((c) => !!c.trim());
      return {
        ...envelope,
        type,
        promptId: text(p.prompt_id),
        ...at(promptGeneration),
        question: text(p.question),
        choices,
        multiSelect: p.multi_select === true && choices.length > 0,
      };
    }
    case "connection.request":
    case "connection.update": {
      const operation = connectionOf(p);
      return operation ? { ...envelope, type, operation } : { ...envelope, type: "other", name: type };
    }
    case "approval.settled":
    case "clarify.settled":
      return { ...envelope, type, promptId: text(p.prompt_id) };
    case "approval.cancelled":
      return { ...broadcast, type, requestIds: strings(p.request_ids) };
    case "session.reclaimed":
      return { ...broadcast, type };
    case "background.complete":
    case "btw.complete":
      return { ...envelope, type: "side.complete", side: type === "btw.complete" ? "btw" : "background", taskId: text(p.task_id), text: text(p.text), question: text(p.question) };
    case "prompt.suggestion":
      return { ...envelope, type, turnId, text: text(p.text) };
    case "session.title":
      return { ...envelope, type, title: typeof p.title === "string" ? p.title : null };
    case "session.updated":
      return {
        ...broadcast,
        type,
        operation: text(p.operation),
        status: text(p.status),
        reason: text(p.reason),
        detail: text(p.detail),
        targetModel: text(p.target_model) || text(record(p.payload).model),
        targetProvider: text(p.target_provider) || text(record(p.payload).provider),
        model: text(p.model) || text(p.committed_model),
        provider: text(p.provider) || text(p.committed_provider),
        confirm: text(p.confirm),
        confirmMessage: text(p.confirm_message),
      };
    case "session.info":
      return { ...envelope, type, info: compact(sessionInfoOf(p)) };
    case "session.usage":
      return { ...envelope, type, usage: isRecord(p.usage) ? compact(usageOf(p.usage)) : null };
    case "todo.updated":
      return { ...envelope, type, plan: parseTaskPlan(p) };
    case "model_catalog.changed":
    case "cron.changed":
    case "skills.changed":
    case "session.replay_gap":
      return { ...envelope, type };
    case "thinking.delta":
      return { ...envelope, type, wait: waitLine(text(p.text)) };
    case "status.update":
      return { ...envelope, type, kind: text(p.kind), text: text(p.text) };
    case "sessions.changed": {
      const named = [...strings(p.profiles), ...(Array.isArray(p.changes) ? p.changes.map((change) => text(record(change).profile)) : [])].filter(Boolean);
      return { ...envelope, type, profiles: p.full_refresh === true || !named.length ? null : [...new Set(named)] };
    }
    case "skin.changed":
      return { ...envelope, type, profile: text(p.profile) || null, skin: compact(skinOf(p)) };
    case "error":
      return { ...envelope, type, message: text(p.message) };
    case "request.cancel":
      return { ...envelope, type, requestId: text(p.id) };
    case "pane.reveal": {
      const pane = paneOf(p.pane);
      return pane ? { ...envelope, type, pane } : { ...envelope, type: "other", name: type };
    }
    case "notification.show": {
      const notice = noticeOf(p);
      return notice ? { ...envelope, type, notice } : { ...envelope, type: "other", name: type };
    }
    case "notification.clear":
      return { ...envelope, type, key: text(p.key), scope: p.scope === "session" ? "session" : "all" };
    case "review.summary":
      return { ...envelope, type, text: text(p.text) };
    case "provider.auth.changed": {
      const signIn = signInOf(p);
      return signIn ? { ...envelope, type, signIn } : { ...envelope, type: "other", name: type };
    }
    case "session.control.update": {
      const controls = controlsOf(p.control);
      return controls ? { ...envelope, type, controls } : { ...envelope, type: "other", name: type };
    }
    case "preview.open":
    case "preview.close":
      return { ...envelope, type, url: text(p.url) };
    default:
      return { ...envelope, type: "other", name: type };
  }
}

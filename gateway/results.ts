// Each request's result as Talari reads it, decoded once as it arrives (`GatewayClient`): a field of another type than
// its own is left out, and an answer without what the request is for is refused as `malformed`. A result typed
// `unknown` in `RpcMethods` goes through as sent: the module that reads it decodes it (`inboxRunsOf`, `profileRows`...).
import {
  compact,
  isRecord,
  nullableBoolean,
  nullableNumber,
  nullableText,
  optionalBoolean,
  optionalInteger,
  optionalNumber,
  optionalStringRecord,
  optionalStrings,
  optionalText,
  record,
  records,
  text,
} from "./decode";
import { malformed } from "./errors";
import type {
  AdmissionStatus,
  AttachedFile,
  AttachedImage,
  HermesSkin,
  MutationReceipt,
  PendingPrompt,
  ProfileAsset,
  ProfileConfigured,
  ProfileCreated,
  ProfileDescription,
  ReadyPayload,
  RpcMethod,
  RpcResult,
  SessionInfo,
  SessionSnapshot,
  StoredToolCall,
  TranscriptRow,
  Usage,
} from "./protocol";
import type { CommandsCatalog, SlashCompletions } from "./slash";
import type { PathCompletions } from "./workdir";

/** A session's usage, each count a finite number. */
export function usageOf(raw: unknown): Usage {
  const u = record(raw);
  return {
    input: optionalNumber(u.input),
    output: optionalNumber(u.output),
    reasoning: optionalNumber(u.reasoning),
    total: optionalNumber(u.total),
    calls: optionalNumber(u.calls),
    context_used: nullableNumber(u.context_used),
    context_max: nullableNumber(u.context_max),
    context_percent: nullableNumber(u.context_percent),
    cache_hit_pct: nullableNumber(u.cache_hit_pct),
    cost_usd: nullableNumber(u.cost_usd),
    cost_status: nullableText(u.cost_status),
  };
}

/** A session's live policy and usage: the snapshot's `info`, and the `session.info` event's payload. */
export function sessionInfoOf(raw: unknown): SessionInfo {
  const info = record(raw);
  return {
    title: nullableText(info.title),
    model: nullableText(info.model),
    provider: nullableText(info.provider),
    reasoning_effort: nullableText(info.reasoning_effort),
    usage: info.usage === null ? null : isRecord(info.usage) ? usageOf(info.usage) : undefined,
    cwd: nullableText(info.cwd),
    branch: nullableText(info.branch),
    running: optionalBoolean(info.running),
    pending: info.pending,
    queue_held: optionalBoolean(info.queue_held),
  };
}

function storedCallOf(raw: Record<string, unknown>): StoredToolCall {
  const fn = isRecord(raw.function) ? { name: optionalText(raw.function.name), arguments: optionalText(raw.function.arguments) } : undefined;
  return { id: optionalText(raw.id), function: fn };
}

/** A stored message row; `null` for one without a role, which no shape has. */
function rowOf(raw: Record<string, unknown>): TranscriptRow | null {
  if (typeof raw.role !== "string") return null;
  return {
    role: raw.role,
    text: nullableText(raw.text),
    content: raw.content,
    display_content: nullableText(raw.display_content),
    display_kind: nullableText(raw.display_kind),
    row_id: typeof raw.row_id === "string" ? raw.row_id : optionalNumber(raw.row_id),
    archived: optionalBoolean(raw.archived),
    timestamp: nullableNumber(raw.timestamp),
    name: nullableText(raw.name),
    tool_name: nullableText(raw.tool_name),
    tool_call_id: nullableText(raw.tool_call_id),
    tool_calls: raw.tool_calls === null ? null : Array.isArray(raw.tool_calls) ? records(raw.tool_calls).map(storedCallOf) : undefined,
    context: nullableText(raw.context),
    args: raw.args === null ? null : isRecord(raw.args) ? raw.args : undefined,
    reasoning: nullableText(raw.reasoning),
    reasoning_content: nullableText(raw.reasoning_content),
    display_reasoning: nullableText(raw.display_reasoning),
    display_metadata: raw.display_metadata,
  };
}

/** The rows of a stored transcript, those that are not rows left out. */
export const transcriptRowsOf = (raw: unknown): TranscriptRow[] => records(raw).flatMap((row) => rowOf(row) ?? []);

/** What `session.resume` and `session.create` answer; refused without the live id every later request names. */
export function snapshotOf(raw: unknown): SessionSnapshot {
  const s = record(raw);
  const session_id = text(s.session_id);
  if (!session_id) throw malformed("The gateway did not send the conversation.");
  const { running: _running, pending: _pending, queue_held: _held, ...info } = sessionInfoOf(s.info);
  const inflight = record(s.inflight);
  return {
    session_id,
    stored_session_id: nullableText(s.stored_session_id),
    messages: Array.isArray(s.messages) ? transcriptRowsOf(s.messages) : undefined,
    running: nullableBoolean(s.running),
    execution_generation: optionalInteger(s.execution_generation),
    info: isRecord(s.info) ? info : undefined,
    // Kept whole: each is read as the `*.request` event it stands for (`withPrompts`).
    prompts: Array.isArray(s.prompts) ? records(s.prompts).filter(isPendingPrompt) : undefined,
    // Read as the `connection.request` it stands for.
    pending_connection: isRecord(s.pending_connection) ? s.pending_connection : undefined,
    subscription_id: optionalText(s.subscription_id),
    replay_epoch: optionalText(s.replay_epoch),
    last_sequence: optionalInteger(s.last_sequence),
    todo_state: s.todo_state,
    inflight:
      s.inflight === null
        ? null
        : isRecord(s.inflight)
          ? {
              user: optionalText(inflight.user),
              assistant: optionalText(inflight.assistant),
              streaming: optionalBoolean(inflight.streaming),
              error: nullableText(inflight.error),
              status: nullableText(inflight.status),
            }
          : undefined,
    open_requests: s.open_requests === null ? null : Array.isArray(s.open_requests) ? records(s.open_requests) : undefined,
    pending: s.pending,
    queue_held: nullableBoolean(s.queue_held),
  };
}

const isPendingPrompt = (p: Record<string, unknown>): p is PendingPrompt & Record<string, unknown> =>
  (p.kind === "approval" || p.kind === "clarify") && !!text(p.prompt_id);

/**
 * Where a message sent stands. Never refused: the gateway may have taken it, and a refusal would offer to send it
 * again. A state Talari does not know reads as none of its own, as a message admitted.
 */
function admissionOf(raw: unknown): AdmissionStatus {
  const a = record(raw);
  return { admission_id: optionalText(a.admission_id), status: text(a.status) as AdmissionStatus["status"], execution_generation: nullableNumber(a.execution_generation) };
}

function receiptOf(raw: unknown): MutationReceipt {
  const r = record(raw);
  return {
    status: optionalText(r.status),
    rewound_count: optionalInteger(r.rewound_count),
    target_message: r.target_message === null ? null : isRecord(r.target_message) ? { content: r.target_message.content } : undefined,
    branched_session_id: optionalText(r.branched_session_id),
    copied_messages: optionalInteger(r.copied_messages),
    confirm: optionalText(r.confirm),
    confirm_message: nullableText(r.confirm_message),
    target_model: nullableText(r.target_model),
  };
}

const completionItems = (raw: unknown) =>
  records(raw)
    .filter((item) => typeof item.text === "string")
    .map((item) => ({ text: item.text as string, display: optionalText(item.display), meta: optionalText(item.meta), kind: nullableText(item.kind) }));

function slashCompletionsOf(raw: unknown): SlashCompletions {
  const r = record(raw);
  return { items: completionItems(r.items), replace_from: nullableNumber(r.replace_from) };
}

function pathCompletionsOf(raw: unknown): PathCompletions {
  return { items: completionItems(record(raw).items).map(({ kind: _kind, ...item }) => item) };
}

function catalogOf(raw: unknown): CommandsCatalog {
  const commands = record(record(raw).commands);
  return {
    commands: Object.fromEntries(
      Object.entries(commands).map(([name, meta]) => [name, isRecord(meta) ? { desktop: nullableText(meta.desktop), slash_exec: nullableBoolean(meta.slash_exec) } : null]),
    ),
  };
}

const named = (raw: unknown) => records(raw).filter((entry) => !!text(entry.name));

/** What the profile editor shows; entries without a name are left out, one without `enabled` reads as off. */
function descriptionOf(raw: unknown): ProfileDescription {
  const d = record(raw);
  return {
    name: text(d.name),
    description: optionalText(d.description),
    soul: optionalText(d.soul),
    skills: Array.isArray(d.skills) ? named(d.skills).map((s) => ({ name: text(s.name), enabled: s.enabled === true })) : undefined,
    toolsets: Array.isArray(d.toolsets)
      ? named(d.toolsets).map((t) => ({ name: text(t.name), label: optionalText(t.label), description: optionalText(t.description), tool_count: optionalInteger(t.tool_count), enabled: t.enabled === true }))
      : undefined,
    toolsets_pinned: optionalBoolean(d.toolsets_pinned),
    mcp_servers: Array.isArray(d.mcp_servers) ? named(d.mcp_servers).map((m) => ({ name: text(m.name), enabled: m.enabled === true, transport: optionalText(m.transport) })) : undefined,
  };
}

function configuredOf(raw: unknown): ProfileConfigured {
  const c = record(raw);
  const applied = record(c.applied);
  return {
    ok: c.ok === true,
    applied: {
      ui_meta: nullableBoolean(applied.ui_meta),
      ui_meta_conflicts: applied.ui_meta_conflicts === null ? null : isRecord(applied.ui_meta_conflicts) ? applied.ui_meta_conflicts : undefined,
      soul: nullableBoolean(applied.soul),
      description: nullableBoolean(applied.description),
      model: nullableBoolean(applied.model),
      toolsets: nullableBoolean(applied.toolsets),
      mcp_servers: nullableBoolean(applied.mcp_servers),
      skills: nullableBoolean(applied.skills),
    },
    confirm_required: nullableBoolean(c.confirm_required),
    confirm_message: nullableText(c.confirm_message),
  };
}

function createdOf(raw: unknown): ProfileCreated {
  const c = record(raw);
  return { ok: c.ok === true, name: text(c.name), warnings: optionalStrings(c.warnings) };
}

function assetOf(raw: unknown): ProfileAsset {
  const a = record(raw);
  return { found: a.found === true, data: nullableText(a.data) };
}

function attachedImageOf(raw: unknown): AttachedImage {
  const a = record(raw);
  return { attached: a.attached === true, path: nullableText(a.path), mime: nullableText(a.mime), message: nullableText(a.message) };
}

function attachedFileOf(raw: unknown): AttachedFile {
  const a = record(raw);
  return { attached: a.attached === true, name: optionalText(a.name), path: optionalText(a.path), ref_text: optionalText(a.ref_text) };
}

/** A Hermes skin's fields, its palettes keeping only colors given as strings. */
export function skinOf(raw: unknown): HermesSkin {
  const s = record(raw);
  return {
    name: optionalText(s.name),
    colors: optionalStringRecord(s.colors),
    light_colors: optionalStringRecord(s.light_colors),
    dark_colors: optionalStringRecord(s.dark_colors),
    customCSS: optionalText(s.customCSS),
    profile: optionalText(s.profile),
  };
}

/** `gateway.ready`'s payload: the skins only of profiles named. */
export function readyOf(raw: unknown): ReadyPayload {
  const r = record(raw);
  const skins = record(r.profile_skins);
  return {
    heartbeat: optionalBoolean(r.heartbeat),
    resumed_handshake: optionalBoolean(r.resumed_handshake),
    skin_profile: nullableText(r.skin_profile),
    replay_epoch: nullableText(r.replay_epoch),
    skin: isRecord(r.skin) ? skinOf(r.skin) : undefined,
    profile_skins: isRecord(r.profile_skins) ? Object.fromEntries(Object.entries(skins).filter(([, skin]) => isRecord(skin)).map(([name, skin]) => [name, skinOf(skin)])) : undefined,
  };
}

const asSent = (raw: unknown) => raw;

/** Each method's decoder: a method added to `RpcMethods` does not compile until it has one. */
export const rpcResults: { [M in RpcMethod]: (raw: unknown) => RpcResult<M> } = {
  "client.hello": asSent,
  "client.capabilities": asSent,
  "gateway.ping": asSent,
  "session.create": snapshotOf,
  "complete.path": pathCompletionsOf,
  "complete.slash": slashCompletionsOf,
  "commands.catalog": catalogOf,
  "slash.exec": asSent,
  "command.dispatch": asSent,
  "config.get": (raw) => ({ cwd: nullableText(record(raw).cwd), branch: nullableText(record(raw).branch) }),
  "session.resume": snapshotOf,
  "session.events.since": (raw) => {
    const r = record(raw);
    if (!Array.isArray(r.events)) throw malformed("The gateway did not send the conversation's events.");
    return { events: records(r.events), truncated: r.truncated === true, snapshot_required: r.snapshot_required === true, more: r.more === true };
  },
  "session.detach": asSent,
  "session.interrupt": asSent,
  "session.steer": (raw) => ({ status: text(record(raw).status), delivered: nullableBoolean(record(raw).delivered) }),
  "session.mutate": receiptOf,
  "prompt.history.list": asSent,
  "prompt.history.add": (raw) => ({ ok: optionalBoolean(record(raw).ok), remembered: optionalBoolean(record(raw).remembered) }),
  "session.context_breakdown": asSent,
  "process.list": asSent,
  "rollback.session_diff": asSent,
  "provider.auth.status": asSent,
  "provider.auth.refresh": asSent,
  "session.control.read": asSent,
  "session.control": asSent,
  "rollback.file_history": asSent,
  "rollback.file_restore": asSent,
  "process.kill": asSent,
  "subagent.interrupt": (raw) => ({ found: optionalBoolean(record(raw).found) }),
  "subagent.steer": asSent,
  "subagent.tail": (raw) => ({ available: optionalBoolean(record(raw).available), text: optionalText(record(raw).text), truncated: optionalBoolean(record(raw).truncated) }),
  "message.react": (raw) => ({ row_id: optionalInteger(record(raw).row_id), reactions: record(raw).reactions }),
  "prompt.background": (raw) => ({ task_id: optionalText(record(raw).task_id) }),
  "prompt.btw": (raw) => ({ task_id: optionalText(record(raw).task_id) }),
  "prompt.resolve_unknown": admissionOf,
  "prompt.submit": admissionOf,
  "prompt.cancel": admissionOf,
  "prompt.steer_queued": admissionOf,
  "prompt.send_queued_next": admissionOf,
  "prompt.resume_queue": asSent,
  "approval.respond": asSent,
  "clarify.respond": (raw) => (isRecord(raw) ? { status: optionalText(raw.status) } : null),
  "connection.respond": (raw) => ({ settled: record(raw).settled === true }),
  "image.attach_bytes": attachedImageOf,
  "image.detach": asSent,
  "file.attach": attachedFileOf,
  "inbox.list": asSent,
  "inbox.read": asSent,
  "profiles.list": asSent,
  "profiles.create": createdOf,
  "profiles.describe": descriptionOf,
  "profiles.configure": configuredOf,
  "profiles.get_asset": assetOf,
  "profiles.set_asset": asSent,
};

/** `raw`, the gateway's answer to `method`, as Talari reads it; throws `malformed` for one it cannot. */
export const resultOf = <M extends RpcMethod>(method: M, raw: unknown): RpcResult<M> => compact(rpcResults[method](raw));

// The subset of the Hermes gateway protocol (`hermes-gateway-v1`, JSON-RPC 2.0 over a WebSocket) Talari speaks.
// Shapes follow hermes-agent's contract; only the fields Talari reads are typed, and hermes-contract.test.ts checks them.
import type { Profile } from "./agent";
import type { ConnectionAnswer } from "./connections";
import type { RawEvent } from "./events";
import type { CommandsCatalog, SlashCompletions } from "./slash";
import type { PathCompletions } from "./workdir";

export interface ReadyPayload {
  heartbeat?: boolean;
  resumed_handshake?: boolean;
  /** The profile the socket serves, on a gateway that serves several (`skin_profile`). */
  skin_profile?: string | null;
  /** The skin of the profile the socket serves; `{}` when the gateway could not read it. */
  skin?: HermesSkin | Record<string, never>;
  /** The skins of the other profiles, by profile, those not on the stock skin only. */
  profile_skins?: Record<string, HermesSkin>;
  /** The gateway process's numbering of events: every socket to one Hermes gets the same, until it restarts. */
  replay_epoch?: string | null;
}

/**
 * A Hermes skin as the gateway resolves it (`tui_gateway/change_watcher.py`'s `skin_payload`), the fields Talari reads.
 * `colors` is the skin's palette; `light_colors` and `dark_colors` lay over it for the other polarity.
 */
export interface HermesSkin {
  name?: string;
  colors?: Record<string, string>;
  light_colors?: Record<string, string>;
  dark_colors?: Record<string, string>;
  /** CSS for the Hermes app's pages: Talari has none to apply it to. */
  customCSS?: string;
  /** The profile it is the skin of, on events sent to a socket that serves every profile. */
  profile?: string;
}

/** A row of `profiles.list`: one Hermes profile of the gateway, its own agent with its own conversations. */
export interface ProfileRow {
  name: string;
  is_default?: boolean;
  /** Its name as shown; the default profile's is the machine's when it has none of its own and no title. */
  display_name?: string;
  description?: string;
  /** What clients keep on it; `hermes-bots.title` is the name the Hermes app gives the agent. */
  ui_meta?: { "hermes-bots"?: ({ title?: unknown } & Record<string, unknown>) | null } | null;
  /** Each `ui_meta` key's revision, which a write of it names (`profiles.configure`). */
  ui_meta_revisions?: Record<string, number>;
  model?: string | null;
  provider?: string | null;
  has_avatar?: boolean;
}

/** `profiles.create`: the profile made, under the id it was asked for. */
export interface ProfileCreated {
  ok: boolean;
  name: string;
  warnings?: string[];
}

/** `profiles.configure`: which of the sections sent were written; a guarded model asks to be confirmed and writes nothing. */
export interface ProfileConfigured {
  ok: boolean;
  applied: {
    ui_meta?: boolean | null;
    ui_meta_conflicts?: Record<string, unknown> | null;
    soul?: boolean | null;
    description?: boolean | null;
    model?: boolean | null;
    toolsets?: boolean | null;
    mcp_servers?: boolean | null;
    skills?: boolean | null;
  };
  confirm_required?: boolean | null;
  confirm_message?: string | null;
}

/** `profiles.describe` (tui_gateway/contracts): what the profile editor shows. */
export interface ProfileDescription {
  name: string;
  description?: string;
  soul?: string;
  skills?: ProfileSkill[];
  /** The toolsets `hermes tools` offers for the CLI, which the gateway's sessions use; default-off ones only when on. */
  toolsets?: ProfileToolset[];
  /** Whether the profile has its own selection (`platform_toolsets.cli`), else Hermes' defaults. */
  toolsets_pinned?: boolean;
  mcp_servers?: ProfileMcpServer[];
}

/** A skill installed in a profile, on unless listed in its `skills.disabled`. */
export interface ProfileSkill {
  name: string;
  enabled: boolean;
}

/** A toolset: its id, a label that starts with an emoji ("🔍 Web Search & Scraping"), its tools in a few words. */
export interface ProfileToolset {
  name: string;
  label?: string;
  description?: string;
  tool_count?: number;
  enabled: boolean;
}

/** An MCP server of the profile's config: `stdio`, else the transport of its URL (`http` by default). */
export interface ProfileMcpServer {
  name: string;
  enabled: boolean;
  transport?: string;
}

/** `profiles.get_asset`: the profile's picture as a data URL; an absent one is `found: false`. */
export interface ProfileAsset {
  found: boolean;
  data?: string | null;
}

/** A row of the Webapp's `GET /api/profiles/sessions` or `GET /api/sessions` (times in epoch seconds). */
export interface SessionSummary {
  id: string;
  /** The profile that stores it; absent from a gateway that lists one profile only. */
  profile?: Profile | null;
  title?: string | null;
  preview?: string | null;
  started_at?: number | null;
  last_active?: number | null;
  message_count?: number;
  archived?: boolean;
  /** Pinned above the dated groups, on every device: Hermes keeps one pin for them all. */
  pinned?: boolean;
  /** Whether a reply came after it was last read, on any device: Hermes keeps one read mark for them all. */
  unread?: boolean;
  /** When it was last read (epoch seconds), `0` once marked unread, `null` when it never was: then it is never unread. */
  last_read_at?: number | null;
}

export interface SessionListResult {
  sessions: SessionSummary[];
  /** How many rows the same filters match, across every page. */
  total: number;
  /** The profiles `GET /api/profiles/sessions` could not read: none of their rows are in it. */
  errors?: { profile?: string | null; error?: string }[];
}

/** A hit of `GET /api/sessions/search`; `session_id` is the live tip of the matched lineage, the id to resume. */
export interface SessionSearchHit {
  session_id: string;
  title?: string | null;
  preview?: string | null;
  /** The matched text, its terms between `>>>` and `<<<`. */
  snippet: string;
  last_active?: number | null;
  session_started?: number | null;
  archived?: boolean;
}

export interface SessionSearchResult {
  results: SessionSearchHit[];
}

/** `GET /api/sessions/{id}/mutation-snapshot`: the counters a rename, archive or delete is fenced on. */
export interface SessionMutationSnapshot {
  exists: boolean;
  runtime_revision: number;
  runtime_generation: number | null;
}

/** What a fenced session write carries, from its snapshot. */
export interface SessionMutationIdentity {
  request_id: string;
  expected_revision: number;
  expected_generation?: number;
}

/**
 * A stored message row of a snapshot or a transcript page. Gateways answer it in one of two shapes: projected for
 * display (`text`, and `name` and `context` on tool rows), or as stored (`content`, `tool_name`, and the calls on the
 * assistant row before), which recent gateways send in `session.resume`.
 */
export interface TranscriptRow {
  role: string;
  text?: string | null;
  content?: unknown;
  display_content?: string | null;
  display_kind?: string | null;
  row_id?: string | number;
  /** Folded away by a compression: shown in the history, no longer a turn of the conversation. */
  archived?: boolean;
  /** When the row was stored, in Unix seconds. */
  timestamp?: number | null;
  name?: string | null;
  tool_name?: string | null;
  tool_call_id?: string | null;
  tool_calls?: StoredToolCall[] | null;
  context?: string | null;
  args?: Record<string, unknown> | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  display_reasoning?: string | null;
  /** What Hermes shows of the row besides its text (its `reactions`...): an object, or its JSON. */
  display_metadata?: unknown;
}

/** A call an assistant row made, as stored: `arguments` is JSON text. */
export interface StoredToolCall {
  id?: string;
  function?: { name?: string; arguments?: string };
}

/** What a `session.mutate` rewind answers: how many rows it dropped, and the user's message it dropped from. */
export interface RewindReceipt {
  status?: string;
  rewound_count?: number;
  target_message?: { content?: unknown } | null;
}

/** What a `session.mutate` branch answers: the new conversation's stored id, and how many rows it took. */
export interface BranchReceipt {
  status?: string;
  branched_session_id?: string;
  copied_messages?: number;
}

/** What `session.create` and `session.resume` answer. */
/** What `session.events.since` answers: the events in order, unless the window no longer holds them all. */
export interface EventsReplay {
  /** Each event's envelope, as a notification carries it (gateway/events.ts decodes them). */
  events: RawEvent[];
  /** Older events were dropped, the session must be read whole again, or newer ones did not fit: not all that was missed. */
  truncated: boolean;
  snapshot_required: boolean;
  more?: boolean | null;
}

export interface SessionSnapshot {
  /** The live id: prompts and interrupts go to it. */
  session_id: string;
  /** The stored id: lists and resumes use it. */
  stored_session_id?: string | null;
  messages?: TranscriptRow[];
  running?: boolean | null;
  execution_generation?: number;
  /** Whether a turn runs and its queue are the snapshot's own fields, not its `info`'s. */
  info?: Omit<SessionInfo, "running" | "pending" | "queue_held">;
  /** Approvals and questions still waiting for the user, as their `*.request` events carried them. */
  prompts?: PendingPrompt[];
  /** The manage_connections card still open, as its `connection.request` carried it. */
  pending_connection?: unknown;
  /** This connection's subscription to the session (canonical gateways), which `session.detach` drops. */
  subscription_id?: string;
  /** Where the session's events are numbered from, and the last one the snapshot holds: `session.events.since` reads on from it. */
  replay_epoch?: string;
  last_sequence?: number;
  /** The last plan of the session's todo tool, `{todos, revision}` as `todo.updated` carries it (gateway/tasks.ts). */
  todo_state?: unknown;
  /**
   * The turn its owner holds, from gateways before the session authority: running (the message that started it and
   * every word of its reply so far), or failed out of sight (`error`). The authority's snapshot has none.
   */
  inflight?: { user?: string; assistant?: string; streaming?: boolean; error?: string | null; status?: string | null } | null;
  /** The gateway's requests to its windows still unanswered (a sudo password, a secret): the window delivers them again. */
  open_requests?: { id?: unknown; method?: unknown; params?: unknown }[] | null;
  /** The messages admitted and not settled, as the session authority lists them (read by `lostTurnOf` and `queuedOf`). */
  pending?: unknown;
  /** A Stop holds the queued messages until `prompt.resume_queue`. */
  queue_held?: boolean | null;
}

/** The session's live policy and usage: the snapshot's `info`, and the `session.info` event's payload. */
export interface SessionInfo {
  title?: string | null;
  model?: string | null;
  provider?: string | null;
  /** The level the session thinks at (`none`: thinking off); unset means the model's default. */
  reasoning_effort?: string | null;
  usage?: Usage | null;
  /** The folder the session runs in, on the gateway's machine (`""` before the agent is built). */
  cwd?: string | null;
  /** Its git branch, when the folder is a repository. */
  branch?: string | null;
  /** Whether a turn runs: `false` is the edge a turn settles on. */
  running?: boolean;
  /** The messages admitted and not settled, when the session authority publishes them (read by `lostTurnOf` and `queuedOf`). */
  pending?: unknown;
  /** A Stop holds the queued messages until `prompt.resume_queue`. */
  queue_held?: boolean;
}

/** A session's usage as the status bar reads it (`session.usage` event's `usage`). Counts are tokens. */
export interface Usage {
  input?: number;
  output?: number;
  reasoning?: number;
  total?: number;
  calls?: number;
  context_used?: number | null;
  context_max?: number | null;
  context_percent?: number | null;
  cache_hit_pct?: number | null;
  cost_usd?: number | null;
  /** How sure the cost is (`estimated`, `unknown`...). */
  cost_status?: string | null;
}

/** `GET /api/model/options`: the gateway's providers and their models, and the profile's default. */
export interface ModelOptions {
  providers: ModelProvider[];
  model?: string;
  provider?: string;
}

export interface ModelProvider {
  slug: string;
  name: string;
  models?: string[];
  authenticated?: boolean | null;
  capabilities?: Record<string, ModelCapabilities> | null;
}

export interface ModelCapabilities {
  reasoning: boolean;
  can_disable_reasoning?: boolean | null;
  /** The levels the model accepts, when it says. */
  reasoning_efforts?: string[] | null;
  /** The route offers the `persistent` level. */
  persistent_reasoning?: boolean | null;
  context_window?: number | null;
}

/** What `session.mutate` answers to a model pick the gateway wants confirmed: nothing was changed. */
export interface ModelConfirmation {
  status: "confirmation_required";
  /** The token that applies this exact pick when sent back as `payload.confirm`. */
  confirm: string;
  confirm_message?: string | null;
  target_model?: string | null;
}

/**
 * An approval or a question the gateway waits on (`approval.request` and `clarify.request` payloads, and the
 * snapshot's `prompts`). Answered with `approval.respond` or `clarify.respond`, fenced on its own generation.
 */
export interface PendingPrompt {
  kind: "approval" | "clarify";
  prompt_id: string;
  execution_generation?: number;
  choices?: string[] | null;
  command?: string | null;
  description?: string | null;
  question?: string | null;
  multi_select?: boolean | null;
}

export interface AdmissionStatus {
  admission_id?: string;
  /** `cancelled`: a `goal_resume` whose goal was cleared or changed; nothing was sent. */
  status: "queued" | "started" | "unknown" | "terminal" | "cancelled";
  execution_generation?: number | null;
}

/** One task of a card that asks to schedule several (`jobs`): an allow names those kept, by `index` (from 1). */
export interface ApprovalJob {
  index: number;
  name: string;
  summary: string;
}

/** The choices an approval card offers, as the gateway names them. */
export type ApprovalChoice = "once" | "session" | "always" | "deny";

/** The client's identity, for attribution only: it grants nothing. `version`: the app's, as built. */
export const clientIdentity = (version: string | null) => ({ name: "talari", version: version ?? "0.0.0", kind: "desktop" }) as const;

/** A gateway's address as the user writes it, checked. */
export type ParsedAddress = { ok: true; origin: string } | { ok: false; reason: "empty" | "invalid" | "scheme" };

/** Reads `http(s)://host[:port]` or `ws(s)://...`; a bare `host:port` is taken as `http://`. */
export function parseAddress(input: string): ParsedAddress {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return { ok: false, reason: "scheme" };
  if (!url.hostname) return { ok: false, reason: "invalid" };
  const scheme = url.protocol === "https:" || url.protocol === "wss:" ? "https:" : "http:";
  return { ok: true, origin: `${scheme}//${url.host}` };
}

/** `image.attach_bytes`: the image is queued for the session's next turn (`contracts/prompt_voice.py`). */
export interface AttachedImage {
  attached: boolean;
  path?: string | null;
  /** The staged image's type (canonical gateways): with `path`, what `prompt.submit` names in `attachments`. */
  mime?: string | null;
  message?: string | null;
}

/** An image a prompt carries (`prompt.submit` `attachments`, `contracts/canonical_sessions.CanonicalAttachment`). */
/** The receipt `POST /api/chat/file-upload` gives for a file, which `file.attach` takes back (its fields are Hermes'). */
export type StagedUpload = Record<string, unknown>;

export interface PromptAttachment {
  path: string;
  mime: string;
}

/** `file.attach`: the file is staged in the session's workspace; `ref_text` is the `@file:` ref the prompt carries. */
export interface AttachedFile {
  attached: boolean;
  name?: string;
  path?: string;
  ref_text?: string;
}

/** The gateway socket of an origin from `parseAddress`: one socket serves every profile, each request naming its own. */
export function socketUrl(origin: string, token: string): string {
  const ws = origin.replace(/^http/, "ws");
  return `${ws}/api/ws?token=${encodeURIComponent(token)}`;
}

/** What `profiles.configure` writes: only the sections sent, each checked by the gateway. */
export type ProfileConfiguration = {
  ui_meta?: Record<string, Record<string, unknown>>;
  /** The `ui_meta` revision each key was read at: a key changed since is not written (compare-and-swap). */
  ui_meta_expected_revisions?: Record<string, number>;
  description?: string;
  soul?: string;
  enabled_toolsets?: string[];
  disabled_skills?: string[];
  enabled_mcp_servers?: string[];
  model?: string;
  provider?: string;
  /** Writes a model the gateway guards as costly, once the user confirmed it. */
  confirm_expensive_model?: boolean;
};

/** What a `session.mutate` answers, by operation: a rewind's, a branch's, or a model pick to confirm. */
export type MutationReceipt = RewindReceipt & BranchReceipt & Partial<Omit<ModelConfirmation, "status">>;

type SessionTurn = { session_id: string; execution_generation: number };

/** The requests Talari sends, by method: the params each takes and what the gateway answers (`unknown`: not read). */
export interface RpcMethods {
  "client.hello": {
    params: { capabilities: { server_requests: boolean; client: ReturnType<typeof clientIdentity> }; watermarks: Record<string, number> };
    result: unknown;
  };
  "client.capabilities": { params: { server_requests: boolean }; result: unknown };
  "gateway.ping": { params: Record<string, never>; result: unknown };
  /** `cwd` with `cwd_explicit`: a folder the user picked, which wins over the profile's `terminal.cwd`. */
  "session.create": { params: { request_id: string; source: "gui"; cwd?: string; cwd_explicit?: boolean }; result: Omit<SessionSnapshot, "inflight"> };
  /** The folders and files under `word`'s folder that start with its last part (gateway/workdir.ts reads it). */
  "complete.path": { params: { word: string; cwd?: string; session_id?: string; draft?: boolean }; result: PathCompletions };
  /** The completions of a `/` line: commands, then skills; `session_id` binds a conversation's, `profile` a new one's. */
  "complete.slash": { params: { text: string; session_id?: string }; result: SlashCompletions };
  /** Every command by `/name`, and where a client may run it (gateway/slash.ts reads it). */
  "commands.catalog": { params: Record<string, never>; result: CommandsCatalog };
  /** Runs a command on the conversation's slash worker: plain output, or a directive (`type`). */
  "slash.exec": { params: { session_id: string; command: string }; result: unknown };
  /** A quick, plugin, bundle or skill command, with or without a conversation: a directive. */
  "command.dispatch": { params: { name: string; arg?: string; session_id?: string }; result: unknown };
  /** With `key` `project`: the folder a new conversation runs in (`cwd` given: that folder, normalized), and its branch. */
  "config.get": { params: { key: "project"; cwd?: string }; result: { cwd?: string | null; branch?: string | null } };
  /** `omit_messages`: the snapshot without the transcript, for a conversation followed in the background. */
  "session.resume": { params: { session_id: string; omit_messages?: boolean }; result: SessionSnapshot };
  "session.detach": { params: { session_id: string; subscription_id: string }; result: unknown };
  /** The session's events after `last_sequence`, as they came: what a dropped socket missed. */
  "session.events.since": { params: { session_id: string; last_sequence: number; replay_epoch: string }; result: EventsReplay };
  "session.interrupt": { params: SessionTurn; result: unknown };
  "session.steer": {
    params: SessionTurn & { text: string; attachments?: readonly PromptAttachment[] };
    /** `rejected` with `delivered: false`: nothing live took it, it may go as the next prompt; without it, it may have. */
    result: { status: string; delivered?: boolean | null };
  };
  "session.mutate": {
    params: {
      session_id: string;
      request_id: string;
      expected_revision: number;
      expected_generation: number;
      // `workspace` ({cwd}): the folder it runs in, refused `session_busy` mid-turn and `invalid_params` for one not there.
      operation: "model" | "reasoning" | "rewind" | "branch" | "workspace";
      payload: Record<string, unknown>;
    };
    result: MutationReceipt;
  };
  /** The agent's prompts from every surface (CLI, TUI, apps), newest first; only the machine's owner reads them. */
  "prompt.history.list": { params: Record<string, never>; result: unknown };
  /** Adds a prompt sent here; `remembered: false` for one Hermes leaves out (a credential's shape). */
  "prompt.history.add": { params: { text: string }; result: { ok?: boolean; remembered?: boolean } };
  /** What fills the conversation's context window, by part (gateway/context.ts reads it): an estimate, read only. */
  "session.context_breakdown": { params: { session_id: string }; result: unknown };
  /** The background processes the session's agent started, running or exited (decoded by `gateway/processes.ts`). */
  "process.list": { params: { session_id: string }; result: unknown };
  /**
   * What the session's agent changed since the oldest checkpoint of its folder: one git diff, `enabled: false` when it
   * keeps no checkpoints (decoded by `gateway/checkpoints.ts`).
   */
  "rollback.session_diff": { params: { session_id: string }; result: unknown };
  /** The agent's sign-ins to OAuth providers, read by `signInsOf` (provider-auth.ts). */
  "provider.auth.status": { params: Record<string, never>; result: unknown };
  /** Checks one again; read by `signInOf` on its `health`. */
  "provider.auth.refresh": { params: { provider: string }; result: unknown };
  /** The session's goal, loop and heartbeat, read by `controlsOf` (controls.ts). */
  "session.control.read": { params: { session_id: string }; result: unknown };
  /** Acts on one of them; read by `controlResultOf` (controls.ts). */
  "session.control": { params: { session_id: string; action: string }; result: unknown };
  /**
   * The versions of one file the session's checkpoints keep, newest first, and the digest of the file on disk; with
   * `hash`, that version compared with it (decoded by `gateway/checkpoints.ts`). `path` is in the session's folder.
   */
  "rollback.file_history": { params: { session_id: string; path: string; hash?: string }; result: unknown };
  /**
   * Puts a version of one file back, once Hermes kept the file as it is: `current_hash` is the digest the comparison
   * read, refused when the file changed since (decoded by `gateway/checkpoints.ts`).
   */
  "rollback.file_restore": { params: { session_id: string; path: string; hash: string; current_hash: string }; result: unknown };
  /** Stops one of the session's background processes; `status` says how it went. */
  "process.kill": { params: { session_id: string; process_id: string }; result: unknown };
  /** Stops one subagent of the conversation's running turn; `found: false` for one no longer there. */
  "subagent.interrupt": { params: { session_id: string; subagent_id: string }; result: { found?: boolean } };
  /** A message for one subagent: `queued`, read at its next step, or `rejected`. */
  "subagent.steer": { params: { session_id: string; subagent_id: string; text: string }; result: unknown };
  /** The end of a subagent's live transcript, its last 16 KB (`truncated` when there was more). */
  "subagent.tail": { params: { session_id: string; subagent_id: string }; result: { available?: boolean; text?: string; truncated?: boolean } };
  /** Leaves the user's reaction on a message (`emoji: null` takes it off): its row, else the newest of a role; its reactions now. */
  "message.react": {
    params: { session_id: string; emoji: string | null; row_id?: number; newest_role?: "user" | "assistant" };
    result: { row_id?: number; reactions?: unknown };
  };
  /** A side agent apart from the turn (`/background`, `/btw`): its answer comes as `background.complete` / `btw.complete`. */
  "prompt.background": { params: { session_id: string; text: string }; result: { task_id?: string } };
  "prompt.btw": { params: { session_id: string; text: string }; result: { task_id?: string } };
  /** Lets a turn lost across a gateway restart go: the messages behind it go on. It never sends it again. */
  "prompt.resolve_unknown": { params: { session_id: string; admission_id: string; execution_generation: number }; result: AdmissionStatus };
  /** `queued`: held in the conversation's queue while a turn runs, to run as its own turn after it (never steered). */
  "prompt.submit": {
    params: { session_id: string; text: string; submission_id: string; attachments?: readonly PromptAttachment[]; goal_resume?: string; queued?: boolean };
    result: AdmissionStatus;
  };
  /** Takes a queued message out of the queue. */
  "prompt.cancel": { params: { session_id: string; admission_id: string }; result: AdmissionStatus };
  /** Hands a queued message to the running turn, which reads it after its current step; back in the queue if it never does. */
  "prompt.steer_queued": { params: { session_id: string; admission_id: string }; result: AdmissionStatus };
  /** Stops the running turn and runs a queued message next, ahead of the others. */
  "prompt.send_queued_next": { params: { session_id: string; admission_id: string }; result: AdmissionStatus };
  /** Lets the queue a Stop held run. */
  "prompt.resume_queue": { params: { session_id: string }; result: unknown };
  /** `include`: the jobs kept, required by an allow of a card that lists `jobs`. */
  "approval.respond": { params: SessionTurn & { prompt_id: string; choice: ApprovalChoice; include?: number[] }; result: unknown };
  "clarify.respond": { params: SessionTurn & { prompt_id: string; answer: string }; result: { status?: string } | null };
  /** A connection card's answer: rows approved or skipped, or Continue (`settled_by`). `settled`: the operation is over. */
  "connection.respond": {
    params: { owner: { type: "session"; session_id: string }; op_id: string; result: { targets?: ConnectionAnswer[]; settled_by?: "continue" } };
    result: { settled: boolean };
  };
  "image.attach_bytes": { params: { session_id: string; content_base64: string; filename: string }; result: AttachedImage };
  "image.detach": { params: { session_id: string; path: string }; result: unknown };
  /** A file's bytes as a `data_url`, or the receipt of its upload over HTTP (`staged_upload`). */
  "file.attach": { params: { session_id: string; name: string; data_url?: string; staged_upload?: StagedUpload }; result: AttachedFile };
  /** The scheduled tasks' runs (`gateway/session_inbox.py`), read by `inboxRunsOf` (inbox.ts). */
  "inbox.list": { params: { limit: number }; result: unknown };
  "inbox.read": { params: { session_id: string; read: boolean }; result: unknown };
  "profiles.list": { params: { include_sessions: boolean }; result: unknown };
  "profiles.create": { params: { name: string; description?: string }; result: ProfileCreated };
  "profiles.describe": { params: { name: string }; result: ProfileDescription };
  "profiles.configure": { params: ProfileConfiguration & { name: string }; result: ProfileConfigured };
  "profiles.get_asset": { params: { name: string; asset: "avatar" }; result: ProfileAsset };
  "profiles.set_asset": { params: { name: string; asset: "avatar"; data?: string; clear?: true }; result: unknown };
}

export type RpcMethod = keyof RpcMethods;
export type RpcParams<M extends RpcMethod> = RpcMethods[M]["params"];
export type RpcResult<M extends RpcMethod> = RpcMethods[M]["result"];

// The socket's own verbs and the gateway-wide roster: every other method names the profile it acts on, since a token
// socket stays on the gateway's own profile. Routing by default keeps a new session verb from writing to the wrong
// profile: the gateway refuses a `profile` it does not take, it does not ignore it.
const connectionMethods = new Set<RpcMethod>(["client.hello", "client.capabilities", "gateway.ping", "profiles.list", "profiles.get_asset"]);

/** `params` as sent for `method` on a conversation of `profile` (`null`: a gateway without profiles, no route). */
export function routedParams(method: RpcMethod, params: object, profile: string | null): Record<string, unknown> {
  return profile && !connectionMethods.has(method) ? { ...params, profile } : { ...params };
}

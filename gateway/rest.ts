// The Webapp's REST routes for stored conversations (list, search, the fenced rename, archive and delete), the model
// list, stored images, a profile's skills (read and written, and Hermes' hub: searched, installed, removed), its
// toolsets' providers (picked, their keys and models), usage,
// scheduled tasks and memory, its voice, deleting a profile, and the files of a conversation's folder.
import type { Profile } from "./agent";
import { type ChangedFile, changedFiles } from "./changes";
import { compact, integer, isRecord, nullableBoolean, nullableNumber, nullableText, optionalBoolean, optionalInteger, optionalStrings, optionalText, record, records, text } from "./decode";
import { codeOf, GatewayError, malformed } from "./errors";
import { type FilePreview, type FolderEntry, folderEntries, isPicture, textPreview } from "./files";
import { loggedRoute, type RequestRecord } from "./requestlog";
import type { ModelCapabilities, ModelOptions, ModelProvider, PromptAttachment, SessionListResult, StagedUpload, SessionMutationIdentity, SessionSearchHit, SessionSearchResult, SessionSummary } from "./protocol";

/** The most rows `GET /api/sessions` returns at once. */
export const sessionPageSize = 100;

/** Which side of the archive a list shows: the sidebar's conversations, or the archived ones. */
export type SessionShelf = "listed" | "archived";

// A body that did not parse: a refusal's is read as saying nothing, a success's is refused.
const notJson = Symbol("not JSON");

/** The `fetch` the routes go through (tests give a scripted one). */
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | FormData; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  /** The body as bytes, for a file downloaded. */
  arrayBuffer?(): Promise<ArrayBuffer>;
}>;

type HubRoute = "sources" | "official" | "search" | "preview" | "scan" | "install" | "uninstall" | "updates" | "update";
/** `long`: a route that works on the gateway's side before it answers (a search of the hub, a voice, a profile deleted). */
/** `form`: a multipart body, files streamed as they are, in place of a JSON `body`. `bytes`: an answer read as bytes, not JSON. */
type CallOptions = { body?: unknown; form?: FormData; scoped?: boolean; long?: boolean; bytes?: boolean };

/** How long a route has to answer before the call gives up; a `long` one has four times as long. */
const restWait = 30_000;

// The header the Webapp's REST routes read the session token from.
const sessionTokenHeader = "X-Hermes-Session-Token";

// Sources the Hermes desktop keeps out of its recents: background runs, not conversations.
const backgroundSources = `exclude_sources=${["acp", "cron", "kanban", "oneshot", "subagent", "tool"].join(",")}`;
const archivedParam: Record<SessionShelf, string> = { listed: "exclude", archived: "only" };

const query = (params: object) =>
  Object.entries(params)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
    .join("&");

// A page of the conversations with at least one message, most recently active first, as the Hermes sidebar lists them.
const listQuery = (offset: number, limit: number, shelf: SessionShelf) =>
  `limit=${limit}&offset=${offset}&min_messages=1&archived=${archivedParam[shelf]}&order=recent&${backgroundSources}`;

const sessionPath = (id: string) => `/api/sessions/${encodeURIComponent(id)}`;
// Each task was read from its profile's own list, so only that profile's store answers (a copied profile holds the same ids).
const cronPath = (id: string, verb?: "pause" | "resume" | "trigger") =>
  `/api/cron/jobs/${encodeURIComponent(id)}${verb ? `/${verb}` : ""}?exact_profile=true`;
const toolsetPath = (name: string, route: "config" | "provider" | "env" | "models" | "model" | "post-setup") =>
  `/api/tools/toolsets/${encodeURIComponent(name)}/${route}`;
const hubPath = (route: HubRoute, params: Record<string, string> = {}) => `/api/skills/hub/${route}${Object.keys(params).length ? `?${query(params)}` : ""}`;


/**
 * A refusal's `detail`: a sentence, Hermes' `{error, message}` (a code and what to do), or FastAPI's list of
 * validation errors, each with its `msg`.
 */
function detailOf(detail: unknown): { reason: string | null; message: string | null } {
  if (typeof detail === "string") return { reason: detail, message: null };
  if (Array.isArray(detail)) {
    const said = detail.map((each) => text(record(each).msg)).filter(Boolean);
    return { reason: null, message: said.length ? said.join("; ") : null };
  }
  const { error, message } = record(detail);
  return { reason: text(error) || null, message: text(message) || null };
}

const timedOut = () => new GatewayError("The gateway did not answer in time.", "timeout");

// FastAPI's answer for a route it does not have, as opposed to a route's own 404 ("File not found").
export const missingRoute = (error: unknown) => error instanceof GatewayError && error.code === 404 && (error.reason === null || error.reason === "Not Found");

// The rows of an answer that have the id they are known by; the rest of each row is read where it is shown.
// The rows of a list that name themselves by `id`, each read by `row`.
const rowsWith = <T>(value: unknown, id: string, row: (raw: Record<string, unknown>) => T): T[] => records(value).filter((raw) => typeof raw[id] === "string" && raw[id]).map((raw) => compact(row(raw)));

const sessionOf = (row: Record<string, unknown>): SessionSummary => ({
  id: text(row.id),
  profile: nullableText(row.profile),
  title: nullableText(row.title),
  preview: nullableText(row.preview),
  started_at: nullableNumber(row.started_at),
  last_active: nullableNumber(row.last_active),
  message_count: optionalInteger(row.message_count),
  archived: optionalBoolean(row.archived),
  pinned: optionalBoolean(row.pinned),
  unread: optionalBoolean(row.unread),
  last_read_at: nullableNumber(row.last_read_at),
});

const searchHitOf = (row: Record<string, unknown>): SessionSearchHit => ({
  session_id: text(row.session_id),
  title: nullableText(row.title),
  preview: nullableText(row.preview),
  snippet: text(row.snippet),
  last_active: nullableNumber(row.last_active),
  session_started: nullableNumber(row.session_started),
  archived: optionalBoolean(row.archived),
});

function capabilitiesOf(raw: Record<string, unknown>): ModelCapabilities {
  return {
    // A model the gateway says nothing of is taken to reason, as Hermes does.
    reasoning: raw.reasoning !== false,
    can_disable_reasoning: nullableBoolean(raw.can_disable_reasoning),
    reasoning_efforts: raw.reasoning_efforts === null ? null : optionalStrings(raw.reasoning_efforts),
    persistent_reasoning: nullableBoolean(raw.persistent_reasoning),
    context_window: nullableNumber(raw.context_window),
  };
}

const providerOf = (row: Record<string, unknown>): ModelProvider => ({
  slug: text(row.slug),
  name: text(row.name),
  models: optionalStrings(row.models),
  authenticated: nullableBoolean(row.authenticated),
  capabilities:
    row.capabilities === null
      ? null
      : isRecord(row.capabilities)
        ? Object.fromEntries(Object.entries(row.capabilities).flatMap(([model, caps]) => (isRecord(caps) ? [[model, capabilitiesOf(caps)]] : [])))
        : undefined,
});

function sessionList(payload: unknown): SessionListResult {
  const result = record(payload);
  if (!Array.isArray(result.sessions)) throw malformed("The gateway did not list the conversations.");
  const sessions = rowsWith(result.sessions, "id", sessionOf);
  const errors = Array.isArray(result.errors) ? records(result.errors).map((error) => ({ profile: nullableText(error.profile), error: typeof error.error === "string" ? error.error : undefined })) : undefined;
  return compact({ sessions, total: integer(result.total) ?? sessions.length, errors });
}

/** A route scoped to `profile`: its sessions, models and files are that profile's. */
// A multipart body's size as the request log counts it: its files and fields, without the parts' headers.
function formBytes(form: FormData): number {
  let size = 0;
  form.forEach((value) => (size += typeof value === "string" ? new TextEncoder().encode(value).byteLength : value.size));
  return size;
}

function withProfile(url: string, profile: string | null): string {
  return profile ? `${url}${url.includes("?") ? "&" : "?"}profile=${encodeURIComponent(profile)}` : url;
}

/** A page of a list, and the pinned conversations that are not archived, whatever their age. */
export type SessionPage = SessionListResult & { pinned: SessionSummary[] };

/**
 * A list's page as Talari pages it: Hermes adds pinned rows after the window for its desktop's pins, from further on and,
 * in the archived list, unarchived ones too. Counted, they would skip as many rows of the next page; they come back in
 * their own page, on their own side of the archive. The first page of the list so holds every pin: `pinned`.
 */
function pageOf(result: SessionListResult, limit: number, shelf: SessionShelf): SessionPage {
  const archived = shelf === "archived";
  const rows = result.sessions.filter((row) => typeof row.archived !== "boolean" || row.archived === archived).slice(0, limit);
  const pinned = result.sessions.filter((row) => row.pinned && row.archived !== true);
  return { ...result, sessions: rows, pinned };
}

/** A gateway's REST routes for one profile; a route that answers with an error status throws its reason. */
export class GatewayRest {
  constructor(
    private readonly origin: string,
    private readonly token: string,
    /** The profile whose conversations, models and files these are; `null` for a gateway without profiles. */
    private readonly profile: Profile | null = null,
    private readonly fetchFn: Fetch = fetch as unknown as Fetch,
    private readonly wait = restWait,
    /** Hears each request as it ends, for the request log: what it was and how long it took. */
    private readonly observe?: (record: RequestRecord) => void,
  ) {}

  /**
   * Puts an image on the gateway's machine for a message to name in `prompt.submit`'s `attachments`
   * (`POST /api/chat/image-upload`, as Hermes' desktop sends one): its bytes as they are, on a request of their own,
   * so the socket's other requests do not wait behind them.
   */
  async uploadImage(name: string, type: string, bytes: Uint8Array): Promise<PromptAttachment> {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: type || "image/png" }), name);
    const receipt = record(await this.call("POST", "/api/chat/image-upload", { form, long: true }));
    const path = text(receipt.path);
    if (!path) throw malformed("The gateway did not say where the image is.");
    return { path, mime: text(receipt.mime_type) || type || "image/png" };
  }

  /**
   * Puts a file on the gateway's machine (`POST /api/chat/file-upload`), for `file.attach` to stage in a conversation by
   * the receipt this returns: as `uploadImage`, beside the socket.
   */
  async uploadFile(name: string, type: string, bytes: Uint8Array): Promise<StagedUpload> {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: type || "application/octet-stream" }), name);
    const receipt = record(record(await this.call("POST", "/api/chat/file-upload", { form, long: true })).staged_upload);
    if (!text(receipt.path)) throw malformed("The gateway did not say where the file is.");
    return receipt;
  }

  async list(offset: number, shelf: SessionShelf = "listed", limit = sessionPageSize): Promise<SessionPage> {
    return pageOf(sessionList(await this.call("GET", `/api/sessions?${listQuery(offset, limit, shelf)}`)), limit, shelf);
  }

  /** A page across every profile (`profile` `null`) or of one, each row naming its profile; 404 on gateways without it. */
  async listAcross(offset: number, shelf: SessionShelf, profile: string | null, limit = sessionPageSize): Promise<SessionPage> {
    const path = `/api/profiles/sessions?${listQuery(offset, limit, shelf)}&profile=${encodeURIComponent(profile ?? "all")}`;
    return pageOf(sessionList(await this.call("GET", path, { scoped: false })), limit, shelf);
  }

  /** Searches every stored conversation (archived ones too) by id, title and message text. */
  async search(text: string, limit = 50): Promise<SessionSearchResult> {
    const result = record(await this.call("GET", `/api/sessions/search?${query({ q: text, limit })}&${backgroundSources}`));
    return { results: rowsWith(result.results, "session_id", searchHitOf) };
  }

  /** The models the gateway can switch a conversation to, only from the providers set up on it. */
  async modelOptions(): Promise<ModelOptions> {
    const options = record(await this.call("GET", "/api/model/options?explicit_only=1"));
    return compact({ model: optionalText(options.model), provider: optionalText(options.provider), providers: rowsWith(options.providers, "slug", providerOf) });
  }

  /**
   * A stored image (an attachment's `path`) as a `data:` URL, for clients without the gateway's disk. The files route
   * reads it in the profile's own home; `/api/media`, for gateways without it, only in the launch profile's.
   */
  async media(path: string): Promise<string> {
    const url = await this.call("GET", `/api/fs/read-data-url?${query({ path })}`, { long: true }).then(
      (answer) => record(answer).dataUrl,
      async (error: unknown) => {
        if (!missingRoute(error)) throw error;
        return record(await this.call("GET", `/api/media?${query({ path })}`, { long: true })).data_url;
      },
    );
    if (typeof url !== "string" || !url.startsWith("data:image/")) throw malformed("The gateway did not send an image.");
    return url;
  }

  /** The folder a conversation runs in when it names none: the profile's own. */
  async defaultFolder(): Promise<{ cwd: string; branch: string | null }> {
    const answer = record(await this.call("GET", "/api/fs/default-cwd"));
    if (!text(answer.cwd)) throw malformed("The gateway did not say which folder its agent works in.");
    return { cwd: text(answer.cwd), branch: text(answer.branch) || null };
  }

  /** The entries of a folder on the gateway's machine, folders first; one it cannot read throws why. */
  async folder(path: string): Promise<FolderEntry[]> {
    return folderEntries(await this.call("GET", `/api/fs/list?${query({ path })}`, { long: true }));
  }

  /** A file's preview: its text (the first 8 MB), a picture, or that it is binary; too large to preview is `large`. */
  async preview(path: string): Promise<FilePreview> {
    try {
      if (isPicture(path)) return { kind: "image", url: await this.media(path) };
      return textPreview(await this.call("GET", `/api/fs/read-text?${query({ path })}`, { long: true }));
    } catch (error) {
      if (error instanceof GatewayError && error.code === 413) return { kind: "large" };
      throw error;
    }
  }

  /** A file's bytes, as they are on the gateway's machine. */
  async download(path: string): Promise<Uint8Array> {
    const bytes = await this.call("GET", `/api/fs/download?${query({ path })}`, { long: true, bytes: true });
    if (!(bytes instanceof Uint8Array)) throw malformed("The gateway did not send the file.");
    return bytes;
  }

  /** The root of the git repository holding the folder at `path`, `null` when it is in none. */
  async repositoryOf(path: string): Promise<string | null> {
    return text(record(await this.call("GET", `/api/fs/git-root?${query({ path })}`)).root) || null;
  }

  /** The files changed in the repository at `root` since its last commit, staged or not, new ones included. */
  async changes(root: string): Promise<ChangedFile[]> {
    return changedFiles(await this.call("GET", `/api/git/review/list?${query({ path: root, scope: "uncommitted" })}`, { long: true }));
  }

  /** A changed file's diff against the last commit, as `git diff` writes it; a new file's adds it whole. */
  async fileDiff(root: string, file: string): Promise<string> {
    return text(record(await this.call("GET", `/api/git/file-diff?${query({ path: root, file })}`, { long: true })).diff);
  }

  rename(id: string, title: string): Promise<unknown> {
    return this.patch(id, { title });
  }

  /** Marks a conversation read now, or unread, for every device the gateway serves. */
  setRead(id: string, read: boolean): Promise<unknown> {
    return this.patch(id, { unread: !read });
  }

  /** Pins a conversation above the dated groups, or unpins it, for every device the gateway serves. */
  setPinned(id: string, pinned: boolean): Promise<unknown> {
    return this.patch(id, { pinned });
  }

  /** Archiving also unpins, as the Hermes desktop does: a pin keeps a conversation out of auto-archive. */
  setArchived(id: string, archived: boolean): Promise<unknown> {
    return this.patch(id, archived ? { archived, pinned: false } : { archived });
  }

  /** Deleting a conversation already gone is done, as Hermes holds it: putting its row back made a ghost of it. */
  async remove(id: string): Promise<unknown> {
    let identity: SessionMutationIdentity;
    try {
      identity = await this.identity(id);
    } catch (error) {
      if (error instanceof GatewayError && error.reason === "not_found") return { already_absent: true };
      throw error;
    }
    // A DELETE has no body: the fence rides the query.
    return this.call("DELETE", `${sessionPath(id)}?${query(identity)}`);
  }

  /** A skill's SKILL.md, `null` when the profile has no skill by that name (`hermes_cli/web_routers/skills.py`). */
  async skillContent(name: string): Promise<string | null> {
    try {
      const { content } = record(await this.call("GET", `/api/skills/content?${query({ name })}`));
      return typeof content === "string" ? content : null;
    } catch (error) {
      if (error instanceof GatewayError && error.code === 404) return null;
      throw error;
    }
  }

  /** Writes a skill the profile does not have; Hermes scans it and refuses it with a reason when it finds a threat. */
  createSkill(name: string, content: string): Promise<unknown> {
    return this.call("POST", "/api/skills", { body: { name, content } });
  }

  /** Writes a skill's SKILL.md over the one the profile has. */
  writeSkill(name: string, content: string): Promise<unknown> {
    return this.call("PUT", "/api/skills/content", { body: { name, content } });
  }

  /** The hub before a search: its sources, the Hermes Index's picks and the profile's hub skills (read with `hubShelfOf`). */
  hubSources(): Promise<unknown> {
    return this.call("GET", hubPath("sources"), { long: true });
  }

  /** The whole official catalog, from the gateway's disk (read with `hubShelfOf`). */
  hubOfficial(): Promise<unknown> {
    return this.call("GET", hubPath("official"));
  }

  /** Searches every source of the hub, over the network: up to half a minute (read with `hubSearchOf`). */
  hubSearch(text: string, limit = 30): Promise<unknown> {
    return this.call("GET", hubPath("search", { q: text, limit: String(limit) }), { long: true });
  }

  /** A hub skill's details and SKILL.md, without installing it (read with `hubPreviewOf`). */
  hubPreview(identifier: string): Promise<unknown> {
    return this.call("GET", hubPath("preview", { identifier }), { long: true });
  }

  /** Hermes' security scan of a hub skill, without installing it (read with `hubScanOf`). */
  hubScan(identifier: string): Promise<unknown> {
    return this.call("GET", hubPath("scan", { identifier }), { long: true });
  }

  /** Starts installing a hub skill in the background; the action's name follows it (`actionStatus`). */
  hubInstall(identifier: string): Promise<string> {
    return this.action(hubPath("install"), { identifier });
  }

  /** Starts removing a skill the profile took from the hub, by the name it was installed under. */
  hubUninstall(name: string): Promise<string> {
    return this.action(hubPath("uninstall"), { name });
  }

  /** A toolset's providers, their keys (set or not) and states, and the one in use (read with `toolsetSetupOf`). */
  toolsetSetup(name: string): Promise<unknown> {
    return this.call("GET", toolsetPath(name, "config"), { long: true });
  }

  /** Makes `provider` the one the toolset uses, as `hermes tools` writes it. */
  pickToolsetProvider(name: string, provider: string): Promise<unknown> {
    return this.call("PUT", toolsetPath(name, "provider"), { body: { provider } });
  }

  /** Saves keys the toolset's providers read into the profile's `.env`; Hermes refuses one they do not name. */
  saveToolsetKeys(name: string, env: Record<string, string>): Promise<unknown> {
    return this.call("PUT", toolsetPath(name, "env"), { body: { env } });
  }

  /** The models the toolset's provider in use offers, and the one picked (read with `toolModelsOf`). */
  toolsetModels(name: string): Promise<unknown> {
    return this.call("GET", toolsetPath(name, "models"), { long: true });
  }

  /** Picks the model the toolset's provider uses. */
  pickToolsetModel(name: string, model: string): Promise<unknown> {
    return this.call("PUT", toolsetPath(name, "model"), { body: { model } });
  }

  /** Starts the install a provider's setup needs (`hermes tools post-setup <key>`); the action's name follows it. */
  installToolsetSetup(name: string, key: string): Promise<string> {
    return this.action(toolsetPath(name, "post-setup"), { key });
  }

  /** The profile's hub skills with a newer version at their source, asked over the network (read with `hubUpdatesOf`). */
  hubUpdates(): Promise<unknown> {
    return this.call("GET", hubPath("updates"), { long: true });
  }

  /** Starts updating every hub skill of the profile that has a newer version; Hermes keeps those edited on the gateway. */
  hubUpdate(): Promise<string> {
    return this.action(hubPath("update"), {});
  }

  /** Whether the Hermes the gateway runs is behind, and how it can update; `force` asks GitHub again over Hermes' cache (read with `hermesCheckOf`). */
  hermesUpdateCheck(force = false): Promise<unknown> {
    return this.call("GET", `/api/hermes/update/check${force ? "?force=true" : ""}`, { scoped: false, long: true });
  }

  /** Starts `hermes update` on the gateway's machine, or with `escalate` stops the work it waits for (read with `hermesStartOf`). */
  startHermesUpdate(options: { escalate?: boolean; actionId?: string | null } = {}): Promise<unknown> {
    const body = { ...(options.escalate ? { escalate: true } : {}), ...(options.actionId ? { action_id: options.actionId } : {}) };
    return this.call("POST", "/api/hermes/update", { body, scoped: false });
  }

  /** Cancels Hermes' update while it waits, before it changes any file. */
  cancelHermesUpdate(actionId: string | null): Promise<unknown> {
    return this.call("POST", "/api/hermes/update/cancel", { body: actionId ? { action_id: actionId } : {}, scoped: false });
  }

  /** The `hermes-update` action's state, with what it waits for (read with `hermesUpdateStatusOf`). */
  hermesUpdateStatus(actionId: string | null): Promise<unknown> {
    return this.call("GET", `/api/actions/hermes-update/status?lines=40${actionId ? `&${query({ action_id: actionId })}` : ""}`, { scoped: false });
  }

  /** A background action's state and the end of its log (`hermes_cli/web_routers/actions.py`, read with `actionStatusOf`). */
  actionStatus(name: string, lines = 200): Promise<unknown> {
    return this.call("GET", `/api/actions/${encodeURIComponent(name)}/status?lines=${lines}`);
  }

  /** The profile's usage over the last `days`, as the gateway sums it (`analytics.py`, read with `agentUsageOf`). */
  usage(days: number): Promise<unknown> {
    return this.call("GET", `/api/analytics/usage?days=${days}`);
  }

  /** The profile's scheduled tasks (`hermes_cli/web_routers/cron.py`, read with `schedulesOf`). */
  schedules(): Promise<unknown> {
    return this.call("GET", "/api/cron/jobs");
  }

  /** Makes a scheduled task (`createBody`); Hermes refuses a schedule it cannot parse with a 400 that says why. */
  createSchedule(body: Record<string, unknown>): Promise<unknown> {
    return this.call("POST", "/api/cron/jobs", { body });
  }

  /** Changes a scheduled task (`updateBody`). */
  updateSchedule(id: string, body: Record<string, unknown>): Promise<unknown> {
    return this.call("PUT", cronPath(id), { body });
  }

  /** Pauses a task, or lets it run on its schedule again. */
  setScheduleEnabled(id: string, enabled: boolean): Promise<unknown> {
    return this.call("POST", cronPath(id, enabled ? "resume" : "pause"));
  }

  /** Runs a task now, outside its schedule (a paused one too); the gateway answers once the run is claimed. */
  runSchedule(id: string): Promise<unknown> {
    return this.call("POST", cronPath(id, "trigger"), { long: true });
  }

  removeSchedule(id: string): Promise<unknown> {
    return this.call("DELETE", cronPath(id));
  }

  /** The profile's learned skills and memory entries (`hermes_cli/web_routers/status.py`, read with `agentMemoryOf`). */
  learningGraph(): Promise<unknown> {
    return this.call("GET", "/api/learning/graph");
  }

  /** The profile's memory provider and the sizes of its memory files (`ops.py`, read with `memoryProviderOf`). */
  memoryStatus(): Promise<unknown> {
    return this.call("GET", "/api/memory");
  }

  /** A memory entry's whole text (the graph cuts long ones); Hermes refuses an id whose entry changed. */
  async memoryEntry(id: string): Promise<string> {
    const { content } = record(await this.call("GET", `/api/learning/node?${query({ id })}`));
    if (typeof content !== "string") throw malformed("The gateway did not send the memory.");
    return content;
  }

  /** Rewrites a memory entry; Hermes refuses one that changed since it was read, or that would pass its file's limit. */
  writeMemory(id: string, content: string): Promise<unknown> {
    return this.call("PUT", "/api/learning/node", { body: { id, content } });
  }

  removeMemory(id: string): Promise<unknown> {
    return this.call("DELETE", "/api/learning/node", { body: { id } });
  }

  /** Erases every memory entry of the profile, about the user and its notes. */
  resetMemory(): Promise<unknown> {
    return this.call("POST", "/api/memory/reset", { body: { target: "all" } });
  }

  /** `text` read by the profile's voice (`audio.py`, read with `spokenAudioOf`); Hermes refuses with a reason when it has none. */
  speak(text: string): Promise<unknown> {
    return this.call("POST", "/api/audio/speak", { body: { text }, long: true });
  }

  /** The profile's config.yaml, with Hermes' defaults filled in (read with `agentVoiceOf`). */
  config(): Promise<unknown> {
    return this.call("GET", "/api/config");
  }

  /** Merges `change` over the profile's config.yaml. */
  changeConfig(change: { config: Record<string, unknown> }): Promise<unknown> {
    return this.call("PUT", "/api/config", { body: change });
  }

  /** Deletes a profile and all it holds, on its own route; the gateway stops what runs for it first, which can take some seconds. */
  removeProfile(name: string): Promise<unknown> {
    return this.call("DELETE", `/api/profiles/${encodeURIComponent(name)}`, { scoped: false, long: true });
  }

  private async action(path: string, body: Record<string, string>): Promise<string> {
    const { name } = record(await this.call("POST", path, { body }));
    if (typeof name !== "string" || !name) throw malformed("The gateway did not start it.");
    return name;
  }

  private async patch(id: string, change: Record<string, unknown>): Promise<unknown> {
    const identity = await this.identity(id);
    // The PATCH reads its profile from the body only: without it, Hermes writes to its launch profile's store.
    return this.call("PATCH", sessionPath(id), { body: { ...change, ...identity, ...(this.profile ? { profile: this.profile } : {}) } });
  }

  /** Every write names the revision it read: the gateway refuses it (409) if the conversation changed since. */
  async identity(id: string): Promise<SessionMutationIdentity> {
    const snapshot = record(await this.call("GET", `${sessionPath(id)}/mutation-snapshot`));
    if (snapshot.exists !== true) throw new GatewayError("The conversation no longer exists.", 404, "not_found");
    const revision = integer(snapshot.runtime_revision);
    if (revision === null) throw malformed("The gateway did not say which revision the conversation is at.");
    return {
      request_id: crypto.randomUUID(),
      expected_revision: revision,
      ...(typeof snapshot.runtime_generation === "number" ? { expected_generation: snapshot.runtime_generation } : {}),
    };
  }

  private async call(method: string, path: string, options: CallOptions = {}): Promise<unknown> {
    if (!this.observe) return this.send(method, path, options);
    const started = Date.now();
    const sent = options.form ? formBytes(options.form) : options.body === undefined ? 0 : new TextEncoder().encode(JSON.stringify(options.body)).byteLength;
    const ended = (outcome: string) =>
      this.observe?.({ via: "http", method: `${method} ${loggedRoute(path)}`, profile: options.scoped === false ? null : this.profile, bytes: sent, answerBytes: null, writtenMs: null, ms: Date.now() - started, outcome, waiting: 0 });
    try {
      const answer = await this.send(method, path, options);
      ended("ok");
      return answer;
    } catch (error) {
      ended(String(codeOf(error) ?? "failed"));
      throw error;
    }
  }

  private async send(method: string, path: string, { body, form, scoped = true, long = false, bytes = false }: CallOptions = {}): Promise<unknown> {
    const headers: Record<string, string> = { [sessionTokenHeader]: this.token };
    if (body !== undefined && !form) headers["Content-Type"] = "application/json";
    const url = `${this.origin}${path}`;
    const signal = AbortSignal.timeout(long ? this.wait * 4 : this.wait);
    // Raced as well as passed: a hung answer ends here even where the fetch does not heed the signal.
    const late = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(timedOut())));
    const answer = async () => {
      const response = await this.fetchFn(scoped ? withProfile(url, this.profile) : url, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)), signal });
      if (bytes && response.ok && response.arrayBuffer) return { response, payload: new Uint8Array(await response.arrayBuffer()) as unknown };
      return { response, payload: await response.json().catch(() => notJson) };
    };
    const { response, payload } = await Promise.race([answer(), late]).catch((error: unknown) => {
      throw signal.aborted ? timedOut() : error;
    });
    if (!response.ok) {
      const { reason, message } = detailOf(record(payload).detail);
      throw new GatewayError(message ?? reason ?? `HTTP ${response.status}`, response.status, reason);
    }
    if (payload === notJson) {
      if (response.status === 204) return null;
      throw malformed("The gateway answered with a page, not data: something in front of it (a proxy, a sign-in page) may answer in its place.");
    }
    return payload;
  }
}

// The Webapp's REST routes for stored conversations (list, search, the fenced rename, archive and delete), the model
// list, stored images, a profile's skills (read and written, and Hermes' hub: searched, installed, removed), usage, scheduled tasks and memory, its voice, and deleting a profile.
import {
  cronJobsUrl,
  cronJobUrl,
  learningGraphUrl,
  learningNodeUrl,
  mediaUrl,
  memoryUrl,
  type ModelOptions,
  modelOptionsUrl,
  profileSessionsUrl,
  profileUrl,
  type SessionListResult,
  type SessionMutationIdentity,
  type SessionMutationSnapshot,
  type SessionSearchResult,
  type SessionShelf,
  sessionPageSize,
  sessionSearchUrl,
  sessionsUrl,
  sessionTokenHeader,
  sessionUrl,
  skillContentUrl,
  skillsHubUrl,
  actionStatusUrl,
  speakUrl,
  configUrl,
  skillsUrl,
  usageAnalyticsUrl,
  withProfile,
} from "./protocol";
import { GatewayError } from "./errors";

/**
 * A list's page as Talari pages it: Hermes adds pinned rows after the window for its desktop's pins, from further on and,
 * in the archived list, unarchived ones too. Counted, they would skip as many rows of the next page; they come back in
 * their own page, on their own side of the archive.
 */
function pageOf(result: SessionListResult, limit: number, shelf: SessionShelf): SessionListResult {
  if (!Array.isArray(result?.sessions)) return result;
  const archived = shelf === "archived";
  const rows = result.sessions.filter((row) => typeof row.archived !== "boolean" || row.archived === archived).slice(0, limit);
  return rows.length === result.sessions.length ? result : { ...result, sessions: rows };
}

/** The `fetch` the routes go through (tests give a scripted one). */
export type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** A route that answered with an error status; `detail` is the gateway's reason (`revision_conflict`, `session_busy`...). */
export class SessionsApi {
  constructor(
    private readonly origin: string,
    private readonly token: string,
    /** The profile whose conversations, models and files these are; `null` for a gateway without profiles. */
    private readonly profile: string | null = null,
    private readonly fetchFn: Fetch = fetch as unknown as Fetch,
  ) {}

  async list(offset: number, shelf: SessionShelf = "listed", limit = sessionPageSize): Promise<SessionListResult> {
    return pageOf(await this.call<SessionListResult>("GET", sessionsUrl(this.origin, offset, limit, shelf)), limit, shelf);
  }

  /** A page across every profile (`profile` `null`) or of one, each row naming its profile; 404 on gateways without it. */
  async listAcross(offset: number, shelf: SessionShelf, profile: string | null, limit = sessionPageSize): Promise<SessionListResult> {
    return pageOf(await this.call<SessionListResult>("GET", profileSessionsUrl(this.origin, offset, limit, shelf, profile), undefined, false), limit, shelf);
  }

  search(query: string): Promise<SessionSearchResult> {
    return this.call<SessionSearchResult>("GET", sessionSearchUrl(this.origin, query));
  }

  /** The models the gateway can switch a conversation to. */
  modelOptions(): Promise<ModelOptions> {
    return this.call<ModelOptions>("GET", modelOptionsUrl(this.origin));
  }

  /** A stored image (an attachment's `path`) as a `data:` URL. */
  async media(path: string): Promise<string> {
    const { data_url: url } = await this.call<{ data_url?: unknown }>("GET", mediaUrl(this.origin, path));
    if (typeof url !== "string" || !url.startsWith("data:image/")) throw new GatewayError("The gateway did not send an image.", 200, "not_an_image");
    return url;
  }

  rename(id: string, title: string): Promise<unknown> {
    return this.patch(id, { title });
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
    const query = Object.entries(identity)
      .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
      .join("&");
    return this.call("DELETE", `${sessionUrl(this.origin, id)}?${query}`);
  }

  /** A skill's SKILL.md, `null` when the profile has no skill by that name. */
  async skillContent(name: string): Promise<string | null> {
    try {
      const { content } = await this.call<{ content?: unknown }>("GET", skillContentUrl(this.origin, name));
      return typeof content === "string" ? content : null;
    } catch (error) {
      if (error instanceof GatewayError && error.code === 404) return null;
      throw error;
    }
  }

  /** Writes a skill the profile does not have; Hermes scans it and refuses it with a reason when it finds a threat. */
  createSkill(name: string, content: string): Promise<unknown> {
    return this.call("POST", skillsUrl(this.origin), { name, content });
  }

  /** Writes a skill's SKILL.md over the one the profile has. */
  writeSkill(name: string, content: string): Promise<unknown> {
    return this.call("PUT", skillContentUrl(this.origin), { name, content });
  }

  /** The hub before a search: its sources, the Hermes Index's picks and the profile's hub skills (read with `hubShelfOf`). */
  hubSources(): Promise<unknown> {
    return this.call("GET", skillsHubUrl(this.origin, "sources"));
  }

  /** The whole official catalog, from the gateway's disk (read with `hubShelfOf`). */
  hubOfficial(): Promise<unknown> {
    return this.call("GET", skillsHubUrl(this.origin, "official"));
  }

  /** Searches every source of the hub, over the network: up to half a minute (read with `hubSearchOf`). */
  hubSearch(query: string, limit = 30): Promise<unknown> {
    return this.call("GET", skillsHubUrl(this.origin, "search", { q: query, limit: String(limit) }));
  }

  /** A hub skill's details and SKILL.md, without installing it (read with `hubPreviewOf`). */
  hubPreview(identifier: string): Promise<unknown> {
    return this.call("GET", skillsHubUrl(this.origin, "preview", { identifier }));
  }

  /** Hermes' security scan of a hub skill, without installing it (read with `hubScanOf`). */
  hubScan(identifier: string): Promise<unknown> {
    return this.call("GET", skillsHubUrl(this.origin, "scan", { identifier }));
  }

  /** Starts installing a hub skill in the background; the action's name follows it (`actionStatus`). */
  hubInstall(identifier: string): Promise<string> {
    return this.action(skillsHubUrl(this.origin, "install"), { identifier });
  }

  /** Starts removing a skill the profile took from the hub, by the name it was installed under. */
  hubUninstall(name: string): Promise<string> {
    return this.action(skillsHubUrl(this.origin, "uninstall"), { name });
  }

  /** A background action's state (read with `actionStatusOf`). */
  actionStatus(name: string): Promise<unknown> {
    return this.call("GET", actionStatusUrl(this.origin, name));
  }

  /** The profile's usage over the last `days`, as the gateway sums it (read with `agentUsageOf`). */
  usage(days: number): Promise<unknown> {
    return this.call("GET", usageAnalyticsUrl(this.origin, days));
  }

  /** The profile's scheduled tasks (read with `schedulesOf`). */
  schedules(): Promise<unknown> {
    return this.call("GET", cronJobsUrl(this.origin));
  }

  /** Makes a scheduled task (`createBody`); Hermes refuses a schedule it cannot parse with a 400 that says why. */
  createSchedule(body: Record<string, unknown>): Promise<unknown> {
    return this.call("POST", cronJobsUrl(this.origin), body);
  }

  /** Changes a scheduled task (`updateBody`). */
  updateSchedule(id: string, body: Record<string, unknown>): Promise<unknown> {
    return this.call("PUT", cronJobUrl(this.origin, id), body);
  }

  /** Pauses a task, or lets it run on its schedule again. */
  setScheduleEnabled(id: string, enabled: boolean): Promise<unknown> {
    return this.call("POST", cronJobUrl(this.origin, id, enabled ? "resume" : "pause"));
  }

  /** Runs a task now, outside its schedule (a paused one too); the gateway answers once the run is claimed. */
  runSchedule(id: string): Promise<unknown> {
    return this.call("POST", cronJobUrl(this.origin, id, "trigger"));
  }

  removeSchedule(id: string): Promise<unknown> {
    return this.call("DELETE", cronJobUrl(this.origin, id));
  }

  /** The profile's learned skills and memory entries (read with `agentMemoryOf`). */
  learningGraph(): Promise<unknown> {
    return this.call("GET", learningGraphUrl(this.origin));
  }

  /** The profile's memory provider and the sizes of its memory files (read with `memoryProviderOf`). */
  memoryStatus(): Promise<unknown> {
    return this.call("GET", memoryUrl(this.origin));
  }

  /** A memory entry's whole text (the graph cuts long ones); Hermes refuses an id whose entry changed. */
  async memoryEntry(id: string): Promise<string> {
    const { content } = await this.call<{ content?: unknown }>("GET", learningNodeUrl(this.origin, id));
    if (typeof content !== "string") throw new GatewayError("The gateway did not send the memory.", 200, null);
    return content;
  }

  /** Rewrites a memory entry; Hermes refuses one that changed since it was read, or that would pass its file's limit. */
  writeMemory(id: string, content: string): Promise<unknown> {
    return this.call("PUT", learningNodeUrl(this.origin), { id, content });
  }

  removeMemory(id: string): Promise<unknown> {
    return this.call("DELETE", learningNodeUrl(this.origin), { id });
  }

  /** Erases every memory entry of the profile, about the user and its notes. */
  resetMemory(): Promise<unknown> {
    return this.call("POST", memoryUrl(this.origin, "reset"), { target: "all" });
  }

  /** `text` read by the profile's voice (read with `spokenAudioOf`); Hermes refuses with a reason when it has none. */
  speak(text: string): Promise<unknown> {
    return this.call("POST", speakUrl(this.origin), { text });
  }

  /** The profile's config, with Hermes' defaults (read with `agentVoiceOf`). */
  config(): Promise<unknown> {
    return this.call("GET", configUrl(this.origin));
  }

  /** Merges `change` over the profile's config.yaml. */
  changeConfig(change: { config: Record<string, unknown> }): Promise<unknown> {
    return this.call("PUT", configUrl(this.origin), change);
  }

  /** Deletes a profile and all it holds; the gateway stops what runs for it first, which can take some seconds. */
  removeProfile(name: string): Promise<unknown> {
    return this.call("DELETE", profileUrl(this.origin, name), undefined, false);
  }

  private async action(url: string, body: Record<string, string>): Promise<string> {
    const { name } = await this.call<{ name?: unknown }>("POST", url, body);
    if (typeof name !== "string" || !name) throw new GatewayError("The gateway did not start it.", 200, null);
    return name;
  }

  private async patch(id: string, change: Record<string, unknown>): Promise<unknown> {
    const identity = await this.identity(id);
    // The PATCH reads its profile from the body only: without it, Hermes writes to its launch profile's store.
    return this.call("PATCH", sessionUrl(this.origin, id), { ...change, ...identity, ...(this.profile ? { profile: this.profile } : {}) });
  }

  /** Every write names the revision it read: the gateway refuses it (409) if the conversation changed since. */
  async identity(id: string): Promise<SessionMutationIdentity> {
    const snapshot = await this.call<SessionMutationSnapshot>("GET", `${sessionUrl(this.origin, id)}/mutation-snapshot`);
    if (!snapshot.exists) throw new GatewayError("The conversation no longer exists.", 404, "not_found");
    return {
      request_id: crypto.randomUUID(),
      expected_revision: snapshot.runtime_revision,
      ...(typeof snapshot.runtime_generation === "number" ? { expected_generation: snapshot.runtime_generation } : {}),
    };
  }

  private async call<T>(method: string, url: string, body?: unknown, scoped = true): Promise<T> {
    const headers: Record<string, string> = { [sessionTokenHeader]: this.token };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await this.fetchFn(scoped ? withProfile(url, this.profile) : url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = (payload as { detail?: unknown } | null)?.detail;
      const reason = typeof detail === "string" ? detail : null;
      throw new GatewayError(reason ?? `HTTP ${response.status}`, response.status, reason);
    }
    return payload as T;
  }
}

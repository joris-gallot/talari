// The web demo's gateway: a Hermes gateway played in the page, on the client's seams (a `Transport` for its socket, a
// `Fetch` for its REST routes), from what demo/scenario.ts holds. What it does not hold it answers as a gateway with
// nothing would (empty lists), or refuses with a reason the app shows.
import { deflateSync } from "zlib";
import type { Transport } from "../gateway/client";
import type { Fetch } from "../gateway/rest";
import {
  type DemoAgent,
  agents,
  conversations,
  fallbackScene,
  histories,
  inbox,
  memories,
  modelProviders,
  scenes,
  schedules,
  shortExchange,
  slashCommands,
  storedChart,
  type TaskStatus,
  titleOf,
  toolCalls,
  toolsets,
  type Turn,
  usageShape,
  workdir,
} from "./scenario";

type Json = Record<string, unknown>;
type Row = Json & { role: string; row_id: number };

/** A JSON-RPC refusal, as the gateway sends one. */
class Refused extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly reason: string | null = null,
  ) {
    super(message);
  }
}

const refusedInDemo = (what: string) => new Refused(4003, `${what} is not part of the demo.`, "demo");

/** A conversation the gateway holds: its rows, its agent, its title, and its live session once resumed or created. */
interface Held {
  id: string;
  profile: string;
  title: string | null;
  lastActive: number;
  archived: boolean;
  revision: number;
  rows: Row[];
  listed: boolean;
}

/** A live session: the policy it runs with, its turn while one runs. */
interface Live {
  id: string;
  stored: string;
  model: string;
  provider: string;
  effort: string;
  turns: number;
  running: { stop: boolean; steered: string[]; answer: string } | null;
  /** Messages queued with Option-Return, oldest first: each runs as its own turn once the running one ends. */
  queued: { admission: string; sequence: number; text: string; steering?: boolean }[];
}

/** `pace` scales every pause of a turn: 1 as a real agent streams, 0 at once (tests). */
export interface DemoOptions {
  pace?: number;
}

export class DemoGateway implements Transport {
  closeCode: number | null = null;
  private frames: (string | null)[] = [];
  private waiting: ((frame: string | null) => void) | null = null;
  private readonly now = Date.now() / 1000;
  private readonly held = new Map<string, Held>();
  private readonly lives = new Map<string, Live>();
  private readonly profiles: (DemoAgent & { revision: number; avatar?: string | null })[];
  private readonly runs = Object.fromEntries(Object.entries(inbox).map(([profile, runs]) => [profile, runs.map((run) => ({ ...run }))]));
  private readonly souls = new Map<string, string>();
  private readonly skillFiles = new Map<string, string>();
  private created = 0;
  private readonly pace: number;

  constructor(options: DemoOptions = {}) {
    this.pace = options.pace ?? 1;
    this.profiles = agents.map((agent) => ({ ...agent, revision: 1 }));
    for (const agent of agents) this.souls.set(agent.name, agent.soul);
    for (const c of conversations) {
      const at = this.now - c.ago;
      const rows = (histories[c.id] ?? shortExchange)(at, c.title) as Row[];
      this.held.set(c.id, { id: c.id, profile: c.profile, title: c.title, lastActive: at, archived: !!c.archived, revision: 1, rows, listed: true });
    }
    for (const [profile, items] of Object.entries(this.runs)) {
      for (const run of items) {
        const at = this.now - run.ago;
        const rows: Row[] = [
          { role: "user", content: run.prompt, row_id: 1, timestamp: at - 60 },
          { role: "assistant", content: run.answer, row_id: 2, finish_reason: "stop", timestamp: at },
        ];
        this.held.set(run.id, { id: run.id, profile, title: run.name, lastActive: at, archived: false, revision: 1, rows, listed: false });
      }
    }
    const [own, ...others] = this.profiles;
    this.event("gateway.ready", null, {
      heartbeat: false,
      resumed_handshake: true,
      skin_profile: own.name,
      skin: own.skin,
      profile_skins: Object.fromEntries(others.map((agent) => [agent.name, { ...agent.skin, profile: agent.name }])),
    });
  }

  // The socket.

  async write(data: string) {
    const message = JSON.parse(data) as { id?: string; method?: string; params?: Json };
    // The client's answer to a request the gateway sent: the demo sends none.
    if (!message.method || message.id === undefined) return;
    const { id, method } = message;
    const params = message.params ?? {};
    queueMicrotask(() => {
      try {
        this.push({ jsonrpc: "2.0", id, result: this.answer(method, params) });
      } catch (error) {
        const refused = error instanceof Refused ? error : new Refused(5000, String(error));
        this.push({ jsonrpc: "2.0", id, error: { code: refused.code, message: refused.message, ...(refused.reason ? { data: { reason: refused.reason } } : {}) } });
      }
    });
  }

  read(): Promise<string | null> {
    const next = this.frames.shift();
    if (next !== undefined) return Promise.resolve(next);
    return new Promise((resolve) => (this.waiting = resolve));
  }

  async close() {
    this.closeCode = 1000;
    this.deliver(null);
  }

  private push(message: unknown) {
    this.deliver(JSON.stringify(message));
  }

  private deliver(frame: string | null) {
    const waiting = this.waiting;
    this.waiting = null;
    if (waiting) waiting(frame);
    else this.frames.push(frame);
  }

  private event(type: string, session: string | null, payload: Json) {
    this.push({ jsonrpc: "2.0", method: "event", params: { type, session_id: session, payload } });
  }

  // Requests.

  private answer(method: string, params: Json): unknown {
    const profile = typeof params.profile === "string" ? params.profile : "default";
    switch (method) {
      case "client.hello":
      case "client.capabilities":
      case "gateway.ping":
        return {};
      case "profiles.list":
        return { profiles: this.profiles.map((agent) => this.profileRow(agent)), bot_mode_protocol: true, install_id: "demo" };
      case "profiles.get_asset": {
        const data = this.pictureOf(String(params.name));
        return data ? { found: true, mime: "image/png", size: data.length, data } : { found: false };
      }
      case "profiles.set_asset": {
        const agent = this.agent(String(params.name));
        agent.avatar = params.clear ? null : String(params.data ?? "");
        return { ok: true, asset: "avatar" };
      }
      case "profiles.describe":
        return this.describe(this.agent(String(params.name)));
      case "profiles.configure":
        return this.configure(this.agent(String(params.name)), params);
      case "profiles.create":
        throw new Refused(4062, "The demo keeps its three agents: connect Talari to your own gateway to make one.", "demo");
      case "session.create":
        return this.create(profile);
      case "session.resume":
        return this.resume(String(params.session_id));
      case "session.detach":
        return { session_id: params.session_id, subscription_id: params.subscription_id, detached: true };
      case "session.close":
        throw new Refused(-32601, "Method not found");
      case "prompt.submit": {
        const live = this.live(params);
        if (params.queued && live.running) return this.enqueue(live, String(params.text ?? ""));
        return this.submit(live, String(params.text ?? ""));
      }
      case "prompt.cancel":
      case "prompt.steer_queued":
      case "prompt.send_queued_next":
        return this.onQueued(this.live(params), method, String(params.admission_id ?? ""));
      case "prompt.resume_queue":
        return { status: "resumed" };
      case "session.steer": {
        const live = this.live(params);
        if (!live.running) return { status: "rejected", text: params.text };
        live.running.steered.push(String(params.text ?? ""));
        return { status: "queued", text: params.text };
      }
      case "session.interrupt": {
        const live = this.live(params);
        if (live.running) live.running.stop = true;
        return { status: "interrupted" };
      }
      case "session.mutate":
        return this.mutate(this.live(params), params);
      case "session.context_breakdown": {
        const live = this.live(params);
        return contextOf(live.turns, live.model);
      }
      case "message.react":
        return this.react(this.live(params), params);
      case "approval.respond":
      case "clarify.respond":
        return { status: "resolved", prompt_id: params.prompt_id };
      case "image.attach_bytes":
      case "image.detach":
      case "file.attach":
        throw refusedInDemo("Attaching files");
      case "complete.slash":
        return this.completeSlash(String(params.text ?? ""));
      case "commands.catalog":
        return { commands: Object.fromEntries(slashCommands.map(([name]) => [`/${name}`, { desktop: null, slash_exec: true }])) };
      case "slash.exec":
        return this.slash(String(params.session_id ?? ""), String(params.command ?? ""));
      case "command.dispatch":
        throw new Refused(4018, `not a quick/plugin/bundle/skill command: /${String(params.name)}`);
      case "complete.path":
        return { items: [] };
      case "config.get":
        return { cwd: workdir.cwd, branch: workdir.branch };
      case "inbox.list": {
        const items = (this.runs[profile] ?? []).map((run) => ({
          session_id: run.id,
          job_id: run.job,
          job_name: run.name,
          delivered_at: this.now - run.ago,
          preview: run.answer,
          unread: run.unread,
          running: false,
        }));
        return { items, unread_count: items.filter((item) => item.unread).length };
      }
      case "inbox.read": {
        const run = Object.values(this.runs)
          .flat()
          .find((item) => item.id === params.session_id);
        if (!run) throw new Refused(4004, "not_found", "not_found");
        run.unread = params.read === false;
        return { session_id: run.id, unread: run.unread };
      }
      default:
        throw new Refused(-32601, "Method not found");
    }
  }

  private agent(name: string) {
    const found = this.profiles.find((agent) => agent.name === name);
    if (!found) throw new Refused(4064, "profile not found", "profile_not_found");
    return found;
  }

  private profileRow(agent: (typeof this.profiles)[number]) {
    return {
      name: agent.name,
      is_default: agent.name === "default",
      model: agent.model,
      provider: agent.provider,
      description: agent.description,
      display_name: agent.name === "default" ? "" : agent.title,
      skill_count: agent.skills.length,
      has_avatar: !!this.pictureOf(agent.name),
      ui_meta: { "hermes-bots": { title: agent.title, ...(agent.color ? { color: agent.color, custom: true } : {}) } },
      ui_meta_revisions: { "hermes-bots": agent.revision },
    };
  }

  private pictureOf(name: string): string | null {
    const agent = this.profiles.find((row) => row.name === name);
    if (!agent) return null;
    if (agent.avatar === undefined) agent.avatar = `data:image/png;base64,${Buffer.from(orb(agent.gradient)).toString("base64")}`;
    return agent.avatar || null;
  }

  private describe(agent: DemoAgent) {
    return {
      name: agent.name,
      description: agent.description,
      soul: this.souls.get(agent.name) ?? "",
      model: { provider: agent.provider, default: agent.model },
      skills: agent.skills.map((name) => ({ name, enabled: true })),
      toolsets: toolsets.map((set) => ({ name: set.name, label: set.label, description: set.description, tool_count: set.tools, enabled: set.on })),
      toolsets_pinned: false,
      mcp_servers: [],
    };
  }

  private configure(agent: (typeof this.profiles)[number], params: Json) {
    const applied: Json = {};
    const meta = (params.ui_meta as Record<string, Json> | undefined)?.["hermes-bots"];
    if (meta) {
      if (typeof meta.title === "string") agent.title = meta.title;
      if (typeof meta.color === "string") agent.color = meta.color;
      else if ("color" in meta) agent.color = undefined;
      agent.revision++;
      Object.assign(applied, { ui_meta: true, ui_meta_revisions: { "hermes-bots": agent.revision } });
    }
    if (typeof params.soul === "string") {
      this.souls.set(agent.name, params.soul);
      applied.soul = true;
    }
    if (typeof params.description === "string") {
      agent.description = params.description.trim();
      applied.description = true;
    }
    if (typeof params.model === "string" && params.model) {
      agent.model = params.model;
      if (typeof params.provider === "string" && params.provider) agent.provider = params.provider;
      applied.model = true;
    }
    for (const section of ["enabled_toolsets", "disabled_skills", "enabled_mcp_servers"])
      if (section in params) throw refusedInDemo("Changing an agent's tools");
    return { ok: true, applied };
  }

  // Sessions.

  private live(params: Json): Live {
    const live = this.lives.get(String(params.session_id ?? ""));
    if (!live) throw new Refused(4004, "session not found", "session_not_found");
    return live;
  }

  private info(live: Live) {
    return {
      title: this.held.get(live.stored)?.title ?? null,
      model: live.model,
      provider: live.provider,
      reasoning_effort: live.effort,
      usage: live.turns ? usageOf(live.turns, live.model) : null,
      cwd: workdir.cwd,
      branch: workdir.branch,
    };
  }

  private open(held: Held): Live {
    const id = `live-${held.id}`;
    let live = this.lives.get(id);
    if (!live) {
      const agent = this.profiles.find((row) => row.name === held.profile) ?? this.profiles[0];
      live = { id, stored: held.id, model: agent.model, provider: agent.provider, effort: "medium", turns: held.rows.length ? 1 : 0, running: null, queued: [] };
      this.lives.set(id, live);
    }
    return live;
  }

  private create(profile: string) {
    this.agent(profile);
    const id = `d${++this.created}`;
    const held: Held = { id, profile, title: null, lastActive: Date.now() / 1000, archived: false, revision: 1, rows: [], listed: false };
    this.held.set(id, held);
    const live = this.open(held);
    return { session_id: live.id, stored_session_id: id, messages: [], execution_generation: 1, revision: 1, subscription_id: `sub-${id}`, info: this.info(live) };
  }

  private resume(id: string) {
    const held = this.held.get(id);
    if (!held) throw new Refused(4004, "session not found", "session_not_found");
    const live = this.open(held);
    return {
      session_id: live.id,
      stored_session_id: id,
      messages: held.rows.map((row) => ({ ...row })),
      execution_generation: 1,
      running: !!live.running,
      ...(live.running ? { inflight: { user: lastUser(held.rows), assistant: live.running.answer, streaming: true } } : {}),
      prompts: [],
      revision: held.revision,
      subscription_id: `sub-${id}`,
      info: this.info(live),
    };
  }

  private submit(live: Live, text: string) {
    if (live.running) throw new Refused(4009, "session busy", "session_busy");
    const match = scenes.find((scene) => scene.when.test(text));
    const turn = match ? match.turn(text) : fallbackScene(text);
    live.running = { stop: false, steered: [], answer: "" };
    void this.play(live, text, turn);
    return { status: "started", execution_generation: 1 };
  }

  private mutate(live: Live, params: Json) {
    const operation = String(params.operation ?? "");
    const payload = (params.payload ?? {}) as Json;
    const held = this.held.get(live.stored)!;
    if (operation === "model" || operation === "reasoning") {
      if (operation === "model") {
        live.model = String(payload.model ?? live.model);
        live.provider = String(payload.provider ?? live.provider);
      } else live.effort = String(payload.effort ?? live.effort);
      setTimeout(() => this.event("session.info", live.id, this.info(live)), 50);
      return { session_id: live.id, operation, revision: ++held.revision };
    }
    if (live.running) throw new Refused(4009, "session busy", "session_busy");
    if (operation === "rewind") {
      const at = held.rows.findIndex((row) => row.row_id === payload.target_message_id && row.role === "user");
      if (at < 0) throw new Refused(4001, "target user message is no longer in session history", "invalid_params");
      const dropped = held.rows.splice(at);
      return {
        session_id: live.id,
        operation,
        status: "applied",
        revision: ++held.revision,
        rewound_count: dropped.length,
        target_message: { role: "user", content: dropped[0].content, id: payload.target_message_id },
      };
    }
    throw refusedInDemo(operation === "branch" ? "Branching a conversation" : "Moving a conversation");
  }

  private completeSlash(text: string) {
    if (text.includes(" ")) return { items: [], replace_from: text.lastIndexOf(" ") + 1 };
    const typed = text.slice(1).toLowerCase();
    return {
      items: slashCommands.filter(([name]) => name.startsWith(typed)).map(([name, meta]) => ({ text: name, display: `/${name}`, meta, kind: "command" })),
      replace_from: 1,
    };
  }

  private slash(session: string, command: string) {
    const [name] = command.trim().split(/\s+/);
    const live = this.lives.get(session);
    if (name === "usage" && live) {
      const usage = usageOf(Math.max(1, live.turns), live.model);
      return {
        output: `Model     ${live.model}\nTokens    ${usage.total.toLocaleString("en-US")} (${usage.input.toLocaleString("en-US")} in, ${usage.output.toLocaleString("en-US")} out)\nContext   ${usage.context_percent}% of ${usage.context_max.toLocaleString("en-US")}\nCost      $${usage.cost_usd.toFixed(3)} (estimated)`,
      };
    }
    if (name === "status") return { output: `Session   ${session}\nFolder    ${workdir.cwd}\nRunning   ${live?.running ? "yes" : "no"}` };
    if (slashCommands.some(([known]) => known === name)) throw refusedInDemo(`/${name}`);
    throw new Refused(4018, `unknown command: /${name}`);
  }

  // A turn, streamed as the gateway streams one: its message, thoughts, calls, plan and answer, then its end.

  private admissions = 0;

  /** A message queued while a turn runs, as Hermes' session FIFO holds it. */
  private enqueue(live: Live, text: string) {
    const admission = `adm-${++this.admissions}`;
    live.queued.push({ admission, sequence: this.admissions, text });
    this.publishQueue(live);
    return { admission_id: admission, status: "queued", execution_generation: null };
  }

  private onQueued(live: Live, method: string, admission: string) {
    const found = live.queued.find((each) => each.admission === admission);
    if (!found) throw new Refused(4040, "no such queued message", "not_found");
    if (method === "prompt.cancel") live.queued.splice(live.queued.indexOf(found), 1);
    else if (method === "prompt.steer_queued") {
      if (!live.running) throw new Refused(4009, "no turn is running", "session_idle");
      found.steering = true;
      live.running.steered.push(found.text);
    } else {
      // Stop and send now: it goes first, and the running turn stops.
      live.queued.splice(live.queued.indexOf(found), 1);
      live.queued.unshift(found);
      if (live.running) live.running.stop = true;
    }
    this.publishQueue(live);
    return { admission_id: admission, status: "queued", execution_generation: null };
  }

  /** The queue as `session.info`'s `pending`, a moment after the request that changed it is answered. */
  private publishQueue(live: Live) {
    const pending = live.queued.map((each) => ({
      admission_id: each.admission,
      sequence: each.sequence,
      text: each.text,
      status: each.steering ? "started" : "queued",
      ...(each.steering ? { steering: true } : {}),
      controls: ["steer", "send_next", "replace"],
    }));
    setTimeout(() => this.event("session.info", live.id, { ...this.info(live), pending, queue_held: false }), 0);
  }

  /** At a turn's end: a message handed to it was read; the next one queued starts its own turn. */
  private async runQueued(live: Live) {
    live.queued = live.queued.filter((each) => !each.steering);
    const next = live.queued.shift();
    this.publishQueue(live);
    if (!next) return;
    await this.pause(400);
    if (!live.running) this.submit(live, next.text);
  }

  private async play(live: Live, text: string, turn: Turn) {
    const held = this.held.get(live.stored)!;
    const turnId = `t${Date.now().toString(36)}`;
    const running = live.running!;
    const session = live.id;
    const userRow = this.store(held, { role: "user", content: text, timestamp: Date.now() / 1000 });
    this.event("message.start", session, { turn_id: turnId, user_text: text });
    const statuses = new Map<string, TaskStatus>((turn.tasks ?? []).map((task) => [task.id, "pending"]));
    let revision = 0;
    let calls = 0;
    let reasoning = "";
    for (const step of turn.steps) {
      if (running.stop) break;
      switch (step.kind) {
        case "think":
          for (const piece of pieces(step.text, 24)) {
            reasoning += piece;
            this.event("reasoning.delta", session, { turn_id: turnId, text: piece });
            await this.pause(40);
          }
          break;
        case "say":
          for (const piece of pieces(step.text, step.text.startsWith("```") ? 64 : 18)) {
            if (running.stop) break;
            running.answer += piece;
            this.event("message.delta", session, { turn_id: turnId, text: piece });
            await this.pause(step.text.startsWith("```") ? 30 : 45);
          }
          break;
        case "tool": {
          const id = `${turnId}c${++calls}`;
          const preview = step.preview ?? String(step.args?.command ?? step.args?.query ?? "");
          this.event("tool.start", session, { tool_id: id, name: step.name, preview, args: step.args ?? {} });
          await this.pause(step.seconds * 1000);
          this.event("tool.complete", session, {
            tool_id: id,
            name: step.name,
            summary: step.summary ?? "",
            duration_s: step.seconds,
            args: step.args ?? {},
            ...(step.result === undefined ? {} : { result: step.result }),
          });
          break;
        }
        case "plan": {
          for (const [task, status] of Object.entries(step.statuses)) statuses.set(task, status);
          const id = `${turnId}todo${++revision}`;
          this.event("tool.start", session, { tool_id: id, name: "todo_list", preview: "update plan" });
          this.event("tool.complete", session, { tool_id: id, name: "todo_list", summary: `${revision} update`, duration_s: 0 });
          this.event("todo.updated", session, {
            revision,
            todos: (turn.tasks ?? []).map((task) => ({ id: task.id, content: task.content, status: statuses.get(task.id), ...(task.parent ? { parent: task.parent } : {}) })),
          });
          break;
        }
        case "wait":
          await this.pause(step.ms);
          break;
      }
      // A message sent during the turn is read after the step that was running.
      const read = running.steered.splice(0);
      if (read.length && live.queued.some((each) => each.steering)) {
        live.queued = live.queued.filter((each) => !each.steering);
        this.publishQueue(live);
      }
      if (read.length) {
        const noted = `\n\nNoted: ${read.join(" ")}\n\n`;
        running.answer += noted;
        this.event("message.delta", session, { turn_id: turnId, text: noted });
      }
    }
    const stopped = running.stop;
    const answer = running.answer;
    const answerRow = answer ? this.store(held, { role: "assistant", content: answer, finish_reason: stopped ? "interrupted" : "stop", timestamp: Date.now() / 1000, ...(reasoning ? { reasoning } : {}) }) : null;
    live.running = null;
    live.turns++;
    this.event("message.complete", session, {
      turn_id: turnId,
      status: stopped ? "interrupted" : "complete",
      persisted_turn: { row_ids: [userRow, ...(answerRow ? [answerRow] : [])], complete: true, user_row_id: userRow, final_assistant_row_id: answerRow },
    });
    this.event("session.usage", session, { usage: usageOf(live.turns, live.model) });
    if (!held.title) {
      held.title = titleOf(text);
      this.event("session.title", session, { title: held.title });
    }
    if (live.queued.length) return this.runQueued(live);
    if (turn.suggestion && !stopped) {
      await this.pause(500);
      this.event("prompt.suggestion", session, { turn_id: turnId, text: turn.suggestion });
    }
  }

  /** The user's reaction on a row, Hermes' Tapback: one per author, the same emoji or `null` takes it off. */
  private react(live: Live, params: Json) {
    const held = this.held.get(live.stored);
    const rows = held?.rows ?? [];
    const target = typeof params.row_id === "number" ? params.row_id : rows.findLast((row) => row.role === params.newest_role)?.row_id;
    const row = rows.find((each) => each.row_id === target && (each.role === "user" || each.role === "assistant"));
    if (!row) throw new Refused(4040, "message not found in this session");
    const kept = ((row.display_metadata as { reactions?: Json[] } | undefined)?.reactions ?? []) as Json[];
    const mine = kept.find((reaction) => reaction.author === "user");
    const reactions = kept.filter((reaction) => reaction.author !== "user");
    if (typeof params.emoji === "string" && mine?.emoji !== params.emoji) reactions.push({ emoji: params.emoji, author: "user", at: Date.now() / 1000 });
    row.display_metadata = { reactions };
    return { row_id: row.row_id, reactions };
  }

  /** Keeps a row of the conversation, which becomes the most recently active, and returns its id. */
  private store(held: Held, row: Json): number {
    const id = Math.max(0, ...held.rows.map((r) => r.row_id)) + 1;
    held.rows.push({ ...row, row_id: id } as Row);
    held.lastActive = Date.now() / 1000;
    held.listed = true;
    return id;
  }

  private pause(ms: number): Promise<void> {
    return ms * this.pace > 0 ? new Promise((resolve) => setTimeout(resolve, ms * this.pace)) : Promise.resolve();
  }

  // The REST routes.

  /** The Webapp's REST routes, as `GatewayRest` calls them. */
  readonly fetch: Fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    const parsed = new URL(url);
    const query = Object.fromEntries(parsed.searchParams.entries());
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Json) : {};
    let status = 200;
    let payload: unknown;
    try {
      payload = this.route(method, decodeURIComponent(parsed.pathname), query, body);
    } catch (error) {
      status = error instanceof RouteError ? error.status : 500;
      payload = { detail: error instanceof Error ? error.message : String(error) };
    }
    return { ok: status < 400, status, json: async () => payload };
  };

  private route(method: string, path: string, query: Record<string, string>, body: Json): unknown {
    const profile = query.profile || (typeof body.profile === "string" ? body.profile : "default");
    const get = method === "GET";
    if (get && path === "/api/profiles/sessions") return this.list(query, query.profile && query.profile !== "all" ? query.profile : null);
    if (get && path === "/api/sessions") return this.list(query, profile);
    if (get && path === "/api/sessions/search") return this.search(query.q ?? "", profile);
    if (get && path === "/api/model/options") {
      const agent = this.agent(profile);
      return { model: agent.model, provider: agent.provider, providers: modelProviders };
    }
    if (get && (path === "/api/fs/read-data-url" || path === "/api/media")) {
      if (query.path !== storedChart) throw new RouteError(404, "File not found");
      return { dataUrl: `data:image/png;base64,${Buffer.from(chart()).toString("base64")}` };
    }
    const session = /^\/api\/sessions\/([^/]+)(\/mutation-snapshot)?$/.exec(path);
    if (session) return this.sessionRoute(method, session[1], !!session[2], query, body);
    if (path === "/api/config") {
      if (method === "PUT") return { ok: true };
      return { tts: { provider: "edge", edge: { voice: "en-US-AriaNeural" } }, display: { message_reactions: true }, model_context_length: 0 };
    }
    if (method === "POST" && path === "/api/audio/speak") throw new RouteError(400, "Reading aloud is not part of the demo.");
    if (path === "/api/cron/jobs" && get) return (schedules[profile] ?? []).map((job) => this.job(job));
    if (path.startsWith("/api/cron/")) throw new RouteError(403, "Scheduled tasks stay as they are in the demo.");
    if (get && path === "/api/learning/graph") return this.memoryGraph(profile);
    if (get && path === "/api/memory") return { active: "", providers: [], pending_count: 0 };
    if (path.startsWith("/api/memory") || path.startsWith("/api/learning/")) throw new RouteError(403, "The demo's agents keep their memory as it is.");
    if (get && path === "/api/analytics/usage") return analytics(profile, Number(query.days) || 30);
    if (get && path === "/api/skills/hub/sources") return { sources: [], index_available: false, featured: [], installed: {} };
    if (get && path === "/api/skills/hub/official") return { skills: [] };
    if (get && path === "/api/skills/hub/search") return { results: [], source_counts: {}, timed_out: [], installed: {} };
    if (path.startsWith("/api/skills/hub/") || path.startsWith("/api/actions/")) throw new RouteError(403, "The skills hub is not part of the demo.");
    if (path === "/api/skills/content" && get) {
      const content = this.skillFiles.get(`${profile}/${query.name}`);
      if (content !== undefined) return { name: query.name, content };
      if (!this.agent(profile).skills.includes(query.name ?? "")) throw new RouteError(404, `Skill '${query.name}' not found.`);
      return { name: query.name, content: `---\nname: ${query.name}\ndescription: "A skill."\n---\n` };
    }
    if ((path === "/api/skills" && method === "POST") || (path === "/api/skills/content" && method === "PUT")) {
      this.skillFiles.set(`${profile}/${String(body.name)}`, String(body.content ?? ""));
      return { success: true, message: `Skill '${String(body.name)}' saved.` };
    }
    if (get && /^\/api\/tools\/toolsets\/[^/]+\/config$/.test(path)) return { name: path.split("/")[4], has_category: false, providers: [], active_provider: null };
    if (get && /^\/api\/tools\/toolsets\/[^/]+\/models$/.test(path)) return { has_models: false, models: [], current: null, default: null };
    if (path.startsWith("/api/tools/")) throw new RouteError(403, "Tool providers are not part of the demo.");
    if (method === "DELETE" && path.startsWith("/api/profiles/")) throw new RouteError(400, "The demo keeps its three agents.");
    throw new RouteError(404, "Not Found");
  }

  private list(query: Record<string, string>, profile: string | null) {
    const shelf = query.archived ?? "exclude";
    const limit = Math.min(Number(query.limit) || 20, 500);
    const offset = Number(query.offset) || 0;
    const rows = [...this.held.values()]
      .filter((held) => held.listed && (!profile || held.profile === profile) && (shelf === "include" || held.archived === (shelf === "only")))
      .sort((a, b) => b.lastActive - a.lastActive)
      .map((held) => this.summary(held));
    const totals = Object.fromEntries(this.profiles.filter((agent) => !profile || agent.name === profile).map((agent) => [agent.name, rows.filter((row) => row.profile === agent.name).length]));
    return { sessions: rows.slice(offset, offset + limit), total: rows.length, profile_totals: totals, limit, offset, errors: [] };
  }

  private summary(held: Held) {
    const first = held.rows.find((row) => row.role === "user");
    return {
      id: held.id,
      profile: held.profile,
      title: held.title,
      preview: typeof first?.content === "string" ? first.content.slice(0, 80) : "",
      last_active: held.lastActive,
      message_count: held.rows.length,
      archived: held.archived,
    };
  }

  private search(text: string, profile: string) {
    const q = text.trim().toLowerCase();
    const results = [...this.held.values()]
      .filter((held) => held.listed && held.profile === profile && q && (held.title ?? "").toLowerCase().includes(q))
      .map((held) => {
        const title = held.title ?? "";
        const at = title.toLowerCase().indexOf(q);
        return {
          session_id: held.id,
          title,
          snippet: `${title.slice(0, at)}>>>${title.slice(at, at + q.length)}<<<${title.slice(at + q.length)}`,
          last_active: held.lastActive,
          archived: held.archived,
        };
      });
    return { results };
  }

  private sessionRoute(method: string, id: string, snapshot: boolean, query: Record<string, string>, body: Json) {
    const held = this.held.get(id);
    if (snapshot) return { session_id: id, exists: !!held, runtime_revision: held?.revision ?? 0, runtime_generation: held ? 1 : null };
    if (!held) throw new RouteError(404, "not_found");
    const fence = method === "DELETE" ? query : body;
    if (Number(fence.expected_revision) !== held.revision) throw new RouteError(409, "revision_conflict");
    if (method === "PATCH") {
      if (typeof body.title === "string") held.title = body.title;
      if (typeof body.archived === "boolean") held.archived = body.archived;
      return { ok: true, revision: ++held.revision };
    }
    if (method === "DELETE") {
      this.held.delete(id);
      return { ok: true, deleted_ids: [id] };
    }
    throw new RouteError(405, "Method Not Allowed");
  }

  private job(job: (typeof schedules)[string][number]) {
    const iso = (at: number) => new Date(at * 1000).toISOString();
    return {
      id: job.id,
      name: job.name,
      prompt: job.prompt,
      schedule: { kind: "cron", display: job.display, expr: job.display },
      schedule_display: job.display,
      enabled: !job.paused,
      state: job.paused ? "paused" : "scheduled",
      deliver: "inbox",
      next_run_at: job.next === null ? null : iso(this.now + job.next),
      last_run_at: null,
      last_status: null,
      last_error: null,
    };
  }

  private memoryGraph(profile: string) {
    const kept = memories[profile] ?? { memory: [], user: [] };
    const cards = [
      ...kept.memory.map((text) => ({ source: "memory", text })),
      ...kept.user.map((text) => ({ source: "profile", text })),
    ].map(({ source, text }, index) => ({ source, timestamp: Math.floor(this.now), title: text.slice(0, 80), body: text, fingerprint: fingerprint(text), index }));
    return {
      nodes: cards.map((card) => ({ id: `memory:${card.source}:${card.index}:${card.fingerprint}`, label: card.title, kind: "memory", memorySource: card.source, category: "memory" })),
      edges: [],
      clusters: [],
      stats: {},
      memory: cards.map(({ index: _, ...card }) => card),
    };
  }
}

class RouteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const lastUser = (rows: readonly Row[]) => {
  const row = [...rows].reverse().find((r) => r.role === "user");
  return typeof row?.content === "string" ? row.content : "";
};

/** `text` in pieces of about `size` characters, cut after a space where one is near. */
function pieces(text: string, size: number): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < text.length) {
    let end = Math.min(text.length, at + size);
    const space = text.lastIndexOf(" ", end);
    if (end < text.length && space > at + size / 2) end = space + 1;
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

/** What fills the context `usageOf` reports, by part, as `session.context_breakdown` answers. */
function contextOf(turns: number, model: string) {
  const usage = usageOf(Math.max(1, turns), model);
  const fixed: [string, number][] = [
    ["system_prompt", 6_100],
    ["tool_definitions", 7_400],
    ["skills", 2_300],
    ["memory", 500],
  ];
  const conversation = usage.context_used - fixed.reduce((sum, [, tokens]) => sum + tokens, 0);
  return {
    categories: [...fixed, ["conversation", conversation] as const].map(([id, tokens]) => ({ id, label: id, tokens })),
    estimated_total: usage.context_used,
    context_used: usage.context_used,
    context_max: usage.context_max,
    context_percent: usage.context_percent,
    model,
  };
}

function usageOf(turns: number, model: string) {
  const used = 18_400 + 9_200 * turns;
  return {
    model,
    input: used - 2_100,
    output: 2_100 + 400 * turns,
    reasoning: 900 * turns,
    total: used + 400 * turns,
    calls: 2 + 3 * turns,
    context_used: used,
    context_max: 200_000,
    context_percent: Math.round(used / 2_000),
    cache_hit_pct: 62,
    cost_usd: 0.042 + 0.031 * turns,
    cost_status: "estimated",
  };
}

/** A profile's usage over `days`, summed by day and by model, as `/api/analytics/usage` answers; the same on every read. */
function analytics(profile: string, days: number) {
  const shape = usageShape[profile] ?? { models: [], tokens: 0 };
  const byModel = new Map(shape.models.map(([model]) => [model, { model, input_tokens: 0, output_tokens: 0, estimated_cost: 0, sessions: 0, api_calls: 0 }]));
  const daily: Json[] = [];
  const today = new Date();
  for (let back = days - 1; back >= 0; back--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const ordinal = Math.floor(date.getTime() / 86_400_000);
    // Quiet weekends, a busy stretch mid-month, nothing on some days.
    let wave = 0.6 + 0.4 * Math.sin(ordinal / 3) + (date.getDate() >= 10 && date.getDate() <= 16 ? 0.5 : 0);
    if (date.getDay() === 0 || date.getDay() === 6) wave *= 0.25;
    if (ordinal % 9 === 0 || !shape.models.length) continue;
    const row = { day: date.toISOString().slice(0, 10), input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, reasoning_tokens: 0, estimated_cost: 0, actual_cost: 0, sessions: 0, api_calls: 0 };
    shape.models.forEach(([model, price], index) => {
      const share = shape.models.length > 1 ? (index === 0 ? 0.8 : 0.2) : 1;
      const tokens = Math.floor(shape.tokens * wave * share);
      const sessions = Math.max(1, Math.floor(4 * wave * share));
      const cost = Math.round((tokens / 1000) * price * 10_000) / 10_000;
      for (const target of [row, byModel.get(model)!]) {
        target.input_tokens += Math.floor(tokens * 0.85);
        target.output_tokens += tokens - Math.floor(tokens * 0.85);
        target.estimated_cost += cost;
        target.sessions += sessions;
        target.api_calls += sessions * 6;
      }
    });
    daily.push(row);
  }
  const sum = (key: string) => daily.reduce((total, row) => total + (row[key] as number), 0);
  const scale = days / 30;
  const tools = daily.length ? toolCalls.map(([tool, n]) => ({ tool, count: Math.max(1, Math.floor(n * scale)) })) : [];
  const calls = tools.reduce((total, tool) => total + tool.count, 0);
  return {
    daily,
    by_model: [...byModel.values()],
    by_task: [],
    totals: {
      total_input: sum("input_tokens"),
      total_output: sum("output_tokens"),
      total_cache_read: 0,
      total_reasoning: 0,
      total_estimated_cost: Math.round(sum("estimated_cost") * 10_000) / 10_000,
      total_actual_cost: 0,
      total_sessions: sum("sessions"),
      total_api_calls: sum("api_calls"),
    },
    period_days: days,
    skills: { summary: {}, top_skills: [] },
    tools: tools.map((tool) => ({ ...tool, percentage: (tool.count / calls) * 100 })),
  };
}

/** A short, stable fingerprint of a memory entry's text, as the graph names its node. */
function fingerprint(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

// Pictures the demo draws: the agents' and a chart a conversation attached.

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A plain RGB PNG, `pixel(x, y)` giving each color. */
function png(width: number, height: number, pixel: (x: number, y: number) => readonly number[]): Uint8Array {
  const raw = new Uint8Array(height * (width * 3 + 1));
  let at = 0;
  for (let y = 0; y < height; y++) {
    raw[at++] = 0;
    for (let x = 0; x < width; x++) for (const channel of pixel(x, y)) raw[at++] = channel;
  }
  const chunk = (kind: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set([...kind].map((c) => c.charCodeAt(0)), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** An agent's picture: a diagonal gradient from `start` to `end`, lit by a soft glow at its top left. */
function orb([start, end]: DemoAgent["gradient"], size = 96): Uint8Array {
  return png(size, size, (x, y) => {
    const t = (x + y) / (2 * size);
    const glow = Math.max(0, 1 - Math.hypot(x - size * 0.3, y - size * 0.28) / (size * 0.62)) ** 2 * 0.45;
    return start.map((a, i) => Math.round((a + (end[i] - a) * t) * (1 - glow) + 255 * glow));
  });
}

/** A bar chart: rising graphite bars on paper. */
const chart = () => png(160, 120, (x, y) => (x % 40 >= 20 && x % 40 <= 34 && y > 110 - (Math.floor(x / 40) + 1) * 22 ? [60, 54, 48] : [236, 231, 224]));

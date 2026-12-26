// The Agent Settings window: whether it shows, the agent and tab it shows, and each agent's personality being edited.
import { signal } from "nsh";
import { Window } from "nsh/desktop";
import { onGatewayReady } from "./connection";
import { defaultProfile, profileRow, readSoul, writeSoul } from "./profiles";

export const agentsWindowId = "agents";

export type AgentTab = "general" | "personality";

/** An agent's SOUL.md in the editor: the gateway's text as last read (`base`), the edit over it, and where saving stands. */
export interface SoulEdit {
  state: "loading" | "ready" | "failed";
  base: string;
  draft: string;
  saving: boolean;
  error: string | null;
  /** The gateway's text when it changed since `base` was read: the user keeps theirs or replaces it. */
  theirs: string | null;
}

const shown = signal(false);
const picked = signal<string | null>(null);
const tab = signal<AgentTab>("general");
const souls = signal<Record<string, SoulEdit>>({});
const reads = new Map<string, number>();

/** Whether the Agent Settings window is open (tracked where it is read). */
export const agentsShown = () => shown();

/** The agent the window shows: the one picked while the gateway lists it, else the default one (tracked where it is read). */
export const shownAgent = () => (profileRow(picked()) ? picked() : defaultProfile());

/** The tab the window shows (tracked where it is read). */
export const agentTab = () => tab();

/** Opens the Agent Settings window, or brings it to the front; on `agent` when given, else on the one it shows. */
export function openAgents(agent?: string | null) {
  if (agent) picked.set(agent);
  if (shown()) Window.get(agentsWindowId)?.focus();
  else shown.set(true);
}

/** Shows another agent in the window. */
export const pickAgent = (agent: string) => picked.set(agent);

/** Shows another tab in the window. */
export const showAgentTab = (next: AgentTab) => tab.set(next);

/** The Agent Settings window closed, or is to close. */
export const closeAgents = () => shown.set(false);

/** An agent's personality in the editor, `null` before it was asked for (tracked where it is read). */
export const agentSoul = (agent: string) => souls()[agent] ?? null;

/** Whether the editor's text differs from the gateway's. */
export const soulEdited = (edit: SoulEdit) => edit.state === "ready" && edit.draft !== edit.base;

/** Reads an agent's personality from the gateway, unless it is being edited; `again` reads it after a failure too. */
export async function loadSoul(agent: string, again = false) {
  const known = souls()[agent];
  if (known && (known.state === "loading" || soulEdited(known) || (known.state === "ready" && !again))) return;
  put(agent, { state: "loading", base: "", draft: "", saving: false, error: null, theirs: null });
  const mine = (reads.get(agent) ?? 0) + 1;
  reads.set(agent, mine);
  try {
    const soul = await readSoul(agent);
    if (reads.get(agent) === mine) put(agent, { state: "ready", base: soul, draft: soul, saving: false, error: null, theirs: null });
  } catch {
    if (reads.get(agent) === mine) put(agent, { state: "failed", base: "", draft: "", saving: false, error: null, theirs: null });
  }
}

/** The user typed in the editor. */
export function editSoul(agent: string, draft: string) {
  update(agent, (edit) => ({ ...edit, draft, error: null }));
}

/** Drops the edit: the editor shows the gateway's text again. */
export function revertSoul(agent: string) {
  update(agent, (edit) => ({ ...edit, draft: edit.base, error: null }));
}

/**
 * Writes the edit. The gateway's text is read again first: changed since the editor took it, nothing is written and
 * `theirs` holds it, until `replace` (write over it) or `keepTheirs`.
 */
export async function saveSoul(agent: string, replace = false) {
  const edit = souls()[agent];
  if (!edit || edit.saving || !soulEdited(edit)) return;
  const draft = edit.draft;
  update(agent, (now) => ({ ...now, saving: true, error: null, theirs: null }));
  if (!replace) {
    let current: string;
    try {
      current = await readSoul(agent);
    } catch {
      update(agent, (now) => ({ ...now, saving: false, error: "Could not reach the gateway to save it. Try again." }));
      return;
    }
    if (current !== edit.base) {
      update(agent, (now) => ({ ...now, saving: false, theirs: current }));
      return;
    }
  }
  const change = await writeSoul(agent, draft);
  update(agent, (now) =>
    change.kind === "saved"
      ? { ...now, saving: false, base: draft }
      : { ...now, saving: false, error: change.kind === "failed" ? change.message : "The gateway did not save it." },
  );
}

/** Takes the gateway's text that changed meanwhile, over the edit. */
export function keepTheirs(agent: string) {
  update(agent, (edit) => (edit.theirs === null ? edit : { ...edit, base: edit.theirs, draft: edit.theirs, theirs: null }));
}

/** Leaves the question of the text that changed meanwhile, the edit kept. */
export function dismissTheirs(agent: string) {
  update(agent, (edit) => ({ ...edit, theirs: null }));
}

function put(agent: string, edit: SoulEdit) {
  souls.update((all) => ({ ...all, [agent]: edit }));
}

function update(agent: string, change: (edit: SoulEdit) => SoulEdit) {
  const edit = souls()[agent];
  if (edit) put(agent, change(edit));
}

// The texts read before may be stale after a reconnection: each is read again when next shown, except an edit, kept.
onGatewayReady(() => {
  reads.clear();
  souls.update((all) => Object.fromEntries(Object.entries(all).filter(([, edit]) => soulEdited(edit))));
});

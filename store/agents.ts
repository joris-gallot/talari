// The Agent Settings window: whether it shows, the agent and section it shows, its tree, and each agent's personality being edited.
import { batch, LayoutAnimation, reduceMotion, signal } from "nsh";
import { Window } from "nsh/desktop";
import { onGatewayForgotten, onGatewayReady } from "./connection";
import { layoutFold, layoutUnfold } from "../ui/motion";
import { type AgentChange, type AgentCreation, createAgent, defaultProfile, deleteAgent, forgetAvatar, profileRow, readSoul, writeSoul } from "./profiles";
import { refreshSessions } from "./sessions";
import { forgetTools } from "./tools";

export const agentsWindowId = "agents";

export type AgentSection = "general" | "personality" | "skills" | "tools" | "mcp";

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
const section = signal<AgentSection>("general");
// Folded or unfolded in the tree, by agent, as the user left it; an agent never touched is unfolded while shown.
const unfolded = signal<Record<string, boolean>>({});
const souls = signal<Record<string, SoulEdit>>({});
const reads = new Map<string, number>();

/** Whether the Agent Settings window is open (tracked where it is read). */
export const agentsShown = () => shown();

/** The agent the window shows: the one picked while the gateway lists it, else the default one (tracked where it is read). */
export const shownAgent = () => (profileRow(picked()) ? picked() : defaultProfile());

/** The section the window shows (tracked where it is read). */
export const agentSection = () => section();

/** Whether an agent's sections show under it in the tree (tracked where it is read). */
export const agentUnfolded = (agent: string) => unfolded()[agent] ?? agent === shownAgent();

/** Opens the Agent Settings window, or brings it to the front; on `agent` when given, else on the one it shows. */
export function openAgents(agent?: string | null) {
  if (agent) picked.set(agent);
  if (shown()) Window.get(agentsWindowId)?.focus();
  else shown.set(true);
}

/** An agent's row pressed: another agent shows, on the same section, and unfolds; the one shown folds or unfolds. */
export function pressAgent(agent: string) {
  const next = agent === shownAgent() ? !agentUnfolded(agent) : true;
  if (!reduceMotion()) LayoutAnimation.configureNext(next ? layoutUnfold : layoutFold);
  keepShownUnfolded();
  picked.set(agent);
  unfolded.update((all) => ({ ...all, [agent]: next }));
}

/** Shows one of an agent's sections. */
export function showAgentSection(agent: string, next: AgentSection) {
  keepShownUnfolded();
  picked.set(agent);
  section.set(next);
}

/** Makes an agent under `id`, named `title`; once made, the window shows it, unfolded, on General. */
export async function newAgent(id: string, title: string, description: string): Promise<AgentCreation> {
  const made = await createAgent(id, title, description);
  if (made.kind === "created") {
    keepShownUnfolded();
    picked.set(made.name);
    section.set("general");
    unfolded.update((all) => ({ ...all, [made.name]: true }));
  }
  return made;
}

/** Deletes an agent; once deleted, the window shows the default one on General and the sidebar drops its conversations. */
export async function removeAgent(agent: string): Promise<AgentChange> {
  const done = await deleteAgent(agent);
  if (done.kind === "saved") {
    if (picked() === agent) {
      picked.set(null);
      section.set("general");
    }
    unfolded.update(({ [agent]: _gone, ...rest }) => rest);
    souls.update(({ [agent]: _gone, ...rest }) => rest);
    forgetTools(agent);
    forgetAvatar(agent);
    void refreshSessions();
  }
  return done;
}

// The agent shown, unfolded without being touched, stays so as another shows.
function keepShownUnfolded() {
  const shown = shownAgent();
  if (shown && unfolded()[shown] === undefined) unfolded.update((all) => ({ ...all, [shown]: true }));
}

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
 * Writes the edit, true once the gateway took it. The gateway's text is read again first: changed since the editor took it, nothing is written and
 * `theirs` holds it, until `replace` (write over it) or `keepTheirs`.
 */
export async function saveSoul(agent: string, replace = false): Promise<boolean> {
  const edit = souls()[agent];
  if (!edit || edit.saving || !soulEdited(edit)) return false;
  const draft = edit.draft;
  update(agent, (now) => ({ ...now, saving: true, error: null, theirs: null }));
  if (!replace) {
    let current: string;
    try {
      current = await readSoul(agent);
    } catch {
      update(agent, (now) => ({ ...now, saving: false, error: "Could not reach the gateway to save it. Try again." }));
      return false;
    }
    if (current !== edit.base) {
      update(agent, (now) => ({ ...now, saving: false, theirs: current }));
      return false;
    }
  }
  const change = await writeSoul(agent, draft);
  update(agent, (now) =>
    change.kind === "saved"
      ? { ...now, saving: false, base: draft }
      : { ...now, saving: false, error: change.kind === "failed" ? change.message : "The gateway did not save it." },
  );
  return change.kind === "saved";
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
  souls.update((all) => Object.fromEntries(Object.entries(all).filter(([, edit]) => soulEdited(edit))));
});
// The window goes with the gateway, and so does every edit: another gateway's agent of the same name is another agent.
onGatewayForgotten(() => {
  for (const [agent, read] of reads) reads.set(agent, read + 1);
  batch(() => {
    shown.set(false);
    picked.set(null);
    section.set("general");
    unfolded.set({});
    souls.set({});
  });
});

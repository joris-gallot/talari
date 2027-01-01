// The Agent Settings window: whether it shows, the agent and section it shows, its tree, and each agent's personality being edited.
import { batch, signal } from "nsh";
import { type Agent, gatewayOf } from "../gateway/agent";
import { Window } from "nsh/desktop";
import { agentScoped } from "./agent-scoped";
import { onDisconnected, onGatewayForgotten } from "./connection";
import { keyed, type LoadPhase } from "./keyed";
import { animateLayout, layoutFold, layoutUnfold } from "../ui/motion";
import { type AgentChange, type AgentCreation, changeError, createAgent, defaultProfile, deleteAgent, profileRow, readSoul, writeSoul } from "./profiles";
import { refreshSessions } from "./sessions";

export const agentsWindowId = "agents";

export type AgentSection = "general" | "personality" | "memory" | "skills" | "tools" | "mcp" | "schedules" | "usage";

/** Each section's name, in the window's tree and the command palette, in the tree's order. */
export const agentSectionLabel: Record<AgentSection, string> = {
  general: "General",
  personality: "Personality",
  memory: "Memory",
  skills: "Skills",
  tools: "Tools",
  mcp: "MCP Servers",
  schedules: "Schedules",
  usage: "Usage",
};

/** The Skills section's tabs: the agent's skills, or Hermes' hub. */
export type SkillsTab = "installed" | "hub";

/** An agent's SOUL.md in the editor: the gateway's text as last read (`base`), the edit over it, and where saving stands. */
export interface SoulEdit {
  state: LoadPhase;
  base: string;
  draft: string;
  saving: boolean;
  error: string | null;
  /** The gateway's text when it changed since `base` was read: the user keeps theirs or replaces it. */
  theirs: string | null;
}

const shown = signal(false);
const picked = signal<Agent | null>(null);
const section = signal<AgentSection>("general");
const skillsTab = signal<SkillsTab>("installed");
// Folded or unfolded in the tree, by agent, as the user left it; an agent never touched is unfolded while shown.
const unfolded = signal<Record<Agent, boolean>>({});
const souls = keyed<SoulEdit>();

/** Whether the Agent Settings window is open (tracked where it is read). */
export const agentsShown = () => shown();

/** The agent the window shows: the one picked while the gateway lists it, else the default one (tracked where it is read). */
export const shownAgent = () => (profileRow(picked()) ? picked() : defaultProfile());

/** The section the window shows (tracked where it is read). */
export const agentSection = () => section();

/** The Skills section's tab, Installed each time the window opens (tracked where it is read). */
export const shownSkillsTab = () => skillsTab();

export const showSkillsTab = (tab: SkillsTab) => skillsTab.set(tab);

/** Whether an agent's sections show under it in the tree (tracked where it is read). */
export const agentUnfolded = (agent: Agent) => unfolded()[agent] ?? agent === shownAgent();

/** Opens the Agent Settings window, or brings it to the front; on `agent` when given, else on the one it shows. */
export function openAgents(agent?: Agent | null) {
  if (agent) picked.set(agent);
  if (shown()) Window.get(agentsWindowId)?.focus();
  else {
    skillsTab.set("installed");
    shown.set(true);
  }
}

/** An agent's row pressed: another agent shows, on the same section, and unfolds; the one shown folds or unfolds. */
export function pressAgent(agent: Agent) {
  const next = agent === shownAgent() ? !agentUnfolded(agent) : true;
  animateLayout(next ? layoutUnfold : layoutFold);
  keepShownUnfolded();
  picked.set(agent);
  unfolded.update((all) => ({ ...all, [agent]: next }));
}

/** Shows one of an agent's sections. */
export function showAgentSection(agent: Agent, next: AgentSection) {
  keepShownUnfolded();
  picked.set(agent);
  section.set(next);
}

/** Makes an agent under `id` on the gateway `gateway`, named `title`; once made, the window shows it, unfolded, on General. */
export async function newAgent(gateway: string, id: string, title: string, description: string): Promise<AgentCreation> {
  const made = await createAgent(gateway, id, title, description);
  if (made.kind === "created") {
    keepShownUnfolded();
    picked.set(made.agent);
    section.set("general");
    unfolded.update((all) => ({ ...all, [made.agent]: true }));
  }
  return made;
}

/** Deletes an agent; once deleted, the window shows the default one on General and the sidebar drops its conversations. */
export async function removeAgent(agent: Agent): Promise<AgentChange> {
  const done = await deleteAgent(agent);
  if (done.kind === "saved") {
    if (picked() === agent) {
      picked.set(null);
      section.set("general");
    }
    unfolded.update(({ [agent]: _gone, ...rest }) => rest);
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
export const agentSoul = (agent: Agent) => souls.get(agent);

/** Whether the editor's text differs from the gateway's. */
export const soulEdited = (edit: SoulEdit) => edit.state === "ready" && edit.draft !== edit.base;

/** Reads an agent's personality from the gateway, unless it is being edited; `again` reads it after a failure too. */
export async function loadSoul(agent: Agent, again = false) {
  const known = souls.get(agent);
  if (known && (known.state === "loading" || soulEdited(known) || (known.state === "ready" && !again && !souls.isStale(agent)))) return;
  if (known?.state !== "ready") souls.put(agent, { state: "loading", base: "", draft: "", saving: false, error: null, theirs: null });
  const latest = souls.read(agent);
  try {
    const soul = await readSoul(agent);
    if (!latest()) return;
    // Typed into while it was read again: the edit stays, and the text read is offered as theirs.
    const now = souls.get(agent);
    if (now && soulEdited(now)) souls.put(agent, { ...now, theirs: soul === now.base ? null : soul });
    else souls.put(agent, { state: "ready", base: soul, draft: soul, saving: false, error: null, theirs: null });
  } catch {
    if (latest() && souls.get(agent)?.state !== "ready") souls.put(agent, { state: "failed", base: "", draft: "", saving: false, error: null, theirs: null });
  }
}

/** The user typed in the editor. */
export function editSoul(agent: Agent, draft: string) {
  souls.update(agent, (edit) => ({ ...edit, draft, error: null }));
}

/** Drops the edit: the editor shows the gateway's text again. */
export function revertSoul(agent: Agent) {
  souls.update(agent, (edit) => ({ ...edit, draft: edit.base, error: null }));
}

/**
 * Writes the edit, true once the gateway took it. The gateway's text is read again first: changed since the editor took it, nothing is written and
 * `theirs` holds it, until `replace` (write over it) or `keepTheirs`.
 */
export async function saveSoul(agent: Agent, replace = false): Promise<boolean> {
  const edit = souls.get(agent);
  if (!edit || edit.saving || !soulEdited(edit)) return false;
  const draft = edit.draft;
  souls.update(agent, (now) => ({ ...now, saving: true, error: null, theirs: null }));
  if (!replace) {
    let current: string;
    try {
      current = await readSoul(agent);
    } catch {
      souls.update(agent, (now) => ({ ...now, saving: false, error: "Could not reach the gateway to save it. Try again." }));
      return false;
    }
    if (current !== edit.base) {
      souls.update(agent, (now) => ({ ...now, saving: false, theirs: current }));
      return false;
    }
  }
  const change = await writeSoul(agent, draft);
  souls.update(agent, (now) =>
    change.kind === "saved"
      ? { ...now, saving: false, base: draft }
      : { ...now, saving: false, error: changeError(change) },
  );
  return change.kind === "saved";
}

/** Takes the gateway's text that changed meanwhile, over the edit. */
export function keepTheirs(agent: Agent) {
  souls.update(agent, (edit) => (edit.theirs === null ? edit : { ...edit, base: edit.theirs, draft: edit.theirs, theirs: null }));
}

/** Leaves the question of the text that changed meanwhile, the edit kept. */
export function dismissTheirs(agent: Agent) {
  souls.update(agent, (edit) => ({ ...edit, theirs: null }));
}

// The texts read before may be stale after a reconnection: each shows, and is read again when next shown, except an
// edit, kept.
agentScoped([souls], [souls]);
// The window goes with the gateway, and so does every edit: another gateway's agent of the same name is another agent.
// A gateway removed takes its agents: the window shows another gateway's.
onGatewayForgotten((gateway) => {
  const agent = picked();
  batch(() => {
    if (agent && gatewayOf(agent) === gateway) {
      picked.set(null);
      section.set("general");
    }
    unfolded.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => gatewayOf(key as Agent) !== gateway)));
  });
});
onDisconnected(() => {
  batch(() => {
    shown.set(false);
    picked.set(null);
    section.set("general");
    unfolded.set({});
  });
});

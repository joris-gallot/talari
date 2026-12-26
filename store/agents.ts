// The Agents window: whether it shows, and the agent it shows.
import { signal } from "nsh";
import { Window } from "nsh/desktop";
import { defaultProfile, profileRow } from "./profiles";

export const agentsWindowId = "agents";

const shown = signal(false);
const picked = signal<string | null>(null);

/** Whether the Agents window is open (tracked where it is read). */
export const agentsShown = () => shown();

/** The agent the window shows: the one picked while the gateway lists it, else the default one (tracked where it is read). */
export const shownAgent = () => (profileRow(picked()) ? picked() : defaultProfile());

/** Opens the Agents window, or brings it to the front; on `agent` when given, else on the one it shows. */
export function openAgents(agent?: string | null) {
  if (agent) picked.set(agent);
  if (shown()) Window.get(agentsWindowId)?.focus();
  else shown.set(true);
}

/** Shows another agent in the window. */
export const pickAgent = (agent: string) => picked.set(agent);

/** The Agents window closed, or is to close. */
export const closeAgents = () => shown.set(false);

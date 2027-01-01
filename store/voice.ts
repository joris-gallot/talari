// Each agent's voice, for Agent Settings: read from its config on the gateway, an Edge voice picked there, and heard.
import type { Agent } from "../gateway/agent";
import { refusalClause } from "../gateway/errors";
import { type AgentVoice, agentVoiceOf, edgeVoiceChange, voiceSample } from "../gateway/voice";
import { agentScoped } from "./agent-scoped";
import { agentApi, offlineLine } from "./connection";
import { keyed, load, type Loaded } from "./keyed";
import { toggleReading } from "./speech";

export type VoiceRead = Loaded<{ voice: AgentVoice }>;

const reads = keyed<VoiceRead>();

/** An agent's voice, `null` before it was asked for (tracked where it is read). */
export const agentVoice = (agent: Agent) => reads.get(agent);

/** Reads an agent's voice from its config, unless it is known or being read; a failed read is tried again. */
export function loadVoice(agent: Agent) {
  const api = agentApi(agent);
  return load(reads, agent, api && (async () => ({ voice: agentVoiceOf(await api.config()) })));
}

/** Gives the agent an Edge voice: shown at once, back as it was with the refusal when the gateway keeps the old one. */
export async function setEdgeVoice(agent: Agent, voice: string): Promise<string | null> {
  const api = agentApi(agent);
  const known = reads.get(agent);
  if (!api || known?.state !== "ready") return offlineLine;
  const before = known.voice;
  reads.put(agent, { state: "ready", voice: { ...before, edgeVoice: voice } });
  const latest = reads.read(agent);
  try {
    await api.changeConfig(edgeVoiceChange(voice));
    return null;
  } catch (error) {
    if (latest()) reads.put(agent, { state: "ready", voice: before });
    return `The voice was not changed: ${refusalClause(error, "the gateway did not answer")}.`;
  }
}

/** The id Listen's reading goes by, for `readingOf`. */
export const voiceSampleId = (agent: Agent) => `voice-sample:${agent}`;

/** Reads a sentence in the agent's voice, in its language, or stops it. */
export function toggleVoiceSample(agent: Agent) {
  const now = reads.get(agent);
  const voice = now?.state === "ready" ? now.voice.edgeVoice : null;
  toggleReading(agent, voiceSampleId(agent), voiceSample(voice), "The voice could not be heard");
}

agentScoped([reads], [reads]);

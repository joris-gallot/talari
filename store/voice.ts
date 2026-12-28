// Each agent's voice, for Agent Settings: read from its config on the gateway, an Edge voice picked there, and heard.
import { messageOf } from "../gateway/errors";
import { refusalLine } from "../gateway/schedules";
import { type AgentVoice, agentVoiceOf, edgeVoiceChange, voiceSample } from "../gateway/voice";
import { gatewayApi, onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";
import { toggleReading } from "./speech";

export type VoiceRead = { state: "loading" } | { state: "failed" } | { state: "ready"; voice: AgentVoice };

const reads = keyed<VoiceRead>();

/** An agent's voice, `null` before it was asked for (tracked where it is read). */
export const agentVoice = (agent: string) => reads.get(agent);

/** Reads an agent's voice from its config, unless it is known or being read; `again` reads it after a failure too. */
export async function loadVoice(agent: string, again = false) {
  const known = reads.get(agent);
  if (known && (known.state !== "failed" || !again)) return;
  const api = gatewayApi(agent);
  if (!api) return;
  reads.put(agent, { state: "loading" });
  const latest = reads.read(agent);
  try {
    const voice = agentVoiceOf(await api.config());
    if (latest()) reads.put(agent, { state: "ready", voice });
  } catch {
    if (latest()) reads.put(agent, { state: "failed" });
  }
}

/** Gives the agent an Edge voice: shown at once, back as it was with the refusal when the gateway keeps the old one. */
export async function setEdgeVoice(agent: string, voice: string): Promise<string | null> {
  const api = gatewayApi(agent);
  const known = reads.get(agent);
  if (!api || known?.state !== "ready") return "Talari is not connected to the gateway.";
  const before = known.voice;
  reads.put(agent, { state: "ready", voice: { ...before, edgeVoice: voice } });
  const latest = reads.read(agent);
  try {
    await api.changeConfig(edgeVoiceChange(voice));
    return null;
  } catch (error) {
    if (latest()) reads.put(agent, { state: "ready", voice: before });
    return `The voice was not changed: ${refusalLine(messageOf(error, "the gateway did not answer."))}`;
  }
}

/** The id Listen's reading goes by, for `readingOf`. */
export const voiceSampleId = (agent: string) => `voice-sample:${agent}`;

/** Reads a sentence in the agent's voice, in its language, or stops it. */
export function toggleVoiceSample(agent: string) {
  const now = reads.get(agent);
  const voice = now?.state === "ready" ? now.voice.edgeVoice : null;
  toggleReading(agent, voiceSampleId(agent), voiceSample(voice), "The voice could not be heard");
}

/** Forgets an agent's voice (it was deleted: another may take its name). */
export function forgetVoice(agent: string) {
  reads.remove(agent);
}

onGatewayForgotten(() => reads.clear());

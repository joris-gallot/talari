import { expect, test } from "nsh/test";
import { agentVoiceOf, edgeVoiceChange, edgeVoices, edgeVoiceTitle, providerName, voiceSample } from "./voice";

test("an agent's voice is read from its config, Hermes' defaults filling what it leaves out", () => {
  expect(agentVoiceOf({ tts: { provider: "edge", edge: { voice: "fr-FR-DeniseNeural" } } })).toEqual({ provider: "edge", edgeVoice: "fr-FR-DeniseNeural" });
  expect(agentVoiceOf({})).toEqual({ provider: "edge", edgeVoice: "en-US-AriaNeural" });
  expect(agentVoiceOf({ tts: { provider: "ElevenLabs", edge: { voice: "fr-FR-DeniseNeural" } } })).toEqual({ provider: "elevenlabs", edgeVoice: null });
});

test("a voice change sends the voice alone, for Hermes to merge", () => {
  expect(edgeVoiceChange("de-DE-KatjaNeural")).toEqual({ config: { tts: { edge: { voice: "de-DE-KatjaNeural" } } } });
});

test("voices and providers read as names", () => {
  expect(edgeVoiceTitle("fr-FR-DeniseNeural")).toBe("Denise, French");
  expect(edgeVoiceTitle("sv-SE-SofieNeural")).toBe("sv-SE-Sofie");
  expect(providerName("openai")).toBe("OpenAI");
  expect(providerName("custom-tts")).toBe("custom-tts");
  expect(new Set(edgeVoices.map((voice) => voice.id)).size).toBe(edgeVoices.length);
});

test("Listen reads a sentence in the voice's language", () => {
  expect(voiceSample("fr-CA-JeanNeural")).toBe("Bonjour ! C'est avec cette voix que je lirai mes réponses.");
  expect(voiceSample("sv-SE-SofieNeural")).toBe(voiceSample("en-US-AriaNeural"));
  expect(voiceSample(null)).toBe(voiceSample("en-US-AriaNeural"));
});

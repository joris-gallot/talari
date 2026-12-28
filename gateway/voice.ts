// An agent's voice, the one its replies are read aloud with: Hermes' `tts` settings in the profile's config.yaml, read
// from `GET /api/config` and changed by `PUT /api/config` (merged over the file, so only the voice is sent).

/** An agent's voice as its config names it: the speech provider and, for Edge, the voice. */
export type AgentVoice = { provider: string; edgeVoice: string | null };

/** A voice Talari offers for Edge, Hermes' default provider (free, no key): its id, name and language. */
export type EdgeVoice = { id: string; name: string; language: string };

// One or two voices per language; Multilingual ones read any language with one voice.
export const edgeVoices: EdgeVoice[] = [
  { id: "en-US-AvaMultilingualNeural", name: "Ava", language: "Multilingual" },
  { id: "en-US-AndrewMultilingualNeural", name: "Andrew", language: "Multilingual" },
  { id: "en-US-EmmaMultilingualNeural", name: "Emma", language: "Multilingual" },
  { id: "en-US-BrianMultilingualNeural", name: "Brian", language: "Multilingual" },
  { id: "en-US-AriaNeural", name: "Aria", language: "English (US)" },
  { id: "en-US-GuyNeural", name: "Guy", language: "English (US)" },
  { id: "en-US-JennyNeural", name: "Jenny", language: "English (US)" },
  { id: "en-GB-SoniaNeural", name: "Sonia", language: "English (UK)" },
  { id: "en-GB-RyanNeural", name: "Ryan", language: "English (UK)" },
  { id: "fr-FR-DeniseNeural", name: "Denise", language: "French" },
  { id: "fr-FR-HenriNeural", name: "Henri", language: "French" },
  { id: "fr-FR-VivienneMultilingualNeural", name: "Vivienne", language: "French" },
  { id: "fr-FR-RemyMultilingualNeural", name: "Rémy", language: "French" },
  { id: "fr-CA-SylvieNeural", name: "Sylvie", language: "French (Canada)" },
  { id: "fr-CA-JeanNeural", name: "Jean", language: "French (Canada)" },
  { id: "de-DE-KatjaNeural", name: "Katja", language: "German" },
  { id: "de-DE-ConradNeural", name: "Conrad", language: "German" },
  { id: "es-ES-ElviraNeural", name: "Elvira", language: "Spanish" },
  { id: "es-ES-AlvaroNeural", name: "Álvaro", language: "Spanish" },
  { id: "es-MX-DaliaNeural", name: "Dalia", language: "Spanish (Mexico)" },
  { id: "es-MX-JorgeNeural", name: "Jorge", language: "Spanish (Mexico)" },
  { id: "it-IT-ElsaNeural", name: "Elsa", language: "Italian" },
  { id: "it-IT-DiegoNeural", name: "Diego", language: "Italian" },
  { id: "pt-BR-FranciscaNeural", name: "Francisca", language: "Portuguese (Brazil)" },
  { id: "pt-BR-AntonioNeural", name: "Antônio", language: "Portuguese (Brazil)" },
  { id: "pt-PT-RaquelNeural", name: "Raquel", language: "Portuguese" },
  { id: "nl-NL-ColetteNeural", name: "Colette", language: "Dutch" },
  { id: "nl-NL-MaartenNeural", name: "Maarten", language: "Dutch" },
  { id: "ja-JP-NanamiNeural", name: "Nanami", language: "Japanese" },
  { id: "ja-JP-KeitaNeural", name: "Keita", language: "Japanese" },
  { id: "zh-CN-XiaoxiaoNeural", name: "Xiaoxiao", language: "Chinese" },
  { id: "zh-CN-YunxiNeural", name: "Yunxi", language: "Chinese" },
  { id: "ko-KR-SunHiNeural", name: "SunHi", language: "Korean" },
  { id: "ko-KR-InJoonNeural", name: "InJoon", language: "Korean" },
];

// Hermes' default (`hermes_cli/config_defaults.py`), used when the config names none.
const defaultProvider = "edge";
const defaultEdgeVoice = "en-US-AriaNeural";

const providerNames: Record<string, string> = {
  edge: "Microsoft Edge",
  elevenlabs: "ElevenLabs",
  openai: "OpenAI",
  xai: "xAI",
  minimax: "MiniMax",
  mistral: "Mistral",
  gemini: "Gemini",
  deepinfra: "DeepInfra",
  neutts: "NeuTTS",
  kittentts: "KittenTTS",
  piper: "Piper",
};

/** A speech provider as the user reads it. */
export const providerName = (provider: string) => providerNames[provider] ?? provider;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);

/** The voice in a `GET /api/config` answer; the rest of the config is not kept. */
export function agentVoiceOf(config: unknown): AgentVoice {
  const tts = record(record(config)?.tts);
  const provider = text(tts?.provider)?.toLowerCase() ?? defaultProvider;
  return { provider, edgeVoice: provider === "edge" ? (text(record(tts?.edge)?.voice) ?? defaultEdgeVoice) : null };
}

/** The body of the `PUT /api/config` that gives the agent an Edge voice. */
export const edgeVoiceChange = (voice: string) => ({ config: { tts: { edge: { voice } } } });

/** How the user reads an Edge voice: Talari's name for it, else its id without the `Neural` suffix. */
export function edgeVoiceTitle(id: string): string {
  const known = edgeVoices.find((voice) => voice.id === id);
  return known ? `${known.name}, ${known.language}` : id.replace(/Neural$/, "");
}

// What Listen reads, in the voice's language (its id's first part).
const samples: Record<string, string> = {
  en: "Hello! This is how I will read my replies to you.",
  fr: "Bonjour ! C'est avec cette voix que je lirai mes réponses.",
  de: "Hallo! Mit dieser Stimme lese ich dir meine Antworten vor.",
  es: "¡Hola! Así es como leeré mis respuestas.",
  it: "Ciao! È con questa voce che leggerò le mie risposte.",
  pt: "Olá! É com esta voz que vou ler as minhas respostas.",
  nl: "Hallo! Met deze stem lees ik mijn antwoorden voor.",
  ja: "こんにちは。この声で返信を読み上げます。",
  zh: "你好！我会用这个声音朗读我的回复。",
  ko: "안녕하세요! 이 목소리로 답장을 읽어 드릴게요.",
};

/** The sentence Listen reads with a voice: in its language, else in English. */
export function voiceSample(voice: string | null): string {
  const language = voice?.split("-")[0]?.toLowerCase() ?? "en";
  return samples[language] ?? samples.en;
}

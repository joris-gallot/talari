// Dictation into the composer: the system's speech recognition writes what the user says after the draft, as they speak.
import { platform, signal } from "nsh";
import { shellInfo } from "nsh/updater";
import process from "process";
import { Speech, type SpeechErrorCode, type SpeechSession } from "nsh-extra";
import { captureMode } from "./backdrop";
import { draftText, setDraftText } from "./composer";
import { currentPreferences } from "./settings";

// Whether the system recognizes speech; dictation also needs an app that may ask for it (`bareMacHost`).
const recognizes = signal(false);
const listening = signal(false);
const refused = signal<string | null>(null);
let session: SpeechSession | null = null;

// What a session that failed says; `null` where the user needs no word (nothing was said).
const failure: Record<SpeechErrorCode, string | null> = {
  "not-allowed": "Talari may not use the microphone: allow it in System Settings, Privacy & Security, Microphone and Speech Recognition.",
  "no-speech": null,
  "audio-capture": "The microphone could not be used.",
  network: "Dictation needs the network for this language.",
  "language-not-supported": "Dictation does not know this language: pick another in Settings, Voice.",
  unavailable: "Dictation is not available on this Mac.",
  failed: "Dictation stopped.",
};

/** Whether the system can dictate here (tracked where it is read). */
export const dictationAvailable = () => available();

/** Whether a dictation is listening (tracked where it is read). */
export const dictating = () => listening();

/** Why the last dictation failed, until the next one or the next edit (tracked where it is read). */
export const dictationError = () => refused();

/** Where a dictation's words go after `draft`: on its line after a space, or at once after a line break. */
export function dictatedDraft(draft: string, heard: string): string {
  const words = heard.trim();
  if (!words) return draft;
  if (!draft.trim()) return words;
  return /\s$/.test(draft) ? `${draft}${words}` : `${draft} ${words}`;
}

/** Starts dictating after the draft, or stops a dictation, keeping what it heard. */
export function toggleDictation() {
  if (session && !session.ended) {
    session.stop();
    return;
  }
  const base = draftText();
  let written = base;
  refused.set(null);
  let started: SpeechSession;
  try {
    started = Speech.start({ lang: currentPreferences().dictationLanguage });
  } catch {
    refused.set(failure.unavailable);
    return;
  }
  session = started;
  listening.set(true);
  started.on("result", ({ text }) => {
    if (session !== started) return;
    // The user typed meanwhile: their text wins, and the dictation stops there.
    if (draftText() !== written) {
      started.abort();
      return;
    }
    written = dictatedDraft(base, text);
    setDraftText(written);
  });
  started.on("end", ({ error }) => {
    if (session !== started) return;
    session = null;
    listening.set(false);
    if (error) refused.set(failure[error]);
  });
}

/** Ends a dictation at once, dropping what it has not written yet (the message is sent, or another conversation opens). */
export function stopDictation() {
  const running = session;
  session = null;
  listening.set(false);
  running?.abort();
}

/** A language the system's recognizer hears, by its BCP 47 tag. */
export type DictationLanguage = { tag: string; name: string };

// The languages macOS' recognizer hears, as the user reads them.
export const dictationLanguages: DictationLanguage[] = [
  { tag: "ar-SA", name: "Arabic" },
  { tag: "yue-CN", name: "Cantonese" },
  { tag: "ca-ES", name: "Catalan" },
  { tag: "zh-CN", name: "Chinese (Mandarin, China)" },
  { tag: "zh-TW", name: "Chinese (Mandarin, Taiwan)" },
  { tag: "hr-HR", name: "Croatian" },
  { tag: "cs-CZ", name: "Czech" },
  { tag: "da-DK", name: "Danish" },
  { tag: "nl-NL", name: "Dutch" },
  { tag: "nl-BE", name: "Dutch (Belgium)" },
  { tag: "en-US", name: "English (US)" },
  { tag: "en-GB", name: "English (UK)" },
  { tag: "en-AU", name: "English (Australia)" },
  { tag: "en-CA", name: "English (Canada)" },
  { tag: "en-IN", name: "English (India)" },
  { tag: "en-IE", name: "English (Ireland)" },
  { tag: "fi-FI", name: "Finnish" },
  { tag: "fr-FR", name: "French (France)" },
  { tag: "fr-BE", name: "French (Belgium)" },
  { tag: "fr-CA", name: "French (Canada)" },
  { tag: "fr-CH", name: "French (Switzerland)" },
  { tag: "de-DE", name: "German" },
  { tag: "de-AT", name: "German (Austria)" },
  { tag: "de-CH", name: "German (Switzerland)" },
  { tag: "el-GR", name: "Greek" },
  { tag: "he-IL", name: "Hebrew" },
  { tag: "hi-IN", name: "Hindi" },
  { tag: "hu-HU", name: "Hungarian" },
  { tag: "id-ID", name: "Indonesian" },
  { tag: "it-IT", name: "Italian" },
  { tag: "ja-JP", name: "Japanese" },
  { tag: "ko-KR", name: "Korean" },
  { tag: "ms-MY", name: "Malay" },
  { tag: "nb-NO", name: "Norwegian" },
  { tag: "pl-PL", name: "Polish" },
  { tag: "pt-BR", name: "Portuguese (Brazil)" },
  { tag: "pt-PT", name: "Portuguese (Portugal)" },
  { tag: "ro-RO", name: "Romanian" },
  { tag: "ru-RU", name: "Russian" },
  { tag: "sk-SK", name: "Slovak" },
  { tag: "es-ES", name: "Spanish (Spain)" },
  { tag: "es-MX", name: "Spanish (Mexico)" },
  { tag: "es-US", name: "Spanish (US)" },
  { tag: "sv-SE", name: "Swedish" },
  { tag: "th-TH", name: "Thai" },
  { tag: "tr-TR", name: "Turkish" },
  { tag: "uk-UA", name: "Ukrainian" },
  { tag: "vi-VN", name: "Vietnamese" },
];

const languageOf = (tag: string) => tag.split("-")[0].toLowerCase();

/** The listed language closest to `tag`: the same, else the first of its language, else none. */
function closestDictationLanguage(tag: string): DictationLanguage | null {
  const exact = dictationLanguages.find((language) => language.tag.toLowerCase() === tag.toLowerCase());
  return exact ?? dictationLanguages.find((language) => languageOf(language.tag) === languageOf(tag)) ?? null;
}

/** A language tag as the user reads it. */
export const dictationLanguageName = (tag: string) => closestDictationLanguage(tag)?.name ?? tag;

/** The value of the Automatic choice, which lets the system pick (the user's language). */
export const automaticLanguage = "auto";

/** The choices of the dictation's language: Automatic (`locale`'s), the Mac's preferred languages, then all the others. */
export function dictationLanguageChoices(locale: string, preferred: readonly string[]): { value: string; title: string; group?: string; keywords: string[] }[] {
  const mine = [...new Set(preferred.map(closestDictationLanguage).filter((language) => language !== null))];
  const group = (language: DictationLanguage, name: string) => ({ value: language.tag, title: language.name, group: name, keywords: [language.tag] });
  return [
    // The language alone: which variant the system hears is its own choice.
    { value: automaticLanguage, title: `Automatic (${dictationLanguageName(locale).replace(/ \(.*\)$/, "")})`, keywords: ["system"] },
    ...mine.map((language) => group(language, "Your Mac's Languages")),
    ...dictationLanguages.filter((language) => !mine.includes(language)).map((language) => group(language, "All Languages")),
  ];
}

/** Clears a dictation's refusal once the user edits. */
export const forgetDictationError = () => refused.set(null);

// `nsh run` starts macOS' host as a bare binary, without the Info.plist that names why the app asks: the system kills an
// app that asks for speech recognition without it, so only a packaged app (one with a version) dictates there. The
// README's hero, captured on that host, shows the microphone as a packaged app does (nothing presses it).
const bareMacHost = process.platform === "macos" && shellInfo().version === null;
const available = () => recognizes() && (!bareMacHost || captureMode());

// The web demo does not ask a visitor for their microphone.
if (platform.os !== "web")
  void Speech.available()
    .then((yes) => recognizes.set(yes))
    .catch(() => {});

// Dictation into the composer: the system's speech recognition writes what the user says after the draft, as they speak.
import { signal } from "nsh";
import { shellInfo } from "nsh/updater";
import process from "process";
import { Speech, type SpeechErrorCode, type SpeechSession } from "nsh-extra";
import { captureMode } from "./backdrop";
import { draftText, setDraftText } from "./composer";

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
  "language-not-supported": "Dictation does not know your language.",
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
    started = Speech.start();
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

/** Clears a dictation's refusal once the user edits. */
export const forgetDictationError = () => refused.set(null);

// `nsh run` starts macOS' host as a bare binary, without the Info.plist that names why the app asks: the system kills an
// app that asks for speech recognition without it, so only a packaged app (one with a version) dictates there. The
// README's hero, captured on that host, shows the microphone as a packaged app does (nothing presses it).
const bareMacHost = process.platform === "macos" && shellInfo().version === null;
const available = () => recognizes() && (!bareMacHost || captureMode());

void Speech.available()
  .then((yes) => recognizes.set(yes))
  .catch(() => {});

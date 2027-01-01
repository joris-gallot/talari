// Replies read aloud by their agent's voice: one at a time, piece by piece, each piece asked of the gateway while the
// one before plays, played from a file in the app's data. As a preference, each reply of the open conversation is read
// as its turn ends.
import type { Agent } from "../gateway/agent";
import fs from "fs/promises";
import { AudioPlayer, signal, untracked } from "nsh";
import process from "process";
import { pathToFileURL } from "url";
import { lastReply } from "../gateway/attention";
import { refusalClause } from "../gateway/errors";
import { spokenAudioOf, speechPieces, spokenText } from "../gateway/speech";
import { chatItems, chatAgent, currentSessionId } from "./chat";
import { agentApi, onGatewayForgotten } from "./connection";
import { onConversationEvent } from "./following";
import { currentPreferences } from "./settings";

/** Where a reading stands: its audio being made, or playing. */
export type ReadingState = "loading" | "playing";

const reading = signal<{ id: string; state: ReadingState } | null>(null);
// `shown` is false for a reading whose caller shows its own refusal (`readingErrorOf`).
const refused = signal<{ id: string; message: string; shown: boolean } | null>(null);
// Each reading's token: a reading stopped or replaced finds it changed, and lets go.
let token = 0;
let player: AudioPlayer | null = null;
// Ends the piece playing as if it had played to its end: the reading was stopped.
let release: (() => void) | null = null;
const folder = () => (process.dataDir ? `${process.dataDir}/speech` : null);

/** Where the reading of reply `id` stands, `null` when it is not read (tracked where it is read). */
export const readingOf = (id: string): ReadingState | null => {
  const now = reading();
  return now?.id === id ? now.state : null;
};

/** Why the last reading of a reply failed, until the next one (tracked where it is read). */
export const readingError = () => {
  const now = refused();
  return now?.shown ? now.message : null;
};

/** Why reading `id` failed, until the next reading (tracked where it is read). */
export const readingErrorOf = (id: string) => {
  const now = refused();
  return now?.id === id ? now.message : null;
};

/** Reads reply `id` aloud with `agent`'s voice, or stops it when it is the one being read; a `failure` of its own opens
 * a refusal its caller shows. */
export function toggleReading(agent: Agent, id: string, markdown: string, failure?: string) {
  if (reading()?.id === id) {
    stopReading();
    return;
  }
  startReading(agent, id, markdown, failure);
}

function startReading(agent: Agent, id: string, markdown: string, failure?: string) {
  stopReading();
  const pieces = speechPieces(spokenText(markdown));
  if (!pieces.length) return;
  refused.set(null);
  reading.set({ id, state: "loading" });
  void read(agent, ++token, pieces, id, failure);
}

/** Stops the reading, if one plays. */
export function stopReading() {
  token++;
  player?.dispose();
  player = null;
  release?.();
  release = null;
  reading.set(null);
}

async function read(agent: Agent, mine: number, pieces: string[], id: string, failure?: string) {
  const api = agentApi(agent);
  const dir = folder();
  const refuse = (message: string) => fail(mine, { id, message, shown: failure === undefined });
  if (!api || !dir) return refuse("Talari cannot play audio here.");
  const made: string[] = [];
  // Asks for a piece's audio and writes it to a file; the next is asked for while this one plays.
  const fetchPiece = async (index: number): Promise<string> => {
    const audio = spokenAudioOf(await api.speak(pieces[index]));
    if (!audio) throw new Error("The agent's voice sent no audio.");
    await fs.mkdir(dir, { recursive: true });
    const path = `${dir}/${mine}-${index}.${audio.extension}`;
    await fs.writeFile(path, audio.bytes);
    made.push(path);
    return path;
  };
  try {
    let next: Promise<string> | null = fetchPiece(0);
    for (let index = 0; next; index++) {
      const path = await next;
      if (mine !== token) return;
      next = index + 1 < pieces.length ? fetchPiece(index + 1) : null;
      // Settled at once if it fails, so a failure that comes while this one plays is not unhandled.
      next?.catch(() => {});
      await play(mine, path);
      if (mine !== token) return;
    }
    reading.set(null);
  } catch (error) {
    refuse(`${failure ?? "This reply could not be read aloud"}: ${refusalClause(error, "the agent's voice did not answer")}.`);
  } finally {
    for (const path of made) void fs.unlink(path).catch(() => {});
  }
}

function play(mine: number, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new AudioPlayer(pathToFileURL(path).href);
    player?.dispose();
    player = audio;
    release = resolve;
    audio.on("end", () => resolve());
    audio.on("error", ({ code }) => reject(new Error(`The reply could not be played (${code}).`)));
    audio.play().then(() => {
      if (mine === token) reading.update((now) => (now ? { ...now, state: "playing" } : now));
    }, reject);
  });
}

function fail(mine: number, refusal: { id: string; message: string; shown: boolean }) {
  if (mine !== token) return;
  reading.set(null);
  refused.set(refusal);
}

/** Reads each reply of the open conversation aloud as its turn ends, while the preference asks for it. Call it once, from a
 * component. */
export function watchReplies(): void {
  onConversationEvent(({ sessionId, attention }) => {
    if (attention?.kind !== "reply") return;
    untracked(() => {
      if (!currentPreferences().readReplies || sessionId !== currentSessionId()) return;
      const reply = lastReply(chatItems());
      if (reply && reading()?.id !== reply.id) startReading(chatAgent(), reply.id, reply.text);
    });
  });
}

/** Clears a reading's refusal (the user moved on). */
export const forgetReadingError = () => refused.set(null);

onGatewayForgotten(stopReading);

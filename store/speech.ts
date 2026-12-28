// Replies read aloud by their agent's voice: one at a time, piece by piece, each piece asked of the gateway while the
// one before plays, played from a file in the app's data.
import fs from "fs/promises";
import { AudioPlayer, signal } from "nsh";
import process from "process";
import { pathToFileURL } from "url";
import { messageOf } from "../gateway/errors";
import { spokenAudioOf, speechPieces, spokenText } from "../gateway/speech";
import { refusalLine } from "../gateway/schedules";
import { gatewayApi, onGatewayForgotten } from "./connection";

/** Where a reading stands: its audio being made, or playing. */
export type ReadingState = "loading" | "playing";

const reading = signal<{ id: string; state: ReadingState } | null>(null);
const refused = signal<string | null>(null);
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

/** Why the last reading failed, until the next one (tracked where it is read). */
export const readingError = () => refused();

/** Reads reply `id` aloud with `profile`'s voice, or stops it when it is the one being read. */
export function toggleReading(profile: string | null, id: string, markdown: string) {
  if (reading()?.id === id) {
    stopReading();
    return;
  }
  stopReading();
  const pieces = speechPieces(spokenText(markdown));
  if (!pieces.length) return;
  refused.set(null);
  reading.set({ id, state: "loading" });
  void read(profile, ++token, pieces);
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

async function read(profile: string | null, mine: number, pieces: string[]) {
  const api = gatewayApi(profile);
  const dir = folder();
  if (!api || !dir) return fail(mine, "Talari cannot play audio here.");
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
    fail(mine, `This reply could not be read aloud: ${refusalLine(messageOf(error, "the agent's voice did not answer."))}`);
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

function fail(mine: number, message: string) {
  if (mine !== token) return;
  reading.set(null);
  refused.set(message);
}

/** Clears a reading's refusal (the user moved on). */
export const forgetReadingError = () => refused.set(null);

onGatewayForgotten(stopReading);

// A log of the gateway's events as they came, for debugging what Talari shows of a turn. Off unless the app's data holds
// an `event-log` file naming agents (one per line): then the open conversation's events, when it is one of theirs, go
// to `logs/events.jsonl` beside it. Never on by default: events carry the user's messages.
import fs from "fs/promises";
import process from "process";
import { gatewayOf, profileOf } from "../gateway/agent";
import type { RawEvent } from "../gateway/events";
import { chatLiveId, chatAgent } from "./chat";
import { onRawGatewayEvent } from "./connection";

const maxLines = 4000;
let watching = false;

/** Starts the log when the app's data asks for it. Call it once, at launch. */
export async function watchEventLog() {
  if (watching || !process.dataDir) return;
  watching = true;
  const root = process.dataDir;
  const named = await fs.readFile(`${root}/event-log`, "utf8").catch(() => null);
  const profiles = new Set((named ?? "").split("\n").map((line) => line.trim()).filter(Boolean));
  if (!profiles.size) return;
  await fs.mkdir(`${root}/logs`, { recursive: true }).catch(() => {});
  const lines: string[] = [];
  let writing: ReturnType<typeof setTimeout> | null = null;
  onRawGatewayEvent((raw: RawEvent, gateway) => {
    const profile = profileOf(chatAgent());
    if (!profiles.has(profile) || gateway !== gatewayOf(chatAgent()) || typeof raw.session_id !== "string" || raw.session_id !== chatLiveId()) return;
    lines.push(JSON.stringify({ at: new Date().toISOString(), profile, ...raw }));
    if (lines.length > maxLines) lines.splice(0, lines.length - maxLines);
    writing ??= setTimeout(() => {
      writing = null;
      void fs.writeFile(`${root}/logs/events.jsonl`, `${lines.join("\n")}\n`).catch(() => {});
    }, 500);
  });
}

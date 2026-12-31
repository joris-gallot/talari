// A log of the requests to the gateway, for debugging what is slow: each one's method or route, its size, how long its
// frame took to leave and its answer to come, and how many waited before it; never what it said. Off unless the app's
// data holds a `request-log` file: then they go to `logs/requests.jsonl` beside it.
import fs from "fs/promises";
import process from "process";
import { type RequestRecord, requestLine } from "../gateway/requestlog";
import { onGatewayRequest } from "./connection";

const maxLines = 4000;
let watching = false;

/** Starts the log when the app's data asks for it. Call it once, at launch. */
export async function watchRequestLog() {
  if (watching || !process.dataDir) return;
  watching = true;
  const root = process.dataDir;
  const asked = await fs.stat(`${root}/request-log`).then(() => true, () => false);
  if (!asked) return;
  await fs.mkdir(`${root}/logs`, { recursive: true }).catch(() => {});
  const lines: string[] = [];
  let writing: ReturnType<typeof setTimeout> | null = null;
  onGatewayRequest((record: RequestRecord) => {
    lines.push(requestLine(record, new Date()));
    if (lines.length > maxLines) lines.splice(0, lines.length - maxLines);
    writing ??= setTimeout(() => {
      writing = null;
      void fs.writeFile(`${root}/logs/requests.jsonl`, `${lines.join("\n")}\n`).catch(() => {});
    }, 500);
  });
}

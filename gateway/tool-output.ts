// What a tool call was given and gave back, as its card shows it opened: its arguments, its output, the diff of the
// files it changed, and why it failed. Pure functions over the gateway's tool.start and tool.complete payloads.

/** A line of a tool's diff, by what it is. */
export interface DiffLine {
  kind: "file" | "hunk" | "add" | "remove" | "context" | "note";
  text: string;
}

/** A text cut to what a card shows, and how many lines were left out. */
export interface Clipped {
  text: string;
  hidden: number;
}

const maxLines = 80;
const maxChars = 8_000;

/** `text` cut at 80 lines or 8,000 characters, whichever comes first. */
export function clipLines(text: string): Clipped {
  const lines = text.replace(/\s+$/, "").split("\n");
  let kept = lines.slice(0, maxLines);
  let joined = kept.join("\n");
  if (joined.length > maxChars) {
    joined = joined.slice(0, maxChars);
    kept = joined.split("\n");
  }
  return { text: joined, hidden: lines.length - kept.length };
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2) ?? "";

/** A call's arguments as its card shows them: the text Hermes sent, else the object, indented; none when empty. */
export function toolInput(args: unknown, argsText = ""): string {
  if (argsText.trim()) return argsText.trim();
  if (!args || typeof args !== "object" || Object.keys(args).length === 0) return "";
  return pretty(args);
}

/**
 * A call's output: the text Hermes rendered for it, else its result: a command's output as it printed it, a string as
 * it is, anything else indented.
 */
export function toolOutput(result: unknown, resultText = ""): string {
  if (resultText.trim()) return resultText;
  if (result === null || result === undefined) return "";
  const value = typeof result === "string" ? (parsed(unwrapped(result)) ?? unwrapped(result)) : result;
  if (typeof value === "string") return value;
  return commandOutput(value) ?? pretty(value);
}

// A command's result, `{ output, exit_code, error }`: its exit code and error already show as the card's failure.
const commandKeys = new Set(["output", "exit_code", "error"]);
function commandOutput(value: unknown): string | null {
  const data = record(value);
  if (!data || typeof data.output !== "string") return null;
  return Object.keys(data).every((key) => commandKeys.has(key)) ? data.output : null;
}

function parsed(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

// The data-not-instructions block Hermes keeps an outside source's result in (`agent/tool_dispatch_helpers.py`,
// `_maybe_wrap_untrusted`; read back as `agent/compaction/stubs.py` does): its notice line dropped.
const untrusted = /^<untrusted_tool_result(?: source="[^"\n]*")?>\n?(?:[^\n]*\n\n)?([\s\S]*?)\n?<\/untrusted_tool_result>$/;
const unwrapped = (text: string) => untrusted.exec(text.trim())?.[1] ?? text;

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** A call's result as an object: as sent, or parsed from the text it was stored as; `null` when it is not one. */
export function resultData(result: unknown): Record<string, unknown> | null {
  return record(typeof result === "string" ? parsed(unwrapped(result)) : result);
}

/**
 * Why a call failed, `null` when it did not, as Hermes judges it (`agent/display.py`, `_detect_tool_failure`): a
 * denied approval's sentence, a command's exit code other than 0, or a result whose `success` is false, that holds an
 * `error` or whose `status` is failed. A refused repeat or a user's Deny is an answer, not a failure.
 */
export function toolFailure(name: string, result: unknown): string | null {
  const data = resultData(result);
  if (!data) return null;
  if (data.guardrail_refusal === true || data.declined === true) return null;
  if (typeof data.user_summary === "string" && data.user_summary) return data.user_summary;
  const error = typeof data.error === "string" && data.error.trim() ? data.error.trim() : null;
  if (name === "terminal") {
    const code = data.exit_code;
    if (typeof code !== "number" || code === 0) return null;
    return error ?? `Exited with code ${code}.`;
  }
  if (data.success === false) return error ?? (typeof data.message === "string" && data.message ? data.message : "It did not succeed.");
  if (error) return error;
  const status = typeof data.status === "string" ? data.status.toLowerCase() : "";
  return status === "failed" || status === "error" ? (typeof data.message === "string" && data.message ? data.message : "It failed.") : null;
}

// eslint-disable-next-line no-control-regex
const ansi = /\u001b\[[0-9;]*[A-Za-z]/g;

/**
 * The lines of a tool's `inline_diff`, which Hermes renders for its terminal (`agent/display.py`,
 * `render_edit_diff_with_delta`): colored, under a "review diff" header, each file as `from → to`.
 */
export function diffLines(inlineDiff: string): DiffLine[] {
  const lines: DiffLine[] = [];
  for (const raw of inlineDiff.replace(ansi, "").split("\n")) {
    if (!raw.trim() || raw.trimStart().startsWith("┊")) continue;
    if (raw.startsWith("@@")) lines.push({ kind: "hunk", text: raw });
    else if (raw.startsWith("+")) lines.push({ kind: "add", text: raw.slice(1) });
    else if (raw.startsWith("-")) lines.push({ kind: "remove", text: raw.slice(1) });
    else if (raw.startsWith(" ")) lines.push({ kind: "context", text: raw.slice(1) });
    else if (raw.startsWith("…")) lines.push({ kind: "note", text: raw });
    else if (raw.includes(" → ")) lines.push({ kind: "file", text: filePath(raw) });
    else lines.push({ kind: "context", text: raw });
  }
  return lines.some((line) => line.kind === "add" || line.kind === "remove") ? lines : [];
}

// "a/src/x.ts → b/src/x.ts": the file's path, without git's prefixes; a new or deleted file keeps its one side.
function filePath(header: string): string {
  const [from, to] = header.split(" → ").map((side) => side.trim().replace(/^[ab]\//, ""));
  return to && to !== "/dev/null" ? to : from;
}

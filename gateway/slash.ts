// Slash commands typed in the composer: how a line reads as one, what the gateway completes and refuses, and what it
// answers when one runs (`slash.exec`, `command.dispatch`). The reference is hermes-agent's apps/shared/src/slash.ts.
import type { SideAgent } from "./events";

/** The commands Talari runs itself, with what they do: the gateway's own are not used for these. */
const localCommands = {
  new: "Start a new conversation",
  model: "Pick the model",
  stop: "Stop the current turn",
  retry: "Ask again for the last reply",
  branch: "Copy this conversation into a new one",
  title: "Rename this conversation",
} as const;

export type LocalCommand = keyof typeof localCommands;

/** A line typed as a command: `/` first, then a name, then a space or the end (`/usr/local` is prose). */
const commandLine = /^\/[^\s/]*(?:\s|$)/;

/** Whether the composer offers completions for `line`: a command being written, a bare `/` included. */
export const completesCommand = (line: string) => !line.includes("\n") && commandLine.test(line);

/** The command a line runs, its name lower-cased and its argument trimmed; `null` for prose or a bare `/`. */
export function slashCommandOf(text: string): { name: string; arg: string } | null {
  if (!commandLine.test(text)) return null;
  const match = /^(\S+)([\s\S]*)$/.exec(text.replace(/^\/+/, ""));
  return match ? { name: match[1]!.toLowerCase(), arg: match[2]!.trim() } : null;
}

/** The commands that start a side agent, by name (`/bg` is `/background`'s), and what a bare one answers. */
export const sideAgentOf: Partial<Record<string, SideAgent>> = { background: "background", bg: "background", btw: "btw" };
export const sideAgentUsage: Record<SideAgent, string> = {
  background: "Usage: /background <task>, run by another agent apart from this conversation.",
  btw: "Usage: /btw <question>, answered from this conversation without stopping it.",
};

/** Whether `name` is one Talari runs itself. */
export const isLocalCommand = (name: string): name is LocalCommand => Object.hasOwn(localCommands, name);

/** What `commands.catalog` answers: by `/name`, where a client may run each (`desktop` set: not in a window). */
export interface CommandsCatalog {
  commands?: Record<string, { desktop?: string | null; slash_exec?: boolean | null } | null>;
}

/** The commands a window cannot run (the terminal's, the settings', the messaging platforms'), Talari's own left out. */
export function unavailableCommands(catalog: CommandsCatalog | null | undefined): Set<string> {
  const names = new Set<string>();
  for (const [key, meta] of Object.entries(catalog?.commands ?? {})) {
    const name = key.replace(/^\/+/, "").toLowerCase();
    if (!isLocalCommand(name) && (meta?.desktop || meta?.slash_exec === false)) names.add(name);
  }
  return names;
}

/** What `complete.slash` answers: each item replaces the line from `replace_from`. */
export interface SlashCompletions {
  items?: { text: string; display?: string; meta?: string; kind?: string | null }[];
  replace_from?: number | null;
}

/** A completion as the composer offers it: the line it leaves, and how it reads. */
export interface SlashChoice {
  id: string;
  /** The whole line once chosen; a command's name ends in a space, ready for its argument. */
  fill: string;
  label: string;
  description: string;
  skill: boolean;
}

/** The completions of `line` the composer offers: the ones a window cannot run left out. */
export function slashChoicesOf(result: SlashCompletions | null | undefined, line: string, unavailable: ReadonlySet<string>): SlashChoice[] {
  const from = Math.max(0, Math.min(line.length, result?.replace_from ?? 0));
  const choices: SlashChoice[] = [];
  for (const item of result?.items ?? []) {
    // A command's text may carry its own `/` or not, whatever the column says.
    const start = item.text.startsWith("/") && line[from - 1] === "/" ? from - 1 : from;
    let fill = line.slice(0, start) + item.text;
    const command = slashCommandOf(fill);
    const naming = !/\s/.test(fill.trimEnd());
    if (naming && command && unavailable.has(command.name)) continue;
    if (naming) fill = `${fill.trimEnd()} `;
    choices.push({
      id: `${choices.length}:${fill}`,
      fill,
      label: item.display || item.text,
      description: item.meta ?? "",
      skill: item.kind === "skill",
    });
  }
  return choices;
}

/** What a command came to: text to show, a message to send (a skill's), a draft to edit, or another command to run. */
export type SlashOutcome =
  | { kind: "output"; text: string }
  /** `goalResume`: `/goal`'s token, with which Hermes sends the goal's latest prompt, or nothing once it changed. */
  | { kind: "send"; message: string; shown: string | null; notice: string | null; goalResume: string | null }
  | { kind: "prefill"; message: string; notice: string | null }
  | { kind: "alias"; target: string };

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

/**
 * What `slash.exec` or `command.dispatch` answered: a directive by its `type`, else the worker's plain `output`
 * (`warning` before it). `null` for an answer that says nothing usable.
 */
export function slashOutcomeOf(raw: unknown, name: string): SlashOutcome | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  switch (row.type) {
    case "alias":
      return str(row.target) ? { kind: "alias", target: str(row.target)!.replace(/^\/+/, "") } : null;
    case "send":
    case "skill": {
      const message = str(row.message);
      if (!message) return { kind: "output", text: `/${name}: nothing to send.` };
      // A skill's message is the expanded skill, written for the model: the bubble shows the invocation.
      return { kind: "send", message, shown: str(row.display), notice: str(row.notice), goalResume: str(row.goal_resume) };
    }
    case "prefill":
      return str(row.message) ? { kind: "prefill", message: str(row.message)!, notice: str(row.notice) } : null;
    case "exec":
    case "plugin":
      return { kind: "output", text: str(row.output) ?? "Done." };
  }
  const output = str(row.output);
  const warning = str(row.warning);
  if (!output && !warning) return row.type === undefined ? { kind: "output", text: "Done." } : null;
  return { kind: "output", text: [warning, output].filter(Boolean).join("\n") };
}

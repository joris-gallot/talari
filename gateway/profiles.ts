// The gateway's Hermes profiles: which one a new conversation starts on, how each is named and colored, and how much of its SOUL.md Hermes reads.
import { type Oklch, parseColor } from "./color";
import { compact, isRecord, nullableText, optionalBoolean, optionalText, record, records, text } from "./decode";
import type { ProfileRow } from "./protocol";

/** Hermes' id of a gateway's default profile, the one a gateway without profiles serves. */
export const defaultProfileId = "default";

/** The rows of a `profiles.list` answer Talari can show: named ones, in the gateway's order. */
export function profileRows(result: unknown): ProfileRow[] {
  const rows = records(record(result).profiles).flatMap((row): ProfileRow[] => {
    const name = text(row.name);
    if (!name) return [];
    const meta = row.ui_meta === null ? null : isRecord(row.ui_meta) ? row.ui_meta : undefined;
    const bots = meta?.["hermes-bots"];
    return [
      {
        name,
        is_default: optionalBoolean(row.is_default),
        display_name: optionalText(row.display_name),
        description: optionalText(row.description),
        ui_meta: meta && { ...meta, "hermes-bots": bots === null ? null : isRecord(bots) ? bots : undefined },
        ui_meta_revisions: isRecord(row.ui_meta_revisions)
          ? Object.fromEntries(Object.entries(row.ui_meta_revisions).filter((entry): entry is [string, number] => typeof entry[1] === "number"))
          : undefined,
        model: nullableText(row.model),
        provider: nullableText(row.provider),
        has_avatar: optionalBoolean(row.has_avatar),
      },
    ];
  });
  return compact(rows);
}

/**
 * The gateway's default profile: the one its socket serves, else the one it marks, else its first. Hermes marks the
 * profile named `default` whether or not the socket serves it: launched on another (`hermes -p work webapp`), it lists
 * `default` as a name only, and a conversation there is refused.
 */
export function defaultProfileOf(rows: readonly ProfileRow[], served: string | null): string | null {
  return served ?? rows.find((row) => row.is_default)?.name ?? rows[0]?.name ?? null;
}

/**
 * The profile a new conversation starts on, as Zeron picks a new chat's project: the sidebar's filter, else the
 * conversation opened last, else the default. A profile the gateway no longer lists is skipped.
 */
export function newConversationProfile<T extends string>(listed: readonly T[], filter: T | null, lastOpened: T | null, fallback: T | null): T | null {
  const kept = (name: T | null) => (name && (listed.length === 0 || listed.includes(name)) ? name : null);
  return kept(filter) ?? kept(lastOpened) ?? fallback;
}

/**
 * A profile's name as shown, as the Hermes app picks it: the title it gave the agent, else its display name (the
 * machine's, for an untitled default), else its id.
 */
export function profileLabel(row: ProfileRow): string {
  return profileTitle(row) || row.display_name?.trim() || row.name;
}

/** The name the Hermes app gave a profile, `""` when it gave none. */
export function profileTitle(row: ProfileRow): string {
  const title = row.ui_meta?.["hermes-bots"]?.title;
  return typeof title === "string" ? title.trim() : "";
}

/** The letter of a profile without a picture. */
export function profileInitial(row: ProfileRow): string {
  return Array.from(profileLabel(row))[0]?.toUpperCase() ?? "?";
}

/**
 * The `ui_meta` a rename writes: the agent's `hermes-bots` entry with its title changed and whatever else the Hermes app
 * keeps there (its look) left as it is; an empty title takes the title out.
 */
export function titledMeta(row: ProfileRow, title: string): Record<string, unknown> {
  const { title: _old, ...rest } = row.ui_meta?.["hermes-bots"] ?? {};
  const next = title.trim();
  return next ? { ...rest, title: next } : rest;
}

/**
 * The `ui_meta` a color change writes: the agent's `hermes-bots` entry with its avatar's color (`null`: the Hermes app's
 * own again), marked as the user's pick as the Hermes app marks it, and the rest left as it is.
 */
export function coloredMeta(row: ProfileRow, color: string | null): Record<string, unknown> {
  return { ...(row.ui_meta?.["hermes-bots"] ?? {}), color, custom: true };
}

/** The color picked for a profile's avatar (by Talari or the Hermes app), `null` without one Talari reads as a hue. */
export function pickedColor(row: ProfileRow): Oklch | null {
  const color = parseColor(row.ui_meta?.["hermes-bots"]?.color);
  return color && color.c >= 0.03 ? color : null;
}

/** Which of `tones`, 1 to their count, has the hue nearest `color`'s. */
export function nearestTone(color: Oklch, tones: readonly Oklch[]): number {
  const distance = (tone: Oklch) => Math.abs(((tone.h - color.h + 540) % 360) - 180);
  let best = 0;
  tones.forEach((tone, index) => {
    if (distance(tone) < distance(tones[best])) best = index;
  });
  return best + 1;
}

/**
 * How many characters of SOUL.md Hermes reads on a model with this context window (tokens), as
 * agent/prompt_builder.py's dynamic cap: 6% of the window at 4 characters a token, from 20,000 to 500,000.
 * `null` for a window Talari does not know. A `context_file_max_chars` in the profile's config wins over it.
 */
export function soulCharLimit(contextWindow: number | null): number | null {
  if (!contextWindow || contextWindow <= 0) return null;
  return Math.max(20_000, Math.min(Math.floor(contextWindow * 4 * 0.06), 500_000));
}

/** The ids Hermes keeps for itself (hermes_cli/profiles.py, `_RESERVED_NAMES`). */
const reservedIds: ReadonlySet<string> = new Set(["hermes", "default", "test", "tmp", "root", "sudo"]);

/** Why a name gives no id for a new agent: nothing to make one of, another agent's, or Hermes'. */
export type NewAgentProblem = "empty" | "taken" | "reserved";

/**
 * The id a new agent named `name` gets, as Hermes takes it (`PROFILE_ID_RE`: lowercase letters, digits, `-` and `_`,
 * starting with a letter or digit, 64 at most), and why it cannot be one; `taken` lists the agents' ids.
 */
export function newAgentId(name: string, taken: readonly string[]): { id: string; problem: NewAgentProblem | null } {
  const id = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[-_]+/, "")
    .slice(0, 64)
    .replace(/[-_]+$/, "");
  if (!id) return { id, problem: "empty" };
  if (reservedIds.has(id)) return { id, problem: "reserved" };
  return { id, problem: taken.includes(id) ? "taken" : null };
}

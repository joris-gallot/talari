// The gateway's Hermes profiles as the picker shows them: which one the window is on, and how each is named.
import type { ProfileRow } from "./protocol";

/** The rows of a `profiles.list` answer Talari can show: named ones, in the gateway's order. */
export function profileRows(result: unknown): ProfileRow[] {
  const rows = (result as { profiles?: unknown } | null)?.profiles;
  if (!Array.isArray(rows)) return [];
  return rows.filter((row): row is ProfileRow => typeof (row as ProfileRow | null)?.name === "string" && (row as ProfileRow).name !== "");
}

/**
 * The profile the window is on: the one it asked for, else the one the socket says it serves, else the gateway's
 * default.
 */
export function currentProfileName(rows: readonly ProfileRow[], requested: string | null, served: string | null): string | null {
  return requested ?? served ?? rows.find((row) => row.is_default)?.name ?? rows[0]?.name ?? null;
}

/** A profile's name as shown: its display name when it has one. */
export function profileLabel(row: ProfileRow): string {
  return row.display_name?.trim() || row.name;
}

/** The letter of a profile without a picture. */
export function profileInitial(row: ProfileRow): string {
  return Array.from(profileLabel(row))[0]?.toUpperCase() ?? "?";
}

// What the window's Updates says: an agent's skills to update, the skills Hermes kept, when it last checked, and the
// choices NSH's update window keeps.

/** The skills to update, named: all of them up to three, else the first two and how many more. */
export function skillsLine(names: readonly string[]): string {
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** What an update did: done, and the skills Hermes left as they were since they were edited on the gateway. */
export function updatedLine(kept: readonly string[]): string {
  if (!kept.length) return "Updated";
  const names = kept.length === 1 ? kept[0] : `${kept.slice(0, -1).join(", ")} and ${kept.at(-1)}`;
  return `Updated. Hermes kept ${names}: ${kept.length === 1 ? "it was" : "they were"} edited on the gateway.`;
}

/** When the last check ended, as the footer says it. */
export function checkedLine(at: number | null, now: number): string {
  if (at === null) return "Not checked yet";
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "Checked just now";
  if (minutes < 60) return `Checked ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `Checked ${hours} hour${hours === 1 ? "" : "s"} ago`;
}

/** The agents a check could not reach, by name. */
export function uncheckedLine(names: readonly string[]): string | null {
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `Could not check ${list}.`;
}

/** What the user chose in NSH's update window (`updates/prompt.json` in the app's data): a version skipped, updates installed by themselves. */
export interface PromptChoices {
  skipped: string | null;
  automatic: boolean;
}

export function promptChoicesOf(text: string | null): PromptChoices {
  try {
    const raw: unknown = JSON.parse(text ?? "{}");
    const choices = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    return { skipped: typeof choices.skipped === "string" ? choices.skipped : null, automatic: choices.automatic === true };
  } catch {
    return { skipped: null, automatic: false };
  }
}

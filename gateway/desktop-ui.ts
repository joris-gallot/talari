// What Hermes Desktop's own tools ask of the window, its `desktop_ui` toolset, which Hermes offers every GUI session,
// Talari's included: a pane revealed and a file previewed, shown in Talari's panel, and `set_theme`'s values, of which
// Talari takes the light or dark mode only. The panes and previews come as events, the tool having already told the
// model they showed; the theme is asked, and answered with what was applied.
import { trimmed } from "./decode";
import type { HermesServerRequest } from "./hermes-contract";

/** The panes focus_pane reveals (`tools/focus_pane_tool.py`). */
export type DesktopPane = "chat" | "files" | "terminal" | "review" | "sessions";

const panes: readonly DesktopPane[] = ["chat", "files", "terminal", "review", "sessions"];

export const paneOf = (value: unknown): DesktopPane | null => panes.find((pane) => pane === trimmed(value).toLowerCase()) ?? null;

// `.` and `..` resolved, so a tab opened twice is found again.
function normalized(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `/${parts.join("/")}`;
}

/**
 * The file desktop_preview opens, as an absolute path on the gateway's machine: a relative one from the conversation's
 * folder `root`. `null` for a web address, or a path Talari cannot place (a home folder, no folder known).
 */
export function previewPath(target: string, root: string | null): string | null {
  let value = target.trim();
  const file = /^file:\/\/([^/]*)(\/.*)?$/i.exec(value);
  if (file) {
    if (file[1] && file[1].toLowerCase() !== "localhost") return null;
    try {
      value = decodeURIComponent(file[2] ?? "");
    } catch {
      return null;
    }
  }
  if (!value || value.includes("://") || value.startsWith("~")) return null;
  if (value.startsWith("/")) return normalized(value);
  return root ? normalized(`${root}/${value}`) : null;
}

export type ThemeMode = "light" | "dark" | "system";

const modes: readonly ThemeMode[] = ["light", "dark", "system"];

/** Typed by Hermes' contract: a request it no longer sends does not compile. */
const themeRequest: Extract<HermesServerRequest, "theme.apply"> = "theme.apply";

/** What set_theme asks to apply, in the live session `sessionId`: each value as given, `null` when not. */
export interface ThemeAsk {
  sessionId: string;
  mode: string | null;
  accent: string | null;
  layout: string | null;
}

export function themeAskOf(method: string, params: Record<string, unknown>): ThemeAsk | null {
  const sessionId = trimmed(params.session_id);
  if (method !== themeRequest || !sessionId) return null;
  const value = (key: string) => trimmed(params[key]) || null;
  return { sessionId, mode: value("mode"), accent: value("accent"), layout: value("layout") };
}

/**
 * What Talari does with set_theme's values, all or none as Hermes Desktop does: the mode to apply, and the answer the
 * model reads (`{ success, applied }` or `{ success: false, error }`). The theme's own accent, `theme`, is what
 * Talari shows already; another accent or a layout has no equivalent here. `open`: the conversation is the one shown;
 * `kept`: the appearance the theme shown keeps whatever is picked, having a palette for that one only.
 */
export function themeOutcome(ask: ThemeAsk, open: boolean, kept: "light" | "dark" | null = null): { mode: ThemeMode | null; answer: Record<string, unknown> } {
  const refused = (error: string, available?: readonly string[]) => ({
    mode: null,
    answer: { success: false, error, ...(available ? { available: [...available] } : {}) },
  });
  if (!open) return refused("set_theme only changes Talari while the user is looking at this conversation.");
  if (ask.layout) return refused("Talari has no layouts to pick. Pass mode alone.");
  if (ask.accent && ask.accent !== "theme") {
    return refused("Talari has no accent colors. Pass mode alone, or write a talari-skin block (the talari-skins skill) to change its colors.");
  }
  const mode = modes.find((each) => each === ask.mode) ?? null;
  if (ask.mode && !mode) return refused(`Unknown mode "${ask.mode}".`, modes);
  if (!mode && !ask.accent) return refused("Pass mode: light, dark or system.", modes);
  const applied = { ...(mode ? { mode } : {}), ...(ask.accent ? { accent: null } : {}) };
  const note = mode && kept && mode !== kept ? { note: `The theme shown has a ${kept} palette only: Talari stays ${kept} until the user picks another theme.` } : {};
  return { mode, answer: { success: true, applied, ...note } };
}

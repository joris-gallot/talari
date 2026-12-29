// The page around the web demo (its `host`): the theme Talari shows, posted as it changes so the page can wear it, and
// the page's asks: a theme to show, a message to send. AGENTS.md, The web demo, lists the names and payloads.
import { colorScheme, effect, host, untracked } from "nsh";
import { newConversation, sendMessage } from "./chat";
import { shownSkin, shownTokens } from "./appearance";
import { currentPreferences, setPreference, type ThemeSource } from "./settings";
import { findSkin } from "./skins";

/** What `talari.theme` carries: the theme shown, its name, the appearance shown, and its tokens in each appearance. */
export interface PostedTheme {
  /** `talari`, `hermes` (the open conversation's agent's skin) or a Talari skin's id. */
  theme: string;
  name: string;
  appearance: "light" | "dark";
  /** CSS values by token name, as theme.json names them; some refer to others (`var(--foreground)`). */
  light: Record<string, string>;
  dark: Record<string, string>;
}

let markReady: () => void = () => {};
const ready = new Promise<void>((resolve) => (markReady = resolve));

/** The demo's gateway is connected: the page's messages, held until now, go. */
export const bridgeReady = () => markReady();

/** Posts the theme as it changes, and listens to the page. */
export function watchBridge() {
  effect(() => {
    const source = currentPreferences().theme;
    const tokens = shownTokens();
    const theme: PostedTheme = {
      theme: source.startsWith("skin:") ? source.slice(5) : source,
      name: shownSkin()?.name ?? "Talari",
      appearance: colorScheme(),
      ...tokens,
    };
    untracked(() => {
      try {
        host.post("talari.theme", theme);
      } catch {
        // Not granted, or no page around the app: nothing to tell.
      }
    });
  });
  host.on<{ theme?: unknown }>("talari.showTheme", (data) => {
    const asked = typeof data?.theme === "string" ? data.theme : "";
    const source: ThemeSource | null = asked === "talari" || asked === "hermes" ? asked : findSkin(asked) ? `skin:${asked}` : null;
    if (source) setPreference("theme", source);
  });
  host.on<{ text?: unknown; new?: unknown }>("talari.sendMessage", (data) => {
    const text = typeof data?.text === "string" ? data.text.trim() : "";
    if (!text) return;
    void ready.then(() => {
      if (data.new === true) newConversation();
      void sendMessage(text);
    });
  });
}

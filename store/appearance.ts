// The theme the windows show (DESIGN.md, Settings, Appearance): Talari's own, or the Hermes skin of the open
// conversation's agent laid over it, and the appearance it takes. The gateway gives each profile's skin with its
// handshake and each change after it.
import { colorScheme, computed, effect, setColorScheme, setTheme, signal, type Theme } from "nsh";
import type { HermesSkin } from "../gateway/protocol";
import { type SkinTheme, themeFromSkin } from "../gateway/skin";
import base from "../theme.json";
import { chatProfile } from "./chat";
import { gateway, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { currentPreferences, type ThemeSource } from "./settings";

const skins = signal<Record<string, HermesSkin>>({});

/** The profile a skin without one is of: the socket's own. */
const ownProfile = () => gateway()?.profile ?? "default";

onGatewayReady(() => skins.set({ ...(gateway()?.skins ?? {}) }));
onGatewayEvent((event) => {
  if (event.type === "skin.changed") skins.update((all) => ({ ...all, [event.profile ?? ownProfile()]: event.skin }));
});
onGatewayForgotten(() => skins.set({}));

/** The open conversation's agent's skin and Talari's tokens for it; `null` on Hermes' stock skin (tracked where it is read). */
export const agentSkin = computed((): { name: string; theme: SkinTheme } | null => {
  const skin = skins()[chatProfile() ?? ownProfile()];
  const theme = skin ? themeFromSkin(skin) : null;
  return skin?.name && theme ? { name: skin.name, theme } : null;
});

/** The skin shown; `null` while Talari's own theme shows (tracked where it is read). */
export const shownSkin = computed(() => (currentPreferences().theme === "hermes" ? agentSkin() : null));

/** A theme's tokens in the appearance shown (or the only one its skin has), for its tile in Settings. */
export function themeTokens(source: ThemeSource): Record<string, string> {
  const scheme = colorScheme();
  const skin = source === "hermes" ? agentSkin()?.theme : null;
  return skin ? (skin[scheme] ?? skin.light ?? skin.dark ?? {}) : base.cssVars[scheme];
}

/** The appearance the shown skin keeps whatever the preference says: the only one it has a palette for. */
export const skinScheme = (): "light" | "dark" | null => {
  const theme = shownSkin()?.theme;
  return !theme ? null : !theme.light ? "dark" : !theme.dark ? "light" : null;
};

/** Talari's theme with the skin's tokens laid over it; an appearance the skin has no palette for takes the other's. */
function themeOf(skin: SkinTheme): Theme {
  const { light, dark } = base.cssVars;
  return { cssVars: { ...base.cssVars, light: { ...light, ...(skin.light ?? skin.dark) }, dark: { ...dark, ...(skin.dark ?? skin.light) } } };
}

/** Shows the theme and appearance the preferences and the open conversation's agent call for, as they change. */
export function watchAppearance() {
  let applied = "";
  effect(() => {
    const skin = shownSkin()?.theme ?? null;
    const scheme = skinScheme() ?? currentPreferences().appearance;
    // Another conversation on the same skin keeps the theme as it is.
    const key = skin ? JSON.stringify(skin) : "";
    const changed = key !== applied;
    applied = key;
    // The theme and the scheme are signals themselves: set after this run, not inside it.
    queueMicrotask(() => {
      if (changed) apply(skin);
      setColorScheme(scheme);
    });
  });
}

function apply(skin: SkinTheme | null) {
  try {
    setTheme(skin ? themeOf(skin) : null);
  } catch {
    // A token NSH cannot read: Talari's own theme stays.
    setTheme(null);
  }
}

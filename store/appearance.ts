// The theme the windows show (DESIGN.md, Settings, General): Talari's own, or the Hermes skin of the open
// conversation's agent laid over it, and the appearance it takes. The gateway gives each profile's skin with its
// handshake and each change after it.
import { computed, effect, setColorScheme, setTheme, signal, type Theme } from "nsh";
import type { HermesSkin } from "../gateway/protocol";
import { type SkinTheme, themeFromSkin } from "../gateway/skin";
import base from "../theme.json";
import { chatProfile } from "./chat";
import { gateway, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { currentPreferences } from "./settings";

const skins = signal<Record<string, HermesSkin>>({});

/** The profile a skin without one is of: the socket's own. */
const ownProfile = () => gateway()?.profile ?? "default";

onGatewayReady(() => skins.set({ ...(gateway()?.skins ?? {}) }));
onGatewayEvent((event) => {
  if (event.type === "skin.changed") skins.update((all) => ({ ...all, [event.profile ?? ownProfile()]: event.skin }));
});
onGatewayForgotten(() => skins.set({}));

/** The skin shown and Talari's tokens for it; `null` while Talari's own theme shows (tracked where it is read). */
export const shownSkin = computed((): { name: string; theme: SkinTheme } | null => {
  if (currentPreferences().theme !== "hermes") return null;
  const skin = skins()[chatProfile() ?? ownProfile()];
  const theme = skin ? themeFromSkin(skin) : null;
  return skin?.name && theme ? { name: skin.name, theme } : null;
});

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

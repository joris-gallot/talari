// The theme the windows show (DESIGN.md, Settings, Appearance): Talari's own, the Hermes skin of the open
// conversation's agent or a Talari skin laid over it, and the appearance it takes. The gateway gives each profile's
// skin with its handshake and each change after it.
import { colorScheme, computed, effect, setColorScheme, setTheme, signal, type Theme } from "nsh";
import { type Agent, gatewayOf } from "../gateway/agent";
import type { HermesSkin } from "../gateway/protocol";
import { type SkinTheme, themeFromPalettes, themeFromSkin } from "../gateway/skin";
import { type SkinBackground, skinAt, type TalariSkin } from "../gateway/skin-format";
import base from "../theme.json";
import { chatAgent } from "./chat";
import { agentOn, clientAt, onGatewayEvent, onGatewayForgotten, onGatewayReady } from "./connection";
import { currentPreferences, type ThemeSource } from "./settings";
import { findSkin, skinFile, skinMoment } from "./skins";

// Each agent's skin; one the gateway gives without a profile is the socket's own.
const skins = signal<Record<Agent, HermesSkin>>({});

// The skins of the gateway's other agents stay.
const othersOf = (gateway: string) => Object.fromEntries(Object.entries(skins()).filter(([agent]) => gatewayOf(agent as Agent) !== gateway));

onGatewayReady((gateway) =>
  skins.set({ ...othersOf(gateway), ...Object.fromEntries(Object.entries(clientAt(gateway)?.skins ?? {}).map(([profile, skin]) => [agentOn(gateway, profile), skin])) }),
);
onGatewayEvent((event, gateway) => {
  if (event.type === "skin.changed") skins.update((all) => ({ ...all, [agentOn(gateway, event.profile)]: event.skin }));
});
onGatewayForgotten((gateway) => skins.set(othersOf(gateway)));

/** The open conversation's agent's skin and Talari's tokens for it; `null` on Hermes' stock skin (tracked where it is read). */
export const agentSkin = computed((): { name: string; theme: SkinTheme } | null => {
  const skin = skins()[chatAgent()];
  const theme = skin ? themeFromSkin(skin) : null;
  return skin?.name && theme ? { name: skin.name, theme } : null;
});

/** The Talari skin a theme source names, `null` for the others and for a skin Talari no longer has. */
const talariSkinOf = (source: ThemeSource): TalariSkin | null => (source.startsWith("skin:") ? findSkin(source.slice(5)) : null);

/**
 * What a Talari skin shows now: its tokens and its background, whose picture or video is where the window reads it,
 * or a color alone when it has none it can show (tracked where it is read).
 */
export function talariSkinNow(skin: TalariSkin): { theme: SkinTheme | null; background: SkinBackground | null } {
  const now = skinAt(skin, skinMoment());
  return { theme: themeFromPalettes(now.palette.light, now.palette.dark), background: located(skin.id, now.background) };
}

function located(id: string, background: SkinBackground | null): SkinBackground | null {
  if (!background) return null;
  // A sprite shows once its picture is where the window reads it.
  const sprites = background.sprites.flatMap((sprite) => {
    const src = skinFile(id, sprite.src);
    return src ? [{ ...sprite, src }] : [];
  });
  // Its emblem too, once its picture is.
  const emblemSrc = background.emblem ? skinFile(id, background.emblem.src) : null;
  const emblem = background.emblem && emblemSrc ? { ...background.emblem, src: emblemSrc } : null;
  if (background.kind !== "image" && background.kind !== "video") return { ...background, sprites, emblem };
  const src = skinFile(id, background.src);
  if (src) return { ...background, src, sprites, emblem };
  return background.color ? { ...background, kind: "color", src: null, sprites, emblem } : null;
}

/** The Talari skin picked, and what it shows now; `null` under another theme (tracked where it is read). */
export const shownTalariSkin = computed(() => {
  const skin = talariSkinOf(currentPreferences().theme);
  return skin ? { skin, ...talariSkinNow(skin) } : null;
});

/** The skin shown, Hermes' or Talari's; `null` while Talari's own theme shows (tracked where it is read). */
export const shownSkin = computed((): { name: string; theme: SkinTheme } | null => {
  const theme = currentPreferences().theme;
  if (theme === "hermes") return agentSkin();
  const talari = shownTalariSkin();
  return talari?.theme ? { name: talari.skin.name, theme: talari.theme } : null;
});

/** A theme's tokens in the appearance shown (or the only one its skin has), for its tile in Settings. */
export function themeTokens(source: ThemeSource): Record<string, string> {
  const talari = talariSkinOf(source);
  return tokensOf(source === "hermes" ? agentSkin()?.theme : talari ? talariSkinNow(talari).theme : null);
}

/** A Talari skin's tokens in the appearance shown, kept or not (tracked where they are read). */
export const skinTokens = (skin: TalariSkin): Record<string, string> => tokensOf(talariSkinNow(skin).theme);

function tokensOf(skin: SkinTheme | null | undefined): Record<string, string> {
  const scheme = colorScheme();
  return skin ? (skin[scheme] ?? skin.light ?? skin.dark ?? {}) : base.cssVars[scheme];
}

/** The appearance the shown skin keeps whatever the preference says: the only one it has a palette for. */
export const skinScheme = (): "light" | "dark" | null => {
  const theme = currentPreferences().theme;
  // A Talari skin's own palettes say it, not the moment's: its variants follow the appearance.
  const talari = talariSkinOf(theme);
  if (talari) return !talari.palette.light ? "dark" : !talari.palette.dark ? "light" : null;
  const shown = shownSkin()?.theme;
  return !shown ? null : !shown.light ? "dark" : !shown.dark ? "light" : null;
};

/** The tokens the windows show in each appearance: Talari's, with the shown skin's laid over them (tracked where they are read). */
export const shownTokens = computed((): { light: Record<string, string>; dark: Record<string, string> } => {
  const skin = shownSkin()?.theme;
  const { light, dark } = skin ? themeOf(skin).cssVars : base.cssVars;
  return { light: { ...light } as Record<string, string>, dark: { ...dark } as Record<string, string> };
});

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

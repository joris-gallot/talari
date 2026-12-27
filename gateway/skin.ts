// A Hermes skin, or a Talari skin's palette, as Talari's theme: its palette laid over theme.json's tokens, surfaces derived the way DESIGN.md steps
// them, and every color that would read poorly moved until it reads. The Hermes app does the same in
// apps/desktop/src/themes/skin.ts; the keys picked follow it.
import { contrast, css, ensureContrast, isDark, lighten, mix, type Oklch, parseColor, rgbToOklch } from "./color";
import type { HermesSkin } from "./protocol";

export type Palette = Record<string, string>;

/** A skin's tokens for each appearance it has (`null`: it has none for that one), and the tokens moved to stay legible. */
export interface SkinTheme {
  light: Palette | null;
  dark: Palette | null;
  adjusted: string[];
}

/** Text against its ground, and controls and signals against theirs (WCAG). */
const textContrast = 4.5;
const controlContrast = 3;

/** How far each surface sits from the background in lightness, as theme.json steps them. */
const surfaces: Record<"light" | "dark", Record<string, number>> = {
  light: { sidebar: -0.02, card: -0.015, popover: 0.01, secondary: -0.04, muted: -0.035, accent: -0.05 },
  dark: { sidebar: -0.02, card: 0.025, popover: 0.045, muted: 0.055, secondary: 0.065, accent: 0.07 },
};

/** Whether the skin is Hermes' own, which Talari shows as its own theme. */
export const isStockSkin = (skin: HermesSkin) => !skin.name || (skin.name === "default" && !skin.customCSS?.trim());

/** The first of `keys` that `colors` holds as a color. */
function pick(colors: Palette, keys: string[]): Oklch | null {
  for (const key of keys) {
    const color = parseColor(colors[key]);
    if (color) return color;
  }
  return null;
}

/** The skin's grounds: its background and text, `null` when it has neither. */
function grounds(colors: Palette): { background: Oklch; foreground: Oklch; dark: boolean } | null {
  const seeded = pick(colors, ["background", "status_bar_bg"]);
  const text = pick(colors, ["ui_text", "banner_text", "status_bar_text", "prompt"]);
  if (!seeded && !text) return null;
  const background = seeded ?? (isDark(text!) ? rgbToOklch([0.97, 0.97, 0.97]) : rgbToOklch([0.08, 0.08, 0.08]));
  const dark = isDark(background);
  return { background, foreground: text ?? (dark ? { l: 0.93, c: 0, h: 0 } : { l: 0.24, c: 0, h: 0 }), dark };
}

/** The ink that reads best on `fill`: the background or the text when one is legible, else white or black. */
function inkOn(fill: Oklch, background: Oklch, foreground: Oklch): Oklch {
  const candidates = [background, foreground, { l: 1, c: 0, h: 0 }, { l: 0.15, c: 0, h: 0 }];
  const legible = candidates.find((ink) => contrast(ink, fill) >= textContrast);
  return legible ?? candidates.reduce((best, ink) => (contrast(ink, fill) > contrast(best, fill) ? ink : best));
}

/** One palette's tokens; `null` when it has no ground to build on. */
function palette(colors: Palette, adjusted: Set<string>): { tokens: Palette; dark: boolean } | null {
  const ground = grounds(colors);
  if (!ground) return null;
  const { background, dark } = ground;
  const legible = (token: string, color: Oklch, min: number) => {
    const result = ensureContrast(color, background, min);
    if (result.adjusted) adjusted.add(token);
    return result.color;
  };
  const foreground = legible("foreground", ground.foreground, textContrast);
  const primary = legible("primary", pick(colors, ["ui_accent", "banner_accent", "banner_title"]) ?? foreground, controlContrast);
  const muted = pick(colors, ["banner_dim", "session_border"]) ?? mix(foreground, background, 0.45);
  const destructive = pick(colors, ["ui_error", "status_bar_critical"]);
  const success = pick(colors, ["ui_ok", "status_bar_good"]);
  const warning = pick(colors, ["ui_warn", "status_bar_warn"]);
  const steps = surfaces[dark ? "dark" : "light"];
  const tokens: Palette = {
    background: css(background),
    foreground: css(foreground),
    primary: css(primary),
    "primary-foreground": css(inkOn(primary, background, foreground)),
    "muted-foreground": css(legible("muted-foreground", muted, textContrast)),
    border: css(foreground, dark ? 0.07 : 0.08),
    input: css(foreground, dark ? 0.11 : 0.12),
    "sidebar-accent": css(foreground, 0.1),
    overlay: dark ? css(lighten(background, -background.l / 2), 0.55) : css(foreground, 0.24),
  };
  for (const [surface, dl] of Object.entries(steps)) tokens[surface] = css(lighten(background, dl));
  if (destructive) {
    const color = legible("destructive", destructive, textContrast);
    tokens.destructive = css(color);
    tokens["destructive-foreground"] = css(inkOn(color, background, foreground));
  }
  if (success) tokens.success = css(legible("success", success, controlContrast));
  if (warning) tokens.warning = css(legible("warning", warning, controlContrast));
  return { tokens, dark };
}

/** The tokens of `skin`'s appearances; `null` for the stock skin and for one with no colors Talari can read. */
export function themeFromSkin(skin: HermesSkin): SkinTheme | null {
  if (isStockSkin(skin) || !skin.colors) return null;
  const base = grounds(skin.colors);
  if (!base) return null;
  const adjusted = new Set<string>();
  const own = palette({ ...skin.colors, ...(base.dark ? skin.dark_colors : skin.light_colors) }, adjusted);
  if (!own) return null;
  const overlay = base.dark ? skin.light_colors : skin.dark_colors;
  const otherAdjusted = new Set<string>();
  const opposite = overlay && Object.keys(overlay).length ? palette({ ...skin.colors, ...overlay }, otherAdjusted) : null;
  // An overlay that leaves the background on the same side is no palette for the other appearance.
  const other = opposite && opposite.dark !== own.dark ? opposite.tokens : null;
  if (other) for (const token of otherAdjusted) adjusted.add(token);
  return {
    light: own.dark ? other : own.tokens,
    dark: own.dark ? own.tokens : other,
    adjusted: [...adjusted].sort(),
  };
}

/** The colors a Talari skin's palette gives, by the token they seed; the rest is derived as from a Hermes skin. */
export const paletteSeeds = ["background", "foreground", "primary", "muted-foreground", "destructive", "success", "warning"] as const;

// Each seed as the Hermes skin key the derivation reads first.
const seedKeys: Record<(typeof paletteSeeds)[number], string> = {
  background: "background",
  foreground: "ui_text",
  primary: "ui_accent",
  "muted-foreground": "banner_dim",
  destructive: "ui_error",
  success: "ui_ok",
  warning: "ui_warn",
};

/** A Talari skin's palettes (`null`: it has none for that appearance) as Talari's tokens, kept legible as a Hermes skin's are. */
export function themeFromPalettes(light: Palette | null, dark: Palette | null): SkinTheme | null {
  const adjusted = new Set<string>();
  const tokens = (seeds: Palette | null) => {
    if (!seeds) return null;
    const colors: Palette = {};
    for (const seed of paletteSeeds) if (seeds[seed]) colors[seedKeys[seed]] = seeds[seed];
    return palette(colors, adjusted)?.tokens ?? null;
  };
  const theme = { light: tokens(light), dark: tokens(dark) };
  return theme.light || theme.dark ? { ...theme, adjusted: [...adjusted].sort() } : null;
}

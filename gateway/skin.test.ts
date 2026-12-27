import { expect, test } from "nsh/test";
import { contrast, css, type Oklch, parseHex, rgbToOklch } from "./color";
import { isStockSkin, themeFromPalettes, themeFromSkin } from "./skin";

// Hermes' built-in skins (hermes_cli/skin_engine.py), the keys Talari reads.
const slate = {
  name: "slate",
  colors: { status_bar_bg: "#151C2F", banner_text: "#c9d1d9", ui_accent: "#7eb8f6", banner_dim: "#545E6B", ui_ok: "#63D0A6", ui_error: "#F7A072", ui_warn: "#e6a855" },
};
const warm = {
  name: "warm-lightmode",
  colors: { status_bar_bg: "#F5F0E8", banner_text: "#2C1810", ui_accent: "#8B4513", banner_dim: "#8B7355", ui_error: "#C62828" },
};
const gold = {
  name: "gold",
  colors: { status_bar_bg: "#1a1a2e", banner_text: "#FFF8DC", ui_accent: "#FFBF00", banner_dim: "#B8860B" },
  light_colors: { status_bar_bg: "#F5F5F5", banner_text: "#5C4718", ui_accent: "#D89B04", banner_dim: "#B8860B" },
};

const lch = (value: string): Oklch => {
  const [l, c, h] = value.replace(/^oklch\(|\)$/g, "").split(/[ /]+/).map(Number);
  return { l, c, h };
};

test("Hermes' own skin and an empty one leave Talari's theme", () => {
  expect(isStockSkin({ name: "default" })).toBe(true);
  expect(isStockSkin({ name: "default", customCSS: "body { color: red }" })).toBe(false);
  expect(themeFromSkin({ name: "default", colors: slate.colors })).toBe(null);
  expect(themeFromSkin({})).toBe(null);
  expect(themeFromSkin({ name: "odd", colors: { prompt_symbol: "x" } })).toBe(null);
});

test("a dark skin fills the dark appearance only, its surfaces stepped as theme.json steps them", () => {
  const theme = themeFromSkin(slate)!;
  expect(theme.light).toBe(null);
  const dark = theme.dark!;
  const l = (token: string) => lch(dark[token]).l;
  expect(l("sidebar")).toBeLessThan(l("background"));
  expect(l("background")).toBeLessThan(l("card"));
  expect(l("card")).toBeLessThan(l("popover"));
  expect(dark.border).toMatch(/\/ 7%\)$/);
  expect(dark.success).toBeDefined();
});

test("a light skin fills the light appearance only", () => {
  const theme = themeFromSkin(warm)!;
  expect(theme.dark).toBe(null);
  expect(lch(theme.light!.background).l).toBeGreaterThan(0.9);
  expect(theme.light!.warning).toBeUndefined();
});

test("a skin with an overlay for the other polarity fills both appearances", () => {
  const theme = themeFromSkin(gold)!;
  expect(lch(theme.dark!.background).l).toBeLessThan(0.3);
  expect(lch(theme.light!.background).l).toBeGreaterThan(0.9);
  expect(themeFromSkin({ ...gold, light_colors: { ui_accent: "#D89B04" } })!.light).toBe(null);
});

test("text and controls that would not read are moved until they do, and named", () => {
  const dim = themeFromSkin({ name: "dim", colors: { status_bar_bg: "#151C2F", banner_text: "#2a3040", ui_accent: "#1c2640", banner_dim: "#545E6B" } })!;
  const dark = dim.dark!;
  const ground = lch(dark.background);
  expect(contrast(lch(dark.foreground), ground)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(lch(dark["muted-foreground"]), ground)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(lch(dark.primary), ground)).toBeGreaterThanOrEqual(3);
  expect(contrast(lch(dark["primary-foreground"]), lch(dark.primary))).toBeGreaterThan(3);
  expect(dim.adjusted).toEqual(["foreground", "muted-foreground", "primary"]);
  expect(themeFromSkin(slate)!.adjusted).toEqual(["muted-foreground"]);
});

test("a Talari skin's palette is derived and kept legible as a Hermes skin's is", () => {
  const theme = themeFromPalettes(null, { background: "#101010", primary: "#141414" })!;
  expect(theme.light).toBe(null);
  expect(theme.dark?.background).toBe(css(rgbToOklch(parseHex("#101010")!)));
  expect(theme.dark?.card).toBeTruthy();
  expect(theme.adjusted).toEqual(["primary"]);
  expect(themeFromPalettes(null, null)).toBe(null);
});

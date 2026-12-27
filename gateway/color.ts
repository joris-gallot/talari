// Color math for themes built while the app runs: OKLCH for deriving surfaces, WCAG contrast for keeping text legible.

/** A color in OKLCH: lightness 0..1, chroma, hue in degrees. */
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

type Rgb = [number, number, number];

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** `#rgb`, `#rrggbb` or `#rrggbbaa` (alpha dropped) as sRGB 0..1; `null` for anything else. */
export function parseHex(value: unknown): Rgb | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "");
  if (!/^([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(hex)) return null;
  const full = hex.length === 3 ? [...hex].map((d) => d + d).join("") : hex.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as Rgb;
}

/** `hsl(h s% l%)` or `hsl(h, s%, l%)` (alpha dropped) as sRGB 0..1; `null` for anything else. */
export function parseHsl(value: unknown): Rgb | null {
  if (typeof value !== "string") return null;
  const match = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(value.trim());
  if (!match) return null;
  const h = ((Number(match[1]) % 360) + 360) % 360;
  const s = Math.min(1, Number(match[2]) / 100);
  const l = Math.min(1, Number(match[3]) / 100);
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) as Rgb;
}

/** A CSS color as the Hermes app writes one (hex or `hsl()`), or as the theme does (`oklch()`), in OKLCH; `null` for anything else. */
export function parseColor(value: unknown): Oklch | null {
  const rgb = parseHex(value) ?? parseHsl(value);
  return rgb ? rgbToOklch(rgb) : parseOklch(value);
}

/** `oklch(L C H)`, the theme's own notation, with `L` as 0..1 or a percentage; `null` for anything else. */
export function parseOklch(value: unknown): Oklch | null {
  if (typeof value !== "string") return null;
  const match = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i.exec(value.trim());
  if (!match) return null;
  return { l: Number(match[1]) / (match[2] ? 100 : 1), c: Number(match[3]), h: Number(match[4]) };
}

/** The color as `#rrggbb`, brought into sRGB first. */
export function hex(color: Oklch): string {
  return `#${oklchToRgb(color).map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function rgbToOklch([r, g, b]: Rgb): Oklch {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(a, bb);
  return { l: L, c, h: c < 1e-4 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

/** sRGB 0..1, unclamped: a channel outside 0..1 means the color is out of gamut. */
function oklchToRawRgb({ l: L, c, h }: Oklch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const inGamut = (rgb: Rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** The color with its chroma lowered until sRGB can show it, lightness and hue kept. */
export function toGamut(color: Oklch): Oklch {
  let c = color.c;
  while (c > 0.001 && !inGamut(oklchToRawRgb({ ...color, c }))) c *= 0.95;
  return { ...color, c };
}

export function oklchToRgb(color: Oklch): Rgb {
  return oklchToRawRgb(toGamut(color)).map((v) => Math.min(1, Math.max(0, v))) as Rgb;
}

/** WCAG relative luminance. */
export function luminance(color: Oklch): number {
  const [r, g, b] = oklchToRgb(color).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: Oklch, b: Oklch): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Whether text on `color` reads better light than dark. */
export const isDark = (color: Oklch) => contrast(color, white) > contrast(color, black);

const white: Oklch = { l: 1, c: 0, h: 0 };
const black: Oklch = { l: 0, c: 0, h: 0 };

/** `a` moved toward `b` by `t` (0..1) in OKLCH, hue along the shorter way. */
export function mix(a: Oklch, b: Oklch, t: number): Oklch {
  const hueless = a.c < 1e-3 ? b.h : b.c < 1e-3 ? a.h : null;
  const dh = ((b.h - a.h + 540) % 360) - 180;
  return {
    l: a.l + (b.l - a.l) * t,
    c: a.c + (b.c - a.c) * t,
    h: hueless ?? (a.h + dh * t + 360) % 360,
  };
}

/** `color` with its lightness shifted by `dl`, kept in 0..1. */
export const lighten = (color: Oklch, dl: number): Oklch => ({ ...color, l: Math.min(1, Math.max(0, color.l + dl)) });

/**
 * `color`, its lightness moved away from `against` until their contrast reaches `min`; `adjusted` says whether it moved.
 * When it cannot get there on that side, the lightness ends at its bound, as far as it goes.
 */
export function ensureContrast(color: Oklch, against: Oklch, min: number): { color: Oklch; adjusted: boolean } {
  if (contrast(color, against) >= min) return { color, adjusted: false };
  const step = isDark(against) ? 0.01 : -0.01;
  let next = color;
  while (contrast(next, against) < min && next.l > 0 && next.l < 1) next = lighten(next, step);
  return { color: next, adjusted: true };
}

/** The color as CSS writes it, `oklch(L C H)`, with an alpha percentage when given. */
export function css(color: Oklch, alpha?: number): string {
  const { l, c, h } = toGamut(color);
  const round = (v: number, digits: number) => Number(v.toFixed(digits));
  const value = `${round(l, 3)} ${round(c, 3)} ${round(h, 1)}`;
  return alpha === undefined ? `oklch(${value})` : `oklch(${value} / ${Math.round(alpha * 100)}%)`;
}

import { expect, test } from "nsh/test";
import { contrast, css, ensureContrast, isDark, mix, oklchToRgb, parseHex, rgbToOklch } from "./color";

const hex = (value: string) => rgbToOklch(parseHex(value)!);

test("hex colors read in their three forms, and nothing else does", () => {
  expect(parseHex("#fff")).toEqual([1, 1, 1]);
  expect(parseHex("#000000")).toEqual([0, 0, 0]);
  expect(parseHex("#ff000080")).toEqual([1, 0, 0]);
  for (const bad of ["red", "#12345", "", 3, null]) expect(parseHex(bad)).toBe(null);
});

test("a color goes to OKLCH and back", () => {
  const [r, g, b] = oklchToRgb(hex("#4169e1"));
  expect([r * 255, g * 255, b * 255].map(Math.round)).toEqual([65, 105, 225]);
  expect(hex("#ffffff").l).toBeCloseTo(1, 3);
});

test("contrast follows WCAG", () => {
  expect(contrast(hex("#ffffff"), hex("#000000"))).toBeCloseTo(21, 1);
  expect(contrast(hex("#777777"), hex("#ffffff"))).toBeCloseTo(4.48, 1);
  expect(isDark(hex("#1a1a2e"))).toBe(true);
  expect(isDark(hex("#f5f0e8"))).toBe(false);
});

test("a color too close to its ground moves away from it until it reads", () => {
  const ground = hex("#1a1a2e");
  const { color, adjusted } = ensureContrast(hex("#303040"), ground, 4.5);
  expect(adjusted).toBe(true);
  expect(contrast(color, ground)).toBeGreaterThanOrEqual(4.5);
  expect(ensureContrast(hex("#ffffff"), ground, 4.5).adjusted).toBe(false);
});

test("mixing goes the shorter way around the hue, and gray takes the other's hue", () => {
  expect(mix({ l: 0.5, c: 0.1, h: 350 }, { l: 0.5, c: 0.1, h: 10 }, 0.5).h).toBeCloseTo(0, 5);
  expect(mix({ l: 0.5, c: 0, h: 0 }, { l: 0.5, c: 0.1, h: 120 }, 0.5).h).toBe(120);
});

test("colors are written as CSS's oklch()", () => {
  expect(css({ l: 0.5, c: 0.1, h: 120 })).toBe("oklch(0.5 0.1 120)");
  expect(css({ l: 0.5, c: 0, h: 0 }, 0.08)).toBe("oklch(0.5 0 0 / 8%)");
});

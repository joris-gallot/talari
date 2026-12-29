// The main window's ground (DESIGN.md, Foundations, Material): the picture the user picked, kept as a file in the
// app's data, else the Talari skin's background, and the veil of the theme's background over either.
import fs from "fs/promises";
import { Picker, platform, signal, Storage } from "nsh";
import process from "process";
import { type BackgroundKind, declaredUniforms, type SkinBackground } from "../gateway/skin-format";
import { shownTalariSkin } from "./appearance";
import { currentPreferences, setPreference } from "./settings";

// The veil and the chrome's wash while their sliders are dragged, `null` once kept.
const draggedVeil = signal<number | null>(null);
const draggedChrome = signal<number | null>(null);
const unreadable = signal(false);
// The skins whose background the GPU refused in this run.
const refused = signal<ReadonlySet<string>>(new Set());

// Larger than most displays, small enough to decode at once.
const backdropPixels = 2560;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

const pathOf = (file: string) => (process.dataDir ? `${process.dataDir}/${file}` : null);

/** The picture's path, as an `Image` source; `null` without one (tracked where it is read). */
export function backdropSource(): string | null {
  const file = currentPreferences().backdrop;
  return file ? pathOf(file) : null;
}

/** The emblem of the skin's background an empty conversation shows, `null` without one (tracked where it is read). */
export const skinEmblem = () => skinGround()?.emblem ?? null;

/** Whether the picture shows as dots fading into the theme's background (tracked where it is read). */
export const backdropDotted = () => !!backdropSource() && currentPreferences().backdropDots;

/** The Talari skin's background, shown while no picture is; its color alone once the GPU refused it (tracked where it is read). */
export function skinGround(): SkinBackground | null {
  if (currentPreferences().backdrop) return null;
  const shown = shownTalariSkin();
  const ground = shown?.background ?? null;
  if (!ground || !refused().has(shown!.skin.id)) return ground;
  return ground.color ? { ...ground, kind: "color" } : null;
}

// A skin's shader draws its own ground, calm or not: only pictures and videos need text set apart from them.
const pictured: Record<BackgroundKind, boolean> = { color: false, image: true, video: true, shader: false };

/** Whether the window's ground is a picture or a video: the user's, or a skin's (tracked where it is read). */
export const groundPictured = () => !!currentPreferences().backdrop || pictured[skinGround()?.kind ?? "color"];

/** Whether the window's ground has a shader or an effect that declares the uniform `name` (tracked where it is read). */
export function groundReads(name: string): boolean {
  const ground = skinGround();
  return !!ground && [ground.source, ground.effect].some((wgsl) => !!wgsl && declaredUniforms(wgsl).has(name));
}

// scripts/hero.sh captures the window, which never holds the desktop: without the system's material its ground keeps
// its transparency, and the script lays the blurred background under it.
const captured = signal(false);

/** Reads whether the window is drawn for scripts/hero.sh's captures (`talari.capture` in the app's storage). */
export async function restoreCaptureMode() {
  captured.set((await Storage.getItem("talari.capture").catch(() => null)) === "glass");
}

/** Whether the window is drawn for scripts/hero.sh's captures (tracked where it is read). */
export const captureMode = () => captured();

/** Whether the system's blur of the desktop draws under the window's ground (tracked where it is read). */
export const glassMaterial = () => windowGlass() && !captured();

/** Whether Frosted Glass can show on this system: macOS blurs the desktop behind a window. */
export const glassAvailable = platform.os === "macos";

/** Whether the desktop shows through the main window: Frosted Glass is on and no picture or skin's background covers it (tracked where it is read). */
export const windowGlass = () => glassAvailable && currentPreferences().glass && !backdropSource() && !skinGround();

/** Whether the shown skin has a background the GPU refused, its color showing in its place (tracked where it is read). */
export const skinGroundRefused = () => {
  const shown = shownTalariSkin();
  return !!shown && refused().has(shown.skin.id);
};

/** The GPU refused this skin's shader: its color shows for the rest of the run, and Settings says so. */
export const refuseSkinGround = (id: string) => refused.update((ids) => new Set([...ids, id]));

/**
 * Whether a skin's shader, or its picture's effect, shows without the dots and fade it asks for: a browser draws a
 * Shader or a ShaderEffect inside a ShaderEffect black (NSH's web backend).
 */
export const drawnUntreated = (ground: SkinBackground) =>
  platform.os === "web" && (ground.kind === "shader" || !!ground.effect) && !!(ground.halftone || ground.fade);

/**
 * How much of the theme's background covers the ground, 0 to 90 (%), following its slider as it is dragged: the
 * user's, else the skin's own under no picture, else 40 over the glass, 5 over a picture in dots and 60 over another
 * (tracked where it is read).
 */
export const veilPercent = () => {
  const ground = skinGround();
  const skinVeil = ground?.veil;
  const own = skinVeil !== undefined && skinVeil !== null ? Math.round(skinVeil * 100) : windowGlass() ? 40 : backdropDotted() ? 5 : 60;
  // Without its dots, a skin's shader keeps text readable as a picture does.
  if (ground && drawnUntreated(ground)) return draggedVeil() ?? currentPreferences().veil ?? Math.max(own, 60);
  return draggedVeil() ?? currentPreferences().veil ?? own;
};

/**
 * How much of the theme's background washes the sidebar and the window's bar over their blur, 0 to 90 (%), following
 * its slider as it is dragged: the user's, else 20 (tracked where it is read). At 0 they show the ground as the
 * conversation does, blurred.
 */
export const chromePercent = () => draggedChrome() ?? currentPreferences().chrome ?? 20;

/** Moves the chrome's wash while its slider is dragged; `done` keeps it. */
export function setChrome(percent: number, done: boolean) {
  if (!done) return draggedChrome.set(percent);
  draggedChrome.set(null);
  setPreference("chrome", percent);
}

/** Whether the picture failed to show (tracked where it is read). */
export const backdropUnreadable = () => unreadable();

/** The picture could not be read: Settings says so. */
export const backdropFailed = () => unreadable.set(true);

/** Moves the veil while its slider is dragged; `done` keeps it. */
export function setVeil(percent: number, done: boolean) {
  if (!done) return draggedVeil.set(percent);
  draggedVeil.set(null);
  setPreference("veil", percent);
}

/** Asks the system's picker for a picture and keeps it as the background; the refusal to show, `null` when kept or cancelled. */
export async function chooseBackdrop(): Promise<string | null> {
  let picked: Awaited<ReturnType<typeof Picker.pickImages>>;
  try {
    picked = await Picker.pickImages({ maxDimension: backdropPixels, quality: 0.85 });
  } catch {
    return "The image picker did not open.";
  }
  const image = picked[0]?.file;
  if (!image) return null;
  // A new name each time, so the window reads the new picture and not the one it cached.
  const file = `backdrop-${Date.now()}.${extensions[image.type] ?? "jpg"}`;
  const path = pathOf(file);
  if (!path) return "Talari has no folder of its own to keep the picture in.";
  try {
    await fs.writeFile(path, await image.bytes());
  } catch {
    return "Talari could not keep this picture.";
  }
  replaceBackdrop(file);
  return null;
}

/** Takes the picture away: the theme's background shows alone. */
export const removeBackdrop = () => replaceBackdrop(null);

function replaceBackdrop(file: string | null) {
  const previous = currentPreferences().backdrop;
  unreadable.set(false);
  setPreference("backdrop", file);
  const old = previous ? pathOf(previous) : null;
  if (old) void fs.unlink(old).catch(() => {});
}

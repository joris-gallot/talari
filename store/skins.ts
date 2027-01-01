// Talari's own skins (DESIGN.md, Foundations): the ones it ships, the ones the user added (each a folder in the app's
// data, its JSON and the pictures and videos it shows), and the moment they show (the time of day, the season, what the
// open conversation's agent is doing, the appearance), with the values their shaders read.
import type { Agent } from "../gateway/agent";
import fs from "fs/promises";
import { colorScheme, computed, Picker, platform, signal } from "nsh";
import { FileDialog } from "nsh/desktop";
import process from "process";
import { fileURLToPath } from "url";
import {
  agentPicturePattern,
  dayPhase,
  parseSkin,
  readSkin,
  seasonOf,
  seasonPhase,
  type SkinActivity,
  skinShaders,
  type SkinMoment,
  southernRegion,
  type TalariSkin,
} from "../gateway/skin-format";
import { readReplySkin } from "../gateway/skin-blocks";
import { hex, parseColor } from "../gateway/color";
import {
  fetchedAssetPath,
  fetchedSources,
  maxPackageBytes,
  type PackageReading,
  packSkin,
  readSkinPackage,
  shownAssets,
  type SkinAsset,
  skinTooLarge,
  type SpriteKey,
  spriteKeys,
  withFetched,
  withKeyed,
} from "../gateway/skin-package";
import { Picture, Wgsl } from "talari-native";
import { shippedSkins } from "../skins";
import { conversationActivity } from "./activity";
import { chatAgent, currentSessionId, turnRunning } from "./chat";
import { agentApi } from "./connection";
import { storedImage } from "./media";
import { currentPreferences, setPreference } from "./settings";

const shippedFiles = new Map<string, Readonly<Record<string, string>>>();
const shipped: readonly TalariSkin[] = shippedSkins.map(({ skin: value, files }) => {
  const reading = parseSkin(value);
  // A shipped skin that does not read is a bug the tests catch.
  if ("error" in reading) throw new Error(`skins: ${reading.error}`);
  shippedFiles.set(reading.skin.id, files);
  return reading.skin;
});

/**
 * A skin the user added, the folder that keeps it, its JSON as kept there, and as it came (its pictures elsewhere); on
 * the web, which has no folder, its files as data URLs by path instead.
 */
interface Added {
  skin: TalariSkin;
  folder: string | null;
  files?: Readonly<Record<string, string>>;
  json: string;
  source: string;
}

const added = signal<readonly Added[]>([]);

/** The skins to pick from, in the order Settings shows them: the shipped ones, then the user's (tracked where it is read). */
export const skinList = (): readonly TalariSkin[] => [...shipped, ...added().map((entry) => entry.skin)];

/** A skin by id, `null` when there is none (tracked where it is read). */
export const findSkin = (id: string): TalariSkin | null => skinList().find((skin) => skin.id === id) ?? null;

/** Whether the user added this skin, so it can be removed (tracked where it is read). */
export const isAddedSkin = (id: string) => added().some((entry) => entry.skin.id === id);

/** The JSON the skin the user added with this id came as, `null` without one (tracked where it is read). */
export const keptSkinSource = (id: string) => added().find((entry) => entry.skin.id === id)?.source ?? null;

/**
 * Where a skin's picture or video is: an https URL as it is, an `assets/` file bundled with a shipped skin or in the
 * folder of a skin added, a picture on the open conversation's agent's machine once read; else `null` (tracked where
 * it is read).
 */
export function skinFile(id: string, src: string | null): string | null {
  if (!src) return null;
  if (src.startsWith("https://")) return src;
  if (agentPicturePattern.test(src)) {
    const image = storedImage(chatAgent(), src);
    return image.state === "ready" ? image.url : null;
  }
  const bundled = shippedFiles.get(id)?.[src];
  if (bundled) return bundled;
  const entry = added().find((kept) => kept.skin.id === id);
  if (entry?.files) return entry.files[src] ?? null;
  return entry?.folder && src.startsWith("assets/") ? `${entry.folder}/${src}` : null;
}

const skinsFolder = () => (process.dataDir ? `${process.dataDir}/skins` : null);

/** Reads back the skins the user added, from the app's data. Call it once, at launch. */
export async function restoreSkins() {
  const root = skinsFolder();
  if (!root) return;
  // Newest first: a folder `<id>-<time>` replaced by a newer one of the same id was left by a replacement cut short.
  const names = (await fs.readdir(root).catch(() => [])).sort(byAge);
  const kept: Added[] = [];
  for (const name of names) {
    const folder = `${root}/${name}`;
    const json = await fs.readFile(`${folder}/skin.json`, "utf8").catch(() => null);
    const reading = json === null ? null : readSkin(json);
    const skin = reading && "skin" in reading ? reading.skin : null;
    if (json && skin && !shipped.some((s) => s.id === skin.id) && !kept.some((entry) => entry.skin.id === skin.id)) {
      const source = (await fs.readFile(`${folder}/${sourceFile}`, "utf8").catch(() => null)) ?? json;
      kept.push({ skin, folder, json, source });
    }
    else void removeFolder(folder);
  }
  added.set(kept.reverse());
}

const stampOf = (name: string) => Number(/-(\d+)$/.exec(name)?.[1] ?? 0);
const byAge = (a: string, b: string) => stampOf(b) - stampOf(a);

/** Asks the system's file picker for a skin, adds it and picks it; the refusal to show, `null` when added or cancelled. */
export async function addSkinFromFile(): Promise<string | null> {
  let picked: Awaited<ReturnType<typeof Picker.pickFiles>>;
  try {
    picked = await Picker.pickFiles({ filters: [{ name: "Talari Skins", extensions: ["talari-skin", "json"] }], maxSize: maxPackageBytes });
  } catch {
    return "The file picker did not open.";
  }
  const file = picked[0];
  if (!file) return null;
  if (file.status === "tooLarge" || !file.file) return skinTooLarge;
  return keep(readSkinPackage(new Uint8Array(await file.file.bytes())));
}

/** Adds the skin dropped (a file, or the link to one) and picks it; the refusal to show, `null` when added. */
export async function addSkinFromDrop(drop: { uris: readonly string[]; files: readonly { file: File | null; size: number }[]; links: readonly string[] }) {
  const given = drop.files[0];
  if (given) return given.file && given.size <= maxPackageBytes ? keep(readSkinPackage(new Uint8Array(await given.file.bytes()))) : skinTooLarge;
  const uri = drop.uris[0];
  if (uri) {
    let path: string;
    try {
      path = fileURLToPath(uri);
    } catch {
      return "This is not a file Talari can read.";
    }
    const bytes = await fs.readFile(path).catch(() => null);
    return bytes ? keep(readSkinPackage(new Uint8Array(bytes))) : "Talari could not read this file.";
  }
  return drop.links[0] ? addSkinFromLink(drop.links[0]) : null;
}

/** Downloads the skin at an https link, adds it and picks it; the refusal to show, `null` when added. */
export async function addSkinFromLink(link: string): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return "This is not a link.";
  }
  if (url.protocol !== "https:") return "The link must start with https://.";
  let bytes: Uint8Array;
  try {
    const response = await fetch(url.href, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return `The link answered ${response.status}.`;
    if (Number(response.headers.get("content-length") ?? 0) > maxPackageBytes) return skinTooLarge;
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    return "Talari could not download this skin.";
  }
  return keep(readSkinPackage(bytes));
}

/**
 * Adds the skin of a reply's block of `agent`'s conversation, its pictures and videos fetched to keep with it, and
 * picks it with `pick`; the refusal to show, `null` when added.
 */
export async function addReplySkin(code: string, pick: boolean, agent: Agent): Promise<string | null> {
  const reading = readReplySkin(code);
  if ("error" in reading) return reading.error;
  // Kept as it is already: picking it is all that is left.
  if (keptSkinSource(reading.skin.id) === reading.json) {
    if (pick) setPreference("theme", `skin:${reading.skin.id}`);
    setPreference("skinFromReply", true);
    return null;
  }
  const fetched = await fetchAll(reading.skin, agent);
  if (typeof fetched === "string") return fetched;
  const refused = await keep(fetched.size ? withFetched(reading.json, fetched) : reading, pick, reading.json);
  if (!refused) setPreference("skinFromReply", true);
  return refused;
}

/**
 * The files a reply's skin shows from elsewhere, by src: the pictures on the agent's machine, read through the gateway,
 * and its https links, downloaded; a link that does not download stays a link. The refusal to show, when one is not read.
 */
async function fetchAll(skin: TalariSkin, agent: Agent): Promise<Map<string, SkinAsset> | string> {
  const fetched = new Map<string, SkinAsset>();
  let total = 0;
  for (const [index, src] of fetchedSources(skin).entries()) {
    const agents = agentPicturePattern.test(src);
    const file = agents ? await agentPicture(src, agent) : await download(src);
    const path = file && fetchedAssetPath(index, file.type, src);
    if (file && path && total + file.bytes.length <= maxPackageBytes) {
      total += file.bytes.length;
      fetched.set(src, { path, bytes: file.bytes });
    } else if (agents) {
      const name = src.slice(src.lastIndexOf("/") + 1);
      return file ? `${name} is too large to keep: a skin's pictures and videos stay under 20 MB.` : `Talari could not read ${name} on the agent's machine.`;
    }
  }
  return fetched;
}

async function agentPicture(path: string, agent: Agent): Promise<{ type: string; bytes: Uint8Array } | null> {
  const api = agentApi(agent);
  if (!api) return null;
  try {
    const data = await api.media(path);
    const type = data.slice(5, data.indexOf(";"));
    return { type, bytes: new Uint8Array(Buffer.from(data.slice(data.indexOf(",") + 1), "base64")) };
  } catch {
    return null;
  }
}

async function download(link: string): Promise<{ type: string | null; bytes: Uint8Array } | null> {
  try {
    const response = await fetch(link, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > maxPackageBytes) return null;
    return { type: response.headers.get("content-type"), bytes: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    return null;
  }
}

// Kept beside skin.json when a skin came with its pictures elsewhere, so the reply's block still reads as kept.
const sourceFile = "source.json";

/**
 * Keeps a skin read in a folder of its own, replacing the one of the same id the user added, and picks it with `pick`;
 * `source` is the JSON it came as, when its pictures were fetched.
 */
async function keep(read: PackageReading, pick = true, source?: string): Promise<string | null> {
  const reading = "error" in read ? read : await keySprites(read);
  if ("error" in reading) return reading.error;
  const { skin, json, assets } = reading;
  const refused = await refusedShader(skin);
  if (refused) return refused;
  if (shipped.some((s) => s.id === skin.id)) return `Talari ships a skin with the id ${skin.id}: give this one another.`;
  const root = skinsFolder();
  if (!root && platform.os === "web") return keepInMemory({ skin, json, assets }, pick, source);
  if (!root) return "Talari has no folder of its own to keep the skin in.";
  // A new folder each time, so the windows read the new pictures and not the ones they cached.
  const folder = `${root}/${skin.id}-${Date.now()}`;
  try {
    await fs.mkdir(`${folder}/assets`, { recursive: true });
    for (const asset of assets) await fs.writeFile(`${folder}/${asset.path}`, asset.bytes);
    if (source !== undefined && source !== json) await fs.writeFile(`${folder}/${sourceFile}`, source);
    await fs.writeFile(`${folder}/skin.json`, json);
  } catch {
    void removeFolder(folder);
    return "Talari could not keep this skin.";
  }
  const previous = added().find((entry) => entry.skin.id === skin.id);
  added.update((list) => [...list.filter((entry) => entry !== previous), { skin, folder, json, source: source ?? json }]);
  if (pick) setPreference("theme", `skin:${skin.id}`);
  if (previous?.folder) void removeFolder(previous.folder);
  return null;
}

const mediaTypes: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime" };

/** Keeps a skin until the page closes, as the web has no folder to keep it in. */
function keepInMemory({ skin, json, assets }: { skin: TalariSkin; json: string; assets: readonly SkinAsset[] }, pick: boolean, source?: string): null {
  const files: Record<string, string> = {};
  for (const asset of assets) {
    const type = mediaTypes[asset.path.slice(asset.path.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
    files[asset.path] = `data:${type};base64,${Buffer.from(asset.bytes).toString("base64")}`;
  }
  added.update((list) => [...list.filter((entry) => entry.skin.id !== skin.id), { skin, folder: null, files, json, source: source ?? json }]);
  if (pick) setPreference("theme", `skin:${skin.id}`);
  return null;
}

/**
 * The skin with its sprites' pictures keyed once, so the window draws them as they are; one that does not key keeps
 * its key, and the window keys it as it draws.
 */
async function keySprites(reading: Exclude<PackageReading, { error: string }>): Promise<PackageReading> {
  const keyed = new Map<SpriteKey, Uint8Array>();
  for (const sprite of spriteKeys(reading.skin)) {
    const picture = reading.assets.find((asset) => asset.path === sprite.src);
    const color = parseColor(sprite.key);
    const bytes = picture && color ? await Promise.resolve().then(() => Picture.key(picture.bytes, hex(color))).catch(() => null) : null;
    if (bytes) keyed.set(sprite, bytes);
  }
  return keyed.size ? withKeyed(reading, keyed) : reading;
}

// What nsh-core's compiler said of each shader source: a card in a List cell asks again as it comes back.
const checks = signal<ReadonlyMap<string, string | null>>(new Map());
const checking = new Map<string, Promise<string | null>>();

function checkShader(source: string): Promise<string | null> {
  let answer = checking.get(source);
  if (!answer) {
    // A check that cannot run refuses nothing: the views still draw what they can.
    answer = Promise.resolve()
      .then(() => Wgsl.check(source))
      .catch(() => null);
    checking.set(source, answer);
    void answer.then((why) => checks.update((known) => new Map(known).set(source, why)));
  }
  return answer;
}

// `19:24: message`, as nsh-core says it, placed in words for Hermes to find in its WGSL.
function shaderRefusalText(where: string, why: string): string {
  const at = /^(\d+):(\d+): ([\s\S]*)$/.exec(why.trim());
  const said = at ? `, at line ${at[1]}, column ${at[2]} of its WGSL: ${at[3]}` : `: ${why.trim()}`;
  return `${where[0].toUpperCase()}${where.slice(1)} does not compile${said.replace(/[^.]$/, "$&.")}`;
}

/**
 * Why one of `skin`'s shaders does not compile, naming which (its background's, a variant's) and where in it; `null`
 * when they all do, `undefined` while they are being checked (tracked where it is read).
 */
export function shaderRefusal(skin: TalariSkin): string | null | undefined {
  let pending = false;
  for (const { where, source } of skinShaders(skin)) {
    const known = checks().get(source);
    if (known === undefined) {
      pending = true;
      void checkShader(source);
    } else if (known) return shaderRefusalText(where, known);
  }
  return pending ? undefined : null;
}

async function refusedShader(skin: TalariSkin): Promise<string | null> {
  for (const { where, source } of skinShaders(skin)) {
    const why = await checkShader(source);
    if (why) return shaderRefusalText(where, why);
  }
  return null;
}

/**
 * Asks where to save a skin the user added, then writes it there as a `.talari-skin` file to share, with the pictures
 * and videos it shows; the refusal to show, `null` when saved or cancelled.
 */
export async function exportSkin(id: string): Promise<string | null> {
  const entry = added().find((kept) => kept.skin.id === id);
  if (!entry?.folder) return null;
  const assets: SkinAsset[] = [];
  for (const path of shownAssets(entry.skin)) {
    const bytes = await fs.readFile(`${entry.folder}/${path}`).catch(() => null);
    if (!bytes) return `Talari could not read ${path} of this skin.`;
    assets.push({ path, bytes: new Uint8Array(bytes) });
  }
  let target: string | null;
  try {
    target = await FileDialog.saveFile({ fileName: `${id}.talari-skin`, filters: [{ name: "Talari Skin", extensions: ["talari-skin"] }], buttonLabel: "Export" });
  } catch {
    return "The save dialog did not open.";
  }
  if (!target) return null;
  try {
    await fs.writeFile(target, packSkin(entry.json, assets));
  } catch {
    return "The skin could not be saved there.";
  }
  return null;
}

/** Removes a skin the user added, its folder with it; picked, Talari's colors come back. */
export function removeSkin(id: string) {
  const entry = added().find((kept) => kept.skin.id === id);
  if (!entry) return;
  if (currentPreferences().theme === `skin:${id}`) setPreference("theme", "talari");
  added.update((list) => list.filter((kept) => kept !== entry));
  if (entry.folder) void removeFolder(entry.folder);
}

// fs removes only empty folders: a skin's assets, then its other files, then the folders.
async function removeFolder(folder: string): Promise<void> {
  for (const at of [`${folder}/assets`, folder]) {
    for (const name of await fs.readdir(at).catch(() => [])) await fs.unlink(`${at}/${name}`).catch(() => {});
    await fs.rmdir(at).catch(() => {});
  }
}

const now = signal(new Date());
let ticking = false;

/** Moves the skins' clock each minute. Call it once, from a component. */
export function watchSkinClock() {
  if (ticking) return;
  ticking = true;
  setInterval(() => now.set(new Date()), 60_000);
}

const region = (() => {
  try {
    return new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region ?? null;
  } catch {
    return null;
  }
})();

/** Where the year is, 0 to 4 from spring, with the seasons of the system's region (tracked where it is read). */
const yearPhase = computed(() => seasonPhase(now(), southernRegion(region)));

/** Where the day is, 0 to 1 from midnight (tracked where it is read). */
const dayFraction = computed(() => (now().getHours() * 60 + now().getMinutes()) / 1440);

const activities: Record<SkinActivity, number> = { idle: 0, working: 1, waiting: 2, failed: 3 };

/** What the open conversation's agent is doing, as skins read it (tracked where it is read). */
const activity = computed((): SkinActivity => {
  const id = currentSessionId();
  const state = id ? conversationActivity(id) : null;
  if (state === "waiting") return "waiting";
  if (turnRunning() || state === "running") return "working";
  return state === "failed" ? "failed" : "idle";
});

/** Whether the open conversation's agent is working (tracked where it is read). */
export const agentWorking = () => activity() === "working";

const sameMoment = (a: SkinMoment, b: SkinMoment) => a.day === b.day && a.season === b.season && a.activity === b.activity && a.appearance === b.appearance;

/** The moment skins show, which their variants follow: a new minute changes nothing until a phase does (tracked). */
export const skinMoment = computed(
  (): SkinMoment => ({ day: dayPhase(dayFraction() * 24), season: seasonOf(yearPhase()), activity: activity(), appearance: colorScheme() }),
  { equals: sameMoment },
);

/** The values a skin's shader reads, but `accent`, which the caller knows (tracked where they are read). */
export const shaderClock = () => ({
  day: dayFraction(),
  season: yearPhase(),
  activity: activities[activity()],
  dark: colorScheme() === "dark" ? 1 : 0,
});

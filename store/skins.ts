// Talari's own skins (DESIGN.md, Foundations): the ones it ships, and the moment they show (the time of day, the
// season, what the open conversation's agent is doing, the appearance), with the values their shaders read.
import { colorScheme, computed, signal } from "nsh";
import { parseSkin, type SkinActivity, type SkinMoment, type TalariSkin, dayPhase, seasonOf, seasonPhase, southernRegion } from "../gateway/skin-format";
import { shippedSkins } from "../skins";
import { conversationActivity } from "./activity";
import { currentSessionId, turnRunning } from "./chat";

const shipped: readonly TalariSkin[] = shippedSkins.map((value) => {
  const reading = parseSkin(value);
  // A shipped skin that does not read is a bug the tests catch.
  if ("error" in reading) throw new Error(`skins: ${reading.error}`);
  return reading.skin;
});

/** The skins to pick from, in the order Settings shows them. */
export const skinList = (): readonly TalariSkin[] => shipped;

/** A skin by id, `null` when there is none. */
export const findSkin = (id: string): TalariSkin | null => shipped.find((skin) => skin.id === id) ?? null;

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

/** The moment skins show, which their variants follow; one string, so a new minute changes nothing until a phase does. */
const momentKey = computed(() => [dayPhase(dayFraction() * 24), seasonOf(yearPhase()), activity(), colorScheme()].join(" "));

/** The moment skins show (tracked where it is read). */
export const skinMoment = computed((): SkinMoment => {
  const [day, season, doing, appearance] = momentKey().split(" ");
  return { day, season, activity: doing, appearance } as SkinMoment;
});

/** The values a skin's shader reads, but `accent`, which the caller knows (tracked where they are read). */
export const shaderClock = () => ({
  day: dayFraction(),
  season: yearPhase(),
  activity: activities[activity()],
  dark: colorScheme() === "dark" ? 1 : 0,
});

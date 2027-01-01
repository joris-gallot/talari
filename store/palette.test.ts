import { expect, test } from "nsh/test";
import { type PaletteEntry, type PaletteKind, paletteEntries, paletteRank } from "./palette";

const entry = (kind: PaletteKind, label: string, detail: string | null = null): PaletteEntry => ({
  id: `${kind}:${label}`,
  kind,
  key: label,
  label,
  detail,
  agent: null,
  shortcut: null,
  checked: false,
  run: () => {},
});

test("an entry matches when it holds every word typed, its name's start first, then a word's start", () => {
  expect(paletteRank("Appearance", "Settings", ["app"])).toBe(0);
  expect(paletteRank("Show Sidebar", null, ["side"])).toBe(1);
  expect(paletteRank("Hermes Skin (Dunes)", "Theme", ["dunes"])).toBe(1);
  expect(paletteRank("Shortcuts", "Settings", ["cut"])).toBe(2);
  expect(paletteRank("Memory", "Scout", ["memory", "scout"])).toBe(0);
  expect(paletteRank("Memory", "Scout", ["memory", "atlas"])).toBe(null);
});

test("with no query the palette offers recent conversations and commands; with one, each section's matches in its order", () => {
  const all = [
    entry("recent", "Backup timer"),
    entry("conversation", "Backup timer"),
    entry("command", "New Conversation"),
    entry("command", "Show Sidebar"),
    entry("theme", "Rivage", "Theme"),
    entry("settings", "Shortcuts", "Settings"),
    entry("settings", "Notifications", "Settings"),
  ];
  expect(paletteEntries("  ", all).map((each) => each.id)).toEqual(["recent:Backup timer", "command:New Conversation", "command:Show Sidebar"]);
  // Conversations come as the search found them; the others by how well they match.
  expect(paletteEntries("s", all).map((each) => each.id)).toEqual([
    "conversation:Backup timer",
    "command:Show Sidebar",
    "command:New Conversation",
    "settings:Shortcuts",
    "settings:Notifications",
  ]);
  expect(paletteEntries("rivage", all).map((each) => each.id)).toEqual(["conversation:Backup timer", "theme:Rivage"]);
});

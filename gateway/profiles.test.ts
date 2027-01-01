import { expect, test } from "nsh/test";
import { coloredMeta, defaultProfileOf, nearestTone, newAgentId, newConversationProfile, pickedColor, profileInitial, profileLabel, profileRows, profileTitle, soulCharLimit, titledMeta } from "./profiles";

const rows = [
  { name: "default", is_default: true, display_name: "hermes-vps" },
  { name: "work", display_name: "" },
];

test("a roster keeps the named profiles in the gateway's order", () => {
  expect(profileRows({ profiles: [rows[0], { name: "" }, { display_name: "x" }, rows[1]] }).map((r) => r.name)).toEqual(["default", "work"]);
  expect(profileRows(null)).toEqual([]);
  expect(profileRows({ profiles: "nope" })).toEqual([]);
});

test("the default profile is the one the socket serves, else the one the gateway marks, else its first", () => {
  // Launched on `work`, the gateway still marks `default`, which it only names.
  expect(defaultProfileOf(rows, "work")).toBe("work");
  expect(defaultProfileOf(rows, null)).toBe("default");
  expect(defaultProfileOf([rows[1]], "default")).toBe("default");
  expect(defaultProfileOf([rows[1]], null)).toBe("work");
  expect(defaultProfileOf([], null)).toBe(null);
});

test("a new conversation starts on the filter's profile, else the last one opened, else the default", () => {
  const names = rows.map((row) => row.name);
  expect(newConversationProfile(names, "work", "default", "default")).toBe("work");
  expect(newConversationProfile(names, null, "work", "default")).toBe("work");
  expect(newConversationProfile(names, null, null, "default")).toBe("default");
  expect(newConversationProfile(names, "gone", "gone", "default")).toBe("default");
});

test("a profile reads by its title, else its display name, else its id, its initial from that", () => {
  expect(profileLabel(rows[0])).toBe("hermes-vps");
  expect(profileLabel(rows[1])).toBe("work");
  expect(profileLabel({ name: "default", display_name: "", ui_meta: { "hermes-bots": { title: " Atlas " } } })).toBe("Atlas");
  expect(profileLabel({ name: "work", display_name: "Work", ui_meta: { "hermes-bots": { title: "" } } })).toBe("Work");
  expect(profileLabel({ name: "work", ui_meta: { "hermes-bots": { title: 3 } } })).toBe("work");
  expect(profileTitle({ name: "default", ui_meta: { "hermes-bots": { title: " Atlas " } } })).toBe("Atlas");
  expect(profileTitle({ name: "work", display_name: "Work" })).toBe("");
  expect(profileInitial(rows[1])).toBe("W");
  expect(profileInitial({ name: "étude" })).toBe("É");
});

test("a rename changes the title only, and an empty one takes it out", () => {
  const row = { name: "default", ui_meta: { "hermes-bots": { title: "Atlas", shape: "circle", color: "teal" } } };
  expect(titledMeta(row, " Iris ")).toEqual({ title: "Iris", shape: "circle", color: "teal" });
  expect(titledMeta(row, "  ")).toEqual({ shape: "circle", color: "teal" });
  expect(titledMeta({ name: "work" }, "Work")).toEqual({ title: "Work" });
});

test("a color is written beside the rest of the look, marked as picked, and null gives the Hermes app's back", () => {
  const row = { name: "work", ui_meta: { "hermes-bots": { title: "Atlas", shape: "circle" } } };
  expect(coloredMeta(row, "#5a7fc0")).toEqual({ title: "Atlas", shape: "circle", color: "#5a7fc0", custom: true });
  expect(coloredMeta({ name: "work" }, null)).toEqual({ color: null, custom: true });
});

test("a picked color shows as the theme's color of the nearest hue; a gray or an unreadable one as none", () => {
  const look = (color: unknown) => ({ name: "work", ui_meta: { "hermes-bots": { color } } });
  const tones = [255, 175, 300, 45, 135, 345].map((h) => ({ l: 0.6, c: 0.1, h }));
  expect(nearestTone(pickedColor(look("hsl(240 68% 58%)"))!, tones)).toBe(1);
  expect(nearestTone(pickedColor(look("#8b5cf6"))!, tones)).toBe(3);
  expect(nearestTone(pickedColor(look("hsl(330 68% 58%)"))!, tones)).toBe(6);
  expect(nearestTone(pickedColor(look("hsl(30 68% 58%)"))!, tones)).toBe(4);
  expect(pickedColor(look("#777777"))).toBe(null);
  expect(pickedColor(look("teal"))).toBe(null);
  expect(pickedColor(look(null))).toBe(null);
  expect(pickedColor({ name: "work" })).toBe(null);
});

test("Hermes reads a SOUL.md up to 6% of the model's window, from 20,000 to 500,000 characters", () => {
  expect(soulCharLimit(200_000)).toBe(48_000);
  expect(soulCharLimit(1_000_000)).toBe(240_000);
  expect(soulCharLimit(32_000)).toBe(20_000);
  expect(soulCharLimit(10_000_000)).toBe(500_000);
  expect(soulCharLimit(null)).toBe(null);
  expect(soulCharLimit(0)).toBe(null);
});

test("a new agent's id is made from its name as Hermes takes ids, and says why it cannot be one", () => {
  const taken = ["default", "work"];
  expect(newAgentId("Work Assistant", taken)).toEqual({ id: "work-assistant", problem: null });
  expect(newAgentId("  Équipe été!  ", taken)).toEqual({ id: "equipe-ete", problem: null });
  expect(newAgentId("_my_bot_", taken)).toEqual({ id: "my_bot", problem: null });
  expect(newAgentId("Work", taken)).toEqual({ id: "work", problem: "taken" });
  expect(newAgentId("Root", taken)).toEqual({ id: "root", problem: "reserved" });
  expect(newAgentId("Default", taken)).toEqual({ id: "default", problem: "reserved" });
  expect(newAgentId("🤖 !!", taken)).toEqual({ id: "", problem: "empty" });
  expect(newAgentId("", taken)).toEqual({ id: "", problem: "empty" });
  const long = newAgentId(`${"a".repeat(63)} b`, taken);
  expect(long).toEqual({ id: "a".repeat(63), problem: null });
});

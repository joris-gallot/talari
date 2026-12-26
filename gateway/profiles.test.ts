import { expect, test } from "nsh/test";
import { defaultProfileOf, newConversationProfile, profileInitial, profileLabel, profileRows } from "./profiles";

const rows = [
  { name: "default", is_default: true, display_name: "hermes-vps" },
  { name: "work", display_name: "" },
];

test("a roster keeps the named profiles in the gateway's order", () => {
  expect(profileRows({ profiles: [rows[0], { name: "" }, { display_name: "x" }, rows[1]] }).map((r) => r.name)).toEqual(["default", "work"]);
  expect(profileRows(null)).toEqual([]);
  expect(profileRows({ profiles: "nope" })).toEqual([]);
});

test("the default profile is the one the gateway marks, else the socket's, else its first", () => {
  expect(defaultProfileOf(rows, "work")).toBe("default");
  expect(defaultProfileOf([rows[1]], "default")).toBe("default");
  expect(defaultProfileOf([rows[1]], null)).toBe("work");
  expect(defaultProfileOf([], null)).toBe(null);
});

test("a new conversation starts on the filter's profile, else the last one opened, else the default", () => {
  expect(newConversationProfile(rows, "work", "default", "default")).toBe("work");
  expect(newConversationProfile(rows, null, "work", "default")).toBe("work");
  expect(newConversationProfile(rows, null, null, "default")).toBe("default");
  expect(newConversationProfile(rows, "gone", "gone", "default")).toBe("default");
});

test("a profile reads by its display name, its initial from it", () => {
  expect(profileLabel(rows[0])).toBe("hermes-vps");
  expect(profileLabel(rows[1])).toBe("work");
  expect(profileInitial(rows[1])).toBe("W");
  expect(profileInitial({ name: "étude" })).toBe("É");
});

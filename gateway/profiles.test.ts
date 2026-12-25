import { expect, test } from "nsh/test";
import { currentProfileName, profileInitial, profileLabel, profileRows } from "./profiles";

const rows = [
  { name: "default", is_default: true, display_name: "hermes-vps" },
  { name: "work", display_name: "" },
];

test("a roster keeps the named profiles in the gateway's order", () => {
  expect(profileRows({ profiles: [rows[0], { name: "" }, { display_name: "x" }, rows[1]] }).map((r) => r.name)).toEqual(["default", "work"]);
  expect(profileRows(null)).toEqual([]);
  expect(profileRows({ profiles: "nope" })).toEqual([]);
});

test("the window is on the profile it asked for, else the socket's, else the default", () => {
  expect(currentProfileName(rows, "work", "default")).toBe("work");
  expect(currentProfileName(rows, null, "work")).toBe("work");
  expect(currentProfileName(rows, null, null)).toBe("default");
  expect(currentProfileName([], null, null)).toBe(null);
});

test("a profile reads by its display name, its initial from it", () => {
  expect(profileLabel(rows[0])).toBe("hermes-vps");
  expect(profileLabel(rows[1])).toBe("work");
  expect(profileInitial(rows[1])).toBe("W");
  expect(profileInitial({ name: "étude" })).toBe("É");
});

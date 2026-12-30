import { expect, test } from "nsh/test";
import { hubUpdatesOf } from "./hub";
import { checkedLine, promptChoicesOf, skillsLine, uncheckedLine, updatedLine } from "./updates";

test("the skills to update name three at most", () => {
  expect(skillsLine(["talari-skins"])).toBe("talari-skins");
  expect(skillsLine(["a", "b", "c"])).toBe("a, b, c");
  expect(skillsLine(["a", "b", "c", "d"])).toBe("a, b and 2 more");
});

test("an update says the skills Hermes kept as they were edited", () => {
  expect(updatedLine([])).toBe("Updated");
  expect(updatedLine(["arxiv"])).toBe("Updated. Hermes kept arxiv: it was edited on the gateway.");
  expect(updatedLine(["a", "b", "c"])).toBe("Updated. Hermes kept a, b and c: they were edited on the gateway.");
});

test("the footer says when the last check ended and what it missed", () => {
  const now = 10 * 60 * 60 * 1000;
  expect(checkedLine(null, now)).toBe("Not checked yet");
  expect(checkedLine(now - 20_000, now)).toBe("Checked just now");
  expect(checkedLine(now - 5 * 60_000, now)).toBe("Checked 5 min ago");
  expect(checkedLine(now - 60 * 60_000, now)).toBe("Checked 1 hour ago");
  expect(checkedLine(now - 3 * 60 * 60_000, now)).toBe("Checked 3 hours ago");
  expect(uncheckedLine([])).toBe(null);
  expect(uncheckedLine(["Scout"])).toBe("Could not check Scout.");
  expect(uncheckedLine(["Talari", "Scout"])).toBe("Could not check Talari and Scout.");
});

test("NSH's update window's choices read as none when its file is missing or broken", () => {
  expect(promptChoicesOf('{"skipped":"0.19.0","automatic":true}')).toEqual({ skipped: "0.19.0", automatic: true });
  expect(promptChoicesOf('{"automatic":false}')).toEqual({ skipped: null, automatic: false });
  expect(promptChoicesOf(null)).toEqual({ skipped: null, automatic: false });
  expect(promptChoicesOf("{not json")).toEqual({ skipped: null, automatic: false });
});

test("the hub's updates list each skill once, by name", () => {
  expect(hubUpdatesOf({ updates: [{ name: "weather", identifier: "official/productivity/weather" }, { name: "weather" }, { name: " " }, {}] })).toEqual(["weather"]);
  expect(hubUpdatesOf({})).toEqual([]);
  expect(hubUpdatesOf(null)).toEqual([]);
});

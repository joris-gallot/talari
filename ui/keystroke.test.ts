import { expect, test } from "nsh/test";
import { canonicalKeystroke, commandKeystroke, keyName, keystrokeOf } from "./keystroke";

const none = { control: false, alt: false, shift: false, platform: false, function: false };
const press = (code: string, key: string, held: Partial<typeof none> = {}) => keystrokeOf({ code, key, modifiers: { ...none, ...held } as never });

test("a key press is the keystroke its place on the keyboard makes, whatever the layout types", () => {
  expect(press("KeyE", "e", { shift: true, platform: true })).toBe("shift+mod+e");
  // AZERTY: the key at Q's place types "a", Option changes what it types.
  expect(press("KeyQ", "a", { platform: true })).toBe("mod+q");
  expect(press("KeyE", "´", { alt: true, platform: true })).toBe("alt+mod+e");
  expect(press("Digit1", "&", { control: true, platform: true })).toBe("ctrl+mod+1");
  expect(press("Equal", "=", { platform: true })).toBe("mod+plus");
  expect(press("Comma", ",", { platform: true })).toBe("mod+,");
  expect(press("ArrowUp", "ArrowUp", { alt: true })).toBe("alt+up");
  expect(press("F5", "F5")).toBe("f5");
  expect(press("ShiftLeft", "Shift", { shift: true })).toBe(null);
  expect(press("MetaLeft", "Meta", { platform: true })).toBe(null);
});

test("a source without codes is read from the key it names", () => {
  expect(keyName("", "K")).toBe("k");
  expect(keyName("", "Enter")).toBe("enter");
  expect(keyName("", " ")).toBe("space");
  expect(keyName("", "/")).toBe("/");
  expect(keyName("", "Shift")).toBe(null);
});

test("keystrokes compare in one order, and a command's holds ⌘ or ⌃ or is a function key", () => {
  expect(canonicalKeystroke("mod+shift+E")).toBe("shift+mod+e");
  expect(canonicalKeystroke("cmd+ctrl+0")).toBe("ctrl+mod+0");
  expect(canonicalKeystroke("option+command+h")).toBe("alt+mod+h");
  expect(canonicalKeystroke("mod+plus")).toBe("mod+plus");
  expect(commandKeystroke("mod+k")).toBe(true);
  expect(commandKeystroke("ctrl+alt+space")).toBe(true);
  expect(commandKeystroke("f12")).toBe(true);
  expect(commandKeystroke("alt+e")).toBe(false);
  expect(commandKeystroke("shift+k")).toBe(false);
});

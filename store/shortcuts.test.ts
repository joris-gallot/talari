import { expect, test } from "nsh/test";
import { Storage } from "nsh";
import { resetShortcut, resetShortcuts, restoreShortcuts, setShortcut, shortcutChanged, shortcutOf, shortcutRefusal } from "./shortcuts";

test("a shortcut set takes the command's place, is kept, and its default comes back on Reset", async () => {
  expect(shortcutOf("newConversation")).toBe("mod+n");
  expect(setShortcut("newConversation", "mod+shift+N")).toBe(true);
  expect(shortcutOf("newConversation")).toBe("shift+mod+n");
  expect(shortcutChanged("newConversation")).toBe(true);
  expect(JSON.parse((await Storage.getItem("talari.shortcuts"))!)).toEqual({ newConversation: "shift+mod+n" });

  // Its default again is no change.
  expect(setShortcut("newConversation", "mod+n")).toBe(true);
  expect(shortcutChanged("newConversation")).toBe(false);

  expect(setShortcut("undoLastMessage", "alt+mod+z")).toBe(true);
  expect(setShortcut("dictate", null)).toBe(true);
  expect(shortcutOf("dictate")).toBe(null);
  resetShortcut("dictate");
  expect(shortcutOf("dictate")).toBe("shift+mod+d");
  resetShortcuts();
  expect(shortcutOf("undoLastMessage")).toBe(null);
});

test("a shortcut that types, that macOS keeps or that another command has is refused, and says why", () => {
  expect(setShortcut("dictate", "alt+d")).toBe(false);
  expect(shortcutRefusal()).toEqual({ command: "dictate", message: "Hold ⌘ or ⌃ with the key, or use a function key, so it types nothing in a field." });
  expect(setShortcut("dictate", "mod+c")).toBe(false);
  expect(shortcutRefusal()?.message).toBe("⌘C is taken by Copy.");
  expect(setShortcut("dictate", "ctrl+mod+3")).toBe(false);
  expect(shortcutRefusal()?.message).toBe("⌃⌘3 is taken by the Agent menu.");
  expect(setShortcut("dictate", "mod+k")).toBe(false);
  expect(shortcutRefusal()?.message).toBe("⌘K is taken by Search Conversations.");
  expect(setShortcut("dictate", "alt+space".replace("alt", "ctrl+alt"))).toBe(true);
  expect(shortcutRefusal()).toBe(null);
  expect(shortcutOf("dictate")).toBe("ctrl+alt+space");
  resetShortcuts();
});

test("kept shortcuts are read back; one no longer allowed is dropped", async () => {
  await Storage.setItem("talari.shortcuts", JSON.stringify({ toggleSidebar: "ctrl+mod+s", dictate: null, settings: "mod+q", gone: "mod+j" }));
  await restoreShortcuts();
  expect(shortcutOf("toggleSidebar")).toBe("ctrl+mod+s");
  expect(shortcutOf("dictate")).toBe(null);
  expect(shortcutOf("settings")).toBe("mod+,");
});

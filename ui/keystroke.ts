// A key pressed as the keystroke NSH's keymap and menus read ("shift+mod+e"), from the key's place on the keyboard so
// that it names the same key on any layout, and keystrokes written in one order so that two of them compare.
import type { KeyEvent } from "nsh";

// The keys a keystroke names otherwise than its code (`KeyboardEvent.code`), and by their DOM name when a source gives no code.
const byCode: Record<string, string> = {
  Space: "space",
  Enter: "enter",
  NumpadEnter: "enter",
  Tab: "tab",
  Escape: "escape",
  Backspace: "backspace",
  Delete: "delete",
  Insert: "insert",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  Minus: "minus",
  Equal: "plus",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Backquote: "`",
};
const byName: Record<string, string> = { " ": "space", "-": "minus", "=": "plus", Esc: "escape", Del: "delete" };

/** A key, as a keystroke names it; `null` for a modifier alone or a key no keystroke names. */
export function keyName(code: string, key: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  if (/^(Digit|Numpad)[0-9]$/.test(code)) return code.at(-1)!;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code.toLowerCase();
  if (code) return byCode[code] ?? null;
  if (/^[a-z0-9]$/i.test(key)) return key.toLowerCase();
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) return key.toLowerCase();
  // Named keys share their DOM name with their code ("ArrowUp", "Enter"); a punctuation key is its character.
  return byName[key] ?? byCode[key] ?? (key.length === 1 && /[,./;'[\]\\`]/.test(key) ? key : null);
}

const order = ["ctrl", "alt", "shift", "mod"] as const;
const aliases: Record<string, (typeof order)[number]> = {
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  opt: "alt",
  shift: "shift",
  mod: "mod",
  cmdorctrl: "mod",
  cmd: "mod",
  command: "mod",
  meta: "mod",
};

/** The keystroke a key press makes, its modifiers first in one order; `null` while only modifiers are held. */
export function keystrokeOf(event: Pick<KeyEvent, "code" | "key" | "modifiers">): string | null {
  const key = keyName(event.code, event.key);
  if (!key) return null;
  const { control, alt, shift, platform } = event.modifiers;
  const held = { ctrl: control, alt, shift, mod: platform };
  return [...order.filter((name) => held[name]), key].join("+");
}

/** A keystroke written in the one order `keystrokeOf` writes, so that two keystrokes compare: "mod+shift+E" is "shift+mod+e". */
export function canonicalKeystroke(keystroke: string): string {
  const parts = keystroke.toLowerCase().split("+");
  // "mod+plus" names the key; a trailing empty part is a "+" typed as the key.
  const key = parts.pop() || "plus";
  const held = new Set(parts.map((part) => aliases[part] ?? part));
  return [...order.filter((name) => held.has(name)), key].join("+");
}

/** Whether a keystroke holds `mod` or `ctrl`, or is a function key: one that types nothing in a field. */
export function commandKeystroke(keystroke: string): boolean {
  const parts = canonicalKeystroke(keystroke).split("+");
  return parts.includes("mod") || parts.includes("ctrl") || /^f([1-9]|1[0-9]|2[0-4])$/.test(parts.at(-1)!);
}

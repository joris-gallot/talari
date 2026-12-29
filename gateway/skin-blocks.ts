// The Talari skins Hermes writes in a reply (DESIGN.md, Workspace): code blocks of language `talari-skin`, cut out of
// the reply's Markdown so each shows as a card, and read as a skin that carries no file.
import { type PackageReading, readSkinPackage } from "./skin-package";

/** A reply in order: its Markdown between skins, and each skin's block, `open` while it is still being written. */
export type ReplyPart = { kind: "text"; text: string } | { kind: "skin"; code: string; open: boolean };

const fenceOpen = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;

/**
 * The parts of a reply's Markdown: a `talari-skin` block at the top level becomes a part of its own; one inside
 * another code block stays the code it is. A block not closed yet is `open`.
 */
export function replyParts(markdown: string): ReplyPart[] {
  const parts: ReplyPart[] = [];
  let text: string[] = [];
  // The fence of the block the line is in, and whether that block is a skin's.
  let fence: { marks: string; skin: boolean; code: string[] } | null = null;
  const flush = () => {
    // Blank lines around it go, its first line's indentation stays (an indented code block).
    const joined = text.join("\n").replace(/^(?:[ \t]*\n)+/, "").trimEnd();
    if (joined.trim()) parts.push({ kind: "text", text: joined });
    text = [];
  };
  for (const line of markdown.split("\n")) {
    if (fence) {
      const closes = new RegExp(`^ {0,3}${fence.marks[0] === "`" ? "`" : "~"}{${fence.marks.length},}\\s*$`).test(line);
      if (fence.skin) {
        if (closes) {
          parts.push({ kind: "skin", code: fence.code.join("\n"), open: false });
          fence = null;
        } else fence.code.push(line);
        continue;
      }
      text.push(line);
      if (closes) fence = null;
      continue;
    }
    const opened = fenceOpen.exec(line);
    if (opened && opened[2] === "talari-skin") {
      flush();
      fence = { marks: opened[1], skin: true, code: [] };
      continue;
    }
    if (opened) fence = { marks: opened[1], skin: false, code: [] };
    text.push(line);
  }
  if (fence?.skin) parts.push({ kind: "skin", code: fence.code.join("\n"), open: true });
  else flush();
  return parts;
}

/** Whether a reply has a skin's block, so it is cut into parts (the common reply stays one Markdown). */
export const hasSkinBlock = (markdown: string) => /^ {0,3}(`{3,}|~{3,})\s*talari-skin\b/m.test(markdown);

const carriesFiles = "A skin in a reply cannot carry files: its pictures and videos must be https links, or pictures on the agent's machine by their absolute path.";

/**
 * A skin's block read, as a `.talari-skin` file is, but with no file of its own: colors, shaders, https links and
 * pictures on the agent's machine.
 */
export function readReplySkin(code: string): PackageReading {
  const reading = readSkinPackage(new TextEncoder().encode(code), { agentPictures: true });
  if ("error" in reading) return reading.error.startsWith("It shows assets/") ? { error: carriesFiles } : reading;
  return reading.assets.length ? { error: carriesFiles } : reading;
}

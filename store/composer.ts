// What the composer holds for the next message besides its text: the files attached to it.
import { readFile, stat } from "fs/promises";
import { batch, LayoutAnimation, Picker, reduceMotion, signal } from "nsh";
import { fileURLToPath } from "url";
import { attachmentKind, attachmentMaxBytes, fileSize, type ShownAttachment } from "../gateway/attachments";
import { duration } from "../ui/motion";

/** A file waiting in the composer, its bytes read. */
export interface DraftAttachment extends ShownAttachment {
  type: string;
  bytes: Uint8Array;
  size: number;
}

/** A file as the picker, a drop or a paste hands it over: its bytes, or why they were not read. */
interface Offered {
  name: string;
  type: string;
  size: number;
  read: () => Promise<Uint8Array> | null;
}

const waiting = signal<DraftAttachment[]>([]);
const refused = signal<string | null>(null);
let ids = 0;

/** The files attached to the next message (tracked where it is read). */
export const draftAttachments = () => waiting();

/** Why the last files offered were not attached, until the next ones are (tracked where it is read). */
export const attachmentError = () => refused();

/** Opens the system's picker; the files picked join the next message. */
export async function pickAttachments(): Promise<void> {
  let picked: Awaited<ReturnType<typeof Picker.pickFiles>>;
  try {
    picked = await Picker.pickFiles({ multiple: true, maxSize: attachmentMaxBytes });
  } catch {
    refused.set("The file picker did not open.");
    return;
  }
  await attach(picked.map(({ file, name, type, size, status }) => ({ name, type, size, read: () => (status === "read" && file ? file.bytes() : null) })));
}

/** Files dropped on the conversation (`file:` URLs, or a drag's promised files) or pasted in the composer. */
export async function attachDropped(uris: readonly string[], files: readonly { file: File | null; name: string; type: string; size: number }[] = []): Promise<void> {
  const local = await Promise.all(uris.map(offeredPath));
  const given = files.map(({ file, name, type, size }) => ({ name, type, size, read: () => (file && size <= attachmentMaxBytes ? file.bytes() : null) }));
  await attach([...local, ...given]);
}

/** Files too large to paste, named so the user knows. */
export function refuseTooLarge(names: readonly string[]) {
  if (names.length) refused.set(`${list(names)} ${names.length > 1 ? "are" : "is"} over ${fileSize(attachmentMaxBytes)}.`);
}

/** Takes a file out of the next message. */
export function removeAttachment(id: string) {
  const gone = waiting().find((a) => a.id === id);
  if (!gone) return;
  if (!reduceMotion()) LayoutAnimation.configureNext({ duration: duration.base });
  waiting.update((list) => list.filter((a) => a.id !== id));
  if (gone.preview) URL.revokeObjectURL(gone.preview);
}

/** Empties the composer's attachments for a send; their previews stay with the message sent. */
export function takeAttachments(): DraftAttachment[] {
  const taken = waiting();
  batch(() => {
    waiting.set([]);
    refused.set(null);
  });
  return taken;
}

/** Puts back the attachments of a message that was not sent. */
export function restoreAttachments(list: readonly DraftAttachment[]) {
  if (list.length) waiting.update((now) => [...list, ...now]);
}

async function offeredPath(uri: string): Promise<Offered> {
  let path = "";
  try {
    path = fileURLToPath(uri);
  } catch {
    // Not a file URL: named as given, refused below.
  }
  const name = path.split("/").filter(Boolean).pop() ?? uri;
  const info = path ? await stat(path).catch(() => null) : null;
  const size = info?.isFile() ? info.size : 0;
  return { name, type: "", size, read: () => (info?.isFile() && size <= attachmentMaxBytes ? readFile(path) : null) };
}

async function attach(offered: readonly Offered[]) {
  if (!offered.length) return;
  const added: DraftAttachment[] = [];
  const tooLarge: string[] = [];
  const unread: string[] = [];
  for (const file of offered) {
    if (file.size > attachmentMaxBytes) {
      tooLarge.push(file.name);
      continue;
    }
    const bytes = await Promise.resolve(file.read()).catch(() => null);
    if (!bytes) {
      unread.push(file.name);
      continue;
    }
    const kind = attachmentKind(file.name, file.type);
    const preview = kind === "image" ? URL.createObjectURL(new Blob([bytes], { type: file.type || "image/png" })) : null;
    added.push({ id: `draft:${ids++}`, kind, name: file.name, path: null, preview, size: bytes.byteLength, type: file.type, bytes });
  }
  const reasons = [
    tooLarge.length ? `${list(tooLarge)} ${tooLarge.length > 1 ? "are" : "is"} over ${fileSize(attachmentMaxBytes)}.` : "",
    unread.length ? `${list(unread)} could not be read.` : "",
  ].filter(Boolean);
  if (added.length && !waiting().length && !reduceMotion()) LayoutAnimation.configureNext({ duration: duration.base });
  batch(() => {
    if (added.length) waiting.update((list) => [...list, ...added]);
    refused.set(reasons.length ? reasons.join(" ") : null);
  });
}

function list(names: readonly string[]): string {
  return names.length > 2 ? `${names[0]} and ${names.length - 1} other files` : names.join(" and ");
}

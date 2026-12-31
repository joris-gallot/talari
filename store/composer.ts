// What the composer holds for the next message: its text and the files attached, and each conversation's draft.
import { readFile, stat } from "fs/promises";
import { batch, Picker, signal } from "nsh";
import { fileURLToPath } from "url";
import { Picture } from "talari-native";
import { attachmentKind, attachmentMaxBytes, attachmentReadMaxBytes, fileSize, jpegName, messageImageLimit, redrawnAsJpeg, redrawnMaxSide, type ShownAttachment } from "../gateway/attachments";
import { onGatewayForgotten } from "./connection";
import { emitter } from "./emitter";
import { animateLayout } from "../ui/motion";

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

const addedNews = emitter<[attachments: readonly DraftAttachment[]]>();
const removedNews = emitter<[id: string]>();

/** Hears the files attached to the open conversation's draft, as they join it. */
export const onAttachmentsAdded = addedNews.on;

/** Hears a file taken out of a draft before it was sent. */
export const onAttachmentRemoved = removedNews.on;

const text = signal("");
const waiting = signal<DraftAttachment[]>([]);
const refused = signal<string | null>(null);
const focusAsks = signal(0);
let ids = 0;
// The drafts of the conversations not open, by stored id ("" for a new conversation), while the app runs.
const parked = new Map<string, { text: string; attachments: DraftAttachment[] }>();
let shownFor: string | null = null;
// The conversation the composer writes for: a new one keeps it as it gets its id (`created`).
let slot: { id: string | null; created: boolean } = { id: null, created: false };

/** A draft taken for a send, and the conversation it was written for. */
export interface TakenDraft {
  text: string;
  attachments: DraftAttachment[];
  of: object;
}

/** The text of the next message (tracked where it is read). */
export const draftText = () => text();

/** Sets the text of the next message, as the user edits it. */
export const setDraftText = (value: string) => text.set(value);

/**
 * Adds a passage of a reply to the draft as a Markdown quote, after what is written, with a line to answer it on, and
 * asks for the composer's focus.
 */
export function quoteIntoDraft(passage: string) {
  const quote = asQuote(passage);
  if (!quote) return;
  const before = text().trimEnd();
  text.set(`${before ? `${before}\n\n` : ""}${quote}\n\n`);
  focusAsks.update((n) => n + 1);
}

/** Adds a line for Hermes to the draft, after what is written, and asks for the composer's focus. */
export function writeIntoDraft(line: string) {
  const before = text().trimEnd();
  text.set(`${before ? `${before}\n\n` : ""}${line}`);
  focusAsks.update((n) => n + 1);
}

/**
 * Puts a reference to a file or folder (`@file:…`, `@folder:…`) on a line of its own after the draft's other
 * references, before what is written, once, and asks for the composer's focus. Sent, a whole line's `@file:` shows as
 * the file's chip.
 */
export function referInDraft(reference: string) {
  const lines = text().split("\n");
  if (!lines.some((line) => line.trim() === reference)) {
    let at = 0;
    while (at < lines.length && /^@(?:file|folder|image):/.test(lines[at]!.trim())) at++;
    const rest = lines.slice(at).join("\n").replace(/^\n+/, "");
    text.set([...lines.slice(0, at), reference, ...(rest ? ["", rest] : [""])].join("\n"));
  }
  focusAsks.update((n) => n + 1);
}

/** Changes each time the composer should take the focus, the caret at the end (tracked where it is read). */
export const composerFocusAsked = () => focusAsks();

/** `passage` as a Markdown quote: each line behind `> `, runs of blank lines kept to one, `""` for blank text. */
export function asQuote(passage: string): string {
  const lines = passage.replace(/\r\n?/g, "\n").trim().split("\n").map((line) => line.trimEnd());
  if (!lines[0]) return "";
  return lines
    .filter((line, i) => line || lines[i - 1])
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

/**
 * Shows the draft of the conversation that opens (`null`: a new one), keeping the previous one's for when it comes
 * back. `created`: the new conversation the draft was being written in just got its id, and keeps it.
 */
export function showDraftOf(id: string | null, created = false) {
  if (id === shownFor) return;
  const leaving = shownFor ?? "";
  shownFor = id;
  if (created) {
    slot.id = id;
    slot.created = true;
    return;
  }
  slot = { id, created: false };
  if (text() || waiting().length) parked.set(leaving, { text: text(), attachments: waiting() });
  const back = parked.get(id ?? "");
  parked.delete(id ?? "");
  batch(() => {
    text.set(back?.text ?? "");
    waiting.set(back?.attachments ?? []);
    refused.set(null);
  });
}

/** The files attached to the next message (tracked where it is read). */
export const draftAttachments = () => waiting();

/** Why the last files offered were not attached, until the next ones are (tracked where it is read). */
export const attachmentError = () => refused();

/** Opens the system's picker; the files picked join the next message. */
export async function pickAttachments(): Promise<void> {
  let picked: Awaited<ReturnType<typeof Picker.pickFiles>>;
  try {
    picked = await Picker.pickFiles({ multiple: true, maxSize: attachmentReadMaxBytes });
  } catch {
    refused.set("The file picker did not open.");
    return;
  }
  await attach(picked.map(({ file, name, type, size, status }) => ({ name, type, size, read: () => (status === "read" && file ? file.bytes() : null) })));
}

/** Files dropped on the conversation (`file:` URLs, or a drag's promised files) or pasted in the composer. */
export async function attachDropped(uris: readonly string[], files: readonly { file: File | null; name: string; type: string; size: number }[] = []): Promise<void> {
  const local = await Promise.all(uris.map(offeredPath));
  const given = files.map(({ file, name, type, size }) => ({ name, type, size, read: () => (file && size <= attachmentReadMaxBytes ? file.bytes() : null) }));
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
  animateLayout();
  waiting.update((list) => list.filter((a) => a.id !== id));
  if (gone.preview) URL.revokeObjectURL(gone.preview);
  removedNews.emit(id);
}

/** Empties the composer for a send: its text and attachments (their previews stay with the message sent). */
export function takeDraft(): TakenDraft {
  const taken = { text: text(), attachments: waiting(), of: slot };
  batch(() => {
    text.set("");
    waiting.set([]);
    refused.set(null);
  });
  return taken;
}

/**
 * Puts back a message that was not sent, before what was written since: in the composer, or with the draft of the
 * conversation it was written for when another one is open (a new one's that was never listed: the next new one's).
 */
export function restoreDraft(draft: { text: string; attachments: readonly DraftAttachment[]; of?: object }) {
  const of = draft.of as typeof slot | undefined;
  // The conversation it was written for may show again since, under another slot: it goes back in the composer then.
  if (of && of !== slot && !(of.id && of.id === slot.id)) {
    const key = of.created ? "" : (of.id ?? "");
    const kept = parked.get(key);
    parked.set(key, {
      text: kept?.text.trim() ? (draft.text ? `${draft.text}\n${kept.text}` : kept.text) : draft.text,
      attachments: [...draft.attachments, ...(kept?.attachments ?? [])],
    });
    return;
  }
  batch(() => {
    if (draft.text) text.set(text().trim() ? `${draft.text}\n${text()}` : draft.text);
    if (draft.attachments.length) waiting.update((now) => [...draft.attachments, ...now]);
  });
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
  return { name, type: "", size, read: () => (info?.isFile() && size <= attachmentReadMaxBytes ? readFile(path) : null) };
}

async function attach(offered: readonly Offered[]) {
  if (!offered.length) return;
  const tooLarge = offered.filter((file) => file.size > attachmentReadMaxBytes).map((file) => file.name);
  const unread: string[] = [];
  // Read and drawn again side by side: twenty photos are as quick as a few.
  const prepared = await Promise.all(offered.filter((file) => file.size <= attachmentReadMaxBytes).map(async (file) => {
    const read = await Promise.resolve(file.read()).catch(() => null);
    if (!read) {
      unread.push(file.name);
      return null;
    }
    // A photo the system cannot draw again stays a file, for the agent's tools; a JPEG drawn again only goes when lighter.
    const redrawn = redrawnAsJpeg(file.name, file.type, read.byteLength) ? await Promise.resolve().then(() => Picture.jpeg(read, redrawnMaxSide)).catch(() => null) : null;
    const jpeg = redrawn && (attachmentKind(file.name, file.type) !== "image" || redrawn.byteLength < read.byteLength) ? redrawn : null;
    if ((jpeg ?? read).byteLength > attachmentMaxBytes) {
      tooLarge.push(file.name);
      return null;
    }
    return jpeg ? { name: jpegName(file.name), type: "image/jpeg", bytes: jpeg } : { name: file.name, type: file.type, bytes: read };
  }));
  // Images past what one message carries stay out, named: the gateway would refuse the message once they had all gone.
  let room = messageImageLimit - waiting().filter((a) => a.kind === "image").length;
  const overLimit: string[] = [];
  const added: DraftAttachment[] = [];
  for (const file of prepared) {
    if (!file) continue;
    const { name, type, bytes } = file;
    const kind = attachmentKind(name, type);
    if (kind === "image" && room-- <= 0) {
      overLimit.push(name);
      continue;
    }
    const preview = kind === "image" ? URL.createObjectURL(new Blob([bytes], { type: type || "image/png" })) : null;
    added.push({ id: `draft:${ids++}`, kind, name, path: null, preview, size: bytes.byteLength, type, bytes });
  }
  const reasons = [
    tooLarge.length ? `${list(tooLarge)} ${tooLarge.length > 1 ? "are" : "is"} over ${fileSize(attachmentMaxBytes)}.` : "",
    unread.length ? `${list(unread)} could not be read.` : "",
    overLimit.length ? `${list(overLimit)} ${overLimit.length > 1 ? "were" : "was"} not attached: a message takes ${messageImageLimit} images at most.` : "",
  ].filter(Boolean);
  if (added.length && !waiting().length) animateLayout();
  batch(() => {
    if (added.length) waiting.update((list) => [...list, ...added]);
    refused.set(reasons.length ? reasons.join(" ") : null);
  });
  if (added.length) addedNews.emit(added);
}

function list(names: readonly string[]): string {
  return names.length > 2 ? `${names[0]} and ${names.length - 1} other files` : names.join(" and ");
}

// The drafts were written to another gateway's conversations.
onGatewayForgotten(() => {
  shownFor = null;
  slot = { id: null, created: false };
  parked.clear();
  batch(() => {
    text.set("");
    waiting.set([]);
    refused.set(null);
  });
});

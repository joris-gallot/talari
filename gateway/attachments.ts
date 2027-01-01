// Attachments as the gateway takes them (`image.attach_bytes`, `file.attach`) and as a user's message carries them
// back (`@file:` and `@image:` refs, `tui_gateway/session_history.py`). Pure functions.

export type AttachmentKind = "image" | "file";

/** An attachment a message shows: picked here (`preview`, its local image) or read back from the gateway (`path`). */
export interface ShownAttachment {
  id: string;
  kind: AttachmentKind;
  name: string;
  /** Where the gateway keeps it, when known: a stored image is read back from there. */
  path: string | null;
  /** A URL an `Image` shows, for an image picked in this window. */
  preview: string | null;
  /** In bytes, when known. */
  size: number | null;
}

/** The largest file read to be attached: the gateway's own cap on an image (`_ATTACH_BYTES_MAX_BYTES`). A photo drawn again comes out smaller. */
export const attachmentReadMaxBytes = 25 * 1024 * 1024;

/** The largest file attached: what the gateway takes in one upload over HTTP (`WEBAPP_ATTACHMENT_MAX_BYTES`, 16 MiB). */
export const attachmentMaxBytes = 16_000_000;

/** The largest file sent on the socket, to a gateway without the upload routes: in base64 it fits an 8 MiB message. */
export const socketAttachmentMaxBytes = 6_000_000;

/** The most images one message carries: `prompt.submit` refuses more (`gateway/session_ingress_media.py`, `_ATTACHMENT_LIMIT`). */
export const messageImageLimit = 10;

// The images the gateway hands the model as images (`cli._IMAGE_EXTENSIONS`); any other file is staged for its tools.
const imageExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"]);
const imageTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"]);

export function attachmentKind(name: string, type: string): AttachmentKind {
  return imageExtensions.has(extensionOf(name)) || imageTypes.has(type.toLowerCase()) ? "image" : "file";
}

// Photos the gateway takes only as files, which the Mac draws again as JPEGs (`Picture.jpeg`): iPhone photos are HEIC.
const redrawnExtensions = new Set(["heic", "heif", "avif", "tif", "tiff"]);
const redrawnTypes = new Set(["image/heic", "image/heif", "image/avif", "image/tiff"]);

/** A JPEG heavier than this is drawn again too: a camera's photo, slow to send for pixels no model reads. */
export const redrawnFromBytes = 1_500_000;

/**
 * Whether a file is a photo sent as a JPEG drawn again: one the model would not see as an image (HEIC...), or a JPEG
 * of `size` bytes too heavy to send as it is.
 */
export function redrawnAsJpeg(name: string, type: string, size = 0): boolean {
  if (redrawnExtensions.has(extensionOf(name)) || redrawnTypes.has(type.toLowerCase())) return true;
  const jpeg = ["jpg", "jpeg"].includes(extensionOf(name)) || type.toLowerCase() === "image/jpeg";
  return jpeg && size > redrawnFromBytes;
}

/** The longer side of a photo drawn again, in pixels: more than a vision model reads. */
export const redrawnMaxSide = 2048;

/** A photo's name once it is a JPEG: `IMG_0153.HEIC` becomes `IMG_0153.jpg`. */
export function jpegName(name: string): string {
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

function extensionOf(name: string): string {
  return name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "";
}

/** The line under a message whose attachments are on their way: the one being sent is counted. */
export function sendingLine(sent: number, total: number): string {
  return total === 1 ? "Sending the attachment" : `Sending ${Math.min(sent + 1, total)} of ${total} attachments`;
}

/** A size as the composer writes it: "820 KB", "3.4 MB". */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1000 * 1000) return `${Math.round(bytes / 1000)} KB`;
  const mb = bytes / (1000 * 1000);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

// What the Hermes desktop sends for a message that is only attachments; history drops them again (`_MEDIA_CAPTIONS`).
const imageCaption = "What do you see in this image?";
const captions = new Set([imageCaption, "What's in this attachment?"]);

/** The text `prompt.submit` takes: the staged files' refs, then the message (the Hermes desktop's order). */
export function promptText(text: string, refs: readonly string[], images: number): string {
  return [refs.join("\n"), text].filter(Boolean).join("\n\n") || (images ? imageCaption : "");
}

const refLine = /^@(file|image):(.+)$/;
const imageHint = /^\[Image attached at: ([^\]\n]+)\]$/;
const imageNote = /^\[(?:User attached image|The user attached an image): ([^\]\n]+)\]$/;
const inlineImage = /^(?:\[image\]|\[screenshot\]|data:image\/[^;,]+;base64,\S+)$/;

/** A ref's value without the quotes `format_reference_value` puts around one with spaces. */
function unquote(value: string): string {
  const v = value.trim();
  const first = v[0];
  return v.length > 1 && (first === "`" || first === '"' || first === "'") && v.endsWith(first) ? v.slice(1, -1) : v;
}

// What the upload routes put before a file's own name: a staged file's `web-<id>-`, an image's `dashboard_<time>_<id>_`.
const uploadPrefix = /^(?:web-[0-9a-f]{16}-|dashboard_\d{8}_\d{6}_[0-9a-f]{8}_)(?=.)/;

const baseName = (path: string) => (path.split(/[\\/]/).filter(Boolean).pop() ?? path).replace(uploadPrefix, "");

const leadingRef = /^@(?:file|image):(`[^`]*`|"[^"]*"|'[^']*'|\S+)\s*/;

/**
 * A conversation's preview as the gateway cuts it from the first message (refs first, maybe on one line), without
 * the refs; the first attachment's name when nothing else was written.
 */
export function previewText(preview: string): string {
  let rest = preview.trim();
  let first: string | null = null;
  let match: RegExpMatchArray | null;
  while ((match = rest.match(leadingRef))) {
    first ??= baseName(unquote(match[1]));
    rest = rest.slice(match[0].length);
  }
  rest = rest.trim();
  return first && (!rest || captions.has(rest)) ? first : rest;
}

/**
 * A user's message as sent or stored, split into what they wrote and what they attached. Only whole lines are refs;
 * `refs` adds the ones a live start reports apart (`user_attachment_refs`). Ids start with `idPrefix`.
 */
export function splitAttachments(body: string, idPrefix: string, refs: readonly string[] = []): { text: string; attachments: ShownAttachment[] } {
  const kept: string[] = [];
  const found: ShownAttachment[] = [];
  const notes: string[] = [];
  const inline: string[] = [];
  const add = (kind: AttachmentKind, path: string | null, name: string, preview: string | null = null) =>
    found.push({ id: `${idPrefix}:${found.length}`, kind, name, path, preview, size: null });
  for (const line of [...body.split("\n"), ...refs]) {
    const trimmed = line.trim();
    let match: RegExpMatchArray | null;
    if ((match = trimmed.match(refLine))) {
      const path = unquote(match[2]);
      if (!found.some((a) => a.path === path)) add(match[1] as AttachmentKind, path, baseName(path));
    } else if ((match = trimmed.match(imageHint))) {
      const path = match[1].trim();
      if (!found.some((a) => a.path === path)) add("image", path, baseName(path));
    } else if ((match = trimmed.match(imageNote))) notes.push(match[1].trim());
    else if (inlineImage.test(trimmed)) inline.push(trimmed);
    else if (!trimmed.startsWith("[Examine it with the vision_analyze tool")) kept.push(line);
  }
  // Notes and placeholders describe the images the refs name: they stand in only where no ref does.
  if (!found.some((a) => a.kind === "image")) {
    for (const name of notes) add("image", null, name);
    if (!notes.length) for (const item of inline) add("image", null, "Image", item.startsWith("data:") ? item : null);
  }
  const text = kept.join("\n").trim();
  return { text: found.length && captions.has(text) ? "" : text, attachments: found };
}

/** A base64 `data:` URL as an object URL an `Image` shows. */
export function objectUrlOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  const type = dataUrl.slice(5, dataUrl.indexOf(";"));
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  return URL.createObjectURL(new Blob([bytes], { type }));
}

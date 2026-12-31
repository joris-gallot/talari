// A message's attachments handed to the gateway before the prompt that names them: uploaded over HTTP beside the
// socket (`/api/chat/image-upload`, `/api/chat/file-upload`), else sent on it (`image.attach_bytes`, a `data_url`), and
// a file then staged in the session (`file.attach`).
import { type AttachmentKind, fileSize, socketAttachmentMaxBytes } from "./attachments";
import type { ProfileRequests } from "./client";
import { GatewayError } from "./errors";
import type { PromptAttachment, StagedUpload } from "./protocol";
import { type GatewayRest, missingRoute } from "./rest";

/** An attachment as it is sent: its name, its type and its bytes. */
export interface OutgoingAttachment {
  kind: AttachmentKind;
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** What uploads over HTTP: the profile's `GatewayRest`. */
export type Uploads = Pick<GatewayRest, "uploadImage" | "uploadFile">;

/** What an upload over HTTP hands back: an image's place for `attachments`, a file's receipt for `file.attach`. */
export type Uploaded = { kind: "image"; image: PromptAttachment } | { kind: "file"; receipt: StagedUpload };

/** Uploads an attachment over HTTP, by the route of its kind. */
export async function uploadOverHttp(uploads: Uploads, attachment: OutgoingAttachment): Promise<Uploaded> {
  const { name, type, bytes } = attachment;
  return attachment.kind === "image"
    ? { kind: "image", image: await uploads.uploadImage(name, type, bytes) }
    : { kind: "file", receipt: await uploads.uploadFile(name, type, bytes) };
}

/** What the attachments became: the files' `@file:` refs, the images for `attachments`, and whether those are queued. */
export interface Staged {
  refs: string[];
  images: PromptAttachment[];
  /**
   * The images were queued on the session (`image.attach_bytes`): an older gateway that refuses `attachments` takes
   * them from there. Uploaded over HTTP, they are only named.
   */
  queued: boolean;
}

// A gateway without the route, or HTTP out of reach where the socket is not: that kind goes on the socket.
const uploadsOnSocket = (error: unknown) => missingRoute(error) || !(error instanceof GatewayError);

/** `onStaged` hears how many are there; `early`, by index, the uploads started as they were attached (or going). */
export interface StagingOptions {
  onStaged?: (done: number) => void;
  early?: readonly (Promise<Uploaded | null> | null)[];
}

/**
 * Hands the attachments over for the next turn, in their order: uploaded over HTTP when `uploads` is given and the
 * gateway takes that kind there (its first one tells), else sent on the socket, up to what one message carries. Images
 * come back for `attachments`, files are staged in the session and their `@file:` refs come back for the prompt. One
 * uploaded early is only waited for, and goes again if it could not. A canonical gateway joins only the images the
 * prompt names, an older one the images it queued: the prompt names them either way. One refused takes the queued
 * images back out, and throws naming it.
 */
export async function stageAttachments(
  client: ProfileRequests,
  uploads: Uploads | null,
  session: string,
  attachments: readonly OutgoingAttachment[],
  { onStaged, early }: StagingOptions = {},
): Promise<Staged> {
  const refs: string[] = [];
  const images: PromptAttachment[] = [];
  const queued: string[] = [];
  const overHttp: Record<AttachmentKind, boolean | null> = { image: uploads ? null : false, file: uploads ? null : false };
  for (const [index, attachment] of attachments.entries()) {
    const { kind, name } = attachment;
    try {
      let uploaded = (await early?.[index]?.catch(() => null)) ?? null;
      if (!uploaded && overHttp[kind] !== false) uploaded = await tryHttp(uploads!, attachment, overHttp[kind] === null);
      overHttp[kind] = !!uploaded;
      if (uploaded?.kind === "image") images.push(uploaded.image);
      else if (uploaded?.kind === "file") refs.push(await attachFile(client, session, name, { staged_upload: uploaded.receipt }));
      else {
        if (attachment.bytes.byteLength > socketAttachmentMaxBytes) throw new Error(`it is over ${fileSize(socketAttachmentMaxBytes)}, the most this gateway takes`);
        const data = Buffer.from(attachment.bytes).toString("base64");
        if (kind === "file") refs.push(await attachFile(client, session, name, { data_url: `data:${attachment.type || "application/octet-stream"};base64,${data}` }));
        else {
          const result = await client.request("image.attach_bytes", { session_id: session, content_base64: data, filename: name }, 120_000);
          if (!result.attached) throw new Error(result.message ?? "");
          if (result.path) {
            queued.push(result.path);
            images.push({ path: result.path, mime: result.mime || attachment.type || "image/png" });
          }
        }
      }
    } catch (error) {
      await Promise.all(queued.map((path) => client.request("image.detach", { session_id: session, path }).catch(() => {})));
      const reason = error instanceof Error && error.message ? `: ${error.message}` : ".";
      throw new Error(`${name} was not attached${reason}`);
    }
    onStaged?.(index + 1);
  }
  return { refs, images, queued: overHttp.image !== true };
}

/** Stages a file in the session, by its bytes or its upload's receipt: its `@file:` ref. */
async function attachFile(client: ProfileRequests, session: string, name: string, source: { data_url: string } | { staged_upload: StagedUpload }): Promise<string> {
  const result = await client.request("file.attach", { session_id: session, name, ...source }, 120_000);
  if (!result.attached || !result.ref_text) throw new Error(result.message ?? "");
  return result.ref_text;
}

/** The attachment uploaded over HTTP; `null` when the first of its kind (`first`) finds the gateway takes it only on the socket. */
async function tryHttp(uploads: Uploads, attachment: OutgoingAttachment, first: boolean): Promise<Uploaded | null> {
  try {
    return await uploadOverHttp(uploads, attachment);
  } catch (error) {
    if (first && uploadsOnSocket(error)) return null;
    throw error;
  }
}

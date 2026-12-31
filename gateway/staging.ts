// A message's attachments handed to the gateway before the prompt that names them: images over HTTP
// (`/api/chat/image-upload`), else on the socket (`image.attach_bytes`), and other files to the session (`file.attach`).
import type { AttachmentKind } from "./attachments";
import type { ProfileRequests } from "./client";
import { GatewayError } from "./errors";
import type { PromptAttachment } from "./protocol";
import { type GatewayRest, missingRoute } from "./rest";

/** An attachment as it is sent: its name, its type and its bytes. */
export interface OutgoingAttachment {
  kind: AttachmentKind;
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** What uploads an image over HTTP: the profile's `GatewayRest`. */
export type ImageUploads = Pick<GatewayRest, "uploadImage">;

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

// A gateway without the route, or HTTP out of reach where the socket is not: the images go on the socket.
const uploadsOnSocket = (error: unknown) => missingRoute(error) || !(error instanceof GatewayError);

/** `onStaged` hears how many are there; `early`, by index, the images already uploaded as they were attached (or going). */
export interface StagingOptions {
  onStaged?: (done: number) => void;
  early?: readonly (Promise<PromptAttachment | null> | null)[];
}

/**
 * Hands the attachments over for the next turn: images uploaded over HTTP when `uploads` is given and the gateway
 * takes them there (the first one tells), else staged on the session; other files staged in its workspace (their
 * `@file:` refs come back for the prompt). An image uploaded early is only waited for, and goes again if it could not.
 * A canonical gateway joins only the images the prompt names, an older one the images it queued: the prompt names them
 * either way. One refused takes the queued images back out, and throws naming it.
 */
export async function stageAttachments(
  client: ProfileRequests,
  uploads: ImageUploads | null,
  session: string,
  attachments: readonly OutgoingAttachment[],
  { onStaged, early }: StagingOptions = {},
): Promise<Staged> {
  const refs: string[] = [];
  const images: PromptAttachment[] = [];
  const queued: string[] = [];
  let overHttp: boolean | null = uploads ? null : false;
  for (const [index, attachment] of attachments.entries()) {
    try {
      if (attachment.kind === "image") {
        const before = (await early?.[index]?.catch(() => null)) ?? null;
        const uploaded: PromptAttachment | null = before ?? (overHttp === false ? null : await uploadOverHttp(uploads!, attachment, overHttp === null));
        overHttp = !!uploaded;
        if (uploaded) images.push(uploaded);
        else {
          const data = Buffer.from(attachment.bytes).toString("base64");
          const result = await client.request("image.attach_bytes", { session_id: session, content_base64: data, filename: attachment.name }, 120_000);
          if (!result.attached) throw new Error(result.message ?? "");
          if (result.path) {
            queued.push(result.path);
            images.push({ path: result.path, mime: result.mime || attachment.type || "image/png" });
          }
        }
      } else {
        const type = attachment.type || "application/octet-stream";
        const data = Buffer.from(attachment.bytes).toString("base64");
        const result = await client.request("file.attach", { session_id: session, name: attachment.name, data_url: `data:${type};base64,${data}` }, 120_000);
        if (!result.attached || !result.ref_text) throw new Error(result.message ?? "");
        refs.push(result.ref_text);
      }
    } catch (error) {
      await Promise.all(queued.map((path) => client.request("image.detach", { session_id: session, path }).catch(() => {})));
      const reason = error instanceof Error && error.message ? `: ${error.message}` : ".";
      throw new Error(`${attachment.name} was not attached${reason}`);
    }
    onStaged?.(index + 1);
  }
  return { refs, images, queued: overHttp !== true };
}

/** The image uploaded over HTTP; `null` when the first one (`first`) finds the gateway takes them only on the socket. */
async function uploadOverHttp(uploads: ImageUploads, attachment: OutgoingAttachment, first: boolean): Promise<PromptAttachment | null> {
  try {
    return await uploads.uploadImage(attachment.name, attachment.type, attachment.bytes);
  } catch (error) {
    if (first && uploadsOnSocket(error)) return null;
    throw error;
  }
}

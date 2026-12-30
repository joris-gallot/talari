// A message's attachments handed to its session before the prompt that names them (`image.attach_bytes`, `file.attach`).
import type { AttachmentKind } from "./attachments";
import type { ProfileRequests } from "./client";
import type { PromptAttachment } from "./protocol";

/** An attachment as it is sent: its name, its type and its bytes. */
export interface OutgoingAttachment {
  kind: AttachmentKind;
  name: string;
  type: string;
  bytes: Uint8Array;
}

/**
 * Hands the attachments to the session for its next turn: images staged as images, other files staged in its
 * workspace (their `@file:` refs come back for the prompt). A canonical gateway joins only the images the prompt
 * names (a client that announces itself manages them), an older one the images it queued: the prompt names them
 * either way. One refused takes the queued images back out, and throws naming it. `onStaged` hears how many are there.
 */
export async function stageAttachments(
  client: ProfileRequests,
  session: string,
  attachments: readonly OutgoingAttachment[],
  onStaged?: (done: number) => void,
): Promise<{ refs: string[]; images: PromptAttachment[] }> {
  const refs: string[] = [];
  const images: PromptAttachment[] = [];
  const queued: string[] = [];
  for (const [index, attachment] of attachments.entries()) {
    const data = Buffer.from(attachment.bytes).toString("base64");
    try {
      if (attachment.kind === "image") {
        const result = await client.request("image.attach_bytes", { session_id: session, content_base64: data, filename: attachment.name }, 120_000);
        if (!result.attached) throw new Error(result.message ?? "");
        if (result.path) {
          queued.push(result.path);
          images.push({ path: result.path, mime: result.mime || attachment.type || "image/png" });
        }
      } else {
        const type = attachment.type || "application/octet-stream";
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
  return { refs, images };
}

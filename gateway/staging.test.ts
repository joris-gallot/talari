import { expect, test } from "nsh/test";
import { type OutgoingAttachment, stageAttachments } from "./staging";

const bytes = new Uint8Array([1, 2, 3]);
const photo: OutgoingAttachment = { kind: "image", name: "photo.png", type: "image/png", bytes };
const notes: OutgoingAttachment = { kind: "file", name: "notes.md", type: "", bytes };

/** A session that answers each staging request with `answer`, and keeps what it was asked. */
function session(answer: (method: string, params: Record<string, unknown>) => unknown) {
  const asked: [string, Record<string, unknown>][] = [];
  return {
    asked,
    client: {
      async request<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
        asked.push([method, params]);
        const reply = answer(method, params);
        if (reply instanceof Error) throw reply;
        return reply as T;
      },
    },
  };
}

test("images come back as the prompt's attachments, files as their @file: refs", async () => {
  const { client, asked } = session((method) =>
    method === "image.attach_bytes" ? { attached: true, path: "/tmp/photo.png", mime: "image/png" } : { attached: true, ref_text: "@file:notes.md" },
  );
  expect(await stageAttachments(client, "live-1", [photo, notes])).toEqual({
    refs: ["@file:notes.md"],
    images: [{ path: "/tmp/photo.png", mime: "image/png" }],
  });
  expect(asked[1][1].data_url).toBe("data:application/octet-stream;base64,AQID");
});

test("a refused file takes the images queued before it back out, and says which one it was", async () => {
  const { client, asked } = session((method) => {
    if (method === "image.attach_bytes") return { attached: true, path: "/tmp/photo.png" };
    if (method === "file.attach") return { attached: false, message: "too large" };
    return {};
  });
  await expect(stageAttachments(client, "live-1", [photo, notes])).rejects.toThrow("notes.md was not attached: too large");
  expect(asked.at(-1)).toEqual(["image.detach", { session_id: "live-1", path: "/tmp/photo.png" }]);
});

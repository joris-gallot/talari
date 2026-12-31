import { expect, test } from "nsh/test";
import { GatewayError } from "./errors";
import { type ImageUploads, type OutgoingAttachment, stageAttachments } from "./staging";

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
  expect(await stageAttachments(client, null, "live-1", [photo, notes])).toEqual({
    refs: ["@file:notes.md"],
    images: [{ path: "/tmp/photo.png", mime: "image/png" }],
    queued: true,
  });
  expect(asked[1][1].data_url).toBe("data:application/octet-stream;base64,AQID");
});

test("a refused file takes the images queued before it back out, and says which one it was", async () => {
  const { client, asked } = session((method) => {
    if (method === "image.attach_bytes") return { attached: true, path: "/tmp/photo.png" };
    if (method === "file.attach") return { attached: false, message: "too large" };
    return {};
  });
  await expect(stageAttachments(client, null, "live-1", [photo, notes])).rejects.toThrow("notes.md was not attached: too large");
  expect(asked.at(-1)).toEqual(["image.detach", { session_id: "live-1", path: "/tmp/photo.png" }]);
});

/** Uploads over HTTP that answer each image with `answer`, and keep their names. */
function uploads(answer: (name: string) => unknown) {
  const names: string[] = [];
  const api: ImageUploads = {
    async uploadImage(name, type) {
      names.push(name);
      const reply = answer(name);
      if (reply instanceof Error) throw reply;
      return { path: `/opt/data/cache/images/${name}`, mime: type };
    },
  };
  return { api, names };
}

test("images go over HTTP, named and not queued on the session; files still go to it", async () => {
  const { client, asked } = session(() => ({ attached: true, ref_text: "@file:notes.md" }));
  const http = uploads(() => null);
  const second = { ...photo, name: "second.png" };
  const counted: number[] = [];
  expect(await stageAttachments(client, http.api, "live-1", [photo, notes, second], { onStaged: (done) => counted.push(done) })).toEqual({
    refs: ["@file:notes.md"],
    images: [{ path: "/opt/data/cache/images/photo.png", mime: "image/png" }, { path: "/opt/data/cache/images/second.png", mime: "image/png" }],
    queued: false,
  });
  expect(http.names).toEqual(["photo.png", "second.png"]);
  expect(asked.map(([method]) => method)).toEqual(["file.attach"]);
  expect(counted).toEqual([1, 2, 3]);
});

test("a gateway without the upload route, or out of reach over HTTP, takes the images on the socket", async () => {
  for (const failure of [new GatewayError("Not Found", 404, "Not Found"), new TypeError("fetch failed")]) {
    const { client, asked } = session(() => ({ attached: true, path: "/tmp/photo.png", mime: "image/png" }));
    const http = uploads(() => failure);
    const staged = await stageAttachments(client, http.api, "live-1", [photo, { ...photo, name: "second.png" }]);
    expect(staged.queued).toBe(true);
    expect(http.names).toEqual(["photo.png"]);
    expect(asked.map(([method]) => method)).toEqual(["image.attach_bytes", "image.attach_bytes"]);
  }
});

test("an upload the gateway refuses over HTTP is not sent again on the socket", async () => {
  const { client, asked } = session(() => ({ attached: true }));
  const http = uploads(() => new GatewayError("Image is too large", 413, "Image is too large"));
  await expect(stageAttachments(client, http.api, "live-1", [photo])).rejects.toThrow("photo.png was not attached: Image is too large");
  expect(asked).toEqual([]);
});

test("an image uploaded as it was attached is only waited for; one that could not go goes with the message", async () => {
  const { client } = session(() => ({ attached: true }));
  const http = uploads(() => null);
  const second = { ...photo, name: "second.png" };
  const early = [Promise.resolve({ path: "/opt/data/cache/images/early.png", mime: "image/png" }), Promise.resolve(null)];
  const staged = await stageAttachments(client, http.api, "live-1", [photo, second], { early });
  expect(staged.images.map((image) => image.path)).toEqual(["/opt/data/cache/images/early.png", "/opt/data/cache/images/second.png"]);
  expect(staged.queued).toBe(false);
  expect(http.names).toEqual(["second.png"]);
});

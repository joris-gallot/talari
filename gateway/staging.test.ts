import { expect, test } from "nsh/test";
import { GatewayError } from "./errors";
import { type OutgoingAttachment, stageAttachments, type Uploaded, type Uploads } from "./staging";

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
    if (method === "file.attach") return new GatewayError("too large", 5028, "too large");
    return {};
  });
  await expect(stageAttachments(client, null, "live-1", [photo, notes])).rejects.toThrow("notes.md was not attached: too large");
  expect(asked.at(-1)).toEqual(["image.detach", { session_id: "live-1", path: "/tmp/photo.png" }]);
});

/** Uploads over HTTP that answer each attachment by its name with `answer`, and keep their names. */
function uploads(answer: (name: string) => unknown) {
  const names: string[] = [];
  const reply = (name: string) => {
    names.push(name);
    const answered = answer(name);
    if (answered instanceof Error) throw answered;
  };
  const api: Uploads = {
    async uploadImage(name: string, type: string) {
      reply(name);
      return { path: `/opt/data/cache/images/${name}`, mime: type };
    },
    async uploadFile(name: string) {
      reply(name);
      return { path: `/opt/data/uploads/web-0123456789abcdef-${name}`, profile_home: "/opt/data" };
    },
  };
  return { api, names };
}

test("images and files go over HTTP: images named and not queued, files staged by their receipt", async () => {
  const { client, asked } = session(() => ({ attached: true, ref_text: "@file:attachments/web-0123456789abcdef-notes.md" }));
  const http = uploads(() => null);
  const second = { ...photo, name: "second.png" };
  const counted: number[] = [];
  expect(await stageAttachments(client, http.api, "live-1", [photo, notes, second], { onStaged: (done) => counted.push(done) })).toEqual({
    refs: ["@file:attachments/web-0123456789abcdef-notes.md"],
    images: [{ path: "/opt/data/cache/images/photo.png", mime: "image/png" }, { path: "/opt/data/cache/images/second.png", mime: "image/png" }],
    queued: false,
  });
  expect(http.names).toEqual(["photo.png", "notes.md", "second.png"]);
  expect(asked).toEqual([
    ["file.attach", { session_id: "live-1", name: "notes.md", staged_upload: { path: "/opt/data/uploads/web-0123456789abcdef-notes.md", profile_home: "/opt/data" } }],
  ]);
  expect(counted).toEqual([1, 2, 3]);
});

test("a gateway without the upload routes, or out of reach over HTTP, takes each kind on the socket", async () => {
  for (const failure of [new GatewayError("Not Found", 404, "Not Found"), new TypeError("fetch failed")]) {
    const { client, asked } = session((method) => (method === "file.attach" ? { attached: true, ref_text: "@file:notes.md" } : { attached: true, path: "/tmp/photo.png", mime: "image/png" }));
    const http = uploads(() => failure);
    const staged = await stageAttachments(client, http.api, "live-1", [photo, notes, { ...photo, name: "second.png" }, { ...notes, name: "more.md" }]);
    expect(staged.queued).toBe(true);
    expect(http.names).toEqual(["photo.png", "notes.md"]);
    expect(asked.map(([method, params]) => `${method} ${"data_url" in params ? "data" : ""}`.trim())).toEqual(["image.attach_bytes", "file.attach data", "image.attach_bytes", "file.attach data"]);
  }
});

test("on the socket, a file larger than one message carries is refused, by name", async () => {
  const { client, asked } = session(() => ({ attached: true }));
  const heavy = { ...notes, name: "dump.bin", bytes: new Uint8Array(7_000_000) };
  await expect(stageAttachments(client, null, "live-1", [heavy])).rejects.toThrow("dump.bin was not attached: it is over 6.0 MB, the most this gateway takes");
  expect(asked).toEqual([]);
});

test("an upload the gateway refuses over HTTP is not sent again on the socket", async () => {
  const { client, asked } = session(() => ({ attached: true }));
  const http = uploads(() => new GatewayError("Image is too large", 413, "Image is too large"));
  await expect(stageAttachments(client, http.api, "live-1", [photo])).rejects.toThrow("photo.png was not attached: Image is too large");
  expect(asked).toEqual([]);
});

test("an attachment uploaded as it was attached is only waited for; one that could not go goes with the message", async () => {
  const { client, asked } = session(() => ({ attached: true, ref_text: "@file:notes.md" }));
  const http = uploads(() => null);
  const second = { ...photo, name: "second.png" };
  const early: Promise<Uploaded | null>[] = [
    Promise.resolve({ kind: "image", image: { path: "/opt/data/cache/images/early.png", mime: "image/png" } }),
    Promise.resolve(null),
    Promise.resolve({ kind: "file", receipt: { path: "/opt/data/uploads/web-early-notes.md" } }),
  ];
  const staged = await stageAttachments(client, http.api, "live-1", [photo, second, notes], { early });
  expect(staged.images.map((image) => image.path)).toEqual(["/opt/data/cache/images/early.png", "/opt/data/cache/images/second.png"]);
  expect(staged.queued).toBe(false);
  expect(http.names).toEqual(["second.png"]);
  expect(asked[0][1].staged_upload).toEqual({ path: "/opt/data/uploads/web-early-notes.md" });
});

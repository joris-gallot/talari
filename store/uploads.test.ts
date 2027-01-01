import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { chatAgent, newConversation, sendMessage } from "./chat";
import { attachDropped, draftAttachments, removeAttachment, takeDraft } from "./composer";
import { agentAt } from "../gateway/agent";
import { adoptGateway, agentOf, removeGateway } from "./connection";
import type { DraftAttachment } from "./composer";
import { earlyState, earlyUpload, forgetEarly, uploadEarly } from "./uploads";

const gateway = new ScriptedGateway((method) => {
  switch (method) {
    case "session.create":
      return { result: { session_id: "live-9", stored_session_id: "s9", subscription_id: "sub-9", info: {} } };
    case "file.attach":
      return { result: { attached: true, ref_text: "@file:attachments/web-0000000000000001-notes.txt" } };
    case "prompt.submit":
      return { result: { status: "started", execution_generation: 1 } };
    default:
      return { result: {} };
  }
});
gateway.push(gatewayReady(true));

// Each upload waits until the test lets it through.
const held: (() => void)[] = [];
const isUpload = (url: string) => url.includes("/api/chat/image-upload") || url.includes("/api/chat/file-upload");
const rest = scriptedRest((method, url) => {
  if (method !== "POST" || !isUpload(url)) return [404, { detail: "Not Found" }];
  const n = rest.sent.filter((r) => isUpload(r.url)).length;
  const answer = url.includes("/api/chat/file-upload")
    ? { ok: true, staged_upload: { path: `/opt/data/uploads/web-${String(n).padStart(16, "0")}-notes.txt` } }
    : { ok: true, path: `/opt/data/cache/images/up${n}.png`, mime_type: "image/png" };
  return new Promise((resolve) => held.push(() => resolve([200, answer])));
});
adoptGateway(await GatewayClient.over(gateway), "http://gw", rest.fetch);

const uploaded = () => rest.sent.filter((r) => isUpload(r.url)).map((r) => ((r.body as FormData).get("file") as File).name);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
async function letThrough() {
  while (!held.length) await settle();
  held.shift()!();
  await settle();
}
const image = (name: string) => ({ file: new File([new Uint8Array(16)], name, { type: "image/png" }), name, type: "image/png", size: 16 });
const idOf = (name: string) => draftAttachments().find((a) => a.name === name)!.id;

test("images and files go up as they are attached, one after the other", async () => {
  newConversation();
  await attachDropped([], [image("a.png"), image("b.png"), { file: new File([new Uint8Array(4)], "notes.txt"), name: "notes.txt", type: "", size: 4 }]);
  await settle();
  expect([earlyState(idOf("a.png")), earlyState(idOf("b.png")), earlyState(idOf("notes.txt"))]).toEqual(["sending", "waiting", "waiting"]);
  expect(uploaded()).toEqual(["a.png"]);
  await letThrough();
  expect([earlyState(idOf("a.png")), earlyState(idOf("b.png"))]).toEqual([null, "sending"]);
  expect(await earlyUpload(idOf("a.png"), chatAgent())).toEqual({ kind: "image", image: { path: "/opt/data/cache/images/up1.png", mime: "image/png" } });
  // For another agent, it goes again with the message.
  expect(earlyUpload(idOf("a.png"), agentOf("work"))).toBe(null);
  await letThrough();
  await letThrough();
  expect(uploaded()).toEqual(["a.png", "b.png", "notes.txt"]);
  expect(await earlyUpload(idOf("notes.txt"), chatAgent())).toEqual({ kind: "file", receipt: { path: "/opt/data/uploads/web-0000000000000003-notes.txt" } });
  forgetEarly(takeDraft().attachments.map((a) => a.id));
});

test("an image taken out before its turn does not go", async () => {
  newConversation();
  const before = uploaded().length;
  await attachDropped([], [image("keep.png"), image("drop.png")]);
  await settle();
  removeAttachment(idOf("drop.png"));
  await letThrough();
  await settle();
  expect(uploaded().slice(before)).toEqual(["keep.png"]);
  forgetEarly(takeDraft().attachments.map((a) => a.id));
});

test("the message names the images already up, waits for the one on its way, and uploads none again", async () => {
  newConversation();
  const before = uploaded().length;
  await attachDropped([], [image("one.png"), image("two.png"), { file: new File([new Uint8Array(4)], "notes.txt"), name: "notes.txt", type: "", size: 4 }]);
  await letThrough();
  const sending = sendMessage("Look", takeDraft().attachments);
  await letThrough();
  await letThrough();
  expect(await sending).toBe(true);
  expect(uploaded().slice(before)).toEqual(["one.png", "two.png", "notes.txt"]);
  const attach = gateway.sent.filter((m) => m.method === "file.attach").at(-1)!.params as { staged_upload: { path: string } };
  expect(attach.staged_upload.path).toBe(`/opt/data/uploads/web-${String(before + 3).padStart(16, "0")}-notes.txt`);
  const submit = gateway.sent.filter((m) => m.method === "prompt.submit").at(-1)!.params as { attachments: { path: string }[] };
  expect(submit.attachments.map((a) => a.path)).toEqual([`/opt/data/cache/images/up${before + 1}.png`, `/opt/data/cache/images/up${before + 2}.png`]);
});

test("each gateway uploads on its own: one held up holds up no other, and one removed drops what waited for it", async () => {
  const slow = new ScriptedGateway(() => ({ result: {} }));
  slow.push(gatewayReady(true));
  // The slow gateway never answers its uploads.
  const slowRest = scriptedRest((method, url) => (method === "POST" && isUpload(url) ? new Promise(() => {}) : [404, { detail: "Not Found" }]));
  adoptGateway(await GatewayClient.over(slow), "http://slow", slowRest.fetch);
  const drafted = (id: string): DraftAttachment => ({ id, kind: "image", name: `${id}.png`, path: null, preview: null, size: 16, type: "image/png", bytes: new Uint8Array(16) });
  const before = uploaded().length;
  uploadEarly([drafted("s1"), drafted("s2")], agentAt("http://slow", "default"));
  uploadEarly([drafted("g1")], chatAgent());
  await settle();
  expect([earlyState("s1"), earlyState("s2"), earlyState("g1")]).toEqual(["sending", "waiting", "sending"]);
  await letThrough();
  expect(uploaded().slice(before)).toEqual(["g1.png"]);
  expect(earlyState("g1")).toBe(null);
  await removeGateway("http://slow");
  expect([earlyState("s1"), earlyState("s2")]).toEqual([null, null]);
  expect(earlyUpload("s2", agentAt("http://slow", "default"))).toBe(null);
  forgetEarly(["g1"]);
});

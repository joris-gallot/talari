import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { chatAgent, newConversation, sendMessage } from "./chat";
import { attachDropped, draftAttachments, removeAttachment, takeDraft } from "./composer";
import { adoptGateway, agentOf } from "./connection";
import { earlyState, earlyUpload, forgetEarly } from "./uploads";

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

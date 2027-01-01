import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, removeGateway } from "./connection";
import { platform } from "os";
import { Picture } from "talari-native";
import { asQuote, attachDropped, attachmentError, composerFocusAsked, draftAttachments, draftText, quoteIntoDraft, referInDraft, restoreDraft, setDraftText, showDraftOf, takeDraft, writeIntoDraft } from "./composer";

test("a passage becomes a Markdown quote, its blank lines kept to one", () => {
  expect(asQuote("  The timer fires.  \r\n\n\n\nRotate the key.\n")).toBe("> The timer fires.\n>\n> Rotate the key.");
  expect(asQuote(" \n ")).toBe("");
});

test("a quote joins the draft after what is written, with a line to answer it on", () => {
  showDraftOf("q1");
  quoteIntoDraft("Rotate the key.");
  expect(draftText()).toBe("> Rotate the key.\n\n");
  setDraftText(`${draftText()}Which key?  `);
  quoteIntoDraft("Update the env.");
  expect(draftText()).toBe("> Rotate the key.\n\nWhich key?\n\n> Update the env.\n\n");
  quoteIntoDraft("   ");
  expect(draftText()).toBe("> Rotate the key.\n\nWhich key?\n\n> Update the env.\n\n");
});

test("a reference joins the draft's other references, before what is written, once", () => {
  showDraftOf("r1");
  const asked = composerFocusAsked();
  referInDraft("@file:a.md");
  expect(draftText()).toBe("@file:a.md\n");
  setDraftText(`${draftText()}Compare them`);
  referInDraft("@folder:src");
  referInDraft("@file:a.md");
  expect(draftText()).toBe("@file:a.md\n@folder:src\n\nCompare them");
  expect(composerFocusAsked()).toBe(asked + 3);
});

test("a line for Hermes joins the draft after what is written, and asks for the composer's focus", () => {
  showDraftOf("w1");
  const asked = composerFocusAsked();
  writeIntoDraft("Please fix it.");
  expect(draftText()).toBe("Please fix it.");
  setDraftText(`${draftText()}  \n`);
  writeIntoDraft("And keep the colors.");
  expect(draftText()).toBe("Please fix it.\n\nAnd keep the colors.");
  expect(composerFocusAsked()).toBe(asked + 2);
});

test("each conversation keeps its draft, a new one included, and one just created keeps what is written", () => {
  showDraftOf(null);
  setDraftText("For the new one");
  showDraftOf("s1");
  expect(draftText()).toBe("");
  setDraftText("Half a question for s1");
  showDraftOf("s2");
  expect(draftText()).toBe("");
  showDraftOf("s1");
  expect(draftText()).toBe("Half a question for s1");
  showDraftOf(null);
  expect(draftText()).toBe("For the new one");
  // Its first message created it: what is written next stays.
  setDraftText("A follow-up");
  showDraftOf("s3", true);
  expect(draftText()).toBe("A follow-up");
  showDraftOf(null);
  expect(draftText()).toBe("");
  showDraftOf("s3");
  expect(draftText()).toBe("A follow-up");
  expect(draftAttachments()).toEqual([]);
});

test("a send takes the draft, and one that failed comes back before what was written since", () => {
  showDraftOf("s9");
  setDraftText("Deploy it");
  const taken = takeDraft();
  expect(taken.text).toBe("Deploy it");
  expect(draftText()).toBe("");
  setDraftText("and tell me");
  restoreDraft(taken);
  expect(draftText()).toBe("Deploy it\nand tell me");
});

test("removing the last gateway drops every draft: they were written to its conversations", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", scriptedRest(() => [200, { sessions: [], total: 0 }]).fetch);
  showDraftOf("d1");
  setDraftText("Half a question for d1");
  showDraftOf("d2");
  setDraftText("Another for d2");
  await removeGateway("http://127.0.0.1:9");
  expect(draftText()).toBe("");
  showDraftOf("d1");
  expect(draftText()).toBe("");
  showDraftOf("d2");
  expect(draftText()).toBe("");
});

/** An uncompressed gray TIFF, as a scanner writes it: ImageIO reads it as it reads a HEIC. */
function tiff(width: number, height: number): Uint8Array {
  const ifd = 8;
  const count = 9;
  const pixels = ifd + 2 + count * 12 + 4;
  // Tag, type (3 short, 4 long), value: one sample of 8 bits per pixel, one strip.
  const entries = [[256, 3, width], [257, 3, height], [258, 3, 8], [259, 3, 1], [262, 3, 1], [273, 4, pixels], [277, 3, 1], [278, 3, height], [279, 4, width * height]];
  const bytes = new Uint8Array(pixels + width * height).fill(160, pixels);
  const view = new DataView(bytes.buffer);
  bytes.set([0x49, 0x49, 42, 0]);
  view.setUint32(4, ifd, true);
  view.setUint16(ifd, count, true);
  entries.forEach(([tag, type, value], i) => {
    const at = ifd + 2 + i * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, 1, true);
    if (type === 3) view.setUint16(at + 8, value, true);
    else view.setUint32(at + 8, value, true);
  });
  return bytes;
}

// Photos are drawn again by macOS' ImageIO: elsewhere (Linux CI, the web) talari-native leaves them as they are.
const onMac = platform() === "macos" ? test : test.skip;

onMac("a photo the gateway would take only as a file is attached as a JPEG image", async () => {
  showDraftOf("p1");
  await attachDropped([], [{ file: new File([tiff(4096, 8)], "scan.tiff", { type: "image/tiff" }), name: "scan.tiff", type: "image/tiff", size: 4096 * 8 + 200 }]);
  const [attached] = takeDraft().attachments;
  expect(attached).toMatchObject({ kind: "image", name: "scan.jpg", type: "image/jpeg" });
  expect([...attached.bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
});

onMac("a camera's JPEG too heavy to send as it is goes drawn again, smaller", async () => {
  // Noise, which a JPEG cannot squeeze: 3000 by 1000 pixels weigh megabytes.
  const noise = tiff(3000, 1000);
  for (let i = noise.length - 3000 * 1000; i < noise.length; i++) noise[i] = Math.floor(Math.random() * 256);
  const photo = (await Picture.jpeg(noise, 3000))!;
  expect(photo.byteLength).toBeGreaterThan(1_500_000);
  showDraftOf("p2");
  await attachDropped([], [{ file: new File([photo], "IMG_0153.JPG", { type: "image/jpeg" }), name: "IMG_0153.JPG", type: "image/jpeg", size: photo.byteLength }]);
  const [attached] = takeDraft().attachments;
  expect(attached).toMatchObject({ kind: "image", name: "IMG_0153.jpg", type: "image/jpeg" });
  expect(attached.bytes.byteLength).toBeLessThan(photo.byteLength / 1.5);
});

test("a message that failed after the user left its conversation goes back to that conversation's draft", async () => {
  showDraftOf("f1");
  setDraftText("Look at these");
  const taken = takeDraft();
  showDraftOf("f2");
  setDraftText("Something else");
  restoreDraft(taken);
  expect(draftText()).toBe("Something else");
  showDraftOf("f1");
  expect(draftText()).toBe("Look at these");

  // A new conversation's first message: it was never listed, so the next new conversation gets it back.
  showDraftOf(null);
  setDraftText("Twenty photos");
  const first = takeDraft();
  showDraftOf("f3", true);
  showDraftOf("f2");
  restoreDraft(first);
  expect(draftText()).toBe("Something else");
  showDraftOf(null);
  expect(draftText()).toBe("Twenty photos");

  // Unless that new conversation shows again: its message goes back in the composer.
  showDraftOf(null);
  setDraftText("Ten photos");
  const shown = takeDraft();
  showDraftOf("f4", true);
  showDraftOf("f2");
  showDraftOf("f4");
  restoreDraft(shown);
  expect(draftText()).toBe("Ten photos");
});

test("images past the ten a message carries stay out, by name; other files still join", async () => {
  showDraftOf("many");
  const png = (n: number) => ({ file: new File([new Uint8Array(64)], `photo${n}.png`, { type: "image/png" }), name: `photo${n}.png`, type: "image/png", size: 64 });
  await attachDropped([], [1, 2, 3, 4, 5, 6, 7, 8].map(png));
  expect(attachmentError()).toBe(null);
  await attachDropped([], [...[9, 10, 11, 12, 13].map(png), { file: new File([new Uint8Array(8)], "notes.txt"), name: "notes.txt", type: "", size: 8 }]);
  expect(draftAttachments().map((a) => a.name)).toEqual([...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `photo${n}.png`), "notes.txt"]);
  expect(attachmentError()).toBe("photo11.png and 2 other files were not attached: a message takes 10 images at most.");
  takeDraft();
});

test("a file larger than the gateway takes in one upload is refused, by name", async () => {
  showDraftOf("big");
  const bytes = new Uint8Array(17_000_000);
  await attachDropped([], [{ file: new File([bytes], "dump.bin"), name: "dump.bin", type: "", size: bytes.length }]);
  expect(draftAttachments()).toEqual([]);
  expect(attachmentError()).toBe("dump.bin is over 16 MB.");
});

import { expect, test } from "nsh/test";
import { attachmentKind, fileSize, jpegName, previewText, promptText, redrawnAsJpeg, sendingLine, splitAttachments } from "./attachments";

test("images the gateway shows the model are images; anything else is a file", () => {
  expect(attachmentKind("Shot.PNG", "")).toBe("image");
  expect(attachmentKind("image.png", "image/png")).toBe("image");
  expect(attachmentKind("photo", "image/jpeg")).toBe("image");
  expect(attachmentKind("report.pdf", "application/pdf")).toBe("file");
  expect(attachmentKind("icon.svg", "image/svg+xml")).toBe("file");
});

test("sizes read in KB and MB", () => {
  expect(fileSize(512)).toBe("512 B");
  expect(fileSize(820_400)).toBe("820 KB");
  expect(fileSize(3_400_000)).toBe("3.4 MB");
  expect(fileSize(24_600_000)).toBe("25 MB");
});

test("the prompt carries the files' refs before the text, and a caption when it is only images", () => {
  expect(promptText("Fix it", ["@file:uploads/a.log", "@file:`uploads/b c.txt`"], 0)).toBe("@file:uploads/a.log\n@file:`uploads/b c.txt`\n\nFix it");
  expect(promptText("", [], 2)).toBe("What do you see in this image?");
  expect(promptText("", ["@file:a.txt"], 1)).toBe("@file:a.txt");
});

test("a sent or stored message splits into its words and its attachments", () => {
  const sent = splitAttachments("@file:uploads/a.log\n@file:`uploads/b c.txt`\n\nFix it", "m");
  expect(sent.text).toBe("Fix it");
  expect(sent.attachments.map((a) => [a.kind, a.name, a.path])).toEqual([
    ["file", "a.log", "uploads/a.log"],
    ["file", "b c.txt", "uploads/b c.txt"],
  ]);

  // The history's projection of a native image, and a live start's refs.
  const stored = splitAttachments("What is this?\n\n@image:/home/h/images/upload_1.png", "s");
  expect(stored).toMatchObject({ text: "What is this?", attachments: [{ kind: "image", name: "upload_1.png", path: "/home/h/images/upload_1.png" }] });
  const live = splitAttachments("What is this?", "l", ["@image:/i/upload_2.png"]);
  expect(live.attachments.map((a) => a.path)).toEqual(["/i/upload_2.png"]);

  // Uploaded over HTTP: shown by the name the user gave them, without the routes' prefixes.
  const uploaded = splitAttachments("@file:attachments/web-0123456789abcdef-notes.md\n@image:/opt/data/cache/images/dashboard_20261231_101500_0a1b2c3d_photo.png\n\nLook", "u");
  expect(uploaded.attachments.map((a) => a.name)).toEqual(["notes.md", "photo.png"]);
  expect(splitAttachments("@file:web-0123456789abcdef-", "w").attachments.map((a) => a.name)).toEqual(["web-0123456789abcdef-"]);
});

test("an image-only message drops its caption, and hints stand in for the image's part", () => {
  const raw = splitAttachments("What do you see in this image?\n\n[Image attached at: /i/x.png]\n[image]", "r");
  expect(raw.text).toBe("");
  expect(raw.attachments.map((a) => [a.kind, a.path])).toEqual([["image", "/i/x.png"]]);

  const placeholder = splitAttachments("Look\n[image]", "p");
  expect(placeholder).toMatchObject({ text: "Look", attachments: [{ kind: "image", name: "Image", path: null }] });

  // Only whole lines are refs, and a caption with nothing attached is what the user wrote.
  expect(splitAttachments("send @file:x.txt to me", "w").attachments).toEqual([]);
  expect(splitAttachments("What do you see in this image?", "c").text).toBe("What do you see in this image?");
});

test("a conversation's preview drops the refs it starts with, and names the file when nothing else was written", () => {
  expect(previewText("@file:.hermes/attachments/README.md\n\nSummarize this")).toBe("Summarize this");
  expect(previewText("@file:.hermes/attachments/README.md @image:`/tmp/my shot.png` Summarize this")).toBe("Summarize this");
  expect(previewText("@file:.hermes/attachments/README.md")).toBe("README.md");
  expect(previewText("@image:/home/hermes/.hermes/images/upload_1.png What do you see in this image?")).toBe("upload_1.png");
  expect(previewText("Email me @file:notes.md later")).toBe("Email me @file:notes.md later");
  expect(previewText("")).toBe("");
});

test("photos the gateway takes only as files are sent as JPEGs, named so", () => {
  expect(redrawnAsJpeg("IMG_0153.HEIC", "")).toBe(true);
  expect(redrawnAsJpeg("scan", "image/tiff")).toBe(true);
  expect(redrawnAsJpeg("photo.jpg", "image/jpeg")).toBe(false);
  // A camera's JPEG too heavy to send as it is is drawn again; a light one, or a heavy PNG, goes as it is.
  expect(redrawnAsJpeg("IMG_0153.JPG", "", 4_000_000)).toBe(true);
  expect(redrawnAsJpeg("photo", "image/jpeg", 2_000_000)).toBe(true);
  expect(redrawnAsJpeg("photo.jpg", "image/jpeg", 900_000)).toBe(false);
  expect(redrawnAsJpeg("screen.png", "image/png", 4_000_000)).toBe(false);
  expect(redrawnAsJpeg("notes.pdf", "application/pdf")).toBe(false);
  expect(jpegName("IMG_0153.HEIC")).toBe("IMG_0153.jpg");
  expect(jpegName("scan")).toBe("scan.jpg");
});

test("a message's attachments on their way count the one being sent", () => {
  expect(sendingLine(0, 20)).toBe("Sending 1 of 20 attachments");
  expect(sendingLine(2, 20)).toBe("Sending 3 of 20 attachments");
  expect(sendingLine(0, 1)).toBe("Sending the attachment");
});

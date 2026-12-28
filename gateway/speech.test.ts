import { expect, test } from "nsh/test";
import { spokenAudioOf, speechPieces, spokenText } from "./speech";

test("a reply is read without its code blocks", () => {
  expect(spokenText("Run this:\n\n```sh\nsystemctl restart backup\n```\n\nThen check the log.")).toBe("Run this:\n\nThen check the log.");
  expect(spokenText("Before\n~~~\ncode\n~~~\nAfter")).toBe("Before\n\nAfter");
  // A block left open runs to the end, as Markdown reads it.
  expect(spokenText("Look:\n```\nunfinished")).toBe("Look:");
  expect(spokenText("Plain `inline` code stays.")).toBe("Plain `inline` code stays.");
});

test("a reply is read in pieces of whole paragraphs, then whole sentences", () => {
  expect(speechPieces("One.\n\nTwo.", 600)).toEqual(["One.\n\nTwo."]);
  expect(speechPieces("First paragraph.\n\nSecond one.", 20)).toEqual(["First paragraph.", "Second one."]);
  expect(speechPieces("A short one. Another short one. And a third one.", 32)).toEqual(["A short one. Another short one.", "And a third one."]);
  expect(speechPieces("  \n\n ")).toEqual([]);
});

test("the voice's answer is read as audio bytes and the file they play from", () => {
  const audio = spokenAudioOf({ data_url: `data:audio/mpeg;base64,${Buffer.from("ID3abc").toString("base64")}` });
  expect(audio?.extension).toBe("mp3");
  expect(Array.from(audio?.bytes ?? [])).toEqual(Array.from(new TextEncoder().encode("ID3abc")));
  expect(spokenAudioOf({ data_url: "data:audio/wav;base64,UklGRg==" })?.extension).toBe("wav");
  expect(spokenAudioOf({ data_url: "data:image/png;base64,AAAA" })).toBe(null);
  expect(spokenAudioOf({ ok: true })).toBe(null);
});

import { expect, test } from "nsh/test";
import { hasSkinBlock, readReplySkin, replyParts } from "./skin-blocks";

const skin = JSON.stringify({ format: "talari-skin/1", id: "harbor", name: "Harbor", palette: { dark: { background: "#0e1726", primary: "#f2b84b" } } });

test("a reply's skin blocks are cut out between its Markdown, in order", () => {
  const reply = `Here is an autumn harbor:\n\n\`\`\`talari-skin\n${skin}\n\`\`\`\n\nTell me if the gold is too bright.`;
  expect(hasSkinBlock(reply)).toBe(true);
  expect(replyParts(reply)).toEqual([
    { kind: "text", text: "Here is an autumn harbor:" },
    { kind: "skin", code: skin, open: false },
    { kind: "text", text: "Tell me if the gold is too bright." },
  ]);
});

test("a skin block still being written is open, and other code blocks stay in the Markdown", () => {
  expect(replyParts("Writing it:\n\n```talari-skin\n{\"format\"")).toEqual([
    { kind: "text", text: "Writing it:" },
    { kind: "skin", code: '{"format"', open: true },
  ]);
  const quoted = "How a block looks:\n\n````markdown\n```talari-skin\n{}\n```\n````";
  expect(hasSkinBlock("```json\n{}\n```")).toBe(false);
  expect(replyParts(quoted)).toEqual([{ kind: "text", text: quoted }]);
  expect(replyParts("~~~talari-skin\n{}\n~~~")).toEqual([{ kind: "skin", code: "{}", open: false }]);
});

test("a reply's skin reads with colors, shaders, https links and the agent's pictures, and carries no file", () => {
  const reading = readReplySkin(skin);
  if ("error" in reading) throw new Error(reading.error);
  expect(reading.skin.name).toBe("Harbor");
  const generated = JSON.stringify({ ...JSON.parse(skin), background: { kind: "image", src: "/root/.hermes/cache/images/harbor.png" } });
  const read = readReplySkin(generated);
  expect("error" in read ? read.error : read.skin.background?.src).toBe("/root/.hermes/cache/images/harbor.png");
  const pictured = JSON.stringify({ ...JSON.parse(skin), background: { kind: "image", src: "assets/harbor.jpg" } });
  expect(readReplySkin(pictured)).toEqual({
    error: "A skin in a reply cannot carry files: its pictures and videos must be https links, or pictures on the agent's machine by their absolute path.",
  });
  expect(readReplySkin("{")).toEqual({ error: "This skin is not valid JSON." });
});

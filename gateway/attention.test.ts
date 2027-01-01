import { describe, expect, test } from "nsh/test";
import { attentionFor, plainText, signedBody } from "./attention";
import { decodeEvent } from "./events";
import type { ChatItem } from "./transcript";

const reply = (text: string): ChatItem => ({ id: `a:${text}`, kind: "assistant", text, reasoning: "", streaming: false, status: "complete" });
const user = (text: string): ChatItem => ({ id: `u:${text}`, kind: "user", text, pending: false });

describe("attentionFor", () => {
  test("an approval names its command", () => {
    const event = decodeEvent({ type: "approval.request", payload: { prompt_id: "p1", command: "sudo systemctl restart nginx", description: "Restarts a service" } });
    expect(attentionFor(event, [])).toEqual({ kind: "approval", body: "Asks to run sudo systemctl restart nginx" });
    expect(attentionFor(decodeEvent({ type: "approval.request", payload: { description: "Edits a system file" } }), [])?.body).toBe("Edits a system file");
  });

  test("a connection card names what it sets up", () => {
    const targets = [{ name: "echo-server", kind: "mcp", action: "install" }, { name: "github", display: "GitHub", kind: "connector", action: "connect" }];
    expect(attentionFor(decodeEvent({ type: "connection.request", payload: { op_id: "op1", targets } }), [])).toEqual({ kind: "approval", body: "Asks to set up echo-server, GitHub" });
  });

  test("a question is its text", () => {
    expect(attentionFor(decodeEvent({ type: "clarify.request", payload: { question: "Which branch?" } }), [])).toEqual({ kind: "question", body: "Which branch?" });
    expect(attentionFor(decodeEvent({ type: "clarify.request", payload: {} }), [])).toBeNull();
  });

  test("a finished turn shows its reply, an error its message, a stop nothing", () => {
    const items = [user("first"), reply("Old answer"), user("again"), reply("**Done**: the timer runs."), reply("")];
    expect(attentionFor(decodeEvent({ type: "message.complete", payload: { status: "complete" } }), items)).toEqual({ kind: "reply", body: "Done: the timer runs." });
    expect(attentionFor(decodeEvent({ type: "message.complete", payload: {} }), [user("again")])?.body).toBe("Replied.");
    expect(attentionFor(decodeEvent({ type: "message.complete", payload: { status: "error", error: "Rate limited" } }), items)).toEqual({ kind: "failed", body: "Rate limited" });
    expect(attentionFor(decodeEvent({ type: "message.complete", payload: { status: "interrupted" } }), items)).toBeNull();
  });

  test("other events ask for nothing", () => {
    expect(attentionFor(decodeEvent({ type: "message.delta", payload: { text: "Hi" } }), [])).toBeNull();
  });
});

test("plainText drops code blocks fenced either way", () => {
  expect(plainText("Run this:\n\n~~~\nrm -rf build\n~~~\n\nThen deploy.")).toBe("Run this: Then deploy.");
});

test("plainText drops Markdown and keeps it short", () => {
  expect(plainText("## Fix\n\n1. Rotate the [key](https://x.dev).\n2. Run `make`:\n\n```sh\nmake\n```\nDone.")).toBe("Fix Rotate the key. Run make: Done.");
  const long = plainText("word ".repeat(100));
  expect(long.length).toBe(180);
  expect(long.endsWith("…")).toBe(true);
});

test("with several agents a notification says which one speaks, unless its title already names it", () => {
  expect(signedBody("Asks to run npm test", "Atlas", "Release checklist", true)).toBe("Atlas: Asks to run npm test");
  expect(signedBody("Replied.", "Atlas · Lab", "Release checklist", true)).toBe("Atlas · Lab: Replied.");
  expect(signedBody("Replied.", "Atlas", "Atlas", true)).toBe("Replied.");
  expect(signedBody("Replied.", "Hermes", "Release checklist", false)).toBe("Replied.");
});

import { expect, test } from "nsh/test";
import { conversationMarkdown, exportFileName } from "./export";
import type { ChatItem } from "./transcript";

const header = { title: "Rotate the backup key", agent: "Atlas", at: new Date(2026, 11, 28) };

test("a conversation reads as its messages and replies, each reply's tools listed before its text", () => {
  const items: ChatItem[] = [
    {
      id: "u1",
      kind: "user",
      text: "Rotate the backup key",
      pending: false,
      attachments: [{ id: "a", kind: "file", name: "env.bak", path: null, preview: null, size: 12 }],
    },
    { id: "r1", kind: "assistant", text: "", reasoning: "Look first.", streaming: false, status: "complete" },
    { id: "t1", kind: "tool", toolId: "t1", name: "terminal", detail: "cat /etc/backup/env.bak", state: "done", durationS: 0.1, failure: "No such file" },
    { id: "t2", kind: "tool", toolId: "t2", name: "terminal", detail: "ls\n/etc/backup", state: "done", durationS: 0.3, failure: null },
    { id: "r2", kind: "assistant", text: "Here is the change:\n\n```sh\nsed -i 's/a/b/' env\n```\n", reasoning: "", streaming: false, status: "complete" },
    { id: "p1", kind: "approval", promptId: "p", command: "sed", description: "", choices: [], settled: false },
    { id: "c1", kind: "clarify", promptId: null, question: "Which key?", choices: [], multiSelect: false, state: "answered", answer: "The S3 one" },
    { id: "r3", kind: "assistant", text: "Done.", reasoning: "", streaming: false, status: "complete" },
    { id: "u2", kind: "user", text: "Thanks", pending: false },
    { id: "r4", kind: "assistant", text: "Half", reasoning: "", streaming: false, status: "interrupted" },
    { id: "k1", kind: "command", command: "/title Keys", output: "Renamed.", state: "done" },
  ];
  expect(conversationMarkdown(items, header)).toBe(
    [
      "# Rotate the backup key",
      "Atlas, Dec 28, 2026",
      "## You",
      "Rotate the backup key",
      "Attached: env.bak",
      "## Atlas",
      "- `terminal` cat /etc/backup/env.bak (failed)\n- `terminal` ls /etc/backup",
      "Here is the change:\n\n```sh\nsed -i 's/a/b/' env\n```",
      "> Which key?\n>\n> **You:** The S3 one",
      "Done.",
      "## You",
      "Thanks",
      "## Atlas",
      "Half",
      "*Stopped.*",
    ].join("\n\n") + "\n",
  );
});

test("the file name is the title, without what a file name cannot hold", () => {
  expect(exportFileName("Rotate the backup key")).toBe("Rotate the backup key.md");
  expect(exportFileName("a/b: c?")).toBe("a b c.md");
  expect(exportFileName("..hidden")).toBe("hidden.md");
  expect(exportFileName("  ")).toBe("Conversation.md");
  expect(exportFileName("x".repeat(200))).toBe(`${"x".repeat(80)}.md`);
});

import { expect, test } from "nsh/test";
import { canRecallNewer, canRecallOlder, historyEntries, notRecalling, type Recall, recallNewer, recallOlder, recallRing, sentTexts } from "./history";

test("the ring is the conversation's messages, then the agent's others, each once", () => {
  expect(recallRing(["Run it", " Check host2 "], ["Check host2", "/model haiku", ""])).toEqual(["Run it", "Check host2", "/model haiku"]);
  expect(historyEntries({ entries: ["a", 3, "b"] })).toEqual(["a", "b"]);
  expect(historyEntries(null)).toEqual([]);
  expect(sentTexts([{ kind: "user", text: "first" }, { kind: "assistant", text: "reply" }, { kind: "user", text: "second" }])).toEqual(["second", "first"]);
});

test("Up walks to older messages from an empty field, Down back to what was written", () => {
  const ring = () => ["newest", "older", "oldest"];
  let recall: Recall = notRecalling;
  const up = (draft: string) => {
    const step = recallOlder(recall, draft, ring);
    if (step) recall = step.recall;
    return step?.text ?? null;
  };
  const down = (draft: string) => {
    const step = recallNewer(recall, draft);
    if (step) recall = step.recall;
    return step?.text ?? null;
  };
  expect(canRecallNewer(recall, "")).toBe(false);
  expect(up("")).toBe("newest");
  expect(up("newest")).toBe("older");
  expect(up("older")).toBe("oldest");
  // The oldest: Up moves the caret again.
  expect(canRecallOlder(recall, "oldest", ring)).toBe(false);
  expect(down("oldest")).toBe("older");
  expect(down("older")).toBe("newest");
  expect(down("newest")).toBe("");
  expect(recall).toEqual(notRecalling);
});

test("a draft the user wrote, or a message brought back then edited, keeps its arrows for the caret", () => {
  const ring = () => ["newest", "older"];
  expect(canRecallOlder(notRecalling, "half written", ring)).toBe(false);
  expect(canRecallOlder(notRecalling, "", () => [])).toBe(false);
  const step = recallOlder(notRecalling, "", ring)!;
  expect(canRecallOlder(step.recall, "newest, edited", ring)).toBe(false);
  expect(canRecallNewer(step.recall, "newest, edited")).toBe(false);
  expect(canRecallNewer(step.recall, "newest")).toBe(true);
});

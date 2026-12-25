import { expect, test } from "nsh/test";
import { draftAttachments, draftText, restoreDraft, setDraftText, showDraftOf, takeDraft } from "./composer";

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

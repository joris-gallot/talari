import { expect, test } from "nsh/test";
import { disconnect } from "./connection";
import { asQuote, composerFocusAsked, draftAttachments, draftText, quoteIntoDraft, restoreDraft, setDraftText, showDraftOf, takeDraft, writeIntoDraft } from "./composer";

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

test("disconnecting drops every draft: they were written to that gateway's conversations", async () => {
  showDraftOf("d1");
  setDraftText("Half a question for d1");
  showDraftOf("d2");
  setDraftText("Another for d2");
  await disconnect();
  expect(draftText()).toBe("");
  showDraftOf("d1");
  expect(draftText()).toBe("");
  showDraftOf("d2");
  expect(draftText()).toBe("");
});

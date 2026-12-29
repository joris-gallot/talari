// The web demo's gateway behind the stores, as the app runs it in a browser, its turns played at once.
import { expect, test } from "nsh/test";
import { readReplySkin } from "../gateway/skin-blocks";
import type { ChatItem } from "../gateway/transcript";
import { chatItems, chatLoad, chatSuggestion, chatTitle, newConversation, sendMessage, turnRunning } from "../store/chat";
import { inboxRuns } from "../store/inbox";
import { profileList } from "../store/profiles";
import { allSessions, refreshSessions } from "../store/sessions";
import { startDemo } from "./start";

await startDemo({ pace: 0 });

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 3_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const lastReply = () => chatItems().findLast((item): item is Extract<ChatItem, { kind: "assistant" }> => item.kind === "assistant");

test("the demo opens on the backup timer's conversation, its calls and reasoning read back", async () => {
  await waitFor(() => chatLoad() === "ready");
  expect(chatTitle()).toBe("Why is the backup timer failing?");
  expect(chatItems().some((item) => item.kind === "tool")).toBe(true);
  expect(lastReply()?.text).toContain("exits with status 1");
});

test("the sidebar lists every agent's conversations, the Inbox their scheduled runs", async () => {
  await refreshSessions();
  const ids = allSessions().map((session) => session.id);
  expect(ids).toContain("s2");
  expect(ids).toContain("w1");
  expect(ids).toContain("r1");
  expect(ids).not.toContain("s6");
  await waitFor(() => profileList().length === 3);
  await waitFor(() => inboxRuns().length === 3);
});

test("any message gets a short turn that ends, then a suggestion", async () => {
  newConversation();
  expect(await sendMessage("What can you do?")).toBe(true);
  await waitFor(() => !turnRunning() && !!lastReply()?.text);
  expect(lastReply()!.text).toContain("scripted agent");
  await waitFor(() => chatTitle() === "What can you do");
  await waitFor(() => !!chatSuggestion(false));
  expect(allSessions()[0]?.title).toBe("What can you do");
});

test("asking for a theme streams a reply whose skin block reads as a skin", async () => {
  expect(await sendMessage("Make me a theme for the evening")).toBe(true);
  await waitFor(() => !turnRunning() && (lastReply()?.text ?? "").includes("Apply it"));
  const block = /```talari-skin\n([\s\S]*?)\n```/.exec(lastReply()!.text)?.[1] ?? "";
  const reading = readReplySkin(block);
  if ("error" in reading) throw new Error(reading.error);
  expect(reading.skin.id).toBe("horizon");
  expect(reading.skin.background?.kind).toBe("shader");
});

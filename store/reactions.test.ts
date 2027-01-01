import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import type { ChatItem } from "../gateway/transcript";
import { chatError, chatItems, openConversation, reactionOffered, reactToMessage } from "./chat";
import { adoptGateway, agentOf } from "./connection";
import { agentReactions } from "./reactions";

type Reply = { result?: unknown; error?: unknown };

let reactReply: (params: Record<string, unknown>) => Reply = (params) => ({
  result: { row_id: params.row_id ?? 8, reactions: params.emoji ? [{ emoji: params.emoji, author: "user", at: 1 }] : [] },
});
const reacts: Record<string, unknown>[] = [];
const gateway = new ScriptedGateway((method, params) => {
  if (method === "session.resume") {
    return {
      result: {
        session_id: "live-1",
        stored_session_id: "s1",
        running: false,
        info: { title: "Backups" },
        messages: [
          { role: "user", content: "Why is the timer failing?", row_id: 1 },
          { role: "assistant", content: "The key expired.", row_id: 2, display_metadata: { reactions: [{ emoji: "👍", author: "agent" }] } },
          { role: "user", content: "Show me the command.", row_id: 3 },
        ],
      },
    };
  }
  if (method === "message.react") {
    reacts.push(params as Record<string, unknown>);
    return reactReply(params as Record<string, unknown>);
  }
  if (method === "config.get") return { result: { cwd: "/home/hermes", branch: "" } };
  return { result: {} };
});
gateway.push(gatewayReady(true));

let refusal: string | null = null;
const rest = scriptedRest((method, url) => {
  if (!url.includes("/api/config")) return [200, { sessions: [], total: 0 }];
  if (method === "GET") return [200, { tts: {}, display: { message_reactions: true } }];
  return refusal ? [400, { detail: refusal }] : [200, { ok: true }];
});
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const message = (id: string) => chatItems().find((item) => item.id === id) as Extract<ChatItem, { kind: "user" | "assistant" }>;

test("a reaction shows at once, is sent for the message's row, and the gateway's list settles it", async () => {
  await openConversation({ id: "s1", agent: agentOf(null) });
  expect(reactionOffered(message("row:2"))).toBe(true);
  const leaving = reactToMessage("row:2", "❤️");
  expect(message("row:2").reactions).toEqual([{ emoji: "❤️", author: "user" }, { emoji: "👍", author: "agent" }]);
  await leaving;
  expect(reacts.at(-1)).toMatchObject({ session_id: "live-1", row_id: 2, emoji: "❤️" });
  expect(message("row:2").reactions).toEqual([{ emoji: "❤️", author: "user" }]);
});

test("pressing the user's own reaction takes it off", async () => {
  await reactToMessage("row:2", "❤️");
  expect(reacts.at(-1)).toMatchObject({ row_id: 2, emoji: null });
  expect(message("row:2").reactions).toEqual([]);
});

test("a refused reaction goes back as it was and says why", async () => {
  reactReply = () => ({ error: { code: 4040, message: "message not found in this session" } });
  await reactToMessage("row:3", "😂");
  expect(message("row:3").reactions ?? []).toEqual([]);
  expect(chatError()).toBe("The reaction was not left: message not found in this session.");
});

test("an agent's reactions switch shows at once, is merged into its config, and comes back if refused", async () => {
  const on = () => {
    const now = agentReactions.of(agentOf("work"));
    return now?.state === "ready" ? now.on : now?.state;
  };
  await agentReactions.load(agentOf("work"));
  expect(on()).toBe(true);
  const saving = agentReactions.set(agentOf("work"), false);
  expect(on()).toBe(false);
  expect(await saving).toBe(null);
  expect(rest.sent.at(-1)).toMatchObject({ method: "PUT", url: "http://127.0.0.1:9/api/config?profile=work", body: { config: { display: { message_reactions: false } } } });
  refusal = "Config is read-only.";
  expect(await agentReactions.set(agentOf("work"), true)).toBe("Reactions were not turned on: config is read-only.");
  expect(on()).toBe(false);
});

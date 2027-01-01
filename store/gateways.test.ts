import { expect, test } from "nsh/test";
import { agentAt, gatewayOf } from "../gateway/agent";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { chatAgent, chatItems, currentConversation, newConversation, openConversation } from "./chat";
import { adoptGateway, removeGateway } from "./connection";
import { type ConversationEvent, onConversationEvent } from "./following";
import { gatewayScope } from "../gateway/sessions";
import { allSessions, hasMoreSessions, listScope, loadMoreSessions, refreshSessions, setListScope, setSearchQuery } from "./sessions";

// Two gateways, each with one conversation: Home's `h1` runs on `live-h`, Lab's `l1` on `live-l`.
function gatewayWith(live: string, stored: string) {
  return new ScriptedGateway((method) =>
    method === "session.resume" ? { result: { session_id: live, stored_session_id: stored, running: true, info: { title: stored } } } : { result: {} },
  );
}

const home = "http://127.0.0.1:9";
const lab = "http://127.0.0.1:8";
const list = scriptedRest(() => [200, { sessions: [], total: 0 }]).fetch;

async function connect(socket: ScriptedGateway, origin: string) {
  socket.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(socket), origin, list);
}

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const resumes = (socket: ScriptedGateway) => socket.sent.filter((message) => message.method === "session.resume").length;

test("a conversation of another gateway than the open one's is still heard", async () => {
  const homeSocket = gatewayWith("live-h", "h1");
  const labSocket = gatewayWith("live-l", "l1");
  await connect(labSocket, lab);
  await connect(homeSocket, home);
  const onHome = agentAt(home, "default");
  const onLab = agentAt(lab, "default");
  const heard: ConversationEvent[] = [];
  onConversationEvent((event) => heard.push(event));

  await openConversation({ id: "h1", agent: onHome });
  await waitFor(() => currentConversation()?.id === "h1");
  // Lab's conversation opens, and Home's goes on in the background.
  await openConversation({ id: "l1", agent: onLab });
  await waitFor(() => currentConversation()?.id === "l1");

  homeSocket.event("approval.request", "live-h", { command: "rm -rf build", description: "clean" });
  await waitFor(() => heard.some((event) => event.event.type === "approval.request"));
  const asked = heard.find((event) => event.event.type === "approval.request")!;
  expect(asked.sessionId).toBe("h1");
  expect(asked.agent).toBe(onHome);
  expect(asked.attention?.kind).toBe("approval");
  // The open conversation is Lab's: Home's event shows nothing in it.
  expect(chatItems().some((item) => item.kind === "approval")).toBe(false);

  // Lab's event of the same live id as another of Home's would not reach Home's conversation, nor the reverse.
  labSocket.event("message.start", "live-h");
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(heard.filter((event) => event.event.type === "message.start")).toEqual([]);

  // Home reconnects: its conversation is followed again on Home, and Lab's open one is not read again.
  const labReads = resumes(labSocket);
  const homeAgain = gatewayWith("live-h", "h1");
  await connect(homeAgain, home);
  await waitFor(() => resumes(homeAgain) > 0);
  expect(homeAgain.sent.find((message) => message.method === "session.resume")?.params).toEqual({ session_id: "h1", omit_messages: true, profile: "default" });
  expect(resumes(labSocket)).toBe(labReads);
  expect(currentConversation()).toEqual({ id: "l1", agent: onLab });
});

// A stored conversation, last active `at` seconds after the epoch.
const row = (id: string, at: number) => ({ id, title: id, profile: "default", last_active: at, started_at: at });

test("the sidebar lists every gateway's conversations as one, a gateway's older rows waiting for the page that places them", async () => {
  for (const origin of [home, lab]) await removeGateway(origin);
  const homePages: Record<string, unknown[]> = { "0": [row("h1", 100), row("h2", 80)], "2": [row("h3", 60), row("h4", 40)] };
  const homeRest = scriptedRest((_, url) => [200, { sessions: homePages[new URL(url).searchParams.get("offset") ?? "0"] ?? [], total: 4 }]);
  const labRest = scriptedRest(() => [200, { sessions: [row("l1", 90), row("l2", 50)], total: 2 }]);
  for (const [origin, rest] of [[home, homeRest], [lab, labRest]] as const) {
    const socket = new ScriptedGateway(() => ({ result: {} }));
    socket.push(gatewayReady(true));
    adoptGateway(await GatewayClient.over(socket), origin, rest.fetch);
  }
  await refreshSessions();
  // Home has older pages: Lab's l2 is older than the last row Home loaded, so it waits.
  expect(allSessions().map((session) => session.id)).toEqual(["h1", "l1", "h2"]);
  expect(allSessions().map((session) => session.agent)).toEqual([agentAt(home, "default"), agentAt(lab, "default"), agentAt(home, "default")]);
  expect(hasMoreSessions()).toBe(true);

  await loadMoreSessions();
  expect(homeRest.sent.at(-1)?.url).toContain("offset=2");
  expect(allSessions().map((session) => session.id)).toEqual(["h1", "l1", "h2", "h3", "l2", "h4"]);
  expect(hasMoreSessions()).toBe(false);

  // A gateway removed takes its conversations with it.
  await removeGateway(home);
  expect(allSessions().map((session) => session.id)).toEqual(["l1", "l2"]);
});

test("the sidebar filtered to a gateway lists and searches all its agents, and no other gateway's", async () => {
  for (const origin of [home, lab]) await removeGateway(origin);
  const homeRest = scriptedRest((_, url) =>
    new URL(url).pathname.endsWith("/search") ? [200, { results: [] }] : [200, { sessions: [row("h1", 100)], total: 1 }],
  );
  const labRest = scriptedRest(() => [200, { sessions: [row("l1", 90)], total: 1 }]);
  for (const [origin, rest] of [[home, homeRest], [lab, labRest]] as const) {
    const socket = new ScriptedGateway(() => ({ result: {} }));
    socket.push(gatewayReady(true));
    adoptGateway(await GatewayClient.over(socket), origin, rest.fetch);
  }
  await refreshSessions();
  expect(allSessions().map((session) => session.id)).toEqual(["h1", "l1"]);
  const labAsked = labRest.sent.length;
  setListScope(gatewayScope(home));
  await waitFor(() => allSessions().length === 1);
  expect(allSessions().map((session) => session.id)).toEqual(["h1"]);
  expect(homeRest.sent.at(-1)?.url).toContain("profile=all");
  setSearchQuery("deploy");
  await waitFor(() => homeRest.sent.some((request) => request.url.includes("/search")));
  expect(labRest.sent.length).toBe(labAsked);
  // Its gateway removed, the filter lists every one again.
  await removeGateway(home);
  expect(listScope()).toBe(null);
  setSearchQuery("");
});

test("a new conversation under a gateway's filter starts there, not on the agent opened last on another", async () => {
  for (const origin of [home, lab]) await removeGateway(origin);
  await connect(gatewayWith("live-h", "h1"), home);
  await connect(gatewayWith("live-l", "l1"), lab);
  await openConversation({ id: "h1", agent: agentAt(home, "default") });
  await waitFor(() => currentConversation()?.id === "h1");
  newConversation();
  setListScope(gatewayScope(lab));
  expect(gatewayOf(chatAgent())).toBe(lab);
  setListScope(null);
});

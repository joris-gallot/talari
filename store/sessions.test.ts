import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf, removeGateway } from "./connection";
import { addSession, allSessions, profileFilter, searchQuery, setProfileFilter, setSearchQuery } from "./sessions";

test("removing the last gateway forgets its conversations, the agent filter and the search", async () => {
  const gateway = new ScriptedGateway(() => ({ result: {} }));
  gateway.push(gatewayReady(true));
  adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", scriptedRest(() => [200, { sessions: [], total: 0 }]).fetch);
  await new Promise((resolve) => setTimeout(resolve, 0));
  setProfileFilter(agentOf("work"));
  addSession({ id: "g1", title: "Kept from before", profile: "work", agent: agentOf("work") });
  setSearchQuery("deploy");
  expect(allSessions().map((session) => session.id)).toEqual(["g1"]);
  expect(profileFilter()).toBe(agentOf("work"));
  await removeGateway("http://127.0.0.1:9");
  expect(allSessions()).toEqual([]);
  expect(profileFilter()).toBe(null);
  expect(searchQuery()).toBe("");
});

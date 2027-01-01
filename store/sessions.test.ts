import { expect, test } from "nsh/test";
import { agentOf, disconnect } from "./connection";
import { addSession, allSessions, profileFilter, searchQuery, setProfileFilter, setSearchQuery } from "./sessions";

test("disconnecting forgets the gateway's conversations, the agent filter and the search", async () => {
  setProfileFilter(agentOf("work"));
  addSession({ id: "g1", title: "Kept from before", profile: "work", agent: agentOf("work") });
  setSearchQuery("deploy");
  expect(allSessions().map((session) => session.id)).toEqual(["g1"]);
  expect(profileFilter()).toBe(agentOf("work"));
  await disconnect();
  expect(allSessions()).toEqual([]);
  expect(profileFilter()).toBe(null);
  expect(searchQuery()).toBe("");
});

import { expect, test } from "nsh/test";
import type { SessionSummary } from "../gateway/protocol";
import { disconnect } from "./connection";
import { addSession, allSessions, profileFilter, searchQuery, setProfileFilter, setSearchQuery } from "./sessions";

test("disconnecting forgets the gateway's conversations, the agent filter and the search", async () => {
  setProfileFilter("work");
  addSession({ id: "g1", title: "Kept from before", profile: "work" } as SessionSummary);
  setSearchQuery("deploy");
  expect(allSessions().map((session) => session.id)).toEqual(["g1"]);
  expect(profileFilter()).toBe("work");
  await disconnect();
  expect(allSessions()).toEqual([]);
  expect(profileFilter()).toBe(null);
  expect(searchQuery()).toBe("");
});

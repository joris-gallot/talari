import { expect, test } from "nsh/test";
import { agentAt, gatewayOf, profileOf } from "./agent";

test("an agent is a profile of a gateway, read back whole", () => {
  const agent = agentAt("http://127.0.0.1:9120", "atlas");
  expect(profileOf(agent)).toBe("atlas");
  expect(gatewayOf(agent)).toBe("http://127.0.0.1:9120");
  expect(agentAt("b", "default")).not.toBe(agentAt("a", "default"));
});

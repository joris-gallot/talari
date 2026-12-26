import { expect, test } from "nsh/test";
import { codeOf, GatewayError, refusalOf } from "./errors";

test("a refusal's code and reason read the same over the socket and over HTTP, and nothing from other failures", () => {
  const rpc = new GatewayError("stale", 4009, "stale_generation", { revision: 3 });
  const rest = new GatewayError("session_busy (HTTP 409)", 409, "session_busy");
  expect([codeOf(rpc), refusalOf(rpc)]).toEqual([4009, "stale_generation"]);
  expect([codeOf(rest), refusalOf(rest)]).toEqual([409, "session_busy"]);
  expect([codeOf(new Error("offline")), refusalOf(new Error("offline"))]).toEqual([null, null]);
  expect([codeOf("nope"), refusalOf(undefined)]).toEqual([null, null]);
});

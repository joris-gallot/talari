import { expect, test } from "nsh/test";
import { codeOf, GatewayError, messageOf, refusalClause, refusalOf, refusalText } from "./errors";

test("a refusal's code and reason read the same over the socket and over HTTP, and nothing from other failures", () => {
  const rpc = new GatewayError("stale", 4009, "stale_generation", { revision: 3 });
  const rest = new GatewayError("session_busy (HTTP 409)", 409, "session_busy");
  expect([codeOf(rpc), refusalOf(rpc)]).toEqual([4009, "stale_generation"]);
  expect([codeOf(rest), refusalOf(rest)]).toEqual([409, "session_busy"]);
  expect([codeOf(new Error("offline")), refusalOf(new Error("offline"))]).toEqual([null, null]);
  expect([codeOf("nope"), refusalOf(undefined)]).toEqual([null, null]);
});

test("a failure's message, or the fallback when it has none", () => {
  expect(messageOf(new GatewayError("The conversation no longer exists.", 404), "Not sent.")).toBe("The conversation no longer exists.");
  expect(messageOf(new Error(""), "Not sent.")).toBe("Not sent.");
  expect(messageOf("boom", "Not sent.")).toBe("Not sent.");
});

test("a refusal reads as the gateway's sentence, never as a bare code", () => {
  expect(refusalText(new GatewayError("Title 'x' is already in use", 400, "Title 'x' is already in use"), "Not renamed.")).toBe("Title 'x' is already in use");
  expect(refusalText(new GatewayError("session_busy", 409, "session_busy"), "Not renamed.")).toBe("Not renamed.");
  expect(refusalText(new GatewayError("HTTP 502", 502), "Not renamed.")).toBe("Not renamed.");
  expect(refusalText(new GatewayError("Session is busy", 4009, "session_busy"), "Not renamed.")).toBe("Session is busy");
  expect(refusalText(new GatewayError("Invalid schedule 'soon'. Use:\n  - Interval: '30m'", 400, "Invalid schedule 'soon'. Use:\n  - Interval: '30m'"), "x")).toBe("Invalid schedule 'soon'.");
  const tooMany = new GatewayError("invalid_params", 4001, "invalid_params", { reason: "invalid_params", field: "attachments", detail: "limit is 10 images per message" });
  expect(refusalText(tooMany, "Not sent.")).toBe("Limit is 10 images per message");
  expect(refusalText(new Error("offline"), "Not renamed.")).toBe("Not renamed.");
  expect(refusalText(undefined, "Not renamed.")).toBe("Not renamed.");
});

test("a refusal as the clause after a colon: its known reason, else the gateway's sentence lowered, else the fallback", () => {
  const busy = new GatewayError("busy", 4009, "session_busy");
  expect(refusalClause(busy, "it failed", { session_busy: "it is running a turn" })).toBe("it is running a turn");
  expect(refusalClause(new GatewayError("The store is full.", 503), "it failed")).toBe("the store is full");
  expect(refusalClause(new GatewayError("Hermes is updating.", 503), "it failed")).toBe("Hermes is updating");
  expect(refusalClause(busy, "the gateway did not answer")).toBe("the gateway did not answer");
});

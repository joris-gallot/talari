import { expect, test } from "nsh/test";
import { GatewayClient } from "./client";
import { GatewayError } from "./errors";
import { decodeEvent } from "./events";
import { modelChoices, normalizeEffort } from "./models";
import { type Fetch, GatewayRest } from "./rest";
import { resultOf } from "./results";
import { gatewayReady, ScriptedGateway, scriptedRest } from "./scripted";
import { agentToolsOf, toolsetLabel } from "./tools";
import { fromRows } from "./transcript";

const malformed = (error: unknown) => error instanceof GatewayError && error.reason === "malformed";

test("a snapshot's rows that are not rows are left out, and the conversation still opens", () => {
  const snapshot = resultOf("session.resume", { session_id: "live-1", messages: [null, { role: "user", text: "Hi", row_id: 1 }, "x", { text: "no role" }, { role: "assistant", text: 42, content: "Hello" }] });
  expect(snapshot.messages?.map((row) => row.role)).toEqual(["user", "assistant"]);
  expect(fromRows(snapshot.messages ?? []).map((item) => item.kind === "user" || item.kind === "assistant" ? item.text : null)).toEqual(["Hi", "Hello"]);
});

test("a snapshot without the live session every later request names is refused, over the socket too", async () => {
  expect(() => resultOf("session.resume", null)).toThrow("The gateway did not send the conversation.");
  const gateway = new ScriptedGateway((method) => (method === "session.resume" ? { result: { messages: [] } } : { result: {} }));
  gateway.push(gatewayReady(true));
  const client = await GatewayClient.over(gateway);
  const refused = await client.forProfile(null).request("session.resume", { session_id: "s1" }).catch((error: unknown) => error);
  expect(malformed(refused)).toBe(true);
  await client.close();
});

test("a message's admission is never refused: one Talari does not know reads as taken", () => {
  expect(resultOf("prompt.submit", null)).toEqual({ status: "" });
  expect(resultOf("prompt.submit", { status: "queued", admission_id: "a1", execution_generation: "2" })).toEqual({ status: "queued", admission_id: "a1" });
});

test("a session's info of another type than its own is left out, and what it does not send stays absent", () => {
  const event = decodeEvent({ type: "session.info", session_id: "live-1", payload: { reasoning_effort: false, model: 7, cwd: "/srv", usage: { input: "many", output: 12 } } });
  if (event.type !== "session.info") throw new Error(event.type);
  expect(event.info).toEqual({ cwd: "/srv", usage: { output: 12 } });
  expect(normalizeEffort(event.info.reasoning_effort)).toBe(null);
  // Spread over the info kept, it changes only what it says.
  expect({ ...{ title: "Kept", model: "m" }, ...event.info }).toMatchObject({ title: "Kept", model: "m" });
});

test("a gateway's skins keep only the colors written as strings", () => {
  const event = decodeEvent({ type: "gateway.ready", payload: { skin: { name: "slate", colors: { a: "#111", b: 3 } }, profile_skins: { work: { colors: { c: "#222" } }, broken: "x" } } });
  if (event.type !== "gateway.ready") throw new Error(event.type);
  expect(event.ready).toEqual({ skin: { name: "slate", colors: { a: "#111" } }, profile_skins: { work: { colors: { c: "#222" } } } });
});

test("a toolset whose label is not text reads under its id", () => {
  const description = resultOf("profiles.describe", { name: "work", toolsets: [{ name: "web", label: 3, enabled: true }, { label: "no name" }] });
  const { toolsets } = agentToolsOf(description);
  expect(toolsets.map(toolsetLabel)).toEqual(["web"]);
});

test("a model's levels sent as one word, not a list, give it the whole scale", async () => {
  const rest = scriptedRest(() => [200, { providers: [{ slug: "openai", name: "OpenAI", models: ["gpt", 5], capabilities: { gpt: { reasoning_efforts: "high" } } }] }]);
  const options = await new GatewayRest("http://gw", "tok", null, rest.fetch).modelOptions();
  const [choice] = modelChoices(options);
  expect(options.providers[0].models).toEqual(["gpt"]);
  expect(choice.efforts.length).toBeGreaterThan(1);
});

test("a success that is not JSON, as a page a proxy or a sign-in wall answers in the gateway's place, is refused in words", async () => {
  const page: Fetch = async () => ({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError("Unexpected token <")) });
  const refused = await new GatewayRest("http://gw", "tok", null, page).media("/a.png").catch((error: unknown) => error);
  expect(malformed(refused)).toBe(true);
  expect((refused as Error).message).toContain("proxy");
  const empty: Fetch = async () => ({ ok: true, status: 204, json: () => Promise.reject(new SyntaxError("Unexpected end")) });
  expect(await new GatewayRest("http://gw", "tok", null, empty).removeProfile("work")).toBe(null);
});

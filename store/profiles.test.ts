import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { pickedTone, profileList, profileTone, setAgentTone } from "./profiles";

type Row = { name: string; is_default?: boolean; ui_meta?: Record<string, Record<string, unknown>>; ui_meta_revisions?: Record<string, number> };

let rows: Row[] = [
  { name: "default", is_default: true },
  { name: "work", ui_meta: { "hermes-bots": { title: "Atlas", color: "#8b5cf6", custom: true } }, ui_meta_revisions: { "hermes-bots": 3 } },
  { name: "notes" },
];
let refuse = false;

const gateway = new ScriptedGateway((method, params) => {
  if (method === "profiles.list") return { result: { profiles: rows } };
  if (method === "profiles.configure") {
    const { name, ui_meta } = params as { name: string; ui_meta: Record<string, Record<string, unknown>> };
    if (refuse) return { result: { applied: { ui_meta_conflicts: { "hermes-bots": 4 } } } };
    rows = rows.map((row) => (row.name === name ? { ...row, ui_meta: { ...row.ui_meta, ...ui_meta } } : row));
    return { result: { applied: { ui_meta: true } } };
  }
  return { result: {} };
});
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9");

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const configured = () => gateway.sent.filter((message) => message.method === "profiles.configure").map((message) => message.params);

test("an agent takes the color picked for it, else its place's in the gateway's order", async () => {
  await waitFor(() => profileList().length === 3);
  expect(profileTone(agentOf("default"))).toBe(1);
  expect(pickedTone(agentOf("default"))).toBe(null);
  // The Hermes app's violet, as the nearest of the theme's colors.
  expect(profileTone(agentOf("work"))).toBe(3);
  expect(profileTone(agentOf("notes"))).toBe(3);
});

test("a color is written where the Hermes app keeps it, beside the rest of the agent's look", async () => {
  expect(await setAgentTone(agentOf("notes"), 4)).toEqual({ kind: "saved" });
  expect(profileTone(agentOf("notes"))).toBe(4);
  expect(configured().at(-1)).toEqual({
    name: "notes",
    ui_meta: { "hermes-bots": { color: "#b16c4c", custom: true } },
    ui_meta_expected_revisions: { "hermes-bots": 0 },
  });
  expect(await setAgentTone(agentOf("work"), null)).toEqual({ kind: "saved" });
  expect(configured().at(-1)).toEqual({
    name: "work",
    ui_meta: { "hermes-bots": { title: "Atlas", color: null, custom: true } },
    ui_meta_expected_revisions: { "hermes-bots": 3 },
  });
  expect(profileTone(agentOf("work"))).toBe(2);
});

test("a color changed elsewhere meanwhile is not written over", async () => {
  refuse = true;
  expect(await setAgentTone(agentOf("default"), 5)).toEqual({ kind: "failed", message: "It changed elsewhere meanwhile: try again." });
  expect(pickedTone(agentOf("default"))).toBe(null);
  refuse = false;
});

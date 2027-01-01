import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { profileList } from "./profiles";
import { checkAgent, checkUpdates, setUpdatesOpen, updateAgent, updateCount, updateHermes, updateItems } from "./updates";

// default has weather and arxiv behind at the hub, arxiv edited on the gateway; work has an old talari-skins and fails its hub check.
let outdated = ["weather", "arxiv"];
let updates = 0;
let reads = 0;
// Hermes, behind until its update ends: its status waits, then fails to answer as the gateway restarts, then ends.
let hermesVersion = "0.14.2";
let hermesStatuses: [number, unknown][] = [];
const rest = scriptedRest((method, url) => {
  if (url.includes("/api/hermes/update/check")) {
    const behind = hermesVersion === "0.14.2" ? 4 : 0;
    return [200, { install_method: "git", current_version: hermesVersion, behind, update_available: behind > 0, can_apply: true, update_command: "hermes update" }];
  }
  if (method === "POST" && url.endsWith("/api/hermes/update")) return [200, { ok: true, name: "hermes-update", action_id: "run1" }];
  if (url.includes("/api/actions/hermes-update/status")) {
    const [status, answer] = hermesStatuses.shift() ?? [200, { running: false, exit_code: 0, action_id: "run1", lines: ["=== hermes-update completed run1 ==="] }];
    if (!hermesStatuses.length) hermesVersion = "0.14.3";
    return [status, answer];
  }
  const work = url.includes("profile=work");
  if (url.includes("/api/skills/hub/updates")) return work ? [502, { detail: "Update check failed" }] : [200, { updates: outdated.map((name) => ({ name, identifier: `official/${name}` })) }];
  if (method === "POST" && url.includes("/api/skills/hub/update")) return [200, { name: `skills-update-${++updates}` }];
  if (url.includes("/api/actions/skills-update-1/status")) {
    if (++reads < 2) return [200, { running: true, exit_code: null, lines: [] }];
    outdated = ["arxiv"];
    return [200, { running: false, exit_code: 0, lines: ["Updated 1 skill(s).", "1 skill(s) kept your local edits: arxiv."] }];
  }
  // A gateway that restarted forgot the second one.
  if (url.includes("/api/actions/")) return [404, { detail: "Unknown action" }];
  if (url.includes("/api/skills/content")) return work ? [200, { content: "---\nname: talari-skins\nversion: 0.0.1\n---\n" }] : [404, { detail: "Skill not found" }];
  return [200, { sessions: [], total: 0 }];
});
const gateway = new ScriptedGateway((method) =>
  method === "profiles.list" ? { result: { profiles: [{ name: "default", is_default: true }, { name: "work" }] } } : { result: {} },
);
gateway.push({ jsonrpc: "2.0", method: "event", params: { type: "gateway.ready", payload: {} } });
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

async function waitFor(condition: () => boolean) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 2_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const agentItem = (profile: string) => updateItems().find((item) => item.kind === "agent" && item.agent === agentOf(profile));

test("an agent's hub skills update, and those Hermes kept as edited are not offered again", async () => {
  await waitFor(() => profileList().length === 2);
  await checkAgent(agentOf("default"));
  expect(agentItem("default")).toEqual({ kind: "agent", agent: agentOf("default"), skills: ["weather", "arxiv"], work: null });

  await updateAgent(agentOf("default"));
  expect(agentItem("default")).toEqual({ kind: "agent", agent: agentOf("default"), skills: [], work: { state: "updated", kept: ["arxiv"] } });
  expect(updateCount()).toBe(0);

  // Closing the popover takes the done row away; arxiv stays left out at the next check.
  setUpdatesOpen(true);
  setUpdatesOpen(false);
  expect(agentItem("default")).toBe(undefined);
  await checkAgent(agentOf("default"));
  expect(agentItem("default")).toBe(undefined);
});

test("an update the gateway lost as it restarted fails when the skills are still behind", async () => {
  outdated = ["weather"];
  await checkAgent(agentOf("default"));
  await updateAgent(agentOf("default"));
  expect(agentItem("default")?.kind === "agent" && agentItem("default")).toMatchObject({
    skills: ["weather"],
    work: { state: "failed", message: "The gateway restarted meanwhile. Hermes did not update the skills." },
  });
  expect(updateCount()).toBe(1);
});

test("an old talari-skins is offered even when the hub could not be checked", async () => {
  await checkAgent(agentOf("work"));
  expect(agentItem("work")).toEqual({ kind: "agent", agent: agentOf("work"), skills: ["talari-skins"], work: null });
});

const hermesItem = () => updateItems().find((item) => item.kind === "hermes");

test("Hermes updates through its wait and the gateway's restart, and says the version it came back on", async () => {
  await checkUpdates();
  expect(hermesItem()).toMatchObject({ check: { current: "0.14.2", behind: 4, available: true }, work: null });

  hermesStatuses = [
    [200, { running: true, action_id: "run1", waiting_for_idle: true, can_cancel: true, wait_remaining_s: 1800, active_work: [{}, {}] }],
    [502, { detail: "Bad Gateway" }],
  ];
  const seen: string[] = [];
  const look = () => {
    const work = hermesItem()?.kind === "hermes" ? (hermesItem() as { work: { phase: string } | null }).work : null;
    if (work && seen.at(-1) !== work.phase) seen.push(work.phase);
  };
  const watching = setInterval(look, 50);
  await updateHermes("http://127.0.0.1:9");
  clearInterval(watching);
  look();
  expect(seen).toEqual(["starting", "waiting", "restarting", "done"]);
  expect(hermesItem()).toMatchObject({ check: { current: "0.14.3", available: false }, work: { phase: "done", version: "0.14.3" } });

  // Closing the popover takes the done row away.
  setUpdatesOpen(true);
  setUpdatesOpen(false);
  expect(hermesItem()).toBe(undefined);
}, 30000);

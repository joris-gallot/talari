import { expect, test } from "nsh/test";
import { GatewayClient } from "../gateway/client";
import { gatewayReady, ScriptedGateway, scriptedRest } from "../gateway/scripted";
import { adoptGateway, agentOf } from "./connection";
import { agentMemory, deleteMemory, loadMemory, memoryNote, memoryText, saveMemory } from "./memory";

const card = (source: string, body: string, fingerprint: string) => ({ source, timestamp: 1, title: body, body, fingerprint });

let memory = [card("memory", "Backups run at 3am.", "aa"), card("profile", "Prefers French.", "bb")];
let graphDown = false;
let nodeDown = false;
let refusal: [number, string] | null = null;
const rest = scriptedRest((method, url) => {
  if (url.includes("/api/learning/graph")) return graphDown ? [500, {}] : [200, { memory }];
  if (url.includes("/api/memory")) return [404, { detail: "Not Found" }];
  if (method === "GET" && url.includes("/api/learning/node?")) return nodeDown ? [500, {}] : [200, { content: "The whole entry, longer than the graph's." }];
  if (refusal && method !== "GET") return [refusal[0], { detail: refusal[1] }];
  return [200, { ok: true }];
});
const gateway = new ScriptedGateway(() => ({ result: {} }));
gateway.push(gatewayReady(false));
adoptGateway(await GatewayClient.over(gateway), "http://127.0.0.1:9", rest.fetch);

const graphReads = () => rest.sent.filter((r) => r.url.includes("/api/learning/graph")).length;
const shown = () => {
  const now = agentMemory(agentOf("work"));
  return now?.state === "ready" ? [...now.memory.notes, ...now.memory.user].map((entry) => entry.text) : now?.state;
};

test("an agent's memory is read once, a failed read tried again, and what shows stays through a failed reread", async () => {
  graphDown = true;
  await loadMemory(agentOf("work"));
  expect(shown()).toBe("failed");
  graphDown = false;
  await loadMemory(agentOf("work"));
  expect(shown()).toEqual(["Backups run at 3am.", "Prefers French."]);
  await loadMemory(agentOf("work"));
  expect(graphReads()).toBe(2);
  graphDown = true;
  await loadMemory(agentOf("work"), true);
  expect(shown()).toEqual(["Backups run at 3am.", "Prefers French."]);
  graphDown = false;
  expect(rest.sent.filter((r) => /\/api\/(learning|memory)/.test(r.url)).every((r) => r.url.endsWith("profile=work"))).toBe(true);
});

test("a removal the gateway refuses brings the entry back, with why under it", async () => {
  const now = agentMemory(agentOf("work"));
  if (now?.state !== "ready") throw new Error("not read");
  refusal = [400, "Memory file is locked."];
  await deleteMemory(agentOf("work"), now.memory.notes[0]!);
  expect(shown()).toEqual(["Backups run at 3am.", "Prefers French."]);
  expect(memoryNote(agentOf("work"))).toEqual({ text: "Memory file is locked.", tone: "destructive" });
});

test("an edit of an entry that changed meanwhile reads it again and says so; one that lands clears the line", async () => {
  const now = agentMemory(agentOf("work"));
  if (now?.state !== "ready") throw new Error("not read");
  refusal = [409, "memory node id is stale - refresh the graph"];
  memory = [card("memory", "Backups run at 4am.", "cc"), card("profile", "Prefers French.", "bb")];
  expect(await saveMemory(agentOf("work"), now.memory.notes[0]!, "Backups run at 5am.")).toEqual({ kind: "stale" });
  expect(shown()).toEqual(["Backups run at 4am.", "Prefers French."]);
  expect(memoryNote(agentOf("work"))?.tone).toBe("muted");
  refusal = null;
  const fresh = agentMemory(agentOf("work"));
  if (fresh?.state !== "ready") throw new Error("not read");
  expect(await saveMemory(agentOf("work"), fresh.memory.notes[0]!, "Backups run at 5am.")).toEqual({ kind: "saved" });
  expect(memoryNote(agentOf("work"))).toBe(null);
});

test("a cut entry is read whole for its editor, and a failed read refuses rather than giving the cut text", async () => {
  const entry = { id: "memory:memory:0:aa", shelf: "notes" as const, text: "The whole entry", cut: true };
  expect(await memoryText(agentOf("work"), entry)).toBe("The whole entry, longer than the graph's.");
  nodeDown = true;
  expect(await memoryText(agentOf("work"), entry).catch(() => "refused")).toBe("refused");
  nodeDown = false;
  expect(await memoryText(agentOf("work"), { ...entry, cut: false })).toBe("The whole entry");
});

import { computed } from "nsh";
import { expect, test } from "nsh/test";
import { agentAt } from "../gateway/agent";
import { GatewayError } from "../gateway/errors";
import { agentKey, failureOf, keyed, keyOfAgent, load, type Loaded } from "./keyed";

test("values are put, changed, kept and removed by key", () => {
  const tools = keyed<number>();
  expect(tools.get("work")).toBe(null);
  tools.put("work", 1);
  tools.put("research", 2);
  tools.update("work", (n) => n + 10);
  tools.update("missing", (n) => n + 10);
  expect(tools.all()).toEqual({ work: 11, research: 2 });
  tools.keep((n) => n > 5);
  expect(tools.all()).toEqual({ work: 11 });
  tools.remove("work");
  expect(tools.get("work")).toBe(null);
});

test("only the latest read of a key may put its answer", () => {
  const tools = keyed<string>();
  const first = tools.read("work");
  const second = tools.read("work");
  const other = tools.read("research");
  expect(first()).toBe(false);
  expect(second()).toBe(true);
  expect(other()).toBe(true);
});

test("a read started before its key was removed or everything cleared lands nowhere", () => {
  const tools = keyed<string>();
  const beforeRemove = tools.read("work");
  tools.remove("work");
  // A new read after the removal starts afresh, and the old one stays stale.
  const after = tools.read("work");
  expect(beforeRemove()).toBe(false);
  expect(after()).toBe(true);
  const beforeClear = tools.read("research");
  tools.put("research", "kept");
  tools.clear();
  expect(beforeClear()).toBe(false);
  expect(after()).toBe(false);
  expect(tools.all()).toEqual({});
});

test("an agent's values go with it, and its reads still in flight land nowhere", () => {
  const usage = keyed<number>();
  const work = agentAt("g", "work");
  const other = agentAt("g", "work-2");
  const going = usage.read(agentKey(work, 30));
  usage.put(agentKey(work, 30), 1);
  usage.put(agentKey(other, 30), 2);
  const pending = usage.read(agentKey(work, 90));
  const kept = usage.read(agentKey(other, 90));
  usage.drop(keyOfAgent(work));
  expect(usage.all()).toEqual({ [agentKey(other, 30)]: 2 });
  expect([going(), pending(), kept()]).toEqual([false, false, true]);
  const late = usage.read("research");
  usage.put("research", 3);
  usage.keep((_, key) => key !== "research");
  expect(late()).toBe(false);
});

test("a put reruns the readers of its key only", () => {
  const tools = keyed<number>();
  let work = 0;
  let research = 0;
  const readWork = computed(() => (work++, tools.get("work")));
  const readResearch = computed(() => (research++, tools.get("research")));
  readWork();
  readResearch();
  tools.put("work", 1);
  expect(readWork()).toBe(1);
  expect(readResearch()).toBe(null);
  expect([work, research]).toEqual([2, 1]);
  tools.remove("work");
  expect(readWork()).toBe(null);
  expect(research).toBe(1);
});

test("a stale value stays shown and the next load reads it again", async () => {
  const store = keyed<Loaded<{ n: number }>>();
  let reads = 0;
  const read = async () => ({ n: ++reads });
  await load(store, "a", read);
  await load(store, "a", read);
  expect(reads).toBe(1);
  store.stale();
  expect(store.isStale("a")).toBe(true);
  let release: () => void = () => {};
  const slow = () => new Promise<{ n: number }>((resolve) => (release = () => resolve({ n: ++reads })));
  const again = load(store, "a", slow);
  expect(store.get("a")).toMatchObject({ state: "ready", n: 1 });
  release();
  await again;
  expect(store.get("a")).toMatchObject({ state: "ready", n: 2 });
  expect(store.isStale("a")).toBe(false);
});

test("a failed read keeps why with it, and a read that lands forgets it", async () => {
  const store = keyed<Loaded<{ n: number }>>();
  await load(store, "a", () => Promise.reject(new GatewayError("Folder not found", 404, "Folder not found")));
  expect(failureOf(store.get("a"))).toBe("Folder not found");
  await load(store, "a", () => Promise.resolve({ n: 1 }), true);
  expect(failureOf(store.get("a"))).toBeNull();
  // A value shown stays when reading it again fails.
  await load(store, "a", () => Promise.reject(new Error("down")), true);
  expect(store.get("a")).toEqual({ state: "ready", n: 1 });
});

test("a value let go of is disposed once: replaced, removed, dropped or cleared, never while kept", () => {
  const disposed: string[] = [];
  const urls = keyed<string>((url) => disposed.push(url));
  urls.put("a", "blob:1");
  urls.put("a", "blob:1");
  urls.put("b", "blob:2");
  expect(disposed).toEqual([]);
  urls.put("a", "blob:3");
  urls.remove("b");
  expect(disposed).toEqual(["blob:1", "blob:2"]);
  urls.put("c", "blob:4");
  urls.drop((key) => key === "a");
  urls.clear();
  expect(disposed).toEqual(["blob:1", "blob:2", "blob:3", "blob:4"]);
});

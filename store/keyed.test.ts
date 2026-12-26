import { expect, test } from "nsh/test";
import { keyed } from "./keyed";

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

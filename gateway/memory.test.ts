import { expect, test } from "nsh/test";
import { agentMemoryOf, memoryCount, memoryProblem, memoryProviderOf, memoryRefusal } from "./memory";

const card = (source: string, body: string, fingerprint = "f") => ({ source, timestamp: 1, title: body.slice(0, 80), body, fingerprint });

test("the graph's cards read as entries on their shelf, each with Hermes' node id", () => {
  const memory = agentMemoryOf({
    nodes: [],
    memory: [card("memory", "Backups run at 3am.", "aa"), card("memory", "  "), card("profile", "Prefers French.\n", "bb"), card("profile", "Old one.", ""), card("other", "x"), "junk"],
  });
  expect(memory.notes).toEqual([{ id: "memory:memory:0:aa", shelf: "notes", text: "Backups run at 3am.", cut: false }]);
  // The index counts every card, as Hermes' ids do; a card without a fingerprint goes by its place.
  expect(memory.user.map((e) => e.id)).toEqual(["memory:profile:2:bb", "memory:profile:3"]);
  expect(memory.user[0].text).toBe("Prefers French.");
  expect(memoryCount(memory)).toBe(3);
  expect(agentMemoryOf(null)).toEqual({ user: [], notes: [] });
});

test("a card Hermes cut is marked so, to read it whole before an edit", () => {
  expect(agentMemoryOf({ memory: [card("memory", "x".repeat(1200))] }).notes[0].cut).toBe(true);
  expect(agentMemoryOf({ memory: [card("memory", "x".repeat(1199))] }).notes[0].cut).toBe(false);
});

test("the memory provider is named only when one is active", () => {
  expect(memoryProviderOf({ active: "honcho" })).toBe("Honcho");
  expect(memoryProviderOf({ active: "" })).toBe(null);
  expect(memoryProviderOf(null)).toBe(null);
});

test("an empty edit is refused before it is sent", () => {
  expect(memoryProblem("  \n")).toContain("remove this memory instead");
  expect(memoryProblem("Uses pnpm.")).toBe(null);
});

test("Hermes' refusals read as a line: stale entries and files past their limit", () => {
  expect(memoryRefusal("memory node id is stale - refresh the graph")).toEqual({ text: "This memory changed meanwhile: here is what the agent has now.", stale: true });
  expect(memoryRefusal("Replacement would put memory at 2,300/2,200 chars. Shorten the new content.")).toEqual({
    text: "Too long: the file would hold 2,300 characters, and Hermes keeps 2,200 at most. Shorten it.",
    stale: false,
  });
  expect(memoryRefusal("memory index 4 out of range").stale).toBe(true);
  expect(memoryRefusal("USER.md not found")).toEqual({ text: "USER.md not found", stale: false });
});

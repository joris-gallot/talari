import { expect, test } from "nsh/test";
import { contextParts, partShares } from "./context";

test("a breakdown's parts keep Hermes' order, named as Talari names them", () => {
  const result = {
    categories: [
      { id: "system_prompt", label: "System prompt", color: "#8b5cf6", tokens: 6100.4 },
      { id: "tool_definitions", label: "Tool definitions", tokens: 7400 },
      { id: "rules", label: "Rules", tokens: 0 },
      { id: "plugins", label: "Plugins", tokens: 300 },
      { id: "conversation", label: "Conversation", tokens: 12_000 },
    ],
    context_max: 200_000,
  };
  expect(contextParts(result)).toEqual([
    { id: "system_prompt", name: "System prompt", tokens: 6100 },
    { id: "tool_definitions", name: "Tools", tokens: 7400 },
    { id: "conversation", name: "Conversation", tokens: 12_000 },
  ]);
  expect(contextParts({})).toEqual([]);
  expect(contextParts(null)).toEqual([]);
});

test("each part's share of the whole", () => {
  const parts = contextParts({ categories: [{ id: "skills", tokens: 1 }, { id: "conversation", tokens: 3 }] });
  expect(partShares(parts)).toEqual([0.25, 0.75]);
  expect(partShares([])).toEqual([]);
});

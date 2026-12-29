import { expect, test } from "nsh/test";
import { unbridged } from "./bridge";

test("a bridged call is the tool it runs, with that tool's arguments", () => {
  expect(unbridged("tool_call", { calls: [{ name: "image_generate", arguments: { prompt: "a cat" } }] })).toEqual({ name: "image_generate", args: { prompt: "a cat" } });
  expect(unbridged("tool_call", { name: "vision_analyze", arguments: '{"question":"What is it?"}' })).toEqual({ name: "vision_analyze", args: { question: "What is it?" } });
  expect(unbridged("tool_call", { calls: '[{"name":"image_generate","arguments":{"prompt":"a dog"}}]' })).toEqual({ name: "image_generate", args: { prompt: "a dog" } });
  // Parameters put beside the name stand for missing arguments.
  expect(unbridged("tool_call", { calls: [{ name: "image_generate", prompt: "a fox" }] })).toEqual({ name: "image_generate", args: { prompt: "a fox" } });
});

test("a batch names its tools together and keeps the bridge's arguments; anything else stays as it is", () => {
  const batch = { calls: [{ name: "connectors__notion__SEARCH", arguments: {} }, { name: "connectors__slack__POST", arguments: {} }] };
  expect(unbridged("tool_call", batch)).toEqual({ name: "connectors__notion__SEARCH, connectors__slack__POST", args: batch });
  expect(unbridged("tool_call", { calls: "not json" })).toEqual({ name: "tool_call", args: { calls: "not json" } });
  expect(unbridged("terminal", { command: "ls" })).toEqual({ name: "terminal", args: { command: "ls" } });
});

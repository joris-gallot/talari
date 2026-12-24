import { expect, test } from "nsh/test";
import { contextPercent, displayModel, dollars, findChoice, modelChoices, modelName, normalizeEffort, tokens, usageLines } from "./models";
import type { ModelOptions } from "./protocol";

const options: ModelOptions = {
  model: "claude-sonnet-4.6",
  provider: "anthropic",
  providers: [
    {
      slug: "anthropic",
      name: "Anthropic",
      authenticated: true,
      models: ["claude-sonnet-4.6", "claude-haiku-4.5"],
      capabilities: {
        "claude-sonnet-4.6": { reasoning: true, reasoning_efforts: ["max", "low", "high", "medium"], context_window: 1_000_000 },
        "claude-haiku-4.5": { reasoning: true, persistent_reasoning: true },
      },
    },
    {
      slug: "openai",
      name: "OpenAI",
      models: ["gpt-5.5", "claude-sonnet-4.6"],
      capabilities: { "gpt-5.5": { reasoning: true, can_disable_reasoning: false, reasoning_efforts: ["none", "high", "low"] } },
    },
    { slug: "openrouter", name: "", models: ["meta-llama/llama-5-70b"], capabilities: { "meta-llama/llama-5-70b": { reasoning: false } } },
    { slug: "gemini", name: "Google", authenticated: false, models: ["gemini-3.5-pro"] },
  ],
};

test("the model list keeps the providers set up, in order, with the levels the Hermes app offers", () => {
  const choices = modelChoices(options);
  expect(choices.map((c) => c.id)).toEqual([
    "anthropic/claude-sonnet-4.6",
    "anthropic/claude-haiku-4.5",
    "openai/gpt-5.5",
    "openai/claude-sonnet-4.6",
    "openrouter/meta-llama/llama-5-70b",
  ]);
  expect(choices[0].efforts).toEqual(["low", "medium", "high", "max"]);
  expect(choices[0].contextWindow).toBe(1_000_000);
  // Undeclared: Hermes' whole scale, persistent only when the route offers it.
  expect(choices[1].efforts).toEqual(["minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"]);
  expect(choices[1].canTurnOff).toBe(true);
  // Off is a switch, not a level; it goes only when the gateway says thinking is mandatory.
  expect(choices[2].efforts).toEqual(["low", "high"]);
  expect(choices[2].canTurnOff).toBe(false);
  // Nothing said of the model: it reasons, on the scale without persistent.
  expect(choices[3].reasons).toBe(true);
  expect(choices[3].efforts).toEqual(["minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
  expect(choices[4].efforts).toEqual([]);
  expect(choices[4].canTurnOff).toBe(false);
  expect(choices[4].providerName).toBe("openrouter");
  expect(choices[4].name).toBe("Llama 5 70B");
});

test("models read by name, as the Hermes app writes them", () => {
  expect(displayModel("claude-opus-5-5")).toEqual({ name: "Opus 5.5", tag: "" });
  expect(displayModel("claude-sonnet-4-6-20260115")).toEqual({ name: "Sonnet 4.6", tag: "" });
  expect(displayModel("claude-opus-4-8[1m]")).toEqual({ name: "Opus 4.8", tag: "1M" });
  expect(displayModel("gpt-5.5-mini")).toEqual({ name: "GPT-5.5-mini", tag: "" });
  expect(displayModel("gemini-3.5-flash")).toEqual({ name: "Gemini 3.5", tag: "Flash" });
  expect(displayModel("deepseek/deepseek-v4-pro")).toEqual({ name: "DeepSeek V4 Pro", tag: "" });
  expect(displayModel("z-ai/glm-5.2")).toEqual({ name: "GLM 5.2", tag: "" });
  expect(displayModel("qwen3-235b-a22b")).toEqual({ name: "Qwen3 235B A22B", tag: "" });
  expect(modelName("grok-5-fast")).toBe("Grok 5 Fast");
});

test("a session's model is found by provider, else by name alone", () => {
  const choices = modelChoices(options);
  expect(findChoice(choices, "claude-sonnet-4.6", "openai")?.id).toBe("openai/claude-sonnet-4.6");
  expect(findChoice(choices, "claude-sonnet-4.6", null)?.id).toBe("anthropic/claude-sonnet-4.6");
  expect(findChoice(choices, "gpt-5.5", "custom")?.id).toBe("openai/gpt-5.5");
  expect(findChoice(choices, "unknown", null)).toBe(null);
  expect(findChoice(choices, null, "openai")).toBe(null);
});

test("efforts normalize the gateway's words for off and default", () => {
  expect(normalizeEffort("High")).toBe("high");
  expect(normalizeEffort("disabled")).toBe("none");
  expect(normalizeEffort("false")).toBe("none");
  expect(normalizeEffort("")).toBe(null);
  expect(normalizeEffort(null)).toBe(null);
});

test("names, counts and costs read short", () => {
  expect(tokens(950)).toBe("950");
  expect(tokens(12_400)).toBe("12.4k");
  expect(tokens(200_000)).toBe("200k");
  expect(tokens(1_000_000)).toBe("1M");
  expect(tokens(1_240_000)).toBe("1.2M");
  expect(dollars(0.004)).toBe("<$0.01");
  expect(dollars(0)).toBe("$0.00");
  expect(dollars(1.234)).toBe("$1.23");
});

test("context fill comes from the percent, else from the counts", () => {
  expect(contextPercent({ context_percent: 42.4 })).toBe(42);
  expect(contextPercent({ context_used: 50_000, context_max: 200_000 })).toBe(25);
  expect(contextPercent({ context_percent: 130 })).toBe(100);
  expect(contextPercent({ input: 10 })).toBe(null);
  expect(contextPercent(null)).toBe(null);
});

test("usage details leave out what the gateway did not report", () => {
  expect(
    usageLines({
      input: 12_400,
      output: 2_100,
      reasoning: 0,
      calls: 3,
      context_used: 18_400,
      context_max: 200_000,
      cache_hit_pct: 61.6,
      cost_usd: 0.073,
      cost_status: "estimated",
    }),
  ).toEqual([
    { label: "Context", value: "18.4k of 200k" },
    { label: "Input", value: "12.4k" },
    { label: "Output", value: "2.1k" },
    { label: "Cache hits", value: "62%" },
    { label: "Calls", value: "3" },
    { label: "Cost (estimated)", value: "$0.07" },
  ]);
  expect(usageLines({ cost_usd: 0, cost_status: "included" })).toEqual([{ label: "Cost", value: "Included in the plan" }]);
  expect(usageLines({ cost_usd: 1, cost_status: "unknown" })).toEqual([]);
  expect(usageLines({ cost_usd: 1.5, cost_status: "actual" })).toEqual([{ label: "Cost", value: "$1.50" }]);
});

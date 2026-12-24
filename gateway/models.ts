// The model list, the reasoning levels and the usage, as the composer shows them. Pure functions over gateway shapes.
import type { ModelOptions, Usage } from "./protocol";

/** A model the conversation can switch to. */
export interface ModelChoice {
  /** Unique across providers: the same model can be served by two. */
  id: string;
  model: string;
  provider: string;
  providerName: string;
  reasons: boolean;
  /** The levels it accepts, `none` first when it can stop thinking. */
  efforts: string[];
  contextWindow: number | null;
}

// The levels Hermes accepts, in rising order (`hermes_constants.VALID_REASONING_EFFORTS`); `none` turns thinking off.
const levelOrder = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"];
// A reasoning model that does not list its levels takes the common ones.
const commonLevels = ["low", "medium", "high"];

export const effortLabel: Record<string, string> = {
  none: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
  persistent: "Persistent",
};

/** A level as the menu names it; one Talari does not know reads as sent. */
export const levelName = (effort: string) => effortLabel[effort] ?? effort;

/** The gateway's level words for "thinking off". */
const offWords = new Set(["none", "false", "disabled"]);

/** A session's level, normalized: `none` for off, `null` when the model's default applies. */
export function normalizeEffort(effort: string | null | undefined): string | null {
  const value = effort?.trim().toLowerCase();
  if (!value) return null;
  return offWords.has(value) ? "none" : value;
}

export const choiceId = (provider: string, model: string) => `${provider}/${model}`;

/** Every model of the providers set up on the gateway, grouped by provider in the gateway's order. */
export function modelChoices(options: ModelOptions): ModelChoice[] {
  return options.providers
    .filter((provider) => provider.authenticated !== false)
    .flatMap((provider) =>
      (provider.models ?? []).map((model) => {
        const caps = provider.capabilities?.[model];
        const reasons = caps?.reasoning ?? false;
        const declared = caps?.reasoning_efforts?.filter((level) => level !== "none");
        const levels = reasons ? (declared?.length ? declared : commonLevels) : [];
        const efforts = [...(reasons && caps?.can_disable_reasoning ? ["none"] : []), ...sortLevels(levels)];
        return {
          id: choiceId(provider.slug, model),
          model,
          provider: provider.slug,
          providerName: provider.name || provider.slug,
          reasons,
          efforts,
          contextWindow: caps?.context_window ?? null,
        };
      }),
    );
}

function sortLevels(levels: string[]): string[] {
  const rank = (level: string) => (levelOrder.includes(level) ? levelOrder.indexOf(level) : levelOrder.length);
  return [...new Set(levels)].sort((a, b) => rank(a) - rank(b));
}

/** The choice that names a session's model: by provider and model, else by model alone (a gateway that omits the provider). */
export function findChoice(choices: readonly ModelChoice[], model: string | null, provider: string | null): ModelChoice | null {
  if (!model) return null;
  return choices.find((c) => c.model === model && (!provider || c.provider === provider)) ?? choices.find((c) => c.model === model) ?? null;
}

/** A model id as the pill shows it: without the vendor prefix routers add (`anthropic/claude-sonnet-4.6`). */
export function modelName(model: string): string {
  const slash = model.lastIndexOf("/");
  return slash >= 0 ? model.slice(slash + 1) : model;
}

/** A token count in a few characters: `950`, `12.4k`, `1.2M`. */
export function tokens(count: number): string {
  if (count < 1000) return String(Math.round(count));
  if (count < 1_000_000) return `${trim(count / 1000)}k`;
  return `${trim(count / 1_000_000)}M`;
}

const trim = (value: number) => (value >= 100 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, ""));

/** A cost in dollars, to the cent; less than a cent reads `<$0.01`. */
export function dollars(amount: number): string {
  if (amount > 0 && amount < 0.01) return "<$0.01";
  return `$${amount.toFixed(2)}`;
}

/** How full the context is, 0 to 100, when the gateway says. */
export function contextPercent(usage: Usage | null | undefined): number | null {
  if (!usage) return null;
  if (typeof usage.context_percent === "number") return clampPercent(usage.context_percent);
  if (usage.context_used && usage.context_max) return clampPercent((usage.context_used / usage.context_max) * 100);
  return null;
}

const clampPercent = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

/** One line of the usage details: its name and its value. */
export interface UsageLine {
  label: string;
  value: string;
}

/** The usage details, leaving out what the gateway did not report. */
export function usageLines(usage: Usage): UsageLine[] {
  const lines: UsageLine[] = [];
  if (usage.context_used != null && usage.context_max) lines.push({ label: "Context", value: `${tokens(usage.context_used)} of ${tokens(usage.context_max)}` });
  if (usage.input != null) lines.push({ label: "Input", value: tokens(usage.input) });
  if (usage.output != null) lines.push({ label: "Output", value: tokens(usage.output) });
  if (usage.reasoning) lines.push({ label: "Reasoning", value: tokens(usage.reasoning) });
  if (usage.cache_hit_pct != null) lines.push({ label: "Cache hits", value: `${Math.round(usage.cache_hit_pct)}%` });
  if (usage.calls) lines.push({ label: "Calls", value: String(usage.calls) });
  // `agent/usage_pricing.py`'s statuses: actual, estimated, included (in a plan), unknown.
  if (usage.cost_status === "included") lines.push({ label: "Cost", value: "Included in the plan" });
  else if (typeof usage.cost_usd === "number" && usage.cost_status !== "unknown") {
    lines.push({ label: usage.cost_status === "estimated" ? "Cost (estimated)" : "Cost", value: dollars(usage.cost_usd) });
  }
  return lines;
}

// The model list, the reasoning levels and the usage, as the composer shows them. Pure functions over gateway shapes.
import type { ModelOptions, Usage } from "./protocol";

/** A model the conversation can switch to. */
export interface ModelChoice {
  /** Unique across providers: the same model can be served by two. */
  id: string;
  model: string;
  /** How people call it ("Opus 5.5"), and its variant as a muted tag ("Flash"), if any. */
  name: string;
  tag: string;
  provider: string;
  providerName: string;
  reasons: boolean;
  /** Thinking can be turned off (the `none` level). */
  canTurnOff: boolean;
  /** The levels it accepts, in rising order, `none` left out. */
  efforts: string[];
  contextWindow: number | null;
}

// The levels Hermes accepts, in rising order (`hermes_constants.VALID_REASONING_EFFORTS`); `none` turns thinking off.
const levelOrder = ["minimal", "low", "medium", "high", "xhigh", "max", "ultra", "persistent"];

/** Where a level sits on Hermes' scale, 0 (minimal) to 1 (persistent); one Talari does not know sits in the middle. */
export function levelRank(level: string): number {
  const at = levelOrder.indexOf(level);
  return at < 0 ? 0.5 : at / (levelOrder.length - 1);
}

/** The levels from which a pick costs noticeably more (the Hermes app keeps them out of its stepping shortcut). */
export const costlyLevels: ReadonlySet<string> = new Set(["max", "ultra", "persistent"]);

/** The level a session without one runs at (the Hermes app's `DEFAULT_REASONING_EFFORT`). */
export const defaultEffort = "medium";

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

/**
 * Every model of the providers set up on the gateway, grouped by provider in the gateway's order. Its levels follow the
 * Hermes app: the declared ones, else the whole scale (`persistent` only when the route offers it); thinking can be
 * turned off unless the gateway says it cannot. A model the gateway says nothing of is taken to reason, as Hermes does.
 */
export function modelChoices(options: ModelOptions): ModelChoice[] {
  return options.providers
    .filter((provider) => provider.authenticated !== false)
    .flatMap((provider) =>
      (provider.models ?? []).map((model) => {
        const caps = provider.capabilities?.[model];
        const reasons = caps?.reasoning ?? true;
        const declared = caps?.reasoning_efforts?.length ? caps.reasoning_efforts : null;
        const scale = levelOrder.filter((level) => level !== "persistent" || caps?.persistent_reasoning);
        const efforts = reasons ? sortLevels(declared ? declared.filter((level) => level !== "none") : scale) : [];
        const { name, tag } = displayModel(model);
        return {
          id: choiceId(provider.slug, model),
          model,
          name,
          tag,
          provider: provider.slug,
          providerName: provider.name || provider.slug,
          reasons,
          canTurnOff: reasons && caps?.can_disable_reasoning !== false,
          efforts,
          contextWindow: caps?.context_window ?? null,
        };
      }),
    );
}

function sortLevels(levels: readonly string[]): string[] {
  const rank = (level: string) => (levelOrder.includes(level) ? levelOrder.indexOf(level) : levelOrder.length);
  return [...new Set(levels)].sort((a, b) => rank(a) - rank(b));
}

/** The choice that names a session's model: by provider and model, else by model alone (a gateway that omits the provider). */
export function findChoice(choices: readonly ModelChoice[], model: string | null, provider: string | null): ModelChoice | null {
  if (!model) return null;
  return choices.find((c) => c.model === model && (!provider || c.provider === provider)) ?? choices.find((c) => c.model === model) ?? null;
}

// Display names as the Hermes app writes them (`apps/desktop/src/lib/model-status-label.ts`, MIT).
const variantTags: readonly (readonly [RegExp, string])[] = [
  [/-fast$/i, "Fast"],
  [/-flash$/i, "Flash"],
  [/-thinking$/i, "Thinking"],
  [/-preview$/i, "Preview"],
  [/-latest$/i, "Latest"],
];

// Vendors' own casing, which title-casing the id loses ("Glm 5.2" for GLM 5.2).
const vendorCasing: readonly (readonly [RegExp, string])[] = [
  [/\bDeepseek\b/g, "DeepSeek"],
  [/\bGlm\b/g, "GLM"],
  [/\bMinimax\b/g, "MiniMax"],
  [/\bOpenai\b/g, "OpenAI"],
  [/\bErnie\b/g, "ERNIE"],
  [/\bMimo\b/g, "MiMo"],
  [/\bVl\b/g, "VL"],
  [/\bFp8\b/g, "FP8"],
  [/\bAi\b/g, "AI"],
];

const titleCase = (text: string) => text.replace(/\b\w/g, (char) => char.toUpperCase()).trim();

function withVendorCasing(text: string): string {
  // Parameter counts read 8B, A22B, never 8b.
  let cased = text.replace(/\b(a?)(\d+(?:\.\d+)?)b\b/gi, (_match, prefix: string, size: string) => `${prefix.toUpperCase()}${size}B`);
  for (const [pattern, replacement] of vendorCasing) cased = cased.replace(pattern, replacement);
  return cased;
}

function prettify(base: string): string {
  // Anthropic ids spell versions with hyphens (`opus-5-5`): the name is dotted ("Opus 5.5").
  if (/^claude-/i.test(base)) return withVendorCasing(titleCase(base.replace(/^claude-/i, "").replace(/(\d)-(?=\d)/g, "$1.").replace(/-/g, " ")));
  if (/^gpt-/i.test(base)) return base.replace(/^gpt-/i, "GPT-");
  return withVendorCasing(titleCase(base.replace(/-/g, " ")));
}

/** A model id as people call it: no vendor prefix, no date pin, its variant (and a `[1m]` window) as a tag. */
export function displayModel(model: string): { name: string; tag: string } {
  const trimmed = model.trim();
  let base = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  const tags: string[] = [];
  for (const [pattern, label] of variantTags) {
    if (pattern.test(base)) {
      tags.push(label);
      base = base.replace(pattern, "");
      break;
    }
  }
  const window = base.match(/\[(\d+[mk])\]$/i);
  if (window) {
    tags.push(window[1].toUpperCase());
    base = base.slice(0, -window[0].length);
  }
  base = base.replace(/-\d{8}$/, "");
  return { name: prettify(base) || trimmed || "No model", tag: tags.join(" ") };
}

/** A model's name with its tag, on one line (the button, the dialog). */
export function modelName(model: string): string {
  const { name, tag } = displayModel(model);
  return tag ? `${name} ${tag}` : name;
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

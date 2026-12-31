// An agent's usage over a period, as Agent Settings shows it: `GET /api/analytics/usage?days=` (hermes_cli/web_routers/
// analytics.py), read into totals, one entry per day, and its models and tools by use.
import { finite, record } from "./decode";

/** The periods Agent Settings offers, in days (the Hermes desktop's presets). */
export const usagePeriods = [7, 30, 90] as const;
export type UsagePeriod = (typeof usagePeriods)[number];

export interface UsageDay {
  /** Its local date, `YYYY-MM-DD`. */
  day: string;
  cost: number;
  tokens: number;
  conversations: number;
}

export interface AgentUsage {
  /** Every day of the period, oldest first; a day nothing ran is zero. */
  days: UsageDay[];
  cost: number;
  /** No provider reported what it billed: the cost is Hermes' estimate from its price list. */
  costEstimated: boolean;
  input: number;
  output: number;
  conversations: number;
  calls: number;
  /** The models used, the most tokens first. */
  models: { model: string; tokens: number; cost: number; conversations: number }[];
  /** The tools called, the most calls first, each with its share of the calls. */
  tools: { name: string; count: number; share: number }[];
}

const number = (value: unknown) => finite(value) ?? 0;
const rows = (value: unknown) => (Array.isArray(value) ? value.map(record) : []);

// What a provider billed wins over Hermes' estimate, as the Hermes desktop counts a conversation's cost.
const costOf = (actual: unknown, estimated: unknown) => number(actual) || number(estimated);

/** `date`'s local day, `YYYY-MM-DD`, as the gateway groups them (`date(started_at, 'unixepoch', 'localtime')`). */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const isDay = /^\d{4}-\d{2}-\d{2}$/;

/** The day `back` days before `day`, both `YYYY-MM-DD`. */
function dayBefore(day: string, back: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! - back)).toISOString().slice(0, 10);
}

/** The usage the gateway answered for the `period` days up to `now`. */
export function agentUsageOf(raw: unknown, period: number, now = new Date()): AgentUsage {
  const data = record(raw);
  const totals = record(data.totals);
  const byDay = new Map(
    rows(data.daily).map((row) => [
      typeof row.day === "string" ? row.day : "",
      {
        cost: costOf(row.actual_cost, row.estimated_cost),
        tokens: number(row.input_tokens) + number(row.output_tokens),
        conversations: number(row.sessions),
      },
    ]),
  );
  // The gateway's days are its machine's: one ahead of the Mac's (a UTC server, the user's evening west of it) ends
  // the period, else that day would drop off the chart while the totals count it.
  const last = [...byDay.keys()].filter((day) => isDay.test(day)).reduce((latest, day) => (day > latest ? day : latest), localDay(now));
  const days: UsageDay[] = [];
  for (let back = period - 1; back >= 0; back--) {
    const day = dayBefore(last, back);
    days.push({ day, ...(byDay.get(day) ?? { cost: 0, tokens: 0, conversations: 0 }) });
  }
  // The gateway's window starts `period` × 24 hours back, mid-day: that day's start counts with the first one.
  const first = days[0]?.day ?? "";
  for (const [day, value] of byDay) {
    if (day && day < first && days[0]) {
      days[0] = { ...days[0], cost: days[0].cost + value.cost, tokens: days[0].tokens + value.tokens, conversations: days[0].conversations + value.conversations };
    }
  }
  const models = rows(data.by_model)
    .map((row) => ({
      model: typeof row.model === "string" ? row.model : "",
      tokens: number(row.input_tokens) + number(row.output_tokens),
      cost: costOf(row.actual_cost, row.estimated_cost),
      conversations: number(row.sessions),
    }))
    .filter((row) => row.model && (row.tokens || row.cost))
    .sort((a, b) => b.tokens - a.tokens);
  const calls = rows(data.tools).reduce((sum, row) => sum + number(row.count), 0);
  const tools = rows(data.tools)
    .map((row) => ({ name: typeof row.tool === "string" ? row.tool : "", count: number(row.count), share: calls ? number(row.count) / calls : 0 }))
    .filter((row) => row.name && row.count)
    .sort((a, b) => b.count - a.count);
  const actual = number(totals.total_actual_cost);
  return {
    days,
    cost: actual || number(totals.total_estimated_cost),
    costEstimated: !actual && number(totals.total_estimated_cost) > 0,
    input: number(totals.total_input),
    output: number(totals.total_output),
    conversations: number(totals.total_sessions),
    calls: number(totals.total_api_calls),
    models,
    tools,
  };
}

/** What the daily chart plots: the cost, else the tokens when nothing was billed (a local model, a plan). */
export function chartedMeasure(usage: AgentUsage): "cost" | "tokens" {
  return usage.cost > 0 ? "cost" : "tokens";
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A `YYYY-MM-DD` day as the chart names it: `Dec 12`. */
export function dayLabel(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return month >= 1 && month <= 12 && date ? `${months[month - 1]} ${date}` : day;
}

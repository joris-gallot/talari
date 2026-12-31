import { expect, test } from "nsh/test";
import { agentUsageOf, chartedMeasure, dayLabel, localDay } from "./usage";

const now = new Date(2026, 11, 28, 15, 0);

test("every day of the period shows, oldest first, a day nothing ran at zero", () => {
  const usage = agentUsageOf({ daily: [{ day: "2026-12-27", input_tokens: 900, output_tokens: 100, estimated_cost: 0.5, actual_cost: 0, sessions: 2 }] }, 3, now);
  expect(usage.days).toEqual([
    { day: "2026-12-26", cost: 0, tokens: 0, conversations: 0 },
    { day: "2026-12-27", cost: 0.5, tokens: 1000, conversations: 2 },
    { day: "2026-12-28", cost: 0, tokens: 0, conversations: 0 },
  ]);
});

test("the gateway's window starts mid-day: that day counts with the first one", () => {
  const usage = agentUsageOf({ daily: [{ day: "2026-12-25", sessions: 1, estimated_cost: 0.2 }, { day: "2026-12-26", sessions: 1, estimated_cost: 0.1 }] }, 3, now);
  expect(usage.days[0]).toMatchObject({ day: "2026-12-26", conversations: 2 });
  expect(usage.days[0].cost).toBeCloseTo(0.3);
});

test("a gateway whose day is ahead of the Mac's ends the period on its own day, not losing it", () => {
  // A UTC server on the Mac's evening west of it: the gateway is already on the 29th.
  const evening = new Date(2026, 11, 28, 21, 0);
  const usage = agentUsageOf({ daily: [{ day: "2026-12-28", sessions: 1, estimated_cost: 0.1 }, { day: "2026-12-29", sessions: 2, estimated_cost: 0.4 }] }, 3, evening);
  expect(usage.days.map((day) => [day.day, day.conversations])).toEqual([
    ["2026-12-27", 0],
    ["2026-12-28", 1],
    ["2026-12-29", 2],
  ]);
  // Across a month and a year.
  const newYear = agentUsageOf({ daily: [{ day: "2027-01-01", sessions: 1 }] }, 2, new Date(2026, 11, 31, 22, 0));
  expect(newYear.days.map((day) => day.day)).toEqual(["2026-12-31", "2027-01-01"]);
});

test("what a provider billed wins over Hermes' estimate", () => {
  const billed = agentUsageOf({ totals: { total_actual_cost: 4.2, total_estimated_cost: 3.9, total_sessions: 3 } }, 7, now);
  expect([billed.cost, billed.costEstimated]).toEqual([4.2, false]);
  const estimated = agentUsageOf({ totals: { total_actual_cost: 0, total_estimated_cost: 3.9 } }, 7, now);
  expect([estimated.cost, estimated.costEstimated]).toEqual([3.9, true]);
  expect(agentUsageOf({ totals: {} }, 7, now).costEstimated).toBe(false);
});

test("models rank by tokens and tools by calls, each with its share", () => {
  const usage = agentUsageOf(
    {
      by_model: [
        { model: "haiku", input_tokens: 100, output_tokens: 0, estimated_cost: 0.01, sessions: 1 },
        { model: "sonnet", input_tokens: 900, output_tokens: 100, estimated_cost: 0.2, sessions: 4 },
        { model: "unused", input_tokens: 0, output_tokens: 0, sessions: 1 },
      ],
      tools: [{ tool: "read_file", count: 1 }, { tool: "terminal", count: 3 }],
    },
    7,
    now,
  );
  expect(usage.models.map((m) => [m.model, m.tokens])).toEqual([["sonnet", 1000], ["haiku", 100]]);
  expect(usage.tools).toEqual([{ name: "terminal", count: 3, share: 0.75 }, { name: "read_file", count: 1, share: 0.25 }]);
});

test("an answer of the wrong shape reads as no use, and the chart plots tokens when nothing was billed", () => {
  const usage = agentUsageOf("oops", 2, now);
  expect(usage).toMatchObject({ cost: 0, conversations: 0, models: [], tools: [] });
  expect(usage.days.map((d) => d.day)).toEqual(["2026-12-27", "2026-12-28"]);
  expect(chartedMeasure(usage)).toBe("tokens");
  expect(chartedMeasure({ ...usage, cost: 1 })).toBe("cost");
});

test("days read as the chart names them", () => {
  expect(localDay(new Date(2026, 0, 5))).toBe("2026-01-05");
  expect(dayLabel("2026-12-12")).toBe("Dec 12");
  expect(dayLabel("nope")).toBe("nope");
});

import { expect, test } from "nsh/test";
import { decodeEvent, type GatewayEvent } from "./events";
import { dismissSuggestion, noSuggestion, offeredSuggestion, type SuggestionTrack, trackSuggestion } from "./suggestion";

const event = (type: string, payload: Record<string, unknown> = {}): GatewayEvent => decodeEvent({ type, payload });
const play = (events: GatewayEvent[], from: SuggestionTrack = noSuggestion) => events.reduce(trackSuggestion, from);
const idle = { hasDraft: false, busy: false };

test("a suggestion for the turn that just ended is offered to an empty, idle composer", () => {
  const track = play([event("message.start", { turn_id: "t1" }), event("message.complete"), event("prompt.suggestion", { text: "  Run it again ", turn_id: "t1" })]);
  expect(offeredSuggestion(track, idle)).toBe("Run it again");
  expect(offeredSuggestion(track, { hasDraft: true, busy: false })).toBe(null);
  expect(offeredSuggestion(track, { hasDraft: false, busy: true })).toBe(null);
  // The next turn takes it away.
  expect(offeredSuggestion(trackSuggestion(track, event("message.start", { turn_id: "t2" })), idle)).toBe(null);
});

test("a suggestion for another turn, before the turn ended, or empty is not offered", () => {
  const started = play([event("message.start", { turn_id: "t2" })]);
  expect(offeredSuggestion(trackSuggestion(started, event("prompt.suggestion", { text: "Early", turn_id: "t2" })), idle)).toBe(null);
  const ended = trackSuggestion(started, event("message.complete"));
  expect(offeredSuggestion(trackSuggestion(ended, event("prompt.suggestion", { text: "Old", turn_id: "t1" })), idle)).toBe(null);
  expect(offeredSuggestion(trackSuggestion(ended, event("prompt.suggestion", { text: "  ", turn_id: "t2" })), idle)).toBe(null);
  const anonymous = play([event("message.start"), event("message.complete"), event("prompt.suggestion", { text: "Hi", turn_id: "t3" })]);
  expect(offeredSuggestion(anonymous, idle)).toBe(null);
});

test("Escape hides the suggestion until the next turn brings one", () => {
  const offered = play([event("message.start", { turn_id: "t1" }), event("message.complete"), event("prompt.suggestion", { text: "Deploy", turn_id: "t1" })]);
  const hidden = dismissSuggestion(offered);
  expect(offeredSuggestion(hidden, idle)).toBe(null);
  const next = play([event("message.start", { turn_id: "t2" }), event("message.complete"), event("prompt.suggestion", { text: "Check it", turn_id: "t2" })], hidden);
  expect(offeredSuggestion(next, idle)).toBe("Check it");
  expect(dismissSuggestion(noSuggestion)).toBe(noSuggestion);
});

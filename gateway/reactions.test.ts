import { expect, test } from "nsh/test";
import { ownReaction, pressReaction, reactionSent, reactionsChange, reactionsOf, reactionsOn, storedReactions } from "./reactions";

test("reactions are read one per author, the user's first, what is not one left out", () => {
  expect(reactionsOf([
    { emoji: "👍", author: "agent", at: 1 },
    { emoji: "❤️", author: "user", at: 2, seen: true },
    { emoji: " ", author: "user" },
    { emoji: "😂", author: "someone" },
    "❓",
  ])).toEqual([{ emoji: "❤️", author: "user" }, { emoji: "👍", author: "agent" }]);
  expect(reactionsOf(null)).toEqual([]);
});

test("a stored row's reactions come from its display_metadata, an object or its JSON", () => {
  const metadata = { reactions: [{ emoji: "‼️", author: "user", at: 3 }] };
  expect(storedReactions(metadata)).toEqual([{ emoji: "‼️", author: "user" }]);
  expect(storedReactions(JSON.stringify(metadata))).toEqual([{ emoji: "‼️", author: "user" }]);
  expect(storedReactions("{not json")).toEqual([]);
  expect(storedReactions({ model_only: true })).toEqual([]);
  expect(storedReactions(undefined)).toEqual([]);
});

test("a press replaces the user's reaction, and pressing theirs takes it off; the agent's stays", () => {
  const agent = { emoji: "👍", author: "agent" } as const;
  expect(pressReaction([agent], "❤️")).toEqual([{ emoji: "❤️", author: "user" }, agent]);
  expect(pressReaction([{ emoji: "❤️", author: "user" }, agent], "😂")).toEqual([{ emoji: "😂", author: "user" }, agent]);
  expect(pressReaction([{ emoji: "❤️", author: "user" }, agent], "❤️")).toEqual([agent]);
  expect(reactionSent([{ emoji: "❤️", author: "user" }], "❤️")).toBeNull();
  expect(reactionSent([{ emoji: "❤️", author: "agent" }], "❤️")).toBe("❤️");
  expect(ownReaction([agent, { emoji: "❓", author: "user" }])).toBe("❓");
  expect(ownReaction(undefined)).toBeNull();
});

test("an agent's reactions are on only when its config says so", () => {
  expect(reactionsOn({ display: { message_reactions: true } })).toBe(true);
  expect(reactionsOn({ display: { message_reactions: "yes" } })).toBe(false);
  expect(reactionsOn({ tts: {} })).toBe(false);
  expect(reactionsOn(null)).toBe(false);
  expect(reactionsChange(false)).toEqual({ config: { display: { message_reactions: false } } });
});

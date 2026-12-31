// Emoji reactions on a conversation's messages, Hermes' Tapbacks (gateway/session_reactions.py): one per author on a
// message, the user's and the agent's, stored with the message (`display_metadata.reactions`).
import { isRecord, nonEmpty, record, records } from "./decode";

export type ReactionAuthor = "user" | "agent";

export interface Reaction {
  emoji: string;
  author: ReactionAuthor;
}

/** The six offered, Apple's Tapbacks in its order, as Hermes' own app offers them. */
export const quickReactions = ["❤️", "👍", "👎", "😂", "‼️", "❓"] as const;

/** A list of reactions as the gateway sends it, the user's first; what is not one is left out. */
export function reactionsOf(value: unknown): Reaction[] {
  const all = records(value).flatMap((entry): Reaction[] => {
    const emoji = nonEmpty(entry.emoji);
    const author = entry.author === "agent" ? "agent" : entry.author === "user" ? "user" : null;
    return emoji && author ? [{ emoji, author }] : [];
  });
  // One per author: the last one stands.
  const byAuthor = new Map(all.map((reaction) => [reaction.author, reaction]));
  return (["user", "agent"] as const).flatMap((author) => byAuthor.get(author) ?? []);
}

/** A stored row's `display_metadata`, an object or its JSON: empty when neither. */
export function storedMetadata(metadata: unknown): Record<string, unknown> {
  let value = metadata;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}

/** The reactions a stored row carries, in its `display_metadata`. */
export function storedReactions(metadata: unknown): Reaction[] {
  return reactionsOf(storedMetadata(metadata).reactions);
}

/** The user's reaction once `emoji` is pressed: it replaces theirs, or takes it off when it is the same. */
export function pressReaction(reactions: readonly Reaction[], emoji: string): Reaction[] {
  const mine = reactions.find((reaction) => reaction.author === "user");
  const others = reactions.filter((reaction) => reaction.author !== "user");
  return mine?.emoji === emoji ? others : [{ emoji, author: "user" }, ...others];
}

/** What `message.react` is sent for a press: the emoji, or `null` to take the user's off. */
export const reactionSent = (reactions: readonly Reaction[], emoji: string): string | null =>
  reactions.some((reaction) => reaction.author === "user" && reaction.emoji === emoji) ? null : emoji;

/** The user's own reaction, `null` when they left none. */
export const ownReaction = (reactions: readonly Reaction[] | undefined): string | null =>
  reactions?.find((reaction) => reaction.author === "user")?.emoji ?? null;

/** Whether an agent's config lets it see and leave reactions (`display.message_reactions`, off unless set). */
export const reactionsOn = (config: unknown): boolean => record(record(config).display).message_reactions === true;

/** The body of the `PUT /api/config` that turns an agent's reactions on or off. */
export const reactionsChange = (on: boolean) => ({ config: { display: { message_reactions: on } } });

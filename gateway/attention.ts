// What of a conversation's events is worth a system notification: what the agent waits on, and how a turn ended.
import type { GatewayEvent } from "./events";
import { withoutCodeBlocks } from "./markdown";
import type { ChatItem } from "./transcript";

export interface Attention {
  kind: "approval" | "question" | "reply" | "failed";
  /** The notification's text, plain and short. */
  body: string;
}

const bodyLength = 180;

/** The attention `event` asks for, read against the items it already applied to; `null` for none. */
export function attentionFor(event: GatewayEvent, items: readonly ChatItem[]): Attention | null {
  switch (event.type) {
    case "approval.request": {
      const command = event.command.trim();
      return { kind: "approval", body: command ? `Asks to run ${shorten(command)}` : shorten(event.description.trim()) || "Asks to run a command" };
    }
    case "connection.request": {
      const names = event.operation.targets.map((target) => target.title);
      return { kind: "approval", body: shorten(names.length ? `Asks to set up ${names.join(", ")}` : "Asks to set up connections") };
    }
    case "clarify.request": {
      const question = event.question.trim();
      return question ? { kind: "question", body: shorten(question) } : null;
    }
    case "message.complete": {
      // Stopped by the user, who knows already.
      if (event.status === "interrupted" || event.final === "silent") return null;
      if (event.status === "error") return { kind: "failed", body: shorten(event.error.trim()) || "The turn ended with an error." };
      return { kind: "reply", body: plainText(lastReply(items)?.text ?? "") || "Replied." };
    }
    default:
      return null;
  }
}

/** A reply's Markdown as a notification shows it: code blocks out, marks off, on one line. */
export function plainText(markdown: string): string {
  const text = withoutCodeBlocks(markdown)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~|`)(?=\S)([^\n]*?\S)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
  return shorten(text);
}

/** The turn's last reply that has some text, not looking past the user's message; `null` when it wrote none. */
export function lastReply(items: readonly ChatItem[]): Extract<ChatItem, { kind: "assistant" }> | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "user" && !item.steer) break;
    if (item.kind === "assistant" && item.text.trim()) return item;
  }
  return null;
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > bodyLength ? `${line.slice(0, bodyLength - 1).trimEnd()}…` : line;
}

/** A notification's text: with several agents, who says it, unless its title already names them (not titled yet). */
export function signedBody(body: string, agent: string, title: string, severalAgents: boolean): string {
  return severalAgents && title !== agent ? `${agent}: ${body}` : body;
}

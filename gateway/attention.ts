// What of a conversation's events is worth a system notification: what the agent waits on, and how a turn ended.
import type { GatewayEvent } from "./protocol";
import type { ChatItem } from "./transcript";

export interface Attention {
  kind: "approval" | "question" | "reply" | "failed";
  /** The notification's text, plain and short. */
  body: string;
}

const bodyLength = 180;

/** The attention `event` asks for, read against the items it already applied to; `null` for none. */
export function attentionFor(event: GatewayEvent, items: readonly ChatItem[]): Attention | null {
  const p = event.payload ?? {};
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  switch (event.type) {
    case "approval.request": {
      const command = text(p.command);
      return { kind: "approval", body: command ? `Asks to run ${shorten(command)}` : shorten(text(p.description)) || "Asks to run a command" };
    }
    case "clarify.request": {
      const question = text(p.question);
      return question ? { kind: "question", body: shorten(question) } : null;
    }
    case "message.complete": {
      // Stopped by the user, who knows already.
      if (p.status === "interrupted") return null;
      if (p.status === "error") return { kind: "failed", body: shorten(text(p.error)) || "The turn ended with an error." };
      return { kind: "reply", body: plainText(lastReply(items)) || "Replied." };
    }
    default:
      return null;
  }
}

/** A reply's Markdown as a notification shows it: code blocks out, marks off, on one line. */
export function plainText(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/(\*\*|__|\*|_|~~|`)(?=\S)([^\n]*?\S)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
  return shorten(text);
}

/** The text of the turn's last reply that has some, not looking past the user's message. */
function lastReply(items: readonly ChatItem[]): string {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind === "user" && !item.steer) break;
    if (item.kind === "assistant" && item.text.trim()) return item.text;
  }
  return "";
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > bodyLength ? `${line.slice(0, bodyLength - 1).trimEnd()}…` : line;
}

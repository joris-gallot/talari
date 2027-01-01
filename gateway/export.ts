// A conversation as a Markdown file: what the user wrote, what the agent answered, and the steps between in short.
import type { ChatItem } from "./transcript";

/** What the file says above the messages. */
export interface ExportHeader {
  title: string;
  /** The agent's name, which heads its replies. */
  agent: string;
  /** When it was exported. */
  at: Date;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** The Markdown of a conversation's items: one section per message and per reply, its tools listed before the text. */
export function conversationMarkdown(items: readonly ChatItem[], header: ExportHeader): string {
  const date = `${months[header.at.getMonth()]} ${header.at.getDate()}, ${header.at.getFullYear()}`;
  const blocks: string[] = [`# ${oneLine(header.title)}`, `${header.agent}, ${date}`];
  // The section the next block goes in: a reply's steps and texts share one heading until the user writes again.
  let speaker: "user" | "agent" | null = null;
  const under = (who: "user" | "agent") => {
    if (speaker !== who) blocks.push(`## ${who === "user" ? "You" : header.agent}`);
    speaker = who;
  };
  let tools: string[] = [];
  const endTools = () => {
    if (tools.length) blocks.push(tools.join("\n"));
    tools = [];
  };
  for (const item of items) {
    if (item.kind !== "tool") endTools();
    switch (item.kind) {
      case "user": {
        speaker = null;
        under("user");
        if (item.text.trim()) blocks.push(item.text.trim());
        if (item.attachments?.length) blocks.push(`Attached: ${item.attachments.map((file) => file.name).join(", ")}`);
        break;
      }
      case "assistant":
        if (!item.text.trim() && item.status !== "interrupted") break;
        under("agent");
        if (item.text.trim()) blocks.push(item.text.trim());
        if (item.status === "interrupted") blocks.push("*Stopped.*");
        break;
      case "tool": {
        under("agent");
        const detail = oneLine(item.detail);
        const state = item.state === "running" ? " (running)" : item.failure ? " (failed)" : "";
        tools.push(`- \`${item.name}\`${detail ? ` ${detail}` : ""}${state}`);
        break;
      }
      case "clarify": {
        under("agent");
        const answer = item.state === "answered" ? item.answer : item.state === "skipped" ? "*Skipped.*" : item.state === "closed" ? "*Not answered.*" : null;
        blocks.push([`> ${oneLine(item.question)}`, ...(answer ? [">", `> **You:** ${answer}`] : [])].join("\n"));
        break;
      }
      case "notice":
        under("agent");
        blocks.push(`*${oneLine(item.text)}*`);
        break;
      // An approval waiting and a command's output are the window's, not the conversation's.
      case "approval":
      case "connection":
      case "review":
      case "command":
        break;
    }
  }
  endTools();
  return `${blocks.join("\n\n")}\n`;
}

/** The file name a save dialog suggests: the title, without what a file name cannot hold. */
export function exportFileName(title: string): string {
  const name = oneLine(title.replace(/[/\\:*?"<>|]/g, " ")).replace(/^\.+/, "").slice(0, 80).trim();
  return `${name || "Conversation"}.md`;
}

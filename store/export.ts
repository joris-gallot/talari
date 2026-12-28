// The open conversation saved as a Markdown file where the user picks, from the header's menu or File.
import { writeFile } from "fs/promises";
import { signal } from "nsh";
import { FileDialog } from "nsh/desktop";
import { conversationMarkdown, exportFileName } from "../gateway/export";
import { sessionTitle } from "../gateway/sessions";
import { chatItems, chatProfile, chatShowsMessages, chatTitle, currentSessionId } from "./chat";
import { agentName } from "./profiles";
import { findSession } from "./sessions";

// Why the last export failed, for the conversation it was asked from.
const failure = signal<{ session: string; text: string } | null>(null);

/** Why exporting the open conversation failed, until another export or another conversation. */
export const exportError = () => {
  const last = failure();
  return last && last.session === currentSessionId() ? last.text : null;
};

/** Whether the open conversation can be exported: a stored one with messages. */
export const exportable = () => !!currentSessionId() && chatShowsMessages();

/** Asks where to save the open conversation, then writes it there as Markdown. */
export async function exportConversation(): Promise<void> {
  const session = currentSessionId();
  if (!session || !exportable()) return;
  const listed = findSession(session);
  const title = chatTitle() ?? (listed ? sessionTitle(listed) : "Conversation");
  // The conversation as asked for: another one may open while the dialog shows.
  const markdown = conversationMarkdown(chatItems(), { title, agent: agentName(chatProfile()), at: new Date() });
  failure.set(null);
  let path: string | null;
  try {
    path = await FileDialog.saveFile({
      fileName: exportFileName(title),
      filters: [{ name: "Markdown", extensions: ["md"] }],
      buttonLabel: "Export",
    });
  } catch {
    failure.set({ session, text: "The save dialog did not open." });
    return;
  }
  if (!path) return;
  try {
    await writeFile(path, markdown);
  } catch {
    failure.set({ session, text: "The conversation could not be saved there." });
  }
}

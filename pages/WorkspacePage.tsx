// The connected app: the conversations beside the open one.
import { keymap, LayoutAnimation, signal, Text, View } from "nsh";
import { Conversation } from "../components/Conversation";
import { ConversationMenuItems, type RenameDraft, RenameDialog } from "../components/ConversationActions";
import { Sidebar } from "../components/Sidebar";
import type { SessionSummary } from "../gateway/protocol";
import { chatTitle, currentSessionId, newConversation, turnRunning } from "../store/chat";
import { connectionState, reconnectNow } from "../store/connection";
import { allSessions, searchResults, sessionTitle } from "../store/sessions";
import { Button, IconButton, MenuButton, StatusDot, type StatusTone, WindowBar } from "../ui";

export function WorkspacePage() {
  const sidebar = signal(true);
  const toggleSidebar = () => {
    LayoutAnimation.configureNext({ duration: 240 });
    sidebar.update((shown) => !shown);
  };
  keymap.bind("mod+b", toggleSidebar);
  keymap.bind("mod+n", newConversation);
  const rename = signal<RenameDraft | null>(null);
  const startRename = (session: SessionSummary) => rename.set({ session, title: sessionTitle(session) });

  return (
    <View class="flex-1 flex-row bg-background">
      <If when={sidebar()}>
        <Sidebar onHide={toggleSidebar} onRename={startRename} />
      </If>
      <View class="flex-1 min-w-0">
        <WindowBar bordered>
          <If when={!sidebar()}>
            <IconButton icon="panel-left" label="Show sidebar" shortcut={keymap.label("mod+b")} onPress={toggleSidebar} />
            <IconButton icon="plus" label="New conversation" shortcut={keymap.label("mod+n")} onPress={newConversation} />
          </If>
          <Text role="header" class="flex-1 px-2 text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
            {chatTitle() ?? "New conversation"}
          </Text>
          <If when={currentSessionId()}>
            <MenuButton icon="ellipsis" label="Conversation actions">
              <ConversationMenuItems session={() => openSession()!} onRename={startRename} />
            </MenuButton>
          </If>
          <ConnectionStatus />
        </WindowBar>
        <Conversation />
      </View>
      <RenameDialog
        draft={rename()}
        onChange={(title) => rename.update((draft) => (draft ? { ...draft, title } : draft))}
        onClose={() => rename.set(null)}
      />
    </View>
  );
}

/** The open conversation as the lists know it, else as far as the conversation knows it. */
function openSession(): SessionSummary | null {
  const id = currentSessionId();
  if (!id) return null;
  return (
    allSessions().find((s) => s.id === id) ??
    searchResults().find((r) => r.session.id === id)?.session ?? { id, title: chatTitle() }
  );
}

function ConnectionStatus() {
  const status = (): { tone: StatusTone; label: string } => {
    const state = connectionState();
    switch (state.kind) {
      case "ready":
        return turnRunning() ? { tone: "busy", label: "Working" } : { tone: "ok", label: "Connected" };
      case "connecting":
      case "loading":
        return { tone: "busy", label: "Connecting" };
      case "offline":
        return state.cause === "unauthorized" ? { tone: "error", label: "Token refused" } : { tone: "off", label: "Reconnecting" };
      default:
        return { tone: "off", label: "Offline" };
    }
  };
  return (
    <View class="flex-row items-center gap-2 px-2">
      <StatusDot tone={status().tone} label={status().label} />
      <If when={connectionState().kind === "offline"}>
        <Button label="Retry" size="sm" variant="ghost" onPress={reconnectNow} />
      </If>
    </View>
  );
}

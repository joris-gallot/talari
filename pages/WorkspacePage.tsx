// The connected app: the conversations beside the open one, under the window's bar, on the window's one ground.
import { keymap, signal, Text, View } from "nsh";
import { Conversation } from "../components/Conversation";
import { type ConversationCommands, ConversationMenuItems, DeleteDialog, type RenameDraft, RenameDialog } from "../components/ConversationActions";
import { ConversationAgent, conversationAgent } from "../components/ProfilePickers";
import { Sidebar } from "../components/Sidebar";
import type { SessionSummary } from "../gateway/protocol";
import { chatTitle, currentSessionId, newConversation, turnRunning } from "../store/chat";
import { connectionState, reconnectNow } from "../store/connection";
import { openSettings } from "../store/settings";
import { sessionTitle } from "../gateway/sessions";
import { findSession } from "../store/sessions";
import {
  resizeSidebar,
  searchConversations,
  sidebarLaidOut,
  sidebarShown,
  sidebarSlidingWidth,
  sidebarWidth,
  sidebarWidths,
  toggleSidebar,
} from "../store/workspace";
import { Button, IconButton, MenuButton, SidebarSplit, StatusDot, type StatusTone, WindowBar } from "../ui";

export function WorkspacePage() {
  // The menu bar shows the same shortcuts; these bindings come before its items.
  keymap.bind("mod+b", toggleSidebar);
  keymap.bind("mod+n", newConversation);
  keymap.bind("mod+k", searchConversations);
  const rename = signal<RenameDraft | null>(null);
  // The bar floats across the window: the sidebar starts under it, the conversation keeps its height clear above the
  // first message.
  const barHeight = signal(0);
  const deleting = signal<SessionSummary | null>(null);
  const commands: ConversationCommands = {
    onRename: (session) => rename.set({ session, title: sessionTitle(session) }),
    onDelete: (session) => deleting.set(session),
  };

  return (
    <View class="flex-1 bg-background">
      <SidebarSplit
        width={sidebarWidth()}
        laidOut={sidebarLaidOut()}
        slidingWidth={sidebarSlidingWidth()}
        top={barHeight()}
        minWidth={sidebarWidths.min}
        maxWidth={sidebarWidths.max}
        onResize={resizeSidebar}
        sidebar={<Sidebar commands={commands} />}
      >
        <Conversation topInset={barHeight()} />
      </SidebarSplit>
      <View class="absolute left-0 right-0 top-0">
        <WindowBar
          surface="chrome"
          leading={
            <>
              <IconButton
                icon="panel-left"
                label={sidebarShown() ? "Hide sidebar" : "Show sidebar"}
                shortcut={keymap.label("mod+b")}
                onPress={toggleSidebar}
              />
              <IconButton icon="plus" label="New conversation" shortcut={keymap.label("mod+n")} onPress={newConversation} />
            </>
          }
          leadingWidth={sidebarWidth()}
          bordered
          onLayout={(e) => barHeight.set(e.bounds.size.height)}
        >
          {/* The agent's button lines its avatar up where the title alone starts. */}
          <View class={`min-w-0 flex-1 flex-row items-center gap-1 ${conversationAgent() ? "pl-0.5 pr-2" : "px-2"}`}>
            <If when={conversationAgent()}>{(item) => <ConversationAgent item={item()} />}</If>
            <Text role="header" class="shrink text-sm font-medium text-foreground" style={{ numberOfLines: 1 }}>
              {headerTitle()}
            </Text>
          </View>
          <If when={currentSessionId()}>
            <MenuButton icon="ellipsis" label="Conversation actions">
              <ConversationMenuItems session={() => openSession()!} commands={commands} />
            </MenuButton>
          </If>
          <ConnectionStatus />
        </WindowBar>
      </View>
      <RenameDialog
        draft={rename()}
        onChange={(title) => rename.update((draft) => (draft ? { ...draft, title } : draft))}
        onClose={() => rename.set(null)}
      />
      <DeleteDialog session={deleting()} onClose={() => deleting.set(null)} />
    </View>
  );
}

// A title the gateway gave without telling the open conversation shows once the list has it.
function headerTitle(): string {
  const id = currentSessionId();
  const listed = id ? findSession(id) : undefined;
  return chatTitle() ?? (listed ? sessionTitle(listed) : "New conversation");
}

/** The open conversation as the lists know it, else as far as the conversation knows it. */
function openSession(): SessionSummary | null {
  const id = currentSessionId();
  if (!id) return null;
  return findSession(id) ?? { id, title: chatTitle() };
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
  const refused = () => {
    const state = connectionState();
    return state.kind === "offline" && state.cause === "unauthorized";
  };
  return (
    <View class="flex-row items-center gap-2 px-2">
      <StatusDot tone={status().tone} label={status().label} />
      <If when={refused()} else={<If when={connectionState().kind === "offline"}><Button label="Retry" size="sm" variant="ghost" onPress={reconnectNow} /></If>}>
        <Button label="Update Token" size="sm" variant="ghost" onPress={() => openSettings("gateway")} />
      </If>
    </View>
  );
}

// The connected app: the conversations beside the open one, under the window's bar, on the window's one ground.
import type { ListedSession } from "../gateway/sessions";
import { signal, Text, View, windowSize } from "nsh";
import { Backdrop } from "../components/Backdrop";
import { ConnectionStatus } from "../components/ConnectionStatus";
import { Updates } from "../components/Updates";
import { Conversation } from "../components/Conversation";
import { type ConversationCommands, ConversationMenuItems, DeleteDialog, type RenameDraft, RenameDialog } from "../components/ConversationActions";
import { ConversationAgent, conversationAgent } from "../components/ProfilePickers";
import { Sidebar } from "../components/Sidebar";
import { chromePercent, glassMaterial, groundReads, windowGlass } from "../store/backdrop";
import { chatAgent, chatTitle, currentSessionId, newConversation, turnRunning } from "../store/chat";
import { sessionTitle } from "../gateway/sessions";
import { exportable, exportConversation } from "../store/export";
import { findSession } from "../store/sessions";
import { bindCommand, shortcutLabelOf } from "../store/shortcuts";
import { movePointer } from "../store/stir";
import {
  conversationMinWidth,
  panelLaidOut,
  panelMaxWidth,
  panelOffered,
  panelShown,
  panelSlidingWidth,
  panelTakes,
  panelWidths,
  resizePanel,
  resizeSidebar,
  searchConversations,
  sidebarLaidOut,
  sidebarShown,
  sidebarSlidingWidth,
  sidebarWidth,
  sidebarWidths,
  togglePanel,
  toggleSidebar,
} from "../store/workspace";
import { Palette } from "../components/Palette";
import { Panel } from "../components/panel/Panel";
import { openPalette } from "../store/palette";
import { IconButton, MenuButton, SidebarSplit, WindowBar } from "../ui";

export function WorkspacePage() {
  // The menu bar shows the same shortcuts; these bindings come before its items, and serve the web, which has no menu bar.
  bindCommand("toggleSidebar", toggleSidebar);
  bindCommand("togglePanel", togglePanel);
  bindCommand("newConversation", newConversation);
  bindCommand("searchConversations", searchConversations);
  bindCommand("commandPalette", openPalette);
  const rename = signal<RenameDraft | null>(null);
  // The bar floats across the window: the sidebar starts under it, the conversation keeps its height clear above the
  // first message.
  const barHeight = signal(0);
  const deleting = signal<ListedSession | null>(null);
  const commands: ConversationCommands = {
    onRename: (session) => rename.set({ session, title: sessionTitle(session) }),
    onDelete: (session) => deleting.set(session),
  };

  const panelRoom = () => panelMaxWidth(windowSize().width);

  // Made once: the panel keeps its tabs' views while it slides and resizes.
  const panelContent = <Panel />;

  // The pointer is followed only while the skin's background asks for it.
  const size = { width: 0, height: 0 };

  return (
    <View
      class={`flex-1 ${windowGlass() ? "" : "bg-background"}`}
      onLayout={(e) => Object.assign(size, e.bounds.size)}
      onMouseMove={groundReads("pointer") ? (e) => movePointer(e.pagePosition.x, e.pagePosition.y, size.width, size.height) : undefined}
      // The desktop behind the window, blurred, kept lively while the window is not in front as the chrome is.
      macos={{ backdrop: glassMaterial() ? { material: "hudWindow", blending: "behindWindow", state: "active" } : undefined }}
    >
      <Backdrop />
      <SidebarSplit
        width={sidebarWidth()}
        laidOut={sidebarLaidOut()}
        slidingWidth={sidebarSlidingWidth()}
        top={barHeight()}
        minWidth={sidebarWidths.min}
        maxWidth={sidebarWidths.max}
        onResize={resizeSidebar}
        clear={windowGlass()}
        wash={chromePercent()}
        sidebar={<Sidebar commands={commands} />}
        panel={panelContent}
        childrenMinWidth={conversationMinWidth}
        panelLayout={
          panelOffered()
            ? {
                // Never more than the window leaves it: the width kept comes back as the window widens.
                width: Math.min(panelTakes(), panelRoom()),
                laidOut: panelLaidOut(),
                slidingWidth: panelSlidingWidth() === null ? null : Math.min(panelSlidingWidth()!, panelRoom()),
                minWidth: panelWidths.min,
                maxWidth: panelRoom(),
                onResize: resizePanel,
              }
            : null
        }
      >
        <Conversation topInset={barHeight()} />
      </SidebarSplit>
      <View class="absolute left-0 right-0 top-0">
        <WindowBar
          surface={windowGlass() ? "clear" : "chrome"}
          wash={chromePercent()}
          leading={
            <>
              <IconButton
                icon="panel-left"
                label={sidebarShown() ? "Hide sidebar" : "Show sidebar"}
                shortcut={shortcutLabelOf("toggleSidebar") ?? undefined}
                onPress={toggleSidebar}
              />
              <IconButton icon="plus" label="New conversation" shortcut={shortcutLabelOf("newConversation") ?? undefined} onPress={newConversation} />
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
              <ConversationMenuItems session={() => openSession()!} commands={commands} onExport={exportable() ? () => void exportConversation() : undefined} />
            </MenuButton>
          </If>
          <Updates />
          <View class="px-2">
            <ConnectionStatus working={turnRunning()} offerToken />
          </View>
          <If when={panelOffered()}>
            <IconButton
              icon="panel-right"
              label={panelShown() ? "Hide panel" : "Show panel"}
              shortcut={shortcutLabelOf("togglePanel") ?? undefined}
              selected={panelShown()}
              onPress={togglePanel}
            />
          </If>
        </WindowBar>
      </View>
      <RenameDialog
        draft={rename()}
        onChange={(title) => rename.update((draft) => (draft ? { ...draft, title } : draft))}
        onClose={() => rename.set(null)}
      />
      <DeleteDialog session={deleting()} onClose={() => deleting.set(null)} />
      <Palette />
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
function openSession(): ListedSession | null {
  const id = currentSessionId();
  if (!id) return null;
  return findSession(id) ?? { id, title: chatTitle(), agent: chatAgent() };
}

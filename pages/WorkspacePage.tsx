// The connected app: the conversations beside the open one.
import { keymap, LayoutAnimation, signal, Text, View } from "nsh";
import { Conversation } from "../components/Conversation";
import { Sidebar } from "../components/Sidebar";
import { chatTitle, newConversation, turnRunning } from "../store/chat";
import { connectionState, reconnectNow } from "../store/connection";
import { Button, IconButton, StatusDot, type StatusTone, WindowBar } from "../ui";

export function WorkspacePage() {
  const sidebar = signal(true);
  const toggleSidebar = () => {
    LayoutAnimation.configureNext({ duration: 240 });
    sidebar.update((shown) => !shown);
  };
  keymap.bind("mod+b", toggleSidebar);
  keymap.bind("mod+n", newConversation);

  return (
    <View class="flex-1 flex-row bg-background">
      <If when={sidebar()}>
        <Sidebar onHide={toggleSidebar} />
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
          <ConnectionStatus />
        </WindowBar>
        <Conversation />
      </View>
    </View>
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

// The Settings window (DESIGN.md, Settings): its pages in a sidebar, each an inset-grouped form.
import { platform, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { openAgents } from "../store/agents";
import { connectionSettings } from "../store/connection";
import { profileList } from "../store/profiles";
import { shortcutLabelOf } from "../store/shortcuts";
import { closeSettings, type SettingsPage, settingsPage, settingsPages, settingsShown, settingsWindowId, showSettingsPage } from "../store/settings";
import { type IconName, SettingsNavRow, sidebarSurface, WindowBar, WindowPanel } from "../ui";
import { AppearancePage } from "./settings/AppearancePage";
import { GatewayPage } from "./settings/GatewayPage";
import { GeneralPage } from "./settings/GeneralPage";
import { NotificationsPage } from "./settings/NotificationsPage";
import { ShortcutsPage } from "./settings/ShortcutsPage";
import { VoicePage } from "./settings/VoicePage";

const pageNav: Record<SettingsPage, { label: string; icon: IconName }> = {
  general: { label: "General", icon: "settings" },
  appearance: { label: "Appearance", icon: "palette" },
  notifications: { label: "Notifications", icon: "bell" },
  voice: { label: "Voice", icon: "mic" },
  shortcuts: { label: "Shortcuts", icon: "keyboard" },
  gateway: { label: "Gateway", icon: "server" },
};
const pages = settingsPages.map((id) => ({ id, ...pageNav[id] }));

// The web has one surface: the window shows as a panel over the main one.
const web = platform.os === "web";

export function SettingsWindow() {
  // Bumped each time the window takes the focus: what the system decides may have changed meanwhile.
  const focused = signal(0);
  // Built as the window opens, as a Window's content is.
  const body = () => (
    <View class="flex-1 flex-row">
      <View class={`w-50 ${sidebarSurface}`}>
        <WindowBar surface="sidebar" />
        <View class="gap-0.5 px-2 pt-1" role="list">
          <Each of={pages}>
            {(page) => (
              <SettingsNavRow
                icon={page().icon}
                label={page().label}
                selected={settingsPage() === page().id}
                onPress={() => showSettingsPage(page().id)}
              />
            )}
          </Each>
        </View>
        <If when={connectionSettings() && profileList().length}>
          <View class="px-2 pt-4" role="list">
            <SettingsNavRow
              icon="users"
              label="Agents"
              selected={false}
              opensWindow={shortcutLabelOf("agentSettings") ? `Agent Settings  ${shortcutLabelOf("agentSettings")}` : "Agent Settings"}
              onPress={() => openAgents()}
            />
          </View>
        </If>
      </View>
      <View class="flex-1 border-l border-sidebar-border bg-background">
        <WindowBar>
          <Text role="header" class="px-2 text-sm font-semibold text-foreground">
            {pageNav[settingsPage()].label}
          </Text>
        </WindowBar>
        <If when={settingsPage() === "general"}>
          <GeneralPage focused={focused()} />
        </If>
        <If when={settingsPage() === "appearance"}>
          <AppearancePage />
        </If>
        <If when={settingsPage() === "notifications"}>
          <NotificationsPage focused={focused()} />
        </If>
        <If when={settingsPage() === "voice"}>
          <VoicePage />
        </If>
        <If when={settingsPage() === "shortcuts"}>
          <ShortcutsPage />
        </If>
        <If when={settingsPage() === "gateway"}>
          <GatewayPage />
        </If>
      </View>
    </View>
  );
  if (web) {
    return (
      <WindowPanel open={settingsShown()} title="Settings" size={{ width: 800, height: 540 }} onClose={closeSettings}>
        {body()}
      </WindowPanel>
    );
  }
  return (
    <Window
      id={settingsWindowId}
      open={settingsShown()}
      onOpenChange={({ open }) => {
        if (!open) closeSettings();
      }}
      onFocusChange={({ focused: on }) => {
        if (on) focused.set(focused() + 1);
      }}
      title="Settings"
      parent="main"
      defaultPosition="parentCenter"
      defaultSize={{ width: 800, height: 540 }}
      titleBar={{ style: "hidden", height: 44 }}
      resizable={false}
      minimizable={false}
      maximizable={false}
      closeOnEscape
      backdrop="sidebar"
    >
      {body()}
    </Window>
  );
}

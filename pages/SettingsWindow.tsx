// The Settings window (DESIGN.md, Settings): its pages in a sidebar, each an inset-grouped form.
import { type JSX, platform, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { openAgents } from "../store/agents";
import { hasGateways } from "../store/connection";
import { profileList } from "../store/profiles";
import { shortcutLabelOf } from "../store/shortcuts";
import { closeSettings, type SettingsPage, settingsPage, settingsPageLabel, settingsPages, settingsShown, settingsWindowId, showSettingsPage } from "../store/settings";
import { type IconName, SettingsFrame, SettingsNavRow, WindowPanel } from "../ui";
import { AppearancePage } from "./settings/AppearancePage";
import { GatewayPage } from "./settings/GatewayPage";
import { GeneralPage } from "./settings/GeneralPage";
import { NotificationsPage } from "./settings/NotificationsPage";
import { ShortcutsPage } from "./settings/ShortcutsPage";
import { VoicePage } from "./settings/VoicePage";

const pageIcon: Record<SettingsPage, IconName> = {
  general: "settings",
  appearance: "palette",
  notifications: "bell",
  voice: "mic",
  shortcuts: "keyboard",
  gateway: "server",
};
const pages = settingsPages.map((id) => ({ id, label: settingsPageLabel[id], icon: pageIcon[id] }));

// The web has one surface: the window shows as a panel over the main one.
const web = platform.os === "web";

export function SettingsWindow() {
  // Bumped each time the window takes the focus: what the system decides may have changed meanwhile.
  const focused = signal(0);
  const pageView: Record<SettingsPage, () => JSX.Element> = {
    general: () => <GeneralPage focused={focused()} />,
    appearance: () => <AppearancePage />,
    notifications: () => <NotificationsPage focused={focused()} />,
    voice: () => <VoicePage />,
    shortcuts: () => <ShortcutsPage />,
    gateway: () => <GatewayPage />,
  };
  // Built as the window opens, as a Window's content is.
  const body = () => (
    <SettingsFrame
      sidebar={
        <>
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
          <If when={hasGateways() && profileList().length}>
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
        </>
      }
      title={
        <Text role="header" class="px-2 text-sm font-semibold text-foreground">
          {settingsPageLabel[settingsPage()]}
        </Text>
      }
    >
      {/* Each page mounts anew as it shows. */}
      <Each of={[settingsPage()]} key={(page) => page}>
        {(page) => pageView[page()]()}
      </Each>
    </SettingsFrame>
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

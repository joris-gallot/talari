// The Settings window (DESIGN.md, Settings): its pages in a sidebar, each an inset-grouped form.
import { effect, type JSX, keymap, type NotificationPermission, Scroll, signal, Text, untracked, View } from "nsh";
import { Window } from "nsh/desktop";
import { ConnectionStatus } from "../components/ConnectionStatus";
import { openAgents } from "../store/agents";
import { shownSkin, skinScheme } from "../store/appearance";
import { connectFailure, connectionSettings, disconnect, missingToken, replaceToken } from "../store/connection";
import { allowNotifications, notifyPermission } from "../store/notifications";
import { profileList } from "../store/profiles";
import {
  type Appearance,
  closeSettings,
  currentPreferences,
  type SettingsPage,
  setPreference,
  type ThemeSource,
  settingsPage,
  settingsShown,
  settingsWindowId,
  showSettingsPage,
} from "../store/settings";
import {
  Button,
  ConfirmDialog,
  Field,
  type IconName,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNavRow,
  SettingsNote,
  SettingsRow,
  Segmented,
  sidebarSurface,
  Switch,
  WindowBar,
} from "../ui";

const pages: { id: SettingsPage; label: string; icon: IconName }[] = [
  { id: "general", label: "General", icon: "settings" },
  { id: "notifications", label: "Notifications", icon: "bell" },
  { id: "gateway", label: "Gateway", icon: "server" },
];

const pageLabel: Record<SettingsPage, string> = { general: "General", notifications: "Notifications", gateway: "Gateway" };

const appearances: { value: Appearance; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const themes: { value: ThemeSource; label: string }[] = [
  { value: "talari", label: "Talari" },
  { value: "hermes", label: "Hermes Skin" },
];

/** What the Appearance group's footnote says of the skin shown; `null` while Talari's theme shows. */
function skinNote(): string | null {
  const skin = shownSkin();
  if (!skin) return currentPreferences().theme === "hermes" ? "This agent uses Hermes' stock skin: Talari shows its own theme." : null;
  const moved = skin.theme.adjusted.length;
  const adjusted = moved ? ` ${moved === 1 ? "One of its colors was" : `${moved} of its colors were`} adjusted to stay readable.` : "";
  return `Showing the ${skin.name} skin.${adjusted}`;
}

export function SettingsWindow() {
  // Bumped each time the window takes the focus: what the system decides may have changed meanwhile.
  const focused = signal(0);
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
      defaultSize={{ width: 680, height: 540 }}
      titleBar={{ style: "hidden", height: 44 }}
      resizable={false}
      minimizable={false}
      maximizable={false}
      closeOnEscape
      backdrop="sidebar"
    >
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
                opensWindow={`Agent Settings  ${keymap.label("shift+mod+a")}`}
                onPress={() => openAgents()}
              />
            </View>
          </If>
        </View>
        <View class="flex-1 border-l border-sidebar-border bg-background">
          <WindowBar>
            <Text role="header" class="px-2 text-sm font-semibold text-foreground">
              {pageLabel[settingsPage()]}
            </Text>
          </WindowBar>
          {/* Each page scrolls on its own, so a page picked opens at its top. */}
          <If
            when={settingsPage() === "general"}
            else={
              <If when={settingsPage() === "gateway"} else={<NotificationsPage focused={focused()} />}>
                <GatewayPage />
              </If>
            }
          >
            <GeneralPage />
          </If>
        </View>
      </View>
    </Window>
  );
}

function PageColumn(props: { children?: JSX.Element }) {
  return (
    <Scroll class="flex-1" contentClass="items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-140 gap-6">{props.children}</View>
    </Scroll>
  );
}

function GeneralPage() {
  return (
    <PageColumn>
      <SettingsGroup title="Appearance" footnote={skinNote() ? <SettingsNote>{skinNote()}</SettingsNote> : undefined}>
        <SettingsRow label="Theme" detail="Hermes Skin follows the skin of the open conversation's agent.">
          <Segmented label="Theme" options={themes} value={currentPreferences().theme} onChange={(value) => setPreference("theme", value)} testID="setting-theme" />
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow
          label="Colors"
          detail={skinScheme() ? `This skin has ${skinScheme()} colors only, so Talari shows it ${skinScheme()}.` : "System follows macOS as it changes, Auto included."}
        >
          <Segmented
            label="Appearance"
            options={appearances}
            value={currentPreferences().appearance}
            onChange={(value) => setPreference("appearance", value)}
            testID="setting-appearance"
          />
        </SettingsRow>
      </SettingsGroup>
    </PageColumn>
  );
}

const permissionNote: Record<NotificationPermission, string> = {
  granted: "Notifications show while Talari is not the active app. How they look is set in System Settings, Notifications.",
  default: "Talari asks macOS whether it may notify after your first message, or now.",
  denied: "macOS does not let Talari notify: allow it in System Settings, Notifications. Chimes still play.",
  unavailable: "This build of Talari cannot show notifications: the installed app can. Chimes still play.",
};

function NotificationsPage(props: { focused: number }) {
  const permission = signal<NotificationPermission | null>(null);
  const read = () => void notifyPermission().then((value) => permission.set(value));
  // Read again as the window comes back, from System Settings for one.
  effect(() => {
    void props.focused;
    untracked(read);
  });
  return (
    <PageColumn>
      <SettingsGroup title="Sounds">
        <SettingsCell>
          <Switch
            label="Play sounds"
            detail="A chime when a conversation you are not looking at needs you or ends a turn."
            checked={currentPreferences().sounds}
            onChange={(on) => setPreference("sounds", on)}
            testID="setting-sounds"
          />
        </SettingsCell>
      </SettingsGroup>
      <SettingsGroup
        title="Notify me"
        footnote={
          <If when={permission()}>
            {(value) => (
              <View class="flex-row items-center gap-3">
                <View class="min-w-0 flex-1">
                  <SettingsNote>{permissionNote[value()]}</SettingsNote>
                </View>
                <If when={value() === "default"}>
                  <Button label="Allow Notifications" size="sm" onPress={() => void allowNotifications().then((next) => permission.set(next))} />
                </If>
              </View>
            )}
          </If>
        }
      >
        <SettingsCell>
          <Switch
            label="When Hermes needs you"
            detail="It asks to run a command, or asks you a question."
            checked={currentPreferences().needsYou}
            onChange={(on) => setPreference("needsYou", on)}
            testID="setting-needs-you"
          />
        </SettingsCell>
        <SettingsDivider />
        <SettingsCell>
          <Switch
            label="When a reply is ready"
            detail="A turn ends, or fails."
            checked={currentPreferences().replies}
            onChange={(on) => setPreference("replies", on)}
            testID="setting-replies"
          />
        </SettingsCell>
      </SettingsGroup>
    </PageColumn>
  );
}

function GatewayPage() {
  const token = signal("");
  const disconnecting = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const saved = signal(false);

  const save = async () => {
    saved.set(false);
    if (!token().trim()) return error.set(missingToken);
    error.set(null);
    busy.set(true);
    try {
      await replaceToken(token().trim());
      token.set("");
      saved.set(true);
    } catch (failure) {
      error.set(connectFailure(failure).message);
    } finally {
      busy.set(false);
    }
  };

  return (
    <PageColumn>
      <SettingsGroup title="Connection">
        <SettingsRow label="Address">
          <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {connectionSettings()?.origin ?? ""}
          </Text>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Status">
          <View class="flex-row items-center gap-2">
            <ConnectionStatus />
          </View>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="Session token"
        footnote={<SettingsNote>Talari keeps it in your keychain. The gateway checks a new one before it replaces the old.</SettingsNote>}
      >
        <SettingsCell>
          <View class="gap-3 py-1">
            <Field
              label="New token"
              value={token()}
              onChange={(value) => {
                token.set(value);
                error.set(null);
                saved.set(false);
              }}
              error={error()}
              help="On the server: cat ~/.hermes/webapp/session-token"
              masked
              returnKeyType="done"
              onSubmit={() => void save()}
            />
            <View class="flex-row items-center justify-end gap-2">
              <If when={saved()}>
                <Text class="text-xs text-muted-foreground" accessibilityLiveRegion="polite">
                  Saved
                </Text>
              </If>
              <Button label={busy() ? "Checking" : "Save Token"} loading={busy()} onPress={() => void save()} />
            </View>
          </View>
        </SettingsCell>
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow label="Disconnect" detail="Forgets this gateway and its token, and goes back to the connect screen.">
          <Button
            label="Disconnect"
            variant="danger"
            onPress={() => disconnecting.set(true)}
          />
        </SettingsRow>
      </SettingsGroup>
      <ConfirmDialog
        open={disconnecting()}
        title="Disconnect from this gateway?"
        description="Talari forgets its address and its token. To connect again, you will need the session token from the gateway."
        confirmLabel="Disconnect"
        onConfirm={() => {
          closeSettings();
          void disconnect();
        }}
        onClose={() => disconnecting.set(false)}
        testID="disconnect-dialog"
      />
    </PageColumn>
  );
}

// The Settings window (DESIGN.md, Settings): its pages in a sidebar, each an inset-grouped form.
import { effect, type JSX, keymap, type NotificationPermission, Scroll, signal, Text, untracked, View } from "nsh";
import { Window } from "nsh/desktop";
import { RpcError } from "../gateway/client";
import { closeAgents, openAgents } from "../store/agents";
import { connectionSettings, connectionState, disconnect, reconnectNow, replaceToken, TokenNotSaved } from "../store/connection";
import { allowNotifications, notifyPermission } from "../store/notifications";
import { profileList } from "../store/profiles";
import {
  type Appearance,
  closeSettings,
  currentPreferences,
  type SettingsPage,
  setPreference,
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
  StatusDot,
  type StatusTone,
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
      <SettingsGroup title="Appearance">
        <SettingsRow label="Colors" detail="System follows macOS as it changes, Auto included.">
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

function connectionStatus(): { tone: StatusTone; label: string } {
  const state = connectionState();
  switch (state.kind) {
    case "ready":
      return { tone: "ok", label: "Connected" };
    case "offline":
      return state.cause === "unauthorized" ? { tone: "error", label: "Token refused" } : { tone: "off", label: "Reconnecting" };
    case "setup":
      return { tone: "off", label: "Not connected" };
    default:
      return { tone: "busy", label: "Connecting" };
  }
}

function tokenError(error: unknown): string {
  if (error instanceof TokenNotSaved) return "Could not save the token in your keychain. Allow Talari to use it, then try again.";
  if (error instanceof RpcError && error.code === "unauthorized") return "The gateway refused this token. Copy it again from the server.";
  return "Could not reach the gateway to check this token. Try again once it answers.";
}

function GatewayPage() {
  const token = signal("");
  const disconnecting = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const saved = signal(false);

  const save = async () => {
    saved.set(false);
    if (!token().trim()) return error.set("Paste the gateway's session token.");
    error.set(null);
    busy.set(true);
    try {
      await replaceToken(token().trim());
      token.set("");
      saved.set(true);
    } catch (failure) {
      error.set(tokenError(failure));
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
            <StatusDot tone={connectionStatus().tone} label={connectionStatus().label} />
            <If when={connectionState().kind === "offline"}>
              <Button label="Retry" size="sm" variant="ghost" onPress={reconnectNow} />
            </If>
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
          closeAgents();
          void disconnect();
        }}
        onClose={() => disconnecting.set(false)}
        testID="disconnect-dialog"
      />
    </PageColumn>
  );
}

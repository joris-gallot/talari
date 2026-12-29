// Settings, Notifications: the chimes, and what the system notifies while Talari is not in front; on the web, the chimes only.
import { effect, type NotificationPermission, platform, signal, untracked, View } from "nsh";
import { allowNotifications, notifyPermission } from "../../store/notifications";
import { currentPreferences, setPreference } from "../../store/settings";
import { Button, PageColumn, SettingsCell, SettingsDivider, SettingsGroup, SettingsNote, Switch } from "../../ui";

const permissionNote: Record<NotificationPermission, string> = {
  granted: "Notifications show while Talari is not the active app. How they look is set in System Settings, Notifications.",
  default: "Talari asks macOS whether it may notify after your first message, or now.",
  denied: "macOS does not let Talari notify: allow it in System Settings, Notifications. Chimes still play.",
  unavailable: "This build of Talari cannot show notifications: the installed app can. Chimes still play.",
};

const web = platform.os === "web";

/** `focused` changes each time the window takes the focus: the permission is read again then. */
export function NotificationsPage(props: { focused: number }) {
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
      <If when={!web}>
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
              label="When an agent needs you"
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
      </If>
    </PageColumn>
  );
}

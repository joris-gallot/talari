// Settings, General: Talari from any app (its menu bar icon and shortcut), and opening at login.
import { effect, untracked } from "nsh";
import { openAtLogin, readOpenAtLogin, setOpenAtLogin, shortcutChoices, shortcutLabel, shortcutRefused } from "../../store/quickaccess";
import { currentPreferences, setPreference } from "../../store/settings";
import { Select, SettingsCell, SettingsDivider, SettingsGroup, SettingsNote, SettingsRow, Switch } from "../../ui";
import { PageColumn } from "./PageColumn";

const shortcutOff = "off";

/** `focused` changes each time the window takes the focus: what macOS decides is read again then. */
export function GeneralPage(props: { focused: number }) {
  // Read again as the window comes back, from System Settings for one.
  effect(() => {
    void props.focused;
    untracked(() => void readOpenAtLogin());
  });
  const shortcut = () => currentPreferences().shortcut;
  const choices = [
    { value: shortcutOff, title: "Off" },
    ...shortcutChoices.map((keys) => ({ value: keys, title: shortcutLabel(keys) })),
  ];
  const login = () => openAtLogin();
  return (
    <PageColumn>
      <SettingsGroup
        title="Quick Access"
        footnote={
          <If when={shortcutRefused()}>
            {(keys) => <SettingsNote tone="destructive">{`Another app uses ${shortcutLabel(keys())}: pick another one.`}</SettingsNote>}
          </If>
        }
        testID="setting-quick-access"
      >
        <SettingsCell>
          <Switch
            label="Show in menu bar"
            detail="Start a conversation, open the Inbox or a conversation waiting on you, from Talari's icon."
            checked={currentPreferences().menuBar}
            onChange={(on) => setPreference("menuBar", on)}
            testID="setting-menu-bar"
          />
        </SettingsCell>
        <SettingsDivider />
        <SettingsRow label="Keyboard shortcut" detail="Brings Talari forward on a new conversation, from any app. Press it again to hide Talari.">
          <Select
            label="Keyboard shortcut"
            value={shortcut() ?? shortcutOff}
            valueTitle={shortcut() && !(shortcutChoices as readonly string[]).includes(shortcut()!) ? shortcutLabel(shortcut()!) : undefined}
            options={choices}
            onChange={(value) => setPreference("shortcut", value === shortcutOff ? null : value)}
            testID="setting-shortcut"
          />
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        title="Startup"
        footnote={
          login().error ? (
            <SettingsNote tone="destructive">{login().error!}</SettingsNote>
          ) : login().state === "unavailable" ? (
            <SettingsNote>This build of Talari cannot open at login.</SettingsNote>
          ) : undefined
        }
      >
        <SettingsCell>
          <Switch
            label="Open at login"
            detail="Talari opens when you log in to your Mac."
            checked={login().on}
            disabled={login().state !== "ready"}
            onChange={(on) => void setOpenAtLogin(on)}
            testID="setting-open-at-login"
          />
        </SettingsCell>
      </SettingsGroup>
    </PageColumn>
  );
}

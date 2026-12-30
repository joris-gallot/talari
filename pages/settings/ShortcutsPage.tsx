// Settings, Shortcuts: the menu bar's commands and their keyboard shortcuts, each recorded by pressing it, kept between launches.
import { keymap } from "nsh";
import {
  type Command,
  commandMenus,
  commands,
  recordingShortcut,
  resetShortcut,
  resetShortcuts,
  setShortcut,
  shortcutChanged,
  shortcutLabelOf,
  shortcutRefusal,
  shortcutsChanged,
  startRecording,
  stopRecording,
} from "../../store/shortcuts";
import { showSettingsPage } from "../../store/settings";
import { Button, IconButton, PageColumn, SettingsGroup, SettingsList, SettingsRow, ShortcutField } from "../../ui";

export function ShortcutsPage() {
  return (
    <PageColumn>
      <Each of={commandMenus} key={(group) => group.menu}>
        {(group) => (
          <SettingsGroup title={group().menu} testID={`shortcuts-${group().menu.toLowerCase()}`}>
            <SettingsList of={group().commands} key={(command) => command}>
              {(command) => <ShortcutRow command={command()} />}
            </SettingsList>
          </SettingsGroup>
        )}
      </Each>
      <SettingsGroup>
        <SettingsRow label="Show Talari from any app" detail="Brings Talari forward on a new conversation.">
          <Button label="General" size="sm" onPress={() => showSettingsPage("general")} />
        </SettingsRow>
      </SettingsGroup>
      <If when={shortcutsChanged()}>
        <Button label="Reset All to Defaults" variant="ghost" size="sm" onPress={resetShortcuts} />
      </If>
    </PageColumn>
  );
}

function ShortcutRow(props: { command: Command }) {
  const fallback = () => commands[props.command].keystroke;
  const refused = () => (shortcutRefusal()?.command === props.command ? shortcutRefusal()!.message : null);
  return (
    <SettingsRow label={commands[props.command].label} error={refused()}>
      <If when={shortcutChanged(props.command)}>
        <IconButton
          icon="rotate-ccw"
          size="sm"
          label={fallback() ? `Reset to ${keymap.label(fallback()!)}` : "Reset to none"}
          onPress={() => resetShortcut(props.command)}
        />
      </If>
      <ShortcutField
        name={commands[props.command].label}
        label={shortcutLabelOf(props.command)}
        recording={recordingShortcut() === props.command}
        onStart={() => startRecording(props.command)}
        onRecord={(keystroke) => {
          if (setShortcut(props.command, keystroke)) stopRecording();
        }}
        onClear={() => {
          setShortcut(props.command, null);
          stopRecording();
        }}
        onStop={stopRecording}
        testID={`shortcut-${props.command}`}
      />
    </SettingsRow>
  );
}

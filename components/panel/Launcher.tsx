// The panel's empty state: what the conversation works in, then the views a tab can open, each with its key.
import { effect, type JSX, keymap, Text, View } from "nsh";
import { folderName, folderPath } from "../../gateway/workdir";
import { chatAgent } from "../../store/chat";
import { panelFolder, readPanelFolder } from "../../store/files";
import { openChanges, openFiles, openProcesses } from "../../store/panel";
import { agentName } from "../../store/profiles";
import { panelShown } from "../../store/workspace";
import { CommandRow, Icon, ProfileAvatar } from "../../ui";
import { itemOf } from "../ProfilePickers";

/** A row of the launcher's context: an icon or the agent's avatar, then a label. */
function ContextRow(props: { leading: JSX.Element; label: string; tooltip?: string }) {
  return (
    <View class="h-8 flex-row items-center gap-2.5 px-2" accessible accessibilityLabel={props.tooltip ?? props.label}>
      <View class="size-4 items-center justify-center">{props.leading}</View>
      <Text style={{ numberOfLines: 1 }} class="shrink text-sm text-foreground">
        {props.label}
      </Text>
    </View>
  );
}

export function Launcher() {
  readPanelFolder();
  // Each view's key opens it while the launcher shows and no field is being written in.
  effect(() => {
    if (!panelShown()) return;
    return keymap.bind({ f: () => openFiles(), c: () => openChanges(), p: () => openProcesses() }, { when: "notEditing" });
  });
  const folder = () => {
    const read = panelFolder();
    return read?.state === "ready" ? read : null;
  };
  return (
    <View class="gap-6 px-6 py-6">
      <View>
        <ContextRow leading={<ProfileAvatar item={itemOf(chatAgent())} size="xs" />} label={agentName(chatAgent())} />
        <If when={folder()}>
          {(read) => (
            <>
              <ContextRow leading={<Icon name="folder" size="md" tone="muted" />} label={folderName(read().cwd)} tooltip={folderPath(read().cwd)} />
              <If when={read().branch}>{(branch) => <ContextRow leading={<Icon name="git-branch" size="md" tone="muted" />} label={branch()} />}</If>
            </>
          )}
        </If>
      </View>
      <View class="gap-1">
        <Text role="header" class="px-2 pb-1 text-xs text-muted-foreground">
          Open
        </Text>
        <CommandRow icon="folder" label="Files" keyCap="F" onPress={openFiles} />
        <CommandRow icon="git-compare" label="Changes" keyCap="C" onPress={openChanges} />
        <CommandRow icon="square-terminal" label="Processes" keyCap="P" onPress={openProcesses} />
      </View>
    </View>
  );
}

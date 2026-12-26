// Agent Settings' Personality section (DESIGN.md, Agent Settings): the agent's SOUL.md in an editor.
import { keymap, signal, untracked, View } from "nsh";
import { findChoice } from "../gateway/models";
import { profileLabel, soulCharLimit } from "../gateway/profiles";
import { agentSoul, dismissTheirs, editSoul, keepTheirs, loadSoul, revertSoul, saveSoul, soulEdited } from "../store/agents";
import { profileModelList } from "../store/models";
import { profileRow } from "../store/profiles";
import { Button, ConfirmDialog, Dialog, LoadingSpinner, SettingsNote, savedFlash, TextEditor } from "../ui";

const count = new Intl.NumberFormat("en-US");

/** The agent's Personality tab: its SOUL.md in an editor, saved with Save or ⌘S once the gateway's text is checked. */
export function AgentPersonality(props: { name: string }) {
  const edit = () => agentSoul(props.name);
  const edited = () => {
    const now = edit();
    return !!now && soulEdited(now);
  };
  const saved = savedFlash();
  const reverting = signal(false);
  const save = async (replace = false) => {
    if (await saveSoul(props.name, replace)) saved.flash();
  };
  // Read as the tab shows the agent; an edit in progress is kept.
  void loadSoul(untracked(() => props.name));
  keymap.bind("mod+s", () => void save(), { scope: "window", when: "always" });
  const length = () => Array.from(edit()?.draft ?? "").length;
  // What Hermes reads on the agent's default model; a conversation on another model reads its own share.
  const limit = () => {
    const row = profileRow(props.name);
    return soulCharLimit(findChoice(profileModelList(props.name), row?.model ?? null, row?.provider ?? null)?.contextWindow ?? null);
  };
  const line = () => {
    const now = edit();
    if (now?.error) return { text: now.error, tone: "destructive" as const };
    const max = limit();
    const counted = max ? `${count.format(length())} of about ${count.format(max)} characters` : `${count.format(length())} characters`;
    if (max && length() > max) return { text: `${counted}: Hermes keeps the start and the end, and leaves out the middle.`, tone: "destructive" as const };
    return { text: `${counted}. New conversations start with it; the ongoing ones keep theirs.`, tone: "muted" as const };
  };
  const agentName = () => {
    const row = profileRow(props.name);
    return row ? profileLabel(row) : props.name;
  };
  return (
    <View class="flex-1 items-center px-6 pb-6 pt-2">
      <View class="w-full max-w-180 flex-1 gap-3">
        <If
          when={edit()?.state === "ready"}
          else={
            <View class="flex-1 items-center justify-center gap-3">
              <If when={edit()?.state === "failed"} else={<LoadingSpinner label="Loading the personality" />}>
                <SettingsNote>Could not read this agent's personality from the gateway.</SettingsNote>
                <Button label="Retry" size="sm" onPress={() => void loadSoul(props.name, true)} />
              </If>
            </View>
          }
        >
          <TextEditor
            label={`${agentName()}'s personality`}
            value={edit()?.draft ?? ""}
            onChange={(value) => editSoul(props.name, value)}
            placeholder="Who this agent is and how it speaks, in Markdown. Empty, Hermes speaks as its default self."
            testID="agent-soul"
          />
          <View class="flex-row items-center gap-3">
            <View class="min-w-0 flex-1">
              <SettingsNote tone={line().tone} saved={saved.shown() && !edited() && !edit()?.error}>
                {line().text}
              </SettingsNote>
            </View>
            <Button label="Revert" variant="ghost" size="sm" disabled={!edited() || edit()?.saving} onPress={() => reverting.set(true)} />
            <Button label="Save" variant="primary" size="sm" disabled={!edited()} loading={edit()?.saving} onPress={() => void save()} />
          </View>
        </If>
      </View>
      <ConfirmDialog
        open={reverting()}
        title={`Revert ${agentName()}'s personality?`}
        description="Your changes since it was last saved are thrown away. This can't be undone."
        confirmLabel="Revert"
        onConfirm={() => revertSoul(props.name)}
        onClose={() => reverting.set(false)}
        testID="agent-soul-revert"
      />
      <Dialog
        open={edit()?.theirs != null}
        title="Personality changed elsewhere"
        description={`${agentName()}'s personality changed on the gateway since you opened it. Keep theirs, or replace it with yours?`}
        onClose={() => dismissTheirs(props.name)}
        testID="agent-soul-conflict"
        actions={
          <>
            <Button label="Keep Theirs" variant="ghost" onPress={() => keepTheirs(props.name)} />
            <Button label="Replace" variant="primary" onPress={() => void save(true)} />
          </>
        }
      />
    </View>
  );
}

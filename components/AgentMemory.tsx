// Agent Settings' Memory section: what an agent remembers between conversations, about the user and in its notes, each
// entry changed or removed, or all of it forgotten.
import type { Agent } from "../gateway/agent";
import { effect, type JSX, signal, Text, untracked, View } from "nsh";
import { type AgentMemory as Memory, type MemoryEntry, memoryCount, memoryProblem } from "../gateway/memory";
import { agentMemory, deleteMemory, eraseMemory, loadMemory, memoryNote, memoryText, saveMemory } from "../store/memory";
import { Button, ConfirmDialog, Dialog, Field, LoadState, MenuButton, MenuItem, MenuSeparator, SettingsCell, SettingsGroup, SettingsList, SettingsNote, SettingsRow } from "../ui";

const intro = "What this agent remembers between conversations. It writes these itself: change or remove one that is wrong.";
const footnote = "New conversations start with these; the open ones keep what they started with.";

export function AgentMemory(props: { name: Agent }) {
  const editing = signal<MemoryEntry | null>(null);
  const removing = signal<MemoryEntry | null>(null);
  const erasing = signal(false);
  const read = () => agentMemory(props.name);
  const ready = () => {
    const now = read();
    return now?.state === "ready" ? now : null;
  };
  const memory = (): Memory => ready()?.memory ?? { user: [], notes: [] };
  const note = () => memoryNote(props.name);
  // The agent writes its memory during its conversations: read it again each time it shows.
  void loadMemory(untracked(() => props.name), true);
  return (
    <LoadState
      state={read()?.state}
      loading="Loading this agent's memory"
      failed="This agent's memory did not load."
      onRetry={() => void loadMemory(props.name, true)}
    >
      <View class="gap-6">
        <View class="gap-1">
          <SettingsNote>{intro}</SettingsNote>
          <If when={ready()?.provider}>
            {(provider) => <SettingsNote>{`It also remembers through ${provider()}, which keeps its own memories: Talari does not show them.`}</SettingsNote>}
          </If>
        </View>
        <Shelf title="About You" entries={memory().user} empty="Nothing about you yet." onEdit={(e) => editing.set(e)} onRemove={(e) => removing.set(e)} testID="memory-user" />
        <Shelf
          title="Its Notes"
          entries={memory().notes}
          empty="No notes yet."
          onEdit={(e) => editing.set(e)}
          onRemove={(e) => removing.set(e)}
          footnote={<SettingsNote note={note()}>{footnote}</SettingsNote>}
          testID="memory-notes"
        />
        <If when={memoryCount(memory()) > 0}>
          <SettingsGroup testID="memory-erase">
            <SettingsRow label="Forget Everything" detail="Everything it remembers about you and its work. Its conversations stay.">
              <Button label="Forget Everything" variant="danger" onPress={() => erasing.set(true)} />
            </SettingsRow>
          </SettingsGroup>
        </If>
        <MemoryDialog agent={props.name} entry={editing()} onClose={() => editing.set(null)} />
        <ConfirmDialog
          open={!!removing()}
          title="Remove this memory?"
          description="The agent forgets it. New conversations start without it."
          confirmLabel="Remove"
          onConfirm={() => {
            const entry = removing();
            if (entry) void deleteMemory(props.name, entry);
          }}
          onClose={() => removing.set(null)}
          testID="memory-remove-confirm"
        />
        <ConfirmDialog
          open={erasing()}
          title="Forget everything?"
          description="The agent forgets all it remembers about you and its work. This can't be undone."
          confirmLabel="Forget"
          onConfirm={() => void eraseMemory(props.name)}
          onClose={() => erasing.set(false)}
          testID="memory-erase-confirm"
        />
      </View>
    </LoadState>
  );
}

function Shelf(props: {
  title: string;
  entries: MemoryEntry[];
  empty: string;
  onEdit: (entry: MemoryEntry) => void;
  onRemove: (entry: MemoryEntry) => void;
  footnote?: JSX.Element;
  testID: string;
}) {
  return (
    <SettingsGroup title={props.title} footnote={props.footnote} testID={props.testID}>
      <SettingsList of={props.entries} key={(entry) => entry.id} empty={props.empty}>
        {(entry) => (
          <SettingsCell>
            <View class="flex-row items-start gap-2">
              <View selectable class="min-w-0 flex-1 py-1">
                <Text class="line-clamp-6 text-sm text-card-foreground">{entry().cut ? `${entry().text}…` : entry().text}</Text>
              </View>
              <MenuButton icon="ellipsis" label={`More for “${opening(entry().text)}”`}>
                <MenuItem icon="pencil" label="Edit" onSelect={() => props.onEdit(entry())} testID="memory-edit" />
                <MenuSeparator />
                <MenuItem icon="trash-2" label="Remove" destructive onSelect={() => props.onRemove(entry())} testID="memory-remove" />
              </MenuButton>
            </View>
          </SettingsCell>
        )}
      </SettingsList>
    </SettingsGroup>
  );
}

// What names an entry's menu for screen readers: its first words.
const opening = (text: string) => {
  const line = text.split("\n")[0];
  return line.length > 48 ? `${line.slice(0, 48).trimEnd()}…` : line;
};

/** Edit Memory: the entry's whole text in one field. */
function MemoryDialog(props: { agent: Agent; entry: MemoryEntry | null; onClose: () => void }) {
  const text = signal("");
  const tried = signal(false);
  const saving = signal(false);
  const refusal = signal<string | null>(null);
  // Hermes sends a long entry cut: the field waits for the whole of it, as saving the cut text would drop the rest.
  const whole = signal<"reading" | "read" | "failed">("read");
  const readWhole = (entry: MemoryEntry) => {
    whole.set("reading");
    void memoryText(props.agent, entry).then(
      (read) => {
        if (props.entry !== entry) return;
        text.set(read);
        whole.set("read");
      },
      () => props.entry === entry && whole.set("failed"),
    );
  };
  // The field takes the entry's text each time the dialog opens on one.
  effect(() => {
    const entry = props.entry;
    if (!entry) return;
    untracked(() => {
      text.set(entry.text);
      tried.set(false);
      refusal.set(null);
      whole.set("read");
      if (entry.cut) readWhole(entry);
    });
  });
  const close = () => {
    if (!saving()) props.onClose();
  };
  const save = async () => {
    const entry = props.entry;
    tried.set(true);
    if (!entry || saving() || whole() !== "read" || memoryProblem(text())) return;
    saving.set(true);
    refusal.set(null);
    const result = await saveMemory(props.agent, entry, text());
    saving.set(false);
    if (result.kind === "failed") refusal.set(result.message);
    else close();
  };
  return (
    <Dialog
      open={!!props.entry}
      title="Edit Memory"
      large
      description="The agent reads it at the start of each new conversation."
      onClose={close}
      testID="memory-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label="Save" variant="primary" loading={saving()} disabled={whole() !== "read"} onPress={() => void save()} />
        </>
      }
    >
      <LoadState
        state={whole() === "reading" ? "loading" : whole() === "failed" ? "failed" : "ready"}
        loading="Reading the whole entry"
        failed="Talari could not read the whole entry, so it cannot change it without cutting it."
        onRetry={() => props.entry && readWhole(props.entry)}
        placeholder="spinner"
      >
        <Field
          label="Memory"
          value={text()}
          onChange={(value) => {
            text.set(value);
            refusal.set(null);
          }}
          error={(tried() ? memoryProblem(text()) : null) ?? refusal()}
          multiline
          tall
          onSubmit={() => void save()}
          testID="memory-text"
        />
      </LoadState>
    </Dialog>
  );
}

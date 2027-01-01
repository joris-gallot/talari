// Changes: what changed in the conversation's git repository since the last commit, or what its agent changed since
// Hermes' oldest checkpoint of its folder; and a changed file's diff.
import { Clipboard, computed, effect, signal, Text, untracked, View } from "nsh";
import { type ChangedFile, type ChangeKind, changedPath, changeTotals, isBinaryDiff } from "../../gateway/changes";
import type { CheckpointChange, SessionChanges } from "../../gateway/checkpoints";
import { inFolder, nameOf, referenceTo } from "../../gateway/files";
import { changesFailure, changesOf, diffOf, panelRepository, readChanges, readDiff, readPanelRepository } from "../../store/changes";
import { chatAgent, chatLiveId, currentSessionId } from "../../store/chat";
import { agentCheckpoints, conversationChanges, conversationChangesFailure, readConversationChanges } from "../../store/checkpoints";
import { referInDraft } from "../../store/composer";
import { panelFolder, readPanelFolder } from "../../store/files";
import { type ChangesScope, changesScope, openDiff, openFile, openVersions, showChangesScope } from "../../store/panel";
import { agentName } from "../../store/profiles";
import { Button, ChangeList, type ChangeListItem, type ChangeTone, Icon, IconButton, MenuItem, PatchView, Segmented } from "../../ui";
import { folderCwd, PanelFailed, PanelHeader, PanelLoading, PanelNote, repositoryRoot, rereadAfterTurns, versioned } from "./parts";

// How each change reads in its row: a letter, its tone, and what it means.
const changeLooks: Record<ChangeKind, { letter: string; tone: ChangeTone; name: string }> = {
  modified: { letter: "M", tone: "warning", name: "modified" },
  added: { letter: "A", tone: "success", name: "added" },
  untracked: { letter: "U", tone: "success", name: "new" },
  deleted: { letter: "D", tone: "destructive", name: "deleted" },
  renamed: { letter: "R", tone: "muted", name: "renamed" },
  conflicted: { letter: "!", tone: "destructive", name: "in conflict" },
};

const folderOfPath = (path: string) => path.split("/").slice(0, -1).join("/");

const scopeOptions = [
  { value: "repository", label: "Repository" },
  { value: "conversation", label: "Conversation" },
] as const satisfies readonly { value: ChangesScope; label: string }[];

/**
 * What changed: in the repository holding the conversation's folder since its last commit, or in the folder since
 * Hermes' oldest checkpoint of it, what the conversation's agent changed. The repository shows first, unless the folder
 * is in none.
 */
export function Changes(props: { tab: string }) {
  readPanelFolder();
  effect(() => {
    if (folderCwd()) untracked(() => readPanelRepository());
  });
  const scope = computed(
    (): ChangesScope => changesScope(props.tab) ?? (panelRepository()?.state === "ready" && !repositoryRoot() ? "conversation" : "repository"),
  );
  const reload = () => {
    if (scope() === "conversation") return void readConversationChanges(true);
    const root = repositoryRoot();
    if (root) void readChanges(root, true);
    else readPanelRepository(true);
  };
  return (
    <View class="min-h-0 flex-1">
      <View class="h-10 flex-row items-center gap-2 pl-4 pr-1.5">
        <Segmented label="Changes of" options={scopeOptions} value={scope()} onChange={(next) => showChangesScope(props.tab, next)} testID="changes-scope" />
        <View class="flex-1" />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </View>
      <If when={scope() === "repository"}>
        <RepositoryChanges />
      </If>
      <If when={scope() === "conversation"}>
        <ConversationChanges />
      </If>
    </View>
  );
}

/** A summary over changed files: how many, and the lines added and removed. */
function ChangeCounts(props: { files: readonly ChangedFile[] }) {
  const totals = () => changeTotals(props.files);
  return (
    <>
      <Text class="text-xs tabular-nums text-muted-foreground">{`${props.files.length} ${props.files.length === 1 ? "file" : "files"}`}</Text>
      <Text class="text-xs tabular-nums text-success">{`+${totals().added}`}</Text>
      <Text class="text-xs tabular-nums text-destructive">{`−${totals().removed}`}</Text>
    </>
  );
}

/** Changed files from `root`, a row each: a press shows its diff; its menu also opens it, names it in the message and copies its path. */
function ChangedFiles(props: { scope: ChangesScope; root: string; files: readonly ChangedFile[] }) {
  const items = computed((): ChangeListItem[] =>
    props.files.map((file) => ({
      id: file.path,
      name: nameOf(file.path),
      folder: folderOfPath(file.path),
      letter: changeLooks[file.kind].letter,
      tone: changeLooks[file.kind].tone,
      kind: changeLooks[file.kind].name,
      added: file.added,
      removed: file.removed,
    })),
  );
  const kindOf = (path: string) => props.files.find((file) => file.path === path)?.kind;
  const absolute = (path: string) => changedPath(props.root, path);
  // A file the conversation can name: in its folder, and still there.
  const referable = (path: string) => {
    const base = folderCwd();
    return !!base && kindOf(path) !== "deleted" && inFolder(absolute(path), base) !== absolute(path);
  };
  return (
    <ChangeList
      items={items()}
      label="Changes"
      onOpen={(path) => openDiff(props.scope, props.root, path)}
      menu={(path) => (
        <>
          <MenuItem label="Show Changes" icon="file-diff" onSelect={() => openDiff(props.scope, props.root, path())} />
          <If when={kindOf(path()) !== "deleted"}>
            <MenuItem label="Open File" icon="file" onSelect={() => openFile(absolute(path()))} />
          </If>
          <If when={referable(path())}>
            <MenuItem label="Add to Message" icon="at-sign" onSelect={() => referInDraft(referenceTo(absolute(path()), folderCwd()!, false))} />
          </If>
          <If when={kindOf(path()) !== "deleted" && versioned(absolute(path()))}>
            <MenuItem label="Version History" icon="history" onSelect={() => openVersions(absolute(path()))} />
          </If>
          <MenuItem label="Copy Path" icon="copy" onSelect={() => void Clipboard.writeText(absolute(path()))} />
        </>
      )}
    />
  );
}

/** What the repository holding the conversation's folder changed since its last commit, a file per row. */
function RepositoryChanges() {
  const branch = () => {
    const read = panelFolder();
    return read?.state === "ready" ? read.branch : null;
  };
  const repository = () => panelRepository();
  const root = repositoryRoot;
  effect(() => {
    const path = root();
    if (path) untracked(() => void readChanges(path));
  });
  const read = () => (root() ? changesOf(root()!) : null);
  const files = (): ChangedFile[] => {
    const value = read();
    return value?.state === "ready" ? value.files : [];
  };
  rereadAfterTurns(() => {
    const path = root();
    if (path) void readChanges(path, true);
  });
  const loading = () => !folderCwd() || !repository() || repository()?.state === "loading" || (!!root() && (!read() || read()?.state === "loading"));
  const failure = () => {
    if (repository()?.state === "failed") return changesFailure(folderCwd() ?? "") ?? "The gateway did not say which repository the folder is in.";
    if (read()?.state === "failed") return changesFailure(root()!) ?? "The changes could not be read.";
    return null;
  };
  const retry = () => {
    const path = root();
    if (path) void readChanges(path, true);
    else readPanelRepository(true);
  };
  return (
    <View class="min-h-0 flex-1">
      <If when={branch() || files().length}>
        <View class="h-7 flex-row items-center gap-2 px-4">
          <If when={branch()}>
            {(name) => (
              <View class="min-w-0 shrink flex-row items-center gap-1.5">
                <Icon name="git-branch" size="sm" tone="muted" />
                <Text style={{ numberOfLines: 1 }} class="shrink text-sm font-medium text-foreground">
                  {name()}
                </Text>
              </View>
            )}
          </If>
          <If when={files().length}>
            <ChangeCounts files={files()} />
          </If>
        </View>
      </If>
      <If when={failure()}>{(text) => <PanelFailed message={text()} onRetry={retry} />}</If>
      <If when={!failure() && loading()}>
        <PanelLoading label="Reading the changes" />
      </If>
      <If when={!failure() && !loading() && repository()?.state === "ready" && !root()}>
        <PanelNote icon="git-compare" text="This folder is not in a git repository: there are no changes to show." />
      </If>
      <If when={!failure() && !loading() && !!root() && !files().length}>
        <PanelNote icon="git-compare" text="Nothing changed since the last commit." />
      </If>
      <If when={!failure() && !loading() && files().length}>
        <ChangedFiles scope="repository" root={root()!} files={files()} />
      </If>
    </View>
  );
}

/** What the conversation's agent changed in its folder since Hermes' oldest checkpoint of it, a file per row. */
function ConversationChanges() {
  effect(() => {
    if (chatLiveId()) untracked(() => void readConversationChanges());
  });
  rereadAfterTurns(() => void readConversationChanges(true));
  // Whether the agent's new conversations keep checkpoints: a new one's first message fixes it.
  effect(() => {
    const agent = chatAgent();
    if (agent) untracked(() => void agentCheckpoints.load(agent));
  });
  const agentKeeps = (): boolean | null => {
    const agent = chatAgent();
    const setting = agent ? agentCheckpoints.of(agent) : null;
    return setting?.state === "ready" ? setting.on : null;
  };
  const name = () => agentName(chatAgent());
  const turnFailure = signal<string | null>(null);
  const read = () => conversationChanges();
  const changes = () => {
    const value = read();
    return value?.state === "ready" ? value.changes : null;
  };
  const files = (): CheckpointChange[] => {
    const now = changes();
    return now?.state === "read" ? now.files : [];
  };
  // A new conversation changed nothing yet; one opened is read once it runs live.
  const unstarted = () => !currentSessionId();
  const loading = () => {
    if (!unstarted()) return !read() || read()?.state === "loading" || !folderCwd();
    const agent = chatAgent();
    const setting = agent ? agentCheckpoints.of(agent) : null;
    return !!agent && (!setting || setting.state === "loading");
  };
  const failed = () => read()?.state === "failed";
  const shown = () => !unstarted() && !loading() && !failed();
  return (
    <View class="min-h-0 flex-1">
      <If when={shown() && files().length}>
        <View class="h-7 flex-row items-center gap-2 px-4">
          <ChangeCounts files={files()} />
          <Text style={{ numberOfLines: 1 }} class="shrink text-xs text-muted-foreground">
            since the oldest checkpoint
          </Text>
        </View>
      </If>
      <If when={failed()}>
        <PanelFailed message={conversationChangesFailure() ?? "What the agent changed could not be read."} onRetry={() => void readConversationChanges(true)} />
      </If>
      <If when={loading()}>
        <PanelLoading label="Reading the changes" />
      </If>
      <If when={unstarted() && !loading() && agentKeeps() !== false}>
        <PanelNote icon="history" text="The agent has not changed any file in this conversation yet." />
      </If>
      <If when={unstarted() && agentKeeps() === false}>
        <PanelNote icon="history" text={`Checkpoints are off for ${name()}, so what this conversation changes will not show here.`}>
          <TurnOnCheckpoints failure={turnFailure()} onDone={(line) => turnFailure.set(line)} />
        </PanelNote>
      </If>
      <If when={shown() && changes()?.state === "off" && agentKeeps() === false}>
        <PanelNote
          icon="history"
          text={`This conversation keeps no checkpoints, so what its agent changed cannot be shown. Turned on, they apply to ${name()}'s new conversations.`}
        >
          <TurnOnCheckpoints failure={turnFailure()} onDone={(line) => turnFailure.set(line)} />
        </PanelNote>
      </If>
      <If when={shown() && changes()?.state === "off" && agentKeeps() === true}>
        <PanelNote icon="history" text={`Checkpoints were turned on after this conversation started: ${name()}'s new conversations keep them.`} />
      </If>
      <If when={shown() && changes()?.state === "off" && agentKeeps() === null}>
        <PanelNote icon="history" text="This conversation keeps no checkpoints, so what its agent changed cannot be shown." />
      </If>
      <If when={shown() ? changes() : null}>
        {(now) => (
          <If when={now().state === "refused" ? (now() as Extract<SessionChanges, { state: "refused" }>).reason : null}>
            {(reason) => <PanelNote icon="history" text={reason()} />}
          </If>
        )}
      </If>
      <If when={shown() && changes()?.state === "read" && !files().length}>
        <PanelNote
          icon="history"
          text="Nothing changed here since the oldest checkpoint. Hermes keeps none of a home folder, or of a folder above it."
        />
      </If>
      <If when={shown() && files().length}>
        <ChangedFiles scope="conversation" root={folderCwd()!} files={files()} />
        <If when={changes()?.state === "read" && (changes() as Extract<SessionChanges, { state: "read" }>).cut}>
          <Text class="px-4 py-2 text-xs text-muted-foreground">The changes are too long to read whole: the last files are missing.</Text>
        </If>
      </If>
    </View>
  );
}

/**
 * Turns on the open conversation's agent's checkpoints, in its config. The switch moves at once, so a refusal brings
 * this button back anew: its line (`failure`) is kept by the view around it.
 */
function TurnOnCheckpoints(props: { failure: string | null; onDone: (failure: string | null) => void }) {
  const turnOn = async () => {
    const agent = chatAgent();
    if (!agent) return;
    props.onDone(null);
    props.onDone(await agentCheckpoints.set(agent, true));
  };
  return (
    <>
      <Button label="Turn On Checkpoints" size="sm" variant="outline" onPress={() => void turnOn()} />
      <If when={props.failure}>{(text) => <Text class="text-center text-xs text-destructive">{text()}</Text>}</If>
    </>
  );
}

/** A changed file's diff, in one column: against the last commit, or the oldest checkpoint of the conversation's folder. */
export function DiffTab(props: { scope: ChangesScope; root: string; path: string }) {
  const checkpoint = props.scope === "conversation";
  const reload = () => (checkpoint ? void readConversationChanges(true) : void readDiff(props.root, props.path, true));
  if (checkpoint) void readConversationChanges();
  else void readDiff(props.root, props.path);
  rereadAfterTurns(reload);
  const read = () => (checkpoint ? conversationChanges() : diffOf(props.root, props.path));
  const checkpointFile = () => {
    const value = conversationChanges();
    return value?.state === "ready" && value.changes.state === "read" ? value.changes.files.find((file) => file.path === props.path) : undefined;
  };
  const patch = (): string | null => {
    if (checkpoint) return conversationChanges()?.state === "ready" ? (checkpointFile()?.patch ?? "") : null;
    const value = diffOf(props.root, props.path);
    return value?.state === "ready" ? value.patch : null;
  };
  const absolute = changedPath(props.root, props.path);
  const kind = () => {
    if (checkpoint) return checkpointFile()?.kind;
    const value = changesOf(props.root);
    return value?.state === "ready" ? value.files.find((file) => file.path === props.path)?.kind : undefined;
  };
  const failure = () => (checkpoint ? conversationChangesFailure() : changesFailure(props.root, props.path));
  return (
    <View class="min-h-0 flex-1">
      <PanelHeader path={props.path}>
        <If when={kind() !== "deleted"}>
          <IconButton icon="file" label="Open file" size="sm" onPress={() => openFile(absolute)} />
        </If>
        <If when={kind() !== "deleted" && versioned(absolute)}>
          <IconButton icon="history" label="Version history" size="sm" onPress={() => openVersions(absolute)} />
        </If>
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </PanelHeader>
      <If when={read()?.state === "failed"}>
        <PanelFailed message={failure() ?? "The changes could not be read."} onRetry={reload} />
      </If>
      <If when={!read() || read()?.state === "loading"}>
        <PanelLoading label="Reading the changes" fill />
      </If>
      <If when={patch() !== null && !patch()!.trim()}>
        <PanelNote icon="file-diff" text={checkpoint ? "This file has no changes since the oldest checkpoint anymore." : "This file has no changes since the last commit anymore."} />
      </If>
      <If when={patch() !== null && isBinaryDiff(patch()!)}>
        <PanelNote icon="file-diff" text="A binary file: there are no lines to compare." />
      </If>
      <If when={patch() && patch()!.trim() && !isBinaryDiff(patch()!) ? patch() : null}>
        {(text) => <PatchView patch={text()} name={nameOf(props.path)} label={`Changes to ${nameOf(props.path)}`} />}
      </If>
    </View>
  );
}

// The panel beside the open conversation: its tabs, the launcher that opens a view in a new one, Files (the
// conversation's folder as a tree), a file's tab (its text, picture, or why it shows neither), Changes (what changed in
// its git repository since the last commit, or what its agent changed since Hermes' oldest checkpoint of its folder), a
// changed file's diff, and Processes (what its agent runs in the background).
import { Clipboard, computed, effect, Image, type JSX, keymap, reduceMotion, Scroll, signal, Text, untracked, View } from "nsh";
import { type ChangedFile, type ChangeKind, changedPath, changeTotals, isBinaryDiff } from "../gateway/changes";
import type { CheckpointChange, FileVersion, SessionChanges } from "../gateway/checkpoints";
import { type FolderEntry, inFolder, nameOf, referenceTo } from "../gateway/files";
import { type BackgroundProcess, runtimeOf } from "../gateway/processes";
import { momentLabel } from "../gateway/schedules";
import { folderName, folderPath } from "../gateway/workdir";
import { changesFailure, changesOf, diffOf, panelRepository, readChanges, readDiff, readPanelRepository } from "../store/changes";
import { chatLiveId, chatProfile, createdHere, currentSessionId, turnRunning } from "../store/chat";
import { agentCheckpoints, conversationChanges, conversationChangesFailure, readConversationChanges } from "../store/checkpoints";
import { referInDraft } from "../store/composer";
import {
  downloadFailure,
  downloadFile,
  failureOf,
  folderOf,
  isDownloading,
  panelFolder,
  previewOf,
  readFolder,
  readPanelFolder,
  readPreview,
} from "../store/files";
import {
  addTab,
  type ChangesScope,
  changesScope,
  closeTab,
  filesEntry,
  filesExpanded,
  openChanges,
  openDiff,
  openFile,
  openFiles,
  openProcesses,
  openVersions,
  type PanelTab,
  pickedVersion,
  pickVersion,
  panelTabs,
  selectedTab,
  selectFilesEntry,
  selectTab,
  setFilesExpanded,
  showChangesScope,
  showPanelOf,
} from "../store/panel";
import {
  conversationProcesses,
  isProcessOpen,
  isStopping,
  processesFailure,
  readProcesses,
  stopFailure,
  stopProcess,
  toggleProcess,
  watchProcesses,
} from "../store/processes";
import {
  compareVersion,
  fileVersions,
  fileVersionsFailure,
  isRestoring,
  readFileVersions,
  rereadFileVersions,
  restoreNotice,
  restoreVersion,
  versionComparison,
  versionComparisonFailure,
} from "../store/versions";
import { panelShown } from "../store/workspace";
import { agentName } from "../store/profiles";
import {
  Button,
  ChangeList,
  type ChangeListItem,
  type ChangeTone,
  CodeView,
  CommandRow,
  FileTree,
  type FileTreeItem,
  Icon,
  type IconName,
  IconButton,
  LoadFailed,
  LoadingSpinner,
  MenuItem,
  PanelTabs,
  PatchView,
  ProcessRow,
  type ProcessTone,
  ProfileAvatar,
  Segmented,
  VersionRow,
} from "../ui";
import { duration } from "../ui/motion";
import { itemOf } from "./ProfilePickers";

type TabLabel = { icon: IconName; label: string };
const tabLabels: { [K in PanelTab["kind"]]: (tab: Extract<PanelTab, { kind: K }>) => TabLabel } = {
  files: () => ({ icon: "folder", label: "Files" }),
  file: (tab) => ({ icon: "file", label: nameOf(tab.path) }),
  changes: () => ({ icon: "git-compare", label: "Changes" }),
  diff: (tab) => ({ icon: "file-diff", label: nameOf(tab.path) }),
  processes: () => ({ icon: "square-terminal", label: "Processes" }),
  versions: (tab) => ({ icon: "history", label: `${nameOf(tab.path)} history` }),
};
const tabLabel = (tab: PanelTab): TabLabel => (tabLabels[tab.kind] as (tab: PanelTab) => TabLabel)(tab);

// What shows while no tab is selected.
const launcher = { id: "launcher", kind: "launcher" } as const;

export function Panel() {
  // The tabs follow the open conversation, as its draft does.
  effect(() => {
    const id = currentSessionId();
    untracked(() => showPanelOf(id, createdHere(id)));
  });
  const shown = computed(() => selectedTab() ?? launcher);
  return (
    <View class="flex-1">
      <PanelTabs
        tabs={panelTabs().map((tab) => ({ id: tab.id, ...tabLabel(tab) }))}
        selected={selectedTab()?.id ?? null}
        onSelect={selectTab}
        onClose={closeTab}
        onAdd={addTab}
      />
      {/* Made again for each tab: a file's tab reads its own file. */}
      <Each of={[shown()]} key={(tab) => tab.id}>
        {(tab) => (
          <View class="min-h-0 flex-1">
            <If when={tab().kind === "launcher"}>
              <Launcher />
            </If>
            <If when={tab().kind === "files"}>
              <Files tab={tab().id} />
            </If>
            <If when={tab().kind === "file" ? (tab() as Extract<PanelTab, { kind: "file" }>).path : null}>{(path) => <FileView path={path()} />}</If>
            <If when={tab().kind === "changes"}>
              <Changes tab={tab().id} />
            </If>
            <If when={tab().kind === "processes"}>
              <Processes />
            </If>
            <If when={tab().kind === "diff" ? (tab() as Extract<PanelTab, { kind: "diff" }>) : null}>
              {(diff) => <DiffTab scope={diff().scope} root={diff().root} path={diff().path} />}
            </If>
            <If when={tab().kind === "versions" ? (tab() as Extract<PanelTab, { kind: "versions" }>).path : null}>
              {(path) => <VersionsTab tab={tab().id} path={path()} />}
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}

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

/** The panel's empty state: what the conversation works in, then the views a tab can open, each with its key. */
function Launcher() {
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
        <ContextRow leading={<ProfileAvatar item={itemOf(chatProfile())} size="xs" />} label={agentName(chatProfile())} />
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

// The disabled rows under a folder: why it shows nothing.
const noteId = (folder: string, note: string) => `${folder}\u0000${note}`;
const isNote = (id: string) => id.includes("\u0000");

/** The conversation's folder as a tree, its folders read as they open. */
function Files(props: { tab: string }) {
  readPanelFolder();
  const root = () => {
    const read = panelFolder();
    return read?.state === "ready" ? read.cwd : null;
  };
  effect(() => {
    const path = root();
    if (path) untracked(() => void readFolder(path));
  });
  const entriesOf = (path: string): FileTreeItem[] => {
    const read = folderOf(path);
    if (read?.state === "failed") return [{ id: noteId(path, "failed"), label: "Could not be read", disabled: true }];
    if (read?.state !== "ready") return [];
    if (!read.entries.length) return [{ id: noteId(path, "empty"), label: "Empty", disabled: true }];
    return read.entries.map(itemOf);
  };
  const itemOf = (entry: FolderEntry): FileTreeItem =>
    entry.folder
      ? filesExpanded(props.tab).includes(entry.path)
        ? { id: entry.path, label: entry.name, expandable: true, children: entriesOf(entry.path) }
        : { id: entry.path, label: entry.name, expandable: true }
      : { id: entry.path, label: entry.name };
  const folderSet = computed(() => {
    const folders = new Set<string>();
    const walk = (path: string) => {
      const read = folderOf(path);
      if (read?.state !== "ready") return;
      for (const entry of read.entries)
        if (entry.folder) {
          folders.add(entry.path);
          if (filesExpanded(props.tab).includes(entry.path)) walk(entry.path);
        }
    };
    const path = root();
    if (path) walk(path);
    return folders;
  });
  const items = computed(() => (root() ? entriesOf(root()!) : []));
  const expand = (next: string[]) => {
    for (const path of next) if (!filesExpanded(props.tab).includes(path)) void readFolder(path);
    setFilesExpanded(props.tab, next);
  };
  const refer = (path: string, folder: boolean) => {
    const base = root();
    if (base) referInDraft(referenceTo(path, base, folder));
  };
  const reload = () => {
    const path = root();
    if (!path) return readPanelFolder(true);
    void readFolder(path, true);
    for (const open of filesExpanded(props.tab)) void readFolder(open, true);
  };
  const rootRead = () => (root() ? folderOf(root()!) : panelFolder());
  return (
    <View class="min-h-0 flex-1">
      <View class="h-9 flex-row items-center gap-2 pl-4 pr-1.5">
        <Text style={{ numberOfLines: 1 }} class="shrink text-sm font-medium text-foreground">
          {root() ? folderName(root()!) : "Files"}
        </Text>
        <View class="flex-1" />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </View>
      <If when={rootRead()?.state === "failed"}>
        <View class="px-4 py-3">
          <LoadFailed message={(root() && failureOf(root()!)) || "The folder could not be read."} onRetry={reload} />
        </View>
      </If>
      <If when={rootRead()?.state !== "failed" && rootRead()?.state !== "ready"}>
        <View class="items-center py-6">
          <LoadingSpinner label="Reading the folder" size="sm" />
        </View>
      </If>
      <If when={root() && folderOf(root()!)?.state === "ready"}>
        <FileTree
          items={items()}
          expanded={filesExpanded(props.tab)}
          selected={filesEntry(props.tab)}
          label="Files"
          loading={(id) => filesExpanded(props.tab).includes(id) && folderOf(id)?.state === "loading"}
          onExpandedChange={expand}
          onSelect={(id) => !isNote(id) && selectFilesEntry(props.tab, id)}
          onOpen={(id) => !isNote(id) && !folderSet().has(id) && openFile(id)}
          menu={(id, folder) => (
            <>
              <MenuItem label="Add to Message" icon="at-sign" onSelect={() => refer(id, folder)} />
              <MenuItem label="Copy Path" icon="copy" onSelect={() => void Clipboard.writeText(id)} />
              <If when={!folder}>
                <MenuItem label="Download" icon="download" onSelect={() => void downloadFile(id)} />
              </If>
            </>
          )}
          empty={
            <View class="px-4 py-3">
              <Text class="text-sm text-muted-foreground">This folder is empty.</Text>
            </View>
          }
        />
      </If>
    </View>
  );
}

/** A file's tab: its path, its commands, then its text, its picture, or why it shows neither. */
function FileView(props: { path: string }) {
  void readPreview(props.path);
  const root = () => {
    const read = panelFolder();
    return read?.state === "ready" ? read.cwd : null;
  };
  const read = () => previewOf(props.path);
  const preview = () => {
    const value = read();
    return value?.state === "ready" ? value.preview : null;
  };
  const refer = () => {
    const base = root();
    referInDraft(referenceTo(props.path, base ?? "", false));
  };
  return (
    <View class="min-h-0 flex-1">
      <View class="h-9 flex-row items-center gap-1 pl-4 pr-1.5">
        <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="shrink text-xs text-muted-foreground">
          {root() ? inFolder(props.path, root()!) : props.path}
        </Text>
        <View class="flex-1" />
        <IconButton icon="at-sign" label="Add to message" size="sm" onPress={refer} />
        <If when={versioned(props.path)}>
          <IconButton icon="history" label="Version history" size="sm" onPress={() => openVersions(props.path)} />
        </If>
        <IconButton icon="download" label="Download" size="sm" loading={isDownloading(props.path)} onPress={() => void downloadFile(props.path)} />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={() => void readPreview(props.path, true)} />
      </View>
      <If when={downloadFailure(props.path)}>
        {(text) => <Text class="px-4 pb-2 text-xs text-destructive">{text()}</Text>}
      </If>
      <If when={read()?.state === "failed"}>
        <View class="px-4 py-3">
          <LoadFailed message={failureOf(props.path) ?? "The file could not be read."} onRetry={() => void readPreview(props.path, true)} />
        </View>
      </If>
      <If when={!read() || read()?.state === "loading"}>
        <View class="flex-1 items-center justify-center">
          <LoadingSpinner label="Reading the file" />
        </View>
      </If>
      <If when={preview()?.kind === "text" ? (preview() as Extract<NonNullable<ReturnType<typeof preview>>, { kind: "text" }>) : null}>
        {(text) => (
          <>
            <If when={text().truncated}>
              <Text class="px-4 pb-2 text-xs text-muted-foreground">Only the first 8 MB show. Download it to read the rest.</Text>
            </If>
            <CodeView text={text().text} name={nameOf(props.path)} label={nameOf(props.path)} />
          </>
        )}
      </If>
      <If when={preview()?.kind === "image" ? (preview() as { kind: "image"; url: string }).url : null}>
        {(url) => (
          <View class="flex-1 p-4">
            <Image src={url()} fadeDuration={reduceMotion() ? 0 : duration.base} style={{ objectFit: "contain" }} accessibilityLabel={nameOf(props.path)} class="flex-1" />
          </View>
        )}
      </If>
      <If when={preview()?.kind === "binary" || preview()?.kind === "large"}>
        <View class="flex-1 items-center justify-center gap-3 px-6">
          <Icon name="file" size="md" tone="muted" />
          <Text class="text-center text-sm text-muted-foreground">
            {preview()?.kind === "large" ? "This file is too large to show here." : "A binary file: there is no text to show."}
          </Text>
          <Button label="Download" icon="download" size="sm" variant="outline" loading={isDownloading(props.path)} onPress={() => void downloadFile(props.path)} />
        </View>
      </If>
    </View>
  );
}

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

/** Reads again with `read` each time the conversation's turn ends: its agent may have changed files. */
function rereadAfterTurns(read: () => void) {
  let running = untracked(turnRunning);
  effect(() => {
    const now = turnRunning();
    if (running && !now) untracked(read);
    running = now;
  });
}

// The conversation's folder and the repository holding it, once known.
const folderCwd = () => {
  const read = panelFolder();
  return read?.state === "ready" ? read.cwd : null;
};
const repositoryRoot = () => {
  const read = panelRepository();
  return read?.state === "ready" ? read.root : null;
};

const scopeOptions = [
  { value: "repository", label: "Repository" },
  { value: "conversation", label: "Conversation" },
] as const satisfies readonly { value: ChangesScope; label: string }[];

/**
 * What changed: in the repository holding the conversation's folder since its last commit, or in the folder since
 * Hermes' oldest checkpoint of it, what the conversation's agent changed. The repository shows first, unless the folder
 * is in none.
 */
function Changes(props: { tab: string }) {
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
      <If when={failure()}>
        {(text) => (
          <View class="px-4 py-3">
            <LoadFailed message={text()} onRetry={retry} />
          </View>
        )}
      </If>
      <If when={!failure() && loading()}>
        <View class="items-center py-6">
          <LoadingSpinner label="Reading the changes" size="sm" />
        </View>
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
    const agent = chatProfile();
    if (agent) untracked(() => void agentCheckpoints.load(agent));
  });
  const agentKeeps = (): boolean | null => {
    const agent = chatProfile();
    const setting = agent ? agentCheckpoints.of(agent) : null;
    return setting?.state === "ready" ? setting.on : null;
  };
  const name = () => agentName(chatProfile());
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
    const agent = chatProfile();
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
        <View class="px-4 py-3">
          <LoadFailed message={conversationChangesFailure() ?? "What the agent changed could not be read."} onRetry={() => void readConversationChanges(true)} />
        </View>
      </If>
      <If when={loading()}>
        <View class="items-center py-6">
          <LoadingSpinner label="Reading the changes" size="sm" />
        </View>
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
    const agent = chatProfile();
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

/** A view's empty state: an icon over a muted line, centered, and what to do about it. */
function PanelNote(props: { icon: IconName; text: string; children?: JSX.Element }) {
  return (
    <View class="flex-1 items-center justify-center gap-3 px-6">
      <Icon name={props.icon} size="md" tone="muted" />
      <Text class="text-center text-sm text-muted-foreground">{props.text}</Text>
      {props.children}
    </View>
  );
}

/** A changed file's diff, in one column: against the last commit, or the oldest checkpoint of the conversation's folder. */
function DiffTab(props: { scope: ChangesScope; root: string; path: string }) {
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
      <View class="h-9 flex-row items-center gap-1 pl-4 pr-1.5">
        <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="shrink text-xs text-muted-foreground">
          {props.path}
        </Text>
        <View class="flex-1" />
        <If when={kind() !== "deleted"}>
          <IconButton icon="file" label="Open file" size="sm" onPress={() => openFile(absolute)} />
        </If>
        <If when={kind() !== "deleted" && versioned(absolute)}>
          <IconButton icon="history" label="Version history" size="sm" onPress={() => openVersions(absolute)} />
        </If>
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </View>
      <If when={read()?.state === "failed"}>
        <View class="px-4 py-3">
          <LoadFailed message={failure() ?? "The changes could not be read."} onRetry={reload} />
        </View>
      </If>
      <If when={!read() || read()?.state === "loading"}>
        <View class="flex-1 items-center justify-center">
          <LoadingSpinner label="Reading the changes" />
        </View>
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

// A version's moment, to the second: checkpoints of one turn come a few seconds apart.
const versionClock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
const versionWhen = (version: FileVersion) => momentLabel(version.at, Date.now(), (date) => versionClock.format(date));

/** Whether the file at `path` can have versions: in the folder of a conversation running live, whose checkpoints Hermes reads. */
const versioned = (path: string) => {
  const base = folderCwd();
  return !!chatLiveId() && !!base && inFolder(path, base) !== path;
};

/**
 * A file's versions that the conversation's checkpoints keep: the list, newest first, the one picked compared with
 * the file (what restoring it changes), and Restore. The newest that differs from the file is compared first.
 */
function VersionsTab(props: { tab: string; path: string }) {
  effect(() => {
    if (chatLiveId()) untracked(() => void readFileVersions(props.path));
  });
  rereadAfterTurns(() => void rereadFileVersions(props.path));
  const read = () => fileVersions(props.path);
  const history = () => {
    const value = read();
    return value?.state === "ready" && value.history.state === "read" ? value.history : null;
  };
  const off = () => {
    const value = read();
    return value?.state === "ready" && value.history.state === "off";
  };
  const picked = computed((): FileVersion | null => {
    const known = history();
    if (!known) return null;
    const chosen = pickedVersion(props.tab);
    return known.versions.find((version) => version.hash === chosen) ?? known.versions.find((version) => version.hash !== known.current) ?? known.versions[0] ?? null;
  });
  effect(() => {
    const version = picked();
    if (version) untracked(() => void compareVersion(props.path, version.hash));
  });
  const compared = () => {
    const version = picked();
    return version ? versionComparison(props.path, version.hash) : null;
  };
  const comparison = () => {
    const value = compared();
    return value?.state === "ready" && value.history.state === "read" ? value.history : null;
  };
  const preview = () => comparison()?.preview ?? null;
  const reload = () => void rereadFileVersions(props.path);
  const restorable = () => !!comparison() && !!preview() && preview()!.kind !== "same" && picked()?.hash !== history()?.current;
  const restore = () => {
    const version = picked();
    const now = comparison();
    if (!version || !now) return;
    // Kept picked: it is the file once restored, where the first that differs would be picked next.
    pickVersion(props.tab, version.hash);
    void restoreVersion(props.path, version.hash, now.currentHash, versionWhen(version).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase()));
  };
  const root = folderCwd;
  return (
    <View class="min-h-0 flex-1">
      <View class="h-9 flex-row items-center gap-1 pl-4 pr-1.5">
        <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="shrink text-xs text-muted-foreground">
          {root() ? inFolder(props.path, root()!) : props.path}
        </Text>
        <View class="flex-1" />
        <IconButton icon="file" label="Open file" size="sm" onPress={() => openFile(props.path)} />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </View>
      <If when={!chatLiveId()}>
        <PanelNote icon="history" text="A file's versions show once the conversation has started." />
      </If>
      <If when={read()?.state === "failed"}>
        <View class="px-4 py-3">
          <LoadFailed message={fileVersionsFailure(props.path) ?? "The file's versions could not be read."} onRetry={reload} />
        </View>
      </If>
      <If when={!!chatLiveId() && (!read() || read()?.state === "loading")}>
        <View class="items-center py-6">
          <LoadingSpinner label="Reading the versions" size="sm" />
        </View>
      </If>
      <If when={off()}>
        <PanelNote icon="history" text="This conversation keeps no checkpoints, so its files have no versions." />
      </If>
      <If when={history() && !history()!.versions.length}>
        <PanelNote icon="history" text="No checkpoint holds this file yet. Hermes keeps one before its agent changes a file." />
      </If>
      <If when={history()?.versions.length}>
        <Scroll class="max-h-44 shrink-0" contentClass="gap-0.5 px-1.5 pb-2">
          <View role="radiogroup" accessibilityLabel="Versions" class="gap-0.5">
            <Each of={history()!.versions} key={(version) => version.hash}>
              {(version) => (
                <VersionRow
                  when={versionWhen(version())}
                  reason={version().reason}
                  current={version().hash === history()?.current}
                  picked={version().hash === picked()?.hash}
                  onPress={() => pickVersion(props.tab, version().hash)}
                />
              )}
            </Each>
          </View>
        </Scroll>
        <View class="h-px bg-border" />
        <View class="min-h-0 flex-1">
          <If when={compared()?.state === "failed"}>
            <View class="px-4 py-3">
              <LoadFailed
                message={versionComparisonFailure(props.path, picked()!.hash) ?? "The version could not be compared."}
                onRetry={() => void compareVersion(props.path, picked()!.hash, true)}
              />
            </View>
          </If>
          <If when={!compared() || compared()?.state === "loading"}>
            <View class="flex-1 items-center justify-center">
              <LoadingSpinner label="Comparing the version" />
            </View>
          </If>
          <If when={preview()?.kind === "diff" ? (preview() as { kind: "diff"; patch: string }).patch : null}>
            {(patch) => <PatchView patch={patch()} name={nameOf(props.path)} label={`What restoring this version of ${nameOf(props.path)} changes`} />}
          </If>
          <If when={preview()?.kind === "same"}>
            <PanelNote icon="history" text="This version is the file as it is now." />
          </If>
          <If when={preview()?.kind === "text" ? (preview() as { kind: "text"; text: string; why: string }) : null}>
            {(text) => (
              <>
                <Text class="px-4 pb-2 text-xs text-muted-foreground">{text().why}</Text>
                <CodeView text={text().text} name={nameOf(props.path)} label={`This version of ${nameOf(props.path)}`} />
              </>
            )}
          </If>
          <If when={preview()?.kind === "image" ? (preview() as { kind: "image"; url: string }).url : null}>
            {(url) => (
              <View class="flex-1 p-4">
                <Image src={url()} fadeDuration={reduceMotion() ? 0 : duration.base} style={{ objectFit: "contain" }} accessibilityLabel={`This version of ${nameOf(props.path)}`} class="flex-1" />
              </View>
            )}
          </If>
          <If when={preview()?.kind === "none" ? (preview() as { kind: "none"; why: string }).why : null}>
            {(why) => <PanelNote icon="history" text={why()} />}
          </If>
        </View>
        <View class="gap-2 border-t border-border px-4 py-2.5">
          <If when={restoreNotice(props.path)}>
            {(notice) => <Text class={`text-xs ${notice().kind === "restored" ? "text-muted-foreground" : "text-destructive"}`}>{notice().text}</Text>}
          </If>
          <Button
            label="Restore This Version"
            icon="rotate-ccw"
            size="sm"
            variant="outline"
            class="self-end"
            disabled={!restorable()}
            loading={isRestoring(props.path)}
            onPress={restore}
          />
        </View>
      </If>
    </View>
  );
}

// How a process stands, as its row says it.
const processLook = (process: BackgroundProcess): { tone: ProcessTone; status: string } => {
  if (process.running) return { tone: "running", status: process.uptime === null ? "Running" : `Running for ${runtimeOf(process.uptime)}` };
  if (process.stopped || process.exitCode === null) return { tone: "done", status: "Stopped" };
  if (process.exitCode === 0) return { tone: "done", status: "Done" };
  return { tone: "failed", status: `Exited with ${process.exitCode}` };
};

/** What the conversation's agent runs in the background, read every 2 s while it shows: each its output, and Stop. */
function Processes() {
  watchProcesses();
  const read = () => conversationProcesses();
  const processes = (): BackgroundProcess[] => {
    const value = read();
    return value?.state === "ready" ? value.processes : [];
  };
  const running = () => processes().filter((process) => process.running).length;
  return (
    <View class="min-h-0 flex-1">
      <View class="h-9 flex-row items-center gap-2 pl-4 pr-1.5">
        <Text class="text-sm font-medium text-foreground">Processes</Text>
        <If when={running()}>
          <Text class="text-xs tabular-nums text-muted-foreground">{`${running()} running`}</Text>
        </If>
        <View class="flex-1" />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={() => void readProcesses()} />
      </View>
      <If when={read()?.state === "failed"}>
        <View class="px-4 py-3">
          <LoadFailed message={processesFailure() ?? "The processes could not be read."} onRetry={() => void readProcesses()} />
        </View>
      </If>
      <If when={read()?.state === "loading"}>
        <View class="items-center py-6">
          <LoadingSpinner label="Reading the processes" size="sm" />
        </View>
      </If>
      <If when={(!read() || read()?.state === "ready") && !processes().length}>
        <PanelNote icon="square-terminal" text="Nothing runs in the background. What the agent starts there shows here, to follow or stop." />
      </If>
      <If when={processes().length}>
        <Scroll class="flex-1" contentClass="gap-0.5 px-1.5 pb-2">
          <Each of={processes()} key={(process) => process.id}>
            {(process) => (
              <ProcessRow
                command={process().command}
                tone={processLook(process()).tone}
                status={processLook(process()).status}
                open={isProcessOpen(process().id)}
                onToggle={() => toggleProcess(process().id)}
                running={process().running}
                onStop={() => void stopProcess(process().id)}
                stopping={isStopping(process().id)}
                output={process().output}
                failure={stopFailure(process().id)}
              />
            )}
          </Each>
        </Scroll>
      </If>
    </View>
  );
}

// The panel beside the open conversation: its tabs, the launcher that opens a view in a new one, Files (the
// conversation's folder as a tree) and a file's tab (its text, picture, or why it shows neither).
import { Clipboard, computed, effect, Image, type JSX, keymap, reduceMotion, Text, untracked, View } from "nsh";
import { type FolderEntry, inFolder, nameOf, referenceTo } from "../gateway/files";
import { folderName, folderPath } from "../gateway/workdir";
import { chatProfile, createdHere, currentSessionId } from "../store/chat";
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
  closeTab,
  filesEntry,
  filesExpanded,
  openFile,
  openFiles,
  type PanelTab,
  panelTabs,
  selectedTab,
  selectFilesEntry,
  selectTab,
  setFilesExpanded,
  showPanelOf,
} from "../store/panel";
import { panelShown } from "../store/workspace";
import { agentName } from "../store/profiles";
import {
  Button,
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
  ProfileAvatar,
} from "../ui";
import { duration } from "../ui/motion";
import { itemOf } from "./ProfilePickers";

const tabLabel = (tab: PanelTab): { icon: IconName; label: string } =>
  tab.kind === "files" ? { icon: "folder", label: "Files" } : { icon: "file", label: nameOf(tab.path) };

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
  // Its key opens it while the launcher shows and no field is being written in.
  effect(() => {
    if (!panelShown()) return;
    return keymap.bind("f", () => openFiles(), { when: "notEditing" });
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

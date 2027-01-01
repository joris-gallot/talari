// Files, the conversation's folder as a tree, and a file's tab: its text, its picture, or why it shows neither.
import { Clipboard, computed, effect, Image, reduceMotion, Text, untracked, View } from "nsh";
import { type FolderEntry, inFolder, nameOf, referenceTo } from "../../gateway/files";
import { folderName } from "../../gateway/workdir";
import { referInDraft } from "../../store/composer";
import { downloadFailure, downloadFile, failureOf, folderOf, isDownloading, panelFolder, previewOf, readFolder, readPanelFolder, readPreview } from "../../store/files";
import { filesEntry, filesExpanded, openFile, openVersions, selectFilesEntry, setFilesExpanded } from "../../store/panel";
import { Button, CodeView, FileTree, type FileTreeItem, IconButton, MenuItem } from "../../ui";
import { duration } from "../../ui/motion";
import { folderCwd, PanelFailed, PanelHeader, PanelLoading, PanelNote, versioned } from "./parts";

// The disabled rows under a folder: why it shows nothing.
const noteId = (folder: string, note: string) => `${folder}\u0000${note}`;
const isNote = (id: string) => id.includes("\u0000");

/** The conversation's folder as a tree, its folders read as they open. */
export function Files(props: { tab: string }) {
  readPanelFolder();
  const root = folderCwd;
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
      <PanelHeader title={root() ? folderName(root()!) : "Files"}>
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </PanelHeader>
      <If when={rootRead()?.state === "failed"}>
        <PanelFailed message={(root() && failureOf(root()!)) || "The folder could not be read."} onRetry={reload} />
      </If>
      <If when={rootRead()?.state !== "failed" && rootRead()?.state !== "ready"}>
        <PanelLoading label="Reading the folder" />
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
export function FileView(props: { path: string }) {
  void readPreview(props.path);
  const root = folderCwd;
  const read = () => previewOf(props.path);
  const preview = () => {
    const value = read();
    return value?.state === "ready" ? value.preview : null;
  };
  const refer = () => referInDraft(referenceTo(props.path, root() ?? "", false));
  return (
    <View class="min-h-0 flex-1">
      <PanelHeader path={root() ? inFolder(props.path, root()!) : props.path}>
        <IconButton icon="at-sign" label="Add to message" size="sm" onPress={refer} />
        <If when={versioned(props.path)}>
          <IconButton icon="history" label="Version history" size="sm" onPress={() => openVersions(props.path)} />
        </If>
        <IconButton icon="download" label="Download" size="sm" loading={isDownloading(props.path)} onPress={() => void downloadFile(props.path)} />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={() => void readPreview(props.path, true)} />
      </PanelHeader>
      <If when={downloadFailure(props.path)}>
        {(text) => <Text class="px-4 pb-2 text-xs text-destructive">{text()}</Text>}
      </If>
      <If when={read()?.state === "failed"}>
        <PanelFailed message={failureOf(props.path) ?? "The file could not be read."} onRetry={() => void readPreview(props.path, true)} />
      </If>
      <If when={!read() || read()?.state === "loading"}>
        <PanelLoading label="Reading the file" fill />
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
        <PanelNote icon="file" text={preview()?.kind === "large" ? "This file is too large to show here." : "A binary file: there is no text to show."}>
          <Button label="Download" icon="download" size="sm" variant="outline" loading={isDownloading(props.path)} onPress={() => void downloadFile(props.path)} />
        </PanelNote>
      </If>
    </View>
  );
}

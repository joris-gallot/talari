import { type JSX, Text, View } from "nsh";
import { Tree, type TreeItem } from "nsh/base";
import { Icon } from "./Icon";
import { ContextMenu } from "./Menu";
import { Spinner } from "./Spinner";

/** An entry of the tree: a folder (with `expandable`, read as it opens), a file, or a muted note under a folder. */
export type FileTreeItem = TreeItem;

/**
 * A folder's files as a tree: rows of 28, indented 14 per level, a chevron (turned while open) or a spinner (while
 * `loading`) before a folder, a folder or file icon, the name truncated in the middle; a disabled item is a muted note
 * ("Empty"). The selected row takes the sidebar's accent fill, a wash under the pointer. A press on a file opens it;
 * `menu` gives a row's context menu.
 */
export function FileTree(props: {
  items: FileTreeItem[];
  expanded: readonly string[];
  selected: string | null;
  label: string;
  loading: (id: string) => boolean;
  onExpandedChange: (expanded: string[]) => void;
  onSelect: (id: string) => void;
  /** A file was pressed, or Return pressed on it. */
  onOpen: (id: string) => void;
  menu?: (id: string, folder: boolean) => JSX.Element;
  empty?: JSX.Element;
}) {
  const folders = new Set<string>();
  return (
    <Tree
      items={props.items}
      expanded={[...props.expanded]}
      selected={props.selected}
      reveal
      accessibilityLabel={props.label}
      onExpandedChange={({ expanded }) => props.onExpandedChange(expanded)}
      onSelectedChange={({ selected }) => props.onSelect(selected)}
      onItemPress={({ id, clicks }) => clicks < 2 && !folders.has(id) && props.onOpen(id)}
      onAction={({ id }) => !folders.has(id) && props.onOpen(id)}
      empty={props.empty}
      class="flex-1"
      listClass="px-1.5 pb-2"
      itemClass="group h-7 rounded-md transition-colors duration-120 hover:bg-foreground/5 selected:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring/60 motion-reduce:transition-none"
      renderItem={(entry) => {
        if (entry.folder) folders.add(entry.id);
        const row = (
          <View class="h-7 flex-row items-center gap-1.5 pr-2" style={{ paddingLeft: 6 + entry.depth * 14 }}>
            <View class="size-3 items-center justify-center">
              <If when={entry.folder && props.loading(entry.id)} else={
                <If when={entry.folder}>
                  <Icon name="chevron-right" size="xs" tone="muted" class="transition-transform duration-180 ease-out group-aria-expanded:rotate-90 motion-reduce:transition-none" />
                </If>
              }>
                <Spinner size="xs" tone="muted" />
              </If>
            </View>
            <If when={!entry.disabled}>
              <Icon name={entry.folder ? "folder" : "file"} size="sm" tone="muted" />
            </If>
            <Text
              style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }}
              class={`shrink text-sm ${entry.disabled ? "text-muted-foreground" : "text-foreground"}`}
            >
              {entry.label}
            </Text>
          </View>
        );
        return props.menu && !entry.disabled ? <ContextMenu trigger={row}>{props.menu(entry.id, entry.folder)}</ContextMenu> : row;
      }}
    />
  );
}

import { Text, View } from "nsh";
import { Button, Command, Popover } from "nsh/base";
import { TooltipLabel } from "./Button";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";
import { Spinner } from "./Spinner";
import { focusRing, popupSurface, wash } from "./classes";

/** A folder a `FolderMenu` lists: its whole path, and its name. */
export interface FolderMenuEntry {
  path: string;
  name: string;
}

/**
 * A conversation's working folder, quiet under the composer (its name, then its branch), and the popup above it that
 * changes it: a path to type, completed by the folders under it; Return uses the path, a folder goes into it.
 */
export function FolderMenu(props: {
  cwd: string;
  name: string;
  /** The folder as its whole path reads, in the tooltip and to screen readers; `cwd` by default. */
  path?: string;
  branch: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  query: string;
  onQueryChange: (query: string) => void;
  /** The folder the typed path names, which Use moves to; `null` while none is typed. */
  target: string | null;
  /** The folder above the one listed, `null` at the top. */
  parent: string | null;
  folders: readonly FolderMenuEntry[];
  loading: boolean;
  /** Why the last move failed, under the list. */
  error: string | null;
  onUse: (path: string) => void;
  /** Why the folder cannot change now (a turn runs): the button is off, and says so. */
  disabledReason?: string | null;
  testID?: string;
}) {
  const items = () => [
    ...(props.target ? [{ id: "use", label: `Use ${props.target}`, checked: props.target === props.cwd }] : []),
    ...(props.parent ? [{ id: `dir:${props.parent}`, label: "..", group: "Folders" }] : []),
    ...props.folders.map((folder) => ({ id: `dir:${folder.path}`, label: folder.name, group: "Folders" })),
  ];
  const label = () => `Working folder: ${props.path ?? props.cwd}${props.branch ? `, on ${props.branch}` : ""}`;
  return (
    <Popover
      popupClass={`w-96 ${popupSurface} p-0`}
      popupStartingClass="opacity-0 scale-97 translate-y-1"
      popupEndingClass="opacity-0 duration-120 ease-in"
      open={props.open}
      onOpenChange={(event) => props.onOpenChange(event.open)}
      placement="top"
      align="start"
      offset={6}
      trigger={
        <Button
          hasPopup
          expanded={props.open}
          selected={props.open}
          disabled={!!props.disabledReason}
          accessibilityLabel={label()}
          tooltip={props.open ? undefined : <TooltipLabel placement="top" text={props.disabledReason || (props.path ?? props.cwd)} />}
          testID={props.testID}
          class={`h-7 min-w-0 shrink flex-row items-center gap-1.5 rounded-md px-2 ${wash} selected:bg-foreground/10 ${focusRing} ${rowMotion}`}
        >
          <Icon name="folder" size="sm" tone="muted" />
          <Text class="shrink text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.name}
          </Text>
          <If when={props.branch}>
            {(branch) => (
              <>
                <Icon name="chevron-right" size="xs" tone="muted" />
                <Text class="shrink text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                  {branch()}
                </Text>
              </>
            )}
          </If>
        </Button>
      }
    >
      <Command
        items={items()}
        filterable={false}
        loading={props.loading}
        query={props.query}
        onQueryChange={(event) => props.onQueryChange(event.query)}
        placeholder="A folder on the gateway's machine"
        accessibilityLabel="Folders"
        searchAccessibilityLabel="Folder path"
        autoFocus
        onSelect={({ id }) => {
          if (id === "use" && props.target) props.onUse(props.target);
          else if (id.startsWith("dir:")) props.onQueryChange(`${id.slice(4).replace(/\/+$/, "")}/`);
        }}
        onCancel={() => props.onOpenChange(false)}
        class="p-1"
        searchPrefix={<Icon name="folder" size="sm" tone="muted" />}
        searchSuffix={
          <If when={props.loading}>
            <Spinner size="sm" tone="muted" />
          </If>
        }
        searchBarClass="h-8 flex-row items-center gap-2 border-b border-border px-2 mb-1"
        searchClass="flex-1 font-mono text-xs text-popover-foreground placeholder:text-muted-foreground"
        listClass="max-h-60"
        groupClass="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
        itemClass="h-7 flex-row items-center gap-2 rounded-sm px-2 focus:bg-foreground/5 checked:bg-foreground/5 transition-colors duration-120 motion-reduce:transition-none"
        renderItem={(entry) => (
          <If
            when={entry.id === "use"}
            else={
              <View class="flex-1 flex-row items-center gap-2">
                <Icon name={entry.label === ".." ? "corner-left-up" : "folder"} size="sm" tone="muted" />
                <Text class="flex-1 text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
                  {entry.label}
                </Text>
                <If when={entry.label !== ".."}>
                  <Icon name="chevron-right" size="xs" tone="muted" />
                </If>
              </View>
            }
          >
            <View class="flex-1 flex-row items-center gap-2">
              <Icon name="folder-check" size="sm" tone="primary" />
              <Text class="text-sm font-medium text-popover-foreground">Use</Text>
              <Text class="flex-1 font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1, textOverflow: "ellipsis-start" }}>
                {props.target ?? ""}
              </Text>
              <If when={entry.checked}>
                <Icon name="check" size="sm" tone="primary" />
              </If>
            </View>
          </If>
        )}
        empty={<Text class="px-2 py-3 text-sm text-muted-foreground">No folder here.</Text>}
        footer={
          <If when={props.error}>
            {(error) => (
              <View class="border-t border-border px-3 py-2">
                <Text class="text-xs text-destructive">{error()}</Text>
              </View>
            )}
          </If>
        }
      />
    </Popover>
  );
}

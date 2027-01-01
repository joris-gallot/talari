import { computed, createMotion, effect, type JSX, signal, Text, View, type ViewRef } from "nsh";
import { Command, Dialog as BaseDialog } from "nsh/base";
import { ChromeWash } from "./ChromeWash";
import { Icon, type IconName } from "./Icon";
import { duration } from "./motion";
import { type ProfileMenuItem, ProfileAvatar } from "./ProfileMenu";
import { Spinner } from "./Spinner";

/** An entry of a `CommandPalette`: its label in its section, what leads it, and what follows it muted. */
export interface PaletteRow {
  id: string;
  label: string;
  group: string;
  /** Muted after the label. */
  detail?: string | null;
  /** What leads it: an agent's avatar, else an icon. */
  avatar?: ProfileMenuItem | null;
  icon?: IconName | null;
  /** Its keys, as `keymap` names them, shown at its end. */
  shortcut?: string | null;
  /** The one in effect: checked at its end. */
  checked?: boolean;
  /** What Return does to it, named in the footer while it is highlighted. */
  action?: string | null;
}

/**
 * A palette over the top of the window: a search field over entries in sections, and a footer naming the keys. Up and
 * Down move, Return chooses, Escape clears the query and then closes. The app answers the query (`rows`, `busy` while
 * more is coming).
 */
export function CommandPalette(props: {
  open: boolean;
  query: string;
  onQuery: (query: string) => void;
  rows: readonly PaletteRow[];
  busy?: boolean;
  placeholder: string;
  empty: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** The chrome's wash (0 to 100) over what is behind it blurred, as the sidebar and the window bar show: else a popover's fill. */
  wash?: number | null;
  testID?: string;
}) {
  const byId = computed(() => new Map(props.rows.map((row) => [row.id, row])));
  const highlighted = signal<string | null>(null);
  const action = computed(() => byId().get(highlighted() ?? "")?.action ?? null);
  // What is in view, for the keys to keep what comes next in the way they go in view too: the rows and the room under
  // each (the list's padding, past the last one) by id, the section headings by heading.
  const shown = new Map<string, ViewRef>();
  const below = new Map<string, ViewRef>();
  const headings = new Map<string, ViewRef>();
  let last = -1;
  // The row under the pointer: the highlight following it reveals nothing more, the list stays where the user looks.
  let pointed: string | null = null;
  const follow = (id: string | null) => {
    highlighted.set(id);
    const rows = props.rows;
    const at = id ? rows.findIndex((row) => row.id === id) : -1;
    const from = last;
    last = at;
    const row = rows[at];
    if (!row || from < 0 || at === from) return;
    const next = rows[at > from ? at + 1 : at - 1];
    const ahead = at > from ? (next ? shown.get(next.id) : below.get(row.id)) : next?.group === row.group ? shown.get(next.id) : headings.get(row.group);
    // The pointer's move is told to the row once the command has moved the highlight.
    queueMicrotask(() => {
      if (pointed !== id) ahead?.reveal({ vertical: "nearest", animated: false });
    });
  };
  // The panel falls 8pt into place from 0.98 as it opens.
  const panel = createMotion();
  effect(() => {
    if (props.open) {
      void panel.play({
        duration: duration.fast,
        keyframes: [
          { opacity: 0, translateY: -8, scale: 0.98, easing: "easeOut" },
          { opacity: 1, translateY: 0, scale: 1 },
        ],
      });
    }
  });
  return (
    <BaseDialog
      open={props.open}
      animation="fade"
      accessibilityLabel="Command Palette"
      onOpenChange={({ open }) => !open && props.onClose()}
      // Glass shows the window through it: no scrim to dim what it blurs, a clear one still closing it on a press.
      backdropClass={props.wash == null ? "bg-overlay" : "bg-transparent"}
      class="mx-auto mb-auto mt-20 w-140 max-w-full px-4"
      testID={props.testID}
      backdropTestID={props.testID ? `${props.testID}-backdrop` : undefined}
    >
      <View style={panel.style} class={`overflow-hidden rounded-lg border border-border shadow-lg ${props.wash == null ? "bg-popover" : ""}`}>
        <If when={props.wash != null}>
          <ChromeWash percent={props.wash ?? 0} />
        </If>
        <Command
          items={props.rows.map((row) => ({ id: row.id, label: row.label, group: row.group, shortcut: row.shortcut ?? null, checked: row.checked ?? false }))}
          query={props.query}
          onQueryChange={({ query }) => props.onQuery(query)}
          filterable={false}
          loading={props.busy}
          autoFocus
          placeholder={props.placeholder}
          accessibilityLabel="Commands"
          searchAccessibilityLabel={props.placeholder}
          searchBarClass="h-12 flex-row items-center gap-2.5 border-b border-border pl-4 pr-3"
          searchClass="min-w-0 flex-1 self-stretch text-base text-popover-foreground placeholder:text-muted-foreground"
          searchPrefix={<Icon name="search" size="md" tone="muted" />}
          searchSuffix={
            <View class="flex-row items-center gap-2">
              <If when={props.busy}>
                <Spinner size="sm" />
              </If>
              <Keycap label="esc" />
            </View>
          }
          listClass="max-h-96 p-1.5"
          itemClass="group rounded-md px-2 focus:bg-foreground/5"
          separator={false}
          renderGroup={(group) => (
            <View ref={(view) => headings.set(group.heading, view)} class="px-2 pb-1 pt-2.5">
              <Text class="text-xs font-medium text-muted-foreground" style={{ numberOfLines: 1 }}>
                {group.heading}
              </Text>
            </View>
          )}
          renderItem={(item) => (
            <PaletteEntryRow
              row={byId().get(item.id) ?? null}
              label={item.label}
              shortcut={item.shortcutLabel ?? null}
              ref={(view) => shown.set(item.id, view)}
              belowRef={(view) => below.set(item.id, view)}
              onPointed={(over) => {
                if (over) pointed = item.id;
                else if (pointed === item.id) pointed = null;
              }}
            />
          )}
          onHighlightChange={({ highlighted: id }) => follow(id)}
          empty={<Text class="px-4 py-6 text-center text-sm text-muted-foreground">{props.empty}</Text>}
          footer={
            <View class="h-9 flex-row items-center gap-4 border-t border-border px-4">
              <View class="flex-row items-center gap-1">
                <Keycap icon="arrow-up" />
                <Keycap icon="arrow-down" />
                <Text class="ml-1 text-xs text-muted-foreground">Navigate</Text>
              </View>
              <If when={action()}>
                {(verb) => (
                  <View class="flex-row items-center gap-1">
                    <Keycap icon="corner-down-left" />
                    <Text class="ml-1 text-xs text-muted-foreground">{verb()}</Text>
                  </View>
                )}
              </If>
            </View>
          }
          onSelect={({ id }) => props.onSelect(id)}
          onCancel={() => props.onClose()}
        />
      </View>
    </BaseDialog>
  );
}

/** A key as the palette names it: its name or its icon on a faint cap. */
function Keycap(props: { label?: string; icon?: IconName }) {
  return (
    <View accessibilityElementsHidden class="h-5 min-w-5 items-center justify-center rounded-sm bg-foreground/5 px-1">
      <If when={props.icon} else={<Text class="text-xs text-muted-foreground">{props.label}</Text>}>
        {(icon) => <Icon name={icon()} size="xs" tone="muted" />}
      </If>
    </View>
  );
}

// One view across the row: the command lays its row's content out as a column. A clear strip as tall as the list's
// padding hangs under it, for the keys to bring that room into view past the last row.
function PaletteEntryRow(props: {
  row: PaletteRow | null;
  label: string;
  shortcut: string | null;
  ref: (view: ViewRef) => void;
  belowRef: (view: ViewRef) => void;
  onPointed: (over: boolean) => void;
}): JSX.Element {
  // Across the item's padding too, for the pointer anywhere on the highlight.
  return (
    <View
      ref={props.ref}
      onMouseEnter={() => props.onPointed(true)}
      onMouseLeave={() => props.onPointed(false)}
      class="-mx-2 h-9 flex-1 flex-row items-center gap-2.5 px-2"
    >
      <View ref={props.belowRef} class="absolute -bottom-1.5 left-0 h-1.5 w-px" style={{ pointerEvents: "none" }} />
      <View class="w-5 items-center">
        <If when={props.row?.avatar} else={<Icon name={props.row?.icon ?? "chevron-right"} size="sm" tone="muted" />}>
          {(avatar) => <ProfileAvatar item={avatar()} size="sm" />}
        </If>
      </View>
      <View class="min-w-0 flex-1 flex-row items-center gap-2">
        <Text class="shrink text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
          {props.label}
        </Text>
        <If when={props.row?.detail}>
          {(detail) => (
            <Text class="min-w-0 flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {detail()}
            </Text>
          )}
        </If>
      </View>
      <If when={props.shortcut}>
        {(keys) => <Keycap label={keys()} />}
      </If>
      <If when={props.row?.checked}>
        <Icon name="check" size="sm" tone="primary" />
      </If>
    </View>
  );
}

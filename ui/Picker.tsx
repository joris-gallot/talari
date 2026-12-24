import { type JSX, signal, Text, View } from "nsh";
import { Button, Command, Menu, MenuItem, Popover } from "nsh/base";
import { Button as TextButton } from "./Button";
import { Icon, type IconName } from "./Icon";
import { rowMotion } from "./motion";
import { Spinner } from "./Spinner";

// Popups above the composer grow from 0.97 and slide 4pt up from it (`fast`), and fade out faster (`instant`).
const popup = {
  popupClass: "rounded-md border border-border bg-popover p-1 shadow-lg transition duration-180 ease-out motion-reduce:transition-none",
  popupStartingClass: "opacity-0 scale-97 translate-y-1",
  popupEndingClass: "opacity-0 duration-120 ease-in",
} as const;

/** The pill a picker opens from: an icon, the current value and the up-down chevrons. */
function PickerPill(props: { icon: IconName; label: string; name: string; open: boolean; testID?: string; children?: JSX.Element }) {
  return (
    <Button
      hasPopup
      expanded={props.open}
      selected={props.open}
      accessibilityLabel={`${props.name}: ${props.label}`}
      testID={props.testID}
      class={`h-7 max-w-56 flex-row items-center gap-1.5 rounded-md px-2 hover:bg-foreground/5 active:bg-foreground/10 selected:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
      {props.children ?? <Icon name={props.icon} size="sm" tone="muted" />}
      <Text class="shrink text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
        {props.label}
      </Text>
      <Icon name="chevrons-up-down" size="xs" tone="muted" />
    </Button>
  );
}

/** One value out of a few, from a menu above the pill; the current one is checked. */
export function SelectMenu(props: {
  icon: IconName;
  /** What the value is, for screen readers ("Reasoning effort"). */
  name: string;
  label: string;
  items: readonly { id: string; label: string }[];
  value: string | null;
  onSelect: (id: string) => void;
  testID?: string;
}) {
  const open = signal(false);
  return (
    <Menu
      {...popup}
      popupClass={`min-w-40 gap-px ${popup.popupClass}`}
      placement="top"
      align="start"
      offset={6}
      onOpenChange={(event) => open.set(event.open)}
      trigger={<PickerPill icon={props.icon} label={props.label} name={props.name} open={open()} testID={props.testID} />}
    >
      <Each of={props.items as { id: string; label: string }[]}>
        {(item) => (
          <MenuItem
            checked={item().id === props.value}
            role="menuitemradio"
            onSelect={() => props.onSelect(item().id)}
            accessibilityLabel={item().label}
            class="h-7 flex-row items-center gap-2 rounded-sm px-2 transition-colors duration-120 hover:bg-foreground/5 focus:bg-foreground/5 motion-reduce:transition-none"
          >
            <Text class="flex-1 text-sm text-popover-foreground">{item().label}</Text>
            <If when={item().id === props.value}>
              <Icon name="check" size="sm" tone="primary" />
            </If>
          </MenuItem>
        )}
      </Each>
    </Menu>
  );
}

/** An item of a `SearchPicker`: `detail` shows muted at the row's end. */
export interface SearchPickerItem {
  id: string;
  label: string;
  group: string;
  detail?: string;
  keywords?: string[];
}

/** One value out of many, from a searchable list above the pill, in sections; the current one is checked. */
export function SearchPicker(props: {
  icon: IconName;
  name: string;
  label: string;
  items: readonly SearchPickerItem[];
  value: string | null;
  onSelect: (id: string) => void;
  placeholder: string;
  /** The list is loading, or did not load (`onRetry` tries again). */
  state: "loading" | "ready" | "failed";
  onRetry: () => void;
  testID?: string;
}) {
  const open = signal(false);
  const details = () => new Map(props.items.map((item) => [item.id, item.detail ?? ""]));
  return (
    <Popover
      {...popup}
      popupClass={`w-80 ${popup.popupClass}`}
      open={open()}
      onOpenChange={(event) => open.set(event.open)}
      placement="top"
      align="start"
      offset={6}
      trigger={<PickerPill icon={props.icon} label={props.label} name={props.name} open={open()} testID={props.testID} />}
    >
      <If when={props.state === "ready"} else={<PickerStatus failed={props.state === "failed"} onRetry={props.onRetry} />}>
        <Command
          items={props.items.map((item) => ({ id: item.id, label: item.label, group: item.group, keywords: item.keywords, checked: item.id === props.value }))}
          placeholder={props.placeholder}
          accessibilityLabel={props.name}
          searchAccessibilityLabel={props.placeholder}
          autoFocus
          onSelect={({ id }) => {
            open.set(false);
            props.onSelect(id);
          }}
          onCancel={() => open.set(false)}
          searchPrefix={<Icon name="search" size="sm" tone="muted" />}
          searchBarClass="h-8 flex-row items-center gap-2 border-b border-border px-2 mb-1"
          searchClass="flex-1 text-sm text-popover-foreground placeholder:text-muted-foreground"
          listClass="max-h-72"
          groupClass="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
          itemClass="h-7 flex-row items-center gap-2 rounded-sm px-2 focus:bg-foreground/5 transition-colors duration-120 motion-reduce:transition-none"
          renderItem={(entry) => (
            <View class="flex-1 flex-row items-center gap-2">
              <Text class="flex-1 text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
                {entry.label}
              </Text>
              <Text class="font-mono text-xs text-muted-foreground tabular-nums">{details().get(entry.id) ?? ""}</Text>
              <View class="w-3.5">
                <If when={entry.checked}>
                  <Icon name="check" size="sm" tone="primary" />
                </If>
              </View>
            </View>
          )}
          empty={<Text class="px-2 py-3 text-sm text-muted-foreground">Nothing matches.</Text>}
        />
      </If>
    </Popover>
  );
}

function PickerStatus(props: { failed: boolean; onRetry: () => void }) {
  return (
    <If when={props.failed} else={<View class="items-center p-4"><Spinner size="sm" /></View>}>
      <View class="items-start gap-2 p-2">
        <Text class="text-sm text-muted-foreground">The list did not load.</Text>
        <TextButton label="Try again" size="sm" variant="outline" onPress={props.onRetry} />
      </View>
    </If>
  );
}

/** A small button that opens details above it (the usage): `children` is its face, `content` the popup's. */
export function DetailsButton(props: { name: string; children: JSX.Element; content: JSX.Element; testID?: string }) {
  const open = signal(false);
  return (
    <Popover
      {...popup}
      popupClass={`w-64 ${popup.popupClass} p-3`}
      open={open()}
      onOpenChange={(event) => open.set(event.open)}
      placement="top"
      align="end"
      offset={6}
      trigger={
        <Button
          hasPopup
          expanded={open()}
          selected={open()}
          accessibilityLabel={props.name}
          testID={props.testID}
          class={`h-7 flex-row items-center gap-1.5 rounded-md px-2 hover:bg-foreground/5 active:bg-foreground/10 selected:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
        >
          {props.children}
        </Button>
      }
    >
      {props.content}
    </Popover>
  );
}

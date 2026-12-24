import { type JSX, signal, Text } from "nsh";
import { ContextMenu as BaseContextMenu, Menu as BaseMenu, MenuItem as BaseMenuItem, MenuSeparator as BaseMenuSeparator } from "nsh/base";
import { IconButton } from "./Button";
import { Icon, type IconName } from "./Icon";

// The popup grows in from 0.97 and slides 4pt from its anchor (`fast`), and fades out faster (`instant`).
const popup = {
  popupClass:
    "min-w-48 gap-px rounded-md border border-border bg-popover p-1 shadow-lg transition duration-180 ease-out motion-reduce:transition-none",
  popupStartingClass: "opacity-0 scale-97 -translate-y-1",
  popupEndingClass: "opacity-0 duration-120 ease-in",
} as const;

/** The commands on the object under the pointer: a right click opens them at the pointer, a held finger on touch screens. */
export function ContextMenu(props: { trigger: JSX.Element; children: JSX.Element }) {
  // Kept open on a press outside so a right click on another row moves the menu there in one click; any other press
  // outside closes it in onCancel.
  const open = signal(false);
  return (
    <BaseContextMenu
      {...popup}
      open={open()}
      onOpenChange={(event) => open.set(event.open)}
      closeOnPressOutside={false}
      onCancel={() => open.set(false)}
      trigger={props.trigger}
    >
      {props.children}
    </BaseContextMenu>
  );
}

/** A visible menu of commands behind an icon button. */
export function MenuButton(props: { icon: IconName; label: string; children: JSX.Element }) {
  // The tooltip would cover the menu it names.
  const open = signal(false);
  return (
    <BaseMenu
      {...popup}
      placement="bottom"
      align="end"
      offset={4}
      onOpenChange={(event) => open.set(event.open)}
      trigger={<IconButton icon={props.icon} label={props.label} selected={open()} tooltip={!open()} />}
    >
      {props.children}
    </BaseMenu>
  );
}

/** A command of a menu; a destructive one is tinted and goes last, after a separator. */
export function MenuItem(props: { label: string; icon: IconName; onSelect: () => void; destructive?: boolean; testID?: string }) {
  return (
    <BaseMenuItem
      onSelect={props.onSelect}
      destructive={props.destructive}
      accessibilityLabel={props.label}
      testID={props.testID}
      class="h-7 flex-row items-center gap-2 rounded-sm px-2 transition-colors duration-120 hover:bg-foreground/5 focus:bg-foreground/5 data-destructive:hover:bg-destructive/10 data-destructive:focus:bg-destructive/10 motion-reduce:transition-none"
    >
      <Icon name={props.icon} size="sm" tone={props.destructive ? "destructive" : "muted"} />
      <Text class={`text-sm ${props.destructive ? "text-destructive" : "text-popover-foreground"}`}>{props.label}</Text>
    </BaseMenuItem>
  );
}

export function MenuSeparator() {
  return <BaseMenuSeparator class="mx-1 my-1 h-px bg-border" />;
}

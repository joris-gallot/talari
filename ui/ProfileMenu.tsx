import { Image, signal, Text, View } from "nsh";
import { Button, Menu, MenuItem } from "nsh/base";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";
import { ProviderLogo } from "./ProviderLogo";
import { Spinner } from "./Spinner";

/** A profile of a `ProfileMenu`: its picture (else its initial), its name, and the model it runs on. */
export interface ProfileMenuItem {
  id: string;
  label: string;
  initial: string;
  avatar: string | null;
  /** The model as people call it, and its provider's id for the logo. */
  model?: string | null;
  provider?: string | null;
}

type AvatarSize = "sm" | "md";

const avatarFrame: Record<AvatarSize, string> = { sm: "size-5", md: "size-7" };
const initialText: Record<AvatarSize, string> = { sm: "text-xs", md: "text-sm" };

function Avatar(props: { item: ProfileMenuItem; size: AvatarSize }) {
  return (
    <View accessibilityElementsHidden class={`items-center justify-center overflow-hidden rounded-full bg-foreground/10 ${avatarFrame[props.size]}`}>
      <If when={props.item.avatar} else={<Text class={`font-semibold text-foreground/70 ${initialText[props.size]}`}>{props.item.initial}</Text>}>
        {(src) => <Image src={src()} style={{ objectFit: "cover" }} class="absolute inset-0" />}
      </If>
    </View>
  );
}

/**
 * The agent the window works with, across a sidebar's width: its avatar and name open a menu of the others, each with
 * its model. `busy` shows a spinner in place of the chevron while the window moves to one.
 */
export function ProfileMenu(props: {
  items: readonly ProfileMenuItem[];
  value: string | null;
  busy?: boolean;
  onSelect: (id: string) => void;
  /** It opened: a moment to list the profiles again. */
  onOpen?: () => void;
  testID?: string;
}) {
  const open = signal(false);
  const current = () => props.items.find((item) => item.id === props.value) ?? null;
  return (
    <Menu
      popupClass="w-62 gap-px rounded-md border border-border bg-popover p-1 shadow-lg transition duration-180 ease-out motion-reduce:transition-none"
      popupStartingClass="opacity-0 scale-97 -translate-y-1"
      popupEndingClass="opacity-0 duration-120 ease-in"
      placement="bottom"
      align="start"
      offset={4}
      onOpenChange={(event) => {
        open.set(event.open);
        if (event.open) props.onOpen?.();
      }}
      trigger={
        <Button
          hasPopup
          expanded={open()}
          selected={open()}
          accessibilityLabel={`Profile: ${current()?.label ?? "none"}`}
          testID={props.testID}
          class={`h-8 flex-row items-center gap-2 rounded-md px-1.5 hover:bg-foreground/5 active:bg-foreground/10 selected:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
        >
          <If when={current()}>{(item) => <Avatar item={item()} size="sm" />}</If>
          <Text class="flex-1 text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
            {current()?.label ?? ""}
          </Text>
          <If when={props.busy} else={<Icon name="chevrons-up-down" size="xs" tone="muted" />}>
            <Spinner size="xs" />
          </If>
        </Button>
      }
    >
      <Each of={props.items as ProfileMenuItem[]}>
        {(item) => (
          <MenuItem
            checked={item().id === props.value}
            role="menuitemradio"
            onSelect={() => props.onSelect(item().id)}
            accessibilityLabel={item().label}
            accessibilityDescription={item().model ?? undefined}
            testID={`profile-${item().id}`}
            class="h-11 flex-row items-center gap-2.5 rounded-sm px-2 transition-colors duration-120 hover:bg-foreground/5 focus:bg-foreground/5 motion-reduce:transition-none"
          >
            <Avatar item={item()} size="md" />
            <View class="flex-1 gap-0.5">
              <Text class="text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
                {item().label}
              </Text>
              <If when={item().model}>
                {(model) => (
                  <View class="flex-row items-center gap-1">
                    <ProviderLogo provider={item().provider ?? ""} size="xs" />
                    <Text class="shrink text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                      {model()}
                    </Text>
                  </View>
                )}
              </If>
            </View>
            <View class="w-3.5">
              <If when={item().id === props.value}>
                <Icon name="check" size="sm" tone="primary" />
              </If>
            </View>
          </MenuItem>
        )}
      </Each>
    </Menu>
  );
}

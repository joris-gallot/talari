import { Image, signal, Text, View } from "nsh";
import { Button, Menu, MenuItem, MenuSeparator } from "nsh/base";
import { TooltipLabel } from "./Button";
import { Icon } from "./Icon";
import { controlMotion, rowMotion } from "./motion";
import { ProviderLogo } from "./ProviderLogo";
import { focusRing, menuRow, popupSurface, wash } from "./classes";

/** A profile of a `ProfileMenu`: its picture (else its initial on its color), its name, and the model it runs on. */
export interface ProfileMenuItem {
  id: string;
  label: string;
  initial: string;
  avatar: string | null;
  /** Its color, 1 to 6 (`profile-1` to `profile-6`), behind the initial. */
  tone: number;
  /** The model as people call it, and its provider's id for the logo. */
  model?: string | null;
  provider?: string | null;
  /** The group it starts (its gateway, with several), named above it: picked too where the menu has `allLabel`. */
  section?: { id: string; label: string } | null;
  /** Its name in the menu's list, under its group's name, where `label` says the group too. */
  rowLabel?: string | null;
}

export type AvatarSize = "xs" | "sm" | "md" | "lg";

const avatarFrame: Record<AvatarSize, string> = { xs: "size-4", sm: "size-5", md: "size-7", lg: "size-14" };
// The line box is the disc's height, so the letter lands on whole points and does not round off center on a 1x display.
const initialText: Record<AvatarSize, string> = { xs: "text-[9px] leading-4", sm: "text-[11px] leading-5", md: "text-sm leading-7", lg: "text-2xl leading-14" };
/** The fill of each profile color, 1 to 6 at indexes 0 to 5. */
export const toneFill = ["bg-profile-1", "bg-profile-2", "bg-profile-3", "bg-profile-4", "bg-profile-5", "bg-profile-6"];

/** A profile's avatar: its picture, else its initial on its color; `null` stands for every profile. */
export function ProfileAvatar(props: { item: ProfileMenuItem | null; size: AvatarSize }) {
  const fill = () => (props.item ? toneFill[(props.item.tone - 1 + toneFill.length) % toneFill.length] : "bg-foreground/10");
  return (
    <View accessibilityElementsHidden class={`items-center justify-center overflow-hidden rounded-full ${fill()} ${avatarFrame[props.size]}`}>
      <If when={props.item} else={<Icon name="layers" size={props.size === "md" || props.size === "lg" ? "sm" : "xs"} tone="muted" />}>
        {(item) => (
          <If when={item().avatar} else={<Text class={`text-center font-semibold text-profile-foreground ${initialText[props.size]}`}>{item().initial}</Text>}>
            {(src) => <Image src={src()} style={{ objectFit: "cover" }} class="absolute inset-0" />}
          </If>
        )}
      </If>
    </View>
  );
}

/** Where a `ProfileMenu` sits: atop the sidebar, across its width, or among the composer's actions. */
export type ProfileMenuPlace = "sidebar" | "composer";

const triggerClass: Record<ProfileMenuPlace, string> = {
  sidebar: "h-8 gap-2 px-1.5",
  composer: "h-7 max-w-48 gap-1.5 px-2",
};

const triggerText: Record<ProfileMenuPlace, string> = {
  sidebar: "flex-1 text-sm font-medium text-sidebar-foreground",
  composer: "shrink text-xs font-medium text-foreground",
};

/**
 * A pick among the gateway's profiles: the current one's avatar and name open a menu of them all, each with its model.
 * With `allLabel`, a first item stands for every profile, picked as `null`, and a group's name for its profiles, picked
 * as its id.
 */
export function ProfileMenu(props: {
  items: readonly ProfileMenuItem[];
  value: string | null;
  allLabel?: string;
  place?: ProfileMenuPlace;
  onSelect: (id: string | null) => void;
  /** It opened: a moment to list the profiles again. */
  onOpen?: () => void;
  /** Ends the menu with Agent Settings, which calls it. */
  onEdit?: () => void;
  testID?: string;
}) {
  const open = signal(false);
  const place = () => props.place ?? "sidebar";
  const current = () => props.items.find((item) => item.id === props.value) ?? null;
  const group = () => props.items.find((item) => item.section?.id === props.value)?.section ?? null;
  const label = () => current()?.label ?? group()?.label ?? props.allLabel ?? "";
  return (
    <Menu
      popupClass={`w-62 gap-px ${popupSurface}`}
      popupStartingClass={place() === "composer" ? "opacity-0 scale-97 translate-y-1" : "opacity-0 scale-97 -translate-y-1"}
      popupEndingClass="opacity-0 duration-120 ease-in"
      placement={place() === "composer" ? "top" : "bottom"}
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
          accessibilityLabel={`Agent: ${label() || "none"}`}
          testID={props.testID}
          class={`flex-row items-center rounded-md ${wash} selected:bg-foreground/10 ${focusRing} ${triggerClass[place()]} ${rowMotion}`}
        >
          <ProfileAvatar item={current()} size={place() === "composer" ? "xs" : "sm"} />
          <Text class={triggerText[place()]} style={{ numberOfLines: 1 }}>
            {label()}
          </Text>
          {/* Under the composer it is one of a line of quiet buttons, without chevrons. */}
          <If when={place() !== "composer"}>
            <Icon name="chevrons-up-down" size="xs" tone="muted" />
          </If>
        </Button>
      }
    >
      <If when={props.allLabel}>
        {(all) => (
          <MenuItem
            checked={props.value === null}
            role="menuitemradio"
            onSelect={() => props.onSelect(null)}
            accessibilityLabel={all()}
            testID="profile-all"
            class={`h-11 flex-row items-center gap-2.5 rounded-sm px-2 ${menuRow}`}
          >
            <ProfileAvatar item={null} size="md" />
            <Text class="flex-1 text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
              {all()}
            </Text>
            <Check shown={props.value === null} />
          </MenuItem>
        )}
      </If>
      <Each of={props.items as ProfileMenuItem[]}>
        {(item) => (
          <>
            <If when={item().section}>
              {(section) => (
                <If
                  when={props.allLabel}
                  else={
                    <MenuItem disabled role="header" accessibilityLabel={section().label} class="mt-1 h-7 justify-center px-2">
                      <Text class="text-xs font-medium text-muted-foreground" style={{ numberOfLines: 1 }}>
                        {section().label}
                      </Text>
                    </MenuItem>
                  }
                >
                  <MenuItem
                    checked={section().id === props.value}
                    role="menuitemradio"
                    onSelect={() => props.onSelect(section().id)}
                    accessibilityLabel={section().label}
                    accessibilityDescription="All its agents"
                    testID={`profile-${section().id}`}
                    class={`mt-1 h-7 flex-row items-center gap-2.5 rounded-sm px-2 ${menuRow}`}
                  >
                    <Text class="flex-1 text-xs font-medium text-muted-foreground" style={{ numberOfLines: 1 }}>
                      {section().label}
                    </Text>
                    <Check shown={section().id === props.value} />
                  </MenuItem>
                </If>
              )}
            </If>
            <MenuItem
              checked={item().id === props.value}
              role="menuitemradio"
              onSelect={() => props.onSelect(item().id)}
              accessibilityLabel={item().label}
              accessibilityDescription={item().model ?? undefined}
              testID={`profile-${item().id}`}
              class={`h-11 flex-row items-center gap-2.5 rounded-sm px-2 ${menuRow}`}
            >
              <ProfileAvatar item={item()} size="md" />
              <View class="flex-1 gap-0.5">
                <Text class="text-sm text-popover-foreground" style={{ numberOfLines: 1 }}>
                  {item().rowLabel ?? item().label}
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
              <Check shown={item().id === props.value} />
            </MenuItem>
          </>
        )}
      </Each>
      <If when={props.onEdit}>
        {(onEdit) => (
          <>
            <MenuSeparator class="my-1 h-px bg-border" />
            <MenuItem
              onSelect={() => onEdit()()}
              accessibilityLabel="Agent Settings"
              testID="profile-edit"
              class={`h-8 flex-row items-center gap-2.5 rounded-sm px-2 ${menuRow}`}
            >
              <View class="w-7 items-center">
                <Icon name="settings" size="sm" tone="muted" />
              </View>
              <Text class="flex-1 text-sm text-popover-foreground">Agent Settings</Text>
            </MenuItem>
          </>
        )}
      </If>
    </Menu>
  );
}

function Check(props: { shown: boolean }) {
  return (
    <View class="w-3.5">
      <If when={props.shown}>
        <Icon name="check" size="sm" tone="primary" />
      </If>
    </View>
  );
}

/** A profile as a quiet command in a bar: its avatar and its name (muted, at most 160 wide), a wash under the pointer and a tooltip. */
export function ProfileChip(props: { item: ProfileMenuItem; tooltip: string; onPress: () => void; testID?: string }) {
  return (
    <Button
      onPress={props.onPress}
      accessibilityLabel={props.item.label}
      accessibilityHint={props.tooltip}
      tooltip={<TooltipLabel text={props.tooltip} />}
      testID={props.testID}
      class={`group h-7 flex-row items-center gap-1.5 rounded-md px-1.5 ${wash} ${focusRing} ${controlMotion}`}
    >
      <ProfileAvatar item={props.item} size="sm" />
      <Text class="max-w-40 text-sm text-muted-foreground group-hover:text-foreground" style={{ numberOfLines: 1 }}>
        {props.item.label}
      </Text>
    </Button>
  );
}

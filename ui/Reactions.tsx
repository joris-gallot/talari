// A message's reactions: React, the Tapbacks offered above it, and the chips of the reactions left on it.
import { signal, Text, View } from "nsh";
import { Button as BaseButton, Popover } from "nsh/base";
import { TooltipLabel } from "./Button";
import { Icon } from "./Icon";
import { iconControlMotion } from "./motion";
import { focusRing, popupSurface, wash } from "./classes";

export interface ReactionChip {
  emoji: string;
  /** Whose it is, as read out ("You reacted with ❤️"). */
  name: string;
  /** The user's own: pressing it takes it off. */
  own: boolean;
}

/** React: a smiling face that opens the offered emoji above it, `picked` on the selection fill. */
export function ReactionPicker(props: { offered: readonly string[]; picked: string | null; onPick: (emoji: string) => void; testID?: string }) {
  const open = signal(false);
  return (
    <Popover
      popupClass={`${popupSurface} flex-row gap-0.5`}
      popupStartingClass="opacity-0 scale-97 translate-y-1"
      popupEndingClass="opacity-0 duration-120 ease-in"
      open={open()}
      onOpenChange={(event) => open.set(event.open)}
      placement="top"
      align="start"
      offset={4}
      trigger={
        <BaseButton
          hasPopup
          expanded={open()}
          selected={open()}
          accessibilityLabel="React"
          tooltip={open() ? undefined : <TooltipLabel text="React" />}
          testID={props.testID}
          class={`size-6 items-center justify-center rounded-sm bg-transparent ${wash} ${focusRing} ${iconControlMotion} selected:bg-foreground/10`}
        >
          <Icon name="smile-plus" size="sm" tone="muted" />
        </BaseButton>
      }
    >
      <Each of={[...props.offered]} key="index">
        {(emoji) => (
          <BaseButton
            accessibilityLabel={props.picked === emoji() ? `Remove ${emoji()}` : `React with ${emoji()}`}
            selected={props.picked === emoji()}
            onPress={() => {
              open.set(false);
              props.onPick(emoji());
            }}
            class={`size-8 items-center justify-center rounded-md ${wash} ${focusRing} ${iconControlMotion} selected:bg-foreground/10`}
          >
            <Text class="text-base leading-none">{emoji()}</Text>
          </BaseButton>
        )}
      </Each>
    </Popover>
  );
}

/** The reactions left on a message, each a small round chip; the user's own takes itself off when pressed. */
export function ReactionChips(props: { chips: readonly ReactionChip[]; onRemove: () => void; onGround?: boolean; class?: string }) {
  const fill = (own: boolean) => (props.onGround ? "bg-background/85" : own ? "bg-foreground/10" : "bg-foreground/5");
  return (
    <View class={`flex-row gap-1 ${props.class ?? ""}`}>
      <Each of={[...props.chips]} key={(chip) => `${chip.own}:${chip.emoji}`}>
        {(chip) => (
          <If
            when={chip().own}
            else={
              <View accessibilityLabel={`${chip().name} reacted with ${chip().emoji}`} class={`h-6 min-w-6 items-center justify-center rounded-full px-1.5 ${fill(false)}`}>
                <Text class="text-sm leading-none">{chip().emoji}</Text>
              </View>
            }
          >
            <BaseButton
              accessibilityLabel={`Remove your ${chip().emoji}`}
              tooltip={<TooltipLabel text="Remove" />}
              onPress={props.onRemove}
              class={`h-6 min-w-6 items-center justify-center rounded-full border border-foreground/15 px-1.5 ${fill(true)} ${wash} ${focusRing} ${iconControlMotion}`}
            >
              <Text class="text-sm leading-none">{chip().emoji}</Text>
            </BaseButton>
          </If>
        )}
      </Each>
    </View>
  );
}

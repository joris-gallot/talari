// The window's Updates: its button in the window bar, how many things can update, and the popover's rows.
import { colorScheme, createMotion, Image, type JSX, reduceMotion, Text, View } from "nsh";
import { Button as BaseButton, Popover } from "nsh/base";
import { Button, TooltipLabel } from "./Button";
import { Icon } from "./Icon";
import hermesLight from "./logos/hermes.png";
import hermesDark from "./logos/hermes-dark.png";
import { duration, iconControlMotion } from "./motion";
import { Spinner } from "./Spinner";
import { focusRing, popupSurface, wash } from "./classes";

/** The Updates button, fading in as it comes, and the popover it opens under it: `children` is its content. */
export function UpdatesButton(props: { count: number; open: boolean; onOpenChange: (open: boolean) => void; children: JSX.Element }) {
  const fade = createMotion();
  if (!reduceMotion()) void fade.play({ duration: duration.base, keyframes: [{ opacity: 0, easing: "easeOut" }, { opacity: 1 }] });
  const label = () => (props.count ? `Updates, ${props.count} available` : "Updates");
  return (
    <Popover
      popupClass={`${popupSurface} w-80 p-0`}
      popupStartingClass="opacity-0 scale-97 -translate-y-1"
      popupEndingClass="opacity-0 duration-120 ease-in"
      open={props.open}
      onOpenChange={(event) => props.onOpenChange(event.open)}
      placement="bottom"
      align="end"
      offset={6}
      trigger={
        <BaseButton
          style={fade.style}
          hasPopup
          expanded={props.open}
          selected={props.open}
          accessibilityLabel={label()}
          tooltip={props.open ? undefined : <TooltipLabel text="Updates" />}
          testID="updates-button"
          class={`h-7 flex-row items-center gap-1 rounded-md px-1.5 ${wash} ${focusRing} ${iconControlMotion} selected:bg-foreground/10`}
        >
          <Icon name="circle-arrow-down" size="sm" tone={props.count ? "primary" : "muted"} />
          <If when={props.count}>
            <Text class="text-xs font-medium tabular-nums text-foreground">{String(props.count)}</Text>
          </If>
        </BaseButton>
      }
    >
      {props.children}
    </Popover>
  );
}

/** Hermes' own app icon, light or dark as the window shows: the picture of its row. */
export function HermesIcon() {
  // A hairline keeps the light icon's white square apart from the popover.
  return (
    <View accessibilityElementsHidden class="size-7 overflow-hidden rounded-[7px] border border-border">
      <Image src={colorScheme() === "dark" ? hermesDark : hermesLight} class="absolute -inset-px" />
    </View>
  );
}

/** The commands under a row's line, small and quiet: an update's Cancel and Update Now. */
export function UpdateRowCommands(props: { children: JSX.Element }) {
  return <View class="-ml-2 mt-1 flex-row flex-wrap items-center gap-1">{props.children}</View>;
}

/** What a row of Updates is at: offered, updating, or done. */
export type UpdateRowState = "offered" | "updating" | "done";

/** One thing to update: its picture, its name, a line (versions, skills, a refusal), and its command or progress. */
export function UpdateRow(props: {
  leading: JSX.Element;
  title: string;
  line: string;
  tone?: "muted" | "destructive";
  state: UpdateRowState;
  /** The command offered (Update, Retry); none once done or while it updates. */
  action?: { label: string; onPress: () => void } | null;
  /** What shows under the line: the commands of an update under way. */
  children?: JSX.Element;
  testID?: string;
}) {
  return (
    <View class="flex-row items-center gap-2.5 px-3 py-2" testID={props.testID}>
      <View class="size-7 items-center justify-center">{props.leading}</View>
      <View class="min-w-0 flex-1">
        <Text class="text-sm font-medium text-popover-foreground" style={{ numberOfLines: 1 }}>
          {props.title}
        </Text>
        <Text class={`text-xs ${props.tone === "destructive" ? "text-destructive" : "text-muted-foreground"}`} style={{ numberOfLines: 3 }}>
          {props.line}
        </Text>
        {props.children}
      </View>
      {/* If, not a ternary: the spinner would be made again, its turn started over, at each poll of the update. */}
      <If
        when={props.state === "updating"}
        else={
          <If
            when={props.state === "done"}
            else={
              <If when={props.action}>
                {(action) => <Button label={action().label} name={`${action().label} ${props.title}`} size="sm" variant="secondary" onPress={() => action().onPress()} />}
              </If>
            }
          >
            <Icon name="circle-check" size="sm" tone="success" />
          </If>
        }
      >
        <Spinner size="sm" tone="muted" />
      </If>
    </View>
  );
}

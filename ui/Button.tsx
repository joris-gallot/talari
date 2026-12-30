import { createMotion, type JSX, reduceMotion, Text, View } from "nsh";
import { Button as BaseButton, Tooltip } from "nsh/base";
import { Icon, type IconName, IconSwap, type IconTone } from "./Icon";
import { controlMotion, duration, iconControlMotion } from "./motion";
import { Spinner } from "./Spinner";
import { focusRing, wash } from "./classes";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "floating";
export type ButtonSize = "sm" | "md";

const surface: Record<ButtonVariant, string> = {
  primary: "bg-primary hover:bg-primary/90 active:bg-primary/80",
  secondary: "bg-secondary hover:bg-accent active:bg-accent",
  ghost: `bg-transparent ${wash}`,
  outline: `border border-input bg-transparent ${wash}`,
  danger: "bg-destructive/10 hover:bg-destructive/20 active:bg-destructive/30",
  // Over content: a raised popover surface.
  floating: "border border-border bg-popover shadow-md hover:bg-accent active:bg-accent",
};

const labelTone: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  ghost: "text-foreground",
  outline: "text-foreground",
  danger: "text-destructive",
  floating: "text-foreground",
};

const iconTone: Record<ButtonVariant, IconTone> = {
  primary: "on-primary",
  secondary: "foreground",
  ghost: "muted",
  outline: "foreground",
  danger: "destructive",
  floating: "foreground",
};

const frame: Record<ButtonSize, string> = {
  sm: "h-6 px-2 gap-1 rounded-sm",
  md: "h-8 px-3 gap-2 rounded-md",
};

const square: Record<ButtonSize, string> = { sm: "size-6", md: "size-8" };
const squareRadius: Record<ButtonSize, string> = { sm: "rounded-sm", md: "rounded-md" };

const labelSize: Record<ButtonSize, string> = { sm: "text-xs", md: "text-sm" };


/** A command with a text label; `loading` keeps its size and blocks presses. */
export function Button(props: {
  label: string;
  /** The accessible name, where the label alone is ambiguous (one in each row of a list). */
  name?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  /** Takes its container's width, its icon and label at the start: a row's command, as a sidebar's foot. */
  block?: boolean;
  class?: string;
}) {
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";
  return (
    <BaseButton
      onPress={props.onPress}
      disabled={props.disabled || props.loading}
      busy={props.loading}
      accessibilityLabel={props.name ?? props.label}
      class={`flex-row items-center ${props.block ? "w-full justify-start" : "justify-center"} ${frame[size()]} ${surface[variant()]} ${focusRing} ${controlMotion} disabled:opacity-50 ${props.loading ? "opacity-80" : ""} ${props.class ?? ""}`}
    >
      <If when={props.loading} else={props.icon ? <Icon name={props.icon} size="sm" tone={iconTone[variant()]} /> : null}>
        <Spinner size="sm" tone={iconTone[variant()]} />
      </If>
      <Text class={`${labelSize[size()]} font-medium ${labelTone[variant()]}`}>{props.label}</Text>
    </BaseButton>
  );
}

/** An icon-only command: its label is the accessible name and the tooltip. */
export function IconButton(props: {
  icon: IconName;
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  selected?: boolean;
  /** A shortcut shown in the tooltip, as `keymap.label` writes it. */
  shortcut?: string;
  /** Where the tooltip opens: `top` for controls along the window's bottom edge. */
  tooltipPlacement?: "top" | "bottom";
  /** Shows the label as a tooltip (default true); off where the symbol says it all, or while its menu is open. */
  tooltip?: boolean;
  /** The icons this button takes in turn (Send and Stop): a change of `icon` swaps them in place. */
  swap?: readonly IconName[];
  /** Grows it in from 0.6, for one that has just come. */
  appear?: boolean;
  /** A dot at its corner: something new behind it. */
  badge?: boolean;
  /** A spinner in place of its icon, still pressable (to cancel what it started). */
  loading?: boolean;
  /** A circle rather than a rounded square (the composer's Send). */
  round?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const variant = () => props.variant ?? "ghost";
  const size = () => props.size ?? "md";
  const grow = createMotion();
  if (props.appear && !reduceMotion()) {
    void grow.play({
      duration: duration.base,
      keyframes: [
        { opacity: 0, scale: 0.6, easing: "easeOut" },
        { opacity: 1, scale: 1 },
      ],
    });
  }
  return (
    <BaseButton
      style={grow.style}
      onPress={props.onPress}
      disabled={props.disabled}
      selected={props.selected}
      busy={props.loading}
      accessibilityLabel={props.label}
      tooltip={
        props.tooltip === false ? undefined : (
          <TooltipLabel placement={props.tooltipPlacement} text={props.shortcut ? `${props.label}  ${props.shortcut}` : props.label} />
        )
      }
      class={`items-center justify-center ${square[size()]} ${variant() === "floating" || props.round ? "rounded-full" : squareRadius[size()]} ${surface[variant()]} ${focusRing} ${iconControlMotion} disabled:opacity-40 selected:bg-foreground/10 ${props.class ?? ""}`}
    >
      {/* If, not a ternary: a spinner or a swap made again at each change of a prop would restart its motion. */}
      {props.children ?? (
        <If
          when={props.loading}
          else={
            <If when={props.swap} else={<Icon name={props.icon} size={size() === "sm" ? "sm" : "md"} tone={iconTone[variant()]} />}>
              {(among) => <IconSwap name={props.icon} among={among()} size={size() === "sm" ? "sm" : "md"} tone={iconTone[variant()]} />}
            </If>
          }
        >
          <Spinner size={size() === "sm" ? "sm" : "md"} tone={iconTone[variant()]} />
        </If>
      )}
      <If when={props.badge !== undefined}>
        <View
          class={`absolute right-0 top-0 size-2.5 rounded-full border-2 border-popover bg-primary transition-opacity duration-180 motion-reduce:transition-none ${props.badge ? "opacity-100" : "opacity-0"}`}
          style={{ pointerEvents: "none" }}
        />
      </If>
    </BaseButton>
  );
}

/** The app's one tooltip surface. */
export function TooltipLabel(props: { text: string; placement?: "top" | "bottom" }) {
  return (
    <Tooltip
      placement={props.placement ?? "bottom"}
      class="rounded-sm border border-border bg-popover px-2 py-1 shadow-sm transition-opacity duration-120"
      startingClass="opacity-0"
      endingClass="opacity-0"
    >
      <Text class="text-xs text-popover-foreground">{props.text}</Text>
    </Tooltip>
  );
}

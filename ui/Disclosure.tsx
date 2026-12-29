import { type JSX, View } from "nsh";
import { Button, Collapsible } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { rowMotion } from "./motion";
import { ShimmerText } from "./Shimmer";
import { Chevron } from "./Chevron";
import { focusRing } from "./classes";

/** A labelled section that opens and closes in place (reasoning, tool output). The owner keeps `open`. */
export function Disclosure(props: {
  label: string;
  icon: IconName;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The work it describes is still running: a band sweeps across the label. */
  live?: boolean;
  children: JSX.Element;
}) {
  // The closed region stays in the layout, zero high: a gap would leave space under the line, so the content's padding sets it apart.
  return (
    <Collapsible open={props.open} reveal content={<View class="pt-2">{props.children}</View>}>
      <DisclosureToggle label={props.label} icon={props.icon} open={props.open} onToggle={() => props.onOpenChange(!props.open)} live={props.live} />
    </Collapsible>
  );
}

/**
 * The line that opens and closes a section, for a section whose content is not its child (a list's rows that come
 * in below it). The owner keeps `open`.
 */
export function DisclosureToggle(props: { label: string; icon: IconName; open: boolean; onToggle: () => void; live?: boolean; testID?: string }) {
  return (
    <Button
      onPress={props.onToggle}
      expanded={props.open}
      accessibilityLabel={props.label}
      testID={props.testID}
      class={`flex-row items-center gap-1.5 self-start rounded-sm px-1 py-0.5 hover:bg-foreground/5 ${focusRing} ${rowMotion}`}
    >
      <Icon name={props.icon} size="sm" tone="muted" />
      <ShimmerText text={props.label} live={!!props.live} class="font-mono text-xs font-medium" />
      <Chevron open={!!props.open} />
    </Button>
  );
}

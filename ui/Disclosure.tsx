import type { JSX } from "nsh";
import { Text } from "nsh";
import { Button, Collapsible } from "nsh/base";
import { Icon, type IconName } from "./Icon";
import { rowMotion } from "./motion";

/** A labelled section that opens and closes in place (reasoning, tool output). The owner keeps `open`. */
export function Disclosure(props: {
  label: string;
  icon: IconName;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The work it describes is still running: the label pulses. */
  live?: boolean;
  children: JSX.Element;
}) {
  return (
    <Collapsible open={props.open} reveal class="gap-2" content={props.children}>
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
      class={`flex-row items-center gap-1.5 self-start rounded-sm px-1 py-0.5 hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
      <Icon name={props.icon} size="sm" tone="muted" />
      <Text class={`font-mono text-xs font-medium text-muted-foreground ${props.live ? "animate-pulse motion-reduce:animate-none" : ""}`}>
        {props.label}
      </Text>
      <Icon
        name="chevron-right"
        size="xs"
        tone="muted"
        class={`transition-transform duration-180 motion-reduce:transition-none ${props.open ? "rotate-90" : ""}`}
      />
    </Button>
  );
}

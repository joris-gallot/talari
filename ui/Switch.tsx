import { Text, View } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";
import { Icon, type IconName } from "./Icon";

/** An on-off setting on one line: its label on the left, the switch on the right. */
export function Switch(props: {
  label: string;
  /** A muted line under the label: what the setting does. */
  detail?: string;
  /** What it is, before the label. */
  icon?: IconName;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** A small muted label, for a switch set beside a section's title. */
  compact?: boolean;
  testID?: string;
}) {
  return (
    <BaseSwitch
      checked={props.checked}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.checked)}
      testID={props.testID}
      class={`group flex-row-reverse items-center justify-between disabled:opacity-40 ${props.compact ? "gap-2" : "gap-3"}`}
      trackClass="h-5 w-9 justify-center rounded-full bg-foreground/15 px-0.5 transition-colors duration-180 ease-out checked:bg-primary group-focus-visible:ring-2 group-focus-visible:ring-ring/60 motion-reduce:transition-none"
      thumbClass="size-4 rounded-full bg-muted-foreground shadow-sm checked:bg-background transition-transform duration-180 ease-out checked:translate-x-4 motion-reduce:transition-none"
    >
      <View class={props.compact ? "" : "min-w-0 flex-1 flex-row items-center gap-2.5"}>
        <If when={props.icon}>{(icon) => <Icon name={icon()} tone="muted" />}</If>
        <View class={props.compact ? "" : "min-w-0 flex-1 gap-0.5"}>
          <Text class={props.compact ? "text-xs text-muted-foreground" : "text-sm text-popover-foreground"}>{props.label}</Text>
          <If when={props.detail}>
            <Text class="text-xs text-muted-foreground">{props.detail}</Text>
          </If>
        </View>
      </View>
    </BaseSwitch>
  );
}

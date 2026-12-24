import { Text } from "nsh";
import { Switch as BaseSwitch } from "nsh/base";

/** An on-off setting on one line: its label on the left, the switch on the right. */
export function Switch(props: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; testID?: string }) {
  return (
    <BaseSwitch
      checked={props.checked}
      disabled={props.disabled}
      onChange={(event) => props.onChange(event.checked)}
      testID={props.testID}
      class="group flex-row-reverse items-center justify-between gap-3 disabled:opacity-40"
      trackClass="h-5 w-9 justify-center rounded-full bg-foreground/15 px-0.5 transition-colors duration-180 ease-out checked:bg-primary group-focus-visible:ring-2 group-focus-visible:ring-ring/60 motion-reduce:transition-none"
      thumbClass="size-4 rounded-full bg-muted-foreground shadow-sm checked:bg-background transition-transform duration-180 ease-out checked:translate-x-4 motion-reduce:transition-none"
    >
      <Text class="text-sm text-popover-foreground">{props.label}</Text>
    </BaseSwitch>
  );
}

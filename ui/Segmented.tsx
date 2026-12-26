import { Text } from "nsh";
import { Toggle, ToggleGroup } from "nsh/base";
import { rowMotion } from "./motion";
import { focusRing } from "./classes";

/** One choice among a few, side by side: the picked segment takes `primary`. */
export function Segmented<T extends string>(props: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  return (
    <ToggleGroup axis="horizontal" accessibilityLabel={props.label} testID={props.testID} class="flex-row gap-0.5 rounded-md bg-foreground/5 p-0.5">
      <Each of={props.options}>
        {(option) => (
          <Toggle
            pressed={props.value === option().value}
            onChange={() => props.onChange(option().value)}
            class={`group h-6 items-center justify-center rounded-sm px-3 hover:bg-foreground/5 aria-pressed:bg-primary ${focusRing} ${rowMotion}`}
          >
            <Text class="text-sm text-muted-foreground group-aria-pressed:text-primary-foreground">{option().label}</Text>
          </Toggle>
        )}
      </Each>
    </ToggleGroup>
  );
}

import { Text, View } from "nsh";
import { Radio, RadioGroup } from "nsh/base";
import { TooltipLabel } from "./Button";

/** One step of a `LevelBars`: `rank` (0 to 1) sets its bar's height, else its place in the row; a `costly` one sits after a gap. */
export interface Level {
  id: string;
  label: string;
  rank?: number;
  costly?: boolean;
}

const lowest = 6;
const highest = 28;

/**
 * One level out of a rising few (the reasoning effort), as a row of bars that grow left to right, filled up to the
 * current one; `label` names it on the line above. Each bar is a radio: arrows move along them, screen readers say
 * each level's name.
 */
export function LevelBars(props: {
  name: string;
  levels: readonly Level[];
  /** The level the bars fill up to; `null` fills none. */
  value: string | null;
  label: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  testID?: string;
}) {
  const at = () => props.levels.findIndex((level) => level.id === props.value);
  const height = (index: number) => {
    const rank = props.levels[index]?.rank ?? index / Math.max(props.levels.length - 1, 1);
    return lowest + (highest - lowest) * rank;
  };
  return (
    <View class={`gap-2 transition-opacity duration-180 motion-reduce:transition-none ${props.disabled ? "opacity-40" : ""}`}>
      <View class="flex-row items-center justify-between">
        <Text class="text-sm text-popover-foreground">{props.name}</Text>
        <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      </View>
      <RadioGroup axis="horizontal" accessibilityLabel={props.name} testID={props.testID} class="h-7 flex-row items-end gap-1.5">
        <Each of={props.levels as Level[]}>
          {(level, index) => (
            <Radio
              checked={level().id === props.value}
              disabled={props.disabled}
              onChange={() => props.onChange(level().id)}
              accessibilityLabel={level().label}
              tooltip={<TooltipLabel text={level().label} placement="top" />}
              class={`group h-full w-7 justify-end rounded-sm ${level().costly && !props.levels[index() - 1]?.costly ? "ml-2" : ""}`}
            >
              <View
                style={{ height: height(index()) }}
                class={`w-full rounded-[3px] transition-colors duration-180 ease-out group-focus-visible:ring-2 group-focus-visible:ring-ring/60 motion-reduce:transition-none ${
                  index() <= at() ? "bg-primary" : "bg-foreground/10 group-hover:bg-foreground/20"
                }`}
              />
            </Radio>
          )}
        </Each>
      </RadioGroup>
    </View>
  );
}

import { Text, View } from "nsh";
import { Slider as BaseSlider } from "nsh/base";

/** A value along a track, with its value after it; `onChange` follows the drag, `done` once it ends. */
export function Slider(props: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** The value as it reads after the track. */
  format: (value: number) => string;
  onChange: (value: number, done: boolean) => void;
  testID?: string;
}) {
  const number = (value: number | [number, number]) => (Array.isArray(value) ? value[0] : value);
  return (
    <View class="w-48 flex-row items-center gap-3">
      <BaseSlider
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        accessibilityLabel={props.label}
        onChange={(event) => props.onChange(number(event.value), false)}
        onChangeEnd={(event) => props.onChange(number(event.value), true)}
        testID={props.testID}
        class="flex-1"
        trackClass="h-5 justify-center"
        indicatorClass="h-1 rounded-full bg-foreground/15"
        rangeClass="rounded-full bg-primary"
        thumbClass="size-4 rounded-full border border-foreground/10 bg-background shadow-sm hover:bg-card focus-visible:ring-2 focus-visible:ring-ring/60"
      />
      <Text class="w-9 text-right text-sm tabular-nums text-muted-foreground">{props.format(props.value)}</Text>
    </View>
  );
}

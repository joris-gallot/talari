import { signal, Text, View } from "nsh";
import { Slider } from "nsh/base";

/** One step of a `LevelSlider`. */
export interface Level {
  id: string;
  label: string;
}

/**
 * One level out of a few in a rising order (the reasoning effort), as a stepped bar under a line naming it. The level is
 * reported once the bar is let go, not at each step of a drag.
 */
export function LevelSlider(props: {
  name: string;
  levels: readonly Level[];
  /** The current level; `null` reads `fallbackLabel`, the thumb on `fallback` (else the first step). */
  value: string | null;
  fallback?: string;
  fallbackLabel: string;
  onChange: (id: string) => void;
  testID?: string;
}) {
  const draft = signal<number | null>(null);
  const settled = () => {
    const at = props.levels.findIndex((level) => level.id === (props.value ?? props.fallback));
    return at < 0 ? 0 : at;
  };
  const index = () => draft() ?? settled();
  const label = () => (draft() === null && !props.value ? props.fallbackLabel : props.levels[index()]?.label ?? "");
  const last = () => Math.max(props.levels.length - 1, 1);
  return (
    <View class="gap-1.5">
      <View class="flex-row items-center justify-between">
        <Text class="text-xs text-muted-foreground">{props.name}</Text>
        <Text class="text-xs font-medium text-popover-foreground">{label()}</Text>
      </View>
      <Slider
        min={0}
        max={last()}
        step={1}
        value={index()}
        onChange={(event) => draft.set(event.value as number)}
        onChangeEnd={(event) => {
          draft.set(null);
          const level = props.levels[event.value as number];
          if (level && level.id !== props.value) props.onChange(level.id);
        }}
        accessibilityLabel={`${props.name}: ${label()}`}
        testID={props.testID}
        class="w-full"
        trackClass="h-5 justify-center"
        indicatorClass="h-1.5 rounded-full bg-foreground/10"
        rangeClass="rounded-full bg-primary"
        thumbClass="size-3.5 rounded-full border-2 border-primary bg-popover shadow-sm transition-transform duration-120 active:scale-110 focus-visible:ring-2 focus-visible:ring-ring/60 motion-reduce:transition-none"
      />
      <View accessibilityElementsHidden class="-mt-1 flex-row justify-between">
        <Each of={props.levels as Level[]}>{() => <View class="h-1.5 w-px bg-foreground/25" />}</Each>
      </View>
    </View>
  );
}

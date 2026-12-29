import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { Slider } from "nsh/base";
import { Icon } from "./Icon";
import { focusRing } from "./classes";

/** One step of a `LevelTrack`; a `costly` one shows a flame. */
export interface Level {
  id: string;
  label: string;
  costly?: boolean;
}

/**
 * One level out of a rising few (the reasoning effort), as the system's slider of steps: a thin rail filled up to a
 * round thumb, a dot under it for each level, picked by a press or a drag, level by level. Its name and the level's sit
 * above; `aside` goes on the right of them.
 */
export function LevelTrack(props: {
  name: string;
  levels: readonly Level[];
  /** The level the thumb sits on; `null` puts it on the first. */
  value: string | null;
  /** The level's name as shown ("Medium (default)", "Off"). */
  label: string;
  onChange: (id: string) => void;
  /** Grays the fill and fades the slider (thinking off); a pick still goes through. */
  resting?: boolean;
  aside?: JSX.Element;
  ends?: readonly [string, string];
  testID?: string;
}) {
  const index = () => Math.max(props.levels.findIndex((level) => level.id === props.value), 0);
  const current = () => props.levels[index()];
  return (
    <View class="gap-1.5">
      <View class="flex-row items-end justify-between gap-3">
        <View class="gap-0.5">
          <Text class="text-xs text-muted-foreground">{props.name}</Text>
          <View class="flex-row items-center gap-1">
            <Text class="text-sm font-medium text-popover-foreground">{props.label}</Text>
            <If when={current()?.costly && !props.resting}>
              <Icon name="flame" size="xs" tone="muted" />
            </If>
          </View>
        </View>
        {props.aside}
      </View>
      <View class={`transition-opacity duration-180 motion-reduce:transition-none ${props.resting ? "opacity-60" : ""}`}>
        <Slider
          value={index()}
          min={0}
          max={Math.max(props.levels.length - 1, 0)}
          step={1}
          // The thumb only tells its index: the level's name goes in its label.
          accessibilityLabel={`${props.name}: ${props.label}`}
          testID={props.testID}
          onChange={(event) => {
            const level = props.levels[event.value as number];
            if (level && level.id !== props.value) props.onChange(level.id);
          }}
          trackClass="h-6 cursor-pointer justify-center px-2"
          indicatorClass="h-1 rounded-full bg-foreground/15"
          rangeClass={`rounded-full ${props.resting ? "bg-muted-foreground" : "bg-primary"}`}
          thumbClass={`size-4 cursor-grab rounded-full border-2 bg-background shadow-sm hover:bg-card data-dragging:cursor-grabbing ${props.resting ? "border-muted-foreground" : "border-primary"} ${focusRing}`}
        />
        {/* Under the rail, a dot for each level, centered under the thumb's places (the rail's inset less a dot's half). */}
        <View class="flex-row justify-between px-1.5" style={{ pointerEvents: "none" }}>
          <Each of={props.levels}>{() => <View class="size-1 rounded-full bg-foreground/25" />}</Each>
        </View>
      </View>
      <If when={props.ends}>
        {(ends) => (
          <View class="flex-row justify-between">
            <Text class="text-[11px] text-muted-foreground">{ends()[0]}</Text>
            <Text class="text-[11px] text-muted-foreground">{ends()[1]}</Text>
          </View>
        )}
      </If>
    </View>
  );
}

import { createMotion, effect, reduceMotion, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "./Icon";
import { duration, rowMotion } from "./motion";

/**
 * How a row's selection fill came in when the row became the current one: from above (`-1`) or below (`1`), or
 * fading in when `null`. Played once, by whichever cell shows the row then.
 */
export interface SelectionEntry {
  from: -1 | 1 | null;
  played: boolean;
}

/** A row of a navigation list: a title, a muted second line, a short muted note at the end, and the current item's fill. */
export function ListItem(props: {
  title: string;
  subtitle?: string;
  trailing?: string;
  selected?: boolean;
  selectionEntry?: SelectionEntry | null;
  onPress: () => void;
  testID?: string;
}) {
  const slide = createMotion();
  let height = 32;
  effect(() => {
    const entry = props.selectionEntry;
    if (!entry || entry.played || !props.selected) return;
    entry.played = true;
    if (entry.from === null || reduceMotion()) return;
    void slide.play({
      duration: duration.base,
      keyframes: [
        { translateY: entry.from * height, easing: "easeOut" },
        { translateY: 0 },
      ],
    });
  });
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.title}
      testID={props.testID}
      class={`min-h-8 flex-row items-center gap-2 rounded-md px-2.5 py-1.5 hover:bg-foreground/5 active:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
      {/* The fill sweeps in clipped to the row, so it never covers the rows it comes past. */}
      <View
        accessibilityElementsHidden
        onLayout={(event) => (height = event.bounds.size.height)}
        style={{ pointerEvents: "none" }}
        class={`absolute inset-0 overflow-hidden rounded-md transition-opacity duration-120 ease-out motion-reduce:transition-none ${props.selected ? "opacity-100" : "opacity-0"}`}
      >
        <View style={{ transform: slide.transform }} class="absolute inset-0 rounded-md bg-sidebar-accent" />
      </View>
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class={`text-sm text-sidebar-foreground ${props.selected ? "font-medium" : "font-normal"}`} style={{ numberOfLines: 1 }}>
          {props.title}
        </Text>
        <If when={props.subtitle}>
          <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.subtitle}
          </Text>
        </If>
      </View>
      <If when={props.trailing}>
        <Text class="text-xs tabular-nums text-muted-foreground" accessibilityElementsHidden>
          {props.trailing}
        </Text>
      </If>
    </Button>
  );
}

/** A section of a navigation list that opens and closes in place, with how many rows it holds. The owner keeps `open`. */
export function ListSection(props: { label: string; count: number; open: boolean; onToggle: () => void; testID?: string }) {
  return (
    <Button
      onPress={props.onToggle}
      expanded={props.open}
      accessibilityLabel={`${props.label}, ${props.count}`}
      testID={props.testID}
      class={`mt-3 h-7 flex-row items-center gap-1 rounded-md px-2.5 hover:bg-foreground/5 active:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
      <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      <Icon
        name="chevron-right"
        size="xs"
        tone="muted"
        class={`transition-transform duration-180 ease-out motion-reduce:transition-none ${props.open ? "rotate-90" : ""}`}
      />
      <View class="flex-1" />
      <Text class="text-xs tabular-nums text-muted-foreground" accessibilityElementsHidden>
        {String(props.count)}
      </Text>
    </Button>
  );
}

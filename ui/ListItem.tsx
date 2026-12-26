import { createMotion, effect, type JSX, reduceMotion, Text, View } from "nsh";
import { Button } from "nsh/base";
import { IconButton } from "./Button";
import { Icon, type IconName, type IconTone } from "./Icon";
import { Spinner } from "./Spinner";
import { duration, rowMotion } from "./motion";

/**
 * How a row's selection fill came in when the row became the current one: from above (`-1`) or below (`1`), or
 * fading in when `null`. Played once, by whichever cell shows the row then.
 */
export interface SelectionEntry {
  from: -1 | 1 | null;
  played: boolean;
}

/** What a row's item is doing, shown at its end in place of the note. */
export type RowStatus = "busy" | "waiting" | "done" | "failed";

const statusIcon: Record<Exclude<RowStatus, "busy">, { name: IconName; tone: IconTone }> = {
  waiting: { name: "hand", tone: "warning" },
  done: { name: "circle-check", tone: "success" },
  failed: { name: "circle-x", tone: "destructive" },
};

const shown = (on: boolean) => (on ? "scale-100 opacity-100" : "scale-[0.6] opacity-0");

/**
 * A row of a navigation list: a title, a muted second line, a short muted note at the end (or the item's status), and
 * the current item's fill. An `action` takes the end's place while the row is hovered.
 */
export function ListItem(props: {
  title: string;
  /** Before the title, on its line: a small mark of what the item belongs to. */
  leading?: JSX.Element;
  subtitle?: string;
  trailing?: string;
  status?: RowStatus | null;
  /** What the status says, for screen readers. */
  statusLabel?: string;
  action?: { icon: IconName; label: string; onPress: () => void };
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
    <View class="group">
      <Button
        onPress={props.onPress}
        selected={props.selected}
        accessibilityLabel={props.statusLabel ? `${props.title}, ${props.statusLabel}` : props.title}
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
        {props.leading}
        <View class="min-w-0 flex-1 gap-0.5">
          <Text
            class={`text-sm ${props.selected ? "text-sidebar-foreground" : "text-sidebar-foreground/85 group-hover:text-sidebar-foreground"}`}
            style={{ numberOfLines: 1 }}
          >
            {props.title}
          </Text>
          <If when={props.subtitle}>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {props.subtitle}
            </Text>
          </If>
        </View>
        <View
          accessibilityElementsHidden
          class={`min-w-6 items-end justify-center transition-opacity duration-120 ease-out motion-reduce:transition-none ${props.action ? "group-hover:opacity-0" : ""}`}
        >
          <If when={props.trailing}>
            <Text class={`text-xs tabular-nums text-muted-foreground transition duration-240 ease-out motion-reduce:transition-none ${shown(!props.status)}`}>
              {props.trailing}
            </Text>
          </If>
          <View class={`absolute inset-y-0 right-0 justify-center transition duration-240 ease-out motion-reduce:transition-none ${shown(props.status === "busy")}`}>
            <If when={props.status === "busy"}>
              <Spinner size="sm" />
            </If>
          </View>
          <Each of={["waiting", "done", "failed"] as const}>
            {(status) => (
              <View class={`absolute inset-y-0 right-0 justify-center transition duration-240 ease-out motion-reduce:transition-none ${shown(props.status === status())}`}>
                <Icon name={statusIcon[status()].name} tone={statusIcon[status()].tone} size="sm" />
              </View>
            )}
          </Each>
        </View>
      </Button>
      <If when={props.action}>
        {(action) => (
          <View
            style={{ pointerEvents: "box-none" }}
            class="absolute inset-y-0 right-1 justify-center opacity-0 transition-opacity duration-120 ease-out group-hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none"
          >
            <IconButton icon={action().icon} label={action().label} size="sm" onPress={action().onPress} />
          </View>
        )}
      </If>
    </View>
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

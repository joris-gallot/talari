import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";

/** A row of a navigation list: a title, a muted second line, a short muted note at the end, and the current item's fill. */
export function ListItem(props: {
  title: string;
  subtitle?: string;
  trailing?: string;
  selected?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.title}
      testID={props.testID}
      class={`min-h-8 flex-row items-center gap-2 rounded-md px-2.5 py-1.5 hover:bg-foreground/5 active:bg-foreground/10 selected:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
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

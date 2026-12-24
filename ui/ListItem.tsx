import { Text } from "nsh";
import { Button } from "nsh/base";
import { rowMotion } from "./motion";

/** A row of a navigation list: a title, a muted second line, and the current item's fill. */
export function ListItem(props: { title: string; subtitle?: string; selected?: boolean; onPress: () => void; testID?: string }) {
  return (
    <Button
      onPress={props.onPress}
      selected={props.selected}
      accessibilityLabel={props.title}
      testID={props.testID}
      class={`min-h-8 justify-center gap-0.5 rounded-md px-2.5 py-1.5 hover:bg-foreground/5 active:bg-foreground/10 selected:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
    >
      <Text class={`text-sm text-sidebar-foreground ${props.selected ? "font-medium" : "font-normal"}`} style={{ numberOfLines: 1 }}>
        {props.title}
      </Text>
      <If when={props.subtitle}>
        <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.subtitle}
        </Text>
      </If>
    </Button>
  );
}

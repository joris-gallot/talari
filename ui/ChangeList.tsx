import { type JSX, List, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { focusRing, wash } from "./classes";
import { ContextMenu } from "./Menu";
import { controlMotion } from "./motion";

/** How a change reads in its row: a letter in a tone. */
export type ChangeTone = "success" | "warning" | "destructive" | "muted";

/** A changed file of the list. */
export interface ChangeListItem {
  id: string;
  name: string;
  /** The folder it is in, muted after its name; empty at the top. */
  folder: string;
  letter: string;
  tone: ChangeTone;
  /** What the letter means, read with the row. */
  kind: string;
  added: number;
  removed: number;
}

const tones: Record<ChangeTone, string> = {
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

/**
 * Changed files, one row of 28 each: the change's letter in its tone, the file's name and its folder muted, then the
 * lines added (`success`) and removed (`destructive`). A press opens one; `menu` gives a row's context menu. Only the
 * rows in view are made.
 */
export function ChangeList(props: {
  items: ChangeListItem[];
  label: string;
  onOpen: (id: string) => void;
  /** A row's context menu; a cell is reused, so its id is read as the menu acts. */
  menu?: (id: () => string) => JSX.Element;
}) {
  return (
    <List each={props.items} keyExtractor={(item) => item.id} estimatedItemSize={28} accessibilityLabel={props.label} class="flex-1" contentClass="px-1.5 pb-2">
      {(item) => {
        const row = (
          <BaseButton
            onPress={() => props.onOpen(item().id)}
            accessibilityLabel={`${item().name}, ${item().kind}${item().added ? `, ${item().added} added` : ""}${item().removed ? `, ${item().removed} removed` : ""}`}
            class={`h-7 flex-row items-center gap-2 rounded-md pl-2 pr-2 ${wash} ${focusRing} ${controlMotion}`}
          >
            <Text class={`w-3 text-center text-xs font-medium ${tones[item().tone]}`}>{item().letter}</Text>
            <View class="min-w-0 shrink flex-row items-baseline gap-1.5">
              <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-middle" }} class="shrink-0 text-sm text-foreground">
                {item().name}
              </Text>
              <Text style={{ numberOfLines: 1, textOverflow: "ellipsis-start" }} class="shrink text-xs text-muted-foreground">
                {item().folder}
              </Text>
            </View>
            <View class="flex-1" />
            <Text class="text-xs tabular-nums text-success">{item().added ? `+${item().added}` : ""}</Text>
            <Text class="text-xs tabular-nums text-destructive">{item().removed ? `−${item().removed}` : ""}</Text>
          </BaseButton>
        );
        return props.menu ? <ContextMenu trigger={row}>{props.menu(() => item().id)}</ContextMenu> : row;
      }}
    </List>
  );
}

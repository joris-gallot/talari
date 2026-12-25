import type { JSX } from "nsh";
import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName, IconSwap, type IconTone } from "./Icon";
import { rowMotion } from "./motion";
import { glassSurface } from "./surface";

export type TaskState = "pending" | "in_progress" | "completed" | "cancelled";

const stateIcon: Record<TaskState, IconName> = { pending: "circle", in_progress: "circle-dot", completed: "circle-check", cancelled: "circle-x" };
const stateTone: Record<TaskState, IconTone> = { pending: "muted", in_progress: "foreground", completed: "success", cancelled: "muted" };
const stateText: Record<TaskState, string> = {
  pending: "text-muted-foreground",
  in_progress: "text-foreground",
  completed: "text-muted-foreground",
  cancelled: "text-muted-foreground line-through",
};
const stateIcons = Object.values(stateIcon);
// A subtask steps in by its icon's width and the gap after it.
const indent = ["pl-2", "pl-7.5", "pl-13", "pl-18.5"];

/** A plan above the composer: a header that folds it to one line naming `current`, then its rows. The owner keeps `open`. */
export function TaskCard(props: {
  done: number;
  total: number;
  current: string | null;
  open: boolean;
  onToggle: () => void;
  children: JSX.Element;
}) {
  return (
    <View class={`rounded-lg border border-input p-1 ${glassSurface}`}>
      <Button
        onPress={props.onToggle}
        expanded={props.open}
        accessibilityLabel={`Tasks, ${props.done} of ${props.total} done`}
        class={`flex-row items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/60 ${rowMotion}`}
      >
        <Icon name="list-checks" size="sm" tone="muted" />
        <Text class="text-sm font-medium text-foreground">Tasks</Text>
        <Text class="text-xs tabular-nums text-muted-foreground">
          {props.done} of {props.total}
        </Text>
        <View class="min-w-0 flex-1">
          <If when={!props.open && props.current}>
            <Text class="line-clamp-1 text-sm text-muted-foreground">{props.current}</Text>
          </If>
        </View>
        <Icon
          name="chevron-right"
          size="xs"
          tone="muted"
          class={`transition-transform duration-180 motion-reduce:transition-none ${props.open ? "rotate-90" : ""}`}
        />
      </Button>
      <If when={props.open}>
        <Scroll class="max-h-44 shrink-0">
          <View class="pb-1">{props.children}</View>
        </Scroll>
      </If>
    </View>
  );
}

/** One task of a plan, its icon saying where it stands; `depth` steps a subtask in under its parent. */
export function TaskRow(props: { content: string; state: TaskState; depth: number }) {
  return (
    <View class={`flex-row items-start gap-2 py-1 pr-2 ${indent[Math.min(props.depth, indent.length - 1)]}`}>
      <View class="h-5 justify-center">
        <IconSwap name={stateIcon[props.state]} among={stateIcons} size="sm" tone={stateTone[props.state]} />
      </View>
      <Text class={`flex-1 text-sm leading-5 transition-colors duration-180 motion-reduce:transition-none ${stateText[props.state]}`}>{props.content}</Text>
    </View>
  );
}

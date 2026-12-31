import { List, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { IconButton } from "./Button";
import { Chevron } from "./Chevron";
import { focusRing, wash } from "./classes";
import { controlMotion } from "./motion";

/** How a process stands, by its dot. */
export type ProcessTone = "running" | "done" | "failed";

const dots: Record<ProcessTone, string> = {
  running: "bg-success",
  done: "bg-muted-foreground/50",
  failed: "bg-destructive",
};

/**
 * A background process: a row of 32, its chevron, a dot for how it stands, its command in the theme's mono, and how
 * long it has run or how it ended, muted; Stop at its end while it runs. A press shows its output under it, in a well
 * 192 high that starts at its end and stays there as lines come.
 */
export function ProcessRow(props: {
  command: string;
  tone: ProcessTone;
  status: string;
  open: boolean;
  onToggle: () => void;
  /** Stop shows while it runs. */
  running: boolean;
  onStop: () => void;
  stopping: boolean;
  output: string;
  /** Why the last stop did not go. */
  failure: string | null;
}) {
  // The newest line first: the list is inverted, so it rests at the output's end.
  const lines = () => (props.output.replace(/\n$/, "") || "No output yet.").split("\n").reverse();
  return (
    <View class="gap-1">
      <View class="flex-row items-center gap-1 pr-1">
        <BaseButton
          onPress={props.onToggle}
          expanded={props.open}
          accessibilityLabel={`${props.command}, ${props.status}`}
          class={`h-8 min-w-0 flex-1 flex-row items-center gap-2 rounded-md px-2 ${wash} ${focusRing} ${controlMotion}`}
        >
          <Chevron open={props.open} />
          <View class={`size-2 rounded-full ${dots[props.tone]}`} />
          <Text style={{ numberOfLines: 1 }} class="min-w-0 shrink font-mono text-xs text-foreground">
            {props.command}
          </Text>
          <View class="flex-1" />
          <Text style={{ numberOfLines: 1 }} class="shrink-0 text-xs tabular-nums text-muted-foreground">
            {props.status}
          </Text>
        </BaseButton>
        <If when={props.running}>
          <IconButton icon="square" label="Stop" size="sm" loading={props.stopping} onPress={props.onStop} />
        </If>
      </View>
      <If when={props.failure}>{(text) => <Text class="px-2 text-xs text-destructive">{text()}</Text>}</If>
      <If when={props.open}>
        <View class="mx-2 mb-2 h-48 rounded-md bg-foreground/4">
          <List
            each={lines()}
            keyExtractor={(_, index) => String(index)}
            inverted
            estimatedItemSize={16}
            accessibilityLabel={`Output of ${props.command}`}
            class="flex-1"
            contentClass="px-2.5 py-2"
          >
            {(line) => (
              <Text style={{ userSelect: "text" }} class="font-mono text-xs text-foreground/80">
                {line() || " "}
              </Text>
            )}
          </List>
        </View>
      </If>
    </View>
  );
}

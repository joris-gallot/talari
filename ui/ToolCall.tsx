import { type JSX, Text, View } from "nsh";
import { Button, Collapsible } from "nsh/base";
import { Chevron } from "./Chevron";
import { focusRing } from "./classes";
import { Icon } from "./Icon";
import { rowMotion } from "./motion";
import { ShimmerText } from "./Shimmer";
import { Spinner } from "./Spinner";

/** A line of a tool's diff (gateway/tool-output.ts's `DiffLine`). */
export interface ToolDiffLine {
  kind: "file" | "hunk" | "add" | "remove" | "context" | "note";
  text: string;
}

const diffLine: Record<ToolDiffLine["kind"], string> = {
  file: "pt-1.5 font-medium text-foreground",
  hunk: "text-muted-foreground",
  add: "bg-success/10 text-foreground",
  remove: "bg-destructive/10 text-foreground",
  context: "text-muted-foreground",
  note: "pt-1 text-muted-foreground italic",
};
const diffSign: Record<ToolDiffLine["kind"], string> = { file: "", hunk: "", add: "+", remove: "-", context: " ", note: "" };

/**
 * A tool call in a conversation: its state, name, what it acted on and how long it took; one with more to show opens
 * in place on a press, onto why it failed, the diff of the files it changed, its input and its output.
 */
export function ToolCall(props: {
  name: string;
  detail: string;
  state: "running" | "done" | "failed";
  durationS: number | null;
  failure?: string | null;
  diff?: readonly ToolDiffLine[];
  input?: string;
  output?: { text: string; hidden: number };
  open: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const more = () => !!(props.failure || props.diff?.length || props.input || props.output?.text);
  // A function: each branch below makes its own.
  const header = () => (
    <View class="min-h-9 flex-row items-center gap-2 px-3 py-1.5">
      <If when={props.state !== "running"} else={<Spinner size="sm" />}>
        <If when={props.state === "failed"} else={<Icon name="check" size="sm" tone="success" />}>
          <Icon name="circle-x" size="sm" tone="destructive" />
        </If>
      </If>
      <ShimmerText text={props.name} live={props.state === "running"} settled="foreground" class="font-mono text-xs font-medium" />
      <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
        {props.detail}
      </Text>
      <If when={props.durationS !== null}>
        <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${props.durationS!.toFixed(1)}s`}</Text>
      </If>
      <If when={more()}>
        <Chevron open={props.open} />
      </If>
    </View>
  );
  return (
    <Collapsible
      open={props.open && more()}
      reveal
      class="rounded-md border border-border bg-foreground/5"
      content={
        <View class="gap-3 border-t border-border px-3 py-2.5">
          <If when={props.failure}>
            <View selectable>
              <Text class="text-xs text-destructive">{props.failure!}</Text>
            </View>
          </If>
          <If when={props.diff?.length}>
            <Section label="Changes">
              <View selectable class="overflow-hidden rounded-sm py-1">
                <Each of={props.diff ?? []}>
                  {(line) => (
                    <Text class={`px-2 font-mono text-xs leading-5 ${diffLine[line().kind]}`}>{`${diffSign[line().kind]}${line().text}`}</Text>
                  )}
                </Each>
              </View>
            </Section>
          </If>
          <If when={props.input}>
            <Section label="Input">
              <Code text={props.input!} />
            </Section>
          </If>
          <If when={props.output?.text}>
            <Section label="Output">
              <Code text={props.output!.text} />
              <If when={props.output!.hidden > 0}>
                <Text class="text-xs text-muted-foreground">{`${props.output!.hidden} more ${props.output!.hidden === 1 ? "line" : "lines"} not shown`}</Text>
              </If>
            </Section>
          </If>
        </View>
      }
    >
      <If when={more()} else={header()}>
        <Button
          onPress={props.onToggle}
          expanded={props.open}
          accessibilityLabel={`${props.name}${props.detail ? `, ${props.detail}` : ""}`}
          testID={props.testID}
          class={`rounded-md hover:bg-foreground/5 ${focusRing} ${rowMotion}`}
        >
          {header()}
        </Button>
      </If>
    </Collapsible>
  );
}

function Section(props: { label: string; children: JSX.Element }) {
  return (
    <View class="gap-1">
      <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      {props.children}
    </View>
  );
}

function Code(props: { text: string }) {
  return (
    <View selectable class="rounded-sm bg-foreground/5 px-2 py-1.5">
      <Text class="font-mono text-xs leading-5 text-foreground">{props.text}</Text>
    </View>
  );
}

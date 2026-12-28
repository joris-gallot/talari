import { type JSX, Text, View } from "nsh";
import { Button, Collapsible } from "nsh/base";
import { Chevron } from "./Chevron";
import { focusRing } from "./classes";
import { Icon, type IconName, type IconTone } from "./Icon";
import { rowMotion } from "./motion";
import { ShimmerText } from "./Shimmer";
import { Spinner } from "./Spinner";

/** A line of a tool's diff (gateway/tool-output.ts's `DiffLine`). */
export interface ToolDiffLine {
  kind: "file" | "hunk" | "add" | "remove" | "context" | "note";
  text: string;
}

/** A subagent a delegate_task call runs (gateway/subagents.ts's `Subagent`), with its lines already written. */
export interface ToolSubagent {
  goal: string;
  status: "queued" | "running" | "completed" | "failed" | "interrupted" | "waiting";
  /** What it does, its reply, or why it waits. */
  line: string;
  /** How long it took, or how many tools it used so far. */
  meta: string;
}

const subagentState: Record<ToolSubagent["status"], string> = {
  queued: "waiting to start",
  running: "working",
  completed: "done",
  failed: "failed",
  interrupted: "stopped",
  waiting: "working in the background",
};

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
 * A tool call in a conversation: its state, name, what it acted on and how long it took, and the subagents it runs,
 * one line each; one with more to show opens in place on a press, onto why it failed, the diff of the files it
 * changed, its input and its output, and its subagents' whole replies.
 */
export function ToolCall(props: {
  name: string;
  detail: string;
  state: "running" | "done" | "failed";
  durationS: number | null;
  /** How far it is while it runs, from 0 to 100, when it says. */
  percent?: number | null;
  failure?: string | null;
  diff?: readonly ToolDiffLine[];
  input?: string;
  output?: { text: string; hidden: number };
  subagents?: readonly ToolSubagent[];
  open: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const more = () => !!(props.failure || props.diff?.length || props.input || props.output?.text || props.subagents?.some((s) => s.line));
  const percent = () => (props.state === "running" && typeof props.percent === "number" ? props.percent : null);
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
      <If when={percent() !== null}>
        <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${Math.round(percent()!)}%`}</Text>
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
      <If when={percent() !== null}>
        <View accessibilityElementsHidden class="mx-3 mb-1.5 h-0.5 overflow-hidden rounded-full bg-foreground/10">
          <View
            style={{ width: `${percent() ?? 0}%` }}
            class="h-full rounded-full bg-primary transition-all duration-240 ease-out motion-reduce:transition-none"
          />
        </View>
      </If>
      <If when={props.subagents?.length}>
        <View class="border-t border-border py-1">
          <Each of={props.subagents ?? []} key="index">
            {(subagent) => <SubagentRow subagent={subagent} open={props.open} />}
          </Each>
        </View>
      </If>
    </Collapsible>
  );
}

/** A subagent: its state, its goal, how long it took, and under them what it does or replied (whole while `open`). */
function SubagentRow(props: { subagent: () => ToolSubagent; open: boolean }) {
  const s = () => props.subagent();
  return (
    <View class="flex-row gap-2 px-3 py-1" accessible accessibilityLabel={`${s().goal}, ${subagentState[s().status]}`}>
      <View class="h-5 justify-center">
        <SubagentIcon status={s().status} />
      </View>
      <View class="flex-1 gap-0.5">
        <View class="flex-row items-center gap-2">
          <Text class="flex-1 text-xs text-foreground" style={{ numberOfLines: 1 }}>
            {s().goal || "Subagent"}
          </Text>
          <If when={s().meta}>
            <Text class="font-mono text-xs text-muted-foreground tabular-nums">{s().meta}</Text>
          </If>
        </View>
        <If when={s().line}>
          <View selectable>
            <Text
              class={`text-xs leading-5 ${s().status === "failed" ? "text-destructive" : "text-muted-foreground"}`}
              style={{ numberOfLines: props.open ? 0 : s().status === "running" ? 1 : 2 }}
            >
              {s().line}
            </Text>
          </View>
        </If>
      </View>
    </View>
  );
}

const subagentIcon: Record<Exclude<ToolSubagent["status"], "running">, { name: IconName; tone: IconTone }> = {
  queued: { name: "clock", tone: "muted" },
  waiting: { name: "clock", tone: "muted" },
  completed: { name: "check", tone: "success" },
  failed: { name: "circle-x", tone: "destructive" },
  interrupted: { name: "x", tone: "muted" },
};

function SubagentIcon(props: { status: ToolSubagent["status"] }) {
  const settled = () => (props.status === "running" ? null : subagentIcon[props.status]);
  return (
    <If when={settled()} else={<Spinner size="sm" />}>
      {(icon) => <Icon name={icon().name} size="sm" tone={icon().tone} />}
    </If>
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

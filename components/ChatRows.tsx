// One row of the conversation per item kind. Rows are List cells: they read the item where it is used and keep
// per-item state in data keyed by id, never in a signal of their own.
import { LayoutAnimation, reduceMotion, signal, Text, View } from "nsh";
import type { ApprovalChoice } from "../gateway/protocol";
import { type ShownItem, workDuration } from "../gateway/transcript";
import { answerApproval } from "../store/chat";
import { Button, Disclosure, DisclosureToggle, duration, Icon, Markdown, Spinner } from "../ui";

type Of<K extends ShownItem["kind"]> = () => Extract<ShownItem, { kind: K }>;

// Which disclosures and "Worked for" lines the user opened, by item id: a cell shows other items as it is reused.
const opened = signal<Record<string, boolean>>({});
/** Whether the reader opened the disclosure or the "Worked for" line with this id (tracked where it is read). */
export const isOpen = (id: string) => !!opened()[id];
const setOpen = (id: string, open: boolean) => opened.update((all) => ({ ...all, [id]: open }));

/** A finished turn's folded work: how long it took; opening it brings the steps back below it. */
export function WorkRow(props: { item: Of<"work"> }) {
  const label = () => {
    const seconds = props.item().durationS;
    return seconds === null ? "Worked" : `Worked for ${workDuration(seconds)}`;
  };
  return (
    <View class="py-2">
      <DisclosureToggle
        label={label()}
        icon="clock"
        open={props.item().open}
        testID={props.item().id}
        onToggle={() => {
          if (!reduceMotion()) LayoutAnimation.configureNext({ duration: duration.base });
          setOpen(props.item().id, !props.item().open);
        }}
      />
    </View>
  );
}

export function UserRow(props: { item: Of<"user"> }) {
  return (
    <View class="items-end py-2">
      <View
        selectable
        class={`max-w-[80%] rounded-(--radius-bubble) rounded-br-sm bg-foreground px-3.5 py-2.5 ${props.item().pending ? "opacity-70" : "opacity-100"} transition-opacity duration-240`}
      >
        <Text class="text-(length:--text-chat) leading-6 text-background">
          {props.item().text}
        </Text>
      </View>
    </View>
  );
}

export function AssistantRow(props: { item: Of<"assistant"> }) {
  const thinking = () => props.item().streaming && !props.item().text;
  return (
    <View class="gap-3 py-2">
      <If when={props.item().reasoning}>
        <Disclosure
          label={thinking() ? "Thinking" : "Reasoning"}
          icon="brain"
          live={thinking()}
          open={isOpen(props.item().id)}
          onOpenChange={(open) => setOpen(props.item().id, open)}
        >
          <View class="border-l-2 border-border pl-3">
            <Markdown markdown={props.item().reasoning} streaming={props.item().streaming} tone="muted" />
          </View>
        </Disclosure>
      </If>
      <If when={props.item().text}>
        <Markdown markdown={props.item().text} streaming={props.item().streaming} caret={props.item().streaming ? <Caret /> : undefined} />
      </If>
      <If when={props.item().status === "interrupted"}>
        <Text class="text-xs text-muted-foreground">Stopped.</Text>
      </If>
    </View>
  );
}

/** The end of a reply being written: a dot breathing until the turn ends (still under reduced motion). */
function Caret() {
  return <View accessibilityElementsHidden class="ml-1 size-2 rounded-full bg-primary animate-pulse motion-reduce:animate-none" />;
}

export function ToolRow(props: { item: Of<"tool"> }) {
  const done = () => props.item().state === "done";
  return (
    <View class="py-1">
      <View class="min-h-9 flex-row items-center gap-2 rounded-md border border-border bg-foreground/5 px-3 py-1.5">
        <If when={done()} else={<Spinner size="sm" />}>
          <Icon name="check" size="sm" tone="success" />
        </If>
        <Text class="font-mono text-xs font-medium text-foreground">{props.item().name}</Text>
        <Text class="flex-1 text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.item().detail}
        </Text>
        <If when={props.item().durationS !== null}>
          <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${props.item().durationS!.toFixed(1)}s`}</Text>
        </If>
      </View>
    </View>
  );
}

const choiceLabel: Record<ApprovalChoice, string> = {
  once: "Allow once",
  session: "Allow for this session",
  always: "Always allow",
  deny: "Deny",
};

export function ApprovalRow(props: { item: Of<"approval"> }) {
  return (
    <View class="py-2">
      <View class="gap-3 rounded-lg border border-input bg-card p-3">
        <View class="flex-row items-center gap-2">
          <Icon name="wrench" size="sm" tone="primary" />
          <Text role="header" class="text-sm font-medium text-card-foreground">
            {props.item().settled ? "Answered" : "Hermes asks to run a command"}
          </Text>
        </View>
        <If when={props.item().description}>
          <Text class="text-sm text-muted-foreground">{props.item().description}</Text>
        </If>
        <If when={props.item().command}>
          <View selectable class="rounded-md bg-foreground/5 px-2.5 py-2">
            <Text class="font-mono text-(length:--text-code) leading-5 text-foreground">{props.item().command}</Text>
          </View>
        </If>
        <If when={!props.item().settled}>
          <View class="flex-row flex-wrap gap-2">
            <Each of={props.item().choices}>
              {(choice) => (
                <Button
                  label={choiceLabel[choice()]}
                  size="sm"
                  variant={choice() === "deny" ? "danger" : choice() === "once" ? "primary" : "outline"}
                  onPress={() => void answerApproval(props.item().promptId, choice()).catch(() => {})}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    </View>
  );
}

export function NoticeRow(props: { item: Of<"notice"> }) {
  return (
    <View class="flex-row items-start gap-2 py-2">
      <Icon name="circle-alert" size="sm" tone="destructive" class="mt-0.5" />
      <View selectable class="flex-1">
        <Text class="text-sm text-destructive">{props.item().text}</Text>
      </View>
    </View>
  );
}

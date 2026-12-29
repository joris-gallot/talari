// One row of the conversation per item kind. Rows are List cells: they read the item where it is used and keep
// per-item state in data keyed by id, never in a signal of their own.
import { type Bounds, Clipboard, computed, createMotion, effect, LayoutAnimation, reduceMotion, signal, Text, untracked, View } from "nsh";
import { fileSize, type ShownAttachment } from "../gateway/attachments";
import { hasSkinBlock, type ReplyPart, replyParts } from "../gateway/skin-blocks";
import type { ApprovalChoice } from "../gateway/protocol";
import { type Subagent, subagentLine, subagentsProgress } from "../gateway/subagents";
import { bareChoice, clarifyReply, recommendedLabel, type ShownItem, workDuration } from "../gateway/transcript";
import { answerApproval, answerClarify, approvalKeeps, toggleApprovalJob, branchConversation, branchPoint, chatBranching, chatLastTurn, chatProfile, retryLastTurn, undoLastTurn } from "../store/chat";
import { readingOf, toggleReading } from "../store/speech";
import { quoteIntoDraft } from "../store/composer";
import { storedImage } from "../store/media";
import { AttachmentTile, Button, ChoiceRow, Disclosure, DisclosureToggle, duration, Icon, IconButton, InlineField, layoutMove, Markdown, Spinner, type TextSelection, ToolCall, type ToolSubagent } from "../ui";
import { SkinCard } from "./SkinCard";
import { chatAgentName } from "./ProfilePickers";

type Of<K extends ShownItem["kind"]> = () => Extract<ShownItem, { kind: K }>;

// Which disclosures and "Worked for" lines the user opened, by item id: a cell shows other items as it is reused.
const opened = signal<Record<string, boolean>>({});
/** Whether the reader opened the disclosure or the "Worked for" line with this id (tracked where it is read). */
export const isOpen = (id: string) => !!opened()[id];
const setOpen = (id: string, open: boolean) => opened.update((all) => ({ ...all, [id]: open }));

// What is selected in a reply, by the reply's id: one selection at a time in the window.
let selected: { id: string; text: string; clear: () => void } | null = null;
// The passage the Quote button offers, kept as it was when a press on the button clears the selection.
const offer = signal<{ text: string; anchor: Bounds } | null>(null);

/** The selected passage the Quote button offers, where it stands in the window (tracked where it is read). */
export const quoteOffer = () => offer();

/** Takes the Quote button away (a press elsewhere, a scroll, another conversation). */
export const dropQuoteOffer = () => offer.set(null);

/** Quotes the offered passage in the composer. */
export function quoteOffered() {
  const passage = offer()?.text;
  offer.set(null);
  if (!passage) return;
  selected?.clear();
  quoteIntoDraft(passage);
}

function selectIn(id: string, selection: TextSelection) {
  selected = selection.text ? { id, text: selection.text, clear: selection.clear } : null;
  const ready = selection.settled && selection.anchor && selection.text.trim();
  offer.set(ready ? { text: selection.text, anchor: selection.anchor! } : null);
}

// Quote in the right-click menu: what is selected in this reply, else all of it.
function quoteReply(item: { id: string; text: string }) {
  offer.set(null);
  const mine = selected?.id === item.id ? selected : null;
  mine?.clear();
  quoteIntoDraft(mine ? mine.text : item.text);
}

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
          if (!reduceMotion()) LayoutAnimation.configureNext(layoutMove);
          setOpen(props.item().id, !props.item().open);
        }}
      />
    </View>
  );
}

// Messages sent from this window that already rose in: a reused cell or a reopened conversation shows them at once.
const risen = new Set<string>();

export function UserRow(props: { item: Of<"user"> }) {
  const rise = createMotion();
  // The last message, sent as text alone: Edit takes its turn back and puts it in the composer.
  const editable = () => {
    const turn = chatLastTurn();
    return !!turn?.resendable && turn.message === props.item().id;
  };
  const id = computed(() => props.item().id);
  effect(() => {
    const now = id();
    rise.reset();
    if (!untracked(() => props.item().pending) || risen.has(now)) return;
    risen.add(now);
    void rise.play({
      duration: duration.slow,
      keyframes: [
        { opacity: 0, translateY: 8, easing: "easeOut" },
        { opacity: 1, translateY: 0 },
      ],
    });
  });
  return (
    <View style={rise.style} class={`group items-end gap-1 py-2 ${props.item().pending ? "opacity-70" : "opacity-100"} transition-opacity duration-240`}>
      <If when={props.item().attachments?.length}>
        <View class="max-w-[80%] flex-row flex-wrap justify-end">
          <Each of={props.item().attachments ?? []} key={(a) => a.id}>
            {(attachment) => <SentAttachment attachment={attachment} />}
          </Each>
        </View>
      </If>
      <If when={props.item().text}>
        <View class="w-full flex-row items-center justify-end gap-1">
          <If when={editable()}>
            <View class="opacity-0 transition-opacity duration-180 ease-out group-hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none">
              <IconButton icon="pencil" label="Edit message" size="sm" onPress={() => void undoLastTurn()} />
            </View>
          </If>
          <View selectable class="max-w-[80%] shrink rounded-(--radius-bubble) rounded-br-sm bg-foreground px-3.5 py-2.5">
            <Text class="text-(length:--text-chat) leading-6 text-background">{props.item().text}</Text>
          </View>
        </View>
      </If>
      <If when={props.item().steer}>
        <Text class="px-1 text-xs text-muted-foreground">{`${chatAgentName()} reads it after this step`}</Text>
      </If>
    </View>
  );
}

/** An attachment of a sent message: its local preview, else the image the gateway stored, read back. */
function SentAttachment(props: { attachment: () => ShownAttachment }) {
  const src = () => {
    const { kind, preview, path } = props.attachment();
    if (kind !== "image") return null;
    if (preview) return preview;
    if (!path) return null;
    const stored = storedImage(chatProfile(), path);
    return stored.state === "ready" ? stored.url : null;
  };
  return (
    <AttachmentTile
      kind={props.attachment().kind}
      name={props.attachment().name}
      detail={props.attachment().size === null ? null : fileSize(props.attachment().size ?? 0)}
      src={src()}
      size="md"
    />
  );
}

export function AssistantRow(props: { item: Of<"assistant"> }) {
  const thinking = () => props.item().streaming && !props.item().text;
  // A reply with a skin's block is cut around it; the others stay one Markdown.
  const parts = computed(() => (hasSkinBlock(props.item().text) ? replyParts(props.item().text) : null));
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
        <If when={parts()} else={<ReplyText item={props.item} markdown={props.item().text} last />}>
          {(all) => (
            <Each of={all()} key="index">
              {(part, index) => (
                <If when={skinPart(part())} else={<ReplyText item={props.item} markdown={textPart(part())} last={index() === all().length - 1} />}>
                  {(skin) => <SkinCard card={`${props.item().id}:${index()}`} code={skin().code} open={skin().open} />}
                </If>
              )}
            </Each>
          )}
        </If>
      </If>
      <If when={props.item().status === "interrupted"}>
        <Text class="text-xs text-muted-foreground">Stopped.</Text>
      </If>
      <ReplyActions item={props.item} />
    </View>
  );
}

const skinPart = (part: ReplyPart) => (part.kind === "skin" ? part : null);
const textPart = (part: ReplyPart) => (part.kind === "text" ? part.text : "");

/** A reply's Markdown, or a passage of it between skins; the caret follows the `last` while it streams. */
function ReplyText(props: { item: Of<"assistant">; markdown: string; last: boolean }) {
  const streaming = () => props.item().streaming && props.last;
  return (
    <Markdown
      markdown={props.markdown}
      streaming={streaming()}
      caret={streaming() ? <Caret /> : undefined}
      onSelect={(selection) => selectIn(props.item().id, selection)}
      onQuote={() => quoteReply(props.item())}
    />
  );
}

// The reply whose Copy just copied, for its check: one at a time.
const copied = signal<string | null>(null);
let copiedTimer: number | undefined;

/**
 * Under an ended turn's answer: fades in when the turn ends here, shows at once in a reopened conversation. Always
 * built, hidden on other replies, so it sees its reply become the answer.
 */
function ReplyActions(props: { item: Of<"assistant"> }) {
  const shown = () => !!props.item().answer && !!props.item().text;
  const appear = createMotion();
  const id = computed(() => props.item().id);
  // The answer this cell showed last, and whether it was one then: only a change under the reader's eyes fades in.
  let last: { id: string; answer: boolean } | null = null;
  effect(() => {
    const now = { id: id(), answer: !!props.item().answer };
    const endedHere = last?.id === now.id && !last.answer && now.answer;
    last = now;
    appear.reset();
    if (!endedHere) return;
    void appear.play({
      delay: duration.instant,
      duration: duration.base,
      keyframes: [
        { opacity: 0, translateY: -4, easing: "easeOut" },
        { opacity: 1, translateY: 0 },
      ],
    });
  });
  const copy = async () => {
    const item = props.item();
    await Clipboard.writeText(item.text);
    copied.set(item.id);
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => copied.set(null), 1500);
  };
  const done = () => copied() === props.item().id;
  const reading = () => readingOf(props.item().id);
  const retryable = () => {
    const turn = chatLastTurn();
    return !!turn?.resendable && turn.answer === props.item().id;
  };
  return (
    <View style={appear.style} class={`-ml-1.5 flex-row ${shown() ? "" : "hidden"}`}>
      <IconButton
        icon={done() ? "check" : "copy"}
        swap={["copy", "check"]}
        label={done() ? "Copied" : "Copy reply"}
        size="sm"
        onPress={() => void copy()}
      />
      <IconButton
        icon={reading() === "playing" ? "square" : "volume-2"}
        swap={["volume-2", "square"]}
        loading={reading() === "loading"}
        label={reading() ? "Stop reading" : "Read aloud"}
        size="sm"
        onPress={() => toggleReading(chatProfile(), props.item().id, props.item().text)}
      />
      <If when={retryable()}>
        <IconButton icon="rotate-ccw" label="Retry" size="sm" onPress={() => void retryLastTurn()} />
      </If>
      <If when={branchPoint(props.item()) !== undefined}>
        <IconButton
          icon="git-branch"
          label="Branch from here"
          size="sm"
          disabled={chatBranching()}
          onPress={() => {
            const row = branchPoint(props.item());
            if (row !== undefined) void branchConversation(row);
          }}
        />
      </If>
    </View>
  );
}

// Their replies show on their own lines: the call's output would repeat them as JSON.
function shownSubagent(subagent: Subagent): ToolSubagent {
  const meta =
    subagent.durationS !== null && subagent.status !== "running"
      ? workDuration(subagent.durationS)
      : subagent.status === "running" && subagent.toolCount
        ? `${subagent.toolCount} ${subagent.toolCount === 1 ? "tool" : "tools"}`
        : "";
  return { goal: subagent.goal, status: subagent.status, line: subagentLine(subagent), meta };
}

/** The end of a reply being written: a dot breathing until the turn ends (still under reduced motion). */
function Caret() {
  return <View accessibilityElementsHidden class="ml-1 size-2 rounded-full bg-primary animate-pulse motion-reduce:animate-none" />;
}

export function ToolRow(props: { item: Of<"tool"> }) {
  const item = () => props.item();
  const subagents = () => item().subagents ?? [];
  return (
    <View class="py-1">
      <ToolCall
        name={item().name}
        detail={subagents().length ? subagentsProgress(subagents()) : item().progress?.message || item().detail}
        state={item().state === "running" ? "running" : item().failure ? "failed" : "done"}
        durationS={item().durationS}
        percent={item().progress?.percent}
        failure={item().failure}
        diff={item().diff}
        input={item().input}
        output={subagents().length ? undefined : item().output}
        subagents={subagents().map(shownSubagent)}
        open={isOpen(item().id)}
        onToggle={() => setOpen(item().id, !isOpen(item().id))}
        testID={item().id}
      />
    </View>
  );
}

const choiceLabel: Record<ApprovalChoice, string> = {
  once: "Allow once",
  session: "Allow for this session",
  always: "Always allow",
  deny: "Deny",
};

// What a card asks, as its header says it.
function approvalAsk(item: ReturnType<Of<"approval">>): string {
  const agent = chatAgentName();
  if (item.approvalKind === "schedule") {
    const count = item.jobs?.length ?? 0;
    return `${agent} asks to schedule ${count > 1 ? `${count} tasks` : "a task"}`;
  }
  return item.approvalKind ? `${agent} asks for your approval` : `${agent} asks to run a command`;
}

export function ApprovalRow(props: { item: Of<"approval"> }) {
  // An allow keeps at least one of the tasks a schedule card lists.
  const nothingKept = () => !!props.item().jobs?.length && !approvalKeeps(props.item()).length;
  return (
    <View class="py-2">
      <View class="gap-3 rounded-lg border border-input bg-card p-3">
        <View class="flex-row items-center gap-2">
          <Icon name="wrench" size="sm" tone="primary" />
          <Text role="header" class="text-sm font-medium text-card-foreground">
            {props.item().settled ? "Answered" : approvalAsk(props.item())}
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
        <If when={props.item().jobs?.length}>
          <View class="gap-0.5">
            <Each of={props.item().jobs ?? []}>
              {(job) => (
                <ChoiceRow
                  label={job().name}
                  note={job().summary}
                  badge={String(job().index)}
                  multiple
                  picked={approvalKeeps(props.item()).includes(job().index)}
                  disabled={props.item().settled}
                  onPress={() => toggleApprovalJob(props.item(), job().index)}
                />
              )}
            </Each>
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
                  disabled={choice() !== "deny" && nothingKept()}
                  onPress={() => void answerApproval(props.item().promptId, choice())}
                />
              )}
            </Each>
          </View>
        </If>
      </View>
    </View>
  );
}

// The rows picked and the text typed in each open question, by item id: kept if a sent answer comes back.
type Stage = { picked: string[]; typed: string };
const staged = signal<Record<string, Stage>>({});
const noStage: Stage = { picked: [], typed: "" };
const stageOf = (id: string) => staged()[id] ?? noStage;
const stage = (id: string, change: Partial<Stage>) => staged.update((all) => ({ ...all, [id]: { ...(all[id] ?? noStage), ...change } }));

const letter = (index: number) => String.fromCharCode(65 + index);

/** A question the agent asks: its choices as lettered rows, a field for another answer, Skip and Send. */
export function ClarifyRow(props: { item: Of<"clarify"> }) {
  const item = props.item;
  const open = () => item().state === "open" && item().promptId !== null;
  const picked = () => stageOf(item().id).picked;
  const reply = () => clarifyReply(item(), picked(), stageOf(item().id).typed);
  const respond = (answer: ReturnType<typeof clarifyReply>) => {
    const promptId = item().promptId;
    if (promptId) void answerClarify(promptId, answer);
  };
  const pick = (choice: string) => {
    if (!item().multiSelect) return respond(clarifyReply(item(), [choice], ""));
    const now = picked();
    stage(item().id, { picked: now.includes(choice) ? now.filter((c) => c !== choice) : [...now, choice] });
  };
  return (
    <View class="py-2">
      <View class="gap-3 rounded-lg border border-input bg-card p-3">
        <View class="flex-row items-start gap-2">
          <Icon name="message-circle-question-mark" size="sm" tone="primary" class="mt-0.5" />
          <View selectable class="flex-1">
            <Text role="header" class="text-sm font-medium leading-5 text-card-foreground">
              {item().question}
            </Text>
          </View>
          <If when={open() && item().choices.length}>
            <Text class="text-xs leading-5 text-muted-foreground">{item().multiSelect ? "Pick any" : "Pick one"}</Text>
          </If>
        </View>
        <If when={open()} else={<ClarifyOutcome item={item} />}>
          <View class="gap-3">
            <If when={item().choices.length}>
              <View role={item().multiSelect ? "group" : "radiogroup"} accessibilityLabel={item().question} class="gap-0.5">
                <Each of={item().choices}>
                  {(choice, index) => (
                    <ChoiceRow
                      label={bareChoice(choice())}
                      note={bareChoice(choice()) !== choice().trim() ? recommendedLabel : undefined}
                      badge={letter(index())}
                      picked={picked().includes(choice())}
                      multiple={item().multiSelect}
                      onPress={() => pick(choice())}
                    />
                  )}
                </Each>
              </View>
            </If>
            <View class="flex-row items-center gap-2">
              <InlineField
                label={item().choices.length ? "Another answer" : "Your answer"}
                placeholder={item().choices.length ? "Another answer" : "Your answer"}
                value={stageOf(item().id).typed}
                onChange={(typed) => stage(item().id, { typed })}
                onSubmit={() => reply() && respond(reply())}
              />
              <Button label="Skip" variant="ghost" onPress={() => respond(null)} />
              <Button label="Send" variant="primary" disabled={!reply()} onPress={() => respond(reply())} />
            </View>
          </View>
        </If>
      </View>
    </View>
  );
}

/** How a question ended: the answer, or that it was skipped or got none. */
function ClarifyOutcome(props: { item: Of<"clarify"> }) {
  const state = () => props.item().state;
  return (
    <If
      when={state() === "answered"}
      else={<Text class="pl-5.5 text-sm text-muted-foreground">{state() === "skipped" ? "Skipped" : "No answer"}</Text>}
    >
      <View class="flex-row items-start gap-2">
        <Icon name="check" size="sm" tone="success" class="mt-0.5" />
        <View selectable class="flex-1">
          <Text class="text-sm leading-5 text-foreground">{props.item().answer}</Text>
        </View>
      </View>
    </If>
  );
}

/** A slash command run from the composer: its line, then what it printed (Talari's alone: the gateway keeps no row of it). */
export function CommandRow(props: { item: Of<"command"> }) {
  return (
    <View class="gap-1.5 py-2">
      <View class="flex-row items-center gap-2">
        <Icon name="square-terminal" size="sm" tone="muted" />
        <Text class="shrink font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.item().command}
        </Text>
        <If when={props.item().state === "running"}>
          <Spinner size="xs" tone="muted" />
        </If>
      </View>
      <If when={props.item().output}>
        <View selectable class="rounded-md bg-foreground/5 px-2.5 py-2">
          <Text class={`font-mono text-(length:--text-code) leading-5 ${props.item().state === "failed" ? "text-destructive" : "text-foreground"}`}>
            {props.item().output}
          </Text>
        </View>
      </If>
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

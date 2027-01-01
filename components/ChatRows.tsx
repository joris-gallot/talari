// One row of the conversation per item kind. Rows are List cells: they read the item where it is used and keep
// per-item state in data keyed by id, never in a signal of their own.
import { Clipboard, computed, createMotion, effect, signal, Text, untracked, View } from "nsh";
import { fileSize, sendingLine, type ShownAttachment } from "../gateway/attachments";
import { bridgeTool } from "../gateway/bridge";
import { hasSkinBlock, type ReplyPart, replyParts } from "../gateway/skin-blocks";
import type { ApprovalChoice } from "../gateway/protocol";
import { reviewedSection } from "../gateway/notices";
import { ownReaction, quickReactions, type Reaction } from "../gateway/reactions";
import { type Subagent, subagentLine, subagentsProgress } from "../gateway/subagents";
import { bareChoice, clarifyReply, recommendedLabel, type ShownItem, workDuration } from "../gateway/transcript";
import { answerApproval, answerClarify, branchConversation, branchPoint, chatBranching, chatCompacting, chatLastTurn, chatWait, chatProfile, chatUpload, reactionOffered, reactToMessage, retryLastTurn, undoLastTurn } from "../store/chat";
import { openAgents, showAgentSection } from "../store/agents";
import { agentOf } from "../store/connection";
import { replyBubbles } from "../store/settings";
import { readingOf, toggleReading } from "../store/speech";
import { changeSubagentDraft, steerSubagent, stopSubagent, subagentDraft, subagentNote, subagentSending, subagentStopFailure, subagentStopping, subagentTranscript, transcriptsOffered } from "../store/subagents";
import { storedImage } from "../store/media";
import { approvalKeeps, changeClarifyDraft, clarifyDraft, isOpen, quoteReply, selectIn, setOpen, toggleApprovalJob } from "../store/thread";
import { animateLayout, AttachmentTile, Button, type ButtonVariant, ChoiceRow, CodeBlock, Disclosure, DisclosureToggle, duration, Icon, IconButton, InlineField, Markdown, type ReactionChip, ReactionChips, ReactionPicker, RequestCard, ShimmerText, Spinner, type SubagentControl, ToolCall, type ToolSubagent } from "../ui";
import { SkinCard } from "./SkinCard";
import { chatAgentName } from "./ProfilePickers";

type Of<K extends ShownItem["kind"]> = () => Extract<ShownItem, { kind: K }>;

const bubbled = replyBubbles;

// In Bubble, what else the conversation writes straight on the ground takes the bubbles' backing, a pill under a line.
const backing = "bg-background/85";
const pill = `self-start rounded-full ${backing}`;

/** A finished turn's folded work: how long it took; opening it brings the steps back below it. */
export function WorkRow(props: { item: Of<"work"> }) {
  const label = () => {
    const seconds = props.item().durationS;
    return seconds === null ? "Worked" : `Worked for ${workDuration(seconds)}`;
  };
  return (
    <View class="py-2">
      <View class={bubbled() ? `${pill} px-1.5 py-0.5` : ""}>
        <DisclosureToggle
          label={label()}
          icon="clock"
          open={props.item().open}
          testID={props.item().id}
          onToggle={() => {
            animateLayout();
            setOpen(props.item().id, !props.item().open);
          }}
        />
      </View>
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
  const upload = () => chatUpload(id());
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
          <If when={editable() || reactionOffered(props.item())}>
            <View class="flex-row opacity-0 transition-opacity duration-180 ease-out group-hover:opacity-100 focus-within:opacity-100 motion-reduce:transition-none">
              <If when={reactionOffered(props.item())}>
                <ReactButton item={props.item} />
              </If>
              <If when={editable()}>
                <IconButton icon="pencil" label="Edit message" size="sm" onPress={() => void undoLastTurn()} />
              </If>
            </View>
          </If>
          <View selectable class="max-w-[80%] shrink rounded-(--radius-bubble) rounded-br-sm bg-foreground px-3.5 py-2.5">
            <Text class="text-(length:--text-chat) leading-6 text-background">{props.item().text}</Text>
          </View>
        </View>
      </If>
      <If when={upload()}>
        <Text class={`text-xs text-muted-foreground ${bubbled() ? `rounded-full ${backing} px-2.5 py-1` : "px-1"}`}>
          {sendingLine(upload()?.sent ?? 0, upload()?.total ?? 0)}
        </Text>
      </If>
      <If when={props.item().reactions?.length}>
        <Reactions item={props.item} />
      </If>
      <If when={props.item().steer}>
        <Text class={`text-xs text-muted-foreground ${bubbled() ? `rounded-full ${backing} px-2.5 py-1` : "px-1"}`}>{`${chatAgentName()} reads it after this step`}</Text>
      </If>
    </View>
  );
}

type Reacted = () => Extract<ShownItem, { kind: "user" | "assistant" }>;

const chipsOf = (reactions: readonly Reaction[] = []): ReactionChip[] =>
  reactions.map((reaction) => ({ emoji: reaction.emoji, own: reaction.author === "user", name: reaction.author === "user" ? "You" : chatAgentName() }));

/** React, over a message or under a reply. */
function ReactButton(props: { item: Reacted }) {
  return (
    <ReactionPicker
      offered={quickReactions}
      picked={ownReaction(props.item().reactions)}
      onPick={(emoji) => void reactToMessage(props.item().id, emoji)}
      testID={`react:${props.item().id}`}
    />
  );
}

/** The reactions left on a message; the user's own goes when pressed. */
function Reactions(props: { item: Reacted }) {
  return (
    <ReactionChips
      chips={chipsOf(props.item().reactions)}
      onGround={bubbled()}
      onRemove={() => {
        const own = ownReaction(props.item().reactions);
        if (own) void reactToMessage(props.item().id, own);
      }}
    />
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
        <View class={!bubbled() ? "" : isOpen(props.item().id) ? `rounded-(--radius-bubble) ${backing} px-3 py-2` : `${pill} px-1.5 py-0.5`}>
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
        </View>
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
        <Text class={`text-xs text-muted-foreground ${bubbled() ? `${pill} px-2.5 py-1` : ""}`}>Stopped.</Text>
      </If>
      {/* Out of the flow when it holds nothing: the row's gap would show. */}
      <View class={`flex-row items-center gap-2 ${props.item().reactions?.length || (props.item().answer && props.item().text) ? "" : "hidden"}`}>
        <If when={props.item().reactions?.length}>
          <Reactions item={props.item} />
        </If>
        <ReplyActions item={props.item} />
      </View>
    </View>
  );
}

const skinPart = (part: ReplyPart) => (part.kind === "skin" ? part : null);
const textPart = (part: ReplyPart) => (part.kind === "text" ? part.text : "");

/** A reply's Markdown, or a passage of it between skins; the caret follows the `last` while it streams. */
function ReplyText(props: { item: Of<"assistant">; markdown: string; last: boolean }) {
  // A computed, so the caret is made once per turn, not at each token that changes the item.
  const streaming = computed(() => props.item().streaming && props.last);
  return (
    <View class={bubbled() ? `max-w-full self-start rounded-(--radius-bubble) rounded-bl-sm ${backing} px-4 py-3` : ""}>
      <Markdown
        markdown={props.markdown}
        streaming={streaming()}
        caret={streaming() ? <Caret /> : undefined}
        onSelect={(selection) => selectIn(props.item().id, selection)}
        onQuote={() => quoteReply(props.item())}
      />
    </View>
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
    <View style={appear.style} class={`flex-row ${bubbled() ? `${pill} px-0.5` : "-ml-1.5"} ${shown() ? "" : "hidden"}`}>
      <IconButton
        icon={done() ? "check" : "copy"}
        swap={["copy", "check"]}
        label={done() ? "Copied" : "Copy reply"}
        size="sm"
        onPress={() => void copy()}
      />
      <If when={reactionOffered(props.item())}>
        <ReactButton item={props.item} />
      </If>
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
  return { goal: subagent.goal, status: subagent.status, line: subagentLine(subagent), meta, missed: subagent.missedSteer, control: subagentControl(subagent) };
}

/** What the reader can do with a subagent at work that Hermes names (tracked where it is read). */
function subagentControl({ id, status }: Subagent): SubagentControl | undefined {
  if (status !== "running" || !id) return undefined;
  const transcript = subagentTranscript(id);
  return {
    stopping: subagentStopping(id),
    stopFailure: subagentStopFailure(id),
    ...(transcriptsOffered() ? { transcript: transcript ? transcript.lines : null } : {}),
    draft: subagentDraft(id),
    sending: subagentSending(id),
    note: subagentNote(id),
    onStop: () => void stopSubagent(id),
    onDraft: (text) => changeSubagentDraft(id, text),
    onSend: () => void steerSubagent(id),
  };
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
      <View class={bubbled() ? `rounded-md ${backing}` : ""}>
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
    </View>
  );
}

/** The call the model is writing, before it runs: the bridge's name stands for a tool it does not name yet. */
export function DraftingRow(props: { name: () => string }) {
  return (
    <View class="py-1">
      <View class={bubbled() ? `rounded-md ${backing}` : ""}>
        <ToolCall name={props.name() === bridgeTool ? "tool" : props.name()} detail="Writing the call" state="running" durationS={null} open={false} onToggle={() => {}} />
      </View>
    </View>
  );
}

/** A running turn with nothing of it showing (thinking without its thoughts sent, reopened), or the wait on its model Hermes explains. */
export function WorkingRow() {
  return (
    <View testID="turn-working" class={`flex-row items-center gap-1.5 self-start ${bubbled() ? `${pill} my-1.5 px-2.5 py-1` : "px-1 py-2.5"}`}>
      <Spinner size="sm" />
      <ShimmerText text={chatCompacting() ? "Compacting" : (chatWait() ?? "Working")} live class="font-mono text-xs font-medium" />
    </View>
  );
}

const choiceLabel: Record<ApprovalChoice, string> = {
  once: "Allow once",
  session: "Allow for this session",
  always: "Always allow",
  deny: "Deny",
};

const choiceVariant: Record<ApprovalChoice, ButtonVariant> = { once: "primary", session: "outline", always: "outline", deny: "danger" };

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
      <RequestCard icon="wrench" title={props.item().settled ? (props.item().unanswered ? "No answer" : "Answered") : approvalAsk(props.item())}>
        <If when={props.item().description}>
          <Text class="text-sm text-muted-foreground">{props.item().description}</Text>
        </If>
        <If when={props.item().command}>
          <CodeBlock text={props.item().command} />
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
                  variant={choiceVariant[choice()]}
                  disabled={choice() !== "deny" && nothingKept()}
                  onPress={() => void answerApproval(props.item().promptId, choice())}
                />
              )}
            </Each>
          </View>
        </If>
      </RequestCard>
    </View>
  );
}

const letter = (index: number) => String.fromCharCode(65 + index);

/** A question the agent asks: its choices as lettered rows, a field for another answer, Skip and Send. */
export function ClarifyRow(props: { item: Of<"clarify"> }) {
  const item = props.item;
  const open = () => item().state === "open" && item().promptId !== null;
  const picked = () => clarifyDraft(item().id).picked;
  const reply = () => clarifyReply(item(), picked(), clarifyDraft(item().id).typed);
  const respond = (answer: ReturnType<typeof clarifyReply>) => {
    const promptId = item().promptId;
    if (promptId) void answerClarify(promptId, answer);
  };
  const pick = (choice: string) => {
    if (!item().multiSelect) return respond(clarifyReply(item(), [choice], ""));
    const now = picked();
    changeClarifyDraft(item().id, { picked: now.includes(choice) ? now.filter((c) => c !== choice) : [...now, choice] });
  };
  return (
    <View class="py-2">
      <RequestCard
        icon="message-circle-question-mark"
        title={item().question}
        aside={
          <If when={open() && item().choices.length}>
            <Text class="text-xs leading-5 text-muted-foreground">{item().multiSelect ? "Pick any" : "Pick one"}</Text>
          </If>
        }
      >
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
                value={clarifyDraft(item().id).typed}
                onChange={(typed) => changeClarifyDraft(item().id, { typed })}
                onSubmit={() => reply() && respond(reply())}
              />
              <Button label="Skip" variant="ghost" onPress={() => respond(null)} />
              <Button label="Send" variant="primary" disabled={!reply()} onPress={() => respond(reply())} />
            </View>
          </View>
        </If>
      </RequestCard>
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
      <View class={`flex-row items-center gap-2 ${bubbled() ? `${pill} px-2.5 py-1` : ""}`}>
        <Icon name="square-terminal" size="sm" tone="muted" />
        <Text class="shrink font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
          {props.item().command}
        </Text>
        <If when={props.item().state === "running"}>
          <Spinner size="xs" tone="muted" />
        </If>
      </View>
      <If when={props.item().output}>
        <CodeBlock text={props.item().output} tone={props.item().state === "failed" ? "destructive" : "foreground"} fill={bubbled() ? "bubble" : "muted"} />
      </If>
    </View>
  );
}

/** What Hermes' background review of the turn saved, quiet under it, with the way to the agent's memory or skills. */
export function ReviewRow(props: { item: Of<"review"> }) {
  const section = () => reviewedSection(props.item().text);
  return (
    <View class={`flex-row items-center gap-2 py-1 ${bubbled() ? `${pill} pl-2.5 pr-1` : ""}`}>
      <Icon name="brain" size="sm" tone="muted" />
      <View selectable class="shrink">
        <Text class="text-xs text-muted-foreground">{props.item().text}</Text>
      </View>
      <Button
        label={section() === "skills" ? "View skills" : "View memory"}
        size="sm"
        variant="ghost"
        onPress={() => {
          const agent = agentOf(chatProfile());
          showAgentSection(agent, section());
          openAgents(agent);
        }}
      />
    </View>
  );
}

export function NoticeRow(props: { item: Of<"notice"> }) {
  return (
    <View testID="notice" class={`flex-row items-start gap-2 py-2 ${bubbled() ? `rounded-(--radius-bubble) ${backing} px-3` : ""}`}>
      <Icon name="circle-alert" size="sm" tone="destructive" class="mt-0.5" />
      <View selectable class="flex-1">
        <Text class="text-sm text-destructive">{props.item().text}</Text>
      </View>
    </View>
  );
}

// The open conversation: its messages, following the newest while the reader is at the bottom, and the composer.
import type { InputRef, JSX, ListRef } from "nsh";
import { cleanup, computed, effect, keymap, linkedSignal, List, Scroll, signal, Text, untracked, View } from "nsh";
import { provideComposer } from "../store/workspace";
import { attachmentMaxBytes, fileSize } from "../gateway/attachments";
import { currentTask, planProgress } from "../gateway/tasks";
import { completesCommand, slashCommandOf } from "../gateway/slash";
import { foldTurns, type ShownItem } from "../gateway/transcript";
import {
  chatDrafting,
  chatWorksUnseen,
  chatItems,
  chatLoad,
  chatShowsMessages,
  chatError,
  chatSuggestion,
  createdHere,
  currentSessionId,
  dismissChatSuggestion,
  onDraftReturned,
  openConversation,
  sendMessage,
  stopTurn,
  turnRunning,
  chatProfileOpen,
} from "../store/chat";
import {
  attachDropped,
  attachmentError,
  composerFocusAsked,
  draftAttachments,
  pickAttachments,
  refuseTooLarge,
  removeAttachment,
  draftText,
  restoreDraft,
  setDraftText,
  showDraftOf,
  takeDraft,
} from "../store/composer";
import { openAsks } from "../store/asks";
import { typed } from "../store/stir";
import { runSlashLine, slashChoices } from "../store/commands";
import { groundPictured, skinEmblem, windowGlass } from "../store/backdrop";
import { exportError } from "../store/export";
import { connectionState } from "../store/connection";
import { dictating, dictationAvailable, dictationError, forgetDictationError, stopDictation, toggleDictation } from "../store/dictation";
import { forgetReadingError, readingError, stopReading } from "../store/speech";
import { onConversationEvent } from "../store/following";
import { inboxRunGoing } from "../store/inbox";
import { allowNotifications } from "../store/notifications";
import { chatPlan, chatPlanOpen, setChatPlanOpen } from "../store/plan";
import { dropQuoteOffer, isOpen, quoteOffer, quoteOffered } from "../store/thread";
import { AttachmentTile, Icon, IconButton, LoadFailed, LoadingSpinner, type PromptCompletion, PromptInput, SelectionAction, TaskCard, TaskRow } from "../ui";
import { AskCard } from "./AskCard";
import { SkinEmblem } from "./SkinEmblem";
import { ModelPicker, ModelSwitchDialog, UsageButton, Workdir } from "./ComposerControls";
import { chatAgentName, ComposerProfilePicker } from "./ProfilePickers";
import { profilesShown } from "../store/profiles";
import { ApprovalRow, AssistantRow, ClarifyRow, CommandRow, DraftingRow, NoticeRow, ToolRow, UserRow, WorkingRow, WorkRow } from "./ChatRows";

/** `topInset`: the height of the bar floating over its top, which the first message rests under. */
export function Conversation(props: { topInset: number }) {
  const following = signal(true);
  // Hermes wrote while the reader was scrolled up.
  const unseen = signal(false);
  // The composer's height, kept clear under the last message.
  const dockHeight = signal(0);
  const bottomFade = () => {
    const end = Math.max(80, dockHeight() + 16);
    return `linear-gradient(to top, transparent ${Math.max(48, end - 48)}px, black ${end}px)`;
  };
  const dragOver = signal(false);
  let list: ListRef | undefined;
  let composer: InputRef | undefined;
  let dragging = false;
  let lastOffset = 0;

  // The call the model is writing stands last, as a row of its own until it starts; else a turn working out of sight says so.
  const shown = computed((): Row[] => {
    const rows = foldTurns(chatItems(), turnRunning(), isOpen);
    const drafting = chatDrafting();
    if (drafting) return [...rows, { kind: "drafting", id: "drafting", name: drafting }];
    return chatWorksUnseen() ? [...rows, { kind: "working", id: "working" }] : rows;
  });
  const online = () => connectionState().kind === "ready";
  // A scheduled task's run takes no message, and cannot be stopped from here, until it ends.
  const readOnly = () => inboxRunGoing(currentSessionId());
  const working = () => turnRunning() && !readOnly();
  // During a turn too: Hermes reads it in that turn.
  const canSend = () => online() && !readOnly() && (!!draftText().trim() || draftAttachments().length > 0);

  cleanup(provideComposer(() => composer?.focus()));

  const toDraftEnd = () => {
    composer?.focus();
    composer?.setSelection(draftText().length);
  };

  const follow = (on: boolean) => {
    following.set(on);
    if (on) unseen.set(false);
  };

  const toEnd = (animated: boolean) => {
    follow(true);
    list?.scrollToEnd({ animated });
  };

  // The completions of a `/` line, while it is one and Escape has not closed them.
  const asking = computed(() => online() && completesCommand(draftText()));
  // Escape closes them until the line stops being a command.
  const completionsClosed = linkedSignal(() => (void asking(), false));
  const found = signal<PromptCompletion[]>([]);
  const completions = () => (asking() && !completionsClosed() ? found() : []);
  let asked = 0;
  effect(() => {
    const line = draftText();
    const mine = ++asked;
    if (!asking() || completionsClosed()) return;
    const timer = setTimeout(() => {
      slashChoices(line)
        .then((choices) => {
          if (mine !== asked) return;
          found.set(choices.map((c) => ({ id: c.id, fill: c.fill, label: c.label, detail: c.description, tag: c.skill ? "Skill" : null })));
        })
        .catch(() => mine === asked && found.set([]));
    }, 80);
    return () => clearTimeout(timer);
  });

  const send = async () => {
    if (!canSend()) return;
    stopDictation();
    const command = draftAttachments().length ? null : slashCommandOf(draftText().trim());
    if (command) {
      const line = takeDraft().text.trim();
      found.set([]);
      toEnd(true);
      await runSlashLine(line);
      return;
    }
    const draft = takeDraft();
    toEnd(true);
    if (!(await sendMessage(draft.text, draft.attachments))) {
      restoreDraft(draft);
      return;
    }
    // The first message is when the user waits on the agent: the system asks once whether Talari may notify.
    void allowNotifications();
  };

  // What a stopped turn had not read yet comes back to be sent again.
  cleanup(
    onDraftReturned((text) => {
      restoreDraft({ text, attachments: [] });
      toDraftEnd();
    }),
  );

  // A conversation that opens shows its draft, ready to be written to.
  effect(() => {
    const id = currentSessionId();
    untracked(() => {
      stopDictation();
      stopReading();
      forgetReadingError();
      showDraftOf(id, createdHere(id));
      follow(true);
      dropQuoteOffer();
      toDraftEnd();
    });
  });

  // What Hermes writes while the reader is scrolled up marks the jump button, until they are back at the end.
  const written = /^(message|reasoning|tool)\.|^(approval|clarify)\.request$/;
  cleanup(
    onConversationEvent(({ sessionId, event }) => {
      if (!following() && sessionId === currentSessionId() && written.test(event.type)) unseen.set(true);
    }),
  );

  // A quote joined the draft: the composer takes it up.
  effect(() => {
    if (composerFocusAsked()) untracked(toDraftEnd);
  });

  return (
    <View
      class="flex-1"
      onFileDragEnter={() => dragOver.set(true)}
      onFileDragLeave={() => dragOver.set(false)}
      onFileDrop={(e) => {
        dragOver.set(false);
        void attachDropped(e.uris, e.files);
      }}
    >
      {/* The messages pass under the glass composer and fade out over whatever ground shows there, gone before the line
          under it: from inside the composer up to where the last message rests, so they soften before its edge. */}
      <View class="flex-1" style={{ paddingTop: chatShowsMessages() ? 0 : props.topInset, maskImage: bottomFade() }}>
        {/* Under a clear bar, which does not blur them, the messages fade out as they pass under it. */}
        <View class="flex-1" style={{ maskImage: windowGlass() ? `linear-gradient(to bottom, transparent ${props.topInset - 12}px, black ${props.topInset + 4}px)` : undefined }}>
          <If when={chatLoad() !== "loading"} else={<Centered><LoadingSpinner label="Loading the conversation" /></Centered>}>
            <If when={chatLoad() !== "failed"} else={<ConversationFailed />}>
              <If when={chatItems().length} else={<EmptyConversation />}>
                <List
                  ref={list}
                  each={shown()}
                  keyExtractor={(item) => item.id}
                  estimatedItemSize={96}
                  alignment="bottom"
                  class="flex-1"
                  contentClass="px-6 pb-4 pt-6"
                  scrollbarInset={{ top: props.topInset, bottom: dockHeight() }}
                  header={<View style={{ height: props.topInset }} />}
                  // Room under the composer as content, not an inset: on macOS an inset lets a list shorter than the window scroll.
                  footer={<View style={{ height: dockHeight() }} />}
                  maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 48 }}
                  scrollEventThrottle={100}
                  onScrollDragStart={() => (dragging = true)}
                  onScroll={(e) => {
                    if (quoteOffer()) dropQuoteOffer();
                    const atEnd = e.offset.y + e.size.height >= e.contentSize.height - 48;
                    // A mouse wheel reports no drag: a move back is the user's, as the list itself only moves to its end.
                    if (atEnd) follow(true);
                    else if (dragging || e.offset.y < lastOffset) follow(false);
                    lastOffset = e.offset.y;
                  }}
                  onMomentumEnd={() => (dragging = false)}
                  onScrollEnd={() => (dragging = false)}
                >
                  {(item) => <ChatRow item={item} />}
                </List>
              </If>
            </If>
          </If>
        </View>
      </View>

      <View
        class="absolute bottom-0 left-0 right-0 items-center px-6 pb-4"
        style={{ pointerEvents: "box-none" }}
        onLayout={(e) => dockHeight.set(e.bounds.size.height)}
      >
        <View class="w-full max-w-(--column-width) gap-2" style={{ pointerEvents: "box-none" }}>
          <View class="absolute -top-12 left-0 right-0 items-center" style={{ pointerEvents: "box-none" }}>
            <View
              class={`transition duration-240 ease-out motion-reduce:transition-none ${following() ? "scale-60 opacity-0" : "scale-100 opacity-100"}`}
              style={{ pointerEvents: following() ? "none" : "auto" }}
            >
              <IconButton icon="arrow-down" label="Jump to the latest message" variant="floating" badge={unseen()} tooltipPlacement="top" onPress={() => toEnd(true)} />
            </View>
          </View>
          <Each of={openAsks()} key={(ask) => ask.id}>
            {(ask) => <AskCard ask={ask} />}
          </Each>
          <If when={chatPlan().length}>
            <Plan />
          </If>
          <If when={chatError() ?? exportError() ?? attachmentError() ?? dictationError() ?? readingError()}>
            {(error) => <Text class="self-start rounded-md bg-background px-2 py-0.5 text-xs text-destructive">{error()}</Text>}
          </If>
          <PromptInput
            ref={(input) => (composer = input)}
            value={draftText()}
            onChange={(value) => {
              setDraftText(value);
              typed();
              forgetDictationError();
              forgetReadingError();
            }}
            onSubmit={() => void send()}
            placeholder={
              !online() ? "Waiting for the gateway" : readOnly() ? "This scheduled task is still running: reply once it ends" : turnRunning() ? `Message ${chatAgentName()} while it works` : `Message ${chatAgentName()}`
            }
            label="Message"
            suggestion={online() ? chatSuggestion(!!draftText().trim() || draftAttachments().length > 0) : null}
            onDismissSuggestion={dismissChatSuggestion}
            completions={completions()}
            onDismissCompletions={() => completionsClosed.set(true)}
            pasteMaxSize={attachmentMaxBytes}
            onPasteFiles={(e) => {
              refuseTooLarge(e.tooLarge.map((file) => file.name));
              if (e.uris.length || e.files.length) void attachDropped(e.uris, e.files.map((file) => ({ file, name: file.name, type: file.type, size: file.size })));
            }}
            header={
              <If when={draftAttachments().length}>
                <Scroll horizontal scrollbar={false} class="-mb-1 shrink-0">
                  <View class="flex-row gap-1 px-0.5 pt-0.5">
                    <Each of={draftAttachments()} key={(a) => a.id}>
                      {(attachment) => (
                        <AttachmentTile
                          kind={attachment().kind}
                          name={attachment().name}
                          detail={fileSize(attachment().size)}
                          src={attachment().preview}
                          onRemove={() => {
                            removeAttachment(attachment().id);
                            composer?.focus();
                          }}
                          appear
                        />
                      )}
                    </Each>
                  </View>
                </Scroll>
              </If>
            }
            stacked={draftAttachments().length > 0}
            leading={<IconButton icon="plus" label="Attach files" variant="secondary" round tooltipPlacement="top" onPress={() => void pickAttachments()} />}
            trailing={
              <>
                <If when={dictationAvailable()}>
                  <IconButton
                    icon="mic"
                    label={dictating() ? "Stop Dictation" : "Dictate"}
                    shortcut={keymap.label("shift+mod+d")}
                    selected={dictating()}
                    round
                    tooltipPlacement="top"
                    onPress={() => {
                      toggleDictation();
                      composer?.focus();
                    }}
                  />
                </If>
                <If when={working() && canSend()}>
                  <IconButton icon="arrow-up" label="Send" variant="primary" round tooltipPlacement="top" onPress={() => void send()} appear />
                </If>
                <IconButton
                  icon={working() ? "square" : "arrow-up"}
                  swap={["arrow-up", "square"]}
                  label={working() ? "Stop" : "Send"}
                  variant={working() ? "secondary" : "primary"}
                  round
                  tooltipPlacement="top"
                  disabled={!working() && !canSend()}
                  onPress={() => void (working() ? stopTurn() : send())}
                />
              </>
            }
            footer={
              <>
                <If when={profilesShown() && chatProfileOpen()}>
                  <ComposerProfilePicker />
                </If>
                <Workdir />
                <View class="flex-1" />
                <ModelPicker />
                <UsageButton />
              </>
            }
          />
        </View>
      </View>
      <If when={quoteOffer()}>
        <SelectionAction anchor={quoteOffer()!.anchor} label="Quote" icon="text-quote" onPress={quoteOffered} onDismiss={dropQuoteOffer} />
      </If>
      <ModelSwitchDialog />
      <View
        class={`absolute inset-3 items-center justify-center gap-2 rounded-lg border-2 border-dashed border-ring/50 bg-background/85 transition-opacity duration-120 motion-reduce:transition-none ${dragOver() ? "opacity-100" : "opacity-0"}`}
        style={{ pointerEvents: "none" }}
        accessibilityElementsHidden={!dragOver()}
      >
        <Icon name="paperclip" tone="muted" />
        <Text class="text-sm text-muted-foreground">Drop to attach</Text>
      </View>
    </View>
  );
}

/** Hermes' plan for the running turn, above the composer. */
function Plan() {
  const progress = computed(() => planProgress(chatPlan()));
  return (
    <TaskCard
      done={progress().done}
      total={progress().total}
      current={currentTask(chatPlan())?.content ?? null}
      open={chatPlanOpen()}
      onToggle={() => setChatPlanOpen(!chatPlanOpen())}
    >
      <Each of={chatPlan()} key={(task) => task.id}>
        {(task) => <TaskRow content={task().content} state={task().status} depth={task().depth} />}
      </Each>
    </TaskCard>
  );
}

/** A row of the conversation: an item, or the call the model is writing. */
type Row = ShownItem | { kind: "drafting"; id: string; name: string } | { kind: "working"; id: string };

/** Picks the row of an item's kind; a reused cell builds a new row only when the kind changes. */
function ChatRow(props: { item: () => Row }) {
  const kind = computed(() => props.item().kind);
  type Of<K extends Row["kind"]> = () => Extract<Row, { kind: K }>;
  return (
    <View class="w-full max-w-(--column-width) self-center">
      {kind() === "user" ? (
        <UserRow item={props.item as Of<"user">} />
      ) : kind() === "assistant" ? (
        <AssistantRow item={props.item as Of<"assistant">} />
      ) : kind() === "tool" ? (
        <ToolRow item={props.item as Of<"tool">} />
      ) : kind() === "approval" ? (
        <ApprovalRow item={props.item as Of<"approval">} />
      ) : kind() === "clarify" ? (
        <ClarifyRow item={props.item as Of<"clarify">} />
      ) : kind() === "work" ? (
        <WorkRow item={props.item as Of<"work">} />
      ) : kind() === "command" ? (
        <CommandRow item={props.item as Of<"command">} />
      ) : kind() === "working" ? (
        <WorkingRow />
      ) : kind() === "drafting" ? (
        <DraftingRow name={() => (props.item as Of<"drafting">)().name} />
      ) : (
        <NoticeRow item={props.item as Of<"notice">} />
      )}
    </View>
  );
}

function Centered(props: { children: JSX.Element }) {
  return <View class="flex-1 items-center justify-center">{props.children}</View>;
}

function EmptyConversation() {
  return (
    <Centered>
      <View class="max-w-sm items-center gap-2 px-6">
        <If when={skinEmblem()}>
          {(emblem) => (
            <Each of={[emblem()]} key={(shown) => shown.src}>
              {(shown) => (
                <View class="pb-4">
                  <SkinEmblem emblem={shown()} />
                </View>
              )}
            </Each>
          )}
        </If>
        <View class={`items-center gap-2 ${groundPictured() ? "rounded-(--radius-bubble) bg-background/85 px-6 py-5" : ""}`}>
          <Text role="header" class="text-lg font-semibold text-foreground">
            {`What should ${chatAgentName()} do?`}
          </Text>
          <Text class="text-center text-sm text-muted-foreground">
            Write a message below. The conversation is saved on your gateway, like the ones you start from any other Hermes app.
          </Text>
        </View>
      </View>
    </Centered>
  );
}

function ConversationFailed() {
  return (
    <Centered>
      <LoadFailed
        align="center"
        message="This conversation did not load."
        onRetry={() => {
          const id = currentSessionId();
          if (id) void openConversation(id);
        }}
      />
    </Centered>
  );
}

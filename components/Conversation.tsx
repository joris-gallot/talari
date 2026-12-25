// The open conversation: its messages, following the newest while the reader is at the bottom, and the composer.
import type { InputRef, JSX, ListRef, ViewRef } from "nsh";
import { cleanup, computed, effect, List, Scroll, signal, Text, untracked, View } from "nsh";
import { attachmentMaxBytes, fileSize } from "../gateway/attachments";
import { currentTask, planProgress } from "../gateway/tasks";
import { foldTurns, type ShownItem } from "../gateway/transcript";
import {
  chatItems,
  chatLoad,
  chatShowsMessages,
  chatPlan,
  chatPlanOpen,
  chatSendError,
  chatSuggestion,
  createdHere,
  currentSessionId,
  dismissChatSuggestion,
  onConversationEvent,
  onDraftReturned,
  openConversation,
  sendMessage,
  setChatPlanOpen,
  stopTurn,
  turnRunning,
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
import { connectionState } from "../store/connection";
import { allowNotifications } from "../store/notifications";
import { AttachmentTile, Button, Icon, IconButton, PromptInput, SelectionAction, Spinner, TaskCard, TaskRow } from "../ui";
import { ModelPicker, ModelSwitchDialog, UsageButton } from "./ComposerControls";
import { ApprovalRow, AssistantRow, ClarifyRow, dropQuoteOffer, isOpen, NoticeRow, quoteOffer, quoteOffered, ToolRow, UserRow, WorkRow } from "./ChatRows";

/** `topInset`: the height of the bar floating over its top, which the first message rests under; `onScrolledUnder` hears whether messages pass under it. */
export function Conversation(props: { topInset: number; onScrolledUnder: (under: boolean) => void }) {
  const following = signal(true);
  // Hermes wrote while the reader was scrolled up.
  const unseen = signal(false);
  // The composer's height, kept clear under the last message.
  const dockHeight = signal(0);
  const dragOver = signal(false);
  let list: ListRef | undefined;
  let composer: InputRef | undefined;
  let dragging = false;
  let lastOffset = 0;
  // The room kept under the bar, at the content's top: once it moved up past the conversation's top, messages pass
  // under the bar. A short conversation rests at the bottom, its room lower down.
  let spacer: ViewRef | undefined;
  let area: ViewRef | undefined;

  const shown = computed(() => foldTurns(chatItems(), turnRunning(), isOpen));
  const online = () => connectionState().kind === "ready";
  // During a turn too: Hermes reads it in that turn.
  const canSend = () => online() && (!!draftText().trim() || draftAttachments().length > 0);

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

  const send = async () => {
    if (!canSend()) return;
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
      showDraftOf(id, createdHere(id));
      follow(true);
      dropQuoteOffer();
      toDraftEnd();
    });
  });

  const measureUnder = async () => {
    const [room, top] = await Promise.all([spacer?.measure(), area?.measure()]);
    if (!top) return;
    // A room scrolled out of the list's rows is no longer laid out: far down, under the bar.
    props.onScrolledUnder(!room || room.pagePosition.y < top.pagePosition.y - 0.5);
  };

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
      class="flex-1 bg-background"
      onFileDragEnter={() => dragOver.set(true)}
      onFileDragLeave={() => dragOver.set(false)}
      onFileDrop={(e) => {
        dragOver.set(false);
        void attachDropped(e.uris, e.files);
      }}
    >
      <View ref={(view) => (area = view)} class="flex-1" style={{ paddingTop: chatShowsMessages() ? 0 : props.topInset }}>
        <If when={chatLoad() !== "loading"} else={<Centered><Spinner /></Centered>}>
          <If when={chatLoad() !== "failed"} else={<LoadFailed />}>
            <If when={chatItems().length} else={<EmptyConversation />}>
              <List
                ref={list}
                each={shown()}
                keyExtractor={(item) => item.id}
                estimatedItemSize={96}
                alignment="bottom"
                class="flex-1"
                contentClass="px-6 pb-4 pt-6"
                contentInset={{ bottom: dockHeight() }}
                scrollbarInset={{ top: props.topInset, bottom: dockHeight() }}
                header={<View ref={(view) => (spacer = view)} style={{ height: props.topInset }} />}
                maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 48 }}
                scrollEventThrottle={100}
                onScrollDragStart={() => (dragging = true)}
                onScroll={(e) => {
                  void measureUnder();
                  if (quoteOffer()) dropQuoteOffer();
                  // The end is past the content by the room kept under the composer.
                  const atEnd = e.offset.y + e.size.height >= e.contentSize.height + dockHeight() - 48;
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

      <View
        class="absolute bottom-0 left-0 right-0 items-center px-6 pb-4"
        style={{ pointerEvents: "box-none" }}
        onLayout={(e) => dockHeight.set(e.bounds.size.height)}
      >
        {/* The messages pass under the glass composer and fade out at the window's edge. */}
        <View class="absolute bottom-0 left-0 right-0 h-10 bg-linear-to-t from-background from-40% to-transparent" style={{ pointerEvents: "none" }} />
        <View class="w-full max-w-(--column-width) gap-2" style={{ pointerEvents: "box-none" }}>
          <View class="absolute -top-12 left-0 right-0 items-center" style={{ pointerEvents: "box-none" }}>
            <View
              class={`transition duration-240 ease-out motion-reduce:transition-none ${following() ? "scale-60 opacity-0" : "scale-100 opacity-100"}`}
              style={{ pointerEvents: following() ? "none" : "auto" }}
            >
              <IconButton icon="arrow-down" label="Jump to the latest message" variant="floating" badge={unseen()} tooltipPlacement="top" onPress={() => toEnd(true)} />
            </View>
          </View>
          <If when={chatPlan().length}>
            <Plan />
          </If>
          <If when={chatSendError() ?? attachmentError()}>
            <Text class="self-start rounded-md bg-background px-2 py-0.5 text-xs text-destructive">{chatSendError() ?? attachmentError()}</Text>
          </If>
          <PromptInput
            ref={(input) => (composer = input)}
            value={draftText()}
            onChange={setDraftText}
            onSubmit={() => void send()}
            placeholder={!online() ? "Waiting for the gateway" : turnRunning() ? "Message Hermes while it works" : "Message Hermes"}
            label="Message"
            suggestion={online() ? chatSuggestion(!!draftText().trim() || draftAttachments().length > 0) : null}
            onDismissSuggestion={dismissChatSuggestion}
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
            actions={
              <>
                <IconButton icon="paperclip" label="Attach files" tooltipPlacement="top" onPress={() => void pickAttachments()} />
                <ModelPicker />
                <View class="flex-1" />
                <UsageButton />
                <If when={turnRunning() && canSend()}>
                  <IconButton icon="arrow-up" label="Send" variant="primary" tooltipPlacement="top" onPress={() => void send()} appear />
                </If>
                <IconButton
                  icon={turnRunning() ? "square" : "arrow-up"}
                  swap={["arrow-up", "square"]}
                  label={turnRunning() ? "Stop" : "Send"}
                  variant={turnRunning() ? "secondary" : "primary"}
                  tooltipPlacement="top"
                  disabled={!turnRunning() && !canSend()}
                  onPress={() => void (turnRunning() ? stopTurn() : send())}
                />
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

/** Picks the row of an item's kind; a reused cell builds a new row only when the kind changes. */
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

function ChatRow(props: { item: () => ShownItem }) {
  const kind = computed(() => props.item().kind);
  type Of<K extends ShownItem["kind"]> = () => Extract<ShownItem, { kind: K }>;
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
        <Text role="header" class="text-lg font-semibold text-foreground">
          What should Hermes do?
        </Text>
        <Text class="text-center text-sm text-muted-foreground">
          Write a message below. The conversation is saved on your gateway, like the ones you start from any other Hermes app.
        </Text>
      </View>
    </Centered>
  );
}

function LoadFailed() {
  return (
    <Centered>
      <View class="items-center gap-2">
        <Text class="text-sm text-muted-foreground">This conversation did not load.</Text>
        <Button
          label="Try again"
          size="sm"
          variant="outline"
          onPress={() => {
            const id = currentSessionId();
            if (id) void openConversation(id);
          }}
        />
      </View>
    </Centered>
  );
}

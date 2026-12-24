// The open conversation: its messages, following the newest while the reader is at the bottom, and the composer.
import type { InputRef, JSX, ListRef } from "nsh";
import { computed, effect, List, signal, Text, View } from "nsh";
import { foldTurns, type ShownItem } from "../gateway/transcript";
import { chatItems, chatLoad, chatSendError, currentSessionId, openConversation, sendMessage, stopTurn, turnRunning } from "../store/chat";
import { connectionState } from "../store/connection";
import { Button, IconButton, PromptInput, Spinner } from "../ui";
import { ModelPicker, ModelSwitchDialog, UsageButton } from "./ComposerControls";
import { ApprovalRow, AssistantRow, ClarifyRow, isOpen, NoticeRow, ToolRow, UserRow, WorkRow } from "./ChatRows";

export function Conversation() {
  const draft = signal("");
  const following = signal(true);
  let list: ListRef | undefined;
  let composer: InputRef | undefined;
  let dragging = false;

  const shown = computed(() => foldTurns(chatItems(), turnRunning(), isOpen));
  const online = () => connectionState().kind === "ready";
  const canSend = () => online() && !!draft().trim() && !turnRunning();

  const toEnd = (animated: boolean) => {
    following.set(true);
    list?.scrollToEnd({ animated });
  };

  const send = async () => {
    if (!canSend()) return;
    const text = draft();
    draft.set("");
    toEnd(true);
    if (!(await sendMessage(text))) draft.set(text);
  };

  // A conversation that opens is ready to be written to.
  effect(() => {
    currentSessionId();
    composer?.focus();
  });

  return (
    <View class="flex-1 bg-background">
      <View class="flex-1">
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
                maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 48 }}
                scrollEventThrottle={100}
                onScrollDragStart={() => (dragging = true)}
                onScroll={(e) => {
                  if (dragging) following.set(e.offset.y + e.size.height >= e.contentSize.height - 48);
                }}
                onMomentumEnd={() => (dragging = false)}
                onScrollEnd={() => (dragging = false)}
              >
                {(item) => <ChatRow item={item} />}
              </List>
            </If>
          </If>
        </If>
        <View
          class={`absolute bottom-3 right-6 transition-opacity duration-240 motion-reduce:transition-none ${following() ? "opacity-0" : "opacity-100"}`}
          style={{ pointerEvents: following() ? "none" : "auto" }}
        >
          <IconButton icon="arrow-down" label="Jump to the latest message" variant="outline" tooltipPlacement="top" onPress={() => toEnd(true)} class="bg-background" />
        </View>
      </View>

      <View class="items-center px-6 pb-4 pt-2">
        <View class="w-full max-w-(--column-width) gap-2">
          <If when={chatSendError()}>
            <Text class="px-1 text-xs text-destructive">{chatSendError()}</Text>
          </If>
          <PromptInput
            ref={(input) => (composer = input)}
            value={draft()}
            onChange={draft.set}
            onSubmit={() => void send()}
            placeholder={online() ? "Message Hermes" : "Waiting for the gateway"}
            label="Message"
            actions={
              <>
                <ModelPicker />
                <View class="flex-1" />
                <UsageButton />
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
      <ModelSwitchDialog />
    </View>
  );
}

/** Picks the row of an item's kind; a reused cell builds a new row only when the kind changes. */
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

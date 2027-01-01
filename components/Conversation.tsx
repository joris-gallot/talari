// The open conversation: its messages, following the newest while the reader is at the bottom, over the composer.
import type { JSX, ListRef } from "nsh";
import { cleanup, computed, effect, List, signal, Text, untracked, View } from "nsh";
import { foldTurns, type ShownItem } from "../gateway/transcript";
import {
  chatAgent,
  chatConnecting,
  chatDrafting,
  chatItems,
  chatLoad,
  chatOnline,
  chatShowsMessages,
  chatWait,
  chatWorksUnseen,
  currentConversation,
  currentSessionId,
  openConversation,
  turnRunning,
} from "../store/chat";
import { attachDropped, writeIntoDraft } from "../store/composer";
import { currentPreferences } from "../store/settings";
import { checkSkinSkill, installSkinSkill, skinSkill } from "../store/tools";
import { groundPictured, skinEmblem, windowGlass } from "../store/backdrop";
import { onConversationEvent } from "../store/following";
import { dropQuoteOffer, isOpen, quoteOffer, quoteOffered } from "../store/thread";
import { Button, Icon, IconButton, keptOf, LoadFailed, LoadingSpinner, SelectionAction } from "../ui";
import { Composer } from "./Composer";
import { ConnectionCard } from "./ConnectionCard";
import { SkinEmblem } from "./SkinEmblem";
import { chatAgentName } from "./ProfilePickers";
import { ApprovalRow, AssistantRow, ClarifyRow, CommandRow, DraftingRow, NoticeRow, ReviewRow, ToolRow, UserRow, WorkingRow, WorkRow } from "./ChatRows";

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
  let dragging = false;
  let lastOffset = 0;

  // The call the model is writing stands last, as a row of its own until it starts; else a turn working out of sight,
  // or waiting on its model, says so.
  const shown = computed((): Row[] => {
    const rows = foldTurns(chatItems(), turnRunning(), isOpen);
    const drafting = chatDrafting();
    if (drafting) return [...rows, { kind: "drafting", id: "drafting", name: drafting }];
    return chatWorksUnseen() || chatWait() ? [...rows, { kind: "working", id: "working" }] : rows;
  });
  const follow = (on: boolean) => {
    following.set(on);
    if (on) unseen.set(false);
  };

  const toEnd = (animated: boolean) => {
    follow(true);
    list?.scrollToEnd({ animated });
  };

  // A conversation that opens shows from its end.
  effect(() => {
    void currentSessionId();
    untracked(() => follow(true));
  });

  // What Hermes writes while the reader is scrolled up marks the jump button, until they are back at the end.
  const written = /^(message|reasoning|tool)\.|^(approval|clarify|connection)\.request$/;
  cleanup(
    onConversationEvent(({ sessionId, event }) => {
      if (!following() && sessionId === currentSessionId() && written.test(event.type)) unseen.set(true);
    }),
  );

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
          <Composer onSend={() => toEnd(true)} />
        </View>
      </View>
      <If when={quoteOffer()}>
        <SelectionAction anchor={quoteOffer()!.anchor} label="Quote" icon="text-quote" onPress={quoteOffered} onDismiss={dropQuoteOffer} />
      </If>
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

/** A row of the conversation: an item, or the call the model is writing. */
type Row = ShownItem | { kind: "drafting"; id: string; name: string } | { kind: "working"; id: string };

type Of<K extends Row["kind"]> = () => Extract<Row, { kind: K }>;

// The row each kind of item shows as.
const rowViews: { [K in Row["kind"]]: (item: Of<K>) => JSX.Element } = {
  user: (item) => <UserRow item={item} />,
  assistant: (item) => <AssistantRow item={item} />,
  tool: (item) => <ToolRow item={item} />,
  approval: (item) => <ApprovalRow item={item} />,
  clarify: (item) => <ClarifyRow item={item} />,
  connection: (item) => (
    <View class="py-2">
      <ConnectionCard operation={() => item().operation} />
    </View>
  ),
  work: (item) => <WorkRow item={item} />,
  command: (item) => <CommandRow item={item} />,
  working: () => <WorkingRow />,
  drafting: (item) => <DraftingRow name={() => item().name} />,
  notice: (item) => <NoticeRow item={item} />,
  review: (item) => <ReviewRow item={item} />,
};

const rowOf = <K extends Row["kind"]>(kind: K, item: () => Row) => (rowViews[kind] as (item: Of<K>) => JSX.Element)(keptOf(item, kind));

/** Picks the row of an item's kind; a reused cell builds a new row only when the kind changes. */
function ChatRow(props: { item: () => Row }) {
  const kind = computed(() => props.item().kind);
  return (
    <View class="w-full max-w-(--column-width) self-center">
      {rowOf(kind(), props.item)}
    </View>
  );
}

function Centered(props: { children: JSX.Element }) {
  return <View class="flex-1 items-center justify-center">{props.children}</View>;
}

function EmptyConversation() {
  // Until its gateway answers, the agent and its name are not known yet.
  const connecting = computed(() => chatConnecting());
  return (
    <If when={!connecting()} else={<Centered><LoadingSpinner label="Connecting" /></Centered>}>
      <AskAgent />
    </If>
  );
}

function AskAgent() {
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
          <SkinPrompt />
        </View>
      </View>
    </Centered>
  );
}

/** Asks the agent for a skin, its Talari Skins skill installed first when it lacks it, until a reply's skin was kept once. */
function SkinPrompt() {
  effect(() => {
    const agent = chatAgent();
    if (chatOnline()) untracked(() => void checkSkinSkill(agent));
  });
  const skill = () => skinSkill(chatAgent());
  const known = () => {
    const standing = skill()?.standing;
    return standing === "missing" || standing === "outdated" || standing === "current";
  };
  const line = () => {
    const now = skill();
    if (now?.error) return { text: now.error, error: true };
    return now?.standing === "missing" ? { text: `Installs the Talari Skins skill on ${chatAgentName()} first.`, error: false } : null;
  };
  const ask = async () => {
    const agent = chatAgent();
    if (skill()?.standing === "missing") await installSkinSkill(agent);
    if (skinSkill(agent)?.standing === "missing") return;
    writeIntoDraft("Make me a Talari skin: ");
  };
  return (
    <If when={!currentPreferences().skinFromReply && known()}>
      <View class="items-center gap-1 pt-2">
        <Button label={`Ask ${chatAgentName()} for a Skin`} icon="palette" size="sm" variant="ghost" loading={!!skill()?.installing} onPress={() => void ask()} />
        <If when={line()}>
          {(shown) => <Text class={`text-center text-xs ${shown().error ? "text-destructive" : "text-muted-foreground"}`}>{shown().text}</Text>}
        </If>
      </View>
    </If>
  );
}

function ConversationFailed() {
  return (
    <Centered>
      <LoadFailed
        align="center"
        message="This conversation did not load."
        onRetry={() => {
          const open = currentConversation();
          if (open) void openConversation(open);
        }}
      />
    </Centered>
  );
}

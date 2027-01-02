// The conversations of the gateway, grouped by when they were last active, the runs of its scheduled tasks above
// them, and the search over all of them.
import type { ListedSession } from "../gateway/sessions";
import { cleanup, computed, type JSX, List, signal, Text, untracked, View } from "nsh";
import { ageLabel, lastActive, resultRows, sessionGroupLabel, sessionTitle, type SidebarRow, sidebarRows } from "../gateway/sessions";
import type { InboxRun } from "../gateway/inbox";
import { type Activity, conversationActivity } from "../store/activity";
import { currentSessionId, openConversation } from "../store/chat";
import { inboxOpen, inboxRuns, inboxShowingAll, setInboxRead, showAllInbox, toggleInbox } from "../store/inbox";
import {
  allSessions,
  archiveSession,
  archivedCount,
  archivedListState,
  archivedSectionOpen,
  archivedSessions,
  archiveToUndo,
  dismissSessionError,
  hasMoreSessions,
  loadMoreSessions,
  loadingMoreSessions,
  listScope,
  pinnedSessions,
  refreshArchived,
  refreshSessions,
  searchQuery,
  searchResults,
  sessionActionError,
  sessionListState,
  sessionSearchState,
  setSearchQuery,
  toggleArchivedSection,
  unarchiveSession,
  undoArchive,
} from "../store/sessions";
import { profilesShown } from "../store/profiles";
import { shortcutLabelOf } from "../store/shortcuts";
import { openSettings } from "../store/settings";
import { provideSearchField } from "../store/workspace";
import {
  Button,
  ContextMenu,
  IconButton,
  ListItem,
  ListSection,
  ListSkeleton,
  LoadFailed,
  type RowStatus,
  type SelectionEntry,
  LoadingSpinner,
  MenuItem,
  keptOf,
  SearchField,
} from "../ui";
import { type ConversationCommands, ConversationMenuItems } from "./ConversationActions";
import { ProfileFilter, RowAvatar } from "./ProfilePickers";

// The selection fill sweeps in from the previous row's side when it is this many rows away at most; else it fades in.
const slideRows = 4;

export function Sidebar(props: { commands: ConversationCommands }) {
  // Groups are relative to the day: read the clock again every minute.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 60_000);
  cleanup(() => clearInterval(tick));
  const searching = computed(() => !!searchQuery().trim());
  const list = computed(() =>
    searching()
      ? resultRows(searchResults())
      : sidebarRows({
          sessions: allSessions(),
          pinned: pinnedSessions(),
          now: now(),
          inbox: { runs: inboxRuns(), only: listScope(), open: inboxOpen(), all: inboxShowingAll() },
          archived: hasMoreSessions() || !archivedCount() ? null : { open: archivedSectionOpen(), state: archivedListState(), sessions: archivedSessions() },
        }),
  );
  let releaseSearch: (() => void) | undefined;
  cleanup(() => releaseSearch?.());
  // The last change of the open conversation: the row it went to, and where that row's fill comes from.
  let previous: string | null = untracked(currentSessionId);
  const selectionEntry = computed<(SelectionEntry & { to: string }) | null>(() => {
    const to = currentSessionId();
    const from = previous;
    previous = to;
    if (!to) return null;
    const rows = untracked(list);
    const toIndex = rows.findIndex((row) => row.kind === "session" && row.id === to);
    const fromIndex = from ? rows.findIndex((row) => row.kind === "session" && row.id === from) : -1;
    const near = toIndex >= 0 && fromIndex >= 0 && fromIndex !== toIndex && Math.abs(fromIndex - toIndex) <= slideRows;
    return { to, from: near ? (fromIndex < toIndex ? -1 : 1) : null, played: from === to };
  });

  return (
    <View class="flex-1 pt-3">
      <If when={profilesShown()}>
        <View class="px-2 pb-2">
          <ProfileFilter />
        </View>
      </If>
      <View class="px-2 pb-2">
        <SearchField
          surface="chrome"
          ref={(input) => {
            releaseSearch?.();
            releaseSearch = provideSearchField(() => input.focus());
          }}
          value={searchQuery()}
          onChange={setSearchQuery}
          label="Search conversations"
          placeholder={shortcutLabelOf("searchConversations") ? `Search  ${shortcutLabelOf("searchConversations")}` : "Search"}
          busy={sessionSearchState() === "searching"}
        />
      </View>
      <If when={sessionActionError()}>
        <View class="mx-2 mb-1 flex-row items-start gap-1 rounded-md bg-destructive/10 py-1 pl-2.5 pr-1" accessibilityLiveRegion="polite">
          <Text class="flex-1 py-0.5 text-xs text-destructive">{sessionActionError()}</Text>
          <IconButton icon="x" label="Dismiss" size="sm" onPress={dismissSessionError} />
        </View>
      </If>
      <View class="flex-1">
        <If when={sessionListState() !== "loading" || searching()} else={<ListSkeleton label="Loading conversations" avatars={profilesShown()} />}>
          <If when={sessionListState() !== "failed" || searching()} else={<ListFailed />}>
            <If when={searching() && sessionSearchState() === "failed"}>
              <Text class="px-4 pb-1 text-xs text-muted-foreground">The gateway's search failed: only the loaded conversations are shown.</Text>
            </If>
            <If when={list().length} else={<EmptyList searching={searching()} />}>
              <List
                each={list()}
                keyExtractor={(row) => row.id}
                estimatedItemSize={36}
                testID="session-list"
                class="flex-1"
                contentClass="px-2 pb-3"
                fadingEdgeLength={12}
                onLoadMore={() => void loadMoreSessions()}
                footer={
                  <If when={!searching() && loadingMoreSessions()}>
                    <View class="items-center py-2">
                      <LoadingSpinner label="Loading more conversations" size="sm" />
                    </View>
                  </If>
                }
              >
                {(row) => {
                  const kind = computed(() => row().kind);
                  const session = keptOf(row, "session");
                  const group = keptOf(row, "group");
                  const run = keptOf(row, "run");
                  const inbox = keptOf(row, "inbox");
                  const more = keptOf(row, "inbox-more");
                  const archivedStatus = keptOf(row, "archived-status");
                  const views: Record<SidebarRow["kind"], () => JSX.Element> = {
                    session: () => (
                      <SessionRow
                        session={() => session().session}
                        snippet={() => session().snippet}
                        markArchived={() => session().markArchived}
                        now={now}
                        selectionEntry={selectionEntry}
                        commands={props.commands}
                      />
                    ),
                    group: () => (
                      <Text role="header" class="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">
                        {sessionGroupLabel[group().group]}
                      </Text>
                    ),
                    run: () => <RunRow run={() => run().run} now={now} />,
                    inbox: () => (
                      <ListSection
                        label="Inbox"
                        count={inbox().count}
                        unread={inbox().unread}
                        open={inboxOpen()}
                        onToggle={toggleInbox}
                        testID="inbox-section"
                      />
                    ),
                    "inbox-more": () => (
                      <View class="items-start px-1">
                        <Button label={`Show ${more().count} More`} variant="ghost" size="sm" onPress={showAllInbox} />
                      </View>
                    ),
                    archived: () => (
                      <ListSection label="Archived" count={archivedCount()} open={archivedSectionOpen()} onToggle={toggleArchivedSection} testID="archived-section" />
                    ),
                    "archived-status": () => <ArchivedStatus failed={archivedStatus().failed} />,
                  };
                  // In a View: a cell's content follows its row's kind only as a child expression.
                  return <View>{views[kind()]()}</View>;
                }}
              </List>
            </If>
          </If>
        </If>
      </View>
      <If when={archiveToUndo()}>
        {(session) => (
          <View
            class="mx-2 mb-2 flex-row items-center gap-2 rounded-md border border-border bg-popover py-1 pl-2.5 pr-1 shadow-sm"
            accessibilityLiveRegion="polite"
            testID="undo-archive"
          >
            <Text class="flex-1 text-xs text-popover-foreground" style={{ numberOfLines: 1 }}>
              {`Archived “${sessionTitle(session())}”`}
            </Text>
            <Button label="Undo" variant="ghost" size="sm" onPress={undoArchive} />
          </View>
        )}
      </If>
      <View class="flex-row items-center border-t border-sidebar-border p-2">
        <Button label="Settings" icon="settings" variant="ghost" size="sm" block onPress={() => openSettings()} />
      </View>
    </View>
  );
}

function SessionRow(props: {
  session: () => ListedSession;
  snippet: () => string | null;
  markArchived: () => boolean;
  now: () => number;
  selectionEntry: () => (SelectionEntry & { to: string }) | null;
  commands: ConversationCommands;
}) {
  return (
    <ContextMenu
      trigger={
        <ListItem
          title={sessionTitle(props.session())}
          leading={<RowAvatar agent={props.session().agent} />}
          subtitle={[props.markArchived() ? "Archived" : null, props.snippet()].filter(Boolean).join(" · ") || undefined}
          trailing={ageLabel(lastActive(props.session()), props.now())}
          status={rowStatus[shownActivity(props.session())]}
          statusLabel={activityLabel[shownActivity(props.session())]}
          action={
            props.session().archived
              ? { icon: "archive-restore", label: "Unarchive", onPress: () => void unarchiveSession(props.session()) }
              : { icon: "archive", label: "Archive", onPress: () => void archiveSession(props.session()) }
          }
          selected={currentSessionId() === props.session().id}
          selectionEntry={props.selectionEntry()?.to === props.session().id ? props.selectionEntry() : null}
          onPress={() => void openConversation({ id: props.session().id, agent: props.session().agent })}
          testID={`session-${props.session().id}`}
        />
      }
    >
      <ConversationMenuItems session={props.session} commands={props.commands} />
    </ContextMenu>
  );
}

/** A scheduled task's run: its task, its first words, and its age, or a spinner while it runs, or a dot while unread. */
function RunRow(props: { run: () => InboxRun; now: () => number }) {
  const state = () => (props.run().running ? "running" : props.run().unread ? "unread" : "read");
  return (
    <ContextMenu
      trigger={
        <ListItem
          title={props.run().jobName}
          leading={<RowAvatar agent={props.run().agent} />}
          subtitle={props.run().preview || undefined}
          trailing={ageLabel(props.run().deliveredAt, props.now())}
          status={runStatus[state()]}
          statusLabel={runLabel[state()]}
          selected={currentSessionId() === props.run().sessionId}
          onPress={() => void openConversation({ id: props.run().sessionId, agent: props.run().agent })}
          testID={`run-${props.run().sessionId}`}
        />
      }
    >
      <If
        when={props.run().unread}
        else={<MenuItem icon="mail" label="Mark as Unread" onSelect={() => void setInboxRead(props.run(), false)} />}
      >
        <MenuItem icon="mail-open" label="Mark as Read" onSelect={() => void setInboxRead(props.run(), true)} />
      </If>
    </ContextMenu>
  );
}

type RunState = "running" | "unread" | "read";

const runStatus: Record<RunState, RowStatus | null> = { running: "busy", unread: "unread", read: null };

const runLabel: Record<RunState, string | undefined> = { running: "running", unread: "unread", read: undefined };

/** What a row shows: what its conversation does here, else whether the gateway holds it unread. */
const shownActivity = (session: ListedSession): Activity | "unread" | "none" => conversationActivity(session.id) ?? (session.unread ? "unread" : "none");

const rowStatus: Record<Activity | "unread" | "none", RowStatus | null> = {
  running: "busy",
  waiting: "waiting",
  done: "done",
  failed: "failed",
  unread: "done",
  none: null,
};

const activityLabel: Record<Activity | "unread" | "none", string | undefined> = {
  running: "working",
  waiting: "waiting for you",
  done: "replied",
  failed: "failed",
  unread: "unread",
  none: undefined,
};

function ArchivedStatus(props: { failed: boolean }) {
  return (
    <If when={props.failed} else={<View class="items-center py-2"><LoadingSpinner label="Loading archived conversations" size="sm" /></View>}>
      <View class="px-2.5 py-2">
        <LoadFailed message="The archived conversations did not load." onRetry={() => void refreshArchived()} />
      </View>
    </If>
  );
}

function EmptyList(props: { searching: boolean }) {
  const text = () => {
    if (props.searching) return sessionSearchState() === "searching" ? "Searching…" : "No conversations match.";
    return sessionListState() === "idle" ? "Not connected: the conversations show once the gateway answers." : "No conversations yet.";
  };
  return <Text class="px-4 py-3 text-sm text-muted-foreground">{text()}</Text>;
}

function ListFailed() {
  return (
    <View class="px-4 py-3">
      <LoadFailed message="The conversations did not load." onRetry={() => void refreshSessions()} />
    </View>
  );
}

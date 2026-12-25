// The conversations of the gateway, grouped by when they were last active, and the search over all of them.
import { cleanup, computed, keymap, List, signal, Text, untracked, View } from "nsh";
import { modelName } from "../gateway/models";
import { profileInitial, profileLabel } from "../gateway/profiles";
import type { SessionSummary } from "../gateway/protocol";
import { type Activity, conversationActivity } from "../store/activity";
import { currentSessionId, newConversation, openConversation } from "../store/chat";
import {
  ageLabel,
  allSessions,
  archiveSession,
  archivedCount,
  archivedListState,
  archivedSectionOpen,
  archivedSessions,
  archiveToUndo,
  dismissSessionError,
  hasMoreSessions,
  lastActive,
  loadMoreSessions,
  loadingMoreSessions,
  refreshArchived,
  refreshSessions,
  type SearchResult,
  searchQuery,
  searchResults,
  type SessionGroup,
  sessionActionError,
  sessionGroup,
  sessionGroupLabel,
  sessionListState,
  sessionSearchState,
  sessionTitle,
  setSearchQuery,
  toggleArchivedSection,
  unarchiveSession,
  undoArchive,
} from "../store/sessions";
import { currentProfile, loadProfiles, pickProfile, profileAvatar, profileList, profilesShown, profileSwitching } from "../store/profiles";
import { openSettings } from "../store/settings";
import { provideSearchField } from "../store/workspace";
import {
  Button,
  ContextMenu,
  IconButton,
  ListItem,
  ListSection,
  ProfileMenu,
  type ProfileMenuItem,
  type RowStatus,
  type SelectionEntry,
  SearchField,
  Spinner,
  WindowBar,
} from "../ui";
import { ConversationMenuItems } from "./ConversationActions";

type SessionRowData = { kind: "session"; id: string; session: SessionSummary; snippet: string | null; markArchived: boolean };

// The selection fill sweeps in from the previous row's side when it is this many rows away at most; else it fades in.
const slideRows = 4;

type Row =
  | { kind: "group"; id: string; group: SessionGroup }
  | SessionRowData
  | { kind: "archived"; id: string }
  | { kind: "archived-status"; id: string; failed: boolean };

/** The list's rows: a header before each date group, then its conversations, then the Archived section. */
function groupedRows(sessions: readonly SessionSummary[], now: number): Row[] {
  const out: Row[] = [];
  let previous: SessionGroup | null = null;
  for (const session of sessions) {
    const group = sessionGroup(session, now);
    if (group !== previous) out.push({ kind: "group", id: `group:${group}`, group });
    previous = group;
    out.push({ kind: "session", id: session.id, session, snippet: null, markArchived: false });
  }
  return [...out, ...archivedRows(sessions)];
}

/** The Archived section, once every listed conversation is loaded: its header, and its rows while open. */
function archivedRows(listed: readonly SessionSummary[]): Row[] {
  if (hasMoreSessions() || !archivedCount()) return [];
  const out: Row[] = [{ kind: "archived", id: "section:archived" }];
  if (!archivedSectionOpen()) return out;
  const state = archivedListState();
  if (state !== "ready") return [...out, { kind: "archived-status", id: "section:archived-status", failed: state === "failed" }];
  const ids = new Set(listed.map((s) => s.id));
  for (const session of archivedSessions()) {
    if (!ids.has(session.id)) out.push({ kind: "session", id: session.id, session, snippet: null, markArchived: false });
  }
  return out;
}

/** Search results stay in their rank, with no date groups; archived ones say so. */
function resultRows(results: readonly SearchResult[]): Row[] {
  return results.map((result) => ({
    kind: "session",
    id: result.session.id,
    session: result.session,
    snippet: result.snippet,
    markArchived: !!result.session.archived,
  }));
}

export function Sidebar(props: { onHide: () => void; onRename: (session: SessionSummary) => void }) {
  // Groups are relative to the day: read the clock again every minute.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 60_000);
  cleanup(() => clearInterval(tick));
  const searching = computed(() => !!searchQuery().trim());
  const list = computed(() => (searching() ? resultRows(searchResults()) : groupedRows(allSessions(), now())));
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
    <View class="flex-1">
      <WindowBar surface="sidebar">
        <View class="flex-1" />
        <IconButton icon="panel-left" label="Hide sidebar" shortcut={keymap.label("mod+b")} onPress={props.onHide} />
        <IconButton icon="plus" label="New conversation" shortcut={keymap.label("mod+n")} onPress={newConversation} />
      </WindowBar>
      <If when={profilesShown()}>
        <View class="px-2 pb-2">
          <ProfilePicker />
        </View>
      </If>
      <View class="px-2 pb-2">
        <SearchField
          ref={(input) => {
            releaseSearch?.();
            releaseSearch = provideSearchField(() => input.focus());
          }}
          value={searchQuery()}
          onChange={setSearchQuery}
          label="Search conversations"
          placeholder={`Search  ${keymap.label("mod+k")}`}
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
        <If when={sessionListState() !== "loading" || searching()} else={<View class="items-center p-6"><Spinner /></View>}>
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
                fadingEdgeLength={{ start: 12 }}
                onLoadMore={() => void loadMoreSessions()}
                footer={
                  <If when={!searching() && loadingMoreSessions()}>
                    <View class="items-center py-2">
                      <Spinner size="sm" />
                    </View>
                  </If>
                }
              >
                {(row) => {
                  const kind = computed(() => row().kind);
                  const data = () => row() as SessionRowData;
                  return (
                    <If
                      when={kind() === "session"}
                      else={
                        <If
                          when={kind() === "group"}
                          else={
                            <If when={kind() === "archived"} else={<ArchivedStatus failed={(row() as Extract<Row, { kind: "archived-status" }>).failed} />}>
                              <ListSection
                                label="Archived"
                                count={archivedCount()}
                                open={archivedSectionOpen()}
                                onToggle={toggleArchivedSection}
                                testID="archived-section"
                              />
                            </If>
                          }
                        >
                          <Text role="header" class="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">
                            {sessionGroupLabel[(row() as Extract<Row, { kind: "group" }>).group]}
                          </Text>
                        </If>
                      }
                    >
                      <SessionRow
                        session={() => data().session}
                        snippet={() => data().snippet}
                        markArchived={() => data().markArchived}
                        now={now}
                        selectionEntry={selectionEntry}
                        onRename={props.onRename}
                      />
                    </If>
                  );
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

/** The profile the window works with, when the gateway has more than one. */
function ProfilePicker() {
  const items = computed<ProfileMenuItem[]>(() =>
    profileList().map((row) => ({
      id: row.name,
      label: profileLabel(row),
      initial: profileInitial(row),
      avatar: profileAvatar(row.name),
      model: row.model ? modelName(row.model) : null,
      provider: row.provider ?? null,
    })),
  );
  return (
    <ProfileMenu
      items={items()}
      value={currentProfile()}
      busy={profileSwitching()}
      onSelect={pickProfile}
      onOpen={() => void loadProfiles()}
      testID="profile-picker"
    />
  );
}

function SessionRow(props: {
  session: () => SessionSummary;
  snippet: () => string | null;
  markArchived: () => boolean;
  now: () => number;
  selectionEntry: () => (SelectionEntry & { to: string }) | null;
  onRename: (session: SessionSummary) => void;
}) {
  return (
    <ContextMenu
      trigger={
        <ListItem
          title={sessionTitle(props.session())}
          subtitle={[props.markArchived() ? "Archived" : null, props.snippet()].filter(Boolean).join(" · ") || undefined}
          trailing={ageLabel(lastActive(props.session()), props.now())}
          status={rowStatus[conversationActivity(props.session().id) ?? "none"]}
          statusLabel={activityLabel[conversationActivity(props.session().id) ?? "none"]}
          action={
            props.session().archived
              ? { icon: "archive-restore", label: "Unarchive", onPress: () => void unarchiveSession(props.session()) }
              : { icon: "archive", label: "Archive", onPress: () => void archiveSession(props.session()) }
          }
          selected={currentSessionId() === props.session().id}
          selectionEntry={props.selectionEntry()?.to === props.session().id ? props.selectionEntry() : null}
          onPress={() => void openConversation(props.session().id)}
          testID={`session-${props.session().id}`}
        />
      }
    >
      <ConversationMenuItems session={props.session} onRename={props.onRename} />
    </ContextMenu>
  );
}

const rowStatus: Record<Activity | "none", RowStatus | null> = {
  running: "busy",
  waiting: "waiting",
  done: "done",
  failed: "failed",
  none: null,
};

const activityLabel: Record<Activity | "none", string | undefined> = {
  running: "working",
  waiting: "waiting for you",
  done: "replied",
  failed: "failed",
  none: undefined,
};

function ArchivedStatus(props: { failed: boolean }) {
  return (
    <If when={props.failed} else={<View class="items-center py-2"><Spinner size="sm" /></View>}>
      <View class="items-start gap-2 px-2.5 py-2">
        <Text class="text-xs text-muted-foreground">The archived conversations did not load.</Text>
        <Button label="Try again" size="sm" variant="outline" onPress={() => void refreshArchived()} />
      </View>
    </If>
  );
}

function EmptyList(props: { searching: boolean }) {
  return (
    <Text class="px-4 py-3 text-sm text-muted-foreground">
      {props.searching ? (sessionSearchState() === "searching" ? "Searching…" : "No conversations match.") : "No conversations yet."}
    </Text>
  );
}

function ListFailed() {
  return (
    <View class="items-start gap-2 px-4 py-3">
      <Text class="text-sm text-muted-foreground">The conversations did not load.</Text>
      <Button label="Try again" size="sm" variant="outline" onPress={() => void refreshSessions()} />
    </View>
  );
}

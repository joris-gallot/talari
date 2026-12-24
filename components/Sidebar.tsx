// The conversations of the gateway, grouped by when they were last active, and the search over all of them.
import { cleanup, computed, type InputRef, keymap, List, signal, Text, View } from "nsh";
import type { SessionSummary } from "../gateway/protocol";
import { currentSessionId, newConversation, openConversation } from "../store/chat";
import { disconnect } from "../store/connection";
import {
  ageLabel,
  allSessions,
  dismissSessionError,
  lastActive,
  loadMoreSessions,
  loadingMoreSessions,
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
} from "../store/sessions";
import { Button, ContextMenu, IconButton, ListItem, SearchField, Spinner, WindowBar } from "../ui";
import { ConversationMenuItems } from "./ConversationActions";

type Row =
  | { kind: "group"; id: string; group: SessionGroup }
  | { kind: "session"; id: string; session: SessionSummary; snippet: string | null };

/** The list's rows: a header before each date group, then its conversations. */
function groupedRows(sessions: readonly SessionSummary[], now: number): Row[] {
  const out: Row[] = [];
  let previous: SessionGroup | null = null;
  for (const session of sessions) {
    const group = sessionGroup(session, now);
    if (group !== previous) out.push({ kind: "group", id: `group:${group}`, group });
    previous = group;
    out.push({ kind: "session", id: session.id, session, snippet: null });
  }
  return out;
}

/** Search results stay in their rank, with no date groups. */
function resultRows(results: readonly SearchResult[]): Row[] {
  return results.map((result) => ({ kind: "session", id: result.session.id, session: result.session, snippet: result.snippet }));
}

export function Sidebar(props: { onHide: () => void; onRename: (session: SessionSummary) => void }) {
  // Groups are relative to the day: read the clock again every minute.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 60_000);
  cleanup(() => clearInterval(tick));
  const searching = computed(() => !!searchQuery().trim());
  const list = computed(() => (searching() ? resultRows(searchResults()) : groupedRows(allSessions(), now())));
  let searchInput: InputRef | undefined;
  keymap.bind("mod+k", () => searchInput?.focus());

  return (
    <View class="w-(--sidebar-width) border-r border-sidebar-border bg-sidebar">
      <WindowBar surface="sidebar">
        <View class="flex-1" />
        <IconButton icon="panel-left" label="Hide sidebar" shortcut={keymap.label("mod+b")} onPress={props.onHide} />
        <IconButton icon="plus" label="New conversation" shortcut={keymap.label("mod+n")} onPress={newConversation} />
      </WindowBar>
      <View class="px-2 pb-2">
        <SearchField
          ref={(input) => (searchInput = input)}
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
                  const session = () => (row() as Extract<Row, { kind: "session" }>).session;
                  return (
                    <If
                      when={kind() === "group"}
                      else={
                        <SessionRow
                          session={session}
                          snippet={() => (row() as Extract<Row, { kind: "session" }>).snippet}
                          now={now}
                          onRename={props.onRename}
                        />
                      }
                    >
                      <Text role="header" class="px-2.5 pb-1 pt-4 text-xs font-medium text-muted-foreground">
                        {sessionGroupLabel[(row() as Extract<Row, { kind: "group" }>).group]}
                      </Text>
                    </If>
                  );
                }}
              </List>
            </If>
          </If>
        </If>
      </View>
      <View class="flex-row items-center border-t border-sidebar-border p-2">
        <Button label="Disconnect" icon="unplug" variant="ghost" size="sm" onPress={() => void disconnect()} />
      </View>
    </View>
  );
}

function SessionRow(props: {
  session: () => SessionSummary;
  snippet: () => string | null;
  now: () => number;
  onRename: (session: SessionSummary) => void;
}) {
  return (
    <ContextMenu
      trigger={
        <ListItem
          title={sessionTitle(props.session())}
          subtitle={[props.session().archived ? "Archived" : null, props.snippet()].filter(Boolean).join(" · ") || undefined}
          trailing={ageLabel(lastActive(props.session()), props.now())}
          selected={currentSessionId() === props.session().id}
          onPress={() => void openConversation(props.session().id)}
          testID={`session-${props.session().id}`}
        />
      }
    >
      <ConversationMenuItems session={props.session} onRename={props.onRename} />
    </ContextMenu>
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

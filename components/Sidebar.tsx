// The conversations of the gateway, grouped by when they were last active.
import { cleanup, computed, keymap, List, signal, Text, View } from "nsh";
import type { SessionSummary } from "../gateway/protocol";
import { currentSessionId, newConversation, openConversation } from "../store/chat";
import { disconnect } from "../store/connection";
import {
  ageLabel,
  allSessions,
  lastActive,
  refreshSessions,
  type SessionGroup,
  sessionGroup,
  sessionGroupLabel,
  sessionListState,
  sessionTitle,
} from "../store/sessions";
import { Button, IconButton, ListItem, Spinner, WindowBar } from "../ui";

type Row = { kind: "group"; id: string; group: SessionGroup } | { kind: "session"; id: string; session: SessionSummary };

/** The list's rows: a header before each date group, then its conversations. */
function rows(sessions: readonly SessionSummary[], now: number): Row[] {
  const out: Row[] = [];
  let previous: SessionGroup | null = null;
  for (const session of sessions) {
    const group = sessionGroup(session, now);
    if (group !== previous) out.push({ kind: "group", id: `group:${group}`, group });
    previous = group;
    out.push({ kind: "session", id: session.id, session });
  }
  return out;
}

export function Sidebar(props: { onHide: () => void }) {
  // Groups are relative to the day: read the clock again every minute.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 60_000);
  cleanup(() => clearInterval(tick));
  const list = computed(() => rows(allSessions(), now()));
  const shortcut = keymap.label("mod+n");

  return (
    <View class="w-(--sidebar-width) border-r border-sidebar-border bg-sidebar">
      <WindowBar surface="sidebar">
        <View class="flex-1" />
        <IconButton icon="panel-left" label="Hide sidebar" shortcut={keymap.label("mod+b")} onPress={props.onHide} />
        <IconButton icon="plus" label="New conversation" shortcut={shortcut} onPress={newConversation} />
      </WindowBar>
      <View class="flex-1">
        <If when={sessionListState() !== "loading"} else={<View class="items-center p-6"><Spinner /></View>}>
          <If when={sessionListState() !== "failed"} else={<ListFailed />}>
            <If when={list().length} else={<Text class="px-4 py-3 text-sm text-muted-foreground">No conversations yet.</Text>}>
              <List
                each={list()}
                keyExtractor={(row) => row.id}
                estimatedItemSize={36}
                class="flex-1"
                contentClass="px-2 pb-3"
                fadingEdgeLength={{ start: 12 }}
              >
                {(row) => {
                  const kind = computed(() => row().kind);
                  return (
                    <If
                      when={kind() === "group"}
                      else={<SessionRow session={() => (row() as Extract<Row, { kind: "session" }>).session} now={now} />}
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

function SessionRow(props: { session: () => SessionSummary; now: () => number }) {
  return (
    <ListItem
      title={sessionTitle(props.session())}
      trailing={ageLabel(lastActive(props.session()), props.now())}
      selected={currentSessionId() === props.session().id}
      onPress={() => void openConversation(props.session().id)}
      testID={`session-${props.session().id}`}
    />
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

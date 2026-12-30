// The window's Updates: Talari and each agent's skills with a newer version, updated from one popover.
import { cleanup, Image, signal, Text, View } from "nsh";
import appIcon from "../brand/talari-icon-small.svg";
import { checkedLine, skillsLine, uncheckedLine, updatedLine } from "../gateway/updates";
import { agentName } from "../store/profiles";
import {
  type AgentUpdateWork,
  type AppVersion,
  canUpdate,
  checkUpdates,
  provideUpdates,
  setUpdatesOpen,
  updateAgent,
  updateAll,
  updateApp,
  updateCount,
  updateItems,
  updatesChecking,
  updatesCheckedAt,
  updatesOpen,
  type UpdateItem,
  updatesUnchecked,
} from "../store/updates";
import { Button, ProfileAvatar, UpdateRow, type UpdateRowState, UpdatesButton } from "../ui";
import { itemOf } from "./ProfilePickers";

/** The Updates button, while something can update or its popover shows. */
export function Updates() {
  cleanup(provideUpdates());
  return (
    <If when={updateItems().length > 0 || updatesOpen()}>
      <UpdatesButton count={updateCount()} open={updatesOpen()} onOpenChange={setUpdatesOpen}>
        <UpdatesPanel />
      </UpdatesButton>
    </If>
  );
}

function UpdatesPanel() {
  // The footer's "Checked 5 min ago" moves on while the popover shows.
  const now = signal(Date.now());
  const tick = setInterval(() => now.set(Date.now()), 30_000);
  cleanup(() => clearInterval(tick));
  const items = () => updateItems();
  return (
    <View testID="updates-panel">
      <View class="h-10 flex-row items-center gap-2 pl-3 pr-2">
        <Text role="header" class="flex-1 text-sm font-semibold text-popover-foreground">
          Updates
        </Text>
        <If when={items().filter(canUpdate).length > 1}>
          <Button label="Update All" size="sm" variant="primary" onPress={() => void updateAll()} />
        </If>
      </View>
      <If
        when={items().length}
        else={<Text class="px-3 pb-3 pt-1 text-sm text-muted-foreground">{updatesChecking() ? "Checking…" : "Everything is up to date."}</Text>}
      >
        <View class="pb-1">
          <Each of={items()} key={(item) => (item.kind === "app" ? "app" : item.agent)}>
            {(item) =>
              item().kind === "app" ? (
                <AppRow version={appOf(item()).version} />
              ) : (
                <AgentRow agent={agentOf(item()).agent} skills={agentOf(item()).skills} work={agentOf(item()).work} />
              )
            }
          </Each>
        </View>
      </If>
      <View class="flex-row items-center gap-2 border-t border-border py-1.5 pl-3 pr-1.5">
        <View class="min-w-0 flex-1">
          <Text class="text-xs text-muted-foreground">{updatesChecking() ? "Checking…" : checkedLine(updatesCheckedAt(), now())}</Text>
          <If when={uncheckedLine(updatesUnchecked())}>{(line) => <Text class="text-xs text-muted-foreground">{line()}</Text>}</If>
        </View>
        <Button label="Check Again" size="sm" variant="ghost" loading={updatesChecking()} onPress={() => void checkUpdates()} />
      </View>
    </View>
  );
}

// A row's item keeps its kind: its key names it.
const appOf = (item: UpdateItem) => item as Extract<UpdateItem, { kind: "app" }>;
const agentOf = (item: UpdateItem) => item as Extract<UpdateItem, { kind: "agent" }>;

function AppRow(props: { version: AppVersion }) {
  return (
    <UpdateRow
      leading={<Image src={appIcon} class="size-7" />}
      title="Talari"
      line={props.version.current ? `${props.version.current} → ${props.version.version}` : props.version.version}
      state="offered"
      action={{ label: "Update", onPress: updateApp }}
      testID="update-app"
    />
  );
}

const rowState: Record<AgentUpdateWork["state"] | "offered", UpdateRowState> = { offered: "offered", updating: "updating", failed: "offered", updated: "done" };

function AgentRow(props: { agent: string; skills: string[]; work: AgentUpdateWork | null }) {
  const line = () => {
    const work = props.work;
    if (work?.state === "updating") return "Updating…";
    if (work?.state === "failed") return work.message;
    if (work?.state === "updated") return updatedLine(work.kept);
    return skillsLine(props.skills);
  };
  return (
    <UpdateRow
      leading={<ProfileAvatar item={itemOf(props.agent)} size="md" />}
      title={agentName(props.agent)}
      line={line()}
      tone={props.work?.state === "failed" ? "destructive" : "muted"}
      state={rowState[props.work?.state ?? "offered"]}
      action={props.skills.length ? { label: props.work?.state === "failed" ? "Retry" : "Update", onPress: () => void updateAgent(props.agent) } : null}
      testID={`update-${props.agent}`}
    />
  );
}

// The window's Updates: Talari and each agent's skills with a newer version, updated from one popover.
import { type Agent, profileOf } from "../gateway/agent";
import { cleanup, Clipboard, computed, Image, type JSX, signal, Text, View } from "nsh";
import appIcon from "../brand/talari-icon-small.svg";
import { hermesLine, waitingLine } from "../gateway/hermes-update";
import { checkedLine, skillsLine, uncheckedLine, updatedLine } from "../gateway/updates";
import { agentName } from "../store/profiles";
import {
  type AgentUpdateWork,
  type AppVersion,
  askHermesUpdate,
  askStopForHermes,
  cancelHermesUpdate,
  checkUpdates,
  closeHermesConfirmation,
  type HermesWork,
  hermesConfirmation,
  hermesName,
  inUpdateAll,
  provideUpdates,
  setUpdatesOpen,
  stopForHermes,
  updateAgent,
  updateAll,
  updateApp,
  updateCount,
  updateHermes,
  updateItems,
  updatesChecking,
  updatesCheckedAt,
  updatesOpen,
  type UpdateItem,
  updatesUnchecked,
} from "../store/updates";
import type { HermesCheck } from "../gateway/hermes-update";
import { Button, ConfirmDialog, HermesIcon, keptOf, ProfileAvatar, UpdateRow, UpdateRowCommands, type UpdateRowState, UpdatesButton } from "../ui";
import { itemOf } from "./ProfilePickers";

/** The Updates button, while something can update or its popover shows. */
export function Updates() {
  cleanup(provideUpdates());
  const confirm = () => hermesConfirmation();
  return (
    <>
      <If when={updateItems().length > 0 || updatesOpen()}>
        <UpdatesButton count={updateCount()} open={updatesOpen()} onOpenChange={setUpdatesOpen}>
          <UpdatesPanel />
        </UpdatesButton>
      </If>
      <ConfirmDialog
        open={confirm()?.kind === "update"}
        title={`Update ${confirm() ? hermesName(confirm()!.gateway) : "Hermes"}?`}
        description="Hermes updates on the gateway's machine, then restarts the gateway: every agent goes offline for a moment, here and on its other apps and chats. Work running now finishes first."
        confirmLabel="Update"
        onConfirm={() => void updateHermes(confirm()!.gateway)}
        onClose={closeHermesConfirmation}
        testID="confirm-hermes-update"
      />
      <ConfirmDialog
        open={confirm()?.kind === "stop"}
        title="Stop the running work and update now?"
        description={stopLine(confirm())}
        confirmLabel="Stop and Update"
        onConfirm={() => void stopForHermes(confirm()!.gateway)}
        onClose={closeHermesConfirmation}
        testID="confirm-hermes-stop"
      />
    </>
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
        <If when={items().filter(inUpdateAll).length > 1}>
          <Button label="Update All" size="sm" variant="primary" onPress={() => void updateAll()} />
        </If>
      </View>
      <If
        when={items().length}
        else={<Text class="px-3 pb-3 pt-1 text-sm text-muted-foreground">{updatesChecking() ? "Checking…" : "Everything is up to date."}</Text>}
      >
        <View class="pb-1">
          <Each of={items()} key={(item) => (item.kind === "agent" ? item.agent : item.kind === "hermes" ? `hermes:${item.gateway}` : item.kind)}>
            {(item) => <ItemRow item={item} />}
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
type Of<K extends UpdateItem["kind"]> = () => Extract<UpdateItem, { kind: K }>;

// The row each kind of item shows as, reading its item as it changes: a status poll does not build it again.
const rowViews: { [K in UpdateItem["kind"]]: (item: Of<K>) => JSX.Element } = {
  app: (item) => <AppRow version={() => item().version} />,
  hermes: (item) => <HermesRow gateway={item().gateway} check={() => item().check} work={() => item().work} />,
  agent: (item) => <AgentRow agent={item().agent} skills={() => item().skills} work={() => item().work} />,
};

const rowOf = <K extends UpdateItem["kind"]>(kind: K, item: () => UpdateItem) => (rowViews[kind] as (item: Of<K>) => JSX.Element)(keptOf(item, kind));

function ItemRow(props: { item: () => UpdateItem }) {
  const kind = computed(() => props.item().kind);
  return <>{rowOf(kind(), props.item)}</>;
}

function AppRow(props: { version: () => AppVersion }) {
  const line = () => {
    const { current, version } = props.version();
    return current ? `${current} → ${version}` : version;
  };
  return (
    <UpdateRow
      leading={<Image src={appIcon} class="size-7" />}
      title="Talari"
      line={line()}
      state="offered"
      action={{ label: "Update", onPress: updateApp }}
      testID="update-app"
    />
  );
}

function stopLine(confirm: ReturnType<typeof hermesConfirmation>): string {
  const count = confirm?.kind === "stop" ? confirm.activeWork : 0;
  const what = count ? `${count} running task${count === 1 ? "" : "s"}` : "the running work";
  return `This stops ${what} so the gateway can restart with the update now.`;
}

const hermesState: Record<HermesWork["phase"] | "offered", UpdateRowState> = {
  offered: "offered",
  starting: "updating",
  waiting: "updating",
  updating: "updating",
  restarting: "updating",
  done: "done",
  failed: "offered",
};

function hermesWorkLine(check: HermesCheck, work: HermesWork | null): string {
  if (!work) return check.canApply ? hermesLine(check) : `${hermesLine(check)}. Update it where it runs: ${check.command ?? "hermes update"}`;
  if (work.phase === "starting" || work.phase === "updating") return "Updating…";
  if (work.phase === "waiting") return work.stopping ? "Stopping the running work…" : waitingLine(work.activeWork, work.waitLeft);
  if (work.phase === "restarting") return "Restarting the gateway…";
  if (work.phase === "done") return work.version ? `Updated to ${work.version}` : "Updated";
  return work.message;
}

function HermesRow(props: { gateway: string; check: () => HermesCheck; work: () => HermesWork | null }) {
  const waiting = () => {
    const work = props.work();
    return work?.phase === "waiting" ? work : null;
  };
  const action = () => {
    const work = props.work();
    const check = props.check();
    if (work && work.phase !== "failed") return null;
    if (!check.canApply) return check.command ? { label: "Copy Command", onPress: () => void Clipboard.writeText(check.command!) } : null;
    return { label: work ? "Retry" : "Update", onPress: () => askHermesUpdate(props.gateway) };
  };
  return (
    <UpdateRow
      leading={<HermesIcon />}
      title={hermesName(props.gateway)}
      line={hermesWorkLine(props.check(), props.work())}
      tone={props.work()?.phase === "failed" ? "destructive" : "muted"}
      state={hermesState[props.work()?.phase ?? "offered"]}
      action={action()}
      testID="update-hermes"
    >
      <If when={waiting()}>
        {(now) => (
          <>
            <If when={now().note}>{(note) => <Text class="text-xs text-destructive">{note()}</Text>}</If>
            <If when={!now().stopping}>
              <UpdateRowCommands>
                <If when={now().canCancel}>
                  <Button label="Cancel" name="Cancel the update" size="sm" variant="ghost" onPress={() => void cancelHermesUpdate(props.gateway)} />
                </If>
                <Button label="Update Now" name="Stop the running work and update now" size="sm" variant="ghost" onPress={() => askStopForHermes(props.gateway)} />
              </UpdateRowCommands>
            </If>
          </>
        )}
      </If>
    </UpdateRow>
  );
}

const rowState: Record<AgentUpdateWork["state"] | "offered", UpdateRowState> = { offered: "offered", updating: "updating", failed: "offered", updated: "done" };

// `agent` is the row's key: it never changes under it.
function AgentRow(props: { agent: Agent; skills: () => string[]; work: () => AgentUpdateWork | null }) {
  const line = () => {
    const work = props.work();
    if (work?.state === "updating") return "Updating…";
    if (work?.state === "failed") return work.message;
    if (work?.state === "updated") return updatedLine(work.kept);
    return skillsLine(props.skills());
  };
  return (
    <UpdateRow
      leading={<ProfileAvatar item={itemOf(props.agent)} size="md" />}
      title={agentName(props.agent)}
      line={line()}
      tone={props.work()?.state === "failed" ? "destructive" : "muted"}
      state={rowState[props.work()?.state ?? "offered"]}
      action={props.skills().length ? { label: props.work()?.state === "failed" ? "Retry" : "Update", onPress: () => void updateAgent(props.agent) } : null}
      testID={`update-${profileOf(props.agent)}`}
    />
  );
}

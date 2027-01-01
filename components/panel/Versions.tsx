// A file's history: its versions that the conversation's checkpoints keep, one compared with the file, and Restore.
import { computed, effect, Image, reduceMotion, Scroll, Text, untracked, View } from "nsh";
import type { FileVersion } from "../../gateway/checkpoints";
import { inFolder, nameOf } from "../../gateway/files";
import { momentLabel } from "../../gateway/schedules";
import { chatLiveId } from "../../store/chat";
import { openFile, pickedVersion, pickVersion } from "../../store/panel";
import {
  compareVersion,
  fileVersions,
  fileVersionsFailure,
  isRestoring,
  readFileVersions,
  rereadFileVersions,
  restoreNotice,
  restoreVersion,
  versionComparison,
  versionComparisonFailure,
} from "../../store/versions";
import { Button, CodeView, IconButton, PatchView, VersionRow } from "../../ui";
import { duration } from "../../ui/motion";
import { folderCwd, PanelFailed, PanelHeader, PanelLoading, PanelNote, rereadAfterTurns } from "./parts";

// A version's moment, to the second: checkpoints of one turn come a few seconds apart.
const versionClock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
const versionWhen = (version: FileVersion) => momentLabel(version.at, Date.now(), (date) => versionClock.format(date));

/**
 * A file's versions that the conversation's checkpoints keep: the list, newest first, the one picked compared with
 * the file (what restoring it changes), and Restore. The newest that differs from the file is compared first.
 */
export function VersionsTab(props: { tab: string; path: string }) {
  effect(() => {
    if (chatLiveId()) untracked(() => void readFileVersions(props.path));
  });
  rereadAfterTurns(() => void rereadFileVersions(props.path));
  const read = () => fileVersions(props.path);
  const history = () => {
    const value = read();
    return value?.state === "ready" && value.history.state === "read" ? value.history : null;
  };
  const off = () => {
    const value = read();
    return value?.state === "ready" && value.history.state === "off";
  };
  const picked = computed((): FileVersion | null => {
    const known = history();
    if (!known) return null;
    const chosen = pickedVersion(props.tab);
    return known.versions.find((version) => version.hash === chosen) ?? known.versions.find((version) => version.hash !== known.current) ?? known.versions[0] ?? null;
  });
  effect(() => {
    const version = picked();
    if (version) untracked(() => void compareVersion(props.path, version.hash));
  });
  const compared = () => {
    const version = picked();
    return version ? versionComparison(props.path, version.hash) : null;
  };
  const comparison = () => {
    const value = compared();
    return value?.state === "ready" && value.history.state === "read" ? value.history : null;
  };
  const preview = () => comparison()?.preview ?? null;
  const reload = () => void rereadFileVersions(props.path);
  const restorable = () => !!comparison() && !!preview() && preview()!.kind !== "same" && picked()?.hash !== history()?.current;
  const restore = () => {
    const version = picked();
    const now = comparison();
    if (!version || !now) return;
    // Kept picked: it is the file once restored, where the first that differs would be picked next.
    pickVersion(props.tab, version.hash);
    void restoreVersion(props.path, version.hash, now.currentHash, versionWhen(version).replace(/^(Today|Yesterday)/, (day) => day.toLowerCase()));
  };
  const root = folderCwd;
  return (
    <View class="min-h-0 flex-1">
      <PanelHeader path={root() ? inFolder(props.path, root()!) : props.path}>
        <IconButton icon="file" label="Open file" size="sm" onPress={() => openFile(props.path)} />
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={reload} />
      </PanelHeader>
      <If when={!chatLiveId()}>
        <PanelNote icon="history" text="A file's versions show once the conversation has started." />
      </If>
      <If when={read()?.state === "failed"}>
        <PanelFailed message={fileVersionsFailure(props.path) ?? "The file's versions could not be read."} onRetry={reload} />
      </If>
      <If when={!!chatLiveId() && (!read() || read()?.state === "loading")}>
        <PanelLoading label="Reading the versions" />
      </If>
      <If when={off()}>
        <PanelNote icon="history" text="This conversation keeps no checkpoints, so its files have no versions." />
      </If>
      <If when={history() && !history()!.versions.length}>
        <PanelNote icon="history" text="No checkpoint holds this file yet. Hermes keeps one before its agent changes a file." />
      </If>
      <If when={history()?.versions.length}>
        <Scroll class="max-h-44 shrink-0" contentClass="gap-0.5 px-1.5 pb-2">
          <View role="radiogroup" accessibilityLabel="Versions" class="gap-0.5">
            <Each of={history()!.versions} key={(version) => version.hash}>
              {(version) => (
                <VersionRow
                  when={versionWhen(version())}
                  reason={version().reason}
                  current={version().hash === history()?.current}
                  picked={version().hash === picked()?.hash}
                  onPress={() => pickVersion(props.tab, version().hash)}
                />
              )}
            </Each>
          </View>
        </Scroll>
        <View class="h-px bg-border" />
        <View class="min-h-0 flex-1">
          <If when={compared()?.state === "failed"}>
            <PanelFailed
              message={versionComparisonFailure(props.path, picked()!.hash) ?? "The version could not be compared."}
              onRetry={() => void compareVersion(props.path, picked()!.hash, true)}
            />
          </If>
          <If when={!compared() || compared()?.state === "loading"}>
            <PanelLoading label="Comparing the version" fill />
          </If>
          <If when={preview()?.kind === "diff" ? (preview() as { kind: "diff"; patch: string }).patch : null}>
            {(patch) => <PatchView patch={patch()} name={nameOf(props.path)} label={`What restoring this version of ${nameOf(props.path)} changes`} />}
          </If>
          <If when={preview()?.kind === "same"}>
            <PanelNote icon="history" text="This version is the file as it is now." />
          </If>
          <If when={preview()?.kind === "text" ? (preview() as { kind: "text"; text: string; why: string }) : null}>
            {(text) => (
              <>
                <Text class="px-4 pb-2 text-xs text-muted-foreground">{text().why}</Text>
                <CodeView text={text().text} name={nameOf(props.path)} label={`This version of ${nameOf(props.path)}`} />
              </>
            )}
          </If>
          <If when={preview()?.kind === "image" ? (preview() as { kind: "image"; url: string }).url : null}>
            {(url) => (
              <View class="flex-1 p-4">
                <Image src={url()} fadeDuration={reduceMotion() ? 0 : duration.base} style={{ objectFit: "contain" }} accessibilityLabel={`This version of ${nameOf(props.path)}`} class="flex-1" />
              </View>
            )}
          </If>
          <If when={preview()?.kind === "none" ? (preview() as { kind: "none"; why: string }).why : null}>
            {(why) => <PanelNote icon="history" text={why()} />}
          </If>
        </View>
        <View class="gap-2 border-t border-border px-4 py-2.5">
          <If when={restoreNotice(props.path)}>
            {(notice) => <Text class={`text-xs ${notice().kind === "restored" ? "text-muted-foreground" : "text-destructive"}`}>{notice().text}</Text>}
          </If>
          <Button
            label="Restore This Version"
            icon="rotate-ccw"
            size="sm"
            variant="outline"
            class="self-end"
            disabled={!restorable()}
            loading={isRestoring(props.path)}
            onPress={restore}
          />
        </View>
      </If>
    </View>
  );
}

// The composer's controls on the open conversation: its model, its reasoning effort, its usage and its working folder.
import { computed, effect, signal, Text, untracked, View } from "nsh";
import { type ContextPartId, partShares } from "../gateway/context";
import { contextPercent, costlyLevels, defaultEffort, levelName, modelName, normalizeEffort, tokens, usageLines } from "../gateway/models";
import { type FolderChoice, folderName, folderPath, isDefaultFolder, parentFolder, resolveFolder } from "../gateway/workdir";
import { changeWorkdir, chatLiveId, chatPolicy, setChatEffort, chatUsage, chatWorkdir, chatWorkdirChangeable, watchDraftWorkdir, workdirFolders } from "../store/chat";
import { contextBreakdown, contextEstimate, readContextBreakdown } from "../store/context";
import {
  cancelModelSwitch,
  chooseModel,
  confirmModelSwitch,
  currentCanTurnOff,
  currentEfforts,
  currentModel,
  loadModels,
  modelList,
  modelListState,
  modelPickerAsks,
  modelSwitchToConfirm,
} from "../store/models";
import { DetailsButton, FolderMenu, LevelTrack, Meter, type MeterShade, MeterSwatch, Ring, Switch } from "../ui";
import { ModelChooser, ModelConfirmDialog } from "./ModelChooser";
import { chatAgentName } from "./ProfilePickers";

/** The conversation's model and, for a model that reasons, its effort: one button, one popup. */
export function ModelPicker() {
  const levels = computed(() =>
    currentEfforts().map((level) => ({ id: level, label: levelName(level), costly: costlyLevels.has(level) })),
  );
  const effort = () => normalizeEffort(chatPolicy().effort);
  const thinking = () => effort() !== "none";
  // The level thinking comes back at when switched on again.
  const lastLevel = signal<string | null>(null);
  const level = () => {
    const now = effort();
    const offered = currentEfforts();
    const wanted = now && now !== "none" ? now : (lastLevel() ?? defaultEffort);
    return offered.includes(wanted) ? wanted : offered.includes(defaultEffort) ? defaultEffort : (offered[0] ?? null);
  };
  const pickLevel = (id: string) => {
    lastLevel.set(id);
    void setChatEffort(id);
  };
  const label = () => {
    const model = currentModel().model;
    return model ? modelName(model) : modelListState() === "failed" ? "Model" : "Default model";
  };
  return (
    <ModelChooser
      choices={modelList()}
      current={currentModel().choice ?? null}
      label={label()}
      // The level the route sends: one the model does not offer reads as the one it falls back to.
      suffix={!levels().length || !effort() ? null : thinking() ? levelName(level() ?? effort()!) : "Off"}
      onPick={(choice) => void chooseModel(choice.id)}
      state={modelListState()}
      onRetry={() => void loadModels()}
      testID="model-picker"
      quiet
      align="end"
      openAsks={modelPickerAsks()}
      footerShown={levels().length > 0}
      footer={
        <LevelTrack
          name="Reasoning"
          levels={levels()}
          value={level()}
          label={!thinking() ? "Off" : `${levelName(level() ?? defaultEffort)}${effort() ? "" : " (default)"}`}
          onChange={pickLevel}
          resting={!thinking()}
          ends={["Faster", "Deeper"]}
          testID="effort"
          aside={
            <If when={currentCanTurnOff()}>
              <Switch
                label="Thinking"
                compact
                checked={thinking()}
                onChange={(on) => (on ? pickLevel(level() ?? defaultEffort) : void setChatEffort("none"))}
                testID="thinking"
              />
            </If>
          }
        />
      }
    />
  );
}

// The conversation, the part that grows, in the whole color; what Hermes sends with each turn in fainter ones.
const partShade: Record<ContextPartId, MeterShade> = {
  conversation: 0,
  system_prompt: 1,
  tool_definitions: 2,
  rules: 3,
  skills: 4,
  mcp: 5,
  subagent_definitions: 6,
  memory: 7,
};

/**
 * How full the context is; opens the conversation's usage, with what fills its context read again as it opens. Hidden
 * until the gateway reports one.
 */
export function UsageButton() {
  // Hermes reports the context once a model call of the agent's run counted it: not in a conversation opened again
  // before its next turn, nor just after a compaction. The breakdown's estimate stands in meanwhile.
  effect(() => {
    if (!chatLiveId() || contextPercent(chatUsage()) !== null) return;
    untracked(() => {
      const read = contextBreakdown();
      // A model whose window Hermes does not know keeps it unknown: no read each turn for nothing.
      if (read?.state === "loading" || (read?.state === "ready" && !read.window)) return;
      readContextBreakdown();
    });
  });
  const reported = () => contextPercent(chatUsage());
  const estimated = () => reported() === null && contextEstimate() !== null;
  const percent = () => reported() ?? contextEstimate()?.percent ?? null;
  const lines = computed(() => {
    const usage = chatUsage();
    return usage ? usageLines(usage) : [];
  });
  // The context's counts go under its meter rather than in the list.
  const context = () => {
    const estimate = contextEstimate();
    if (estimated() && estimate) return `${tokens(estimate.used)} of ${tokens(estimate.max)}`;
    return lines().find((line) => line.label === "Context")?.value ?? "";
  };
  const full = () => (estimated() ? `about ${percent()}% full` : `${percent()}% full`);
  const rest = () => lines().filter((line) => line.label !== "Context" || percent() === null);
  const parts = () => {
    const breakdown = contextBreakdown();
    return breakdown?.state === "ready" ? breakdown.parts : [];
  };
  const shares = computed(() => {
    const share = partShares(parts());
    return parts().map((part, index) => ({ share: share[index], shade: partShade[part.id] }));
  });
  return (
    <If when={(chatUsage() || estimated()) && (percent() !== null || lines().length)}>
      <DetailsButton
        name={percent() !== null ? `Usage: context ${full()}` : "Usage"}
        testID="usage"
        onOpen={readContextBreakdown}
        content={
          <View class="gap-3">
            <Text role="header" class="text-xs font-medium text-muted-foreground">
              This conversation
            </Text>
            <If when={percent() !== null}>
              <View class="gap-1.5">
                <Meter value={percent() ?? 0} parts={shares()} tall class="w-full" />
                <View class="flex-row items-center justify-between gap-3">
                  <Text class="text-xs text-muted-foreground">{`Context ${estimated() ? "~" : ""}${percent()}% full`}</Text>
                  <Text class="font-mono text-xs text-muted-foreground tabular-nums">{context()}</Text>
                </View>
                <If when={estimated()}>
                  <Text class="text-xs text-muted-foreground">Estimated until the next reply counts it.</Text>
                </If>
                <If when={parts().length}>
                  <View class="gap-1 pt-1" testID="context-parts">
                    <Each of={parts()} key={(part) => part.id}>
                      {(part) => (
                        <View class="flex-row items-center gap-2" accessible accessibilityLabel={`${part().name}, about ${tokens(part().tokens)} tokens`}>
                          <MeterSwatch shade={partShade[part().id]} value={percent() ?? 0} />
                          <Text class="flex-1 text-xs text-muted-foreground">{part().name}</Text>
                          <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`~${tokens(part().tokens)}`}</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>
              </View>
            </If>
            <View class="gap-1">
              <Each of={rest()}>
                {(line) => (
                  <View class="flex-row items-center justify-between gap-3">
                    <Text class="text-sm text-popover-foreground">{line().label}</Text>
                    <Text class="font-mono text-xs text-popover-foreground tabular-nums">{line().value}</Text>
                  </View>
                )}
              </Each>
            </View>
          </View>
        }
      >
        <If when={percent() !== null} else={<Text class="text-xs text-muted-foreground">Usage</Text>}>
          <Ring value={percent() ?? 0} />
          <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${estimated() ? "~" : ""}${percent()}%`}</Text>
        </If>
      </DetailsButton>
    </If>
  );
}

/**
 * The folder the conversation runs in on the gateway's machine, by its last part, and its git branch; pressed, a path
 * to type over the folders the gateway lists, to move the conversation (a new one: before its first message).
 */
export function Workdir() {
  watchDraftWorkdir();
  const open = signal(false);
  const query = signal("");
  const folders = signal<FolderChoice[]>([]);
  const loading = signal(false);
  const error = signal<string | null>(null);
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const list = (text: string) => {
    const mine = ++asked;
    clearTimeout(timer);
    loading.set(true);
    // A pause in the typing asks once, rather than at each letter.
    timer = setTimeout(() => {
      workdirFolders(text)
        .then((found) => mine === asked && folders.set(found))
        .catch(() => mine === asked && folders.set([]))
        .finally(() => mine === asked && loading.set(false));
    }, 120);
  };
  const cwd = () => chatWorkdir()?.cwd ?? null;
  const typed = () => resolveFolder(query(), cwd());
  // The folder listed: the typed one while it ends in "/", else the one it sits in.
  const listed = () => (query().trim().endsWith("/") ? typed() : typed() && parentFolder(typed()!));
  const use = async (path: string) => {
    if (path === cwd()) return open.set(false);
    error.set(null);
    const failure = await changeWorkdir(path);
    if (failure) error.set(failure);
    else open.set(false);
  };
  return (
    <If when={chatWorkdir()}>
      {(dir) => (
        <FolderMenu
          cwd={dir().cwd}
          name={folderName(dir().cwd)}
          path={folderPath(dir().cwd)}
          branch={dir().branch}
          open={open()}
          onOpenChange={(next) => {
            if (next) {
              const start = isDefaultFolder(dir().cwd) ? "" : `${dir().cwd.replace(/\/+$/, "")}/`;
              query.set(start);
              folders.set([]);
              error.set(null);
              list(start);
            }
            open.set(next);
          }}
          query={query()}
          onQueryChange={(next) => {
            query.set(next);
            error.set(null);
            list(next);
          }}
          target={typed()}
          parent={listed() ? parentFolder(listed()!) : null}
          folders={folders()}
          loading={loading()}
          error={error()}
          onUse={(path) => void use(path)}
          disabledReason={chatWorkdirChangeable() ? null : `The folder changes once ${chatAgentName()} is done.`}
          testID="workdir"
        />
      )}
    </If>
  );
}

/** The gateway asked before a switch: Switch or Cancel. */
export function ModelSwitchDialog() {
  return (
    <ModelConfirmDialog
      ask={modelSwitchToConfirm()}
      question="Switch to"
      confirmLabel="Switch"
      onConfirm={() => void confirmModelSwitch()}
      onClose={cancelModelSwitch}
      testID="model-switch"
    />
  );
}

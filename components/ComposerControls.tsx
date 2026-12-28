// The composer's controls on the open conversation: its model, its reasoning effort, its usage and its working folder.
import { computed, signal, Text, View } from "nsh";
import { contextPercent, costlyLevels, defaultEffort, levelName, levelRank, modelName, normalizeEffort, usageLines } from "../gateway/models";
import { chatPolicy, chatUsage, chatWorkdir } from "../store/chat";
import {
  cancelModelSwitch,
  chooseEffort,
  chooseModel,
  confirmModelSwitch,
  currentCanTurnOff,
  currentEfforts,
  currentModel,
  loadModels,
  modelList,
  modelListState,
  modelSwitchToConfirm,
} from "../store/models";
import { Crumbs, DetailsButton, LevelTrack, Meter, Ring, Switch } from "../ui";
import { ModelChooser, ModelConfirmDialog } from "./ModelChooser";

/** The conversation's model and, for a model that reasons, its effort: one button, one popup. */
export function ModelPicker() {
  const levels = computed(() =>
    currentEfforts().map((level) => ({ id: level, label: levelName(level), rank: levelRank(level), costly: costlyLevels.has(level) })),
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
    void chooseEffort(id);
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
                onChange={(on) => (on ? pickLevel(level() ?? defaultEffort) : void chooseEffort("none"))}
                testID="thinking"
              />
            </If>
          }
        />
      }
    />
  );
}

/** How full the context is; opens the conversation's usage. Hidden until the gateway reports one. */
export function UsageButton() {
  const percent = () => contextPercent(chatUsage());
  const lines = computed(() => {
    const usage = chatUsage();
    return usage ? usageLines(usage) : [];
  });
  // The context's counts go under its meter rather than in the list.
  const context = () => lines().find((line) => line.label === "Context")?.value ?? "";
  const rest = () => lines().filter((line) => line.label !== "Context" || percent() === null);
  return (
    <If when={chatUsage() && (percent() !== null || lines().length)}>
      <DetailsButton
        name={percent() !== null ? `Usage: context ${percent()}% full` : "Usage"}
        testID="usage"
        content={
          <View class="gap-3">
            <Text role="header" class="text-xs font-medium text-muted-foreground">
              This conversation
            </Text>
            <If when={percent() !== null}>
              <View class="gap-1.5">
                <Meter value={percent() ?? 0} class="w-full" />
                <View class="flex-row items-center justify-between gap-3">
                  <Text class="text-xs text-muted-foreground">{`Context ${percent()}% full`}</Text>
                  <Text class="font-mono text-xs text-muted-foreground tabular-nums">{context()}</Text>
                </View>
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
          <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${percent()}%`}</Text>
        </If>
      </DetailsButton>
    </If>
  );
}

/** The folder the conversation runs in on the gateway's machine, by its last part, and its git branch. */
export function Workdir() {
  return (
    <If when={chatWorkdir()}>
      {(dir) => {
        const name = () => dir().cwd.replace(/\/+$/, "").split("/").pop() || dir().cwd;
        return (
          <Crumbs
            icon="folder"
            parts={dir().branch ? [name(), dir().branch!] : [name()]}
            tooltip={dir().cwd}
            label={`Working folder: ${dir().cwd}${dir().branch ? `, on ${dir().branch}` : ""}`}
            testID="workdir"
          />
        );
      }}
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

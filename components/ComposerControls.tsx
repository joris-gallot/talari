// The composer's controls on the open conversation: its model, its reasoning effort, and its usage.
import { computed, signal, Text, View } from "nsh";
import { contextPercent, costlyLevels, defaultEffort, levelName, levelRank, modelName, normalizeEffort, tokens, usageLines } from "../gateway/models";
import { chatPolicy, chatUsage } from "../store/chat";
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
import { Button, DetailsButton, Dialog, LevelTrack, Meter, ModelMenu, Switch } from "../ui";

/** The conversation's model and, for a model that reasons, its effort: one button, one popup. */
export function ModelPicker() {
  const items = computed(() =>
    modelList().map((choice) => ({
      id: choice.id,
      label: choice.name,
      tag: choice.tag,
      provider: choice.provider,
      detail: choice.contextWindow ? tokens(choice.contextWindow) : "",
      keywords: [choice.model, choice.providerName, choice.provider],
    })),
  );
  // One tab per provider, in the gateway's order.
  const tabs = computed(() => {
    const seen = new Map<string, string>();
    for (const choice of modelList()) if (!seen.has(choice.provider)) seen.set(choice.provider, choice.providerName);
    return [...seen].map(([id, name]) => ({ id, name }));
  });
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
  const state = () => {
    const now = modelListState();
    return now === "idle" ? "loading" : now;
  };
  return (
    <ModelMenu
      label={label()}
      // The level the route sends: one the model does not offer reads as the one it falls back to.
      suffix={!levels().length || !effort() ? null : thinking() ? levelName(level() ?? effort()!) : "Off"}
      provider={currentModel().choice?.provider ?? null}
      tabs={tabs()}
      items={items()}
      value={currentModel().choice?.id ?? null}
      onSelect={(id) => void chooseModel(id)}
      placeholder="Find a model"
      state={state()}
      onRetry={() => void loadModels()}
      testID="model-picker"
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
          <Meter value={percent() ?? 0} />
          <Text class="font-mono text-xs text-muted-foreground tabular-nums">{`${percent()}%`}</Text>
        </If>
      </DetailsButton>
    </If>
  );
}

/** The gateway asked before a switch (a costly model, a smaller context): why, and Switch or Cancel. */
export function ModelSwitchDialog() {
  const ask = () => modelSwitchToConfirm();
  return (
    <Dialog
      open={!!ask()}
      title={ask() ? `Switch to ${modelName(ask()!.choice.model)}?` : ""}
      description={ask()?.message || "The gateway asks to confirm this model."}
      onClose={cancelModelSwitch}
      testID="model-switch"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={cancelModelSwitch} />
          <Button label="Switch" variant="primary" onPress={() => void confirmModelSwitch()} />
        </>
      }
    />
  );
}

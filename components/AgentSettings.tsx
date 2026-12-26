// The Settings window's Agents page (DESIGN.md, Settings): an agent's name, picture, description and default model.
import { computed, effect, signal, untracked, View } from "nsh";
import { findChoice, type ModelChoice, modelName, tokens } from "../gateway/models";
import { profileLabel, profileTitle } from "../gateway/profiles";
import { loadProfileModels, profileModelList, profileModelListState } from "../store/models";
import {
  type AgentChange,
  chooseAgentAvatar,
  defaultProfile,
  describeAgent,
  profileAvatar,
  profileList,
  profileRow,
  renameAgent,
  setAgentAvatar,
  setAgentModel,
} from "../store/profiles";
import {
  Button,
  Dialog,
  Field,
  ModelMenu,
  ProfileAvatar,
  SettingsCell,
  SettingsChoiceRow,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
} from "../ui";
import { itemOf } from "./ProfilePickers";

const failure = (change: AgentChange | null) => (change?.kind === "failed" ? change.message : null);

export function AgentsPage() {
  const picked = signal<string | null>(null);
  // The one picked while the gateway lists it, else its default agent.
  const current = () => (profileRow(picked()) ? picked() : defaultProfile());
  return (
    <If when={current()} else={<SettingsNote>Talari shows the gateway's agents once it is connected.</SettingsNote>}>
      {(name) => (
        <>
          <If when={profileList().length > 1}>
            <SettingsGroup>
              <Each of={profileList()} key={(row) => row.name}>
                {(row, index) => (
                  <>
                    <If when={index() > 0}>
                      <SettingsDivider />
                    </If>
                    <SettingsChoiceRow
                      leading={<ProfileAvatar item={itemOf(row().name)} size="md" />}
                      label={profileLabel(row())}
                      detail={row().model ? modelName(row().model!) : null}
                      selected={row().name === name()}
                      onPress={() => picked.set(row().name)}
                      testID={`agent-${row().name}`}
                    />
                  </>
                )}
              </Each>
            </SettingsGroup>
          </If>
          <AgentCard name={name()} />
        </>
      )}
    </If>
  );
}

function AgentCard(props: { name: string }) {
  const row = () => profileRow(props.name);
  const title = signal("");
  const description = signal("");
  const titleError = signal<string | null>(null);
  const descriptionError = signal<string | null>(null);
  const avatarError = signal<string | null>(null);
  const modelError = signal<string | null>(null);
  const sendingAvatar = signal(false);
  // What was last sent, so Return then leaving the field saves once.
  let sentTitle: string | null = null;
  let sentDescription: string | null = null;

  // Another agent picked: its values, and no refusal of the previous one.
  effect(() => {
    const name = props.name;
    untracked(() => {
      const now = profileRow(name);
      title.set(now ? profileTitle(now) : "");
      description.set(now?.description ?? "");
      sentTitle = sentDescription = null;
      for (const error of [titleError, descriptionError, avatarError, modelError]) error.set(null);
    });
  });

  const saveTitle = async () => {
    const now = row();
    const next = title().trim();
    if (!now || next === profileTitle(now) || next === sentTitle) return;
    sentTitle = next;
    const change = await renameAgent(props.name, next);
    titleError.set(failure(change));
    if (change.kind !== "saved") sentTitle = null;
  };
  const saveDescription = async () => {
    const now = row();
    const next = description().trim();
    if (!now || next === (now.description ?? "").trim() || next === sentDescription) return;
    sentDescription = next;
    const change = await describeAgent(props.name, next);
    descriptionError.set(failure(change));
    if (change.kind !== "saved") sentDescription = null;
  };
  const sendAvatar = async (pick: () => Promise<AgentChange | null>) => {
    sendingAvatar.set(true);
    avatarError.set(null);
    try {
      avatarError.set(failure(await pick()));
    } finally {
      sendingAvatar.set(false);
    }
  };

  return (
    <>
      <SettingsGroup title={profileList().length > 1 ? (row() ? profileLabel(row()!) : "") : "Agent"} testID="agent-card">
        <SettingsCell>
          <View class="flex-row items-center gap-4 py-1">
            <ProfileAvatar item={itemOf(props.name)} size="lg" />
            <View class="min-w-0 flex-1 gap-2">
              <View class="flex-row items-center gap-2">
                <Button
                  label="Choose Image…"
                  size="sm"
                  loading={sendingAvatar()}
                  onPress={() => void sendAvatar(() => chooseAgentAvatar(props.name))}
                />
                <If when={!sendingAvatar() && (row()?.has_avatar || profileAvatar(props.name))}>
                  <Button label="Remove" size="sm" variant="ghost" onPress={() => void sendAvatar(() => setAgentAvatar(props.name, null))} />
                </If>
              </View>
              <SettingsNote tone={avatarError() ? "destructive" : "muted"}>{avatarError() ?? "PNG, JPEG or WebP, shown in a circle."}</SettingsNote>
            </View>
          </View>
        </SettingsCell>
        <SettingsDivider />
        <SettingsCell>
          <View class="gap-3 py-1">
            <Field
              label="Name"
              value={title()}
              onChange={(value) => {
                title.set(value);
                titleError.set(null);
              }}
              placeholder={row()?.display_name?.trim() || props.name}
              help="Empty, the agent goes by its profile's name."
              error={titleError()}
              maxLength={64}
              returnKeyType="done"
              onSubmit={() => void saveTitle()}
              onBlur={() => void saveTitle()}
              testID="agent-name"
            />
            <Field
              label="Description"
              value={description()}
              onChange={(value) => {
                description.set(value);
                descriptionError.set(null);
              }}
              placeholder="What this agent is for, in a sentence or two"
              error={descriptionError()}
              multiline
              maxLength={500}
              onSubmit={() => void saveDescription()}
              onBlur={() => void saveDescription()}
              testID="agent-description"
            />
          </View>
        </SettingsCell>
        <SettingsDivider />
        <SettingsRow label="Default model" detail="New conversations with this agent start on it.">
          <DefaultModelMenu name={props.name} onError={(message) => modelError.set(message)} />
        </SettingsRow>
      </SettingsGroup>
      <If when={modelError()}>
        <View class="-mt-4 px-3">
          <SettingsNote tone="destructive">{modelError()}</SettingsNote>
        </View>
      </If>
    </>
  );
}

/** The model an agent's new conversations start on: the composer's menu, opening downward, without the effort. */
function DefaultModelMenu(props: { name: string; onError: (message: string | null) => void }) {
  const choices = () => profileModelList(props.name);
  const row = () => profileRow(props.name);
  // Shown while the gateway writes it, so the button follows the pick at once.
  const picking = signal<ModelChoice | null>(null);
  const ask = signal<{ choice: ModelChoice; message: string } | null>(null);
  const current = () => picking() ?? findChoice(choices(), row()?.model ?? null, row()?.provider ?? null);
  const items = computed(() =>
    choices().map((choice) => ({
      id: choice.id,
      label: choice.name,
      tag: choice.tag,
      provider: choice.provider,
      detail: choice.contextWindow ? tokens(choice.contextWindow) : "",
      keywords: [choice.model, choice.providerName, choice.provider],
    })),
  );
  const tabs = computed(() => {
    const seen = new Map<string, string>();
    for (const choice of choices()) if (!seen.has(choice.provider)) seen.set(choice.provider, choice.providerName);
    return [...seen].map(([id, name]) => ({ id, name }));
  });
  const label = () => {
    const model = current()?.model ?? row()?.model;
    return model ? modelName(model) : "Default model";
  };
  const state = () => {
    const now = profileModelListState(props.name);
    return now === "idle" ? "loading" : now;
  };
  const apply = async (choice: ModelChoice, confirmed: boolean) => {
    const name = props.name;
    picking.set(choice);
    props.onError(null);
    const change = await setAgentModel(name, choice.model, choice.provider, confirmed);
    picking.set(null);
    if (change.kind === "confirm") ask.set({ choice, message: change.message });
    else if (change.kind === "failed") props.onError(change.message);
    else void loadProfileModels(name);
  };
  const confirm = () => {
    const pending = ask();
    ask.set(null);
    if (pending) void apply(pending.choice, true);
  };
  return (
    <>
      <ModelMenu
        label={label()}
        provider={current()?.provider ?? row()?.provider ?? null}
        tabs={tabs()}
        items={items()}
        value={current()?.id ?? null}
        onSelect={(id) => {
          const choice = choices().find((c) => c.id === id);
          if (choice && choice.id !== current()?.id) void apply(choice, false);
        }}
        placeholder="Find a model"
        state={state()}
        onRetry={() => void loadProfileModels(props.name)}
        placement="bottom"
        align="end"
        testID="agent-model"
      />
      <Dialog
        open={!!ask()}
        title={ask() ? `Start on ${modelName(ask()!.choice.model)}?` : ""}
        description={ask()?.message || "The gateway asks to confirm this model."}
        onClose={() => ask.set(null)}
        testID="agent-model-confirm"
        actions={
          <>
            <Button label="Cancel" variant="ghost" onPress={() => ask.set(null)} />
            <Button label="Use Model" variant="primary" onPress={confirm} />
          </>
        }
      />
    </>
  );
}

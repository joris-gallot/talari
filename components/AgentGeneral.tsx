// Agent Settings' General section (DESIGN.md, Agent Settings): an agent's picture, color, name, description and default model,
// its voice, its reactions, its checkpoints, and deleting it.
import { type Agent, profileOf } from "../gateway/agent";
import { signal, untracked, View } from "nsh";
import { findChoice, type ModelChoice, modelName } from "../gateway/models";
import { edgeVoices, edgeVoiceTitle, providerName } from "../gateway/voice";
import { defaultProfileId, profileTitle } from "../gateway/profiles";
import { removeAgent } from "../store/agents";
import { agentCheckpoints } from "../store/checkpoints";
import type { ConfigSwitch } from "../store/config-switch";
import { agentReactions } from "../store/reactions";
import { loadProfileModels, profileModelList, profileModelListState } from "../store/models";
import { forgetReadingError, readingErrorOf, readingOf, stopReading } from "../store/speech";
import { agentVoice, loadVoice, setEdgeVoice, toggleVoiceSample, voiceSampleId } from "../store/voice";
import { type AgentChange, agentLabel, chooseAgentAvatar, describeAgent, orderTone, pickedTone, profileAvatar, profileRow, renameAgent, setAgentAvatar, setAgentModel, setAgentTone } from "../store/profiles";
import {
  Button,
  ConfirmDialog,
  Field,
  IconButton,
  LoadFailed,
  LoadingSpinner,
  ProfileAvatar,
  Select,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  savedFlash,
  Switch,
  ToneSwatches,
} from "../ui";
import { ModelChooser, ModelConfirmDialog } from "./ModelChooser";
import { itemOf } from "./ProfilePickers";

const failure = (change: AgentChange | null) => (change?.kind === "failed" ? change.message : null);

/**
 * A field saved as it is left or submitted: what was typed, why the save failed, the Saved flash, and the text last sent,
 * so Return then leaving the field saves once. `saved` is the agent's value now, `null` while it has none.
 */
function savedField(saved: () => string | null, save: (next: string) => Promise<AgentChange>) {
  const value = signal(untracked(saved) ?? "");
  const error = signal<string | null>(null);
  const flash = savedFlash();
  let sent: string | null = null;
  return {
    value,
    error,
    flash,
    change(next: string) {
      value.set(next);
      error.set(null);
      flash.clear();
    },
    async commit() {
      const now = saved();
      const next = value().trim();
      if (now === null || next === now.trim() || next === sent) return;
      sent = next;
      const change = await save(next);
      error.set(failure(change));
      if (change.kind === "saved") flash.flash();
      else sent = null;
    },
  };
}

/** The agent's General tab: its picture, name, description and default model, each saved as it changes. */
export function AgentGeneral(props: { name: Agent }) {
  const row = () => profileRow(props.name);
  const avatarError = signal<string | null>(null);
  const modelError = signal<string | null>(null);
  const toneError = signal<string | null>(null);
  const sendingAvatar = signal(false);
  // Each takes the agent's value as the section mounts (once per agent).
  const title = savedField(
    () => {
      const now = row();
      return now ? profileTitle(now) : null;
    },
    (next) => renameAgent(props.name, next),
  );
  const description = savedField(
    () => {
      const now = row();
      return now ? (now.description ?? "") : null;
    },
    (next) => describeAgent(props.name, next),
  );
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
      <SettingsGroup
        testID="agent-card"
        footnote={modelError() || toneError() ? <SettingsNote tone="destructive">{modelError() ?? toneError()}</SettingsNote> : undefined}
      >
        <SettingsCell>
          <View class="flex-row items-center gap-4 py-1">
            <ProfileAvatar item={itemOf(props.name)} size="lg" />
            <View class="min-w-0 flex-1 gap-2">
              <View class="flex-row items-center gap-2">
                <Button
                  label="Choose Image"
                  size="sm"
                  loading={sendingAvatar()}
                  onPress={() => void sendAvatar(() => chooseAgentAvatar(props.name))}
                />
                <If when={!sendingAvatar() && (row()?.has_avatar || profileAvatar(props.name))}>
                  <Button label="Remove" size="sm" variant="ghost" onPress={() => void sendAvatar(() => setAgentAvatar(props.name, null))} />
                </If>
              </View>
              <SettingsNote error={avatarError()}>PNG, JPEG or WebP, shown in a circle.</SettingsNote>
            </View>
          </View>
        </SettingsCell>
        <SettingsDivider />
        <SettingsRow label="Color" detail="Behind its initial while it has no picture.">
          <AgentColor name={props.name} onError={(message) => toneError.set(message)} />
        </SettingsRow>
        <SettingsDivider />
        <SettingsCell>
          <View class="gap-3 py-1">
            <Field
              label="Name"
              value={title.value()}
              onChange={title.change}
              placeholder={row()?.display_name?.trim() || profileOf(props.name)}
              help={`Empty, the agent goes by its id, ${profileOf(props.name)}.`}
              error={title.error()}
              saved={title.flash.shown()}
              maxLength={64}
              returnKeyType="done"
              onSubmit={() => void title.commit()}
              onBlur={() => void title.commit()}
              testID="agent-name"
            />
            <Field
              label="Description"
              value={description.value()}
              onChange={description.change}
              placeholder="What this agent is for, in a sentence or two"
              help="Hermes reads it to pick this agent for a task."
              error={description.error()}
              saved={description.flash.shown()}
              multiline
              maxLength={500}
              onSubmit={() => void description.commit()}
              onBlur={() => void description.commit()}
              testID="agent-description"
            />
          </View>
        </SettingsCell>
        <SettingsDivider />
        <SettingsRow label="Default model" detail="New conversations with this agent start on it.">
          <DefaultModelMenu name={props.name} onError={(message) => modelError.set(message)} />
        </SettingsRow>
      </SettingsGroup>
      <AgentVoice name={props.name} />
      <AgentSwitch
        name={props.name}
        setting={agentReactions}
        label="Reactions"
        detail="It sees the emoji you leave on messages, and can react to yours."
        reading="Reading the agent's reactions"
        unread="Whether the agent reacts could not be read."
        testID="agent-reactions"
      />
      <AgentSwitch
        name={props.name}
        setting={agentCheckpoints}
        label="Checkpoints"
        detail="Hermes keeps a copy of the files before the agent changes them, so the panel's Changes shows what a conversation changed. New conversations follow it."
        reading="Reading the agent's checkpoints"
        unread="Whether the agent keeps checkpoints could not be read."
        testID="agent-checkpoints"
      />
      <If when={!row()?.is_default && props.name !== defaultProfileId}>
        <DeleteAgent name={props.name} />
      </If>
    </>
  );
}

/** The agent's color among the theme's: shown picked at once, and back as it was if the gateway refuses it. */
function AgentColor(props: { name: Agent; onError: (message: string | null) => void }) {
  // `undefined` while nothing is being written.
  const picking = signal<number | null | undefined>(undefined);
  const pick = async (tone: number | null) => {
    if (tone === pickedTone(props.name)) return;
    picking.set(tone);
    props.onError(null);
    const change = await setAgentTone(props.name, tone);
    picking.set(undefined);
    if (change.kind === "failed") props.onError(change.message);
  };
  return (
    <ToneSwatches
      label="Color"
      value={picking() !== undefined ? (picking() ?? null) : pickedTone(props.name)}
      automatic={orderTone(props.name)}
      automaticReason="from its place among the agents"
      onChange={(tone) => void pick(tone)}
      testID="agent-color"
    />
  );
}

const voiceOptions = edgeVoices.map((voice) => ({ value: voice.id, title: voice.name, group: voice.language, keywords: [voice.language] }));

/** The voice its replies are read aloud with: an Edge voice picked here, another provider's only named. */
function AgentVoice(props: { name: Agent }) {
  const error = signal<string | null>(null);
  untracked(() => void loadVoice(props.name));
  const read = () => agentVoice(props.name);
  const voice = () => {
    const now = read();
    return now?.state === "ready" ? now.voice : null;
  };
  const sample = () => readingOf(voiceSampleId(props.name));
  const note = () => error() ?? readingErrorOf(voiceSampleId(props.name));
  const pick = async (voice: string) => {
    // The sample playing is the old voice's.
    if (sample()) stopReading();
    forgetReadingError();
    error.set(null);
    error.set(await setEdgeVoice(props.name, voice));
  };
  return (
    <SettingsGroup footnote={note() ? <SettingsNote tone="destructive">{note()}</SettingsNote> : undefined} testID="agent-voice">
      <If
        when={voice()}
        else={
          <If
            when={read()?.state === "failed"}
            else={
              <SettingsRow label="Voice">
                <LoadingSpinner label="Reading the agent's voice" size="sm" />
              </SettingsRow>
            }
          >
            <SettingsCell>
              <View class="py-1">
                <LoadFailed message="The agent's voice could not be read." onRetry={() => void loadVoice(props.name)} />
              </View>
            </SettingsCell>
          </If>
        }
      >
        {(known) => (
          <SettingsRow
            label="Voice"
            detail={
              known().edgeVoice
                ? "Replies are read aloud with it. Pick one that speaks your language, or a Multilingual one."
                : `Replies are read aloud by ${providerName(known().provider)}, whose voice is set in Hermes.`
            }
          >
            <View class="flex-row items-center gap-1">
              <If when={known().edgeVoice}>
                {(edge) => (
                  <Select
                    label="Voice"
                    value={edge()}
                    valueTitle={edgeVoiceTitle(edge())}
                    options={voiceOptions}
                    onChange={(next) => void pick(next)}
                    testID="agent-voice-pick"
                  />
                )}
              </If>
              <IconButton
                icon={sample() === "playing" ? "square" : "volume-2"}
                swap={["volume-2", "square"]}
                loading={sample() === "loading"}
                label={sample() ? "Stop" : "Listen"}
                size="sm"
                onPress={() => toggleVoiceSample(props.name)}
              />
            </View>
          </SettingsRow>
        )}
      </If>
    </SettingsGroup>
  );
}

/** A yes or no of the agent's config, as a switch: written to its config, and back as it was if the gateway refuses it. */
function AgentSwitch(props: {
  name: Agent;
  setting: ConfigSwitch;
  label: string;
  detail: string;
  /** The spinner's label while it is read, and the line when it could not be. */
  reading: string;
  unread: string;
  testID: string;
}) {
  const error = signal<string | null>(null);
  untracked(() => void props.setting.load(props.name));
  const read = () => props.setting.of(props.name);
  const on = () => {
    const now = read();
    return now?.state === "ready" && now.on;
  };
  return (
    <SettingsGroup footnote={error() ? <SettingsNote tone="destructive">{error()}</SettingsNote> : undefined} testID={props.testID}>
      <If
        when={read()?.state === "ready"}
        else={
          <If
            when={read()?.state === "failed"}
            else={
              <SettingsRow label={props.label}>
                <LoadingSpinner label={props.reading} size="sm" />
              </SettingsRow>
            }
          >
            <SettingsCell>
              <View class="py-1">
                <LoadFailed message={props.unread} onRetry={() => void props.setting.load(props.name)} />
              </View>
            </SettingsCell>
          </If>
        }
      >
        <SettingsCell>
          <Switch
            label={props.label}
            detail={props.detail}
            checked={on()}
            onChange={async (on) => {
              error.set(null);
              error.set(await props.setting.set(props.name, on));
            }}
            testID={`${props.testID}-switch`}
          />
        </SettingsCell>
      </If>
    </SettingsGroup>
  );
}

/** Delete Agent, at the end of General: asks first, then deletes the agent and all it holds on the gateway. */
function DeleteAgent(props: { name: Agent }) {
  const asking = signal(false);
  const deleting = signal(false);
  const error = signal<string | null>(null);
  const label = () => agentLabel(props.name);
  const remove = async () => {
    deleting.set(true);
    error.set(null);
    const done = await removeAgent(props.name);
    deleting.set(false);
    if (done.kind === "failed") error.set(done.message);
  };
  return (
    <>
      <SettingsGroup footnote={error() ? <SettingsNote tone="destructive">{error()}</SettingsNote> : undefined} testID="agent-delete">
        <SettingsRow label="Delete Agent" detail="Its conversations, personality and settings are deleted from the gateway with it.">
          <Button label="Delete Agent" variant="danger" loading={deleting()} onPress={() => !deleting() && asking.set(true)} />
        </SettingsRow>
      </SettingsGroup>
        <ConfirmDialog
          open={asking()}
          title={`Delete ${label()}?`}
          description={`${label()}'s conversations, personality and settings are deleted from the gateway. This can't be undone.`}
          confirmLabel="Delete"
          onConfirm={() => void remove()}
          onClose={() => asking.set(false)}
          testID="agent-delete-confirm"
        />
    </>
  );
}

/** The model an agent's new conversations start on: the composer's menu, opening downward, without the effort. */
function DefaultModelMenu(props: { name: Agent; onError: (message: string | null) => void }) {
  const choices = () => profileModelList(props.name);
  const row = () => profileRow(props.name);
  // Shown while the gateway writes it, so the button follows the pick at once.
  const picking = signal<ModelChoice | null>(null);
  const ask = signal<{ choice: ModelChoice; message: string } | null>(null);
  const current = () => picking() ?? findChoice(choices(), row()?.model ?? null, row()?.provider ?? null);
  const label = () => {
    const model = current()?.model ?? row()?.model;
    return model ? modelName(model) : "Default model";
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
        <ModelChooser
          choices={choices()}
          current={current()}
          label={label()}
          provider={row()?.provider ?? null}
          onPick={(choice) => {
            if (choice.id !== current()?.id) void apply(choice, false);
          }}
          state={profileModelListState(props.name)}
          onRetry={() => void loadProfileModels(props.name)}
          placement="bottom"
          align="end"
          testID="agent-model"
        />
        <ModelConfirmDialog
          ask={ask()}
          question="Start on"
          confirmLabel="Use Model"
          onConfirm={confirm}
          onClose={() => ask.set(null)}
          testID="agent-model-confirm"
        />
    </>
  );
}

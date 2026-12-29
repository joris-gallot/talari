// The provider each toolset of an agent uses (DESIGN.md, Agent Settings, Tools): the line under its switch, and the
// dialog that picks it, saves its keys, runs its setup and picks its model.
import { effect, Scroll, signal, Text, untracked, View } from "nsh";
import type { ProfileToolset } from "../gateway/protocol";
import { type ProviderStatus, type SetupNeed, setupNeed, type ToolProvider, toolsCommand, toolsetLabel } from "../gateway/tools";
import { installProviderSetup, pickProvider, pickToolModel, saveProviderKeys, toolsetProviders } from "../store/tools";
import { Button, CopyButton, Dialog, Field, Icon, RadioRow, Select, SettingsNote } from "../ui";

const needs: Record<SetupNeed, string> = {
  provider: "Needs a provider",
  keys: "Needs its key",
  "sign-in": "Needs a sign-in",
  setup: "Needs its setup",
};

const states: Record<ProviderStatus, string> = {
  ready: "Ready",
  needs_keys: "Needs a key",
  needs_auth: "Needs a sign-in",
  needs_setup: "Needs its setup",
};

// Hermes says a provider's price in a word ("paid"): shown capitalized.
const priceOf = (provider: ToolProvider) => (provider.price ? provider.price[0].toUpperCase() + provider.price.slice(1) : null);

/** Under a toolset's switch: the provider it uses, or why it cannot work while it is on; Provider… opens its dialog. */
export function ProviderLine(props: { agent: string; toolset: ProfileToolset; onOpen: () => void }) {
  const setup = () => {
    const read = toolsetProviders(props.agent, props.toolset.name);
    return read?.state === "ready" ? read.setup : null;
  };
  const need = () => {
    const known = setup();
    return known && props.toolset.enabled ? setupNeed(props.toolset.name, known) : null;
  };
  const using = () => setup()?.active ?? "Hermes' default";
  return (
    <If when={setup()}>
      <View class="flex-row items-center gap-2 pl-6.5 pt-1">
        <View class="min-w-0 flex-1 flex-row items-center gap-1.5">
          <If when={need()} else={<Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{using()}</Text>}>
            {(missing) => (
              <>
                <Icon name="circle-alert" size="xs" tone="warning" />
                <Text class="text-xs text-warning" style={{ numberOfLines: 1 }}>
                  {needs[missing()]}
                </Text>
              </>
            )}
          </If>
        </View>
        <View class="-my-1">
          <Button label="Provider…" name={`${toolsetLabel(props.toolset)} Provider`} variant="ghost" size="sm" onPress={props.onOpen} />
        </View>
      </View>
    </If>
  );
}

/** A toolset's providers: the one in use picked at once, then its keys, sign-in or setup, and its model. */
export function ProviderDialog(props: { agent: string; toolset: ProfileToolset | null; onClose: () => void }) {
  const name = () => props.toolset?.name ?? "";
  const read = () => {
    const value = props.toolset ? toolsetProviders(props.agent, props.toolset.name) : null;
    return value?.state === "ready" ? value : null;
  };
  const inUse = () => read()?.setup?.providers.find((provider) => provider.active) ?? null;
  const label = () => (props.toolset ? toolsetLabel(props.toolset) : "");
  return (
    <Dialog
      open={props.toolset !== null}
      title={label()}
      description={`Which service ${label()} uses for this agent. A pick is saved at once.`}
      onClose={props.onClose}
      large
      testID="provider-dialog"
      actions={<Button label="Done" variant="ghost" onPress={props.onClose} />}
    >
      <Scroll class="-mx-5 flex-1 border-y border-border" contentClass="gap-4 px-4 py-3">
        <View role="radiogroup" accessibilityLabel={`${label()} providers`} class="gap-0.5">
          <Each of={read()?.setup?.providers ?? []} key={(provider) => provider.name}>
            {(provider) => (
              <RadioRow
                label={provider().name}
                note={priceOf(provider())}
                detail={provider().about || undefined}
                state={{ text: states[provider().status], ready: provider().status === "ready" }}
                picked={provider().active}
                busy={read()?.picking === provider().name}
                disabled={!!read()?.picking}
                onPress={() => void pickProvider(props.agent, name(), provider().name)}
                testID={`provider-option-${provider().name}`}
              />
            )}
          </Each>
          <If when={read()?.error?.at === "list"}>
            <View class="px-2 pt-1">
              <SettingsNote tone="destructive">{read()!.error!.message}</SettingsNote>
            </View>
          </If>
        </View>
        <If when={inUse()}>{(provider) => <InUse agent={props.agent} toolset={name()} provider={provider()} />}</If>
      </Scroll>
    </Dialog>
  );
}

/** What the provider in use still needs (its keys, a sign-in, its setup), and its model. */
function InUse(props: { agent: string; toolset: string; provider: ToolProvider }) {
  const read = () => {
    const value = toolsetProviders(props.agent, props.toolset);
    return value?.state === "ready" ? value : null;
  };
  const typed = signal<Record<string, string>>({});
  // Another provider's keys are not this one's.
  effect(() => {
    void props.provider.name;
    untracked(() => typed.set({}));
  });
  const anyTyped = () => Object.values(typed()).some((value) => value.trim());
  const save = async () => {
    if (await saveProviderKeys(props.agent, props.toolset, typed())) typed.set({});
  };
  const errorAt = (at: "keys" | "install" | "model") => (read()?.error?.at === at ? read()!.error!.message : null);
  const command = () => toolsCommand(props.agent);
  return (
    <View class="gap-4 px-2">
      <If when={props.provider.keys.length}>
        <View class="gap-3">
          <Each of={props.provider.keys} key={(key) => key.key}>
            {(key) => (
              <Field
                label={key().prompt}
                value={typed()[key().key] ?? ""}
                onChange={(value) => typed.update((now) => ({ ...now, [key().key]: value }))}
                masked
                placeholder={key().set ? "••••••••••••" : key().key}
                help={key().set ? "Saved on the gateway. Type a new one to replace it." : key().url ? `Get one at ${key().url}` : "Not set."}
                onSubmit={() => void save()}
                testID={`provider-key-${key().key}`}
              />
            )}
          </Each>
          <View class="flex-row items-center gap-3">
            <Button label="Save Keys" variant="primary" size="sm" disabled={!anyTyped()} loading={read()?.busy === "keys"} onPress={() => void save()} />
            <If when={errorAt("keys")}>{(message) => <SettingsNote tone="destructive">{message()}</SettingsNote>}</If>
          </View>
        </View>
      </If>
      <If when={props.provider.status === "needs_auth"}>
        <View class="flex-row items-center gap-2">
          <View class="min-w-0 flex-1">
            <SettingsNote>{`Sign in on the gateway's machine: ${command()}`}</SettingsNote>
          </View>
          <CopyButton text={command()} label="Copy the command" />
        </View>
      </If>
      <If when={props.provider.status === "needs_setup" ? props.provider.setup : null}>
        {(key) => (
          <View class="flex-row items-center gap-3">
            <Button label="Install" size="sm" loading={read()?.busy === "install"} onPress={() => void installProviderSetup(props.agent, props.toolset, key())} />
            <SettingsNote tone={errorAt("install") ? "destructive" : "muted"}>{errorAt("install") ?? "Hermes installs what it needs on the gateway's machine."}</SettingsNote>
          </View>
        )}
      </If>
      <If when={read()?.models}>
        {(catalog) => (
          <View class="gap-1.5">
            <View class="flex-row items-center justify-between gap-3">
              <Text class="text-sm font-medium text-foreground">Model</Text>
              <Select
                label="Model"
                value={catalog().current}
                options={catalog().models.map((model) => ({ value: model.id, title: model.title }))}
                onChange={(model) => void pickToolModel(props.agent, props.toolset, model)}
                testID="provider-model"
              />
            </View>
            <If when={errorAt("model")}>{(message) => <SettingsNote tone="destructive">{message()}</SettingsNote>}</If>
          </View>
        )}
      </If>
    </View>
  );
}

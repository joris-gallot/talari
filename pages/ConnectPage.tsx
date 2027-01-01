// First run (or after Disconnect): the gateway's address and its session token, a server reached over SSH, or a
// gateway kept before.
import { signal, Text, View } from "nsh";
import { ConnectFields, connectForm } from "../components/ConnectFields";
import {
  connectFailure,
  connectKept,
  connectLocal,
  findLocalHermes,
  localFailure,
  localHermes,
  localOrigin,
  type SavedGateway,
  savedGateways,
  TokenMissing,
} from "../store/connection";
import { Button, SettingsGroup, SettingsList, SettingsRow, WindowBar } from "../ui";

export function ConnectPage() {
  const form = connectForm("http://127.0.0.1:9120");
  const switching = signal<string | null>(null);
  const switchErrors = signal<Record<string, string>>({});
  const local = signal<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  void findLocalHermes();
  const submit = () => void form.submit();

  const connectSaved = async (gateway: SavedGateway) => {
    if (switching() || form.busy()) return;
    switching.set(gateway.id);
    switchErrors.set({});
    try {
      await connectKept(gateway.id);
    } catch (error) {
      if (!(error instanceof TokenMissing)) return void switchErrors.set({ [gateway.id]: connectFailure(error).message });
      form.askToken(gateway.origin, error);
    } finally {
      switching.set(null);
    }
  };

  const connectHere = async () => {
    if (local().busy || form.busy()) return;
    local.set({ busy: true, error: null });
    try {
      await connectLocal();
      local.set({ busy: false, error: null });
    } catch (error) {
      local.set({ busy: false, error: localFailure(error) });
    }
  };

  return (
    <View class="flex-1 bg-background">
      <WindowBar />
      <View class="flex-1 items-center justify-center px-6 pb-11">
        <View class="w-full max-w-sm gap-6">
          <View class="gap-1.5">
            <Text role="header" class="text-xl font-semibold text-foreground">
              Connect to Hermes
            </Text>
            <Text class="text-sm text-muted-foreground">
              Talari talks to a running Hermes gateway: its Webapp's address, or its server over SSH.
            </Text>
          </View>
          <If when={localHermes()}>
            <SettingsGroup title="On This Mac" testID="local-hermes">
              <SettingsRow label="Hermes" detail="Its Webapp's session token is on this Mac: no need to paste it." meta={localOrigin} error={local().error}>
                <Button label="Connect" name="Connect to the Hermes on this Mac" size="sm" variant="primary" loading={local().busy} onPress={() => void connectHere()} />
              </SettingsRow>
            </SettingsGroup>
          </If>
          <ConnectFields form={form} testID="connect" onDone={submit} />
          <Button label={form.busy() ? "Connecting" : "Connect"} variant="primary" loading={form.busy()} onPress={submit} />
          <If when={savedGateways().length}>
            <SettingsGroup title="Saved Gateways" testID="saved-gateways">
              <SettingsList of={savedGateways()} key={(gateway) => gateway.id}>
                {(gateway) => (
                  <SettingsRow label={gateway().name} meta={gateway().origin} error={switchErrors()[gateway().id] ?? null}>
                    <Button
                      label="Connect"
                      name={`Connect to “${gateway().name}”`}
                      size="sm"
                      loading={switching() === gateway().id}
                      onPress={() => void connectSaved(gateway())}
                    />
                  </SettingsRow>
                )}
              </SettingsList>
            </SettingsGroup>
          </If>
        </View>
      </View>
    </View>
  );
}

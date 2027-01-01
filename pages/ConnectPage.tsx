// First run (or after Disconnect): the gateway's address and its session token, a server reached over SSH, or a
// gateway kept before.
import { signal, Text, View } from "nsh";
import { ConnectFields, connectForm } from "../components/ConnectFields";
import { LocalHermes } from "../components/LocalHermes";
import { connectFailure, connectKept, type SavedGateway, savedGateways, TokenMissing } from "../store/connection";
import { Button, SettingsGroup, SettingsList, SettingsRow, WindowBar } from "../ui";

export function ConnectPage() {
  const form = connectForm("http://127.0.0.1:9120");
  const switching = signal<string | null>(null);
  const switchErrors = signal<Record<string, string>>({});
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
          <LocalHermes busy={form.busy()} />
          <ConnectFields form={form} testID="connect" onDone={submit} />
          <Button label={form.busy() ? "Connecting" : "Connect"} variant="primary" loading={form.busy()} onPress={submit} />
          <If when={savedGateways().length}>
            <SettingsGroup title="Saved Gateways" testID="saved-gateways">
              <SettingsList of={savedGateways()} key={(gateway) => gateway.id}>
                {(gateway) => (
                  <SettingsRow label={gateway().name} address={gateway().origin} error={switchErrors()[gateway().id] ?? null}>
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

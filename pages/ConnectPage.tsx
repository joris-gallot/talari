// First run (or after Disconnect): the gateway's address and its session token, a server reached over SSH, or a
// gateway kept before.
import type { InputRef } from "nsh";
import { signal, Text, View } from "nsh";
import { parseAddress } from "../gateway/protocol";
import { readDestination } from "../gateway/ssh";
import {
  addressErrors,
  connectFailure,
  connectKept,
  connectLocal,
  connectSsh,
  type ConnectWay,
  connectWays,
  connectWith,
  findLocalHermes,
  localFailure,
  localHermes,
  localOrigin,
  missingToken,
  type SavedGateway,
  savedGateways,
  serverHelp,
  TokenMissing,
} from "../store/connection";
import { Button, Field, Segmented, SettingsGroup, SettingsList, SettingsRow, WindowBar } from "../ui";

export function ConnectPage() {
  const way = signal<ConnectWay>("address");
  const server = signal("");
  const address = signal("http://127.0.0.1:9120");
  const token = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<{ field: "address" | "token"; message: string } | null>(null);
  const switching = signal<string | null>(null);
  const switchErrors = signal<Record<string, string>>({});
  const local = signal<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  let addressField: InputRef | undefined;
  let serverField: InputRef | undefined;
  void findLocalHermes();
  let tokenField: InputRef | undefined;

  const parsed = () => parseAddress(address());
  const addressError = () => {
    const result = parsed();
    if (tried() && !result.ok) return addressErrors[result.reason];
    return failure()?.field === "address" ? failure()!.message : null;
  };
  const tokenError = () => {
    if (tried() && !token().trim()) return missingToken;
    return failure()?.field === "token" ? failure()!.message : null;
  };
  const destination = () => readDestination(server());
  const serverError = () => {
    const result = destination();
    if (tried() && !result.ok) return result.error;
    return failure()?.message ?? null;
  };

  const submitSsh = async () => {
    const result = destination();
    if (!result.ok) return serverField?.focus();
    busy.set(true);
    try {
      await connectSsh(result.origin);
    } catch (error) {
      failure.set(connectFailure(error));
      serverField?.focus();
    } finally {
      busy.set(false);
    }
  };

  const submit = async () => {
    if (busy()) return;
    tried.set(true);
    failure.set(null);
    if (way() === "ssh") return submitSsh();
    const result = parsed();
    if (!result.ok) return addressField?.focus();
    if (!token().trim()) return tokenField?.focus();
    busy.set(true);
    try {
      await connectWith({ origin: result.origin, token: token().trim() });
    } catch (error) {
      const next = connectFailure(error);
      failure.set(next);
      (next.field === "token" ? tokenField : addressField)?.focus();
    } finally {
      busy.set(false);
    }
  };

  const connectSaved = async (gateway: SavedGateway) => {
    if (switching() || busy()) return;
    switching.set(gateway.id);
    switchErrors.set({});
    try {
      await connectKept(gateway.id);
    } catch (error) {
      if (!(error instanceof TokenMissing)) return void switchErrors.set({ [gateway.id]: connectFailure(error).message });
      address.set(gateway.origin);
      token.set("");
      failure.set(connectFailure(error));
      tokenField?.focus();
    } finally {
      switching.set(null);
    }
  };

  const connectHere = async () => {
    if (local().busy || busy()) return;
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
          <View class="flex-row">
            <Segmented
              label="Connect With"
              options={connectWays}
              value={way()}
              onChange={(value) => {
                way.set(value);
                tried.set(false);
                failure.set(null);
              }}
              testID="connect-way"
            />
          </View>
          <If when={way() === "ssh"}>
            <Field
              label="Server"
              value={server()}
              onChange={(value) => {
                server.set(value);
                failure.set(null);
              }}
              placeholder="you@server"
              error={serverError()}
              help={serverHelp}
              keyboardType="url"
              returnKeyType="done"
              onSubmit={() => void submit()}
              ref={(input) => (serverField = input)}
              testID="ssh-server"
            />
          </If>
          <If when={way() === "address"}>
            <View class="gap-4">
              <Field
                label="Gateway address"
                value={address()}
                onChange={(value) => {
                  address.set(value);
                  if (failure()?.field === "address") failure.set(null);
                }}
                error={addressError()}
                help="On the machine Hermes runs on: hermes webapp"
                copy={{ text: "hermes webapp", label: "Copy the Webapp command" }}
                keyboardType="url"
                returnKeyType="next"
                onSubmit={() => tokenField?.focus()}
                ref={(input) => (addressField = input)}
              />
              <Field
                label="Session token"
                value={token()}
                onChange={(value) => {
                  token.set(value);
                  if (failure()?.field === "token") failure.set(null);
                }}
                error={tokenError()}
                help="On the server: cat ~/.hermes/webapp/session-token"
                copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the token command" }}
                masked
                returnKeyType="done"
                onSubmit={() => void submit()}
                ref={(input) => (tokenField = input)}
              />
            </View>
          </If>
          <Button label={busy() ? "Connecting" : "Connect"} variant="primary" loading={busy()} onPress={() => void submit()} />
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

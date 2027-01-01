// Settings, Gateway: the gateways Talari keeps, each connected, the one the window shows, a new session token for it,
// and disconnecting; on the web, the demo's gateway only.
import { effect, platform, signal, Text, untracked, View } from "nsh";
import { ConnectionStatus } from "../../components/ConnectionStatus";
import { parseAddress } from "../../gateway/protocol";
import {
  addressErrors,
  connectFailure,
  connectionSettings,
  connectWith,
  currentGateway,
  disconnect,
  missingToken,
  removeGateway,
  renameGateway,
  replaceToken,
  type SavedGateway,
  savedGateways,
  switchGateway,
  TokenMissing,
} from "../../store/connection";
import { closeSettings } from "../../store/settings";
import {
  Button,
  ConfirmDialog,
  Dialog,
  Field,
  MenuButton,
  MenuItem,
  MenuSeparator,
  PageColumn,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsList,
  SettingsNote,
  SettingsRow,
} from "../../ui";

const web = platform.os === "web";

export function GatewayPage() {
  const token = signal("");
  const disconnecting = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const saved = signal(false);
  // Add Gateway's dialog: closed (`null`), or open on an address (a kept gateway's whose token is gone, else empty).
  const adding = signal<string | null>(null);
  const renaming = signal<SavedGateway | null>(null);
  const removing = signal<SavedGateway | null>(null);
  const switching = signal<string | null>(null);
  const switchErrors = signal<Record<string, string>>({});

  const save = async () => {
    saved.set(false);
    if (!token().trim()) return error.set(missingToken);
    error.set(null);
    busy.set(true);
    try {
      await replaceToken(token().trim());
      token.set("");
      saved.set(true);
    } catch (failure) {
      error.set(connectFailure(failure).message);
    } finally {
      busy.set(false);
    }
  };

  const connect = async (gateway: SavedGateway) => {
    if (switching()) return;
    switching.set(gateway.id);
    switchErrors.set({});
    try {
      await switchGateway(gateway.id);
    } catch (failure) {
      if (failure instanceof TokenMissing) adding.set(gateway.origin);
      else switchErrors.set({ [gateway.id]: connectFailure(failure).message });
    } finally {
      switching.set(null);
    }
  };

  return (
    <PageColumn>
      <If when={!web}>
        <SettingsGroup
          title="Gateways"
          action={<Button label="Add Gateway" icon="plus" size="sm" variant="ghost" onPress={() => adding.set("")} />}
          footnote={<SettingsNote>Talari stays connected to each and shows one at a time. It keeps each token in your keychain.</SettingsNote>}
          testID="gateways"
        >
          <SettingsList of={savedGateways()} key={(gateway) => gateway.id}>
            {(gateway) => (
              <GatewayRow
                gateway={gateway()}
                current={currentGateway()?.id === gateway().id}
                switching={switching() === gateway().id}
                error={switchErrors()[gateway().id] ?? null}
                onConnect={() => void connect(gateway())}
                onRename={() => renaming.set(gateway())}
                onRemove={() => (currentGateway()?.id === gateway().id ? disconnecting.set(true) : removing.set(gateway()))}
              />
            )}
          </SettingsList>
        </SettingsGroup>
      </If>
      <If when={web}>
        <SettingsGroup
          title="Connection"
          footnote={<SettingsNote>This demo talks to a scripted gateway running in your browser. The Mac app connects to your own Hermes gateway.</SettingsNote>}
        >
          <SettingsRow label="Address">
            <Text class="text-sm text-muted-foreground">In your browser</Text>
          </SettingsRow>
          <SettingsDivider />
          <SettingsRow label="Status">
            <View class="flex-row items-center gap-2">
              <ConnectionStatus />
            </View>
          </SettingsRow>
        </SettingsGroup>
      </If>
      <If when={!web && connectionSettings()}>
        <SettingsGroup
          title="Session token"
          footnote={<SettingsNote>Talari keeps it in your keychain. The gateway checks a new one before it replaces the old.</SettingsNote>}
        >
          <SettingsCell>
            <View class="gap-3 py-1">
              <Field
                label="New token"
                value={token()}
                onChange={(value) => {
                  token.set(value);
                  error.set(null);
                  saved.set(false);
                }}
                error={error()}
                help="On the server: cat ~/.hermes/webapp/session-token"
                copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the command" }}
                masked
                returnKeyType="done"
                onSubmit={() => void save()}
              />
              <View class="flex-row items-center justify-end gap-2">
                <If when={saved()}>
                  <Text class="text-xs text-muted-foreground" accessibilityLiveRegion="polite">
                    Saved
                  </Text>
                </If>
                <Button label={busy() ? "Checking" : "Save Token"} loading={busy()} onPress={() => void save()} />
              </View>
            </View>
          </SettingsCell>
        </SettingsGroup>
        <SettingsGroup>
          <SettingsRow label="Disconnect" detail="Forgets this gateway and its token. Talari shows another gateway it keeps, or the connect screen.">
            <Button label="Disconnect" variant="danger" onPress={() => disconnecting.set(true)} />
          </SettingsRow>
        </SettingsGroup>
      </If>
      <If when={!web}>
        <ConfirmDialog
          open={disconnecting()}
          title="Disconnect from this gateway?"
          description="Talari forgets its address and its token. To connect again, you will need the session token from the gateway."
          confirmLabel="Disconnect"
          onConfirm={() => {
            closeSettings();
            void disconnect();
          }}
          onClose={() => disconnecting.set(false)}
          testID="disconnect-dialog"
        />
        <ConfirmDialog
          open={!!removing()}
          title={`Remove “${removing()?.name ?? ""}”?`}
          description="Talari forgets its address and its token. To connect to it again, you will need the session token from the gateway."
          confirmLabel="Remove"
          onConfirm={() => {
            const gateway = removing();
            if (gateway) void removeGateway(gateway.id);
          }}
          onClose={() => removing.set(null)}
          testID="remove-gateway-dialog"
        />
        <AddGatewayDialog address={adding()} onClose={() => adding.set(null)} />
        <RenameGatewayDialog gateway={renaming()} onClose={() => renaming.set(null)} />
      </If>
    </PageColumn>
  );
}

function GatewayRow(props: {
  gateway: SavedGateway;
  current: boolean;
  switching: boolean;
  error: string | null;
  onConnect: () => void;
  onRename: () => void;
  onRemove: () => void;
}) {
  return (
    <SettingsCell>
      <View class="flex-row items-center gap-3">
        <View class="min-w-0 flex-1 gap-0.5">
          <Text class="text-sm text-card-foreground" style={{ numberOfLines: 1 }}>
            {props.gateway.name}
          </Text>
          <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
            {props.gateway.origin}
          </Text>
          <If when={props.error}>
            <View selectable>
              <Text class="text-xs text-destructive">{props.error}</Text>
            </View>
          </If>
        </View>
        <View class="flex-row items-center gap-2">
          <ConnectionStatus gateway={props.gateway.id} />
        </View>
        <If when={!props.current}>
          <Button label="Switch" name={`Switch to “${props.gateway.name}”`} size="sm" loading={props.switching} onPress={props.onConnect} />
        </If>
        <MenuButton icon="ellipsis" label={`More for “${props.gateway.name}”`}>
          <MenuItem icon="pencil" label="Rename" onSelect={props.onRename} testID="gateway-rename" />
          <MenuSeparator />
          <MenuItem icon="trash-2" label={props.current ? "Disconnect" : "Remove"} destructive onSelect={props.onRemove} testID="gateway-remove" />
        </MenuButton>
      </View>
    </SettingsCell>
  );
}

/** Add Gateway: an address, its session token and a name, checked, kept and connected to. */
function AddGatewayDialog(props: { address: string | null; onClose: () => void }) {
  const address = signal("");
  const token = signal("");
  const name = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<{ field: "address" | "token"; message: string } | null>(null);
  // A kept gateway's address, when its token is gone, tells why the dialog opened.
  effect(() => {
    const opened = props.address;
    if (opened === null) return;
    untracked(() => {
      address.set(opened);
      token.set("");
      name.set("");
      tried.set(false);
      failure.set(opened ? connectFailure(new TokenMissing()) : null);
    });
  });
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
  const close = () => {
    if (!busy()) props.onClose();
  };
  const submit = async () => {
    tried.set(true);
    failure.set(null);
    const result = parsed();
    if (!result.ok || !token().trim() || busy()) return;
    busy.set(true);
    try {
      await connectWith({ origin: result.origin, token: token().trim() }, name());
      busy.set(false);
      close();
    } catch (error) {
      failure.set(connectFailure(error));
      busy.set(false);
    }
  };
  return (
    <Dialog
      open={props.address !== null}
      title="Add Gateway"
      description="Talari checks the token, keeps the gateway with the others and connects to it."
      onClose={close}
      testID="add-gateway-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label={busy() ? "Connecting" : "Connect"} variant="primary" loading={busy()} onPress={() => void submit()} />
        </>
      }
    >
      <View class="gap-4">
        <Field
          label="Gateway address"
          value={address()}
          onChange={(value) => {
            address.set(value);
            if (failure()?.field === "address") failure.set(null);
          }}
          placeholder="http://127.0.0.1:9120"
          error={addressError()}
          keyboardType="url"
          returnKeyType="next"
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
          copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the command" }}
          masked
          returnKeyType="next"
        />
        <Field
          label="Name"
          value={name()}
          onChange={(value) => name.set(value)}
          placeholder="Home server"
          help="How Talari lists it. Optional: its address until you name it."
          maxLength={60}
          returnKeyType="done"
          onSubmit={() => void submit()}
        />
      </View>
    </Dialog>
  );
}

function RenameGatewayDialog(props: { gateway: SavedGateway | null; onClose: () => void }) {
  const name = signal("");
  effect(() => {
    const gateway = props.gateway;
    if (gateway) untracked(() => name.set(gateway.name));
  });
  const save = () => {
    const gateway = props.gateway;
    if (gateway) void renameGateway(gateway.id, name());
    props.onClose();
  };
  return (
    <Dialog
      open={!!props.gateway}
      title="Rename Gateway"
      onClose={props.onClose}
      testID="rename-gateway-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={props.onClose} />
          <Button label="Rename" variant="primary" onPress={save} />
        </>
      }
    >
      <Field
        label="Name"
        value={name()}
        onChange={(value) => name.set(value)}
        help="Leave it empty to show its address."
        maxLength={60}
        returnKeyType="done"
        onSubmit={save}
      />
    </Dialog>
  );
}

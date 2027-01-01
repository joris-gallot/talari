// Settings, Gateway: the gateways Talari keeps, each connected, with a new session token, a name, or forgotten; on the
// web, the demo's gateway only.
import { effect, platform, signal, Text, untracked, View } from "nsh";
import { ConnectionStatus } from "../../components/ConnectionStatus";
import { parseAddress } from "../../gateway/protocol";
import { isSshOrigin, readDestination } from "../../gateway/ssh";
import {
  addressErrors,
  connectFailure,
  connectionReason,
  connectionStateOf,
  connectKept,
  connectSsh,
  type ConnectWay,
  connectWays,
  connectWith,
  gatewayIds,
  missingToken,
  removeGateway,
  renameGateway,
  type SavedGateway,
  savedGateways,
  serverHelp,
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
  Segmented,
  SettingsCell,
  SettingsDivider,
  SettingsGroup,
  SettingsList,
  SettingsNote,
  SettingsRow,
} from "../../ui";

const web = platform.os === "web";

// The last gateway connected gone, the window shows the connect page.
const last = (gateway: SavedGateway) => !gatewayIds().some((id) => id !== gateway.id);

export function GatewayPage() {
  // Add Gateway's dialog: closed (`null`), or open (an empty address).
  const adding = signal<string | null>(null);
  // Update Token's dialog, and whether it opened as the keychain had no token for the gateway.
  const updating = signal<{ gateway: SavedGateway; missing: boolean } | null>(null);
  const renaming = signal<SavedGateway | null>(null);
  const removing = signal<SavedGateway | null>(null);
  const connecting = signal<string | null>(null);
  const connectErrors = signal<Record<string, string>>({});

  const connect = async (gateway: SavedGateway) => {
    if (connecting()) return;
    connecting.set(gateway.id);
    connectErrors.set({});
    try {
      await connectKept(gateway.id);
    } catch (failure) {
      if (failure instanceof TokenMissing) updating.set({ gateway, missing: true });
      else connectErrors.set({ [gateway.id]: connectFailure(failure).message });
    } finally {
      connecting.set(null);
    }
  };

  const remove = (gateway: SavedGateway) => {
    if (last(gateway)) closeSettings();
    void removeGateway(gateway.id);
  };

  return (
    <PageColumn>
      <If when={!web}>
        <SettingsGroup
          title="Gateways"
          action={<Button label="Add Gateway" icon="plus" size="sm" variant="ghost" onPress={() => adding.set("")} />}
          footnote={
            <SettingsNote>
              Talari stays connected to each and lists their agents and conversations together. It keeps each token in your keychain, and reads a server's over SSH
              as it connects.
            </SettingsNote>
          }
          testID="gateways"
        >
          <SettingsList of={savedGateways()} key={(gateway) => gateway.id}>
            {(gateway) => (
              <GatewayRow
                gateway={gateway()}
                connecting={connecting() === gateway().id}
                error={connectErrors()[gateway().id] ?? null}
                onConnect={() => void connect(gateway())}
                onUpdateToken={() => updating.set({ gateway: gateway(), missing: false })}
                onRename={() => renaming.set(gateway())}
                onRemove={() => removing.set(gateway())}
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
      <If when={!web}>
        <ConfirmDialog
          open={!!removing()}
          title={`Remove “${removing()?.name ?? ""}”?`}
          description={removeDescription(removing())}
          confirmLabel="Remove"
          onConfirm={() => {
            const gateway = removing();
            if (gateway) remove(gateway);
          }}
          onClose={() => removing.set(null)}
          testID="remove-gateway-dialog"
        />
        <AddGatewayDialog address={adding()} onClose={() => adding.set(null)} />
        <UpdateTokenDialog update={updating()} onClose={() => updating.set(null)} />
        <RenameGatewayDialog gateway={renaming()} onClose={() => renaming.set(null)} />
      </If>
    </PageColumn>
  );
}

function removeDescription(gateway: SavedGateway | null): string {
  if (!gateway) return "";
  const then = last(gateway) ? "shows the connect screen" : "no longer lists its agents and conversations";
  if (isSshOrigin(gateway.origin)) return `Talari forgets its server, closes its tunnel and ${then}.`;
  return `Talari forgets its address and its token, and ${then}. To connect to it again, you will need the session token from the gateway.`;
}

function GatewayRow(props: {
  gateway: SavedGateway;
  connecting: boolean;
  error: string | null;
  onConnect: () => void;
  onUpdateToken: () => void;
  onRename: () => void;
  onRemove: () => void;
}) {
  // Kept without a connection: its token was missing at launch.
  const unconnected = () => connectionStateOf(props.gateway.id).kind === "setup";
  // Over SSH, why its server cannot be reached while it tries again.
  const error = () => props.error ?? connectionReason(props.gateway.id);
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
          <If when={error()}>
            <View selectable>
              <Text class="text-xs text-destructive">{error()}</Text>
            </View>
          </If>
        </View>
        <If
          when={unconnected()}
          else={
            <View class="flex-row items-center gap-2">
              <ConnectionStatus gateway={props.gateway.id} />
            </View>
          }
        >
          <Button label="Connect" name={`Connect to “${props.gateway.name}”`} size="sm" loading={props.connecting} onPress={props.onConnect} />
        </If>
        <MenuButton icon="ellipsis" label={`More for “${props.gateway.name}”`}>
          <If when={!isSshOrigin(props.gateway.origin)}>
            <MenuItem icon="key-round" label="Update Token" onSelect={props.onUpdateToken} testID="gateway-token" />
          </If>
          <MenuItem icon="pencil" label="Rename" onSelect={props.onRename} testID="gateway-rename" />
          <MenuSeparator />
          <MenuItem icon="trash-2" label="Remove" destructive onSelect={props.onRemove} testID="gateway-remove" />
        </MenuButton>
      </View>
    </SettingsCell>
  );
}

/** Update Token: a kept gateway's new session token, checked by the gateway before it replaces the old one. */
function UpdateTokenDialog(props: { update: { gateway: SavedGateway; missing: boolean } | null; onClose: () => void }) {
  const token = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<string | null>(null);
  effect(() => {
    const opened = props.update;
    if (!opened) return;
    untracked(() => {
      token.set("");
      tried.set(false);
      failure.set(opened.missing ? connectFailure(new TokenMissing()).message : null);
    });
  });
  const error = () => (tried() && !token().trim() ? missingToken : failure());
  const close = () => {
    if (!busy()) props.onClose();
  };
  const submit = async () => {
    const gateway = props.update?.gateway;
    tried.set(true);
    failure.set(null);
    if (!gateway || !token().trim() || busy()) return;
    busy.set(true);
    try {
      await connectWith({ origin: gateway.origin, token: token().trim() });
      busy.set(false);
      close();
    } catch (error) {
      failure.set(connectFailure(error).message);
      busy.set(false);
    }
  };
  return (
    <Dialog
      open={!!props.update}
      title="Update Token"
      description="The gateway checks the new token before it replaces the old one. Talari keeps it in your keychain."
      onClose={close}
      testID="update-token-dialog"
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={close} />
          <Button label={busy() ? "Checking" : "Save Token"} variant="primary" loading={busy()} onPress={() => void submit()} />
        </>
      }
    >
      <Field
        label={`Session token of “${props.update?.gateway.name ?? ""}”`}
        value={token()}
        onChange={(value) => {
          token.set(value);
          failure.set(null);
        }}
        error={error()}
        help="On the server: cat ~/.hermes/webapp/session-token"
        copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the token command" }}
        masked
        returnKeyType="done"
        onSubmit={() => void submit()}
      />
    </Dialog>
  );
}

/** Add Gateway: an address, its session token and a name, checked, kept and connected to. */
function AddGatewayDialog(props: { address: string | null; onClose: () => void }) {
  const way = signal<ConnectWay>("address");
  const address = signal("");
  const server = signal("");
  const token = signal("");
  const name = signal("");
  const tried = signal(false);
  const busy = signal(false);
  const failure = signal<{ field: "address" | "token"; message: string } | null>(null);
  effect(() => {
    const opened = props.address;
    if (opened === null) return;
    untracked(() => {
      way.set("address");
      address.set(opened);
      server.set("");
      token.set("");
      name.set("");
      tried.set(false);
      failure.set(null);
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
  const destination = () => readDestination(server());
  const serverError = () => {
    const result = destination();
    if (tried() && !result.ok) return result.error;
    return failure()?.message ?? null;
  };
  const close = () => {
    if (!busy()) props.onClose();
  };
  const submit = async () => {
    if (busy()) return;
    tried.set(true);
    failure.set(null);
    const ssh = way() === "ssh";
    const origin = ssh ? destination() : parsed();
    if (!origin.ok || (!ssh && !token().trim())) return;
    busy.set(true);
    try {
      if (ssh) await connectSsh(origin.origin, name());
      else await connectWith({ origin: origin.origin, token: token().trim() }, name());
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
      description="Talari connects to it and keeps it with the others."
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
            testID="add-gateway-way"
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
            returnKeyType="next"
            testID="add-gateway-server"
          />
        </If>
        <If when={way() === "address"}>
          <Field
            label="Gateway address"
            value={address()}
            onChange={(value) => {
              address.set(value);
              if (failure()?.field === "address") failure.set(null);
            }}
            placeholder="http://127.0.0.1:9120"
            error={addressError()}
            help="On the machine Hermes runs on: hermes webapp"
            copy={{ text: "hermes webapp", label: "Copy the Webapp command" }}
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
            copy={{ text: "cat ~/.hermes/webapp/session-token", label: "Copy the token command" }}
            masked
            returnKeyType="next"
          />
        </If>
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

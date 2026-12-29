// Settings, Gateway: where Talari is connected, a new session token, and disconnecting; on the web, the demo's gateway only.
import { platform, signal, Text, View } from "nsh";
import { ConnectionStatus } from "../../components/ConnectionStatus";
import { connectFailure, connectionSettings, disconnect, missingToken, replaceToken } from "../../store/connection";
import { closeSettings } from "../../store/settings";
import { Button, ConfirmDialog, Field, PageColumn, SettingsCell, SettingsDivider, SettingsGroup, SettingsNote, SettingsRow } from "../../ui";

const web = platform.os === "web";

export function GatewayPage() {
  const token = signal("");
  const disconnecting = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const saved = signal(false);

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

  return (
    <PageColumn>
      <SettingsGroup
        title="Connection"
        footnote={web ? <SettingsNote>This demo talks to a scripted gateway running in your browser. The Mac app connects to your own Hermes gateway.</SettingsNote> : undefined}
      >
        <SettingsRow label="Address">
          <If when={!web} else={<Text class="text-sm text-muted-foreground">In your browser</Text>}>
            <Text class="font-mono text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
              {connectionSettings()?.origin ?? ""}
            </Text>
          </If>
        </SettingsRow>
        <SettingsDivider />
        <SettingsRow label="Status">
          <View class="flex-row items-center gap-2">
            <ConnectionStatus />
          </View>
        </SettingsRow>
      </SettingsGroup>
      <If when={!web}>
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
          <SettingsRow label="Disconnect" detail="Forgets this gateway and its token, and goes back to the connect screen.">
            <Button
              label="Disconnect"
              variant="danger"
              onPress={() => disconnecting.set(true)}
            />
          </SettingsRow>
        </SettingsGroup>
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
      </If>
    </PageColumn>
  );
}
